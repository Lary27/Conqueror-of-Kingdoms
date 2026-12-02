-- ============================================================================
-- Conqueror of Kingdoms · Bloque R4.1 · Billetera de diamantes validada por el SERVIDOR
-- EJECUTAR: Supabase → SQL Editor (idempotente). Requiere el SQL anterior de la cartera (tabla player_wallet).
-- QUÉ HACE: El saldo OFICIAL de 💎 vive en player_wallet. El teléfono ya no puede fijarlo: solo puede pedir
--           "gastar" o "ganar" por un MOTIVO (reason) y el servidor valida contra la tabla wallet_rules
--           (importe máximo, tope por hora, una sola vez por referencia, saldo suficiente).
--           Cada movimiento queda en wallet_ledger (auditoría). Las referencias (ref) evitan cobrar/pagar dos veces.
-- ✏️ EDITAR: wallet_rules (topes y motivos). Se pueden cambiar con un UPDATE sin tocar el juego.
-- ⛔ NO TOCAR: nombres de funciones wallet_get / wallet_spend / wallet_earn / wallet_admin_grant (los usa wallet.js).
-- LÍMITE:   Las recompensas aún las calcula el teléfono (se acotan con topes). R4.4 las moverá al servidor.
-- ============================================================================

-- 1) Catálogo de reglas -------------------------------------------------------
create table if not exists public.wallet_rules (
  reason       text primary key,
  kind         text   not null check (kind in ('earn','spend')),
  max_amount   bigint not null check (max_amount > 0),   -- importe máximo por movimiento
  per_hour_cap bigint check (per_hour_cap > 0),          -- solo 'earn': máximo ganado por hora con este motivo
  note         text
);
alter table public.wallet_rules enable row level security;
drop policy if exists wallet_rules_read on public.wallet_rules;
create policy wallet_rules_read on public.wallet_rules for select to authenticated using (true);

insert into public.wallet_rules(reason, kind, max_amount, per_hour_cap, note) values
  -- Ganar 💎
  ('battle_loot',      'earn',  25,   600,  'Botín de batallas de asedio/rally'),
  ('campaign_stage',   'earn',  400,  1500, 'Etapas de campaña y primer jefe'),
  ('hero_story',       'earn',  500,  1000, 'Capítulos de historia de héroes (una vez por ref)'),
  ('tower_level',      'earn',  3000, 1500, 'Niveles de torre/desafío'),
  ('camp_tile',        'earn',  100,  600,  'Campamentos del mapa'),
  ('quest_reward',     'earn',  2000, 1500, 'Misiones y recompensas de logro'),
  ('daily_mail',       'earn',  3000, 3000, 'Recompensas diarias/buzón'),
  ('pvp_raid',         'earn',  100,  600,  'Botín de incursiones/asaltos'),
  ('sweep',            'earn',  1000, 1500, 'Barridos de campaña'),
  ('collection_daily', 'earn',  600,  1500, 'Recompensa diaria de colección'),
  ('expedition',       'earn',  600,  1500, 'Recompensas de expedición'),
  ('guild_join',       'earn',  500,  500,  'Recompensa por unirse a una alianza (la acredita claim_guild_join_reward)'),
  ('bank_payout',      'earn',  100000, null, 'Cobro de Tesorería: validado contra su depósito (hasta 3×)'),
  -- Gastar 💎
  ('shop_item',        'spend', 5000,  null, 'Tienda de la Forja / paquetes'),
  ('shop_energy',      'spend', 300,   null, 'Energía con diamantes'),
  ('shop_exp',         'spend', 3000,  null, 'Ítems de EXP'),
  ('shop_special',     'spend', 20000, null, 'Libros de guerra / Sellos de Bóveda'),
  ('gem_pack',         'spend', 100,   null, 'Paquetes pequeños (recursos/tropas)'),
  ('speedup',          'spend', 50000, null, 'Aceleraciones y construcción/investigación instantánea'),
  ('rename',           'spend', 5000,  null, 'Cambio de nombre'),
  ('row2_unlock',      'spend', 2000,  null, 'Segunda fila de construcción'),
  ('ransom',           'spend', 300,   null, 'Rescate del Líder'),
  ('alliance_create',  'spend', 600,   null, 'Crear alianza'),
  ('bank_deposit',     'spend', 100000, null, 'Depósito en la Tesorería')
on conflict (reason) do update set kind = excluded.kind, max_amount = excluded.max_amount,
  per_hour_cap = excluded.per_hour_cap, note = excluded.note;

-- 2) Libro de movimientos ------------------------------------------------------
create table if not exists public.wallet_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid   not null references auth.users(id) on delete cascade,
  server_id  text   not null references public.game_servers(id) on delete cascade,
  reason     text   not null,
  ref        text,
  delta      bigint not null,
  balance    bigint not null check (balance >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists wallet_ledger_ref_uq on public.wallet_ledger(user_id, server_id, reason, ref) where ref is not null;
create index if not exists wallet_ledger_recent_idx on public.wallet_ledger(user_id, server_id, reason, created_at desc);
alter table public.wallet_ledger enable row level security;
drop policy if exists wallet_ledger_read on public.wallet_ledger;
create policy wallet_ledger_read on public.wallet_ledger for select to authenticated using (user_id = (select auth.uid()));

-- 3) wallet_get: saldo oficial (la 1.ª vez crea la cartera con un saldo inicial acotado) --
create or replace function public.wallet_get(p_server text, p_seed bigint default 0)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  w public.player_wallet; isadm boolean;
  seed_cap constant bigint := 3000;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server;
  if not found then
    insert into public.player_wallet(user_id, server_id, gems)
      values (uid, p_server, case when isadm then greatest(0, coalesce(p_seed, 0)) else least(greatest(0, coalesce(p_seed, 0)), seed_cap) end)
      returning * into w;
    insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'seed', null, w.gems, w.gems);
  end if;
  return jsonb_build_object('gems', w.gems, 'server_now', now());
end $$;

-- 4) wallet_spend: gasta 💎 (el servidor comprueba motivo, importe y saldo) --------
create or replace function public.wallet_spend(p_server text, p_reason text, p_amount bigint, p_ref text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rl public.wallet_rules; w public.player_wallet; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rl from public.wallet_rules where reason = p_reason and kind = 'spend';
  if not found then raise exception 'bad_reason'; end if;
  if p_amount is null or p_amount < 1 or p_amount > rl.max_amount then raise exception 'bad_amount'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if p_ref is not null and exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.ref = p_ref) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'gems', w.gems);
  end if;
  if w.gems < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_gems', 'gems', w.gems);
  end if;
  newg := w.gems - p_amount;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, p_reason, left(p_ref, 80), -p_amount, newg);
  return jsonb_build_object('ok', true, 'gems', newg);
end $$;

-- 5) wallet_earn: gana 💎 (importe acotado por la regla, tope por hora, tope diario, sin repetir ref) --
create or replace function public.wallet_earn(p_server text, p_reason text, p_amount bigint, p_ref text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  rl public.wallet_rules; w public.player_wallet; isadm boolean;
  grant_amt bigint; used bigint; dep bigint; newg bigint;
  today date := (now() at time zone 'utc')::date;
  day_cap constant bigint := 20000;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into rl from public.wallet_rules where reason = p_reason and kind = 'earn';
  if not found then raise exception 'bad_reason'; end if;
  if p_ref is null or btrim(p_ref) = '' then raise exception 'ref_required'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'bad_amount'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.ref = left(p_ref, 80)) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'granted', 0, 'gems', w.gems);
  end if;

  grant_amt := least(p_amount, rl.max_amount);
  if p_reason = 'bank_payout' then   -- solo se cobra un depósito real hecho antes (mismo ref), una vez y hasta 3×
    select -l.delta into dep from public.wallet_ledger l
      where l.user_id = uid and l.server_id = p_server and l.reason = 'bank_deposit' and l.ref = left(p_ref, 80);
    if dep is null then return jsonb_build_object('ok', false, 'error', 'no_deposit', 'gems', w.gems); end if;
    grant_amt := least(grant_amt, dep * 3);
  end if;
  if w.gain_day <> today then w.gain_day := today; w.gain_today := 0; end if;
  if not isadm then
    if rl.per_hour_cap is not null then
      select coalesce(sum(l.delta), 0) into used from public.wallet_ledger l
        where l.user_id = uid and l.server_id = p_server and l.reason = p_reason and l.created_at > now() - interval '1 hour';
      grant_amt := least(grant_amt, greatest(0, rl.per_hour_cap - used));
    end if;
    if p_reason <> 'bank_payout' then grant_amt := least(grant_amt, greatest(0, day_cap - w.gain_today)); end if;
  end if;
  if grant_amt <= 0 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'granted', 0, 'gems', w.gems);
  end if;
  newg := w.gems + grant_amt;
  update public.player_wallet set gems = newg, synced_at = now(), gain_day = w.gain_day,
         gain_today = case when p_reason = 'bank_payout' then w.gain_today else w.gain_today + grant_amt end
   where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, p_reason, left(p_ref, 80), grant_amt, newg);
  return jsonb_build_object('ok', true, 'granted', grant_amt, 'gems', newg);
end $$;

-- 6) wallet_admin_grant: SOLO cuentas de app_admins (sustituye al botón +2000 del navegador) --
create or replace function public.wallet_admin_grant(p_server text, p_amount bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := (select auth.uid()); w public.player_wallet; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.app_admins a where a.user_id = uid) then raise exception 'not_admin'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000 then raise exception 'bad_amount'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  newg := w.gems + p_amount;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'admin_grant', null, p_amount, newg);
  return jsonb_build_object('ok', true, 'gems', newg);
end $$;

-- 7) La recompensa de unirse a una alianza la acredita el SERVIDOR (500 💎, una sola vez) --
create or replace function public.claim_guild_join_reward()
returns boolean language plpgsql security definer set search_path = '' as $$
declare n int; sid text; newg bigint;
begin
  if auth.uid() is null or not exists (select 1 from public.guild_members where user_id = auth.uid()) then return false; end if;
  insert into public.player_rewards (user_id, reward_id) values (auth.uid(), 'guild_join_500') on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    select gm.server_id into sid from public.guild_members gm where gm.user_id = auth.uid() limit 1;
    perform pg_advisory_xact_lock(hashtext('wallet:' || auth.uid()::text));
    update public.player_wallet set gems = gems + 500, synced_at = now() where user_id = auth.uid() and server_id = sid returning gems into newg;
    if newg is not null then
      insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (auth.uid(), sid, 'guild_join', 'guild_join_500', 500, newg);
    end if;
  end if;
  return n > 0;
end $$;

-- 8) Permisos: solo usuarios con sesión ------------------------------------------
revoke all on function public.wallet_get(text, bigint) from public, anon;
revoke all on function public.wallet_spend(text, text, bigint, text) from public, anon;
revoke all on function public.wallet_earn(text, text, bigint, text) from public, anon;
revoke all on function public.wallet_admin_grant(text, bigint) from public, anon;
revoke all on function public.claim_guild_join_reward() from public, anon;
grant execute on function public.wallet_get(text, bigint) to authenticated;
grant execute on function public.wallet_spend(text, text, bigint, text) to authenticated;
grant execute on function public.wallet_earn(text, text, bigint, text) to authenticated;
grant execute on function public.wallet_admin_grant(text, bigint) to authenticated;
grant execute on function public.claim_guild_join_reward() to authenticated;

-- 9) Crear alianza: el SERVIDOR cobra 600 💎 dentro de guild_create (atómico: si falla el alta, no se cobra) --
create or replace function public.guild_create(p_server text, p_name text, p_tag text, p_motto text, p_lang text, p_join_type text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); pname text; gid uuid; w public.player_wallet; newg bigint;
  cost constant bigint := 600;
begin
  if uid is null then raise exception 'Sesión requerida'; end if;
  select player_name into pname from public.server_members where user_id = uid and server_id = p_server;
  if pname is null then raise exception 'No perteneces a ese servidor'; end if;
  if exists (select 1 from public.guild_members where user_id = uid and server_id = p_server) then raise exception 'Ya perteneces a un gremio'; end if;
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found or w.gems < cost then raise exception 'Necesitas % 💎 para crear una alianza', cost; end if;
  insert into public.guilds (server_id, name, tag, motto, language, join_type, created_by)
    values (p_server, btrim(p_name), btrim(p_tag), coalesce(p_motto,''), coalesce(p_lang,'es'), p_join_type, uid) returning id into gid;
  insert into public.guild_members (guild_id, user_id, server_id, player_name, rank) values (gid, uid, p_server, pname, 5);
  newg := w.gems - cost;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, 'alliance_create', 'guild:' || gid::text, -cost, newg);
  return gid;
exception when unique_violation then raise exception 'Ese nombre o etiqueta ya está en uso en este servidor';
end $$;
revoke all on function public.guild_create(text,text,text,text,text,text) from public, anon;
grant execute on function public.guild_create(text,text,text,text,text,text) to authenticated;
