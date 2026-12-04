/* test_r44e_resto.js · Prueba de R4.4e (campamentos, Trono y recompensa diaria del Coliseo) con un SERVIDOR SIMULADO.
   Ejecutar:  node test_r44e_resto.js   (desde la carpeta del proyecto)
   Carga el wallet.js real; lee supabase_reino_r4_4e.sql y lo compara con index.html / game.js; ejecuta el código REAL de game.js que arma las
   claves (throneCycleKey y el reparto por tramo del Coliseo). El servidor simulado copia las reglas de battle_claim / reward_claim del SQL. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = __dirname;
let fails = 0, total = 0;
function ok(cond, msg){ total++; if(!cond){ fails++; console.log('  ✗ FALLA:', msg); } else console.log('  ✓', msg); }
const game = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const sql = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4e.sql'), 'utf8');

/* — SQL — */
const CAMP = {};
[...sql.matchAll(/^\s+\('(camp:\d+)',\s+'camp_tile',\s+(\d+),\s+(\d+),\s+(\d+),\s+'/gm)].forEach(m => { CAMP[m[1]] = {gems: +m[2], min: +m[3], max: +m[4]}; });
const CAT = {};
[...sql.matchAll(/^\s+\('((?:throne|cold):[a-z0-9:]+)',\s*'(expedition|daily_mail)',\s*(\d+),\s*'(weekly|backlog)',\s*(null|'\{"castle_lv":(\d+)\}'::jsonb),\s*(null|'[^']+'),/gm)]
  .forEach(m => { CAT[m[1]] = {reason: m[2], gems: +m[3], period: m[4], castle: m[6] ? +m[6] : 0, grp: m[7] === 'null' ? null : m[7].replace(/'/g, '')}; });

/* — Constantes reales de index.html / game.js — */
const cst = {};
vm.createContext(cst);
['REWARD_CHEST', 'REWARD_LOT', 'GRACIA_TIERS', 'COLISEUM_DAILY_REWARDS', 'THRONE_CYCLE_MS', 'THRONE_EPOCH'].forEach(n => {
  const m = html.match(new RegExp('const ' + n + ' = [\\s\\S]*?;\\s*(?:\\/\\/[^\\n]*)?\\n'));
  if(m) vm.runInContext(m[0].replace('const ' + n, 'var ' + n), cst);
});
const barbs = [...html.matchAll(/kind:'barb'[^}]*?lv:(\d+), gems:(\d+)/g)].map(m => ({lv: +m[1], gems: +m[2]}));

console.log('0) SQL vs juego');
{
  ok(Object.keys(CAMP).length === 4 && barbs.length === 4 && barbs.every(b => CAMP['camp:' + b.lv] && CAMP['camp:' + b.lv].gems === b.gems), 'los 4 campamentos de REALM_TILES (lv y 💎) = camp:2/3/4/6 del SQL');
  ok(CAT['throne:chest'] && CAT['throne:chest'].gems === cst.REWARD_CHEST.gems, 'Cofre del Soberano: mismo importe');
  ok(CAT['throne:merced'] && CAT['throne:merced'].gems === cst.REWARD_LOT.gems, 'Merced Real: mismo importe');
  ok(cst.GRACIA_TIERS.length === 4 && cst.GRACIA_TIERS.every(t => CAT['throne:gracia:' + t.minLv] && CAT['throne:gracia:' + t.minLv].gems === t.gems && CAT['throne:gracia:' + t.minLv].castle === t.minLv && CAT['throne:gracia:' + t.minLv].grp === 'throne:gracia'), 'Gracia: 4 tramos con su 💎 y su castillo mínimo, en un mismo grupo');
  ok(cst.COLISEUM_DAILY_REWARDS.length === 9 && cst.COLISEUM_DAILY_REWARDS.every((t, i) => CAT['cold:' + (i + 1)] && CAT['cold:' + (i + 1)].gems === t.gems && CAT['cold:' + (i + 1)].period === 'backlog' && CAT['cold:' + (i + 1)].grp === 'cold'), 'Coliseo: 9 tramos con el mismo 💎, period backlog y grupo cold');
  ok(Object.keys(CAT).length === 15, 'el SQL define 15 recompensas nuevas (2 + 4 + 9)');
  ok(/revoke all on function public\.reward_claim[^;]*from public, anon;/.test(sql) && /grant execute on function public\.reward_claim[^;]*to authenticated;/.test(sql), 'reward_claim: revocada a anon, concedida a authenticated');
  ok(Object.values(CAMP).every(c => c.gems <= 100), 'camp_tile cabe en el máximo de wallet_rules (100)');
  ok(!/walletEarn\([^)]*'(expedition|camp_tile|daily_mail)'/.test(game), 'ya no queda walletEarn de expedition / camp_tile / daily_mail');
  ok(/walletBattle\('camp:' \+/.test(game) && /grantReward\(REWARD_CHEST, 'throne:chest'/.test(game) && /grantReward\(gt, 'throne:gracia:' \+ gt\.minLv/.test(game) && /grantReward\(REWARD_LOT, 'throne:merced'/.test(game) && /walletClaim\('cold:'/.test(game), 'game.js usa walletBattle / walletClaim en las 4 rutas');
  ok(Math.abs(cst.THRONE_EPOCH - Date.UTC(2024, 0, 1, 20)) === 0 && cst.THRONE_CYCLE_MS === 7 * 86400000, 'el ciclo del Trono empieza lunes 20:00 UTC y dura 7 días');
}

/* — Código REAL de game.js — */
const tcSrc = (game.match(/function throneCycleKey\(cy\)\{[^\n]*\}/) || [])[0];
const coldSrc = (game.match(/list\.forEach\(x => \{ const ti = [^\n]+\}\);/) || [])[0];
ok(!!tcSrc && !!coldSrc, 'se encontraron throneCycleKey y el reparto del Coliseo en game.js');
const tk = {THRONE_EPOCH: cst.THRONE_EPOCH, THRONE_CYCLE_MS: cst.THRONE_CYCLE_MS, Date}; vm.createContext(tk); vm.runInContext(tcSrc, tk);
const throneKey = cy => tk.throneCycleKey(cy);
function coldKeys(list){ const calls = []; const cx = {list, COLISEUM_DAILY_REWARDS: cst.COLISEUM_DAILY_REWARDS, Number, walletClaim: (k, a, p) => calls.push([k, a, p])}; vm.createContext(cx); vm.runInContext(coldSrc, cx); return calls; }

console.log('1) Claves que arma el juego');
{
  const days = [0, 1, 2, 3, 100, 120, 250].map(c => throneKey(c));
  ok(days.every(d => new Date(d + 'T00:00:00Z').getUTCDay() === 1), 'throneCycleKey siempre es un lunes UTC (lo exige el servidor)');
  const cy = Math.floor((Date.now() - cst.THRONE_EPOCH) / cst.THRONE_CYCLE_MS), mon = new Date(throneKey(cy) + 'T00:00:00Z');
  ok(Date.now() - mon.getTime() < 8 * 86400000 && mon.getTime() <= Date.now(), 'el ciclo actual cae dentro de la ventana de 8 días del servidor');
  const c = coldKeys([{day: '2026-12-01', rank: 1, gems: 500}, {day: '2026-12-02', rank: 7, gems: 200}, {day: '2026-12-03', rank: 300, gems: 25}, {day: '2026-12-04', rank: 1000, gems: 10}, {day: '2026-12-05', rank: 5000, gems: 10}]);
  ok(c.map(x => x[0]).join() === 'cold:1,cold:4,cold:8,cold:9,cold:9', 'puestos 1 / 7 / 300 / 1000 / fuera de tabla → cold:1, cold:4, cold:8, cold:9, cold:9');
  ok(c.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x[2])), 'cada reclamación lleva su día (AAAA-MM-DD)');
}

/* — Servidor simulado — */
function makeServer(){
  const S = {gems: 100, calls: [], failNet: false, admin: false, castle: 6, ledger: new Set(), lastRef: {}, bops: new Set(), blast: {}, bday: {}, now: 1000000, ledgerList: []};
  const rej = m => ({data: null, error: {code: 'P0001', message: m}});
  const dstr = d => d.toISOString().slice(0, 10), today = () => new Date(dstr(new Date()) + 'T00:00:00Z');
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'wallet_get') return {data: {gems: S.gems}, error: null};
    if(fn === 'progress_get') return {data: {ok: true, camp_cleared: 0, tower_cleared: 0}, error: null};
    if(fn === 'battle_claim'){
      const br = CAMP[p.p_kind]; if(!br) return rej('bad_kind');
      const base = {granted: 0, gems: S.gems};
      if(S.bops.has(p.p_rid)) return {data: {ok: true, duplicate: true, ...base}, error: null};
      if(!S.admin && S.blast[p.p_kind] != null && S.now - S.blast[p.p_kind] < br.min * 1000) return {data: {ok: false, error: 'too_soon', ...base}, error: null};
      const used = S.bday[p.p_kind] || 0; if(!S.admin && used + 1 > br.max) return {data: {ok: false, error: 'battle_limit', ...base}, error: null};
      S.blast[p.p_kind] = S.now; S.bday[p.p_kind] = used + 1; S.bops.add(p.p_rid); S.gems += br.gems; S.ledgerList.push(p.p_kind);
      return {data: {ok: true, granted: br.gems, gems: S.gems}, error: null};
    }
    if(fn === 'reward_claim'){
      const c = CAT[p.p_key]; if(!c) return rej('bad_reward');
      if(!p.p_period || !/^\d{4}-\d{2}-\d{2}$/.test(p.p_period)) return rej('bad_period');
      const pd = new Date(p.p_period + 'T00:00:00Z'), td = today(), diff = Math.round((pd - td) / 86400000);
      if(c.period === 'weekly' && (pd.getUTCDay() !== 1 || diff > 1 || diff < -8)) return rej('bad_period');
      if(c.period === 'backlog' && (diff > 1 || diff < -14)) return rej('bad_period');
      const ref = (c.grp || p.p_key) + ':' + p.p_period, base = {granted: 0, gems: S.gems};
      if(S.ledger.has(ref)) return {data: {ok: true, duplicate: true, ...base}, error: null};
      if(!S.admin && c.castle && S.castle < c.castle) return {data: {ok: false, error: 'requirement', ...base}, error: null};
      S.ledger.add(ref); S.gems += c.gems; S.ledgerList.push(p.p_key + '@' + p.p_period);
      return {data: {ok: true, granted: c.gems, gems: S.gems}, error: null};
    }
    throw new Error('rpc inesperada ' + fn);
  }};
  return {S, client};
}
function loadWallet(srv, {session = true} = {}){
  const toasts = [];
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout, Date, Promise, Math, Number, String, Array, document: {hidden: false, addEventListener(){}},
    state: {gems: 100, walletQueue: [], campaign: {cleared: 0}, adventure: {cleared: 0}}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), window: {},
    campaignUI: {open: false}, adventureUI: {open: false}};
  ctx.ensureCampaignState = () => ctx.state.campaign; ctx.ensureAdventureState = () => ctx.state.adventure;
  ctx.window.COKAuth = {client: srv.client, ready: Promise.resolve(session ? {user: {id: 'u1'}, server: {id: 's1'}} : null)};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'wallet.js'), 'utf8') + '\n;this.__api = {walletBattle, walletClaim, walletInit, walletDrain, walletQueue};', ctx);
  ctx.__toasts = toasts; return ctx;
}
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const fresh = async (opts = {}, setup) => { const srv = makeServer(); if(setup) setup(srv.S); const c = loadWallet(srv, opts); await tick(); await c.__api.walletInit(); await tick(); return {srv, c}; };
const cy0 = Math.floor((Date.now() - cst.THRONE_EPOCH) / cst.THRONE_CYCLE_MS), CK = throneKey(cy0);
const dayAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

(async () => {
  console.log('2) Campamentos');
  { const {srv, c} = await fresh();
    c.__api.walletBattle('camp:6', 99999); await tick();
    ok(srv.S.gems === 145 && c.state.gems === 145, 'camp:6 → el servidor paga 45 aunque el teléfono diga 99.999');
    c.__api.walletBattle('camp:6', 45); await tick();
    ok(srv.S.gems === 145 && c.__toasts.some(t => /demasiado seguidas/.test(t)), 'segundo campamento del mismo nivel enseguida: sin 💎 y con aviso');
    c.__api.walletBattle('camp:9', 500); await tick();
    ok(srv.S.gems === 145 && c.state.gems === 145, 'nivel inventado (camp:9): rechazado y revertido');
    c.__api.walletBattle('camp:2', 12); await tick();
    ok(srv.S.gems === 157, 'otro nivel de campamento no depende del ritmo del anterior'); }

  console.log('3) Trono: cofre, merced y gracia (1 vez por ciclo)');
  { const {srv, c} = await fresh();
    c.__api.walletClaim('throne:chest', 99999, CK); await tick();
    ok(srv.S.gems === 400 && c.state.gems === 400, 'cofre: el servidor paga 300 aunque el teléfono diga 99.999');
    c.__api.walletClaim('throne:chest', 300, CK); await tick();
    ok(srv.S.gems === 400 && c.state.gems === 400, 'cofre repetido en el mismo ciclo: no paga dos veces (el teléfono lo revierte)');
    c.__api.walletClaim('throne:merced', 60, CK); await tick();
    ok(srv.S.gems === 460, 'merced: 60');
    c.__api.walletClaim('throne:gracia:15', 80, CK); await tick();
    ok(srv.S.gems === 460 && c.state.gems === 460 && c.__toasts.some(t => /no aprob/.test(t)), 'gracia de castillo 15 con castillo 6: rechazada y con aviso');
    c.__api.walletClaim('throne:gracia:5', 30, CK); await tick();
    c.__api.walletClaim('throne:gracia:1', 15, CK); await tick();
    ok(srv.S.gems === 490 && c.state.gems === 490, 'gracia: cobra el tramo 5 (30) y el tramo 1 del mismo ciclo no suma (grupo)');
    c.__api.walletClaim('throne:chest', 300, '2026-12-03'); await tick();
    ok(srv.S.gems === 490 && c.state.gems === 490, 'cofre con una fecha que no es lunes: rechazado'); }
  { const {srv, c} = await fresh({}, S => { S.admin = true; S.castle = 1; });
    c.__api.walletClaim('throne:gracia:15', 80, CK); await tick();
    ok(srv.S.gems === 180, 'admin: se salta el requisito de castillo'); }

  console.log('4) Recompensa diaria del Coliseo (una por día, hasta 14 días atrás)');
  { const {srv, c} = await fresh();
    const calls = coldKeys([{day: dayAgo(3), rank: 1, gems: 500}, {day: dayAgo(2), rank: 7, gems: 200}, {day: dayAgo(1), rank: 300, gems: 25}]);
    calls.forEach(x => c.__api.walletClaim(x[0], x[1], x[2])); await tick(80);
    ok(srv.S.gems === 100 + 500 + 200 + 25 && c.state.gems === srv.S.gems, '3 días pendientes (puestos 1, 7, 300) → 500 + 200 + 25 = 725 💎, el servidor suma lo mismo');
    c.__api.walletClaim('cold:1', 500, dayAgo(2)); await tick();
    ok(srv.S.gems === 825 && c.state.gems === 825, 'repetir un día ya cobrado con otro tramo (cold:1): no paga');
    c.__api.walletClaim('cold:1', 500, dayAgo(30)); await tick();
    ok(srv.S.gems === 825 && c.state.gems === 825, 'un día de hace 30 días: rechazado');
    c.__api.walletClaim('cold:77', 500, dayAgo(1)); await tick();
    ok(srv.S.gems === 825 && c.state.gems === 825, 'tramo inventado: rechazado'); }

  console.log('5) Sin red y sin sesión');
  { const {srv, c} = await fresh();
    srv.S.failNet = true; c.__api.walletClaim('throne:merced', 60, CK); await tick();
    ok(c.__api.walletQueue().length === 1 && c.state.gems === 160 && srv.S.gems === 100, 'sin red: queda en cola con +60 provisional');
    srv.S.failNet = false; await c.__api.walletDrain(); await tick();
    ok(c.__api.walletQueue().length === 0 && srv.S.gems === 160, 'al volver la red se confirma una sola vez'); }
  { const srv = makeServer(); const c = loadWallet(srv, {session: false}); await tick();
    c.__api.walletBattle('camp:2', 12); c.__api.walletClaim('throne:chest', 300, CK);
    ok(c.state.gems === 412 && srv.S.calls.length === 0, 'sin sesión: local y sin llamar al servidor'); }

  console.log(`\n${total - fails}/${total} comprobaciones OK`);
  process.exit(fails ? 1 : 0);
})();
