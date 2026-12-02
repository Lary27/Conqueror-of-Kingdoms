-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.2a · Tropas validadas por el SERVIDOR (base + entrenamiento)
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere R4.1 (player_wallet, wallet_ledger, app_admins).
-- QUÉ HACE: El inventario OFICIAL de tropas vive en player_troops. El teléfono ya no puede fijarlo:
--           solo puede pedir "entrenar", "reclamar" o "acelerar". La hora de la cola la pone el SERVIDOR.
--           Acelerar cobra los 💎 en el servidor (precio calculado por el servidor, no por el teléfono).
-- ✏️ EDITAR: troop_rules (tiempo por tropa) y troop_settings (topes). Se cambian con UPDATE, sin tocar el juego.
-- ⛔ NO TOCAR: nombres de funciones troops_get / troops_train_start / troops_train_claim / troops_train_skip /
--              troops_admin_grant (las usará troops.js en R4.2b).
-- LÍMITE:   Los recursos y los cuarteles aún los valida el teléfono (R4.3). El servidor acota lote, tiempo mínimo
--           y tropas entrenadas por hora. Marchas, guarnición, bajas y botín llegan en R4.2c y R4.2d.
-- ============================================================================

-- 1) Catálogo de tropas (debe coincidir con TROOPS de index.html: id y timePerUnit) ------------------
create table if not exists public.troop_rules (
  troop_id      text primary key,
  cat           text not null check (cat in ('infantry','cavalry','artillery','siege')),
  tier          int  not null check (tier between 1 and 5),
  time_per_unit int  not null check (time_per_unit > 0)   -- segundos por tropa (sin reducciones)
);
alter table public.troop_rules enable row level security;
drop policy if exists troop_rules_read on public.troop_rules;
create policy troop_rules_read on public.troop_rules for select to authenticated using (true);

insert into public.troop_rules(troop_id, cat, tier, time_per_unit) values
  ('infantry','infantry',1,4),   ('cavalry','cavalry',1,6),   ('artillery','artillery',1,5),   ('siege','siege',1,8),
  ('infantry2','infantry',2,7),  ('cavalry2','cavalry',2,10), ('artillery2','artillery',2,9),  ('siege2','siege',2,13),
  ('infantry3','infantry',3,11), ('cavalry3','cavalry',3,14), ('artillery3','artillery',3,13), ('siege3','siege',3,18),
  ('infantry4','infantry',4,16), ('cavalry4','cavalry',4,20), ('artillery4','artillery',4,18), ('siege4','siege',4,24),
  ('infantry5','infantry',5,22), ('cavalry5','cavalry',5,28), ('artillery5','artillery',5,25), ('siege5','siege',5,34)
on conflict (troop_id) do update set cat = excluded.cat, tier = excluded.tier, time_per_unit = excluded.time_per_unit;

-- 2) Topes editables --------------------------------------------------------------------------------
create table if not exists public.troop_settings (
  key   text primary key,
  value numeric not null,
  note  text
);
alter table public.troop_settings enable row level security;
drop policy if exists troop_settings_read on public.troop_settings;
create policy troop_settings_read on public.troop_settings for select to authenticated using (true);

insert into public.troop_settings(key, value, note) values
  ('max_batch',        130,   'Lote máximo por entrenamiento (5 por nivel de cuartel × 25 + 5 de tecnología)'),
  ('min_time_factor',  0.25,  'Duración mínima = tiempo completo × este factor (el juego permite hasta -75%)'),
  ('train_per_hour',   2000,  'Tropas máximas que un jugador normal puede ponerse a entrenar por hora'),
  ('seed_per_id',      1000,  'Primera vez: máximo por tipo de tropa que se acepta del teléfono (admins sin tope)'),
  ('seed_total',       5000,  'Primera vez: máximo total de tropas que se acepta del teléfono (admins sin tope)'),
  ('skip_secs_per_gem',20,    'Acelerar: 1 💎 por cada tantos segundos que falten'),
  ('skip_min_gems',    2,     'Acelerar: coste mínimo en 💎')
on conflict (key) do update set value = excluded.value, note = excluded.note;

-- 3) Inventario, cola y libro de movimientos --------------------------------------------------------
create table if not exists public.player_troops (
  user_id   uuid not null references auth.users(id) on delete cascade,
  server_id text not null references public.game_servers(id) on delete cascade,
  troops    jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  primary key (user_id, server_id)
);
alter table public.player_troops enable row level security;
drop policy if exists player_troops_read on public.player_troops;
create policy player_troops_read on public.player_troops for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.troop_queue (
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  cat        text not null check (cat in ('infantry','cavalry','artillery','siege')),
  troop_id   text not null references public.troop_rules(troop_id),
  qty        int  not null check (qty > 0),
  started_at timestamptz not null default now(),
  ends_at    timestamptz not null,
  primary key (user_id, server_id, cat)
);
alter table public.troop_queue enable row level security;
drop policy if exists troop_queue_read on public.troop_queue;
create policy troop_queue_read on public.troop_queue for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.troop_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  server_id  text not null references public.game_servers(id) on delete cascade,
  kind       text not null,          -- seed | train | claim | skip | admin_grant
  troop_id   text,
  qty        bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists troop_ledger_recent_idx on public.troop_ledger(user_id, server_id, kind, created_at desc);
alter table public.troop_ledger enable row level security;
drop policy if exists troop_ledger_read on public.troop_ledger;
create policy troop_ledger_read on public.troop_ledger for select to authenticated using (user_id = (select auth.uid()));

-- 4) Ayudante privado: leer un tope --------------------------------------------------------------
create schema if not exists app_private;
create or replace function app_private.troop_setting(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.troop_settings s where s.key = p_key), p_default);
$$;
revoke all on function app_private.troop_setting(text, numeric) from public, anon, authenticated;

-- 5) troops_get: inventario + cola (la 1.ª vez crea el inventario con un saldo inicial acotado) -------
create or replace function public.troops_get(p_server text, p_seed jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  isadm boolean; pt public.player_troops; seeded jsonb := '{}'::jsonb;
  r record; v numeric; run bigint := 0; per_id numeric; tot numeric; q jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server;
  if not found then
    per_id := app_private.troop_setting('seed_per_id', 1000);
    tot    := app_private.troop_setting('seed_total', 5000);
    if p_seed is not null and jsonb_typeof(p_seed) = 'object' then
      for r in select tr.troop_id from public.troop_rules tr order by tr.tier desc, tr.troop_id loop
        if jsonb_typeof(p_seed -> r.troop_id) = 'number' then
          v := floor(greatest(0, (p_seed ->> r.troop_id)::numeric));
          if not isadm then v := least(v, per_id, greatest(0, tot - run)); end if;
          if v > 0 then seeded := seeded || jsonb_build_object(r.troop_id, v::bigint); run := run + v::bigint; end if;
        end if;
      end loop;
    end if;
    insert into public.player_troops(user_id, server_id, troops) values (uid, p_server, seeded) returning * into pt;
    insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'seed', null, run);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'cat', tq.cat, 'troop_id', tq.troop_id, 'qty', tq.qty,
           'rem',   greatest(0, ceil(extract(epoch from (tq.ends_at - now()))))::int,
           'total', greatest(1, ceil(extract(epoch from (tq.ends_at - tq.started_at))))::int)), '[]'::jsonb)
    into q from public.troop_queue tq where tq.user_id = uid and tq.server_id = p_server;
  return jsonb_build_object('troops', pt.troops, 'queue', q, 'server_now', now());
end $$;

-- 6) troops_train_start: pone un lote en la cola (hora y límites del SERVIDOR) --------------------------
-- p_duration = segundos que calcula el teléfono con sus investigaciones; el servidor lo acota entre
-- el mínimo permitido y el tiempo completo.
create or replace function public.troops_train_start(p_server text, p_troop_id text, p_qty int, p_duration int)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  isadm boolean; rl public.troop_rules; full_t int; min_t int; dur int; used bigint; per_hour numeric;
  maxb numeric := app_private.troop_setting('max_batch', 130);
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rl from public.troop_rules where troop_id = p_troop_id;
  if not found then raise exception 'bad_troop'; end if;
  if p_qty is null or p_qty < 1 or p_qty > maxb then raise exception 'bad_qty'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  if not exists (select 1 from public.player_troops where user_id = uid and server_id = p_server) then raise exception 'no_troops'; end if;
  if exists (select 1 from public.troop_queue where user_id = uid and server_id = p_server and cat = rl.cat) then
    return jsonb_build_object('ok', false, 'error', 'queue_busy');
  end if;
  if not isadm then
    per_hour := app_private.troop_setting('train_per_hour', 2000);
    select coalesce(sum(l.qty), 0) into used from public.troop_ledger l
      where l.user_id = uid and l.server_id = p_server and l.kind = 'train' and l.created_at > now() - interval '1 hour';
    if used + p_qty > per_hour then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  end if;
  full_t := rl.time_per_unit * p_qty;
  min_t  := greatest(1, ceil(full_t * app_private.troop_setting('min_time_factor', 0.25))::int);
  dur    := least(full_t, greatest(min_t, coalesce(p_duration, full_t)));
  insert into public.troop_queue(user_id, server_id, cat, troop_id, qty, started_at, ends_at)
    values (uid, p_server, rl.cat, p_troop_id, p_qty, now(), now() + make_interval(secs => dur));
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'train', p_troop_id, p_qty);
  return jsonb_build_object('ok', true, 'cat', rl.cat, 'troop_id', p_troop_id, 'qty', p_qty, 'rem', dur, 'total', dur);
end $$;

-- 7) troops_train_claim: entrega el lote SOLO si el servidor ya vio terminar el tiempo ------------------
create or replace function public.troops_train_claim(p_server text, p_cat text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  tq public.troop_queue; pt public.player_troops; rem int; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into tq from public.troop_queue where user_id = uid and server_id = p_server and cat = p_cat for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_queue'); end if;
  rem := greatest(0, ceil(extract(epoch from (tq.ends_at - now()))))::int;
  if rem > 1 then return jsonb_build_object('ok', false, 'error', 'not_ready', 'rem', rem); end if;   -- 1 s de tolerancia
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  newt := jsonb_set(pt.troops, array[tq.troop_id], to_jsonb(coalesce((pt.troops ->> tq.troop_id)::bigint, 0) + tq.qty));
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  delete from public.troop_queue where user_id = uid and server_id = p_server and cat = p_cat;
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'claim', tq.troop_id, tq.qty);
  return jsonb_build_object('ok', true, 'troop_id', tq.troop_id, 'qty', tq.qty, 'troops', newt);
end $$;

-- 8) troops_train_skip: acelera pagando 💎; el precio lo calcula el SERVIDOR con el tiempo que falta ------
create or replace function public.troops_train_skip(p_server text, p_cat text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  tq public.troop_queue; pt public.player_troops; w public.player_wallet; rem int; cost bigint; newg bigint; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));   -- mismo orden de bloqueo que la billetera
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into tq from public.troop_queue where user_id = uid and server_id = p_server and cat = p_cat for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_queue'); end if;
  rem := greatest(0, ceil(extract(epoch from (tq.ends_at - now()))))::int;
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if rem > 1 then
    if not found then raise exception 'no_wallet'; end if;
    cost := greatest(app_private.troop_setting('skip_min_gems', 2)::bigint,
                     ceil(rem / app_private.troop_setting('skip_secs_per_gem', 20))::bigint);
    if w.gems < cost then return jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems, 'cost', cost); end if;
    newg := w.gems - cost;
    update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
    insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance)
      values (uid, p_server, 'speedup', left('troopskip:' || p_cat || ':' || extract(epoch from tq.started_at)::bigint::text, 80), -cost, newg);
  else
    cost := 0; newg := w.gems;
  end if;
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  newt := jsonb_set(pt.troops, array[tq.troop_id], to_jsonb(coalesce((pt.troops ->> tq.troop_id)::bigint, 0) + tq.qty));
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  delete from public.troop_queue where user_id = uid and server_id = p_server and cat = p_cat;
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'skip', tq.troop_id, tq.qty);
  return jsonb_build_object('ok', true, 'cost', cost, 'gems', newg, 'troop_id', tq.troop_id, 'qty', tq.qty, 'troops', newt);
end $$;

-- 9) troops_admin_grant: SOLO cuentas de app_admins (sustituye al botón "+1000 tropas" del navegador) -----
create or replace function public.troops_admin_grant(p_server text, p_troop_id text, p_qty bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); pt public.player_troops; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  if not exists (select 1 from public.troop_rules where troop_id = p_troop_id) then raise exception 'bad_troop'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 100000 then raise exception 'bad_qty'; end if;
  perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
  select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_troops'; end if;
  newt := jsonb_set(pt.troops, array[p_troop_id], to_jsonb(coalesce((pt.troops ->> p_troop_id)::bigint, 0) + p_qty));
  update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'admin_grant', p_troop_id, p_qty);
  return jsonb_build_object('ok', true, 'troops', newt);
end $$;

-- 10) Permisos: solo usuarios con sesión ----------------------------------------------------------------
revoke all on function public.troops_get(text, jsonb) from public, anon;
revoke all on function public.troops_train_start(text, text, int, int) from public, anon;
revoke all on function public.troops_train_claim(text, text) from public, anon;
revoke all on function public.troops_train_skip(text, text) from public, anon;
revoke all on function public.troops_admin_grant(text, text, bigint) from public, anon;
grant execute on function public.troops_get(text, jsonb) to authenticated;
grant execute on function public.troops_train_start(text, text, int, int) to authenticated;
grant execute on function public.troops_train_claim(text, text) to authenticated;
grant execute on function public.troops_train_skip(text, text) to authenticated;
grant execute on function public.troops_admin_grant(text, text, bigint) to authenticated;
