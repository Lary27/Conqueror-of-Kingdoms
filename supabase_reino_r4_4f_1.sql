-- ════════════════════════════════════════════════════════════════════════════
-- R4.4f-1 · Cobro de la Tesorería en un RPC propio: bank_claim
-- QUÉ ES:    Último llamador que quedaba de wallet_earn desde el teléfono (motivo bank_payout). bank_claim(p_server, p_ref, p_amount)
--            exige un depósito REAL hecho antes (mismo ref en wallet_ledger), que hayan pasado bank_min_secs desde ese depósito
--            (hora del SERVIDOR; los admins se saltan el plazo) y paga con wallet_earn (una sola vez por ref y hasta 3× el depósito).
-- EDITAR:    progress_settings.bank_min_secs (180 = 3 días del simulador de 60 s/día, el plan más corto). UPDATE de val.
-- SEGURO:    Idempotente. Solo AÑADE una función y un ajuste: no cambia nada para el cliente viejo.
-- ════════════════════════════════════════════════════════════════════════════
insert into public.progress_settings(key, val, note) values
  ('bank_min_secs', 180, 'Tesorería: segundos mínimos desde el depósito hasta poder cobrar (plan más corto = 3 días × 60 s)')
on conflict (key) do nothing;

create or replace function public.bank_claim(p_server text, p_ref text, p_amount bigint)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  isadm boolean; dep_at timestamptz; minsecs numeric := app_private.progress_set('bank_min_secs');
  pay jsonb; v_gems bigint;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.server_members m where m.user_id = uid and m.server_id = p_server) then raise exception 'not_member'; end if;
  if p_ref is null or btrim(p_ref) = '' or length(p_ref) > 80 then raise exception 'ref_required'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'bad_amount'; end if;
  isadm := exists (select 1 from public.app_admins a where a.user_id = uid);
  select w.gems into v_gems from public.player_wallet w where w.user_id = uid and w.server_id = p_server;
  if v_gems is null then return jsonb_build_object('ok', false, 'error', 'no_wallet'); end if;

  select l.created_at into dep_at from public.wallet_ledger l
    where l.user_id = uid and l.server_id = p_server and l.reason = 'bank_deposit' and l.ref = left(p_ref, 80);
  if dep_at is null then return jsonb_build_object('ok', false, 'error', 'no_deposit', 'gems', v_gems); end if;
  if not isadm and now() < dep_at + make_interval(secs => coalesce(minsecs, 180)::double precision) then
    return jsonb_build_object('ok', false, 'error', 'too_soon', 'gems', v_gems);
  end if;

  pay := public.wallet_earn(p_server, 'bank_payout', p_amount, left(p_ref, 80));   -- una vez por ref, hasta 3× el depósito, libro de cuentas
  return jsonb_build_object('ok', coalesce((pay ->> 'ok')::boolean, false), 'granted', coalesce((pay ->> 'granted')::bigint, 0),
                            'gems', coalesce((pay ->> 'gems')::bigint, v_gems), 'duplicate', coalesce((pay ->> 'duplicate')::boolean, false),
                            'error', pay ->> 'error');
end $$;

revoke all on function public.bank_claim(text, text, bigint) from public, anon;
grant execute on function public.bank_claim(text, text, bigint) to authenticated;
