-- ============================================================================
-- supabase_reino_r4_4c.sql · R4.4c BARRIDOS DE CAMPAÑA EN EL SERVIDOR
-- QUÉ ES:    RPC progress_sweep(p_server, p_stage, p_times, p_rid). El teléfono solo dice «barrí la etapa n, t veces»; el SERVIDOR:
--              · exige que la etapa ya esté superada según player_progress.camp_cleared (R4.4b);
--              · acepta solo t = 1 o t = sweep_batch (10);
--              · cuenta los barridos del día (UTC) y rechaza pasarse de sweep_daily_max (admins sin tope);
--              · calcula él el importe: max(1, floor((10 + 2n) × sweep_gem_frac)) × t y lo paga con wallet_earn (motivo 'sweep');
--              · es idempotente por p_rid (un reintento por falta de red no paga dos veces).
-- EDITAR:    progress_settings (UPDATE de val, sin tocar el juego). Deben coincidir con SWEEP_CFG.gemFrac y ENERGY_CFG.sweepBatch de game.js.
-- NO TOCAR:  nombre y parámetros de progress_sweep (los usa wallet.js).
-- LÍMITES:   (1) La energía (⚡) y el botín no-💎 (EXP, libros, fragmentos) siguen locales. (2) Que el combate original se ganara
--            sigue informándolo el teléfono (R4.4b). Idempotente: se puede ejecutar más de una vez.
-- ============================================================================

alter table public.player_progress add column if not exists sweep_day   date;
alter table public.player_progress add column if not exists sweep_count int not null default 0 check (sweep_count >= 0);

insert into public.progress_settings(key, val, note) values
  ('sweep_gem_frac',  0.25, 'Barrido: 💎 por barrida = floor((camp_gem_base + camp_gem_per·n) × frac), mínimo 1 (SWEEP_CFG.gemFrac)'),
  ('sweep_batch',     10,   'Barrido: tamaño del lote grande (ENERGY_CFG.sweepBatch); solo se aceptan 1 o este valor'),
  ('sweep_daily_max', 80,   'Barridas máximas por día UTC (no admins). Energía: 200 máx + 240/día ÷ 12 ≈ 36 normales')
on conflict (key) do update set val = excluded.val, note = excluded.note;

create or replace function public.progress_sweep(p_server text, p_stage int, p_times int, p_rid text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid()); pr public.player_progress; isadm boolean;
  today date := (now() at time zone 'utc')::date;
  batch int := app_private.progress_set('sweep_batch')::int;
  dmax int := app_private.progress_set('sweep_daily_max')::int;
  used int; per bigint; amt bigint; pay jsonb; v_gems bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_rid is null or btrim(p_rid) = '' or length(p_rid) > 40 then raise exception 'rid_required'; end if;
  if p_times is null or p_times not in (1, batch) then raise exception 'bad_times'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  perform pg_advisory_xact_lock(hashtext('progress:' || uid::text));
  select * into pr from public.player_progress where user_id = uid and server_id = p_server for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_progress'); end if;
  select w.gems into v_gems from public.player_wallet w where w.user_id = uid and w.server_id = p_server;

  /* Reintento de una operación ya procesada: no se paga otra vez */
  if exists (select 1 from public.progress_ops o where o.user_id = uid and o.server_id = p_server and o.rid = p_rid) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'granted', 0, 'gems', coalesce(v_gems, 0),
                              'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;

  if p_stage is null or p_stage < 1 or p_stage > app_private.progress_set('camp_max')::int then
    return jsonb_build_object('ok', false, 'error', 'bad_stage', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;
  if p_stage > pr.camp_cleared then   -- solo se barren etapas ya superadas según el SERVIDOR
    return jsonb_build_object('ok', false, 'error', 'locked', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;

  used := case when pr.sweep_day = today then pr.sweep_count else 0 end;
  if not isadm and used + p_times > dmax then
    return jsonb_build_object('ok', false, 'error', 'sweep_limit', 'granted', 0, 'gems', coalesce(v_gems, 0), 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
  end if;

  per := greatest(1, floor((app_private.progress_set('camp_gem_base') + app_private.progress_set('camp_gem_per') * p_stage) * app_private.progress_set('sweep_gem_frac'))::bigint);
  amt := per * p_times;

  update public.player_progress set sweep_day = today, sweep_count = used + p_times, updated_at = now() where user_id = uid and server_id = p_server;
  insert into public.progress_ops(user_id, server_id, rid) values (uid, p_server, p_rid);
  delete from public.progress_ops o where o.user_id = uid and o.created_at < now() - interval '2 days';

  pay := public.wallet_earn(p_server, 'sweep', amt, 'sweep:' || p_rid);   -- topes por hora/día y libro de cuentas de siempre
  return jsonb_build_object('ok', true, 'amount', amt, 'granted', coalesce((pay ->> 'granted')::bigint, 0),
                            'gems', coalesce((pay ->> 'gems')::bigint, v_gems), 'pay_error', pay ->> 'error',
                            'sweeps_today', used + p_times, 'camp_cleared', pr.camp_cleared, 'tower_cleared', pr.tower_cleared);
end $$;

revoke all on function public.progress_sweep(text, int, int, text) from public, anon;
grant execute on function public.progress_sweep(text, int, int, text) to authenticated;
