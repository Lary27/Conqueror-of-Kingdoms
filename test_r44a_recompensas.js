/* test_r44a_recompensas.js · Prueba del cliente de recompensas por catálogo (R4.4a) con un SERVIDOR SIMULADO.
   Ejecutar:  node test_r44a_recompensas.js   (desde la carpeta del proyecto)
   Carga el wallet.js real y la función real periodKeys de game.js; lee el catálogo de supabase_reino_r4_4a.sql (respaldo de lo
   aplicado) y lo compara con los catálogos reales de index.html / game.js. El servidor simulado copia las reglas de reward_claim. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = __dirname;
let fails = 0, total = 0;
function ok(cond, msg){ total++; if(!cond){ fails++; console.log('  ✗ FALLA:', msg); } else console.log('  ✓', msg); }
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const game = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
const sql = fs.readFileSync(path.join(dir, 'supabase_reino_r4_4a.sql'), 'utf8');
function extractFn(src, name){
  const m = new RegExp('(?:async\\s+)?function\\s+' + name + '\\s*\\(').exec(src); if(!m) throw new Error('no encontré ' + name);
  let i = src.indexOf('{', m.index), depth = 0, j = i;
  for(; j < src.length; j++){ const c = src[j]; if(c === '{') depth++; else if(c === '}'){ depth--; if(!depth) break; } }
  return src.slice(m.index, j + 1);
}

/* ── Catálogo del SQL ── */
const CAT = {};
[...sql.matchAll(/^\s+\('([^']+)', '([a-z_]+)', (\d+), '(once|daily|weekly)', (null|'[^']*'::jsonb), '([^']*)'\)/gm)]
  .forEach(m => { CAT[m[1]] = {reason: m[2], gems: +m[3], period: m[4], req: m[5] === 'null' ? null : JSON.parse(m[5].split("'::jsonb")[0].slice(1))}; });

console.log('0) Catálogo: SQL vs juego');
{
  const q = html.slice(html.indexOf('const QUESTS = {'), html.indexOf('Object.keys(QUESTS)'));
  const quests = [...q.matchAll(/\{id:'([a-z0-9]+)'(.*?)gems:(\d+)/g)].map(m => ({id: m[1], body: m[2], gems: +m[3]}));
  const withGems = quests.filter(x => x.gems > 0);
  ok(quests.length === 17, `17 misiones en el juego (${quests.length})`);
  const per = id => id[0] === 'm' ? 'once' : id[0] === 'd' ? 'daily' : 'weekly';
  ok(withGems.every(x => CAT['q:' + x.id] && CAT['q:' + x.id].gems === x.gems && CAT['q:' + x.id].period === per(x.id) && CAT['q:' + x.id].reason === 'quest_reward'), `las ${withGems.length} misiones con 💎 coinciden en el SQL (importe y periodo)`);
  const maxCastle = +(html.match(/maxCastleLv:\s*(\d+)/) || [])[1];
  const R = id => CAT['q:' + id].req;
  ok(R('m1').food === 150 && R('m2').any_bld_lv === 2 && R('m3').troops === 6 && R('m4').castle_lv === 5 && R('m5').castle_lv === 10 && R('m6').castle_lv === maxCastle, `requisitos del servidor = condiciones de las misiones del juego (castillo máx. ${maxCastle})`);
  ok(/id:'m1'.*?type:'res'.*?amt:150/.test(q) && /id:'m2'.*?lv:2/.test(q) && /id:'m3'.*?amt:6/.test(q) && /id:'m4'.*?lv:5/.test(q) && /id:'m5'.*?lv:10/.test(q), 'las condiciones del juego (150 comida, Nv.2, 6 tropas, Castillo 5 y 10) son las del SQL');
  const st = JSON.parse(html.match(/const HERO_STORY_GEMS = (\[[^\]]*\])/)[1]);
  const hb = html.slice(html.indexOf('const HEROES_DATA'), html.indexOf('const HEROES = HEROES_DATA'));
  const heroes = [...new Set([...hb.matchAll(/\{\s*id:\s*'([a-z0-9_-]+)'/g)].map(m => m[1]))];
  ok(heroes.length === 12, `12 héroes en el juego (${heroes.length})`);
  ok(heroes.every(h => st.every((g, k) => { const c = CAT['story:' + h + ':' + k]; return c && c.gems === g && c.period === 'once' && c.reason === 'hero_story'; })), 'historias: 12 héroes × 5 capítulos con el importe del juego');
  const stepsBlk = html.slice(html.indexOf('steps: ['), html.indexOf('adventure: {'));
  const stepList = [...stepsBlk.matchAll(/\{id: '([a-z0-9-]+)'(.*?)\},?\n/g)];
  const gem = stepList.map((m, i) => [i, (m[2].match(/gems: (\d+)/) || [])[1]]).filter(x => x[1]);
  ok(gem.length === 1 && CAT['tut:' + gem[0][0]] && CAT['tut:' + gem[0][0]].gems === +gem[0][1], `tutorial: el paso ${gem[0] && gem[0][0]} da ${gem[0] && gem[0][1]} 💎 (clave tut:${gem[0] && gem[0][0]})`);
  const bosses = [...game.matchAll(/\{n:(\d+),[^\n]*boss:\{/g)].map(m => +m[1]);
  ok(bosses.join() === '5,10,15,20,25' && bosses.every(n => CAT['boss:' + n] && CAT['boss:' + n].gems === 50 && CAT['boss:' + n].reason === 'campaign_stage'), 'jefes 5,10,15,20,25: 50 💎');
  ok(Object.keys(CAT).length === 82, `${Object.keys(CAT).length} filas en el catálogo (esperadas 82)`);
}

console.log('1) Los 4 puntos de game.js usan walletClaim con la clave correcta');
{
  ok(/walletClaim\('story:' \+ id \+ ':' \+ k, HERO_STORY_GEMS\[k\]\)/.test(game), 'historias de héroes → story:<héroe>:<k>');
  ok(/walletClaim\('tut:' \+ t\.step, st\.gems\)/.test(game), 'tutorial → tut:<paso>');
  ok(/walletClaim\('q:' \+ id, q\.gems \|\| 0, q\.period === 'daily' \? periodKeys\(\)\.day : q\.period === 'weekly' \? periodKeys\(\)\.week : null\)/.test(game), 'misiones → q:<id> (con día/semana si son diarias/semanales)');
  ok(/walletClaim\('boss:' \+ n, 50\)/.test(game), 'primer jefe → boss:<n>');
  ok(!/walletEarn\(HERO_STORY_GEMS|walletEarn\(st\.gems|walletEarn\(q\.gems|walletEarn\(50, 'campaign_stage', 'boss/.test(game), 'ya no quedan walletEarn con importe del teléfono en esos 4 puntos');
}

/* ── Servidor simulado: mismas reglas que reward_claim del SQL ── */
function makeServer(){
  const S = {now: Date.UTC(2026, 11, 3, 15, 0, 0), gems: 100, ledger: [], calls: [], failNet: false, st: {castle_lv: 30, any_bld_lv: 5, food: 1000, troops: 50}};
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const reqOk = r => !r || ((r.castle_lv == null || S.st.castle_lv >= r.castle_lv) && (r.any_bld_lv == null || S.st.any_bld_lv >= r.any_bld_lv) && (r.food == null || S.st.food >= r.food) && (r.troops == null || S.st.troops >= r.troops));
  const rej = m => ({data: null, error: {code: 'P0001', message: m}});
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]);
    if(S.failNet) throw new Error('network');
    if(fn === 'wallet_get') return {data: {gems: S.gems}, error: null};
    if(fn === 'reward_claim'){
      const c = CAT[p.p_key]; if(!c) return rej('bad_reward');
      let ref = c.period === 'once' ? p.p_key : null;
      if(!ref){
        if(!p.p_period || !/^\d{4}-\d{2}-\d{2}$/.test(p.p_period)) return rej('bad_period');
        const pd = Date.parse(p.p_period + 'T00:00:00Z'), today = Date.parse(iso(S.now) + 'T00:00:00Z'), D = 86400000;
        if(c.period === 'daily' && Math.abs(pd - today) / D > 1) return rej('bad_period');
        if(c.period === 'weekly' && (new Date(pd).getUTCDay() !== 1 || pd > today + D || pd < today - 8 * D)) return rej('bad_period');
        ref = p.p_key + ':' + p.p_period;
      }
      if(S.ledger.some(l => l.reason === c.reason && l.ref === ref)) return {data: {ok: true, duplicate: true, granted: 0, gems: S.gems}, error: null};
      if(c.period !== 'once' && S.ledger.some(l => l.reason === c.reason && l.ref.startsWith(p.p_key + ':') && l.ref > ref)) return {data: {ok: false, error: 'period_old', granted: 0, gems: S.gems}, error: null};
      if(!reqOk(c.req)) return {data: {ok: false, error: 'requirement', granted: 0, gems: S.gems}, error: null};
      S.gems += c.gems; S.ledger.push({reason: c.reason, ref, delta: c.gems});
      return {data: {ok: true, granted: c.gems, gems: S.gems}, error: null};
    }
    if(fn === 'wallet_earn'){ S.gems += p.p_amount; return {data: {ok: true, granted: p.p_amount, gems: S.gems}, error: null}; }
    throw new Error('rpc inesperada ' + fn);
  }};
  return {S, client};
}
function loadWallet(srv, session = true){
  const toasts = [];
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout, Date, Promise, Math, Number, String, Array, document: {hidden: false, addEventListener(){}},
    state: {gems: 100, walletQueue: []}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), window: {}};
  ctx.window.COKAuth = {client: srv.client, ready: Promise.resolve(session ? {user: {id: 'u1'}, server: {id: 's1'}} : null)};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(dir, 'wallet.js'), 'utf8') + '\n;this.__api = {walletClaim, walletInit, walletDrain, walletEarn, walletQueue};', ctx);
  ctx.__toasts = toasts; return ctx;
}
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));
const periodKeysReal = new Function('return (' + extractFn(game, 'periodKeys') + ')')();   // la función REAL de game.js

(async () => {
  console.log('2) Sin sesión (pruebas locales): se suma solo en local');
  { const srv = makeServer(); const c = loadWallet(srv, false); await tick();
    const r = c.__api.walletClaim('q:m1', 5);
    ok(r === 5 && c.state.gems === 105 && srv.S.calls.length === 0, 'suma 5 en local y no llama al servidor'); }

  console.log('3) Con sesión: se ve al instante y el SERVIDOR pone el importe');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    c.__api.walletClaim('q:m5', 99999);   // el teléfono "dice" 99.999 (trampa)
    ok(c.state.gems === 100 + 99999, 'en pantalla se ve al instante lo que dijo el teléfono (provisional)');
    await tick();
    ok(srv.S.gems === 2100 && c.state.gems === 2100, 'el servidor pagó el importe del catálogo (2000) y el espejo se corrigió a 2.100');
    const call = srv.S.calls.find(x => x[0] === 'reward_claim');
    ok(call && JSON.stringify(Object.keys(call[1]).sort()) === '["p_key","p_period","p_server"]' && call[1].p_key === 'q:m5' && call[1].p_period === null, 'el teléfono NO envía importe: solo servidor, clave y periodo (null en las únicas)');
    ok(c.__api.walletQueue().length === 0, 'la cola queda vacía'); }

  console.log('4) Repetir la misma recompensa: duplicado = 0 💎 y se corrige');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    c.__api.walletClaim('story:aya:0', 50); await tick();
    ok(srv.S.gems === 150 && c.state.gems === 150, 'primera vez: +50');
    c.__api.walletClaim('story:aya:0', 50); await tick();   // editando localStorage para reclamar otra vez
    ok(srv.S.gems === 150 && c.state.gems === 150, 'segunda vez: el servidor no paga y el espejo vuelve a 150');
    c.__api.walletClaim('story:aya:1', 100); await tick();
    ok(srv.S.gems === 250, 'otro capítulo sí paga (+100)');
    c.__api.walletClaim('tut:4', 30); c.__api.walletClaim('boss:5', 50); await tick();
    ok(srv.S.gems === 330, 'tutorial (+30) y primer jefe (+50) pagan'); }

  console.log('5) Clave inventada: el servidor la rechaza y se revierte lo mostrado');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    c.__api.walletClaim('q:inventada', 5000);
    ok(c.state.gems === 5100, 'provisional: +5.000 en pantalla');
    await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100 && c.__api.walletQueue().length === 0, 'rechazada: vuelve a 100 y sale de la cola');
    c.__api.walletClaim('story:fantasma:0', 50); await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100, 'héroe que no existe: rechazado'); }

  console.log('6) Requisito en el servidor (castillo, comida, tropas…)');
  { const srv = makeServer(); srv.S.st.castle_lv = 7; const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    c.__api.walletClaim('q:m5', 2000); await tick();
    ok(srv.S.gems === 100 && c.state.gems === 100, 'Castillo Nv.7 no cobra «Corazón del Reino» (pide Nv.10): se revierte');
    ok(c.__toasts.some(t => /no aprob/.test(t)), 'el jugador ve el aviso «El servidor no aprobó esa recompensa»');
    c.__api.walletClaim('q:m4', 75); await tick();
    ok(srv.S.gems === 175 && c.state.gems === 175, 'Castillo Nv.7 sí cobra «Fortaleza en ascenso» (pide Nv.5)');
    srv.S.st.food = 100; srv.S.st.troops = 2;
    c.__api.walletClaim('q:m1', 5); c.__api.walletClaim('q:m3', 20); await tick();
    ok(srv.S.gems === 175 && c.state.gems === 175, 'sin 150 comida ni 6 tropas en el servidor: m1 y m3 no pagan');
    srv.S.st.food = 150; srv.S.st.troops = 6;
    c.__api.walletClaim('q:m1', 5); c.__api.walletClaim('q:m3', 20); await tick();
    ok(srv.S.gems === 200, 'con 150 comida y 6 tropas: pagan (+25)'); }

  console.log('7) Sin red: queda en la cola y se envía después (sin pagar dos veces)');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    srv.S.failNet = true;
    c.__api.walletClaim('boss:10', 50); await tick();
    ok(c.__api.walletQueue().length === 1 && srv.S.gems === 100 && c.state.gems === 150, 'sin red: pendiente en la cola, se ve +50');
    srv.S.failNet = false; await c.__api.walletDrain();
    ok(c.__api.walletQueue().length === 0 && srv.S.gems === 150 && c.state.gems === 150, 'con red: se confirma una sola vez (150)'); }

  console.log('8) Diarias y semanales con el día/lunes REAL de periodKeys() del juego');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    // Reloj simulado = ahora real, para que periodKeys() (que usa new Date()) y el servidor coincidan
    srv.S.now = Date.now();
    const k = periodKeysReal();
    ok(/^\d{4}-\d{2}-\d{2}$/.test(k.day) && /^\d{4}-\d{2}-\d{2}$/.test(k.week) && new Date(k.week + 'T00:00:00Z').getUTCDay() === 1, `periodKeys(): día ${k.day}, semana (lunes) ${k.week}`);
    c.__api.walletClaim('q:d1', 5, k.day); await tick();
    c.__api.walletClaim('q:d1', 5, k.day); await tick();
    ok(srv.S.gems === 105 && c.state.gems === 105, 'diaria: el mismo día solo paga una vez');
    c.__api.walletClaim('q:w1', 60, k.week); await tick();
    c.__api.walletClaim('q:w1', 60, k.week); await tick();
    ok(srv.S.gems === 165 && c.state.gems === 165, 'semanal: una vez por semana');
    c.__api.walletClaim('q:d2', 5); await tick();
    ok(srv.S.gems === 165 && c.state.gems === 165, 'diaria SIN día (periodo null): rechazada');
    c.__api.walletClaim('q:d3', 5, '2020-01-01'); await tick();
    ok(srv.S.gems === 165 && c.state.gems === 165, 'diaria con un día muy viejo/inventado: rechazada');
    const mid = new Date(k.week + 'T00:00:00Z'); mid.setUTCDate(mid.getUTCDate() + 2);
    c.__api.walletClaim('q:w2', 30, mid.toISOString().slice(0, 10)); await tick();
    ok(srv.S.gems === 165, 'semanal con una fecha que no es lunes: rechazada');
    srv.S.now += 24 * 3600 * 1000;   // pasa un día
    const next = new Date(srv.S.now), p2 = n => String(n).padStart(2, '0');
    c.__api.walletClaim('q:d1', 5, `${next.getFullYear()}-${p2(next.getMonth() + 1)}-${p2(next.getDate())}`); await tick();
    ok(srv.S.gems === 170, 'al día siguiente la diaria vuelve a pagar');
    c.__api.walletClaim('q:d1', 5, k.day); await tick();
    ok(srv.S.gems === 170 && c.state.gems === 170, 'cobrar un día ANTERIOR a otro ya cobrado: no paga (periodo viejo)'); }

  console.log('9) Compatibilidad: walletEarn (motivos aún no migrados) sigue usando wallet_earn');
  { const srv = makeServer(); const c = loadWallet(srv); await tick(); await c.__api.walletInit();
    c.__api.walletEarn(25, 'battle_loot', 'x1'); await tick();
    ok(srv.S.gems === 125 && c.state.gems === 125 && srv.S.calls.some(x => x[0] === 'wallet_earn'), 'walletEarn sigue pagando por wallet_earn'); }

  console.log(`\n${total - fails}/${total} comprobaciones OK`);
  process.exit(fails ? 1 : 0);
})();
