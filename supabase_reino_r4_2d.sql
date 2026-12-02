-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.2d · Bajas, curación y paquete de tropas validados por el SERVIDOR
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere R4.1 (billetera) y R4.2a/R4.2c (tropas).
-- QUÉ HACE:
--   · troops_apply_loss : bajas por FRACCIÓN (incursión NPC, mi asalto, ataque recibido). El SERVIDOR calcula cuántas
--                         tropas se pierden sobre SU inventario (no sobre lo que diga el teléfono). Sin repetir (ref).
--   · troops_pvp_report : bajas del combate PvP en vivo (por tipo) + curación. La curación nunca supera la fracción
--                         máxima (heal_max_pct) ni lo perdido: no se pueden crear tropas.
--   · troops_buy_pack   : paquete de 💎 con tropas. El SERVIDOR cobra los 💎 y entrega las tropas (precio y contenido
--                         en troop_settings).
--   · troop_op_log      : registro de operaciones (evita aplicar dos veces la misma baja).
--   · Con estas piezas el teléfono ya puede ESPEJAR el inventario oficial (troops_get) en state.troops.
-- ✏️ EDITAR: troop_settings (loss_frac_max, heal_max_pct, pack_cost, pack_infantry, pack_artillery).
-- ⛔ NO TOCAR: nombres de funciones troops_apply_loss / troops_pvp_report / troops_buy_pack (los usa troops.js).
-- LÍMITE:   Las bajas siguen siendo CALCULADAS por el teléfono (fracción) hasta R4.4: el servidor solo acota la
--           fracción y la aplica sobre su inventario. Quien nunca informa una baja la evita; el servidor no ve
--           el combate. Se cerrará cuando los combates se resuelvan en el servidor.
-- ============================================================================

insert into public.troop_settings(key, value, note) values
  ('loss_frac_max',  0.9, 'Fracción máxima de tus tropas en casa que puede quitar UNA baja informada (incursión/asalto)'),
  ('heal_max_pct',   0.5, 'Fracción máxima de las bajas de un combate PvP que se puede curar (el juego usa hasta 0.5)'),
  ('pack_cost',      35,  'Paquete de tropas: coste en 💎 (motivo gem_pack)'),
  ('pack_infantry',  6,   'Paquete de tropas: infantería (infantry) que entrega'),
  ('pack_artillery', 4,   'Paquete de tropas: artillería (artillery) que entrega')
on conflict (key) do update set value = excluded.value, note = excluded.note;

-- Registro de operaciones (idempotencia por ref) ------------------------------------------------------
create table if not exists public.troop_op_log (
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  ref        text not null,
  kind       text not null,
  qty        bigint not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, server_id, ref)
);
alter table public.troop_op_log enable row level security;
drop policy if exists troop_op_log_read on public.troop_op_log;
create policy troop_op_log_read on public.troop_op_log for select to authenticated using (user_id = (select auth.uid()));

-- troops_apply_loss: quita una FRACCIÓN de tus tropas en casa (cálculo del servidor) -------------------
-- p_kind: raid (incursión NPC) | assault (mi asalto) | pvp_in (ataque recibido). Mismo redondeo que el juego (round por tipo).
create or replace function public.troops_apply_loss(p_server text, p_kind text, p_ref text, p_frac numeric)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pt public.player_troops; r record; f numeric; l bigint; lost jsonb := '{}'::jsonb; tot bigint := 0; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_kind not in ('raid','assault','pvp_in') then raise exception 'bad_kind'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 80 then raise exception 'bad_ref'; end if;
  if p_frac is null then raise exception 'bad_frac'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_troops'; end if;
  if exists (select 1 from public.troop_op_log o where o.user_id = uid and o.server_id = p_server and o.ref = p_ref) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'troops', pt.troops);
  end if;
  f := least(greatest(p_frac, 0), app_private.troop_setting('loss_frac_max', 0.9));
  newt := pt.troops;
  for r in select key as id, value::bigint as have from jsonb_each_text(pt.troops) loop
    l := least(r.have, round(r.have * f)::bigint);
    if l > 0 then
      newt := jsonb_set(newt, array[r.id], to_jsonb(r.have - l));
      lost := lost || jsonb_build_object(r.id, l); tot := tot + l;
    end if;
  end loop;
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.troop_op_log(user_id, server_id, ref, kind, qty) values (uid, p_server, p_ref, 'loss:' || p_kind, tot);
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'loss:' || p_kind, null, tot);
  return jsonb_build_object('ok', true, 'lost', lost, 'total', tot, 'troops', newt);
end $$;

-- troops_pvp_report: bajas del combate PvP en vivo (por tipo) + curación acotada ------------------------
-- p_lost = {"infantry": 3, ...}. p_heal = fracción curada que calcula el juego (investigación log_heal); el servidor
-- la limita a heal_max_pct. Se cura floor(baja × fracción) por tipo: nunca más de lo perdido.
create or replace function public.troops_pvp_report(p_server text, p_ref text, p_lost jsonb, p_heal numeric)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  pt public.player_troops; r record; have bigint; l bigint; h bigint; hf numeric; newt jsonb;
  lost jsonb := '{}'::jsonb; lost_tot bigint := 0; heal_tot bigint := 0;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 80 then raise exception 'bad_ref'; end if;
  if p_lost is null or jsonb_typeof(p_lost) <> 'object' then raise exception 'bad_troops'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_troops'; end if;
  if exists (select 1 from public.troop_op_log o where o.user_id = uid and o.server_id = p_server and o.ref = p_ref) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'troops', pt.troops);
  end if;
  hf := least(greatest(coalesce(p_heal, 0), 0), app_private.troop_setting('heal_max_pct', 0.5));
  newt := pt.troops;
  for r in select key as id, value as v from jsonb_each(p_lost) loop
    if not exists (select 1 from public.troop_rules tr where tr.troop_id = r.id) then raise exception 'bad_troop'; end if;
    if jsonb_typeof(r.v) <> 'number' or (r.v #>> '{}')::numeric < 0 then raise exception 'bad_qty'; end if;
    have := coalesce((newt ->> r.id)::bigint, 0);
    l := least(have, floor((r.v #>> '{}')::numeric)::bigint);       -- no se pierde más de lo que hay
    if l > 0 then
      h := floor(l * hf)::bigint;
      newt := jsonb_set(newt, array[r.id], to_jsonb(have - l + h));
      lost := lost || jsonb_build_object(r.id, l); lost_tot := lost_tot + l; heal_tot := heal_tot + h;
    end if;
  end loop;
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.troop_op_log(user_id, server_id, ref, kind, qty) values (uid, p_server, p_ref, 'pvp_report', lost_tot - heal_tot);
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'pvp_loss', null, lost_tot);
  if heal_tot > 0 then
    insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'pvp_heal', null, heal_tot);
  end if;
  return jsonb_build_object('ok', true, 'lost', lost, 'lost_total', lost_tot, 'healed', heal_tot, 'troops', newt);
end $$;

-- troops_buy_pack: el SERVIDOR cobra los 💎 y entrega el paquete de tropas ---------------------------------
create or replace function public.troops_buy_pack(p_server text, p_ref text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  w public.player_wallet; pt public.player_troops; cost bigint; ni bigint; na bigint; newg bigint; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 70 then raise exception 'bad_ref'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));   -- mismo orden de bloqueo que troops_train_skip
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_troops'; end if;
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if exists (select 1 from public.troop_op_log o where o.user_id = uid and o.server_id = p_server and o.ref = 'pack:' || p_ref) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'gems', w.gems, 'troops', pt.troops);
  end if;
  cost := app_private.troop_setting('pack_cost', 35)::bigint;
  ni   := app_private.troop_setting('pack_infantry', 6)::bigint;
  na   := app_private.troop_setting('pack_artillery', 4)::bigint;
  if w.gems < cost then return jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost); end if;
  newg := w.gems - cost;
  newt := jsonb_set(pt.troops, array['infantry'], to_jsonb(coalesce((pt.troops ->> 'infantry')::bigint, 0) + ni));
  newt := jsonb_set(newt, array['artillery'], to_jsonb(coalesce((newt ->> 'artillery')::bigint, 0) + na));
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'gem_pack', left('trpack:' || p_ref, 80), -cost, newg);
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.troop_op_log(user_id, server_id, ref, kind, qty) values (uid, p_server, 'pack:' || p_ref, 'pack', ni + na);
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'pack', null, ni + na);
  return jsonb_build_object('ok', true, 'gems', newg, 'cost', cost, 'infantry', ni, 'artillery', na, 'troops', newt);
end $$;

-- Permisos: solo usuarios con sesión -------------------------------------------------------------------
revoke all on function public.troops_apply_loss(text, text, text, numeric) from public, anon;
revoke all on function public.troops_pvp_report(text, text, jsonb, numeric) from public, anon;
revoke all on function public.troops_buy_pack(text, text) from public, anon;
grant execute on function public.troops_apply_loss(text, text, text, numeric) to authenticated;
grant execute on function public.troops_pvp_report(text, text, jsonb, numeric) to authenticated;
grant execute on function public.troops_buy_pack(text, text) to authenticated;

-- PENDIENTE (ejecutar SOLO cuando el cliente nuevo esté subido a GitHub; el juego ya no usa wallet_sync):
-- revoke execute on function public.wallet_sync(text, bigint) from authenticated;
