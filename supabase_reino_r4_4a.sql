-- ============================================================================
-- supabase_reino_r4_4a.sql · R4.4a IMPORTES FIJOS POR CATÁLOGO (recompensas de 💎 que el SERVIDOR calcula)
-- RESPALDO de lo YA APLICADO en la base (migración `reino_r4_4a_recompensas_fijas`, 3 dic 2026). Idempotente; no hace falta volver a ejecutarlo.
-- QUÉ ES:    Tabla reward_catalog (key = el mismo ref del libro de siempre: story:<héroe>:<k>, tut:4, boss:<n>, q:<id>) y RPC
--            reward_claim(p_server, p_key, p_period). El teléfono solo dice QUÉ recompensa reclama; el SERVIDOR pone el importe,
--            comprueba el requisito (`req`: castle_lv / any_bld_lv / food / troops, con SUS datos de edificios, recursos y tropas)
--            y paga una sola vez reutilizando wallet_ledger. Diarias/semanales: el teléfono manda el día / el lunes
--            ('AAAA-MM-DD'); el servidor solo acepta hoy±1 día (UTC) / un lunes de los últimos 8 días, y no deja cobrar un
--            periodo más viejo que otro ya cobrado.
-- EDITAR:    reward_catalog (UPDATE de gems / req o nuevas filas con INSERT, sin tocar el juego).
-- NO TOCAR:  nombre y parámetros de reward_claim (los usa wallet.js: walletClaim).
-- LÍMITES:   (1) Que el héroe tenga ★, que la misión diaria/semanal esté cumplida o que el jefe se haya vencido sigue
--            informándolo el teléfono (se cierra con R4.4b y con combates en el servidor). (2) wallet_earn sigue existiendo para
--            esos motivos hasta R4.4f. (3) Estas recompensas no cuentan para el tope diario de 20.000 (son únicas o periódicas y
--            de importe fijo). (4) Las cuentas de app_admins se saltan el requisito.
-- ============================================================================

create table if not exists public.reward_catalog (
  key    text primary key,
  reason text   not null check (reason in ('quest_reward','campaign_stage','hero_story')),
  gems   bigint not null check (gems between 1 and 100000),
  period text   not null default 'once' check (period in ('once','daily','weekly')),
  req    jsonb,
  note   text
);
alter table public.reward_catalog enable row level security;
drop policy if exists reward_catalog_read on public.reward_catalog;
create policy reward_catalog_read on public.reward_catalog for select to authenticated using (true);

insert into public.reward_catalog(key, reason, gems, period, req, note) values
  ('tut:4', 'quest_reward', 30, 'once', null, 'Tutorial: paso 4 (Castillo Nv.4)'),
  ('q:m1', 'quest_reward', 5, 'once', '{"food":150}'::jsonb, 'Misión: Primeros pasos'),
  ('q:m2', 'quest_reward', 10, 'once', '{"any_bld_lv":2}'::jsonb, 'Misión: Manos a la obra'),
  ('q:m3', 'quest_reward', 20, 'once', '{"troops":6}'::jsonb, 'Misión: Fuerza inicial'),
  ('q:m4', 'quest_reward', 75, 'once', '{"castle_lv":5}'::jsonb, 'Misión: Fortaleza en ascenso'),
  ('q:m5', 'quest_reward', 2000, 'once', '{"castle_lv":10}'::jsonb, 'Misión: Corazón del Reino'),
  ('q:m6', 'quest_reward', 5000, 'once', '{"castle_lv":25}'::jsonb, 'Misión: Soberano Supremo'),
  ('q:d1', 'quest_reward', 5, 'daily', null, 'Misión diaria d1'),
  ('q:d2', 'quest_reward', 5, 'daily', null, 'Misión diaria d2'),
  ('q:d3', 'quest_reward', 5, 'daily', null, 'Misión diaria d3'),
  ('q:d4', 'quest_reward', 5, 'daily', null, 'Misión diaria d4'),
  ('q:d5', 'quest_reward', 5, 'daily', null, 'Misión diaria d5'),
  ('q:d6', 'quest_reward', 5, 'daily', null, 'Misión diaria d6'),
  ('q:d7', 'quest_reward', 5, 'daily', null, 'Misión diaria d7'),
  ('q:d8', 'quest_reward', 5, 'daily', null, 'Misión diaria d8'),
  ('q:w1', 'quest_reward', 60, 'weekly', null, 'Misión semanal w1'),
  ('q:w2', 'quest_reward', 30, 'weekly', null, 'Misión semanal w2'),
  ('boss:5', 'campaign_stage', 50, 'once', null, 'Primer Jefe de la etapa 5'),
  ('boss:10', 'campaign_stage', 50, 'once', null, 'Primer Jefe de la etapa 10'),
  ('boss:15', 'campaign_stage', 50, 'once', null, 'Primer Jefe de la etapa 15'),
  ('boss:20', 'campaign_stage', 50, 'once', null, 'Primer Jefe de la etapa 20'),
  ('boss:25', 'campaign_stage', 50, 'once', null, 'Primer Jefe de la etapa 25'),
  ('story:nakroth:0', 'hero_story', 50, 'once', null, 'Historia nakroth capítulo 1'),
  ('story:nakroth:1', 'hero_story', 100, 'once', null, 'Historia nakroth capítulo 2'),
  ('story:nakroth:2', 'hero_story', 200, 'once', null, 'Historia nakroth capítulo 3'),
  ('story:nakroth:3', 'hero_story', 350, 'once', null, 'Historia nakroth capítulo 4'),
  ('story:nakroth:4', 'hero_story', 500, 'once', null, 'Historia nakroth capítulo 5'),
  ('story:aya:0', 'hero_story', 50, 'once', null, 'Historia aya capítulo 1'),
  ('story:aya:1', 'hero_story', 100, 'once', null, 'Historia aya capítulo 2'),
  ('story:aya:2', 'hero_story', 200, 'once', null, 'Historia aya capítulo 3'),
  ('story:aya:3', 'hero_story', 350, 'once', null, 'Historia aya capítulo 4'),
  ('story:aya:4', 'hero_story', 500, 'once', null, 'Historia aya capítulo 5'),
  ('story:elsu:0', 'hero_story', 50, 'once', null, 'Historia elsu capítulo 1'),
  ('story:elsu:1', 'hero_story', 100, 'once', null, 'Historia elsu capítulo 2'),
  ('story:elsu:2', 'hero_story', 200, 'once', null, 'Historia elsu capítulo 3'),
  ('story:elsu:3', 'hero_story', 350, 'once', null, 'Historia elsu capítulo 4'),
  ('story:elsu:4', 'hero_story', 500, 'once', null, 'Historia elsu capítulo 5'),
  ('story:florentino:0', 'hero_story', 50, 'once', null, 'Historia florentino capítulo 1'),
  ('story:florentino:1', 'hero_story', 100, 'once', null, 'Historia florentino capítulo 2'),
  ('story:florentino:2', 'hero_story', 200, 'once', null, 'Historia florentino capítulo 3'),
  ('story:florentino:3', 'hero_story', 350, 'once', null, 'Historia florentino capítulo 4'),
  ('story:florentino:4', 'hero_story', 500, 'once', null, 'Historia florentino capítulo 5'),
  ('story:veera:0', 'hero_story', 50, 'once', null, 'Historia veera capítulo 1'),
  ('story:veera:1', 'hero_story', 100, 'once', null, 'Historia veera capítulo 2'),
  ('story:veera:2', 'hero_story', 200, 'once', null, 'Historia veera capítulo 3'),
  ('story:veera:3', 'hero_story', 350, 'once', null, 'Historia veera capítulo 4'),
  ('story:veera:4', 'hero_story', 500, 'once', null, 'Historia veera capítulo 5'),
  ('story:capheny:0', 'hero_story', 50, 'once', null, 'Historia capheny capítulo 1'),
  ('story:capheny:1', 'hero_story', 100, 'once', null, 'Historia capheny capítulo 2'),
  ('story:capheny:2', 'hero_story', 200, 'once', null, 'Historia capheny capítulo 3'),
  ('story:capheny:3', 'hero_story', 350, 'once', null, 'Historia capheny capítulo 4'),
  ('story:capheny:4', 'hero_story', 500, 'once', null, 'Historia capheny capítulo 5'),
  ('story:thane:0', 'hero_story', 50, 'once', null, 'Historia thane capítulo 1'),
  ('story:thane:1', 'hero_story', 100, 'once', null, 'Historia thane capítulo 2'),
  ('story:thane:2', 'hero_story', 200, 'once', null, 'Historia thane capítulo 3'),
  ('story:thane:3', 'hero_story', 350, 'once', null, 'Historia thane capítulo 4'),
  ('story:thane:4', 'hero_story', 500, 'once', null, 'Historia thane capítulo 5'),
  ('story:tulen:0', 'hero_story', 50, 'once', null, 'Historia tulen capítulo 1'),
  ('story:tulen:1', 'hero_story', 100, 'once', null, 'Historia tulen capítulo 2'),
  ('story:tulen:2', 'hero_story', 200, 'once', null, 'Historia tulen capítulo 3'),
  ('story:tulen:3', 'hero_story', 350, 'once', null, 'Historia tulen capítulo 4'),
  ('story:tulen:4', 'hero_story', 500, 'once', null, 'Historia tulen capítulo 5'),
  ('story:rouie:0', 'hero_story', 50, 'once', null, 'Historia rouie capítulo 1'),
  ('story:rouie:1', 'hero_story', 100, 'once', null, 'Historia rouie capítulo 2'),
  ('story:rouie:2', 'hero_story', 200, 'once', null, 'Historia rouie capítulo 3'),
  ('story:rouie:3', 'hero_story', 350, 'once', null, 'Historia rouie capítulo 4'),
  ('story:rouie:4', 'hero_story', 500, 'once', null, 'Historia rouie capítulo 5'),
  ('story:violet:0', 'hero_story', 50, 'once', null, 'Historia violet capítulo 1'),
  ('story:violet:1', 'hero_story', 100, 'once', null, 'Historia violet capítulo 2'),
  ('story:violet:2', 'hero_story', 200, 'once', null, 'Historia violet capítulo 3'),
  ('story:violet:3', 'hero_story', 350, 'once', null, 'Historia violet capítulo 4'),
  ('story:violet:4', 'hero_story', 500, 'once', null, 'Historia violet capítulo 5'),
  ('story:zanis:0', 'hero_story', 50, 'once', null, 'Historia zanis capítulo 1'),
  ('story:zanis:1', 'hero_story', 100, 'once', null, 'Historia zanis capítulo 2'),
  ('story:zanis:2', 'hero_story', 200, 'once', null, 'Historia zanis capítulo 3'),
  ('story:zanis:3', 'hero_story', 350, 'once', null, 'Historia zanis capítulo 4'),
  ('story:zanis:4', 'hero_story', 500, 'once', null, 'Historia zanis capítulo 5'),
  ('story:raz:0', 'hero_story', 50, 'once', null, 'Historia raz capítulo 1'),
  ('story:raz:1', 'hero_story', 100, 'once', null, 'Historia raz capítulo 2'),
  ('story:raz:2', 'hero_story', 200, 'once', null, 'Historia raz capítulo 3'),
  ('story:raz:3', 'hero_story', 350, 'once', null, 'Historia raz capítulo 4'),
  ('story:raz:4', 'hero_story', 500, 'once', null, 'Historia raz capítulo 5')
on conflict (key) do update set reason = excluded.reason, gems = excluded.gems, period = excluded.period, req = excluded.req, note = excluded.note;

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
  return true;
end $$;
revoke all on function app_private.reward_req_ok(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.reward_claim(p_server text, p_key text, p_period text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); c public.reward_catalog; w public.player_wallet; isadm boolean; v_ref text; pd date;
  today date := (now() at time zone 'utc')::date; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into c from public.reward_catalog where key = p_key;
  if not found then raise exception 'bad_reward'; end if;
  if c.period = 'once' then
    v_ref := c.key;
  else
    if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad_period'; end if;
    begin pd := p_period::date; exception when others then raise exception 'bad_period'; end;
    if c.period = 'daily' and abs(pd - today) > 1 then raise exception 'bad_period'; end if;
    if c.period = 'weekly' and (extract(isodow from pd) <> 1 or pd > today + 1 or pd < today - 8) then raise exception 'bad_period'; end if;
    v_ref := c.key || ':' || p_period;
  end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = c.reason and l.ref = left(v_ref, 80)) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'granted', 0, 'gems', w.gems);
  end if;
  if c.period <> 'once' and exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = c.reason
       and left(l.ref, length(c.key) + 1) = c.key || ':' and l.ref > left(v_ref, 80)) then
    return jsonb_build_object('ok', false, 'error', 'period_old', 'granted', 0, 'gems', w.gems);
  end if;
  if not isadm and not app_private.reward_req_ok(uid, p_server, c.req) then
    return jsonb_build_object('ok', false, 'error', 'requirement', 'granted', 0, 'gems', w.gems);
  end if;
  newg := w.gems + c.gems;
  update public.player_wallet set gems = newg, synced_at = now() where user_id = uid and server_id = p_server;
  insert into public.wallet_ledger(user_id, server_id, reason, ref, delta, balance) values (uid, p_server, c.reason, left(v_ref, 80), c.gems, newg);
  return jsonb_build_object('ok', true, 'granted', c.gems, 'gems', newg);
end $$;
revoke all on function public.reward_claim(text, text, text) from public, anon;
grant execute on function public.reward_claim(text, text, text) to authenticated;
