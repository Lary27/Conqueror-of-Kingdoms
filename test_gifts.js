/* test_gifts.js · buzón de regalos (gifts.js) con servidor y DOM simulados */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const src = fs.readFileSync(path.join(__dirname, 'gifts.js'), 'utf8'), idx = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
ok(/<script src="gifts\.js"><\/script>/.test(idx) && idx.indexOf('gifts.js"') > idx.indexOf('resources.js"'), 'index.html carga gifts.js después de resources.js');
ok(!/service_role/.test(src), 'sin claves secretas');

function el(){ const e = {style: {}, children: [], _h: '', set innerHTML(v){ this._h = v; }, get innerHTML(){ return this._h; }, appendChild(c){ this.children.push(c); }, addEventListener(){}, querySelector(){ return el(); }, querySelectorAll(){ return []; }, textContent: ''}; return e; }
function make({net = true} = {}){
  const S = {calls: [], gifts: [{id: 1, kind: 'gems', payload: {amount: 250}, message: 'hola <b>'}, {id: 2, kind: 'resources', payload: {food: 1000, gold: 50}}, {id: 3, kind: 'troops', payload: {troop_id: 'inf1', qty: 7}},
    {id: 4, kind: 'item', payload: {item: 'bag', res: 'wood', size: 15000, qty: 2}}, {id: 5, kind: 'item', payload: {item: 'speedup', minutes: 30}}, {id: 6, kind: 'item', payload: {item: 'books', qty: 3}}, {id: 7, kind: 'item', payload: {item: 'seals', qty: 4}}], claimed: new Set(), net};
  const client = {rpc: async (fn, p) => {
    S.calls.push([fn, p]); if(!S.net) throw new Error('network');
    if(fn === 'gift_list') return {data: {ok: true, gifts: S.gifts.filter(g => !S.claimed.has(g.id))}, error: null};
    if(fn === 'gift_claim'){
      const g = S.gifts.find(x => x.id === p.p_gift_id); if(!g) return {data: {ok: false, error: 'not_found'}, error: null};
      if(S.claimed.has(g.id)) return {data: {ok: true, duplicate: true, kind: g.kind}, error: null};
      S.claimed.add(g.id);
      if(g.kind === 'gems') return {data: {ok: true, kind: 'gems', gems: 5250}, error: null};
      if(g.kind === 'resources') return {data: {ok: true, kind: 'resources', res: {food: 9000, wood: 1, stone: 2, gold: 3}}, error: null};
      if(g.kind === 'troops') return {data: {ok: true, kind: 'troops', troops: {inf1: 57}}, error: null};
      return {data: {ok: true, kind: 'item', payload: g.payload}, error: null};
    }
    throw new Error('rpc inesperada ' + fn);
  }};
  const toasts = [], applied = {gems: null, res: null, troops: null};
  const els = {}; const doc = {hidden: false, body: el(), head: el(), createElement: () => el(), getElementById: id => els[id] || (els[id] = el()), addEventListener(){}};
  const ctx = {console: {...console, warn(){}}, setInterval: () => 0, setTimeout: () => 0, Date, Promise, Math, Number, String, Array, document: doc,
    state: {speedupMin: 10, combatBooks: 1, vaultSeals: 1, bags: null}, saveState(){}, renderHUD(){}, toast: t => toasts.push(t), fmtNum: n => String(n),
    TROOPS: [{id: 'inf1', name: 'Lancero', ico: '🛡️'}], window: {}, walletApply: g => { applied.gems = g; }, resApply: d => { applied.res = d.res; }, troopsMirrorIfSafe: t => { applied.troops = t; return true; }, troopsInit(){},
    addBag: (r, s, n) => { ctx.state.bags = ctx.state.bags || {}; ctx.state.bags[r] = ctx.state.bags[r] || {}; ctx.state.bags[r][s] = (ctx.state.bags[r][s] || 0) + n; }};
  ctx.window.COKAuth = {client, ready: Promise.resolve({user: {id: 'u1'}, server: {id: 's1'}})};
  vm.createContext(ctx); vm.runInContext(src + '\n;this.__api = {giftRefresh, giftClaim, giftLabel, giftEsc, giftSession: () => giftSession, giftList: () => giftList};', ctx);
  return {S, ctx, toasts, applied, els};
}
const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));
(async () => {
  console.log('1) Etiquetas y escape');
  { const {ctx} = make(); const a = ctx.__api;
    ok(a.giftLabel({kind: 'gems', payload: {amount: 250}}) === '💎 250 diamantes', 'etiqueta de 💎');
    ok(/Lancero/.test(a.giftLabel({kind: 'troops', payload: {troop_id: 'inf1', qty: 7}})), 'etiqueta de tropas con nombre del juego');
    ok(a.giftEsc('<b>"x"</b>') === '&lt;b&gt;&quot;x&quot;&lt;/b&gt;', 'el mensaje del admin se escapa (sin HTML inyectado)'); }
  console.log('2) Listar y reclamar cada tipo');
  { const {S, ctx, toasts, applied} = make(); await tick(); const a = ctx.__api;
    await tick(); await a.giftRefresh(); ok(a.giftList().length === 7 && toasts.some(t => /7 regalos/.test(t)), 'con sesión: 7 pendientes y aviso');
    await a.giftClaim(1); ok(applied.gems === 5250 && a.giftList().length === 6, '💎: el espejo toma el saldo del servidor');
    await a.giftClaim(2); ok(applied.res && applied.res.food === 9000, 'recursos: el espejo toma los del servidor');
    await a.giftClaim(3); ok(applied.troops && applied.troops.inf1 === 57, 'tropas: el espejo toma las del servidor');
    await a.giftClaim(4); ok(ctx.state.bags.wood[15000] === 2, 'bolsas: se agregan al inventario');
    await a.giftClaim(5); await a.giftClaim(6); await a.giftClaim(7);
    ok(ctx.state.speedupMin === 40 && ctx.state.combatBooks === 4 && ctx.state.vaultSeals === 5, 'aceleración, libros y sellos suman al inventario');
    ok(a.giftList().length === 0, 'lista vacía al terminar'); }
  console.log('3) Duplicado, inexistente y sin red');
  { const {S, ctx, applied} = make(); await tick(); const a = ctx.__api; await tick(); await a.giftRefresh();
    await a.giftClaim(5); await a.giftClaim(5);
    ok(ctx.state.speedupMin === 40, 'reclamar dos veces: el ítem solo se suma una vez');
    await a.giftClaim(99); ok(a.giftList().length === 6, 'regalo inexistente: no rompe');
    S.net = false; const before = a.giftList().length; await a.giftClaim(6);
    ok(a.giftList().length === before && ctx.state.combatBooks === 1, 'sin red: no entrega nada y el regalo sigue en la lista'); }
  console.log('4) Sin sesión');
  { const {S, ctx} = make(); ctx.window.COKAuth.ready = Promise.resolve(null); const c2 = vm.createContext(Object.assign({}, ctx, {window: {COKAuth: {client: ctx.window.COKAuth.client, ready: Promise.resolve(null)}}}));
    vm.runInContext(src + '\n;this.__api = {giftRefresh, giftList: () => giftList};', c2); await tick(); await c2.__api.giftRefresh();
    ok(S.calls.length === 0 && c2.__api.giftList().length === 0, 'sin sesión: no llama al servidor ni muestra nada'); }
  console.log(`\n${pass}/${pass + fail} comprobaciones ${fail ? 'CON FALLOS' : 'OK'}`); process.exit(fail ? 1 : 0);
})();
