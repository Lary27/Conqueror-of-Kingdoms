-- ════════════════════════════════════════════════════════════════════════════
-- R4.4f-2 · CIERRE: nadie puede llamar a wallet_earn desde el teléfono
-- ⚠️ APLICAR SOLO cuando el cliente nuevo (wallet.js + game.js de R4.4f) ya esté subido a GitHub. Si se aplica antes, el cliente
--    VIEJO no podrá cobrar la Tesorería (llama a wallet_earn directo).
-- Los RPC SECURITY DEFINER (reward_claim, progress_win, progress_sweep, battle_claim, bank_claim…) siguen pudiendo llamarla.
-- ════════════════════════════════════════════════════════════════════════════
revoke execute on function public.wallet_earn(text, text, bigint, text) from public, anon, authenticated;

-- wallet_rules: los motivos que siguen entrando por dentro vía wallet_earn conservan sus topes (campaign_stage, tower_level, sweep,
-- battle_loot, pvp_raid, camp_tile, bank_payout). Los de catálogo (hero_story, quest_reward, expedition, daily_mail, collection_daily)
-- los paga reward_claim directo al libro: no se borran por si algún RPC antiguo los consulta.
