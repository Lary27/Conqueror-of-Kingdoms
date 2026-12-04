-- ============================================================================
-- supabase_reino_r4_4e.sql · R4.4e RESTO DE FUENTES DE 💎 EN EL SERVIDOR
-- QUÉ ES:    Tres fuentes que aún usaban wallet_earn con importe del teléfono:
--            (1) CAMPAMENTOS del mapa (camp_tile): se reutiliza battle_claim (R4.4d) con 4 tipos nuevos camp:2/3/4/6 (importe,
--                ritmo y tope diario en battle_rewards, motivo camp_tile).
--            (2) TRONO (motivo expedition): Cofre del Soberano 300, Merced Real 60 y Gracia del Reino (15/30/50/80 según castillo)
--                por reward_claim, 1 vez por ciclo semanal (period 'weekly'; el ciclo empieza lunes 20:00 UTC, el teléfono manda
--                la fecha UTC del lunes). La Gracia comprueba el castillo del SERVIDOR y las 4 filas comparten grupo: solo una por ciclo.
--            (3) RECOMPENSA DIARIA DEL COLISEO (motivo daily_mail): 9 filas cold:1..9 (tramos de puesto), period 'backlog'
--                (día aceptado si está entre hoy-14 y hoy+1), una sola por día aunque se cambie de tramo (grupo 'cold').
--            Se amplía reward_catalog: columna grp, motivos expedition/daily_mail y period 'backlog'. reward_claim se REEMPLAZA
--            con el mismo comportamiento de antes para las filas sin grupo (once/daily/weekly).
-- EDITAR:    battle_rewards y reward_catalog (UPDATE de gems / min_secs / daily_max, sin tocar el juego). Deben coincidir con index.html.
-- NO TOCAR:  nombres y parámetros de battle_claim y reward_claim (los usa wallet.js).
-- LÍMITES:   (1) El Trono, el puesto del Coliseo y los campamentos se simulan en el teléfono: el servidor NO puede comprobar que eres el
--            Rey, que tu puesto es ese tramo ni que derrotaste el campamento. Aquí se cierran importe inventado, repetición, ritmo,
--            volumen y castillo mínimo de la Gracia. Máximo por cuenta: Trono 440/ciclo, Coliseo 500/día (antes lo frenaban solo
--            los topes de wallet_rules). (2) Los recursos y minutos de aceleración de grantReward y el botín de recursos de los
--            campamentos siguen locales. (3) collection_daily no tiene ningún llamador en el juego: sin cambios.
-- Idempotente: se puede ejecutar más de una vez.
-- ============================================================================

/* ── 1) Campamentos: nuevos tipos en battle_rewards ── */
alter table public.battle_rewards drop constraint if exists battle_rewards_reason_check;
alter table public.battle_rewards add constraint battle_rewards_reason_check check (reason in ('battle_loot', 'pvp_raid', 'camp_tile'));

insert into public.battle_rewards(kind, reason, gems, min_secs, daily_max, note) values
  ('camp:2', 'camp_tile', 12, 10, 30, 'Campamento Bárbaro Nv.2 (REALM_TILES barb_camp_1)'),
  ('camp:3', 'camp_tile', 18, 10, 30, 'Guarida de Bandidos Nv.3 (barb_den_1)'),
  ('camp:4', 'camp_tile', 25, 10, 30, 'Asalto de Merodeadores Nv.4 (barb_raid_1)'),
  ('camp:6', 'camp_tile', 45, 10, 30, 'Bastión Bárbaro Nv.6 (barb_bastion_1)')
on conflict (kind) do update set reason = excluded.reason, gems = excluded.gems, min_secs = excluded.min_secs,
  daily_max = excluded.daily_max, note = excluded.note;

/* ── 2) reward_catalog: grupo, motivos nuevos y period 'backlog' ── */
alter table public.reward_catalog add column if not exists grp text;
alter table public.reward_catalog drop constraint if exists reward_catalog_reason_check;
alter table public.reward_catalog add constraint reward_catalog_reason_check check (reason in ('quest_reward', 'campaign_stage', 'hero_story', 'expedition', 'daily_mail'));
alter table public.reward_catalog drop constraint if exists reward_catalog_period_check;
alter table public.reward_catalog add constraint reward_catalog_period_check check (period in ('once', 'daily', 'weekly', 'backlog'));

insert into public.reward_catalog(key, reason, gems, period, req, grp, note) values
  ('throne:chest',    'expedition', 300, 'weekly', null, null,            'Cofre del Soberano (REWARD_CHEST.gems), 1 por ciclo'),
  ('throne:merced',   'expedition',  60, 'weekly', null, null,            'Merced Real, lote del líder (REWARD_LOT.gems), 1 por ciclo'),
  ('throne:gracia:1', 'expedition',  15, 'weekly', '{"castle_lv":1}'::jsonb,  'throne:gracia', 'Gracia del Reino, castillo Nv.1+ (GRACIA_TIERS)'),
  ('throne:gracia:5', 'expedition',  30, 'weekly', '{"castle_lv":5}'::jsonb,  'throne:gracia', 'Gracia del Reino, castillo Nv.5+'),
  ('throne:gracia:10','expedition',  50, 'weekly', '{"castle_lv":10}'::jsonb, 'throne:gracia', 'Gracia del Reino, castillo Nv.10+'),
  ('throne:gracia:15','expedition',  80, 'weekly', '{"castle_lv":15}'::jsonb, 'throne:gracia', 'Gracia del Reino, castillo Nv.15+'),
  ('cold:1', 'daily_mail', 500, 'backlog', null, 'cold', 'Coliseo diario: Puesto 1 (COLISEUM_DAILY_REWARDS[0])'),
  ('cold:2', 'daily_mail', 400, 'backlog', null, 'cold', 'Coliseo diario: Puesto 2'),
  ('cold:3', 'daily_mail', 300, 'backlog', null, 'cold', 'Coliseo diario: Puesto 3'),
  ('cold:4', 'daily_mail', 200, 'backlog', null, 'cold', 'Coliseo diario: Puestos 4–10'),
  ('cold:5', 'daily_mail', 100, 'backlog', null, 'cold', 'Coliseo diario: Puestos 11–50'),
  ('cold:6', 'daily_mail',  75, 'backlog', null, 'cold', 'Coliseo diario: Puestos 51–100'),
  ('cold:7', 'daily_mail',  50, 'backlog', null, 'cold', 'Coliseo diario: Puestos 101–250'),
  ('cold:8', 'daily_mail',  25, 'backlog', null, 'cold', 'Coliseo diario: Puestos 251–500'),
  ('cold:9', 'daily_mail',  10, 'backlog', null, 'cold', 'Coliseo diario: Puestos 501–1000')
on conflict (key) do update set reason = excluded.reason, gems = excluded.gems, period = excluded.period, req = excluded.req,
  grp = excluded.grp, note = excluded.note;

/* ── 3) reward_claim: igual que antes (R4.4a) + grupo (una sola por periodo entre las filas del grupo) + period 'backlog' ── */
create or replace function public.reward_claim(p_server text, p_key text, p_period text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); c public.reward_catalog; w public.player_wallet; isadm boolean; v_ref text; pd date; v_base text;
  today date := (now() at time zone 'utc')::date; newg bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  select * into c from public.reward_catalog where key = p_key;
  if not found then raise exception 'bad_reward'; end if;
  v_base := coalesce(c.grp, c.key);   -- las filas de un mismo grupo comparten ref: solo una por periodo
  if c.period = 'once' then
    v_ref := v_base;
  else
    if p_period is null or p_period !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'bad_period'; end if;
    begin pd := p_period::date; exception when others then raise exception 'bad_period'; end;
    if c.period = 'daily' and abs(pd - today) > 1 then raise exception 'bad_period'; end if;
    if c.period = 'weekly' and (extract(isodow from pd) <> 1 or pd > today + 1 or pd < today - 8) then raise exception 'bad_period'; end if;
    if c.period = 'backlog' and (pd > today + 1 or pd < today - 14) then raise exception 'bad_period'; end if;
    v_ref := v_base || ':' || p_period;
  end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('wallet:' || uid::text));
  select * into w from public.player_wallet where user_id = uid and server_id = p_server for update;
  if not found then raise exception 'no_wallet'; end if;
  if exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = c.reason and l.ref = left(v_ref, 80)) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'granted', 0, 'gems', w.gems);
  end if;
  if c.period in ('daily', 'weekly') and exists (select 1 from public.wallet_ledger l where l.user_id = uid and l.server_id = p_server and l.reason = c.reason
       and left(l.ref, length(v_base) + 1) = v_base || ':' and l.ref > left(v_ref, 80)) then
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
