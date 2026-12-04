-- ════════════════════════════════════════════════════════════════════════════
-- REGALOS DE ADMIN POR ID (buzón de regalos) · Parte A de PANEL_REGALOS_ADMIN.md
-- QUÉ ES:    Un admin (tabla app_admins) envía un regalo a un jugador por su user_id; queda en el buzón `admin_gifts` (que a la vez es la
--            auditoría) y el JUGADOR lo reclama una sola vez con gift_claim. 💎, recursos y tropas se suman en el servidor; los ítems
--            (bolsas, aceleradores, libros, sellos) se devuelven al juego, que los agrega a su inventario local.
-- EDITAR:    gift_settings (topes por regalo, UPDATE de val).
-- SEGURO:    Idempotente. Solo AÑADE tablas y funciones; no cambia nada existente. Sin escritura directa: todo por RPC.
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.gift_settings (key text primary key, val numeric not null, note text);
alter table public.gift_settings enable row level security;
insert into public.gift_settings(key, val, note) values
  ('gems_max', 100000, 'Máx. 💎 por regalo'), ('res_max', 10000000, 'Máx. de CADA recurso por regalo'), ('troops_max', 100000, 'Máx. tropas por regalo'),
  ('speedup_max', 100000, 'Máx. minutos de acelerador por regalo'), ('books_max', 1000, 'Máx. libros de guerra por regalo'),
  ('seals_max', 1000, 'Máx. sellos de bóveda por regalo'), ('bag_qty_max', 100, 'Máx. bolsas por regalo')
on conflict (key) do nothing;

create table if not exists public.admin_gifts (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  server_id text not null,
  target_user uuid not null,
  created_by uuid not null,
  kind text not null check (kind in ('gems', 'resources', 'troops', 'item')),
  payload jsonb not null,
  message text,
  claimed_at timestamptz
);
create index if not exists admin_gifts_target_idx on public.admin_gifts (target_user, server_id, claimed_at);
alter table public.admin_gifts enable row level security;   -- sin políticas: solo se toca por RPC SECURITY DEFINER

create or replace function app_private.gift_set(p_key text) returns numeric language sql stable security definer set search_path = '' as $$
  select val from public.gift_settings where key = p_key $$;

-- 1) Confirmar el ID antes de enviar (solo admins)
create or replace function public.admin_gift_lookup(p_server text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); m public.server_members; c public.realm_castles;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  select * into m from public.server_members where user_id = p_user and server_id = p_server;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into c from public.realm_castles where user_id = p_user and server_id = p_server;
  return jsonb_build_object('ok', true, 'name', m.player_name, 'castle_level', c.level, 'power', c.power, 'guild', c.guild_tag, 'joined_at', m.joined_at);
end $$;

-- 2) Enviar un regalo (solo admins). payload según kind:
--    gems {amount} · resources {food,wood,stone,gold} · troops {troop_id, qty}
--    item {item:'speedup', minutes} | {item:'books', qty} | {item:'seals', qty} | {item:'bag', res:'food|wood|stone|gold', size, qty}
create or replace function public.admin_gift_send(p_server text, p_user uuid, p_kind text, p_payload jsonb, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); pl jsonb := '{}'::jsonb; k text; v numeric; gid bigint; it text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = p_user and m.server_id = p_server) then raise exception 'player_not_found'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'bad_payload'; end if;
  if p_kind = 'gems' then
    v := (p_payload ->> 'amount')::numeric;
    if v is null or v < 1 or v > app_private.gift_set('gems_max') then raise exception 'bad_amount'; end if;
    pl := jsonb_build_object('amount', floor(v)::bigint);
  elsif p_kind = 'resources' then
    foreach k in array array['food','wood','stone','gold'] loop
      v := coalesce((p_payload ->> k)::numeric, 0);
      if v < 0 or v > app_private.gift_set('res_max') then raise exception 'bad_amount'; end if;
      pl := pl || jsonb_build_object(k, floor(v)::bigint);
    end loop;
    if (pl ->> 'food')::bigint + (pl ->> 'wood')::bigint + (pl ->> 'stone')::bigint + (pl ->> 'gold')::bigint < 1 then raise exception 'bad_amount'; end if;
  elsif p_kind = 'troops' then
    k := p_payload ->> 'troop_id'; v := (p_payload ->> 'qty')::numeric;
    if k is null or not exists (select 1 from public.troop_rules t where t.troop_id = k) then raise exception 'bad_troop'; end if;
    if v is null or v < 1 or v > app_private.gift_set('troops_max') then raise exception 'bad_qty'; end if;
    pl := jsonb_build_object('troop_id', k, 'qty', floor(v)::bigint);
  elsif p_kind = 'item' then
    it := p_payload ->> 'item';
    if it = 'speedup' then
      v := (p_payload ->> 'minutes')::numeric;
      if v is null or v < 1 or v > app_private.gift_set('speedup_max') then raise exception 'bad_qty'; end if;
      pl := jsonb_build_object('item', 'speedup', 'minutes', floor(v)::bigint);
    elsif it in ('books', 'seals') then
      v := (p_payload ->> 'qty')::numeric;
      if v is null or v < 1 or v > app_private.gift_set(case when it = 'books' then 'books_max' else 'seals_max' end) then raise exception 'bad_qty'; end if;
      pl := jsonb_build_object('item', it, 'qty', floor(v)::bigint);
    elsif it = 'bag' then
      k := p_payload ->> 'res'; v := (p_payload ->> 'qty')::numeric;
      if k is null or k not in ('food','wood','stone','gold') then raise exception 'bad_item'; end if;
      if (p_payload ->> 'size')::bigint not in (15000, 30000, 50000, 100000, 500000, 1000000) then raise exception 'bad_item'; end if;
      if v is null or v < 1 or v > app_private.gift_set('bag_qty_max') then raise exception 'bad_qty'; end if;
      pl := jsonb_build_object('item', 'bag', 'res', k, 'size', (p_payload ->> 'size')::bigint, 'qty', floor(v)::bigint);
    else raise exception 'bad_item'; end if;
  else raise exception 'bad_kind'; end if;
  insert into public.admin_gifts(server_id, target_user, created_by, kind, payload, message)
    values (p_server, p_user, uid, p_kind, pl, left(nullif(btrim(coalesce(p_message, '')), ''), 140)) returning id into gid;
  return jsonb_build_object('ok', true, 'id', gid, 'kind', p_kind, 'payload', pl);
end $$;

-- 3) Historial para el panel (solo admins)
create or replace function public.admin_gift_history(p_server text, p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); res jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  select coalesce(jsonb_agg(x order by x.id desc), '[]'::jsonb) into res from (
    select g.id, g.created_at, g.target_user, m.player_name, g.kind, g.payload, g.message, g.claimed_at
      from public.admin_gifts g left join public.server_members m on m.user_id = g.target_user and m.server_id = g.server_id
     where g.server_id = p_server order by g.id desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) x;
  return jsonb_build_object('ok', true, 'gifts', res);
end $$;

-- 4) El jugador ve sus regalos pendientes
create or replace function public.gift_list(p_server text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); res jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'kind', g.kind, 'payload', g.payload, 'message', g.message, 'created_at', g.created_at) order by g.id), '[]'::jsonb)
    into res from public.admin_gifts g where g.target_user = uid and g.server_id = p_server and g.claimed_at is null;
  return jsonb_build_object('ok', true, 'gifts', res);
end $$;

-- 5) El jugador reclama UN regalo (una sola vez)
create or replace function public.gift_claim(p_server text, p_gift_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); g public.admin_gifts; w public.player_wallet; pr public.player_resources; pt public.player_troops;
  amt bigint; newg bigint; tid text; q bigint; newt jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into g from public.admin_gifts where id = p_gift_id and target_user = uid and server_id = p_server for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if g.claimed_at is not null then return jsonb_build_object('ok', true, 'duplicate', true, 'kind', g.kind); end if;
  if g.kind = 'gems' then
    amt := (g.payload ->> 'amount')::bigint;
    perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
    update public.player_wallet set gems = gems + amt, synced_at = now() where user_id = uid and server_id = p_server returning * into w;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_wallet'); end if;
    insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'gift', 'gift:' || g.id, amt, w.gems);
    update public.admin_gifts set claimed_at = now() where id = g.id;
    return jsonb_build_object('ok', true, 'kind', 'gems', 'gems', w.gems);
  elsif g.kind = 'resources' then
    perform pg_advisory_xact_lock(hashtext('res:' || uid::text));
    if not exists (select 1 from public.player_resources r where r.user_id = uid and r.server_id = p_server) then return jsonb_build_object('ok', false, 'error', 'no_resources'); end if;
    pr := app_private.res_accrue(uid, p_server);
    update public.player_resources set food = food + (g.payload ->> 'food')::bigint, wood = wood + (g.payload ->> 'wood')::bigint,
           stone = stone + (g.payload ->> 'stone')::bigint, gold = gold + (g.payload ->> 'gold')::bigint
     where user_id = uid and server_id = p_server returning * into pr;
    insert into public.res_ledger(user_id, server_id, reason, ref, delta) values (uid, p_server, 'gift', 'gift:' || g.id, g.payload);
    update public.admin_gifts set claimed_at = now() where id = g.id;
    return app_private.res_payload(uid, p_server, pr) || jsonb_build_object('ok', true, 'kind', 'resources');
  elsif g.kind = 'troops' then
    tid := g.payload ->> 'troop_id'; q := (g.payload ->> 'qty')::bigint;
    perform pg_advisory_xact_lock(hashtext('troops:' || uid::text));
    select * into pt from public.player_troops where user_id = uid and server_id = p_server for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'no_troops'); end if;
    newt := jsonb_set(pt.troops, array[tid], to_jsonb(coalesce((pt.troops ->> tid)::bigint, 0) + q));
    update public.player_troops set troops = newt, synced_at = now() where user_id = uid and server_id = p_server;
    insert into public.troop_ledger(user_id, server_id, kind, troop_id, qty) values (uid, p_server, 'gift', tid, q);
    update public.admin_gifts set claimed_at = now() where id = g.id;
    return jsonb_build_object('ok', true, 'kind', 'troops', 'troops', newt);
  else   -- item: el juego lo agrega a su inventario local
    update public.admin_gifts set claimed_at = now() where id = g.id;
    return jsonb_build_object('ok', true, 'kind', 'item', 'payload', g.payload);
  end if;
end $$;

revoke all on function public.admin_gift_lookup(text, uuid), public.admin_gift_send(text, uuid, text, jsonb, text), public.admin_gift_history(text, int),
                       public.gift_list(text), public.gift_claim(text, bigint) from public, anon;
grant execute on function public.admin_gift_lookup(text, uuid), public.admin_gift_send(text, uuid, text, jsonb, text), public.admin_gift_history(text, int),
                          public.gift_list(text), public.gift_claim(text, bigint) to authenticated;
