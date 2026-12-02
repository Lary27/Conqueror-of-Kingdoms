-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.3a · Recursos y edificios: SQL BASE (producción calculada por el SERVIDOR)
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere R4.1 (app_admins, server_members).
-- QUÉ HACE:
--   · player_buildings : niveles de tus edificios según el SERVIDOR (casilla → edificio y nivel).
--   · player_resources : saldo oficial de 🌾🪵🪨🪙. La PRODUCCIÓN la calcula el servidor con el tiempo real
--                        (fórmula del juego: Castillo + edificios productores) y respeta la capacidad del almacén.
--   · res_get          : lee el saldo (ya con la producción acumulada). 1.ª vez: crea tu cuenta con un saldo y unos
--                        edificios iniciales ACOTADOS (admins sin tope).
--   · res_spend        : gasta recursos; el servidor comprueba que los tienes (no se gasta lo que no existe).
--   · res_earn         : suma recursos por un MOTIVO con tope por movimiento y por hora (provisional hasta R4.4).
--   · res_admin_grant  : solo app_admins (sustituye al botón "+1M de recursos" del navegador).
--   · building_rules   : catálogo de edificios (costes base, tiempos, producción). Lo usará R4.3b (colas de obras).
-- ✏️ EDITAR: build_settings (topes), res_rules (motivos y topes), building_rules (balance). Con UPDATE, sin tocar el juego.
-- ⛔ NO TOCAR: nombres res_get / res_spend / res_earn / res_admin_grant (los usará resources.js en R4.3b).
-- LÍMITE:   Las bonificaciones de investigación/héroes/títulos AÚN no existen en el servidor: el teléfono informa un
--           multiplicador por recurso (y de capacidad) que el servidor ACOTA (prod_mult_max, cap_mult_max). Se sustituirán
--           por datos del servidor cuando investigación y héroes pasen a Supabase (R4.3c / R5). Bolsas, depósito de
--           recolección y recompensas siguen locales: entran por res_earn con topes hasta R4.4.
-- ============================================================================

-- 1) Ajustes ---------------------------------------------------------------------------------------
create table if not exists public.build_settings (
  key   text primary key,
  value numeric not null,
  note  text
);
alter table public.build_settings enable row level security;
drop policy if exists build_settings_read on public.build_settings;
create policy build_settings_read on public.build_settings for select to authenticated using (true);

insert into public.build_settings(key, value, note) values
  ('prod_mult_max',   4,        'Multiplicador máximo de producción que el teléfono puede informar (investigación+héroes+títulos)'),
  ('cap_mult_max',    3,        'Multiplicador máximo de capacidad de almacén que el teléfono puede informar (investigación)'),
  ('offline_max_sec', 604800,   'Producción acumulada como máximo durante este tiempo sin conectar (7 días, como el juego)'),
  ('seed_res_max',    20000,    'Primera vez: máximo de CADA recurso que se acepta del teléfono (admins sin tope)'),
  ('seed_castle_max', 10,       'Primera vez: nivel máximo de Castillo que se acepta del teléfono (admins sin tope)'),
  ('max_building_lv', 25,       'Nivel máximo de cualquier edificio')
on conflict (key) do update set value = excluded.value, note = excluded.note;

create schema if not exists app_private;
create or replace function app_private.build_setting(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.build_settings s where s.key = p_key), p_default);
$$;
revoke all on function app_private.build_setting(text, numeric) from public, anon, authenticated;

-- 2) Catálogo de edificios (debe coincidir con BUILDINGS_DATA de index.html y getBuildDuration de game.js) ----
create table if not exists public.building_rules (
  bld_id    text primary key,
  prod_res  text check (prod_res in ('food','wood','stone','gold')),   -- recurso que produce (null = ninguno)
  base_prod numeric not null default 0,
  base_cost jsonb   not null,                                          -- coste del Nv. 1 (R4.3b lo escala hasta el Nv. 25)
  base_sec  int     not null default 8                                 -- segundos base de obra (R4.3b)
);
alter table public.building_rules enable row level security;
drop policy if exists building_rules_read on public.building_rules;
create policy building_rules_read on public.building_rules for select to authenticated using (true);

insert into public.building_rules(bld_id, prod_res, base_prod, base_cost, base_sec) values
  ('castle',         null,   0, '{"food":120,"wood":140,"stone":100,"gold":80}', 25),
  ('farm',           'food', 5, '{"food":25,"wood":35}', 9),
  ('sawmill',        'wood', 5, '{"food":30,"wood":20,"stone":15}', 10),
  ('quarry',         'stone',4, '{"food":40,"wood":45,"stone":15}', 14),
  ('mint',           'gold', 3, '{"food":50,"wood":55,"stone":40}', 12),
  ('storage',        null,   0, '{"food":40,"wood":65,"stone":50}', 11),
  ('techlab',        null,   0, '{"food":70,"wood":70,"stone":60,"gold":40}', 16),
  ('barracks_inf',   null,   0, '{"food":60,"wood":60,"stone":40,"gold":20}', 12),
  ('barracks_cav',   null,   0, '{"food":65,"wood":65,"stone":40,"gold":25}', 13),
  ('barracks_art',   null,   0, '{"food":60,"wood":70,"stone":45,"gold":20}', 13),
  ('barracks_siege', null,   0, '{"food":65,"wood":75,"stone":55,"gold":25}', 15),
  ('warhall',        null,   0, '{"food":180,"wood":180,"stone":160,"gold":140}', 18),
  ('soulforge',      null,   0, '{"food":200,"wood":220,"stone":180,"gold":150}', 8),
  ('prison',         null,   0, '{"food":320,"wood":320,"stone":360,"gold":260}', 8),
  ('coliseum',       null,   0, '{"food":300,"wood":300,"stone":280,"gold":220}', 8),
  ('wall',           null,   0, '{"food":90,"wood":110,"stone":160,"gold":40}', 8),
  ('treasury',       null,   0, '{"food":120,"wood":120,"stone":140,"gold":150}', 18)
on conflict (bld_id) do update set prod_res = excluded.prod_res, base_prod = excluded.base_prod, base_cost = excluded.base_cost, base_sec = excluded.base_sec;

-- 3) Motivos para ganar / gastar recursos ----------------------------------------------------------------------
create table if not exists public.res_rules (
  reason       text primary key,
  kind         text   not null check (kind in ('earn','spend')),
  max_amount   bigint not null check (max_amount > 0),     -- máximo POR RECURSO y movimiento
  per_hour_cap bigint check (per_hour_cap > 0),            -- solo 'earn': máximo por recurso y hora con este motivo
  note         text
);
alter table public.res_rules enable row level security;
drop policy if exists res_rules_read on public.res_rules;
create policy res_rules_read on public.res_rules for select to authenticated using (true);

insert into public.res_rules(reason, kind, max_amount, per_hour_cap, note) values
  ('build',          'spend', 100000000, null, 'Construir/mejorar un edificio (el juego llega a 50 M de oro en el Castillo Nv. 25)'),
  ('train',          'spend', 50000000,  null, 'Entrenar un lote de tropas'),
  ('research',       'spend', 100000000, null, 'Investigación'),
  ('alliance_donate','spend', 100000000, null, 'Aporte al banco de la alianza'),
  ('instant_build',  'spend', 100000000, null, 'Construcción instantánea pagada con 💎 (los recursos igualmente se pagan)'),
  ('gather',         'earn',  6000000,   40000000,  'Botín de una marcha de recolección (depósito de recolección)'),
  ('bag',            'earn',  10000000,  50000000,  'Uso de bolsas de recursos del inventario (provisional hasta R4.4)'),
  ('quest_reward',   'earn',  5000000,   20000000,  'Recompensas de misiones y tutorial (provisional hasta R4.4)'),
  ('battle_loot',    'earn',  5000000,   20000000,  'Botín de combates (provisional hasta R4.4)'),
  ('gem_pack',       'earn',  1000,      5000,      'Paquete de recursos pagado con 💎'),
  ('refund',         'earn',  100000000, null,      'Devolución de una obra/entrenamiento cancelado (solo lo gastado antes)')
on conflict (reason) do update set kind = excluded.kind, max_amount = excluded.max_amount, per_hour_cap = excluded.per_hour_cap, note = excluded.note;

-- 4) Cuentas ----------------------------------------------------------------------------------------------------
create table if not exists public.player_buildings (
  user_id   uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete cascade,
  cells     jsonb not null default '{}'::jsonb,        -- {"<casilla>": {"b":"farm","lv":3}}
  synced_at timestamptz not null default now(),
  primary key (user_id, server_id)
);
alter table public.player_buildings enable row level security;
drop policy if exists player_buildings_read on public.player_buildings;
create policy player_buildings_read on public.player_buildings for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.player_resources (
  user_id   uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete cascade,
  food  numeric not null default 0 check (food  >= 0),
  wood  numeric not null default 0 check (wood  >= 0),
  stone numeric not null default 0 check (stone >= 0),
  gold  numeric not null default 0 check (gold  >= 0),
  mult  jsonb   not null default '{"food":1,"wood":1,"stone":1,"gold":1,"cap":1}'::jsonb,   -- multiplicadores informados (acotados)
  updated_at timestamptz not null default now(),
  primary key (user_id, server_id)
);
alter table public.player_resources enable row level security;
drop policy if exists player_resources_read on public.player_resources;
create policy player_resources_read on public.player_resources for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.res_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  reason     text not null,
  ref        text,
  delta      jsonb not null,                 -- {"food": -120, ...}
  created_at timestamptz not null default now()
);
create unique index if not exists res_ledger_ref_uq on public.res_ledger(user_id, server_id, reason, ref) where ref is not null;
create index if not exists res_ledger_recent_idx on public.res_ledger(user_id, server_id, reason, created_at desc);
alter table public.res_ledger enable row level security;
drop policy if exists res_ledger_read on public.res_ledger;
create policy res_ledger_read on public.res_ledger for select to authenticated using (user_id = (select auth.uid()));

-- 5) Fórmulas del juego (idénticas a game.js) -------------------------------------------------------------------
-- prodLevelMult(lv) = lv<=1 ? lv : lv*(1+0.1*(lv-1)^1.35)
create or replace function app_private.prod_level_mult(lv int) returns numeric language sql immutable set search_path = '' as $$
  select case when lv <= 0 then 0 when lv = 1 then 1 else lv * (1 + 0.1 * power((lv - 1)::numeric, 1.35)) end;
$$;
-- storageCapAtLv(lv) = round(500 * 1.75^(lv-1))
create or replace function app_private.storage_cap_at(lv int) returns numeric language sql immutable set search_path = '' as $$
  select round(500 * power(1.75::numeric, greatest(1, lv) - 1));
$$;
revoke all on function app_private.prod_level_mult(int) from public, anon, authenticated;
revoke all on function app_private.storage_cap_at(int) from public, anon, authenticated;

-- Tasa por segundo y capacidad según los edificios del SERVIDOR y los multiplicadores (acotados) ---------------------
create or replace function app_private.res_rates(p_cells jsonb, p_mult jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  c record; clv int := 1; L numeric; cbase numeric; rt jsonb; capsum numeric := 600; pm numeric := app_private.build_setting('prod_mult_max', 4);
  r text; sum_prod jsonb := '{"food":0,"wood":0,"stone":0,"gold":0}'::jsonb; rule public.building_rules; lv int;
begin
  select coalesce(max((ee.vv ->> 'lv')::int), 1) into clv from jsonb_each(p_cells) ee(kk, vv) where ee.vv ->> 'b' = 'castle';
  L := clv - 1; cbase := 1 + 0.5 * L + 0.15 * L * L;
  for c in select (ee.vv ->> 'b') as b, (ee.vv ->> 'lv')::int as lv from jsonb_each(p_cells) ee(kk, vv) loop
    continue when c.lv is null or c.lv <= 0;
    if c.b = 'castle' then capsum := capsum + round(app_private.storage_cap_at(c.lv) * 0.25);
    elsif c.b = 'storage' then capsum := capsum + app_private.storage_cap_at(c.lv);
    else capsum := capsum + c.lv * 40; end if;
    select * into rule from public.building_rules where bld_id = c.b;
    if found and rule.prod_res is not null then
      sum_prod := jsonb_set(sum_prod, array[rule.prod_res], to_jsonb((sum_prod ->> rule.prod_res)::numeric + app_private.prod_level_mult(c.lv) * rule.base_prod));
    end if;
  end loop;
  rt := '{}'::jsonb;
  foreach r in array array['food','wood','stone','gold'] loop
    rt := rt || jsonb_build_object(r, round(((cbase + (sum_prod ->> r)::numeric) * least(greatest(coalesce((p_mult ->> r)::numeric, 1), 1), pm)), 4));
  end loop;
  return jsonb_build_object('rates', rt, 'cap', round(capsum * least(greatest(coalesce((p_mult ->> 'cap')::numeric, 1), 1), app_private.build_setting('cap_mult_max', 3))));
end $$;
revoke all on function app_private.res_rates(jsonb, jsonb) from public, anon, authenticated;

-- Acumula la producción desde la última vez y devuelve la fila actualizada (con bloqueo) -----------------------------
create or replace function app_private.res_accrue(p_uid uuid, p_server text)
returns public.player_resources language plpgsql security definer set search_path = '' as $$
declare
  pr public.player_resources; pb public.player_buildings; info jsonb; dt numeric; r text; cur numeric; cap numeric; nxt numeric;
begin
  select * into pr from public.player_resources where user_id = p_uid and server_id = p_server for update;
  if not found then raise exception 'no_resources'; end if;
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server;
  info := app_private.res_rates(coalesce(pb.cells, '{}'::jsonb), pr.mult);
  cap := (info ->> 'cap')::numeric;
  dt := least(greatest(extract(epoch from (now() - pr.updated_at)), 0), app_private.build_setting('offline_max_sec', 604800));
  foreach r in array array['food','wood','stone','gold'] loop
    cur := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
    nxt := case when cur < cap then least(cap, cur + ((info -> 'rates') ->> r)::numeric * dt) else cur end;   -- por encima del tope (bolsas) no se produce, pero tampoco se pierde
    if r = 'food' then pr.food := nxt; elsif r = 'wood' then pr.wood := nxt; elsif r = 'stone' then pr.stone := nxt; else pr.gold := nxt; end if;
  end loop;
  update public.player_resources set food = pr.food, wood = pr.wood, stone = pr.stone, gold = pr.gold, updated_at = now()
    where user_id = p_uid and server_id = p_server;
  pr.updated_at := now();
  return pr;
end $$;
revoke all on function app_private.res_accrue(uuid, text) from public, anon, authenticated;

-- Respuesta común -----------------------------------------------------------------------------------------------------
create or replace function app_private.res_payload(p_uid uuid, p_server text, pr public.player_resources)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pb public.player_buildings; info jsonb;
begin
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server;
  info := app_private.res_rates(coalesce(pb.cells, '{}'::jsonb), pr.mult);
  return jsonb_build_object('res', jsonb_build_object('food', floor(pr.food), 'wood', floor(pr.wood), 'stone', floor(pr.stone), 'gold', floor(pr.gold)),
    'rates', info -> 'rates', 'cap', info -> 'cap', 'buildings', coalesce(pb.cells, '{}'::jsonb), 'server_now', now());
end $$;
revoke all on function app_private.res_payload(uuid, text, public.player_resources) from public, anon, authenticated;

-- 6) res_get: lee (y la 1.ª vez crea la cuenta con valores iniciales ACOTADOS) -------------------------------------------
-- p_seed = {"res":{"food":..}, "grid":[{"idx":3,"b":"farm","lv":2},...]}; p_mult = {"food":1.2,...,"cap":1.1}
create or replace function public.res_get(p_server text, p_seed jsonb default '{}'::jsonb, p_mult jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  isadm boolean; pr public.player_resources; r text; v numeric; rmax numeric; cmax int; maxlv int; cells jsonb := '{}'::jsonb; g jsonb;
  clv int := 1; lv int; v_mult jsonb := '{}'::jsonb; pm numeric; cm numeric;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pm := app_private.build_setting('prod_mult_max', 4); cm := app_private.build_setting('cap_mult_max', 3);
  foreach r in array array['food','wood','stone','gold'] loop
    v_mult := v_mult || jsonb_build_object(r, least(greatest(coalesce((p_mult ->> r)::numeric, 1), 1), pm));
  end loop;
  v_mult := v_mult || jsonb_build_object('cap', least(greatest(coalesce((p_mult ->> 'cap')::numeric, 1), 1), cm));
  select * into pr from public.player_resources where user_id = uid and server_id = p_server;
  if not found then
    rmax := app_private.build_setting('seed_res_max', 20000); cmax := app_private.build_setting('seed_castle_max', 10)::int; maxlv := app_private.build_setting('max_building_lv', 25)::int;
    -- edificios iniciales: solo casillas y edificios válidos; nada por encima del Castillo; Castillo acotado para jugadores normales
    if p_seed is not null and jsonb_typeof(p_seed -> 'grid') = 'array' then
      for g in select * from jsonb_array_elements(p_seed -> 'grid') loop
        if (g ->> 'b') = 'castle' and (g ->> 'lv') ~ '^[0-9]+$' then clv := greatest(clv, least((g ->> 'lv')::int, maxlv)); end if;
      end loop;
      if not isadm then clv := least(clv, cmax); end if;
      for g in select * from jsonb_array_elements(p_seed -> 'grid') loop
        continue when not ((g ->> 'idx') ~ '^[0-9]{1,4}$') or not ((g ->> 'lv') ~ '^[0-9]+$');
        continue when not exists (select 1 from public.building_rules br where br.bld_id = g ->> 'b');
        lv := least((g ->> 'lv')::int, maxlv);
        if (g ->> 'b') = 'castle' then lv := clv; else lv := least(lv, clv); end if;
        continue when lv < 1;
        cells := jsonb_set(cells, array[g ->> 'idx'], jsonb_build_object('b', g ->> 'b', 'lv', lv));
      end loop;
    end if;
    if not (select bool_or(ee.vv ->> 'b' = 'castle') from jsonb_each(cells) ee(kk, vv)) is true then
      cells := jsonb_set(cells, array['0'], jsonb_build_object('b', 'castle', 'lv', 1));   -- siempre hay un Castillo
    end if;
    insert into public.player_buildings(user_id, server_id, cells) values (uid, p_server, cells)
      on conflict (user_id, server_id) do nothing;
    insert into public.player_resources(user_id, server_id, mult) values (uid, p_server, v_mult);
    foreach r in array array['food','wood','stone','gold'] loop
      v := floor(greatest(0, coalesce((p_seed -> 'res' ->> r)::numeric, 0)));
      if not isadm then v := least(v, rmax); end if;
      update public.player_resources set food = case when r = 'food' then v else food end, wood = case when r = 'wood' then v else wood end,
        stone = case when r = 'stone' then v else stone end, gold = case when r = 'gold' then v else gold end
        where user_id = uid and server_id = p_server;
    end loop;
    insert into public.res_ledger(user_id, server_id, reason, ref, delta)
      select uid, p_server, 'seed', null, jsonb_build_object('food', food, 'wood', wood, 'stone', stone, 'gold', gold) from public.player_resources where user_id = uid and server_id = p_server;
  end if;
  pr := app_private.res_accrue(uid, p_server);
  update public.player_resources set mult = v_mult where user_id = uid and server_id = p_server;   -- los multiplicadores nuevos valen desde ahora (la producción pasada se acumuló con los viejos)
  select * into pr from public.player_resources where user_id = uid and server_id = p_server;
  return app_private.res_payload(uid, p_server, pr);
end $$;

-- 7) res_spend: gasta recursos (el servidor comprueba saldo, motivo e importe) ----------------------------------------
create or replace function public.res_spend(p_server text, p_reason text, p_cost jsonb, p_ref text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rl public.res_rules; pr public.player_resources; r text; v numeric; neg jsonb := '{}'::jsonb; tot numeric := 0; have numeric;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rl from public.res_rules where reason = p_reason and kind = 'spend';
  if not found then raise exception 'bad_reason'; end if;
  if p_cost is null or jsonb_typeof(p_cost) <> 'object' then raise exception 'bad_cost'; end if;
  if p_ref is not null and length(p_ref) > 80 then raise exception 'bad_ref'; end if;
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  foreach r in array array['food','wood','stone','gold'] loop
    if p_cost ? r then
      if jsonb_typeof(p_cost -> r) <> 'number' then raise exception 'bad_cost'; end if;
      v := ceil((p_cost ->> r)::numeric);
      if v < 0 or v > rl.max_amount then raise exception 'bad_amount'; end if;
      if v > 0 then neg := neg || jsonb_build_object(r, v); tot := tot + v; end if;
    end if;
  end loop;
  if tot <= 0 then raise exception 'bad_cost'; end if;
  pr := app_private.res_accrue(uid, p_server);
  if p_ref is not null and exists (select 1 from public.res_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.ref = p_ref) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  foreach r in array array['food','wood','stone','gold'] loop
    if neg ? r then
      have := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
      if have < (neg ->> r)::numeric then
        return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_resources', 'lacking', r);
      end if;
    end if;
  end loop;
  update public.player_resources set
    food  = food  - coalesce((neg ->> 'food')::numeric, 0),  wood = wood - coalesce((neg ->> 'wood')::numeric, 0),
    stone = stone - coalesce((neg ->> 'stone')::numeric, 0), gold = gold - coalesce((neg ->> 'gold')::numeric, 0)
    where user_id = uid and server_id = p_server returning * into pr;
  insert into public.res_ledger(user_id, server_id, reason, ref, delta)
    values (uid, p_server, p_reason, left(p_ref, 80), (select jsonb_object_agg(key, -(value::numeric)) from jsonb_each_text(neg)));
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
end $$;

-- 8) res_earn: suma recursos por un motivo (tope por movimiento, por hora y sin repetir ref) -----------------------------
create or replace function public.res_earn(p_server text, p_reason text, p_amounts jsonb, p_ref text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rl public.res_rules; pr public.player_resources; r text; v numeric; pos jsonb := '{}'::jsonb; hr numeric; isadm boolean;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rl from public.res_rules where reason = p_reason and kind = 'earn';
  if not found then raise exception 'bad_reason'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 80 then raise exception 'bad_ref'; end if;
  if p_amounts is null or jsonb_typeof(p_amounts) <> 'object' then raise exception 'bad_amount'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  foreach r in array array['food','wood','stone','gold'] loop
    if p_amounts ? r then
      if jsonb_typeof(p_amounts -> r) <> 'number' then raise exception 'bad_amount'; end if;
      v := floor((p_amounts ->> r)::numeric);
      if v < 0 or v > rl.max_amount then raise exception 'bad_amount'; end if;
      if v > 0 then pos := pos || jsonb_build_object(r, v); end if;
    end if;
  end loop;
  if pos = '{}'::jsonb then raise exception 'bad_amount'; end if;
  pr := app_private.res_accrue(uid, p_server);
  if exists (select 1 from public.res_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.ref = p_ref) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  if rl.per_hour_cap is not null and not isadm then
    foreach r in array array['food','wood','stone','gold'] loop
      if pos ? r then
        select coalesce(sum((l.delta ->> r)::numeric), 0) into hr from public.res_ledger l
          where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.created_at > now() - interval '1 hour';
        if hr + (pos ->> r)::numeric > rl.per_hour_cap then
          return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'rate_limited', 'resource', r);
        end if;
      end if;
    end loop;
  end if;
  update public.player_resources set
    food  = food  + coalesce((pos ->> 'food')::numeric, 0),  wood = wood + coalesce((pos ->> 'wood')::numeric, 0),
    stone = stone + coalesce((pos ->> 'stone')::numeric, 0), gold = gold + coalesce((pos ->> 'gold')::numeric, 0)
    where user_id = uid and server_id = p_server returning * into pr;
  insert into public.res_ledger(user_id, server_id, reason, ref, delta) values (uid, p_server, p_reason, p_ref, pos);
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
end $$;

-- 9) res_admin_grant: SOLO cuentas de app_admins ---------------------------------------------------------------------
create or replace function public.res_admin_grant(p_server text, p_amount bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); pr public.player_resources;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000000 then raise exception 'bad_amount'; end if;
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);
  update public.player_resources set food = food + p_amount, wood = wood + p_amount, stone = stone + p_amount, gold = gold + p_amount
    where user_id = uid and server_id = p_server returning * into pr;
  insert into public.res_ledger(user_id, server_id, reason, ref, delta)
    values (uid, p_server, 'admin_grant', null, jsonb_build_object('food', p_amount, 'wood', p_amount, 'stone', p_amount, 'gold', p_amount));
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
end $$;

-- 10) Permisos: solo usuarios con sesión ---------------------------------------------------------------------------------
revoke all on function public.res_get(text, jsonb, jsonb) from public, anon;
revoke all on function public.res_spend(text, text, jsonb, text) from public, anon;
revoke all on function public.res_earn(text, text, jsonb, text) from public, anon;
revoke all on function public.res_admin_grant(text, bigint) from public, anon;
grant execute on function public.res_get(text, jsonb, jsonb) to authenticated;
grant execute on function public.res_spend(text, text, jsonb, text) to authenticated;
grant execute on function public.res_earn(text, text, jsonb, text) to authenticated;
grant execute on function public.res_admin_grant(text, bigint) to authenticated;
