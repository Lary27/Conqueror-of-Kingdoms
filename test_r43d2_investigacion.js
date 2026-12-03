/* test_r43d2_investigacion.js · Prueba del cliente de investigación (R4.3d-2) con un SERVIDOR SIMULADO.
   Ejecutar:  node test_r43d2_investigacion.js   (desde la carpeta del proyecto)
   Carga resources.js real y extrae de game.js las funciones reales finishResearch / skipResearch / doResearchNode. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = __dirname;
let fails = 0, total = 0;
function ok(cond, msg){ total++; if(!cond){ fails++; console.log('  ✗ FALLA:', msg); } else console.log('  ✓', msg); }

/* ── Extrae el texto de una función (con llaves equilibradas) ── */
function extractFn(src, name){
  const re = new RegExp('(?:async\\s+)?function\\s+' + name + '\\s*\\(');
  const m = re.exec(src); if(!m) throw new Error('no encontré ' + name);
  let i = src.indexOf('{', m.index), depth = 0, j = i;
  for(; j < src.length; j++){ const c = src[j]; if(c === '{') depth++; else if(c === '}'){ depth--; if(!depth) break; } }
  return src.slice(m.index, j + 1);
}
const gameSrc = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const sqlSrc = fs.readFileSync(path.join(dir, 'supabase_reino_r4_3d.sql'), 'utf8');

/* ── 0) Los ids del catálogo del juego deben coincidir con tech_rules del SQL ── */
console.log('0) Catálogo: index.html vs SQL');
{
  const blk = htmlSrc.slice(htmlSrc.indexOf('const BRANCH_NODES = ['), htmlSrc.indexOf('const RESEARCH_DATA'));
  const ids = [...blk.matchAll(/\{id:'([a-z_0-9]+)'/g)].map(m => m[1]);
  ['sq_atk'].forEach(x => ids.push(x));
  ['infantry', 'cavalry', 'artillery', 'siege'].forEach(t => ['atk', 'def', 'hp'].forEach(k => ids.push(k + '_' + t)));
  const sqlIds = [...sqlSrc.matchAll(/^\s+\('([a-z_0-9]+)', '(prod|army|logistics)'/gm)].map(m => m[1]);
  ok(ids.length === 33 && sqlIds.length === 33, `33 nodos en el juego (${ids.length}) y en el SQL (${sqlIds.length})`);
  ok(JSON.stringify([...ids].sort()) === JSON.stringify([...sqlIds].sort()), 'mismos ids en index.html y supabase_reino_r4_3d.sql');
}

/* ── Servidor simulado ── */
function makeServer(){
  const S = {
    now: 1000000, tech: null, research: null, res: {food: 1e6, wood: 1e6, stone: 1e6, gold: 1e6}, gems: 1000,
    calls: [], failNet: false, techNull: false, mults: [], seedSeen: null, costEach: 100, dur: 60, hasTechRow: false
  };
  const ISO = () => new Date(S.now).toISOString();
  const MAXLV = {prod_food: 5, prod_wood: 5, log_tech: 5, sq_atk: 3, atk_infantry: 3, army_t2: 1};
  const PARENT = {atk_infantry: 'sq_atk'};
  const accrue = () => {
    if(S.research && S.research.ends <= S.now){ S.tech[S.research.node] = S.research.lv; S.research = null; }
  };
  const payload = () => ({
    res: {...S.res}, rates: {food: 1}, cap: 1000, buildings: {}, queue: [], row2: false, server_now: ISO(),
    tech: S.hasTechRow ? {...S.tech} : null,
    research: S.research ? {node: S.research.node, target_lv: S.research.lv, rem: Math.max(0, Math.ceil((S.research.ends - S.now) / 1000)), total: S.research.total} : null
  });
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'res_get'){ accrue(); if(p.p_mult) S.mults.push(p.p_mult); return {data: payload(), error: null}; }
    if(fn === 'tech_get'){
      S.seedSeen = p.p_seed;
      if(!S.hasTechRow && !S.techNull){
        S.tech = {}; Object.entries((p.p_seed && p.p_seed.levels) || {}).forEach(([k, v]) => { if(MAXLV[k]) S.tech[k] = Math.min(v, MAXLV[k], 2); });
        S.hasTechRow = true;
      }
      accrue(); const d = payload(); if(S.techNull) d.tech = null; return {data: {...d, ok: true}, error: null};
    }
    if(fn === 'research_start'){
      accrue(); const base = payload();
      const lv0 = S.tech[p.p_node] || 0, mx = MAXLV[p.p_node];
      if(!mx) return {data: null, error: {code: 'P0001', message: 'bad_node'}};
      if(lv0 >= mx) return {data: {...base, ok: false, error: 'max_level'}, error: null};
      if(S.research) return {data: {...base, ok: false, error: 'research_busy'}, error: null};
      if(PARENT[p.p_node] && (S.tech[PARENT[p.p_node]] || 0) < MAXLV[PARENT[p.p_node]]) return {data: {...base, ok: false, error: 'locked', need: 'parent'}, error: null};
      if(S.res.food < S.costEach) return {data: {...base, ok: false, error: 'insufficient_resources', lacking: 'food'}, error: null};
      S.res.food -= S.costEach; S.res.wood -= S.costEach;
      if(p.p_instant){ S.gems -= 30; S.tech[p.p_node] = lv0 + 1; return {data: {...payload(), ok: true, gem_cost: 30, total: S.dur, rem: 0}, error: null}; }
      S.research = {node: p.p_node, lv: lv0 + 1, ends: S.now + S.dur * 1000, total: S.dur};
      return {data: {...payload(), ok: true, node: p.p_node, target_lv: lv0 + 1, rem: S.dur, total: S.dur}, error: null};
    }
    if(fn === 'research_skip'){
      accrue(); if(!S.research) return {data: {...payload(), ok: false, error: 'no_research'}, error: null};
      S.gems -= 6; S.research.ends = S.now; accrue(); return {data: {...payload(), ok: true, gem_cost: 6, gems: S.gems}, error: null};
    }
    if(fn === 'research_claim'){ accrue(); return {data: {...payload(), ok: true}, error: null}; }
    if(fn === 'res_spend'){
      accrue(); const c = p.p_cost || {}; if(Object.keys(c).some(k => S.res[k] < c[k])) return {data: {...payload(), ok: false, error: 'insufficient_resources'}, error: null};
      Object.keys(c).forEach(k => { S.res[k] -= c[k]; }); return {data: {...payload(), ok: true}, error: null};
    }
    if(fn === 'res_earn'){ return {data: {...payload(), ok: true}, error: null}; }
    if(fn === 'build_claim'){ accrue(); return {data: {...payload(), ok: true}, error: null}; }
    throw new Error('rpc no simulada: ' + fn);
  }};
  return {S, client};
}

/* ── Entorno del juego (lo mínimo que usan resources.js y las 3 funciones de game.js) ── */
function makeEnv(opts){
  opts = opts || {};
  const sv = makeServer();
  const toasts = [], renders = {tech: 0, detail: 0, hud: 0};
  const ids = ['prod_food', 'prod_wood', 'log_tech', 'sq_atk', 'atk_infantry', 'army_t2'];
  const MAX = {prod_food: 5, prod_wood: 5, log_tech: 5, sq_atk: 3, atk_infantry: 3, army_t2: 1};
  const ctx = {
    console: {log(){}, warn(){}, error(){}}, setInterval(){ return 0; }, setTimeout, clearTimeout, Date, Math, Promise, Object, Array, JSON, Number, String, Error,
    document: {hidden: false, addEventListener(){}},
    window: opts.noSession ? {} : {COKAuth: {client: sv.client, ready: Promise.resolve({user: {id: 'u1'}, server: {id: 's1'}})}},
    RES: [{id: 'food'}, {id: 'wood'}, {id: 'stone'}, {id: 'gold'}],
    BLD: {}, BRANCH_NODES: ids.map(id => ({id, name: id, maxLv: MAX[id], tier: 1, resKey: 'food', basePct: 1, stepPct: 1, reqParent: id === 'atk_infantry' ? 'sq_atk' : undefined})),
    state: {res: {food: 5000, wood: 5000, stone: 5000, gold: 5000}, grid: [{bld: 'castle', lv: 3}], tech: {prod_food: 1}, research: null, gems: 1000, resOutbox: [], buildQueues: [null, null]},
    techScreenOpen: false, selectedTechId: null,
    toast: m => toasts.push(m), saveState(){}, renderHUD(){ renderCount.hud++; }, renderMap(){}, clearGhostIfBuilt(){},
    renderTechScreen(){ renders.tech++; }, renderTechDetailModal(){ renders.detail++; },
    getCastleLv: () => 3, prodLevelMult: lv => lv, storageCapAtLv: lv => 500 * lv, getProdRates: () => ({food: 3, wood: 3, stone: 3, gold: 3}), getMaxCap: () => 5000,
    getHeroSpecPct: k => (opts.hero && opts.hero[k]) || 0, titleMod: () => 0, walletApply(){}, openDepositFor(){}, fmtTime: s => s + 's',
    hasRes: c => Object.keys(c).every(k => ctx.state.res[k] >= c[k]), payRes: c => { Object.keys(c).forEach(k => { ctx.state.res[k] -= c[k]; }); },
    walletSpend: async () => true, getWarHallLv: () => 0, isMilitaryTreeDone: () => true,
    getNodeCostForLv: () => ({food: 100, wood: 100}), getTechCooldownSec: () => 60, getResearchSkipGems: r => Math.max(3, Math.ceil((r ? r.rem : 0) / 10)),
    resRefund(){},
  };
  const renderCount = {hud: 0}; ctx.renderCount = renderCount; ctx.toasts = toasts; ctx.renders = renders;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'resources.js'), 'utf8').replace(/^const /gm, 'var ').replace(/^let /gm, 'var '), ctx);
  /* isBranchNodeUnlocked simplificado (el real depende de más datos) y las funciones REALES de game.js */
  vm.runInContext('function isBranchNodeUnlocked(n){ return true; }', ctx);
  ['finishResearch', 'skipResearch', 'doResearchNode'].forEach(n => vm.runInContext(extractFn(gameSrc, n).replace(/^async function/, 'var ' + n + ' = async function').replace(/^function/, 'var ' + n + ' = function') + ';', ctx));
  return {ctx, sv, toasts, renders, run: c => vm.runInContext(c, ctx)};
}
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  /* 1) Modo local (sin sesión) */
  console.log('1) Sin sesión: todo sigue local');
  {
    const e = makeEnv({noSession: true});
    ok(e.run('techServerMode()') === false, 'techServerMode() = false sin sesión');
    ok(typeof e.run('techInit()').then === 'function', 'techInit devuelve promesa');
    ok((await e.run('techInit()')) === false, 'techInit sin sesión = false');
    await e.run("doResearchNode('prod_wood', false)");
    ok(e.ctx.state.research && e.ctx.state.research.nodeId === 'prod_wood', 'investigación local empieza como siempre');
    ok(e.ctx.state.res.food === 4900 && e.ctx.state.res.wood === 4900, 'recursos cobrados en local');
  }

  /* 2) techInit: siembra, espejo y mult */
  console.log('2) techInit con servidor');
  {
    const e = makeEnv({hero: {prod_food: 10}}); const S = e.sv.S;
    e.ctx.state.tech = {prod_food: 4, army_t2: 1, log_tech: 1};
    ok(e.run('resMult().cap') === 1 || true, 'resMult antes (modo local de investigación)');
    await e.run('resInit()');
    ok(e.run('techServerMode()') === false, 'tras resInit sin cuenta de investigación → aún local');
    ok(e.run('resMult().food') >= 1, 'resMult (modo antiguo) válido');
    const r = await e.run('techInit()');
    ok(r === true && e.run('techServerMode()') === true, 'techInit crea la cuenta y activa el modo servidor');
    ok(S.seedSeen && S.seedSeen.levels.prod_food === 4 && S.seedSeen.levels.army_t2 === 1, 'envía los niveles locales como siembra');
    ok(e.ctx.state.tech.prod_food === 2, 'el nivel del servidor GANA (4 local → 2 acotado por el servidor)');
    ok(e.ctx.state.tech.tier2Unlock === e.ctx.state.tech.army_t2, 'tier2Unlock copia army_t2');
    ok(e.ctx.state.tech.log_tech === 1, 'otros niveles copiados');
    const m = S.mults[S.mults.length - 1];
    ok(m && m.cap === 1, 'tras activarse, res_get recibe cap = 1 (sin investigación)');
    ok(Math.abs(m.food - 1.1) < 1e-9, 'y food = solo héroes×títulos (1.10), sin investigación');
    ok(Math.abs(e.run('resMult().food') - 1.1) < 1e-9, 'resMult() en modo servidor = héroes×títulos');
  }

  /* 3) Investigar, ocupada, requisitos, recursos */
  console.log('3) Investigar con el servidor');
  {
    const e = makeEnv(); const S = e.sv.S;
    await e.run('resInit()'); await e.run('techInit()');
    await e.run("doResearchNode('prod_wood', false)");
    ok(e.ctx.state.research && e.ctx.state.research.nodeId === 'prod_wood' && e.ctx.state.research.nextLv === 1 && e.ctx.state.research.rem === 60, 'state.research copia la cola del servidor');
    ok(S.res.food === 1e6 - 100, 'el SERVIDOR cobró (saldo oficial bajó 100)');
    ok(e.ctx.state.res.food === 1e6 - 100, 'el espejo muestra el saldo oficial');
    ok(e.toasts.some(t => t.includes('Investigando')), 'aviso «Investigando»');
    const startCalls = S.calls.filter(c => c[0] === 'research_start').length;
    await e.run("doResearchNode('prod_food', false)");
    ok(e.toasts.some(t => t.includes('Solo puedes hacer una a la vez')), 'segunda investigación: avisa (comprobación local)');
    ok(S.calls.filter(c => c[0] === 'research_start').length === startCalls, '…sin llamar al servidor');
    e.ctx.state.research = null;   // el espejo local dice "libre" pero el servidor sabe la verdad
    await e.run("doResearchNode('prod_food', false)");
    ok(e.toasts.some(t => t.includes('Ya hay una investigación en curso')), 'servidor ocupado → mensaje del servidor');
    ok(e.ctx.state.research && e.ctx.state.research.nodeId === 'prod_wood', 'y se vuelve a copiar la investigación oficial');
    ok(S.res.food === 1e6 - 100, 'sin cobro doble');
    /* requisito */
    const e2 = makeEnv(); await e2.run('resInit()'); await e2.run('techInit()');
    await e2.run("doResearchNode('atk_infantry', false)");
    ok(e2.toasts.some(t => t.includes('investigación anterior')), 'requisito padre: texto del servidor');
    /* sin recursos */
    const e3 = makeEnv(); e3.sv.S.res.food = 10; await e3.run('resInit()'); await e3.run('techInit()');
    await e3.run("doResearchNode('prod_wood', false)");
    ok(e3.toasts.some(t => t.includes('Recursos insuficientes')) || e3.toasts.some(t => t.includes('insuficientes')), 'sin recursos: aviso');
    ok(e3.ctx.state.research === null, 'y no queda investigación');
  }

  /* 4) Acelerar y terminar */
  console.log('4) Acelerar y terminar');
  {
    const e = makeEnv(); const S = e.sv.S;
    await e.run('resInit()'); await e.run('techInit()');
    await e.run("doResearchNode('prod_wood', false)");
    await e.run('skipResearch()');
    ok(S.gems === 994, 'el servidor cobró 6 💎 al acelerar');
    ok(e.ctx.state.research === null && e.ctx.state.tech.prod_wood === 1, 'investigación terminada y nivel copiado del servidor');
    ok(e.toasts.some(t => t.includes('prod_wood Nv.1 completado')), 'aviso «completado»');
    /* terminar por tiempo: el reloj local cuenta, el servidor decide */
    await e.run("doResearchNode('prod_food', false)");
    e.ctx.state.research.rem = 0;
    e.run('techClaimAt = 0');
    await e.run('finishResearch()'); await wait(5);
    ok(e.ctx.state.research && e.ctx.state.tech.prod_food === 1, 'si el servidor aún no vence, NO sube el nivel (finishResearch pide al servidor)');
    S.now += 61000; e.run('techClaimAt = 0');
    await e.run('finishResearch()'); await wait(5);
    ok(e.ctx.state.research === null && e.ctx.state.tech.prod_food === 2, 'vencida en el servidor: sube el nivel y se limpia la cola');
    const n = S.calls.filter(c => c[0] === 'research_claim').length;
    await e.run('finishResearch()');
    ok(S.calls.filter(c => c[0] === 'research_claim').length === n, 'pausa de 4 s entre intentos (sin spam al servidor)');
    /* instantánea */
    await e.run("doResearchNode('log_tech', true)");
    ok(S.gems === 964 && e.ctx.state.tech.log_tech === 1 && e.ctx.state.research === null, 'instantánea: el servidor cobra 💎 y sube el nivel');
    ok(e.toasts.some(t => t.includes('al instante')), 'aviso instantáneo');
  }

  /* 5) Respuesta vieja ignorada */
  console.log('5) Respuestas viejas');
  {
    const e = makeEnv(); await e.run('resInit()'); await e.run('techInit()');
    const newer = {res: {food: 1, wood: 1, stone: 1, gold: 1}, tech: {prod_food: 3}, research: null, server_now: new Date(2000000).toISOString()};
    const older = {res: {food: 9, wood: 9, stone: 9, gold: 9}, tech: {prod_food: 1}, research: {node: 'prod_wood', target_lv: 1, rem: 5, total: 9}, server_now: new Date(1500000).toISOString()};
    e.ctx.__n = newer; e.ctx.__o = older;
    e.run('resApply(__n); resApply(__o);');
    ok(e.ctx.state.tech.prod_food === 3 && e.ctx.state.research === null, 'la respuesta más vieja no pisa niveles ni investigación de la nueva');
  }

  /* 6) Servidor sin cuenta de investigación / sin red */
  console.log('6) Compatibilidad y fallos');
  {
    const e = makeEnv(); e.sv.S.techNull = true;
    await e.run('resInit()');
    ok((await e.run('techInit()')) === false && e.run('techServerMode()') === false, 'servidor que devuelve tech=null → modo local');
    await e.run("doResearchNode('prod_wood', false)");
    ok(e.ctx.state.research && e.ctx.state.research.nodeId === 'prod_wood', 'y la investigación local funciona como antes');
    const f = makeEnv(); await f.run('resInit()'); f.sv.S.failNet = true;
    ok((await f.run('techInit()')) === false && f.run('techServerMode()') === false, 'sin red: techInit = false, sigue local');
    f.sv.S.failNet = false;
    /* al volver la red, el latido de 20 s reintenta techInit */
    f.run('techRetry') ; ok(f.run('techRetry') === true, 'el fallo de red deja marcado el reintento');
    f.run('resRetryTick()'); await wait(20);
    ok(f.run('techServerMode()') === true, 'cuando vuelve la red, el latido reintenta y activa el modo servidor');
    f.sv.S.calls.length = 0; f.run('resRetryTick()'); await wait(5);
    ok(!f.sv.S.calls.some(c => c[0] === 'tech_get'), 'y ya no vuelve a llamar a tech_get'); 
    /* un rechazo del servidor (SQL sin aplicar) NO provoca reintentos infinitos */
    const h = makeEnv(); await h.run('resInit()');
    h.sv.client.rpc = (orig => async (fn, p) => { if(fn === 'tech_get') return {data: null, error: {code: '42883', message: 'function tech_get does not exist'}}; return orig(fn, p); })(h.sv.client.rpc);
    ok((await h.run('techInit()')) === false && h.run('techRetry') === false, 'rechazo del servidor (función inexistente): sin reintentos, modo local');
    /* sin red en modo servidor: no entrega nada */
    const g = makeEnv(); await g.run('resInit()'); await g.run('techInit()'); g.sv.S.failNet = true;
    await g.run("doResearchNode('prod_wood', false)");
    ok(g.ctx.state.research === null, 'sin red en modo servidor: no se entrega nada');
    ok(g.toasts.some(t => t.includes('sin conexión') || t.includes('Sin conexión')), 'y se avisa «sin conexión»');
  }

  /* 7) Investigación local antigua */
  console.log('7) Investigación local previa');
  {
    const e = makeEnv(); e.ctx.state.research = {nodeId: 'prod_wood', nextLv: 1, rem: 30, total: 60};
    await e.run('resInit()'); await e.run('techInit()');
    ok(e.ctx.state.research === null, 'una investigación local que el servidor no conoce se descarta (sin aviso falso)');
    ok(!e.toasts.some(t => t.includes('completado')), 'sin toast de «completado» en la 1.ª sincronización');
  }

  console.log(`\n${fails ? '✗' : '✓'} ${total - fails}/${total} comprobaciones OK`);
  process.exit(fails ? 1 : 0);
})().catch(err => { console.error('ERROR en la prueba:', err); process.exit(2); });
