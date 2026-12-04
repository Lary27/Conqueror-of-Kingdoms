/* test_r44c_barridos.js · Prueba del cliente de barridos (R4.4c) con un SERVIDOR SIMULADO.
   Ejecutar:  node test_r44c_barridos.js   (desde la carpeta del proyecto)
   Carga el wallet.js real; lee los ajustes de supabase_reino_r4_4c.sql y los compara con game.js. El servidor simulado copia las reglas de
   progress_get / progress_sweep del SQL (etapa ≤ superado, lote 1|10, tope diario, importe, duplicados). */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = __dirname;
let fails = 0, total = 0;
function ok(cond, msg){ total++; if(!cond){ fails++; console.log('  ✗ FALLA:', msg); } else console.log('  ✓', msg); }
const game = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
const sql = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4c.sql'), 'utf8');
const SET = {camp_max: 25, camp_gem_base: 10, camp_gem_per: 2, camp_seed_max: 10, tower_seed_max: 5};
[...sql.matchAll(/^\s+\('([a-z_]+)',\s+([0-9.]+),\s+'/gm)].forEach(m => { SET[m[1]] = +m[2]; });

console.log('0) Ajustes del SQL vs juego');
{
  ok(SET.sweep_gem_frac === +(game.match(/SWEEP_CFG = \{gemFrac:([0-9.]+)/) || [])[1], 'sweep_gem_frac = SWEEP_CFG.gemFrac');
  ok(SET.sweep_batch === +(game.match(/sweepBatch:(\d+)/) || [])[1], 'sweep_batch = ENERGY_CFG.sweepBatch');
  ok(/Math\.max\(1, Math\.floor\(\(10 \+ 2 \* n\) \* SWEEP_CFG\.gemFrac\)\)/.test(game) && SET.camp_gem_base === 10 && SET.camp_gem_per === 2, 'importe por barrida: max(1, floor((10+2n)×frac)) igual en SQL y juego');
  ok(/walletSweep\(n, times, tot\.gems\)/.test(game), 'campaignSweep usa walletSweep');
  ok(!/walletEarn\([^)]*'sweep'\)/.test(game), 'ya no queda walletEarn(…, \'sweep\') con importe del teléfono');
  ok(/revoke all on function public\.progress_sweep[^;]*from public, anon;/.test(sql) && /grant execute on function public\.progress_sweep[^;]*to authenticated;/.test(sql), 'SQL: revocada a anon, concedida a authenticated');
}

function makeServer(){
  const S = {gems: 100, prog: null, ops: new Set(), calls: [], failNet: false, admin: false, day: 0, count: 0, noRows: false};
  const rej = m => ({data: null, error: {code: 'P0001', message: m}});
  const st = () => ({camp_cleared: S.prog.camp, tower_cleared: S.prog.tower});
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'wallet_get') return {data: {gems: S.gems}, error: null};
    if(fn === 'progress_get'){
      if(!S.prog){
        let c = Math.max(0, Math.min(SET.camp_max, +(p.p_seed && p.p_seed.camp) || 0)), t = Math.max(0, +(p.p_seed && p.p_seed.tower) || 0);
        if(!S.admin){ c = Math.min(c, SET.camp_seed_max); t = Math.min(t, SET.tower_seed_max); }
        S.prog = {camp: c, tower: t};
      }
      return {data: {ok: true, ...st(), server_now: new Date().toISOString()}, error: null};
    }
    if(fn === 'progress_sweep'){
      if(!p.p_rid || String(p.p_rid).length > 40) return rej('rid_required');
      if(![1, SET.sweep_batch].includes(p.p_times)) return rej('bad_times');
      if(!S.prog) return {data: {ok: false, error: 'no_progress'}, error: null};
      const base = {granted: 0, gems: S.gems, ...st()};
      if(S.ops.has(p.p_rid)) return {data: {ok: true, duplicate: true, ...base}, error: null};
      if(!(p.p_stage >= 1 && p.p_stage <= SET.camp_max)) return {data: {ok: false, error: 'bad_stage', ...base}, error: null};
      if(p.p_stage > S.prog.camp) return {data: {ok: false, error: 'locked', ...base}, error: null};
      if(!S.admin && S.count + p.p_times > SET.sweep_daily_max) return {data: {ok: false, error: 'sweep_limit', ...base}, error: null};
      const per = Math.max(1, Math.floor((SET.camp_gem_base + SET.camp_gem_per * p.p_stage) * SET.sweep_gem_frac)), amt = per * p.p_times;
      S.count += p.p_times; S.ops.add(p.p_rid); S.gems += amt;
      return {data: {ok: true, amount: amt, granted: amt, gems: S.gems, sweeps_today: S.count, ...st()}, error: null};
    }
    if(fn === 'progress_win'){ S.prog.camp = Math.max(S.prog.camp, p.p_n); S.gems += 18; return {data: {ok: true, granted: 18, gems: S.gems, ...st()}, error: null}; }
    if(fn === 'wallet_earn'){ S.gems += p.p_amount; return {data: {ok: true, granted: p.p_amount, gems: S.gems}, error: null}; }
    throw new Error('rpc inesperada ' + fn);
  }};
  return {S, client};
}
function loadWallet(srv, {session = true, camp = 0} = {}){
  const toasts = [];
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout, Date, Promise, Math, Number, String, Array, document: {hidden: false, addEventListener(){}},
    state: {gems: 100, walletQueue: [], campaign: {cleared: camp}, adventure: {cleared: 0}}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), window: {},
    campaignUI: {open: false}, adventureUI: {open: false}};
  ctx.ensureCampaignState = () => ctx.state.campaign; ctx.ensureAdventureState = () => ctx.state.adventure;
  ctx.window.COKAuth = {client: srv.client, ready: Promise.resolve(session ? {user: {id: 'u1'}, server: {id: 's1'}} : null)};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'wallet.js'), 'utf8') + '\n;this.__api = {walletSweep, walletProgress, walletInit, walletDrain, walletQueue, progressInit};', ctx);
  ctx.__toasts = toasts; return ctx;
}
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const fresh = async (opts = {}, setup) => { const srv = makeServer(); if(setup) setup(srv.S); const c = loadWallet(srv, opts); await tick(); await c.__api.walletInit(); await tick(); return {srv, c}; };

(async () => {
  console.log('1) Sin sesión (pruebas locales): todo local, sin llamar al servidor');
  { const srv = makeServer(); const c = loadWallet(srv, {session: false}); await tick();
    c.__api.walletSweep(3, 10, 40);
    ok(c.state.gems === 140 && srv.S.calls.length === 0, 'suma 40 en local y no llama al servidor'); }

  console.log('2) Barrido normal: el SERVIDOR pone el importe');
  { const {srv, c} = await fresh({camp: 5});
    c.__api.walletSweep(3, 1, 99999);   // trampa: el teléfono «dice» 99.999
    ok(c.state.gems === 100 + 99999, 'en pantalla se ve lo provisional');
    await tick();
    ok(srv.S.gems === 104 && c.state.gems === 104, 'el servidor pagó floor((10+6)×0.25) = 4 y el espejo se corrigió a 104');
    const call = srv.S.calls.filter(x => x[0] === 'progress_sweep')[0];
    ok(call && JSON.stringify(Object.keys(call[1]).sort()) === '["p_rid","p_server","p_stage","p_times"]' && call[1].p_stage === 3 && call[1].p_times === 1, 'el teléfono NO envía importe: solo etapa, veces, id y servidor');
    ok(c.__api.walletQueue().length === 0, 'cola vacía'); }

  console.log('3) Lote de 10');
  { const {srv, c} = await fresh({camp: 5});
    c.__api.walletSweep(5, 10, 50); await tick();
    ok(srv.S.gems === 150 && c.state.gems === 150, 'etapa 5 ×10: floor(20×0.25)=5 × 10 = 50 💎'); }

  console.log('4) Etapa no superada (localStorage editado): rechazada y revertida');
  { const {srv, c} = await fresh({camp: 3});
    c.state.campaign.cleared = 20;
    c.__api.walletSweep(20, 10, 300); await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100, 'etapa 20 con 3 superadas: no paga y vuelve a 100');
    ok(c.state.campaign.cleared === 3, 'el progreso del juego baja al oficial (3)');
    ok(c.__toasts.some(t => /no aprob/.test(t)), 'aviso al jugador'); }

  console.log('5) Tope diario de barridas');
  { const {srv, c} = await fresh({camp: 5});
    for(let i = 0; i < 8; i++){ c.__api.walletSweep(5, 10, 50); await tick(); }
    ok(srv.S.count === 80 && srv.S.gems === 100 + 8 * 50, '8 lotes = 80 barridas pagadas');
    c.__api.walletSweep(5, 10, 50); await tick();
    ok(srv.S.gems === 500 && c.state.gems === 500, 'el 9.º lote pasa el tope: no paga y se revierte');
    ok(c.__toasts.some(t => /Límite diario/.test(t)), 'aviso «Límite diario de barridas»'); }
  { const {srv, c} = await fresh({camp: 5}, S => { S.admin = true; });
    for(let i = 0; i < 9; i++){ c.__api.walletSweep(5, 10, 50); await tick(); }
    ok(srv.S.gems === 100 + 9 * 50, 'admin: sin tope diario'); }

  console.log('6) Sin red: se queda en cola y se reintenta sin pagar dos veces');
  { const {srv, c} = await fresh({camp: 5});
    srv.S.failNet = true; c.__api.walletSweep(5, 1, 5); await tick();
    ok(c.__api.walletQueue().length === 1 && srv.S.gems === 100 && c.state.gems === 105, 'sin red: 1 entrada pendiente, se ve +5 provisional');
    srv.S.failNet = false; await c.__api.walletDrain(); await tick();
    ok(c.__api.walletQueue().length === 0 && srv.S.gems === 105 && c.state.gems === 105, 'al volver la red se confirma una sola vez');
    const rid = srv.S.calls.filter(x => x[0] === 'progress_sweep').pop()[1].p_rid;
    const dup = await srv.client.rpc('progress_sweep', {p_server: 's1', p_stage: 5, p_times: 1, p_rid: rid});
    ok(dup.data.duplicate === true && srv.S.gems === 105, 'repetir el mismo id no vuelve a pagar'); }

  console.log('7) Orden de la cola: victoria primero, barrido después');
  { const {srv, c} = await fresh({camp: 3});
    c.state.campaign.cleared = 4;
    c.__api.walletProgress('campaign', 4, 18); c.__api.walletSweep(4, 1, 4); await tick(60);
    const fns = srv.S.calls.map(x => x[0]).filter(f => f === 'progress_win' || f === 'progress_sweep');
    ok(fns.join() === 'progress_win,progress_sweep', 'progress_win va antes de progress_sweep');
    ok(srv.S.gems === 100 + 18 + 4 && c.state.campaign.cleared === 4, 'etapa 4 ganada y barrida (+18 +4), progreso 4'); }

  console.log('8) Sin progreso oficial todavía: espera y se reintenta');
  { const srv = makeServer(); const c = loadWallet(srv, {camp: 5}); await tick();
    c.__api.walletSweep(2, 1, 3); await tick(40);   // sin walletInit aún
    ok(c.__api.walletQueue().length === 1, 'sin cartera inicializada: queda en cola');
    await c.__api.walletInit(); await tick(60);
    ok(c.__api.walletQueue().length === 0 && srv.S.gems === 100 + 3, 'tras iniciar se envía y paga (floor(14×0.25)=3)'); }

  console.log(`\n${total - fails}/${total} comprobaciones OK`);
  process.exit(fails ? 1 : 0);
})();
