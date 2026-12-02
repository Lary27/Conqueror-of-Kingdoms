-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.2c · Tropas EN MARCHA validadas por el SERVIDOR (escrow)
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere R4.2a (player_troops, troop_rules, troop_settings, troop_ledger).
-- QUÉ HACE: Cuando tus tropas salen (marcha, agrupación, trono) el SERVIDOR las retira de tu inventario oficial y las
--           guarda en "escrow" (troop_escrow) con una referencia (ref). Solo puede devolverte como MÁXIMO lo que salió,
--           y las bajas permitidas dependen del tipo (marcha 0 %, agrupación y trono hasta el tope de troop_settings).
--           Así no se pueden inventar tropas al volver, ni gastar tropas que no tienes.
-- ✏️ EDITAR: troop_settings (max_loss_march, max_loss_rally, max_loss_throne, escrow_max_total, escrow_max_refs).
-- ⛔ NO TOCAR: nombres de funciones troops_lock / troops_unlock (los usa troops.js).
-- LÍMITE:   Aún no se espeja state.troops desde el servidor: hasta que las agrupaciones, el trono y las incursiones
--           (R4.2d) pasen por aquí, el teléfono sigue llevando su propia cuenta y el servidor solo pone el TOPE.
-- ============================================================================

insert into public.troop_settings(key, value, note) values
  ('max_loss_march',  0,    'Fracción máxima de bajas al volver una marcha de recolección (0 = ninguna)'),
  ('max_loss_rally',  0.5,  'Fracción máxima de bajas al resolverse una agrupación (el juego usa 0.08 / 0.30)'),
  ('max_loss_throne', 1,    'Fracción máxima de bajas al retirar la guarnición del trono'),
  ('escrow_max_total',100000,'Máximo de tropas que un jugador puede tener fuera a la vez'),
  ('escrow_max_refs', 12,   'Máximo de salidas (marchas/agrupaciones/trono) abiertas a la vez')
on conflict (key) do update set value = excluded.value, note = excluded.note;

create table if not exists public.troop_escrow (
  user_id   uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete cascade,
  ref       text not null,
  kind      text not null check (kind in ('march','rally','throne')),
  troops    jsonb not null,
  locked_at timestamptz not null default now(),
  primary key (user_id, server_id, ref)
);
alter table public.troop_escrow enable row level security;
drop policy if exists troop_escrow_read on public.troop_escrow;
create policy troop_escrow_read on public.troop_escrow for select to authenticated using (user_id = (select auth.uid()));

-- Ayudante privado: suma dos mapas de tropas {id: n} ------------------------------------------------
create or replace function app_private.troops_sum(a jsonb, b jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (
    select k, sum(v)::bigint as v from (
      select key as k, value::bigint as v from jsonb_each_text(a)
      union all
      select key, value::bigint from jsonb_each_text(b)) u group by k) s;
$$;
revoke all on function app_private.troops_sum(jsonb, jsonb) from public, anon, authenticated;

-- troops_lock: retira tropas del inventario y las guarda en escrow -----------------------------------
-- p_troops = {"infantry": 10, "cavalry2": 5}. Si el ref ya existe (solo trono) se suman.
create or replace function public.troops_lock(p_server text, p_ref text, p_kind text, p_troops jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pt public.player_troops; r record; clean jsonb := '{}'::jsonb; tot bigint := 0; have bigint; out_now bigint; refs int;
  ex public.troop_escrow; newt jsonb; has_ex boolean;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_kind not in ('march','rally','throne') then raise exception 'bad_kind'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 80 then raise exception 'bad_ref'; end if;
  if p_troops is null or jsonb_typeof(p_troops) <> 'object' then raise exception 'bad_troops'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_troops'; end if;
  for r in select key as id, value as v from jsonb_each(p_troops) loop
    if not exists (select 1 from public.troop_rules tr where tr.troop_id = r.id) then raise exception 'bad_troop'; end if;
    if jsonb_typeof(r.v) <> 'number' or (r.v #>> '{}')::numeric <> floor((r.v #>> '{}')::numeric) or (r.v #>> '{}')::numeric < 0 then raise exception 'bad_qty'; end if;
    if (r.v #>> '{}')::numeric > 0 then
      have := coalesce((pt.troops ->> r.id)::bigint, 0);
      if have < (r.v #>> '{}')::bigint then return jsonb_build_object('ok', false, 'error', 'not_enough_troops', 'troop_id', r.id, 'have', have); end if;
      clean := clean || jsonb_build_object(r.id, (r.v #>> '{}')::bigint);
      tot := tot + (r.v #>> '{}')::bigint;
    end if;
  end loop;
  if tot < 1 then raise exception 'bad_qty'; end if;
  select * into ex from public.troop_escrow where user_id = uid and server_id = p_server and ref = p_ref for update;
  has_ex := found;
  if has_ex and (ex.kind <> p_kind or p_kind <> 'throne') then
    return jsonb_build_object('ok', false, 'error', 'ref_in_use');
  end if;
  select coalesce(sum((select coalesce(sum(value::bigint), 0) from jsonb_each_text(e.troops))), 0), count(*) into out_now, refs
    from public.troop_escrow e where e.user_id = uid and e.server_id = p_server;
  if out_now + tot > app_private.troop_setting('escrow_max_total', 100000) then return jsonb_build_object('ok', false, 'error', 'too_many_out'); end if;
  if not has_ex and refs >= app_private.troop_setting('escrow_max_refs', 12) then return jsonb_build_object('ok', false, 'error', 'too_many_refs'); end if;
  -- descuenta del inventario
  newt := pt.troops;
  for r in select key as id, value as v from jsonb_each_text(clean) loop
    newt := jsonb_set(newt, array[r.id], to_jsonb(coalesce((newt ->> r.id)::bigint, 0) - r.v::bigint));
  end loop;
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  if has_ex then
    update public.troop_escrow set troops = app_private.troops_sum(ex.troops, clean) where user_id = uid and server_id = p_server and ref = p_ref;
  else
    insert into public.troop_escrow(user_id, server_id, ref, kind, troops) values (uid, p_server, p_ref, p_kind, clean);
  end if;
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'lock:' || p_kind, null, tot);
  return jsonb_build_object('ok', true, 'troops', newt, 'locked', clean);
end $$;

-- troops_unlock: devuelve tropas del escrow (como máximo lo que salió; bajas acotadas por tipo) -----------
-- p_returned = lo que vuelve. Lo que falte respecto a lo que salió cuenta como baja y debe caber en el tope.
-- Idempotente: si el ref ya no existe responde ok (duplicate) sin sumar nada.
create or replace function public.troops_unlock(p_server text, p_ref text, p_returned jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  e public.troop_escrow; pt public.player_troops; r record; give jsonb := '{}'::jsonb; locked_tot bigint := 0; give_tot bigint := 0;
  q bigint; maxloss numeric; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into e from public.troop_escrow where user_id = uid and server_id = p_server and ref = p_ref for update;
  if not found then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  select coalesce(sum(value::bigint), 0) into locked_tot from jsonb_each_text(e.troops);
  if p_returned is not null and jsonb_typeof(p_returned) = 'object' then
    for r in select key as id, value as v from jsonb_each(p_returned) loop
      if jsonb_typeof(r.v) = 'number' and (r.v #>> '{}')::numeric > 0 and e.troops ? r.id then
        q := least(floor((r.v #>> '{}')::numeric)::bigint, (e.troops ->> r.id)::bigint);   -- nunca más de lo que salió, por tipo
        if q > 0 then give := give || jsonb_build_object(r.id, q); give_tot := give_tot + q; end if;
      end if;
    end loop;
  end if;
  maxloss := case e.kind when 'march' then app_private.troop_setting('max_loss_march', 0)
                         when 'rally' then app_private.troop_setting('max_loss_rally', 0.5)
                         else app_private.troop_setting('max_loss_throne', 1) end;
  -- bajas demasiado altas respecto al tope: el servidor devuelve como mínimo lo que la regla obliga a conservar
  if (locked_tot - give_tot) > floor(locked_tot * maxloss) then
    give := '{}'::jsonb; give_tot := 0;
    for r in select key as id, value as v from jsonb_each_text(e.troops) loop
      q := ceil(r.v::bigint * (1 - maxloss))::bigint;
      if q > 0 then give := give || jsonb_build_object(r.id, q); give_tot := give_tot + q; end if;
    end loop;
  end if;
  newt := pt.troops;
  for r in select key as id, value as v from jsonb_each_text(give) loop
    newt := jsonb_set(newt, array[r.id], to_jsonb(coalesce((newt ->> r.id)::bigint, 0) + r.v::bigint));
  end loop;
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  delete from public.troop_escrow where user_id = uid and server_id = p_server and ref = p_ref;
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'unlock:' || e.kind, null, give_tot);
  return jsonb_build_object('ok', true, 'returned', give, 'lost', locked_tot - give_tot, 'troops', newt);
end $$;

revoke all on function public.troops_lock(text, text, text, jsonb) from public, anon;
revoke all on function public.troops_unlock(text, text, jsonb) from public, anon;
grant execute on function public.troops_lock(text, text, text, jsonb) to authenticated;
grant execute on function public.troops_unlock(text, text, jsonb) to authenticated;
