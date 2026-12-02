/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ resources.js · RECURSOS 🌾🪵🪨🪙 VALIDADOS POR EL SERVIDOR (Bloque R4.3b)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        El saldo OFICIAL de comida, madera, piedra y oro vive en Supabase (tabla player_resources) y el
                  servidor calcula la PRODUCCIÓN con el tiempo real. state.res es solo un ESPEJO para dibujar la pantalla.
                  Gastar = resSpend (el servidor comprueba que tienes los recursos ANTES de que el juego entregue nada).
                  Ganar = resEarn (se ve al instante y el servidor lo valida: motivo, importe máximo, tope por hora y
                  sin repetir). Editar localStorage ya no sirve: el saldo se relee al entrar, al volver a la app y cada 3 min.
   ✏️ EDITAR:      RES_CFG (intervalos). Los motivos y topes están en la tabla res_rules de Supabase (se editan con UPDATE).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, game.js no encuentra resSpend/resEarn y deja de funcionar el gasto.
   ↕️ MOVER:       Después de troops.js y antes de realm.js. resInit() va en el arranque justo después de troopsInit().
   ⛔ NO TOCAR:    Nombres de RPC (res_get / res_spend / res_earn / res_admin_grant: coinciden con supabase_reino_r4_3a.sql),
                  state.resOutbox (ganancias pendientes de confirmar; se guardan con la partida) y las funciones
                  resServerMode / resSpend / resEarn / resAdminGrant / resSkipLocalProd (las llaman game.js, alliance.js e index.html).
   R4.3c-2:       OBRAS en el servidor. Con sesión, construir/mejorar/omitir/desbloquear 2.ª fila/terminar pasan por buildStart,
                  buildSkip, buildUnlockRow2 y buildClaim (RPC build_start/build_skip/build_unlock_row2/build_claim). El servidor
                  cobra recursos y 💎, pone la hora de fin y sube el nivel; resApply copia cola (state.buildQueues), 2.ª fila
                  (state.row2Unlocked) y niveles (state.grid[i].bld/lv) del servidor. Sin sesión todo sigue local.
   LÍMITE:        Los multiplicadores de investigación/héroes/títulos los informa el teléfono y el servidor los acota (R4.3d).
                  Los Libros de guerra / Sellos de Bóveda siguen siendo locales. Un edificio que solo existía en el teléfono
                  (no en el servidor) se queda como está hasta que se mejore; el nivel que dice el servidor siempre gana.
   ──────────────────────────────────────────────────────────────────────── */
const RES_CFG = {retrySec: 20, refreshSec: 180, initTimeoutMs: 8000, maxQueue: 60, offlineSkipSec: 30};

let resSession = null, resSeeded = false, resBusy = false, resInitP = null, resDrainP = null, resEpoch = 0;
let resInfo = null;          // última respuesta del servidor: {rates, cap, buildings}
let resBootBefore = null;    // saldo local ANTES de copiar el del servidor al entrar (lo usa el informe «mientras estabas fuera»)

function resReady(){ return !!(window.COKAuth && window.COKAuth.client && resSession && resSession.user && resSession.server); }
function resServer(){ return String(resSession.server.id); }
/* true = hay sesión: el servidor manda. false = pruebas locales sin cuenta (modo de siempre). */
function resServerMode(){ return resReady(); }
function resRid(){ return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function resWithTimeout(promise){
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), RES_CFG.initTimeoutMs))]);
}
/* Un rechazo del servidor (motivo/ref inválido) trae código SQLSTATE; un fallo de red no. */
function resIsRejection(error){ return !!(error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code) && error.code !== 'PGRST301'); }

function resOutbox(){ if(!Array.isArray(state.resOutbox)) state.resOutbox = []; return state.resOutbox; }
function resQueuedSum(){
  const s = {};
  resOutbox().forEach(q => { Object.keys(q.amounts || {}).forEach(k => { s[k] = (s[k] || 0) + (Number(q.amounts[k]) || 0); }); });
  return s;
}
/* Deja solo los recursos conocidos con cantidades enteras > 0 */
function resCleanAmounts(obj){
  const o = {};
  RES.forEach(r => { const v = Math.floor(Number(obj && obj[r.id]) || 0); if(v > 0) o[r.id] = v; });
  return o;
}

/* ── Multiplicadores que informa el teléfono (investigación + héroes + títulos). El servidor los acota. ── */
function resBaseRates(){
  const rates = {food: 0, wood: 0, stone: 0, gold: 0};
  const L = getCastleLv() - 1, castleBase = 1 + 0.5 * L + 0.15 * L * L;
  RES.forEach(r => { rates[r.id] += castleBase; });
  state.grid.forEach(c => {
    if(!c || !c.bld || c.lv <= 0) return;
    const info = BLD[c.bld];
    if(info && info.prod) rates[info.prod] += prodLevelMult(c.lv) * info.baseProd;
  });
  return rates;
}
function resBaseCap(){
  let cap = 600;
  state.grid.forEach(c => {
    if(!c || !c.bld || c.lv <= 0 || !BLD[c.bld]) return;
    if(c.bld === 'castle') cap += Math.round(storageCapAtLv(c.lv) * 0.25);
    else if(c.bld === 'storage') cap += storageCapAtLv(c.lv);
    else cap += c.lv * 40;
  });
  return cap;
}
function resMult(){
  const now = getProdRates(), base = resBaseRates(), m = {};
  RES.forEach(r => { m[r.id] = base[r.id] > 0 ? Math.max(1, Math.round((now[r.id] / base[r.id]) * 10000) / 10000) : 1; });
  const bc = resBaseCap();
  m.cap = bc > 0 ? Math.max(1, Math.round((getMaxCap() / bc) * 10000) / 10000) : 1;
  return m;
}
function resSeedPayload(){
  const grid = [];
  state.grid.forEach((c, idx) => { if(c && c.bld && c.lv > 0) grid.push({idx, b: c.bld, lv: c.lv}); });
  const res = {}; RES.forEach(r => { res[r.id] = Math.floor(state.res[r.id] || 0); });
  return {res, grid};
}

/* ── R4.3c-2: copia al juego la cola de obras, la 2.ª fila y los niveles que dice el SERVIDOR ──
      Ignora respuestas más viejas que otra ya aplicada (server_now) para que una respuesta lenta no pise a una nueva. */
let resBuildSynced = false, resLastNow = 0;
function resApplyBuild(data){
  if(!data || (!Array.isArray(data.queue) && data.buildings == null && typeof data.row2 !== 'boolean')) return;
  const t = data.server_now ? Date.parse(data.server_now) : 0;
  if(t && t < resLastNow) return;
  if(t) resLastNow = t;
  const first = !resBuildSynced; resBuildSynced = true;   // la 1.ª vez no se avisa de obras antiguas que el servidor no conoce
  let changed = false;
  if(data.buildings && typeof data.buildings === 'object'){
    Object.keys(data.buildings).forEach(k => {
      const i = Number(k), c = state.grid[i], b = data.buildings[k];
      if(!c || !b || !BLD[b.b]) return;
      const lv = Math.floor(Number(b.lv) || 0);
      if(lv <= 0) return;
      if(c.bld !== b.b || c.lv !== lv){ c.bld = b.b; c.lv = lv; c.ghost = null; changed = true; }
    });
    if(changed) Object.keys(BLD).forEach(id => { try{ clearGhostIfBuilt(id); }catch(e){} });
  }
  if(typeof data.row2 === 'boolean' && state.row2Unlocked !== data.row2){ state.row2Unlocked = data.row2; changed = true; }
  if(Array.isArray(data.queue)){
    const nq = [null, null];
    data.queue.forEach(q => {
      const sl = Number(q.slot);
      if(sl === 0 || sl === 1) nq[sl] = {idx: Number(q.idx), bld: String(q.bld), targetLv: Number(q.target_lv), rem: Math.max(0, Number(q.rem) || 0), total: Math.max(1, Number(q.total) || 1)};
    });
    (state.buildQueues || []).forEach(old => {
      if(!old) return;
      const still = nq.some(n => n && n.idx === old.idx && n.bld === old.bld && n.targetLv === old.targetLv);
      if(!still && !first && BLD[old.bld]) toast(`✅ ${BLD[old.bld].name} Nv.${old.targetLv} listo`);
      if(!still && first) console.warn('[res] obra local sin registro en el servidor: descartada', old);
    });
    state.buildQueues = nq; changed = true;
  }
  if(data.gems != null && typeof walletApply === 'function') walletApply(data.gems);
  if(changed){ try{ if(typeof renderMap === 'function') renderMap(); }catch(e){} }
}

/* El servidor dice cuánto hay; encima se suman las ganancias aún sin confirmar (se ven al instante). */
function resApply(data){
  if(!data || !data.res) return;
  const q = resQueuedSum();
  RES.forEach(r => { state.res[r.id] = Math.max(0, Math.floor(Number(data.res[r.id]) || 0) + (q[r.id] || 0)); });
  resInfo = {rates: data.rates || null, cap: data.cap != null ? data.cap : null, buildings: data.buildings || null};
  resApplyBuild(data);
  try{ saveState(); renderHUD(); }catch(e){}
}

/* ── Inicio: lee el saldo oficial (la 1.ª vez se crea tu cuenta con tus recursos y edificios actuales, con tope) ── */
function resInit(){
  if(resInitP) return resInitP;
  resInitP = (async () => {
    await Promise.resolve();   // asegura que resInitP ya está asignado antes de que termine
    try{
      if(!resSession && window.COKAuth && window.COKAuth.ready){ try{ resSession = await window.COKAuth.ready; }catch(e){} }
      if(!resReady()) return false;
      const before = {...state.res};
      const {data, error} = await resWithTimeout(window.COKAuth.client.rpc('res_get', {p_server: resServer(), p_seed: resSeedPayload(), p_mult: resMult()}));
      if(error) throw error;
      if(!resSeeded) resBootBefore = before;
      resSeeded = true; resEpoch++;
      resApply(data);
      resDrain();
      return true;
    }catch(e){ console.warn('[res] init', e && e.message); return false; }
    finally{ resInitP = null; }
  })();
  return resInitP;
}

/* ── Releer el saldo del servidor (pisa cualquier cambio hecho a mano en el móvil). Solo si no hay nada en vuelo. ── */
async function resRefresh(){
  if(!resReady() || resBusy) return;
  if(!resSeeded){ await resInit(); return; }
  await resDrain();
  if(resOutbox().length || resBusy) return;
  const ep = resEpoch;
  try{
    const {data, error} = await resWithTimeout(window.COKAuth.client.rpc('res_get', {p_server: resServer(), p_seed: {}, p_mult: resMult()}));
    if(error) throw error;
    if(ep !== resEpoch || resBusy || resOutbox().length) return;   // algo empezó mientras esperábamos
    resApply(data);
  }catch(e){ console.warn('[res] refresh', e && e.message); }
}

/* ── index.html la consulta en advanceSimulation: tras estar fuera mucho rato, el servidor ya acumuló la producción ── */
function resSkipLocalProd(dt){ return resReady() && resSeeded && dt > RES_CFG.offlineSkipSec; }

/* ── Ganar recursos: se ven al instante y se confirman en el servidor (cola persistente, sin duplicados por ref).
      amounts = {food, wood, stone, gold}. Devuelve lo realmente sumado. ── */
function resEarn(amounts, reason, ref){
  const a = resCleanAmounts(amounts);
  if(!Object.keys(a).length) return {};
  RES.forEach(r => { if(a[r.id]) state.res[r.id] = (state.res[r.id] || 0) + a[r.id]; });
  if(!resReady()){ try{ saveState(); }catch(e){} return a; }   // sin sesión (pruebas locales): queda solo en local
  const q = resOutbox();
  q.push({ref: String(ref || resRid()).slice(0, 80), reason: String(reason), amounts: a});
  if(q.length > RES_CFG.maxQueue) q.splice(0, q.length - RES_CFG.maxQueue);
  try{ saveState(); }catch(e){}
  resDrain();
  return a;
}
/* Devolución de algo cobrado y no entregado (obra o entrenamiento que no se pudo empezar) */
function resRefund(cost, ref){ return resEarn(cost, 'refund', ref); }

/* ── Envía las ganancias pendientes al servidor, una a una y en orden ── */
function resDrain(){
  if(resDrainP) return resDrainP;
  resDrainP = (async () => {
    await Promise.resolve();
    try{
      while(resReady() && resSeeded && resOutbox().length){
        const q = resOutbox()[0];
        let res;
        try{ res = await resWithTimeout(window.COKAuth.client.rpc('res_earn', {p_server: resServer(), p_reason: q.reason, p_amounts: q.amounts, p_ref: q.ref})); }
        catch(e){ break; }   // sin red: se reintenta luego
        let rejected = false;
        if(res.error){
          if(!resIsRejection(res.error)) break;
          rejected = true; console.warn('[res] earn rechazado', q.reason, res.error.message);
        }else if(res.data && res.data.ok === false){
          rejected = true; console.warn('[res] earn rechazado', q.reason, res.data.error);
        }
        resOutbox().shift(); resEpoch++;
        if(rejected){   // era una ganancia optimista: se revierte
          RES.forEach(r => { if(q.amounts[r.id]) state.res[r.id] = Math.max(0, (state.res[r.id] || 0) - q.amounts[r.id]); });
          try{ saveState(); renderHUD(); }catch(e){}
          if(res.data && res.data.res) resApply(res.data);
          continue;
        }
        resApply(res.data);
      }
    }finally{ resDrainP = null; }
  })();
  return resDrainP;
}

/* ── Gastar: el juego solo entrega lo comprado si esto devuelve true. cost = {food, wood, stone, gold} ── */
async function resSpend(reason, cost, ref){
  const c = {};
  RES.forEach(r => { const v = Math.ceil(Number(cost && cost[r.id]) || 0); if(v > 0) c[r.id] = v; });
  if(!Object.keys(c).length) return true;   // gratis (p. ej. tutorial)
  if(!resReady()){   // sin sesión (pruebas locales): modo local de siempre
    if(!hasRes(c)) return false;
    payRes(c); return true;
  }
  if(resBusy) return false;   // evita doble toque mientras el servidor responde
  resBusy = true; resEpoch++;
  try{
    if(!resSeeded && !(await resInit())){ toast('⚠️ Sin conexión con el servidor: no se gastaron recursos'); return false; }
    await resDrain();   // primero se confirman las ganancias pendientes
    const {data, error} = await resWithTimeout(window.COKAuth.client.rpc('res_spend', {p_server: resServer(), p_reason: reason, p_cost: c, p_ref: ref || null}));
    if(error) throw error;
    resApply(data);
    if(!data.ok){
      if(data.error === 'insufficient_resources') toast('❌ El servidor dice que no tienes suficientes recursos');
      else toast('⚠️ El servidor no aceptó el gasto');
      return false;
    }
    return true;
  }catch(e){
    console.warn('[res] spend', e && e.message);
    toast('⚠️ No se pudo gastar: sin conexión o el servidor lo rechazó');
    return false;
  }finally{ resBusy = false; resEpoch++; }
}

/* ── Admin: +cantidad de cada recurso, SOLO si tu cuenta está en app_admins (lo valida el servidor) ── */
async function resAdminGrant(n){
  if(!resReady()) return false;
  if(resBusy) return false;
  resBusy = true; resEpoch++;
  try{
    if(!resSeeded && !(await resInit())){ toast('⚠️ Sin conexión con el servidor'); return false; }
    await resDrain();
    const {data, error} = await resWithTimeout(window.COKAuth.client.rpc('res_admin_grant', {p_server: resServer(), p_amount: n}));
    if(error) throw error;
    resApply(data);
    return true;
  }catch(e){ console.warn('[res] admin', e && e.message); toast('⛔ El servidor no permitió esta acción'); return false; }
  finally{ resBusy = false; resEpoch++; }
}

/* ══════════ R4.3c-2 · OBRAS EN EL SERVIDOR ══════════
   Cada función devuelve la respuesta del servidor ({ok, error?, …}) o null si no hubo red / el servidor rechazó la llamada.
   El servidor calcula coste y duración; el teléfono solo informa reducciones (héroes, investigación, títulos) y él las acota. */
async function resCall(fn, params, quiet){
  if(!resReady() || resBusy) return null;
  resBusy = true; resEpoch++;
  try{
    if(!resSeeded && !(await resInit())){ if(!quiet) toast('⚠️ Sin conexión con el servidor'); return null; }
    await resDrain();   // primero se confirman las ganancias pendientes
    const {data, error} = await resWithTimeout(window.COKAuth.client.rpc(fn, Object.assign({p_server: resServer()}, params || {})));
    if(error) throw error;
    resApply(data);
    return data;
  }catch(e){
    console.warn('[res]', fn, e && e.message);
    if(!quiet) toast('⚠️ No se pudo completar: sin conexión o el servidor lo rechazó');
    return null;
  }finally{ resBusy = false; resEpoch++; }
}
function buildInfo(){
  const tech = Math.min(0.45, getResearchPct('log_build') / 100);
  const other = Math.max(0, Math.min(0.6, tech + getHeroSpecPct('build_time') / 100 + titleMod('build')));
  return {cost_red: Math.max(0, Math.min(0.4, getHeroSpecPct('build_cost') / 100)), time_red: other, tutorial: !!isTutLocked()};
}
function buildErrorText(d){
  const e = d && d.error;
  const m = {
    cell_taken: 'Esa casilla ya tiene otro edificio', bad_cell: 'Casilla inválida', max_level: 'Nivel máximo alcanzado',
    plot_busy: 'Esta casilla ya está en construcción', queue_full: 'Todas las filas de construcción están ocupadas',
    prereq_building: 'Mejora antes la Muralla y el Centro de Tecnología al nivel del Castillo',
    unique_building: 'Ya tienes este edificio (solo se permite uno)', producer_limit: 'Alcanzaste el límite de este generador',
    barracks_limit: 'Alcanzaste el límite de cuarteles de este tipo', tutorial_not_allowed: 'El tutorial no permite esta obra',
    tutorial_done: 'Las obras gratis del tutorial ya se usaron', insufficient_resources: 'Recursos insuficientes',
    insufficient_gems: 'No tienes suficientes 💎', no_queue: 'No hay obra que omitir'
  };
  if(e === 'castle_too_low') return `Sube el ${bldName('castle')} a Nv. ${d.need || '?'} antes`;
  return m[e] || 'El servidor no aceptó la obra';
}
function buildStart(idx, bldId, opts){
  return resCall('build_start', {p_idx: idx, p_bld: bldId, p_info: buildInfo(), p_instant: !!(opts && opts.instant)});
}
function buildSkip(slot){ return resCall('build_skip', {p_slot: slot}); }
function buildUnlockRow2(){ return resCall('build_unlock_row2', {}); }
/* Confirma las obras terminadas. Silencioso (no molesta sin red) y con pausa de 4 s entre intentos fallidos. */
let buildClaimBusy = false, buildClaimAt = 0;
async function buildClaim(){
  if(buildClaimBusy || resBusy || Date.now() - buildClaimAt < 4000) return null;
  buildClaimBusy = true; buildClaimAt = Date.now();
  try{ const d = await resCall('build_claim', {}, true); if(d){ saveState(); renderHUD(); } return d; }
  finally{ buildClaimBusy = false; }
}

/* ── Arranque: misma sesión que auth.js ── */
(function resBoot(){
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    resSession = sess;
    setInterval(() => { if(!document.hidden && !resBusy){ if(!resSeeded) resInit(); else resDrain(); } }, RES_CFG.retrySec * 1000);
    setInterval(() => { if(!document.hidden) resRefresh(); }, RES_CFG.refreshSec * 1000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) resRefresh(); });
  }).catch(() => {});
})();
