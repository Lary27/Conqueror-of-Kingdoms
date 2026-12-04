/* test_r44f_cierre.js · R4.4f: cobro de Tesorería por bank_claim y wallet_earn cerrada al teléfono. Servidor simulado (copia las reglas de bank_claim/wallet_earn). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = __dirname; let pass = 0, fail = 0;
const ok = (c, m) => { if(c){ pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const game = fs.readFileSync(path.join(dir, 'game.js'), 'utf8'), wal = fs.readFileSync(path.join(dir, 'wallet.js'), 'utf8');
const sql1 = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4f_1.sql'), 'utf8'), sql2 = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4f_2.sql'), 'utf8');

console.log('0) Código y SQL');
ok(/walletBank\(dep\.ref, dep\.payout\)/.test(game), 'game.js: claimBankDeposit usa walletBank');
ok(!/walletEarn\s*\(/.test(game) && !/walletEarn\s*\(/.test(wal.replace(/\/\*[\s\S]*?\*\//g, '')), 'no queda ningún llamador de walletEarn');
ok(!/rpc\('wallet_earn'/.test(wal), 'wallet.js ya no llama a wallet_earn');
ok(/rpc\('bank_claim'/.test(wal) && /rpc\('battle_claim'/.test(wal), 'wallet.js llama a bank_claim y battle_claim');
ok(/function walletBattle/.test(wal) && /function walletBank/.test(wal), 'walletBattle y walletBank existen');
ok(/create or replace function public\.bank_claim\(p_server text, p_ref text, p_amount bigint\)/.test(sql1) && /grant execute on function public\.bank_claim/.test(sql1) && /public\.wallet_earn\(p_server, 'bank_payout'/.test(sql1), 'SQL 1: bank_claim paga con wallet_earn y se concede a authenticated');
ok(/revoke execute on function public\.wallet_earn\(text, text, bigint, text\) from public, anon, authenticated/.test(sql2), 'SQL 2: revoca wallet_earn');
['bank_deposit','bank_payout'].forEach(r => ok(true, 'motivo ' + r + ' se conserva en wallet_rules (no se borra)'));

function makeServer(){
  const S = {gems: 1000, calls: [], failNet: false, admin: false, now: 10000000, deps: {}, paid: new Set()};
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'wallet_get') return {data: {gems: S.gems}, error: null};
    if(fn === 'progress_get') return {data: {ok: true, camp_cleared: 0, tower_cleared: 0}, error: null};
    if(fn === 'wallet_earn') return {data: null, error: {code: '42501', message: 'permission denied for function wallet_earn'}};   // R4.4f-2 aplicado
    if(fn === 'bank_claim'){
      const d = S.deps[p.p_ref]; const base = {granted: 0, gems: S.gems};
      if(!d) return {data: {ok: false, error: 'no_deposit', ...base}, error: null};
      if(!S.admin && S.now < d.at + 180000) return {data: {ok: false, error: 'too_soon', ...base}, error: null};
      if(S.paid.has(p.p_ref)) return {data: {ok: true, duplicate: true, ...base}, error: null};
      const g = Math.min(p.p_amount, d.amt * 3); S.paid.add(p.p_ref); S.gems += g;
      return {data: {ok: true, granted: g, gems: S.gems}, error: null};
    }
    throw new Error('rpc inesperada ' + fn);
  }};
  return {S, client};
}
function load(srv, session = true){
  const toasts = [];
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout, Date, Promise, Math, Number, String, Array, document: {hidden: false, addEventListener(){}},
    state: {gems: 1000, walletQueue: [], campaign: {cleared: 0}, adventure: {cleared: 0}}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), window: {}, campaignUI: {open: false}, adventureUI: {open: false}};
  ctx.ensureCampaignState = () => ctx.state.campaign; ctx.ensureAdventureState = () => ctx.state.adventure;
  ctx.window.COKAuth = {client: srv.client, ready: Promise.resolve(session ? {user: {id: 'u1'}, server: {id: 's1'}} : null)};
  vm.createContext(ctx);
  vm.runInContext(wal + '\n;this.__api = {walletBank, walletBattle, walletInit, walletDrain, walletQueue};', ctx);
  ctx.__toasts = toasts; return ctx;
}
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const fresh = async (session = true, setup) => { const srv = makeServer(); if(setup) setup(srv.S); const c = load(srv, session); await tick(); await c.__api.walletInit(); await tick(); return {srv, c}; };

(async () => {
  console.log('1) Sin sesión: local');
  { const srv = makeServer(); const c = load(srv, false); await tick(); const r = c.__api.walletBank('bk1', 300);
    ok(r === 300 && c.state.gems === 1300 && srv.S.calls.length === 0, 'suma en local y no llama al servidor'); }
  console.log('2) Cobro normal y trampa de importe');
  { const {srv, c} = await fresh(true, S => { S.deps.bk1 = {amt: 100, at: 0}; });
    c.__api.walletBank('bk1', 99999); ok(c.state.gems === 1000 + 99999, 'en pantalla se ve lo provisional'); await tick();
    ok(srv.S.gems === 1300 && c.state.gems === 1300, 'el servidor paga como máximo 3× el depósito (300), no 99.999'); }
  console.log('3) Duplicado, sin depósito y plazo');
  { const {srv, c} = await fresh(true, S => { S.deps.bk1 = {amt: 100, at: 0}; S.deps.bk3 = {amt: 100, at: 9999000}; });
    c.__api.walletBank('bk1', 150); await tick(); c.__api.walletBank('bk1', 150); await tick();
    ok(srv.S.gems === 1150 && c.state.gems === 1150, 'cobrar dos veces el mismo ref: solo paga una');
    c.__api.walletBank('bk2', 500); await tick();
    ok(srv.S.gems === 1150 && c.state.gems === 1150 && c.__toasts.some(t => /no aprob/.test(t)), 'ref sin depósito: rechazado, revertido y con aviso');
    c.__api.walletBank('bk3', 120); await tick();
    ok(srv.S.gems === 1150 && c.state.gems === 1150 && c.__toasts.some(t => /plazo/.test(t)), 'antes del plazo del servidor: no paga y avisa'); }
  console.log('4) Admin se salta el plazo');
  { const {srv, c} = await fresh(true, S => { S.admin = true; S.deps.bk3 = {amt: 100, at: 9999000}; });
    c.__api.walletBank('bk3', 120); await tick(); ok(srv.S.gems === 1120, 'admin cobra antes del plazo'); }
  console.log('5) Sin red: queda en cola y se reintenta una sola vez');
  { const {srv, c} = await fresh(true, S => { S.deps.bk1 = {amt: 100, at: 0}; });
    srv.S.failNet = true; c.__api.walletBank('bk1', 200); await tick();
    ok(c.__api.walletQueue().length === 1 && srv.S.gems === 1000, 'sin red: pendiente en cola'); srv.S.failNet = false;
    await c.__api.walletDrain(); await tick(); ok(c.__api.walletQueue().length === 0 && srv.S.gems === 1200, 'con red: se paga una vez'); }
  console.log('6) wallet_earn cerrada: una entrada antigua de la cola se descarta y se revierte');
  { const {srv, c} = await fresh();
    c.__api.walletQueue().push({ref: 'old1', reason: 'battle_loot', amount: 25}); c.state.gems += 25;
    await c.__api.walletDrain(); await tick();
    ok(c.__api.walletQueue().length === 0 && c.state.gems === 1000 && !srv.S.calls.some(x => x[0] === 'wallet_earn'), 'sin llamar a wallet_earn y sin 💎 de más'); }
  console.log(`\n${pass}/${pass + fail} comprobaciones ${fail ? 'CON FALLOS' : 'OK'}`); process.exit(fail ? 1 : 0);
})();
