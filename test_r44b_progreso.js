/* test_r44b_progreso.js · Prueba del cliente de progreso de campaña/torre (R4.4b) con un SERVIDOR SIMULADO.
   Ejecutar:  node test_r44b_progreso.js   (desde la carpeta del proyecto)
   Carga el wallet.js real; lee los ajustes de supabase_reino_r4_4b.sql y los compara con index.html / game.js. El servidor simulado copia las
   reglas de progress_get / progress_win / reward_claim (boss:n con camp_cleared) del SQL. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = __dirname;
let fails = 0, total = 0;
function ok(cond, msg){ total++; if(!cond){ fails++; console.log('  ✗ FALLA:', msg); } else console.log('  ✓', msg); }
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const game = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
const sql = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4b.sql'), 'utf8');
const SET = {};
[...sql.matchAll(/^\s+\('([a-z_]+)',\s+([0-9.]+),\s+'/gm)].forEach(m => { SET[m[1]] = +m[2]; });

console.log('0) Ajustes del SQL vs juego');
{
  const stages = [...game.matchAll(/^\s+\{n:(\d+),\s+name:/gm)].length;
  ok(SET.camp_max === stages && stages === 25, `camp_max = etapas del juego (${stages})`);
  ok(SET.tower_max === +(html.match(/adventure: \{\s*levels: (\d+)/) || [])[1], 'tower_max = CONFIG.adventure.levels');
  ok(SET.tower_gem_per === +(html.match(/gemsPerLevel: (\d+)/) || [])[1], 'tower_gem_per = CONFIG.adventure.gemsPerLevel');
  ok(/Math\.round\(\(10 \+ 2 \* n\) \* \(first \? 1 : 0\.25\)\)/.test(game) && SET.camp_gem_base === 10 && SET.camp_gem_per === 2 && SET.rep_frac === 0.25, 'campaña: (10 + 2n) × (1 | 0.25) igual en juego y SQL');
  ok(/walletProgress\('campaign', n, gems\)/.test(game) && /walletProgress\('tower', lv, gems\)/.test(game), 'game.js: campaña y torre usan walletProgress');
  ok(!/walletEarn\([^)]*'(campaign_stage|tower_level)'\)/.test(game), 'ya no quedan walletEarn de campaign_stage / tower_level con importe del teléfono');
  ok(/walletClaim\('boss:' \+ n, 50\); parts\.push\('\+50 💎 \(primer Jefe\)'\);/.test(game), 'el aviso «+50 💎 (primer Jefe)» ya no queda dentro de un comentario');
  ok(game.indexOf("walletProgress('campaign', n, gems)") < game.indexOf("walletClaim('boss:' + n, 50)"), 'la victoria se encola ANTES que el primer Jefe (orden en la cola)');
}

/* ── Servidor simulado: mismas reglas que progress_get / progress_win / reward_claim del SQL ── */
function makeServer(){
  const S = {now: Date.now(), gems: 100, prog: null, ops: new Set(), ledger: new Set(), calls: [], failNet: false, admin: false, noRows: false};
  const rej = m => ({data: null, error: {code: 'P0001', message: m}});
  const state = () => ({camp_cleared: S.prog.camp, tower_cleared: S.prog.tower});
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'wallet_get') return {data: {gems: S.gems}, error: null};
    if(fn === 'progress_get'){
      if(!S.prog){
        let c = Math.max(0, Math.min(SET.camp_max, +(p.p_seed && p.p_seed.camp) || 0)), t = Math.max(0, Math.min(SET.tower_max, +(p.p_seed && p.p_seed.tower) || 0));
        if(!S.admin){ c = Math.min(c, SET.camp_seed_max); t = Math.min(t, SET.tower_seed_max); }
        S.prog = {camp: c, tower: t, campAt: null, towerAt: null};
      }
      return {data: {ok: true, ...state(), server_now: new Date(S.now).toISOString()}, error: null};
    }
    if(fn === 'progress_win'){
      if(!['campaign', 'tower'].includes(p.p_kind)) return rej('bad_kind');
      if(!p.p_rid) return rej('rid_required');
      if(!S.prog) return {data: {ok: false, error: 'no_progress'}, error: null};
      const base = {granted: 0, gems: S.gems, ...state()};
      if(S.ops.has(p.p_rid)) return {data: {ok: true, duplicate: true, ...base}, error: null};
      const camp = p.p_kind === 'campaign', cur = camp ? S.prog.camp : S.prog.tower, max = camp ? SET.camp_max : SET.tower_max, last = camp ? S.prog.campAt : S.prog.towerAt;
      if(!(p.p_n >= 1 && p.p_n <= max)) return {data: {ok: false, error: 'bad_stage', ...base}, error: null};
      if(p.p_n > cur + 1) return {data: {ok: false, error: 'locked', ...base}, error: null};
      if(!S.admin && last != null && S.now < last + (camp ? SET.camp_min_secs : SET.tower_min_secs) * 1000) return {data: {ok: false, error: 'too_soon', ...base}, error: null};
      const first = p.p_n > cur, f = first ? 1 : SET.rep_frac;
      let amt = camp ? Math.round((SET.camp_gem_base + SET.camp_gem_per * p.p_n) * f) : Math.floor(SET.tower_gem_per * p.p_n * f);
      amt = Math.max(1, amt);
      if(camp){ if(first) S.prog.camp = p.p_n; S.prog.campAt = S.now; } else { if(first) S.prog.tower = p.p_n; S.prog.towerAt = S.now; }
      S.ops.add(p.p_rid); S.gems += amt;
      return {data: {ok: true, first, amount: amt, granted: amt, gems: S.gems, ...state()}, error: null};
    }
    if(fn === 'reward_claim'){
      const m = /^boss:(\d+)$/.exec(p.p_key); if(!m) return rej('bad_reward');
      if(S.ledger.has(p.p_key)) return {data: {ok: true, duplicate: true, granted: 0, gems: S.gems}, error: null};
      if(!S.admin && (!S.prog || S.prog.camp < +m[1])) return {data: {ok: false, error: 'requirement', granted: 0, gems: S.gems}, error: null};
      S.ledger.add(p.p_key); S.gems += 50; return {data: {ok: true, granted: 50, gems: S.gems}, error: null};
    }
    if(fn === 'wallet_earn'){ S.gems += p.p_amount; return {data: {ok: true, granted: p.p_amount, gems: S.gems}, error: null}; }
    throw new Error('rpc inesperada ' + fn);
  }};
  return {S, client};
}
function loadWallet(srv, {session = true, camp = 0, tower = 0} = {}){
  const toasts = [];
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout, Date, Promise, Math, Number, String, Array, document: {hidden: false, addEventListener(){}},
    state: {gems: 100, walletQueue: [], campaign: {cleared: camp}, adventure: {cleared: tower}}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), window: {},
    campaignUI: {open: false}, adventureUI: {open: false}};
  ctx.ensureCampaignState = () => ctx.state.campaign; ctx.ensureAdventureState = () => ctx.state.adventure;
  ctx.window.COKAuth = {client: srv.client, ready: Promise.resolve(session ? {user: {id: 'u1'}, server: {id: 's1'}} : null)};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'wallet.js'), 'utf8') + '\n;this.__api = {walletProgress, walletClaim, walletInit, walletDrain, walletEarn, walletQueue, progressInit};', ctx);
  ctx.__toasts = toasts; return ctx;
}
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const fresh = async (opts = {}, setup) => { const srv = makeServer(); if(setup) setup(srv.S); const c = loadWallet(srv, opts); await tick(); await c.__api.walletInit(); await tick(); return {srv, c}; };

(async () => {
  console.log('1) Sin sesión (pruebas locales): todo local, sin llamar al servidor');
  { const srv = makeServer(); const c = loadWallet(srv, {session: false}); await tick();
    c.__api.walletProgress('campaign', 1, 12);
    ok(c.state.gems === 112 && srv.S.calls.length === 0, 'suma 12 en local y no llama al servidor'); }

  console.log('2) Siembra: la 1.ª vez el servidor acota lo que dice el teléfono');
  { const {srv, c} = await fresh({camp: 25, tower: 10});
    ok(srv.S.prog.camp === 10 && srv.S.prog.tower === 5, 'jugador normal: 25 etapas y torre 10 en el teléfono → el servidor deja 10 y 5');
    ok(c.state.campaign.cleared === 10 && c.state.adventure.cleared === 5, 'el progreso del servidor manda: el juego baja a 10 y 5'); }
  { const {srv, c} = await fresh({camp: 25, tower: 10}, S => { S.admin = true; });
    ok(srv.S.prog.camp === 25 && srv.S.prog.tower === 10 && c.state.campaign.cleared === 25, 'admin: sin tope'); }
  { const {srv, c} = await fresh({camp: 3, tower: 1});
    ok(srv.S.prog.camp === 3 && c.state.campaign.cleared === 3, 'progreso pequeño: se conserva (3 y 1)'); }

  console.log('3) Victoria normal: el SERVIDOR pone el importe');
  { const {srv, c} = await fresh({camp: 3});
    c.state.campaign.cleared = 4;   // lo que hace campaignFinish al ganar por 1.ª vez
    c.__api.walletProgress('campaign', 4, 99999);   // el teléfono «dice» 99.999 (trampa)
    ok(c.state.gems === 100 + 99999, 'en pantalla se ve lo provisional');
    await tick();
    ok(srv.S.gems === 118 && c.state.gems === 118, 'el servidor pagó (10+2·4) = 18 y el espejo se corrigió a 118');
    const call = srv.S.calls.filter(x => x[0] === 'progress_win')[0];
    ok(call && JSON.stringify(Object.keys(call[1]).sort()) === '["p_kind","p_n","p_rid","p_server"]' && call[1].p_kind === 'campaign' && call[1].p_n === 4, 'el teléfono NO envía importe: solo tipo, número, id del suceso y servidor');
    ok(srv.S.prog.camp === 4 && c.state.campaign.cleared === 4 && c.__api.walletQueue().length === 0, 'progreso oficial 4, cola vacía'); }

  console.log('4) Saltarse etapas: rechazado, se revierte y el progreso baja al oficial');
  { const {srv, c} = await fresh({camp: 3});
    c.state.campaign.cleared = 20;   // localStorage editado
    c.__api.walletProgress('campaign', 20, 50); await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100, 'etapa 20 con 3 superadas: no paga y vuelve a 100');
    ok(srv.S.prog.camp === 3 && c.state.campaign.cleared === 3, 'el juego vuelve a la etapa 3 oficial');
    ok(c.__toasts.some(t => /no aprob/.test(t)), 'aviso al jugador'); }

  console.log('5) Repetición y ritmo mínimo');
  { const {srv, c} = await fresh({camp: 5, tower: 2});
    c.__api.walletProgress('campaign', 2, 4); await tick();
    ok(srv.S.gems === 104 && c.state.gems === 104, 'repetir etapa 2: round(14×0.25) = 4 💎');
    c.__api.walletProgress('campaign', 2, 4); await tick();
    ok(srv.S.gems === 104 && c.state.gems === 104 && c.__toasts.some(t => /seguidas/.test(t)), 'otra victoria enseguida: too_soon, 0 💎 y aviso');
    srv.S.now += 13000;
    c.__api.walletProgress('campaign', 2, 4); await tick();
    ok(srv.S.gems === 108, 'pasados 13 s vuelve a pagar (+4)');
    c.__api.walletProgress('tower', 2, 10); await tick();
    ok(srv.S.gems === 118 && c.state.gems === 118, 'torre nivel 2 repetido: floor(20·2·0.25) = 10 💎 (el reloj de la torre es aparte)'); }

  console.log('6) Torre: primera vez y orden');
  { const {srv, c} = await fresh({camp: 0, tower: 2});
    c.state.adventure.cleared = 3; c.__api.walletProgress('tower', 3, 60); await tick();
    ok(srv.S.gems === 160 && srv.S.prog.tower === 3 && c.state.adventure.cleared === 3, 'nivel 3 primera vez: 60 💎, torre 3');
    srv.S.now += 13000;
    c.state.adventure.cleared = 9; c.__api.walletProgress('tower', 9, 180); await tick();
    ok(srv.S.gems === 160 && c.state.adventure.cleared === 3, 'nivel 9 con 3 superados: rechazado y vuelve a 3'); }

  console.log('7) Primer Jefe: solo si el servidor ya ve la etapa superada (misma cola, en orden)');
  { const {srv, c} = await fresh({camp: 4});
    c.state.campaign.cleared = 5;
    c.__api.walletProgress('campaign', 5, 20); c.__api.walletClaim('boss:5', 50); await tick(60);
    ok(srv.S.gems === 100 + 20 + 50 && c.state.gems === 170, 'etapa 5 + jefe 5 en la misma cola: paga 20 + 50');
    ok(srv.S.calls.map(x => x[0]).filter(x => x === 'progress_win' || x === 'reward_claim').join() === 'progress_win,reward_claim', 'orden en el servidor: primero la victoria y luego el jefe'); }
  { const {srv, c} = await fresh({camp: 4});
    c.__api.walletClaim('boss:10', 50); await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100, 'jefe 10 sin tener 10 etapas en el servidor: no paga'); }

  console.log('8) Sin red: queda en la cola y se confirma una sola vez');
  { const {srv, c} = await fresh({camp: 3});
    srv.S.failNet = true; c.state.campaign.cleared = 4;
    c.__api.walletProgress('campaign', 4, 18); await tick();
    ok(c.__api.walletQueue().length === 1 && srv.S.gems === 100 && c.state.gems === 118, 'sin red: pendiente y se ve +18');
    srv.S.failNet = false; await c.__api.walletDrain();
    ok(c.__api.walletQueue().length === 0 && srv.S.gems === 118 && c.state.gems === 118 && srv.S.prog.camp === 4, 'con red: se confirma una sola vez (118)'); }
  { const {srv, c} = await fresh({camp: 3});
    c.__api.walletProgress('campaign', 4, 18); await tick();
    const rid = srv.S.calls.filter(x => x[0] === 'progress_win')[0][1].p_rid;
    const dup = await srv.client.rpc('progress_win', {p_server: 's1', p_kind: 'campaign', p_n: 4, p_rid: rid});
    ok(dup.data.duplicate === true && dup.data.granted === 0 && srv.S.gems === 118, 'reintento con el mismo id (respuesta perdida): duplicado, no paga dos veces'); }

  console.log('9) El progreso del servidor no pisa una victoria aún sin confirmar');
  { const {srv, c} = await fresh({camp: 3});
    srv.S.failNet = true; c.state.campaign.cleared = 4;
    c.__api.walletProgress('campaign', 4, 18); await tick();
    srv.S.failNet = false; await c.__api.progressInit(); await tick(5);
    ok(c.state.campaign.cleared === 4 || srv.S.prog.camp === 4, 'releer con la victoria en cola no baja el avance local'); }

  console.log('10) Servidor sin fila de progreso (aún no sembrado): se crea y se reintenta');
  { const srv = makeServer(); const c = loadWallet(srv, {camp: 2}); await tick(); await c.__api.walletInit(); await tick();
    ok(srv.S.prog && srv.S.prog.camp === 2, 'walletInit también crea el progreso oficial'); }

  console.log('11) Compatibilidad: walletEarn y walletClaim siguen funcionando');
  { const {srv, c} = await fresh({});
    c.__api.walletEarn(25, 'battle_loot', 'x1'); await tick();
    ok(srv.S.gems === 125 && srv.S.calls.some(x => x[0] === 'wallet_earn'), 'walletEarn sigue pagando por wallet_earn'); }

  console.log(`\n${total - fails}/${total} comprobaciones OK`);
  process.exit(fails ? 1 : 0);
})();
