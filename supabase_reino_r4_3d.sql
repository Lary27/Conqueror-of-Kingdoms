-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.3d-1 · INVESTIGACIÓN validada por el SERVIDOR (SQL)
-- RESPALDO EXACTO de la migración YA APLICADA `reino_r4_3d_investigacion_servidor` (versión 20261203221526),
-- copiada tal cual desde supabase_migrations.schema_migrations (31.904 caracteres, md5 9bb828298d6aafcf44b0577897a24cb1).
-- NO hace falta pegarlo otra vez en Supabase (es idempotente, pero ya está aplicado).
-- QUÉ HACE: tech_rules (33 nodos), player_tech (niveles oficiales), research_queue (una a la vez), RPC tech_get /
--   research_start / research_claim / research_skip / tech_admin_set, y REEMPLAZA res_rates / res_advance / res_accrue /
--   res_payload para que la producción por investigación (prod_*) y la capacidad (log_store) las calcule el servidor.
-- ✏️ EDITAR: build_settings (claves tech_* y seed_tech_lv_max) y tech_rules, con UPDATE. ⛔ NO TOCAR los ids de tech_rules
--   (deben coincidir con BRANCH_NODES de index.html; lo comprueba test_r43d2_investigacion.js).
-- ============================================================================

insert into public.build_settings(key, value, note) values
  ('tech_base_sec',       25,   'Investigación: segundos base del Nv.1'),
  ('tech_growth',         1.5,  'Investigación: el tiempo se multiplica por esto en cada nivel'),
  ('tech_min_sec',        10,   'Investigación: duración mínima (s)'),
  ('tech_time_red_max',   0.7,  'Investigación: reducción total máxima de tiempo (Tiempo Investigación + héroes + títulos)'),
  ('tech_time_other_max', 0.5,  'Investigación: reducción máxima de tiempo (héroes+títulos) que informa el teléfono'),
  ('tech_cost_red_max',   0.4,  'Investigación: reducción máxima de coste (héroes) que informa el teléfono'),
  ('tech_cost_base',      300,  'Investigación normal: coste base del recurso principal en el escalón 1, Nv.1'),
  ('tech_cost_tier',      3.4,  'Investigación normal: el coste se multiplica por esto en cada escalón (tier)'),
  ('tech_cost_lv',        4,    'Investigación normal: el coste se multiplica por esto en cada nivel'),
  ('tech_cost_sec',       0.6,  'Investigación normal: el recurso secundario cuesta esta fracción del principal'),
  ('tech_unlock_lv',      1.38, 'Desbloqueos T2–T5: el coste se multiplica por esto en cada nivel'),
  ('tech_instant_base',   10,   'Investigación instantánea: 💎 base'),
  ('tech_instant_lv',     5,    'Investigación instantánea: 💎 por nivel objetivo'),
  ('tech_instant_sec',    10,   'Investigación instantánea: +1 💎 por cada N segundos de duración'),
  ('tech_skip_min',       3,    'Acelerar investigación: mínimo de 💎'),
  ('tech_skip_sec',       10,   'Acelerar investigación: 1 💎 por cada N segundos que faltan'),
  ('seed_tech_lv_max',    2,    'Primera vez: nivel máximo por nodo que se acepta del teléfono (admins sin tope)')
on conflict (key) do update set value = excluded.value, note = excluded.note;
create table if not exists public.tech_rules (
  node_id      text primary key,
  branch       text    not null,
  mil          boolean not null default false,
  tier         int     not null check (tier between 1 and 10),
  max_lv       int     not null check (max_lv between 1 and 50),
  res_key      text    not null check (res_key in ('food','wood','stone','gold')),
  stat_type    text    not null,
  base_pct     numeric not null default 0,
  step_pct     numeric not null default 0,
  req_parent   text,
  req_node     text,
  req_warhall  boolean not null default false,
  req_military boolean not null default false,
  base_cost    jsonb
);
alter table public.tech_rules enable row level security;
drop policy if exists tech_rules_read on public.tech_rules;
create policy tech_rules_read on public.tech_rules for select to authenticated using (true);
insert into public.tech_rules(node_id, branch, mil, tier, max_lv, res_key, stat_type, base_pct, step_pct, req_parent, req_node, req_warhall, req_military, base_cost) values
  ('prod_food', 'prod', false, 1, 5, 'food', 'prod', 1, 1, null, null, false, false, null),
  ('gath_food', 'prod', false, 1, 5, 'food', 'gather', 1, 1, null, null, false, false, null),
  ('prod_wood', 'prod', false, 2, 5, 'wood', 'prod', 1, 1, null, null, false, false, null),
  ('gath_wood', 'prod', false, 2, 5, 'wood', 'gather', 1, 1, null, null, false, false, null),
  ('prod_stone', 'prod', false, 3, 5, 'stone', 'prod', 1, 1, null, null, false, false, null),
  ('gath_stone', 'prod', false, 3, 5, 'stone', 'gather', 1, 1, null, null, false, false, null),
  ('prod_gold', 'prod', false, 4, 5, 'gold', 'prod', 1, 1, null, null, false, false, null),
  ('gath_gold', 'prod', false, 4, 5, 'gold', 'gather', 1, 1, null, null, false, false, null),
  ('army_t2', 'army', false, 2, 1, 'wood', 'unlock', 0, 0, null, null, false, true, '{"food":250,"wood":250,"stone":200,"gold":180}'::jsonb),
  ('army_t3', 'army', false, 3, 1, 'food', 'unlock', 0, 0, null, 'army_t2', false, false, '{"food":500,"wood":500,"stone":420,"gold":380}'::jsonb),
  ('army_t4', 'army', false, 3, 1, 'stone', 'unlock', 0, 0, null, 'army_t3', true, false, '{"food":950,"wood":950,"stone":850,"gold":750}'::jsonb),
  ('army_t5', 'army', false, 4, 1, 'gold', 'unlock', 0, 0, null, 'army_t4', false, false, '{"food":1800,"wood":1800,"stone":1600,"gold":1500}'::jsonb),
  ('log_train', 'logistics', false, 1, 5, 'food', 'reduction', 2, 1, null, null, false, false, null),
  ('log_build', 'logistics', false, 1, 5, 'wood', 'reduction', 2, 1, null, null, false, false, null),
  ('log_tech', 'logistics', false, 2, 5, 'gold', 'reduction', 2, 1, null, null, false, false, null),
  ('log_cap', 'logistics', false, 2, 5, 'stone', 'capacity', 1, 0, null, null, false, false, null),
  ('log_speed', 'logistics', false, 3, 5, 'gold', 'speed', 2, 2, null, null, false, false, null),
  ('log_heal', 'logistics', false, 3, 5, 'food', 'recovery', 2, 1, null, null, false, false, null),
  ('log_store', 'logistics', false, 4, 5, 'stone', 'capacity', 5, 5, null, null, false, false, null),
  ('march_cap', 'logistics', false, 4, 5, 'wood', 'capacity', 3, 2, null, null, false, false, null),
  ('sq_atk', 'army', true, 1, 3, 'gold', 'attack', 2, 1, null, null, false, false, null),
  ('atk_infantry', 'army', true, 2, 3, 'food', 'attack', 2, 1, 'sq_atk', null, false, false, null),
  ('def_infantry', 'army', true, 3, 3, 'food', 'defense', 2, 1, 'atk_infantry', null, false, false, null),
  ('hp_infantry', 'army', true, 4, 3, 'food', 'health', 2, 1, 'def_infantry', null, false, false, null),
  ('atk_cavalry', 'army', true, 2, 3, 'wood', 'attack', 2, 1, 'sq_atk', null, false, false, null),
  ('def_cavalry', 'army', true, 3, 3, 'wood', 'defense', 2, 1, 'atk_cavalry', null, false, false, null),
  ('hp_cavalry', 'army', true, 4, 3, 'wood', 'health', 2, 1, 'def_cavalry', null, false, false, null),
  ('atk_artillery', 'army', true, 2, 3, 'stone', 'attack', 2, 1, 'sq_atk', null, false, false, null),
  ('def_artillery', 'army', true, 3, 3, 'stone', 'defense', 2, 1, 'atk_artillery', null, false, false, null),
  ('hp_artillery', 'army', true, 4, 3, 'stone', 'health', 2, 1, 'def_artillery', null, false, false, null),
  ('atk_siege', 'army', true, 2, 3, 'gold', 'attack', 2, 1, 'sq_atk', null, false, false, null),
  ('def_siege', 'army', true, 3, 3, 'gold', 'defense', 2, 1, 'atk_siege', null, false, false, null),
  ('hp_siege', 'army', true, 4, 3, 'gold', 'health', 2, 1, 'def_siege', null, false, false, null)
on conflict (node_id) do update set branch = excluded.branch, mil = excluded.mil, tier = excluded.tier, max_lv = excluded.max_lv,
  res_key = excluded.res_key, stat_type = excluded.stat_type, base_pct = excluded.base_pct, step_pct = excluded.step_pct,
  req_parent = excluded.req_parent, req_node = excluded.req_node, req_warhall = excluded.req_warhall,
  req_military = excluded.req_military, base_cost = excluded.base_cost;
create table if not exists public.player_tech (
  user_id   uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete cascade,
  levels    jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, server_id)
);
alter table public.player_tech enable row level security;
drop policy if exists player_tech_read on public.player_tech;
create policy player_tech_read on public.player_tech for select to authenticated using (user_id = (select auth.uid()));
create table if not exists public.research_queue (
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  node_id    text not null references public.tech_rules(node_id),
  target_lv  int  not null check (target_lv between 1 and 50),
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  total_sec  int  not null check (total_sec >= 0),
  primary key (user_id, server_id)
);
alter table public.research_queue enable row level security;
drop policy if exists research_queue_read on public.research_queue;
create policy research_queue_read on public.research_queue for select to authenticated using (user_id = (select auth.uid()));
create or replace function app_private.tech_pct(p_levels jsonb, p_node text)
returns numeric language sql stable set search_path = '' as $$
  select coalesce((
    select x.lv * t.base_pct + t.step_pct * x.lv * (x.lv - 1) / 2.0
    from public.tech_rules t
    cross join lateral (select least(t.max_lv, greatest(0, coalesce((p_levels ->> p_node)::int, 0))) as lv) x
    where t.node_id = p_node
  ), 0);
$$;
create or replace function app_private.tech_cost(p_node text, p_lv int, p_red numeric)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  t public.tech_rules; mult numeric; sk text; c jsonb;
  f numeric := 1 - least(app_private.build_setting('tech_cost_red_max', 0.4), greatest(coalesce(p_red, 0), 0));
begin
  select * into t from public.tech_rules where node_id = p_node;
  if not found then return null; end if;
  if t.base_cost is not null then
    mult := power(app_private.build_setting('tech_unlock_lv', 1.38), greatest(0, p_lv - 1))
            * case when t.tier >= 2 then power(t.tier::numeric, 3) * 10 else 1 end;
    select jsonb_object_agg(e.key, ceil(e.value::numeric * mult)) into c from jsonb_each_text(t.base_cost) e;
  else
    sk := case t.res_key when 'food' then 'wood' when 'wood' then 'stone' else 'gold' end;
    mult := app_private.build_setting('tech_cost_base', 300) * power(app_private.build_setting('tech_cost_tier', 3.4), t.tier - 1)
            * power(app_private.build_setting('tech_cost_lv', 4), greatest(0, p_lv - 1));
    c := jsonb_build_object(t.res_key, ceil(mult), sk, ceil(mult * app_private.build_setting('tech_cost_sec', 0.6)));
  end if;
  if f < 1 then
    select jsonb_object_agg(e.key, ceil(e.value::numeric * f)) into c from jsonb_each_text(c) e;
  end if;
  return c;
end $$;
create or replace function app_private.tech_secs(p_lv int, p_red numeric)
returns int language sql stable set search_path = '' as $$
  select greatest(app_private.build_setting('tech_min_sec', 10)::int,
    round(app_private.build_setting('tech_base_sec', 25) * power(app_private.build_setting('tech_growth', 1.5), greatest(0, p_lv - 1))
          * (1 - least(app_private.build_setting('tech_time_red_max', 0.7), greatest(coalesce(p_red, 0), 0))))::int);
$$;
revoke all on function app_private.tech_pct(jsonb, text) from public, anon, authenticated;
revoke all on function app_private.tech_cost(text, int, numeric) from public, anon, authenticated;
revoke all on function app_private.tech_secs(int, numeric) from public, anon, authenticated;
drop function if exists app_private.res_rates(jsonb, jsonb);
create or replace function app_private.res_rates(p_cells jsonb, p_mult jsonb, p_levels jsonb default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  c record; clv int := 1; L numeric; cbase numeric; rt jsonb; capsum numeric := 600; pm numeric := app_private.build_setting('prod_mult_max', 4);
  r text; sum_prod jsonb := '{"food":0,"wood":0,"stone":0,"gold":0}'::jsonb; rule public.building_rules; tb numeric; capb numeric := 1;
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
  if p_levels is not null then capb := 1 + app_private.tech_pct(p_levels, 'log_store') / 100; end if;
  rt := '{}'::jsonb;
  foreach r in array array['food','wood','stone','gold'] loop
    tb := case when p_levels is null then 1 else 1 + app_private.tech_pct(p_levels, 'prod_' || r) / 100 end;
    rt := rt || jsonb_build_object(r, round(((cbase + (sum_prod ->> r)::numeric * tb) * least(greatest(coalesce((p_mult ->> r)::numeric, 1), 1), pm)), 4));
  end loop;
  return jsonb_build_object('rates', rt, 'cap', round(capsum * capb * least(greatest(coalesce((p_mult ->> 'cap')::numeric, 1), 1), app_private.build_setting('cap_mult_max', 3))));
end $$;
revoke all on function app_private.res_rates(jsonb, jsonb, jsonb) from public, anon, authenticated;
drop function if exists app_private.res_advance(public.player_resources, jsonb, numeric);
create or replace function app_private.res_advance(p_res public.player_resources, p_cells jsonb, p_secs numeric, p_levels jsonb default null)
returns public.player_resources language plpgsql stable set search_path = '' as $$
declare pr public.player_resources := p_res; info jsonb; cap numeric; r text; cur numeric; nxt numeric;
begin
  if p_secs is null or p_secs <= 0 then return pr; end if;
  info := app_private.res_rates(p_cells, pr.mult, p_levels);
  cap := (info ->> 'cap')::numeric;
  foreach r in array array['food','wood','stone','gold'] loop
    cur := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
    nxt := case when cur < cap then least(cap, cur + ((info -> 'rates') ->> r)::numeric * p_secs) else cur end;
    if r = 'food' then pr.food := nxt; elsif r = 'wood' then pr.wood := nxt; elsif r = 'stone' then pr.stone := nxt; else pr.gold := nxt; end if;
  end loop;
  return pr;
end $$;
revoke all on function app_private.res_advance(public.player_resources, jsonb, numeric, jsonb) from public, anon, authenticated;
create or replace function app_private.res_accrue(p_uid uuid, p_server text)
returns public.player_resources language plpgsql security definer set search_path = '' as $$
declare
  pr public.player_resources; pb public.player_buildings; pt public.player_tech; v_cells jsonb; v_levels jsonb;
  t timestamptz; tend timestamptz; q record; changed boolean := false; tchanged boolean := false;
begin
  select * into pr from public.player_resources where user_id = p_uid and server_id = p_server for update;
  if not found then raise exception 'no_resources'; end if;
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server for update;
  select * into pt from public.player_tech where user_id = p_uid and server_id = p_server for update;
  v_cells := coalesce(pb.cells, '{}'::jsonb);
  v_levels := case when pt.user_id is null then null else pt.levels end;
  t := greatest(pr.updated_at, now() - make_interval(secs => app_private.build_setting('offline_max_sec', 604800)::float8));
  for q in
    select b.ends_at, 'b'::text as kind, b.slot::int as slot, b.idx, b.bld, b.target_lv, null::text as node
      from public.build_queue b where b.user_id = p_uid and b.server_id = p_server and b.ends_at <= now()
    union all
    select r.ends_at, 'r'::text, 0, 0, null::text, r.target_lv, r.node_id
      from public.research_queue r where r.user_id = p_uid and r.server_id = p_server and r.ends_at <= now()
    order by 1, 2, 3
  loop
    tend := greatest(t, q.ends_at);
    pr := app_private.res_advance(pr, v_cells, extract(epoch from (tend - t)), v_levels);
    t := tend;
    if q.kind = 'b' then
      v_cells := jsonb_set(v_cells, array[q.idx::text], jsonb_build_object('b', q.bld, 'lv', q.target_lv));
      changed := true;
      delete from public.build_queue where user_id = p_uid and server_id = p_server and slot = q.slot;
    else
      if v_levels is not null then
        v_levels := jsonb_set(v_levels, array[q.node], to_jsonb(q.target_lv));
        tchanged := true;
      end if;
      delete from public.research_queue where user_id = p_uid and server_id = p_server;
    end if;
  end loop;
  pr := app_private.res_advance(pr, v_cells, extract(epoch from (now() - t)), v_levels);
  if changed and pb.user_id is not null then
    update public.player_buildings set cells = v_cells, synced_at = now() where user_id = p_uid and server_id = p_server;
  end if;
  if tchanged and pt.user_id is not null then
    update public.player_tech set levels = v_levels, synced_at = now() where user_id = p_uid and server_id = p_server;
  end if;
  update public.player_resources set food = pr.food, wood = pr.wood, stone = pr.stone, gold = pr.gold, updated_at = now()
    where user_id = p_uid and server_id = p_server;
  pr.updated_at := now();
  return pr;
end $$;
revoke all on function app_private.res_accrue(uuid, text) from public, anon, authenticated;
create or replace function app_private.res_payload(p_uid uuid, p_server text, pr public.player_resources)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pb public.player_buildings; pt public.player_tech; info jsonb; qj jsonb; rj jsonb; v_levels jsonb;
begin
  select * into pb from public.player_buildings where user_id = p_uid and server_id = p_server;
  select * into pt from public.player_tech where user_id = p_uid and server_id = p_server;
  v_levels := case when pt.user_id is null then null else pt.levels end;
  info := app_private.res_rates(coalesce(pb.cells, '{}'::jsonb), pr.mult, v_levels);
  select coalesce(jsonb_agg(jsonb_build_object('slot', q.slot, 'idx', q.idx, 'bld', q.bld, 'target_lv', q.target_lv,
           'rem', greatest(0, ceil(extract(epoch from (q.ends_at - now()))))::int, 'total', q.total_sec) order by q.slot), '[]'::jsonb)
    into qj from public.build_queue q where q.user_id = p_uid and q.server_id = p_server;
  select jsonb_build_object('node', r.node_id, 'target_lv', r.target_lv,
           'rem', greatest(0, ceil(extract(epoch from (r.ends_at - now()))))::int, 'total', r.total_sec)
    into rj from public.research_queue r where r.user_id = p_uid and r.server_id = p_server;
  return jsonb_build_object('res', jsonb_build_object('food', floor(pr.food), 'wood', floor(pr.wood), 'stone', floor(pr.stone), 'gold', floor(pr.gold)),
    'rates', info -> 'rates', 'cap', info -> 'cap', 'buildings', coalesce(pb.cells, '{}'::jsonb), 'server_now', now(),
    'queue', qj, 'row2', coalesce(pb.row2, false), 'tech', v_levels, 'research', rj);
end $$;
revoke all on function app_private.res_payload(uuid, text, public.player_resources) from public, anon, authenticated;
create or replace function public.tech_get(p_server text, p_seed jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); isadm boolean; t record; lv int; v_lv jsonb := '{}'::jsonb; pr public.player_resources; pt public.player_tech;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  if not exists (select 1 from public.player_tech x where x.user_id = uid and x.server_id = p_server) then
    if p_seed is not null and jsonb_typeof(p_seed -> 'levels') = 'object' then
      for t in select tr.node_id, tr.max_lv from public.tech_rules tr loop
        continue when not (coalesce(p_seed -> 'levels' ->> t.node_id, '') ~ '^[0-9]{1,3}$');
        lv := least((p_seed -> 'levels' ->> t.node_id)::int, t.max_lv);
        if not isadm then lv := least(lv, app_private.build_setting('seed_tech_lv_max', 2)::int); end if;
        if lv > 0 then v_lv := v_lv || jsonb_build_object(t.node_id, lv); end if;
      end loop;
    end if;
    insert into public.player_tech(user_id, server_id, levels) values (uid, p_server, v_lv) on conflict do nothing;
  end if;
  if exists (select 1 from public.player_resources x where x.user_id = uid and x.server_id = p_server) then
    pr := app_private.res_accrue(uid, p_server);
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
  end if;
  select * into pt from public.player_tech where user_id = uid and server_id = p_server;
  return jsonb_build_object('ok', true, 'tech', pt.levels, 'research', null, 'server_now', now(), 'no_resources', true);
end $$;
create or replace function public.research_start(p_server text, p_node text, p_info jsonb default '{}'::jsonb, p_instant boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); t public.tech_rules; pr public.player_resources; pt public.player_tech; pb public.player_buildings; w public.player_wallet;
  v_levels jsonb; cur_lv int; tgt int; cred numeric; tred numeric; cost jsonb; dur int; r text; v numeric; have numeric; tot numeric := 0;
  gem_cost bigint := 0; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into t from public.tech_rules where node_id = p_node;
  if not found then raise exception 'bad_node'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);
  select * into pt from public.player_tech where user_id = uid and server_id = p_server;
  if pt.user_id is null then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'no_tech');
  end if;
  v_levels := pt.levels;
  select * into pb from public.player_buildings where user_id = uid and server_id = p_server;
  cur_lv := coalesce((v_levels ->> p_node)::int, 0);
  if cur_lv >= t.max_lv then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'max_level');
  end if;
  if exists (select 1 from public.research_queue q where q.user_id = uid and q.server_id = p_server) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'research_busy');
  end if;
  if t.req_military and exists (select 1 from public.tech_rules m where m.mil and coalesce((v_levels ->> m.node_id)::int, 0) < m.max_lv) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'locked', 'need', 'military');
  end if;
  if t.req_parent is not null and coalesce((v_levels ->> t.req_parent)::int, 0) < coalesce((select p.max_lv from public.tech_rules p where p.node_id = t.req_parent), 1) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'locked', 'need', 'parent');
  end if;
  if t.req_node is not null and coalesce((v_levels ->> t.req_node)::int, 0) <= 0 then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'locked', 'need', 'node');
  end if;
  if t.req_warhall and not exists (select 1 from jsonb_each(coalesce(pb.cells, '{}'::jsonb)) ee(kk, vv) where ee.vv ->> 'b' = 'warhall' and coalesce((ee.vv ->> 'lv')::int, 0) > 0) then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'locked', 'need', 'warhall');
  end if;
  tgt := cur_lv + 1;
  cred := least(greatest(coalesce((p_info ->> 'cost_red')::numeric, 0), 0), app_private.build_setting('tech_cost_red_max', 0.4));
  tred := app_private.tech_pct(v_levels, 'log_tech') / 100
          + least(greatest(coalesce((p_info ->> 'time_red')::numeric, 0), 0), app_private.build_setting('tech_time_other_max', 0.5));
  cost := app_private.tech_cost(p_node, tgt, cred);
  dur := app_private.tech_secs(tgt, tred);
  foreach r in array array['food','wood','stone','gold'] loop
    if cost ? r then
      v := (cost ->> r)::numeric; tot := tot + v;
      have := case r when 'food' then pr.food when 'wood' then pr.wood when 'stone' then pr.stone else pr.gold end;
      if have < v then
        return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_resources', 'lacking', r, 'cost', cost);
      end if;
    end if;
  end loop;
  if p_instant then
    gem_cost := (app_private.build_setting('tech_instant_base', 10) + tgt * app_private.build_setting('tech_instant_lv', 5)
                 + ceil(dur / app_private.build_setting('tech_instant_sec', 10)))::bigint;
    select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
    if not found then raise exception 'no_wallet'; end if;
    if w.gems < gem_cost then
      return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost, 'gem_cost', gem_cost);
    end if;
    newg := w.gems - gem_cost;
    update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
    insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance)
      values (uid, p_server, 'speedup', left('rnow:' || p_node || ':' || tgt || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint::text, 80), -gem_cost, newg);
  end if;
  update public.player_resources set
    food = food - coalesce((cost ->> 'food')::numeric, 0), wood = wood - coalesce((cost ->> 'wood')::numeric, 0),
    stone = stone - coalesce((cost ->> 'stone')::numeric, 0), gold = gold - coalesce((cost ->> 'gold')::numeric, 0)
    where user_id = uid and server_id = p_server returning * into pr;
  insert into public.res_ledger(user_id, server_id, reason, ref, delta)
    values (uid, p_server, 'research', left('rq:' || p_node || ':' || tgt || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint::text, 80),
            (select jsonb_object_agg(key, -(value::numeric)) from jsonb_each_text(cost)));
  insert into public.research_queue(user_id, server_id, node_id, target_lv, started_at, ends_at, total_sec)
    values (uid, p_server, p_node, tgt, now(), case when p_instant then now() else now() + make_interval(secs => dur) end, case when p_instant then 0 else dur end);
  if p_instant then pr := app_private.res_accrue(uid, p_server); end if;
  return app_private.res_payload(uid, p_server, pr)
    || jsonb_build_object('ok', true, 'node', p_node, 'target_lv', tgt, 'rem', case when p_instant then 0 else dur end, 'total', dur, 'cost', cost, 'gem_cost', gem_cost,
                          'gems', (select pw.gems from public.player_wallet pw where pw.user_id = uid and pw.server_id = p_server));
end $$;
create or replace function public.research_claim(p_server text)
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
create or replace function public.research_skip(p_server text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_resources; q public.research_queue; w public.player_wallet; rem int; gem_cost bigint; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  pr := app_private.res_accrue(uid, p_server);
  select * into q from public.research_queue where user_id = uid and server_id = p_server for update;
  if q.user_id is null then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'no_research');
  end if;
  rem := greatest(1, ceil(extract(epoch from (q.ends_at - now())))::int);
  gem_cost := greatest(app_private.build_setting('tech_skip_min', 3)::bigint, ceil(rem / app_private.build_setting('tech_skip_sec', 10))::bigint);
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if w.gems < gem_cost then
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'gem_cost', gem_cost);
  end if;
  newg := w.gems - gem_cost;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance)
    values (uid, p_server, 'speedup', left('rskip:' || q.node_id || ':' || q.target_lv || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint::text, 80), -gem_cost, newg);
  update public.research_queue set ends_at = now() where user_id = uid and server_id = p_server;
  pr := app_private.res_accrue(uid, p_server);
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'gem_cost', gem_cost, 'gems', newg);
end $$;
create or replace function public.tech_admin_set(p_server text, p_levels jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); t record; lv int; v_lv jsonb; pr public.player_resources;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
  insert into public.player_tech(user_id, server_id) values (uid, p_server) on conflict do nothing;
  pr := app_private.res_accrue(uid, p_server);
  select pt.levels into v_lv from public.player_tech pt where pt.user_id = uid and pt.server_id = p_server;
  if p_levels is not null and jsonb_typeof(p_levels) = 'object' then
    for t in select tr.node_id, tr.max_lv from public.tech_rules tr loop
      continue when not (coalesce(p_levels ->> t.node_id, '') ~ '^[0-9]{1,3}$');
      lv := least((p_levels ->> t.node_id)::int, t.max_lv);
      if lv > 0 then v_lv := v_lv || jsonb_build_object(t.node_id, lv); else v_lv := v_lv - t.node_id; end if;
    end loop;
  end if;
  update public.player_tech set levels = v_lv, synced_at = now() where user_id = uid and server_id = p_server;
  return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true);
end $$;
revoke all on function public.tech_get(text, jsonb) from public, anon;
revoke all on function public.research_start(text, text, jsonb, boolean) from public, anon;
revoke all on function public.research_claim(text) from public, anon;
revoke all on function public.research_skip(text) from public, anon;
revoke all on function public.tech_admin_set(text, jsonb) from public, anon;
grant execute on function public.tech_get(text, jsonb) to authenticated;
grant execute on function public.research_start(text, text, jsonb, boolean) to authenticated;
grant execute on function public.research_claim(text) to authenticated;
grant execute on function public.research_skip(text) to authenticated;
grant execute on function public.tech_admin_set(text, jsonb) to authenticated;
