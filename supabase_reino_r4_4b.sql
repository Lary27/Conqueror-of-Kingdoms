-- ============================================================================
-- supabase_reino_r4_4b.sql · R4.4b PROGRESO MÍNIMO EN EL SERVIDOR (campaña y torre)
-- QUÉ ES:    Tabla player_progress (etapa de campaña superada y nivel de torre superado) + progress_settings (fórmulas y
--            topes) + RPC progress_get(p_server, p_seed) y progress_win(p_server, p_kind, p_n, p_rid).
--            El teléfono solo dice «gané la etapa/nivel n»; el SERVIDOR:
--              · rechaza n > superado + 1 (no se puede saltar etapas) y n fuera de rango;
--              · calcula él el importe: campaña (10 + 2n) 💎, torre 20·n 💎; 1.ª vez ×1, repetición ×0.25;
--              · exige un tiempo mínimo entre victorias del mismo tipo (progress_settings camp_min_secs / tower_min_secs);
--              · paga con wallet_earn (mismos topes por hora/día y libro de cuentas) y es idempotente por p_rid.
--            Además cierra el límite de R4.4a: el primer Jefe (boss:n) solo se paga si el servidor ya ve camp_cleared >= n.
-- EDITAR:    progress_settings (UPDATE de val, sin tocar el juego).
-- NO TOCAR:  nombres y parámetros de progress_get / progress_win (los usa wallet.js).
-- LÍMITES:   (1) Que el combate se ganara de verdad sigue informándolo el teléfono (se cierra con combates en el servidor);
--            aquí solo se acota orden, importe y ritmo. (2) La 1.ª vez, un jugador normal conserva como máximo
--            camp_seed_max / tower_seed_max etapas (admins sin tope). (3) Libros de valor y fragmentos siguen locales.
-- ============================================================================

create table if not exists public.progress_settings (
  key  text primary key,
  val  numeric not null,
  note text
);
alter table public.progress_settings enable row level security;
drop policy if exists progress_settings_read on public.progress_settings;
create policy progress_settings_read on public.progress_settings for select to authenticated using (true);

insert into public.progress_settings(key, val, note) values
  ('camp_max',        25,   'Etapas de campaña (CAMPAIGN_STAGES.length)'),
  ('tower_max',       10,   'Niveles de torre/aventura (CONFIG.adventure.levels)'),
  ('camp_gem_base',   10,   'Campaña: 💎 = (base + per·n) × factor'),
  ('camp_gem_per',    2,    'Campaña: 💎 por número de etapa'),
  ('tower_gem_per',   20,   'Torre: 💎 = per·n × factor (CONFIG.adventure.gemsPerLevel)'),
  ('rep_frac',        0.25, 'Factor de repetición (etapa/nivel ya superado)'),
  ('camp_min_secs',   12,   'Segundos mínimos entre dos victorias de campaña (no admins)'),
  ('tower_min_secs',  12,   'Segundos mínimos entre dos victorias de torre (no admins)'),
  ('camp_seed_max',   10,   '1.ª vez: etapas de campaña que se aceptan del teléfono (no admins)'),
  ('tower_seed_max',  5,    '1.ª vez: niveles de torre que se aceptan del teléfono (no admins)')
on conflict (key) do update set val = excluded.val, note = excluded.note;

create table if not exists public.player_progress (
  user_id       uuid        not null references auth.users(id) on delete cascade,
  server_id     text        not null references public.game_servers(id) on delete cascade,
  camp_cleared  int         not null default 0 check (camp_cleared >= 0),
  tower_cleared int         not null default 0 check (tower_cleared >= 0),
  camp_last_at  timestamptz,
  tower_last_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, server_id)
);
alter table public.player_progress enable row level security;
drop policy if exists player_progress_read on public.player_progress;
create policy player_progress_read on public.player_progress for select to authenticated using (user_id = (select auth.uid()));

/* Operaciones ya procesadas (idempotencia: un reintento por falta de red no paga dos veces). Se limpian a los 2 días. */
create table if not exists public.progress_ops (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  server_id  text        not null,
  rid        text        not null,
  created_at timestamptz not null default now(),
  primary key (user_id, server_id, rid)
);
alter table public.progress_ops enable row level security;   -- sin políticas: nadie lo lee desde el cliente

create or replace function app_private.progress_set(p_key text)
returns numeric language sql stable security definer set search_path = '' as $$
  select val from public.progress_settings where key = p_key
$$;
revoke all on function app_private.progress_set(text) from public, anon, authenticated;

/* ── progress_get: lee (y la 1.ª vez crea, con tope) el progreso oficial ── */
create or replace function public.progress_get(p_server text, p_seed jsonb default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_progress; isadm boolean;
  sc int; st int; cmax int; tmax int;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('progress:' || uid::text));
  select * into pr from public.player_progress where user_id = uid and server_id = p_server;
  if not found then
    isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
    cmax := app_private.progress_set('camp_max')::int; tmax := app_private.progress_set('tower_max')::int;
    sc := greatest(0, least(cmax, coalesce((p_seed ->> 'camp')::int, 0)));
    st := greatest(0, least(tmax, coalesce((p_seed ->> 'tower')::int, 0)));
    if not isadm then
      sc := least(sc, app_private.progress_set('camp_seed_max')::int);
      st := least(st, app_private.progress_set('tower_seed_max')::int);
    end if;
    insert into public.player_progress(user_id, server_id, camp_cleared, tower_cleared) values (uid, p_server, sc, st) returning * into pr;
  end if;
  return jsonb_build_object('ok', true, 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared, 'server_now', now());
end $$;

/* ── progress_win: «gané la etapa/nivel n» → el servidor valida orden, ritmo e importe y paga ── */
create or replace function public.progress_win(p_server text, p_kind text, p_n int, p_rid text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_progress; isadm boolean;
  nmax int; cur int; first boolean; amt bigint; reason text; ref text; secs numeric; lastat timestamptz;
  pay jsonb; v_gems bigint; frac numeric := app_private.progress_set('rep_frac');
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_kind not in ('campaign', 'tower') then raise exception 'bad_kind'; end if;
  if p_rid is null or btrim(p_rid) = '' or length(p_rid) > 40 then raise exception 'rid_required'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('progress:' || uid::text));
  select * into pr from public.player_progress where user_id = uid and server_id = p_server for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_progress'); end if;

  /* Reintento de una operación ya procesada: no se paga otra vez */
  if exists (select 1 from public.progress_ops o where o.user_id = uid and o.server_id = p_server and o.rid = p_rid) then
    select w.gems into v_gems from public.player_wallet w where w.user_id = uid and w.server_id = p_server;
    return jsonb_build_object('ok', true, 'duplicate', true, 'granted', 0, 'gems', coalesce(v_gems, 0),
                              'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;

  if p_kind = 'campaign' then nmax := app_private.progress_set('camp_max')::int; cur := pr.camp_cleared; lastat := pr.camp_last_at; secs := app_private.progress_set('camp_min_secs'); reason := 'campaign_stage';
  else nmax := app_private.progress_set('tower_max')::int; cur := pr.tower_cleared; lastat := pr.tower_last_at; secs := app_private.progress_set('tower_min_secs'); reason := 'tower_level';
  end if;

  select w.gems into v_gems from public.player_wallet w where w.user_id = uid and w.server_id = p_server;
  if p_n is null or p_n < 1 or p_n > nmax then
    return jsonb_build_object('ok', false, 'error', 'bad_stage', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;
  if p_n > cur + 1 then
    return jsonb_build_object('ok', false, 'error', 'locked', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;
  if not isadm and lastat is not null and now() < lastat + make_interval(secs => secs::double precision) then
    return jsonb_build_object('ok', false, 'error', 'too_soon', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;

  first := p_n > cur;
  if p_kind = 'campaign' then
    amt := round((app_private.progress_set('camp_gem_base') + app_private.progress_set('camp_gem_per') * p_n) * case when first then 1 else frac end)::bigint;
  else
    amt := floor(app_private.progress_set('tower_gem_per') * p_n * case when first then 1 else frac end)::bigint;
  end if;
  amt := greatest(1, amt);
  ref := case when first then (case when p_kind = 'campaign' then 'camp' else 'tower' end) || ':first:' || p_n
             else (case when p_kind = 'campaign' then 'camp' else 'tower' end) || ':rep:' || p_rid end;

  if p_kind = 'campaign' then
    update public.player_progress set camp_cleared = case when first then p_n else camp_cleared end, camp_last_at = now(), updated_at = now() where user_id = uid and server_id = p_server;
  else
    update public.player_progress set tower_cleared = case when first then p_n else tower_cleared end, tower_last_at = now(), updated_at = now() where user_id = uid and server_id = p_server;
  end if;
  insert into public.progress_ops(user_id, server_id, rid) values (uid, p_server, p_rid);
  delete from public.progress_ops o where o.user_id = uid and o.created_at < now() - interval '2 days';

  pay := public.wallet_earn(p_server, reason, amt, ref);   -- topes por hora/día y libro de cuentas de siempre
  select * into pr from public.player_progress where user_id = uid and server_id = p_server;
  return jsonb_build_object('ok', true, 'first', first, 'amount', amt, 'granted', coalesce((pay ->> 'granted')::bigint, 0),
                            'gems', coalesce((pay ->> 'gems')::bigint, v_gems), 'pay_error', pay ->> 'error',
                            'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
end $$;

revoke all on function public.progress_get(text, jsonb) from public, anon;
revoke all on function public.progress_win(text, text, int, text) from public, anon;
grant execute on function public.progress_get(text, jsonb) to authenticated;
grant execute on function public.progress_win(text, text, int, text) to authenticated;

/* ── Cierra el límite de R4.4a: el primer Jefe solo se paga si el servidor ya ve esa etapa superada ── */
create or replace function app_private.reward_req_ok(p_uid uuid, p_server text, p_req jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v int; f numeric; t numeric;
begin
  if p_req is null then return true; end if;
  if p_req ? 'castle_lv' then
    select coalesce(max((e.value ->> 'lv')::int), 0) into v from public.player_buildings pb, jsonb_each(pb.cells) e
      where pb.user_id = p_uid and pb.server_id = p_server and e.value ->> 'b' = 'castle';
    if coalesce(v, 0) < (p_req ->> 'castle_lv')::int then return false; end if;
  end if;
  if p_req ? 'any_bld_lv' then
    select coalesce(max((e.value ->> 'lv')::int), 0) into v from public.player_buildings pb, jsonb_each(pb.cells) e
      where pb.user_id = p_uid and pb.server_id = p_server;
    if coalesce(v, 0) < (p_req ->> 'any_bld_lv')::int then return false; end if;
  end if;
  if p_req ? 'food' then
    select food into f from public.player_resources where user_id = p_uid and server_id = p_server;
    if coalesce(f, 0) < (p_req ->> 'food')::numeric then return false; end if;
  end if;
  if p_req ? 'troops' then
    select coalesce(sum(e.value::numeric), 0) into t from public.player_troops pt, jsonb_each_text(pt.troops) e
      where pt.user_id = p_uid and pt.server_id = p_server;
    if coalesce(t, 0) < (p_req ->> 'troops')::numeric then return false; end if;
  end if;
  if p_req ? 'camp_cleared' then   -- R4.4b: etapa de campaña superada según el SERVIDOR
    select coalesce(max(pp.camp_cleared), 0) into v from public.player_progress pp where pp.user_id = p_uid and pp.server_id = p_server;
    if coalesce(v, 0) < (p_req ->> 'camp_cleared')::int then return false; end if;
  end if;
  return true;
end $$;
revoke all on function app_private.reward_req_ok(uuid, text, jsonb) from public, anon, authenticated;

update public.reward_catalog set req = jsonb_build_object('camp_cleared', substring(key from 6)::int)
  where key ~ '^boss:[0-9]+$';
