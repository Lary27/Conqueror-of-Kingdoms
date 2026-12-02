-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.3c · COLAS DE OBRAS validadas por el SERVIDOR (SQL)
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere R4.1 (player_wallet, wallet_ledger) y R4.3a (res_*, player_buildings).
-- QUÉ HACE:
--   · build_queue        : obras en curso según el SERVIDOR (fila 0 y fila 2). La hora de fin la pone el servidor.
--   · build_start        : empieza una obra (o la hace al instante con 💎). El SERVIDOR calcula coste y duración con la
--                          fórmula del juego, comprueba requisitos (nivel de Castillo, únicos, límite de generadores y
--                          cuarteles, 2.ª fila) y cobra los recursos (y los 💎 si es instantánea) en la misma operación.
--   · build_claim        : confirma las obras terminadas. Al terminar, el edificio sube de nivel en player_buildings,
--                          que es lo que usa el servidor para calcular la producción (arregla el límite de R4.3b).
--   · build_skip         : acelera una obra pagando 💎 (precio calculado por el servidor).
--   · build_unlock_row2  : desbloquea la 2.ª fila (Castillo Nv. 10 + 2.000 💎), cobrado por el servidor.
--   · res_accrue / res_payload se REEMPLAZAN: la producción ahora se reparte exactamente en el momento en que cada obra
--     termina (antes del fin con el nivel viejo, después con el nuevo) y la respuesta incluye queue y row2.
-- ✏️ EDITAR: build_settings (fórmulas y topes) y building_rules (requisitos). Con UPDATE, sin tocar el juego.
-- ⛔ NO TOCAR: nombres build_start / build_claim / build_skip / build_unlock_row2 (los usará resources.js en R4.3c-2).
-- LÍMITE:   Los Libros de guerra y Sellos de Bóveda (Sala de Combate y Tesorería) siguen siendo locales.
--           Los multiplicadores de investigación/héroes/títulos (reducción de coste y de tiempo) los informa el teléfono
--           y el servidor los ACOTA (cost_red_max, time_red_other_max) hasta R4.3d. Quien ya desbloqueó la 2.ª fila en local
--           debe volver a pagarla o pedir al admin: UPDATE public.player_buildings SET row2 = true WHERE user_id = '...';
-- ============================================================================

-- 1) Reglas por edificio (requisitos) --------------------------------------------------------------------------
alter table public.building_rules add column if not exists need_castle int  not null default 1;
alter table public.building_rules add column if not exists unique_bld  boolean not null default false;
alter table public.building_rules add column if not exists max_lv      int  not null default 25;
alter table public.building_rules add column if not exists first_lv    int  not null default 1;

update public.building_rules set need_castle = 5,  unique_bld = true                 where bld_id = 'techlab';
update public.building_rules set need_castle = 11, unique_bld = true                 where bld_id = 'warhall';
update public.building_rules set need_castle = 6,  unique_bld = true, max_lv = 1     where bld_id = 'soulforge';
update public.building_rules set need_castle = 12, unique_bld = true, max_lv = 1     where bld_id = 'prison';
update public.building_rules set need_castle = 8,  unique_bld = true                 where bld_id = 'treasury';
update public.building_rules set                   unique_bld = true                 where bld_id = 'coliseum';
update public.building_rules set need_castle = 6,  first_lv = 6                      where bld_id = 'wall';
update public.building_rules set need_castle = 8                                     where bld_id in ('barracks_inf','barracks_cav','barracks_art','barracks_siege');

alter table public.player_buildings add column if not exists row2 boolean not null default false;

-- 2) Ajustes de fórmulas (idénticos a game.js) ---------------------------------------------------------------------
insert into public.build_settings(key, value, note) values
  ('max_castle_lv',        25,        'Nivel máximo del Castillo (MAX_CASTLE_LV)'),
  ('castle_final_food',    30000000,  'Coste del Castillo Nv. 25: comida'),
  ('castle_final_wood',    30000000,  'Coste del Castillo Nv. 25: madera'),
  ('castle_final_stone',   30000000,  'Coste del Castillo Nv. 25: piedra'),
  ('castle_final_gold',    50000000,  'Coste del Castillo Nv. 25: oro'),
  ('bld_final_max',        18000000,  'Coste del recurso más caro de un edificio normal en Nv. 25'),
  ('growth_castle',        1.48,      'Crecimiento del tiempo de obra del Castillo por nivel'),
  ('growth_other',         1.36,      'Crecimiento del tiempo de obra de los demás edificios por nivel'),
  ('build_min_sec',        4,         'Duración mínima de una obra (s)'),
  ('cost_red_max',         0.4,       'Reducción máxima de coste que informa el teléfono (héroes)'),
  ('time_red_other_max',   0.6,       'Reducción máxima de tiempo (investigación+héroes+títulos) que informa el teléfono'),
  ('time_red_total_max',   0.75,      'Reducción total máxima de tiempo (incluye el Centro de Tecnología)'),
  ('producers_early',      1,         'Generadores por tipo antes del Castillo Nv. 5'),
  ('producers_late',       2,         'Generadores por tipo desde el Castillo Nv. 5'),
  ('producers_castle',     5,         'Castillo que da el 2.º generador de cada tipo'),
  ('barracks_castle',      8,         'Castillo que desbloquea los cuarteles'),
  ('barracks_max',         5,         'Máximo de cuarteles por tipo de tropa'),
  ('instant_gem_pct',      0.12,      'Construcción instantánea: 💎 por recurso gastado'),
  ('instant_gem_sec',      1.5,       'Construcción instantánea: 💎 por segundo de obra'),
  ('instant_gem_min',      10,        'Construcción instantánea: mínimo de 💎'),
  ('row2_gems',            2000,      '2.ª fila de obras: 💎'),
  ('row2_castle',          10,        '2.ª fila de obras: nivel de Castillo'),
  ('tutorial_free_builds', 5,         'Obras gratis del tutorial (1 granja + 3 mejoras de Castillo + 1 de margen)'),
  ('tutorial_sec',         5,         'Duración de las obras del tutorial (s)')
on conflict (key) do update set value = excluded.value, note = excluded.note;

-- 3) Cola de obras -----------------------------------------------------------------------------------------------------
create table if not exists public.build_queue (
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  slot       smallint not null check (slot in (0, 1)),
  idx        int  not null check (idx between 0 and 999),
  bld        text not null references public.building_rules(bld_id),
  target_lv  int  not null check (target_lv between 1 and 50),
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  total_sec  int  not null check (total_sec >= 0),
  primary key (user_id, server_id, slot)
);
create unique index if not exists build_queue_idx_uq on public.build_queue(user_id, server_id, idx);
alter table public.build_queue enable row level security;
drop policy if exists build_queue_read on public.build_queue;
create policy build_queue_read on public.build_queue for select to authenticated using (user_id = (select auth.uid()));

-- 4) Fórmulas del juego ---------------------------------------------------------------------------------------------------
-- Coste de subir a p_lv (getBuildCost): interpolación geométrica hasta el Nv. 25 y reducción de héroes
create or replace function app_private.build_cost(p_bld text, p_lv int, p_red numeric)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  rule public.building_rules; k float8; mx float8 := 1; out jsonb := '{}'::jsonb; e record; v float8; fin float8;
begin
  select * into rule from public.building_rules where bld_id = p_bld;
  if not found then return null; end if;
  k := (greatest(1, p_lv) - 1)::float8 / greatest(1, app_private.build_setting('max_castle_lv', 25) - 1)::float8;
  for e in select key, (value)::text::float8 as v from jsonb_each(rule.base_cost) loop mx := greatest(mx, e.v); end loop;
  for e in select key, (value)::text::float8 as v from jsonb_each(rule.base_cost) loop
    if p_bld = 'castle' then
      fin := app_private.build_setting('castle_final_' || e.key, 30000000)::float8;
      v := ceil(e.v * power(fin / e.v, k));
    else
      v := ceil(e.v * power(app_private.build_setting('bld_final_max', 18000000)::float8 / mx, k));
    end if;
    if p_red > 0 then v := ceil(v * (1 - p_red::float8)); end if;
    out := out || jsonb_build_object(e.key, v::bigint);
  end loop;
  return out;
end $$;

-- Segundos base de la obra (getBuildDuration, sin reducciones)
create or replace function app_private.build_secs_raw(p_bld text, p_lv int)
returns float8 language plpgsql stable set search_path = '' as $$
declare rule public.building_rules; late float8; g float8;
begin
  select * into rule from public.building_rules where bld_id = p_bld;
  if not found then return null; end if;
  late := case when p_lv >= 4 then 1 + (p_lv - 3) * 0.45 else 1 end;
  g := case when p_bld = 'castle' then app_private.build_setting('growth_castle', 1.48) else app_private.build_setting('growth_other', 1.36) end::float8;
  return floor(rule.base_sec * power(g, greatest(1, p_lv) - 1) * late + 0.5);
end $$;
revoke all on function app_private.build_cost(text, int, numeric) from public, anon, authenticated;
revoke all on function app_private.build_secs_raw(text, int) from public, anon, authenticated;

-- 5) Producción por tramos: avanza un saldo p_secs segundos con unos edificios --------------------------------------
create or replace function app_private.res_advance(p_res public.player_resources, p_cells jsonb, p_secs numeric)
returns public.player_resources language plpgsql stable set search_path = '' as $$
declare pr public.player_resources := p_res; info jsonb; cap numeric; r text; cur numeric; nxt numeric;
begin
  if p_secs is null or p_secs <= 0 then return pr; end if;
  info := app_private.res_rates(p_cells, pr.mult);
  cap := (info ->> 'cap')::numeric;
  foreach r in array array['food','wood','stone','gold'] loop
    cur := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
    nxt := case when cur < cap then least(cap, cur + ((info -> 'rates') ->> r)::numeric * p_secs) else cur end;   -- por encima del tope no se produce, pero tampoco se pierde
    if r = 'food' then pr.food := nxt; elsif r = 'wood' then pr.wood := nxt; elsif r = 'stone' then pr.stone := nxt; else pr.gold := nxt; end if;
  end loop;
  return pr;
end $$;
revoke all on function app_private.res_advance(public.player_resources, jsonb, numeric) from public, anon, authenticated;

-- 6) res_accrue REEMPLAZADA: además termina las obras cuya hora ya pasó, en el instante exacto -------------------------
create or replace function app_private.res_accrue(p_uid uuid, p_server text)
returns public.player_resources language plpgsql security definer set search_path = '' as $$
declare
  pr public.player_resources; pb public.player_buildings; v_cells jsonb; t timestamptz; tend timestamptz; q record; changed boolean := false;
begin
  select * into pr from public.player_resources where user_id = p_uid and server_id = p_server for update;
  if not found then raise exception 'no_resources'; end if;
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server for update;
  v_cells := coalesce(pb.cells, '{}'::jsonb);
  t := greatest(pr.updated_at, now() - make_interval(secs => app_private.build_setting('offline_max_sec', 604800)::float8));
  for q in select * from public.build_queue where user_id = p_uid and server_id = p_server and ends_at <= now() order by ends_at, slot loop
    tend := greatest(t, q.ends_at);
    pr := app_private.res_advance(pr, v_cells, extract(epoch from (tend - t)));   -- hasta el fin de la obra: edificios viejos
    t := tend;
    v_cells := jsonb_set(v_cells, array[q.idx::text], jsonb_build_object('b', q.bld, 'lv', q.target_lv));
    changed := true;
    delete from public.build_queue where user_id = p_uid and server_id = p_server and slot = q.slot;
  end loop;
  pr := app_private.res_advance(pr, v_cells, extract(epoch from (now() - t)));    -- desde ahí: edificios nuevos
  if changed and pb.user_id is not null then
    update public.player_buildings set cells = v_cells, synced_at = now() where user_id = p_uid and server_id = p_server;
  end if;
  update public.player_resources set food = pr.food, wood = pr.wood, stone = pr.stone, gold = pr.gold, updated_at = now()
    where user_id = p_uid and server_id = p_server;
  pr.updated_at := now();
  return pr;
end $$;
revoke all on function app_private.res_accrue(uuid, text) from public, anon, authenticated;

-- 7) res_payload REEMPLAZADA: añade queue y row2 ------------------------------------------------------------------------
create or replace function app_private.res_payload(p_uid uuid, p_server text, pr public.player_resources)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pb public.player_buildings; info jsonb; qj jsonb;
begin
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server;
  info := app_private.res_rates(coalesce(pb.cells, '{}'::jsonb), pr.mult);
  select coalesce(jsonb_agg(jsonb_build_object('slot', q.slot, 'idx', q.idx, 'bld', q.bld, 'target_lv', q.target_lv,
           'rem', greatest(0, ceil(extract(epoch from (q.ends_at - now()))))::int, 'total', q.total_sec) order by q.slot), '[]'::jsonb)
    into qj from public.build_queue q where q.user_id = p_uid and q.server_id = p_server;
  return jsonb_build_object('res', jsonb_build_object('food', floor(pr.food), 'wood', floor(pr.wood), 'stone', floor(pr.stone), 'gold', floor(pr.gold)),
    'rates', info -> 'rates', 'cap', info -> 'cap', 'buildings', coalesce(pb.cells, '{}'::jsonb), 'server_now', now(),
    'queue', qj, 'row2', coalesce(pb.row2, false));
end $$;
revoke all on function app_private.res_payload(uuid, text, public.player_resources) from public, anon, authenticated;

-- 8) build_start: empieza (o completa al instante) una obra --------------------------------------------------------------
-- p_info = {"cost_red":0..0.4, "time_red":0..0.6, "tutorial":true|false}  (reducciones que informa el teléfono, acotadas)
create or replace function public.build_start(p_server text, p_idx int, p_bld text, p_info jsonb default '{}'::jsonb, p_instant boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rule public.building_rules; pr public.player_resources; pb public.player_buildings; w public.player_wallet;
  v_cells jsonb; cell jsonb; cur_lv int := 0; tgt int; clv int := 1; need int; slot int := -1; cnt int; allowed int; lab int := 0;
  tut boolean := coalesce((p_info ->> 'tutorial')::boolean, false); cred numeric; tred numeric; cost jsonb := '{}'::jsonb; dur int;
  r text; v numeric; have numeric; tot numeric := 0; gem_cost bigint := 0; newg bigint; v_ref text; row2 boolean;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rule from public.building_rules where bld_id = p_bld;
  if not found then raise exception 'bad_building'; end if;
  if p_idx is null or p_idx < 0 or p_idx > 999 then raise exception 'bad_cell'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));   -- mismo orden que la billetera: primero 💎, luego recursos
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);   -- termina las obras vencidas y acumula producción
  select * into pb from public.player_buildings where user_id = uid and server_id = p_server;
  v_cells := coalesce(pb.cells, '{}'::jsonb); row2 := coalesce(pb.row2, false);
  select coalesce(max((ee.vv ->> 'lv')::int), 1) into clv from jsonb_each(v_cells) ee(kk, vv) where ee.vv ->> 'b' = 'castle';
  select coalesce(max((ee.vv ->> 'lv')::int), 0) into lab from jsonb_each(v_cells) ee(kk, vv) where ee.vv ->> 'b' = 'techlab';

  cell := v_cells -> (p_idx::text);
  if cell is not null then
    if cell ->> 'b' <> p_bld then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'cell_taken'); end if;
    cur_lv := coalesce((cell ->> 'lv')::int, 0);
  end if;
  if p_bld = 'castle' and cur_lv = 0 then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'bad_cell'); end if;
  tgt := case when cur_lv > 0 then cur_lv + 1 else rule.first_lv end;
  if tgt > rule.max_lv or tgt > app_private.build_setting('max_castle_lv', 25) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'max_level');
  end if;
  if exists (select 1 from public.build_queue q where q.user_id = uid and q.server_id = p_server and q.idx = p_idx) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'plot_busy');
  end if;
  if not exists (select 1 from public.build_queue q where q.user_id = uid and q.server_id = p_server and q.slot = 0) then slot := 0;
  elsif row2 and not exists (select 1 from public.build_queue q where q.user_id = uid and q.server_id = p_server and q.slot = 1) then slot := 1;
  end if;
  if slot < 0 then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'queue_full'); end if;

  -- Requisitos de Castillo ------------------------------------------------------------------------------
  if p_bld <> 'castle' then
    need := greatest(tgt, rule.need_castle);
    if clv < need then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'castle_too_low', 'need', need); end if;
  else
    if exists (select 1 from jsonb_each(v_cells) ee(kk, vv) where ee.vv ->> 'b' in ('techlab', 'wall') and coalesce((ee.vv ->> 'lv')::int, 0) < clv) then
      return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'prereq_building');
    end if;
  end if;
  -- Edificios nuevos: únicos, generadores y cuarteles (cuenta también las obras ya en cola) ----------------------
  if cur_lv = 0 then
    select count(*) into cnt from jsonb_each(v_cells) ee(kk, vv) where ee.vv ->> 'b' = p_bld and coalesce((ee.vv ->> 'lv')::int, 0) > 0;
    cnt := cnt + (select count(*) from public.build_queue q where q.user_id = uid and q.server_id = p_server and q.bld = p_bld and q.target_lv = rule.first_lv);
    if rule.unique_bld and cnt >= 1 then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'unique_building'); end if;
    if p_bld in ('farm', 'sawmill', 'quarry', 'mint') then
      allowed := case when clv >= app_private.build_setting('producers_castle', 5) then app_private.build_setting('producers_late', 2) else app_private.build_setting('producers_early', 1) end;
      if cnt >= allowed then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'producer_limit'); end if;
    elsif p_bld in ('barracks_inf', 'barracks_cav', 'barracks_art', 'barracks_siege') then
      if clv < app_private.build_setting('barracks_castle', 8) then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'castle_too_low', 'need', 8); end if;
      allowed := least(app_private.build_setting('barracks_max', 5), 1 + floor((clv - app_private.build_setting('barracks_castle', 8)) / 2.0))::int;
      if cnt >= allowed then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'barracks_limit'); end if;
    end if;
  end if;

  -- Coste y duración (los calcula el SERVIDOR) --------------------------------------------------------------------
  if tut then
    if not ((p_bld = 'farm' and tgt = 1) or (p_bld = 'castle' and tgt <= 4)) then
      return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'tutorial_not_allowed');
    end if;
    v_ref := 'tut:' || p_bld || ':' || tgt;
    if exists (select 1 from public.res_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = 'build_tutorial' and l.ref = v_ref)
       or (select count(*) from public.res_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = 'build_tutorial') >= app_private.build_setting('tutorial_free_builds', 5) then
      return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'tutorial_done');
    end if;
    cost := '{}'::jsonb; dur := app_private.build_setting('tutorial_sec', 5)::int;
    insert into public.res_ledger(user_id, server_id, reason, ref, delta) values (uid, p_server, 'build_tutorial', v_ref, '{"food":0}'::jsonb);
  else
    cred := least(greatest(coalesce((p_info ->> 'cost_red')::numeric, 0), 0), app_private.build_setting('cost_red_max', 0.4));
    tred := least(app_private.build_setting('time_red_total_max', 0.75),
                  least(0.35, lab * 0.03) + least(greatest(coalesce((p_info ->> 'time_red')::numeric, 0), 0), app_private.build_setting('time_red_other_max', 0.6)));
    cost := app_private.build_cost(p_bld, tgt, cred);
    dur := greatest(app_private.build_setting('build_min_sec', 4)::int, floor(app_private.build_secs_raw(p_bld, tgt) * (1 - tred::float8) + 0.5)::int);
    foreach r in array array['food','wood','stone','gold'] loop
      if cost ? r then
        v := (cost ->> r)::numeric; tot := tot + v;
        have := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
        if have < v then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_resources', 'lacking', r, 'cost', cost); end if;
      end if;
    end loop;
    if p_instant then
      gem_cost := greatest(app_private.build_setting('instant_gem_min', 10)::bigint,
                           round(tot * app_private.build_setting('instant_gem_pct', 0.12))::bigint + ceil(dur * app_private.build_setting('instant_gem_sec', 1.5))::bigint);
      select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
      if not found then raise exception 'no_wallet'; end if;
      if w.gems < gem_cost then
        return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost, 'gem_cost', gem_cost);
      end if;
      newg := w.gems - gem_cost;
      update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
      insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance)
        values (uid, p_server, 'speedup', left('buildnow:' || p_idx || ':' || tgt || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint::text, 80), -gem_cost, newg);
    end if;
    update public.player_resources set
      food = food - coalesce((cost ->> 'food')::numeric, 0), wood = wood - coalesce((cost ->> 'wood')::numeric, 0),
      stone = stone - coalesce((cost ->> 'stone')::numeric, 0), gold = gold - coalesce((cost ->> 'gold')::numeric, 0)
      where user_id = uid and server_id = p_server returning * into pr;
    insert into public.res_ledger(user_id, server_id, reason, ref, delta)
      values (uid, p_server, case when p_instant then 'instant_build' else 'build' end,
              left('bq:' || p_idx || ':' || tgt || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint::text, 80),
              (select jsonb_object_agg(key, -(value::numeric)) from jsonb_each_text(cost)));
  end if;

  insert into public.build_queue(user_id, server_id, slot, idx, bld, target_lv, started_at, ends_at, total_sec)
    values (uid, p_server, slot, p_idx, p_bld, tgt, now(), case when p_instant then now() else now() + make_interval(secs => dur) end, case when p_instant then 0 else dur end);
  if p_instant then pr := app_private.res_accrue(uid, p_server); end if;   -- la obra ya vence: sube de nivel ahora mismo
  return app_private.res_payload(uid, p_server, pr)
    || jsonb_build_object('ok', true, 'slot', slot, 'target_lv', tgt, 'rem', case when p_instant then 0 else dur end, 'total', dur, 'cost', cost, 'gem_cost', gem_cost,
                          'gems', (select pw.gems from public.player_wallet pw where pw.user_id = uid and pw.server_id = p_server));
end $$;

-- 9) build_claim: confirma las obras terminadas (res_accrue ya las aplica) --------------------------------------------------
create or replace function public.build_claim(p_server text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); pr public.player_resources;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
end $$;

-- 10) build_skip: acelera una obra con 💎 (precio calculado por el servidor, como getSkipGemCost) ---------------------------
create or replace function public.build_skip(p_server text, p_slot int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_resources; q public.build_queue; w public.player_wallet; rem int; cost bigint; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_slot is null or p_slot not in (0, 1) then raise exception 'bad_slot'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);   -- si ya había terminado, se aplica y no hay nada que acelerar
  select * into q from public.build_queue where user_id = uid and server_id = p_server and slot = p_slot for update;
  if not found then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'no_queue'); end if;
  rem := greatest(0, ceil(extract(epoch from (q.ends_at - now()))))::int;
  cost := case when q.target_lv <= 5 then 5 else greatest(5, 5 + (q.target_lv - 5) * 8 + ceil(rem / 1800.0)::int * 5) end;
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if w.gems < cost then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost);
  end if;
  newg := w.gems - cost;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance)
    values (uid, p_server, 'speedup', left('buildskip:' || p_slot || ':' || extract(epoch from q.started_at)::bigint::text, 80), -cost, newg);
  update public.build_queue set ends_at = now() where user_id = uid and server_id = p_server and slot = p_slot;
  pr := app_private.res_accrue(uid, p_server);   -- sube de nivel ahora mismo
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'cost', cost, 'gems', newg);
end $$;

-- 11) build_unlock_row2: 2.ª fila de obras ---------------------------------------------------------------------------------
create or replace function public.build_unlock_row2(p_server text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_resources; pb public.player_buildings; w public.player_wallet; clv int := 1; cost bigint; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);
  select * into pb from public.player_buildings where user_id = uid and server_id = p_server for update;
  if pb.row2 then return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'duplicate', true); end if;
  select coalesce(max((ee.vv ->> 'lv')::int), 1) into clv from jsonb_each(pb.cells) ee(kk, vv) where ee.vv ->> 'b' = 'castle';
  if clv < app_private.build_setting('row2_castle', 10) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'castle_too_low', 'need', app_private.build_setting('row2_castle', 10));
  end if;
  cost := app_private.build_setting('row2_gems', 2000)::bigint;
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if w.gems < cost then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost);
  end if;
  newg := w.gems - cost;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'row2_unlock', 'row2_unlock', -cost, newg);
  update public.player_buildings set row2 = true, synced_at = now() where user_id = uid and server_id = p_server;
  select * into pb from public.player_buildings where user_id = uid and server_id = p_server;
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'gems', newg);
end $$;

-- 12) Permisos: solo usuarios con sesión ---------------------------------------------------------------------------------------
revoke all on function public.build_start(text, int, text, jsonb, boolean) from public, anon;
revoke all on function public.build_claim(text) from public, anon;
revoke all on function public.build_skip(text, int) from public, anon;
revoke all on function public.build_unlock_row2(text) from public, anon;
grant execute on function public.build_start(text, int, text, jsonb, boolean) to authenticated;
grant execute on function public.build_claim(text) to authenticated;
grant execute on function public.build_skip(text, int) to authenticated;
grant execute on function public.build_unlock_row2(text) to authenticated;

-- ============================================================================
-- PRUEBA (opcional, pegar APARTE en el SQL Editor; termina con un error a propósito para NO guardar nada).
-- Cambia los dos ids por los de un usuario y un servidor reales que ya hayan entrado al juego.
-- ============================================================================
-- do $$
-- declare uid uuid := '00000000-0000-0000-0000-000000000000'; sv text := 'ID_DEL_SERVIDOR'; r jsonb;
-- begin
--   perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
--   set local role authenticated;
--   r := public.build_start(sv, 5, 'farm', '{}'::jsonb, false);  raise notice 'start: %', r;
--   r := public.build_skip(sv, 0);                                raise notice 'skip: %', r;
--   r := public.build_claim(sv);                                  raise notice 'claim: %', r -> 'buildings';
--   raise exception 'FIN DE LA PRUEBA (se revierte todo)';
-- end $$;
