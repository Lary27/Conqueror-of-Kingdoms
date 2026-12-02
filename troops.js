/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ troops.js · ENTRENAMIENTO DE TROPAS VALIDADO POR EL SERVIDOR (Bloque R4.2b)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        El entrenamiento de tropas ya no se decide en el teléfono. Poner un lote en cola, reclamarlo al
                  terminar y acelerarlo con 💎 pasan por Supabase (RPC troops_train_start / troops_train_claim /
                  troops_train_skip). La hora de la cola la pone el SERVIDOR: cambiar el reloj o editar la cola en
                  localStorage no entrega tropas antes de tiempo. Acelerar cobra los 💎 en el servidor (precio calculado allí).
   ✏️ EDITAR:      TROOPS_CFG (intervalos). Los topes (lote, tiempo mínimo, tropas por hora, precio de acelerar) están en la
                  tabla troop_settings de Supabase y se editan con UPDATE, sin tocar el juego.
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, game.js vuelve al entrenamiento local de siempre (sin protección).
   ↕️ MOVER:       Después de wallet.js y antes de realm.js. troopsInit() va en el arranque justo después de walletInit().
   ⛔ NO TOCAR:    Nombres de RPC (troops_get / troops_train_* / troops_admin_grant / troops_lock / troops_unlock /
                  troops_apply_loss / troops_pvp_report / troops_buy_pack: coinciden con los .sql r4_2a, r4_2c y r4_2d) y las funciones troopsServerMode / troopsClaim / troopsStart / troopsSkip
                  (las llama game.js).
   R4.2c-2/R4.2d: agrupaciones, trono, bajas (incursión/asalto/ataque recibido), combate PvP + curación y paquete de
                  💎 con tropas pasan por el servidor. state.troops es ahora un ESPEJO del inventario oficial (troops_get):
                  se reemplaza al entrar y cada 3 min (solo si no hay envíos pendientes). Admin: troopsAdminGrantAll.
   LÍMITE:        Las bajas las CALCULA aún el teléfono (el servidor acota la fracción y la aplica a SU inventario).
                  Los recursos que cuesta entrenar los valida R4.3. Las recompensas de lo recolectado, R4.4.
   ──────────────────────────────────────────────────────────────────────── */
const TROOPS_CFG = {retrySec: 20, refreshSec: 180, initTimeoutMs: 8000, claimRetryMs: 5000};

let troopsSession = null, troopsSeeded = false, troopsBusy = false, troopsInitP = null, troopsEpoch = 0, troopsLockBusy = 0;   // troopsEpoch sube con cada acción: ignora respuestas de refresco antiguas
const troopsClaimBusy = {}, troopsClaimLast = {};

function troopsReady(){ return !!(window.COKAuth && window.COKAuth.client && troopsSession && troopsSession.user && troopsSession.server); }
function troopsServer(){ return String(troopsSession.server.id); }
/* true = hay sesión: el servidor manda. false = pruebas locales sin cuenta (modo de siempre). */
function troopsServerMode(){ return troopsReady(); }

function troopsWithTimeout(promise){
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), TROOPS_CFG.initTimeoutMs))]);
}

/* ── Convierte una fila de cola del servidor al formato que usa el juego ── */
function troopsQueueEntry(s){
  return {troopId: String(s.troop_id), qty: Math.max(1, Math.floor(Number(s.qty) || 1)),
          rem: Math.max(0, Number(s.rem) || 0), total: Math.max(1, Number(s.total) || 1)};
}

/* ── Inicio: crea tu inventario en el servidor (1.ª vez, con tope) y copia SU cola de entrenamiento al juego ── */
function troopsInit(){
  if(troopsInitP) return troopsInitP;
  troopsInitP = (async () => {
    await Promise.resolve();   // asegura que troopsInitP ya está asignado antes de que termine
    try{
      if(!troopsSession && window.COKAuth && window.COKAuth.ready){ try{ troopsSession = await window.COKAuth.ready; }catch(e){} }
      if(!troopsReady()) return false;
      const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_get', {p_server: troopsServer(), p_seed: {...(state.troops || {})}}));
      if(error) throw error;
      troopsSeeded = true;
      await troopsAdoptQueues(data.queue || []);
      await troopsDrainOutbox();   // R4.2c: tropas que estaban volviendo (o bajas por informar) cuando se cerró el juego
      if(troopsOutbox().length === 0){   // R4.2d: espejo. Segunda lectura, ya con lo pendiente confirmado
        const r2 = await troopsWithTimeout(window.COKAuth.client.rpc('troops_get', {p_server: troopsServer(), p_seed: {}}));
        if(!r2.error && r2.data) troopsMirror(r2.data.troops);
      }
      return true;
    }catch(e){ console.warn('[troops] init', e && e.message); return false; }
    finally{ troopsInitP = null; }
  })();
  return troopsInitP;
}

/* ── La cola del servidor manda. Si en el teléfono había un lote antiguo que el servidor no conoce
      (empezado antes de R4.2b), se registra una vez en el servidor con el tiempo que le quedaba. ── */
async function troopsAdoptQueues(serverQueue){
  const byCat = {};
  (serverQueue || []).forEach(s => { if(s && s.cat) byCat[s.cat] = s; });
  for(const cat of TROOP_TYPES){
    const s = byCat[cat], local = state.trainQueues[cat];
    if(s){ state.trainQueues[cat] = troopsQueueEntry(s); continue; }
    if(local && local.troopId){
      try{
        const r = await troopsRpcStart(local.troopId, local.qty, Math.max(1, Math.ceil(local.rem || 1)));
        state.trainQueues[cat] = (r && r.ok) ? {troopId: local.troopId, qty: r.qty, rem: r.rem, total: r.total} : null;
      }catch(e){ state.trainQueues[cat] = null; }
    }else state.trainQueues[cat] = null;
  }
  try{ saveState(); }catch(e){}
}

async function troopsRpcStart(troopId, qty, dur){
  const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_train_start',
    {p_server: troopsServer(), p_troop_id: troopId, p_qty: qty, p_duration: Math.max(1, Math.ceil(dur))}));
  if(error) throw error;
  return data;
}

/* ── Releer la cola del servidor cada pocos minutos (corrige relojes o colas editadas a mano) ── */
async function troopsRefresh(){
  if(!troopsReady() || troopsBusy || troopsLockBusy > 0 || Object.values(troopsClaimBusy).some(Boolean)) return;
  if(!troopsSeeded){ await troopsInit(); return; }
  const ep = troopsEpoch;
  try{
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_get', {p_server: troopsServer(), p_seed: {}}));
    if(error) throw error;
    if(ep !== troopsEpoch || troopsBusy || troopsLockBusy > 0 || Object.values(troopsClaimBusy).some(Boolean)) return;   // algo empezó mientras esperábamos
    const byCat = {};
    (data.queue || []).forEach(s => { if(s && s.cat) byCat[s.cat] = s; });
    TROOP_TYPES.forEach(cat => { state.trainQueues[cat] = byCat[cat] ? troopsQueueEntry(byCat[cat]) : null; });
    troopsMirrorIfSafe(data.troops);   // R4.2d: el inventario oficial manda
    saveState(); renderMap(); renderHUD();
  }catch(e){ console.warn('[troops] refresh', e && e.message); }
}

/* ── Entrenar: el servidor acepta o rechaza el lote. Devuelve {rem,total} o null ── */
async function troopsStart(troopId, qty, dur){
  if(troopsBusy) return null;   // evita doble toque mientras el servidor responde
  troopsBusy = true; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())){ toast('⚠️ Sin conexión con el servidor: no se entrenó'); return null; }
    const data = await troopsRpcStart(troopId, qty, dur);
    if(!data.ok){
      const msg = {queue_busy: '⏳ Ya se están entrenando tropas de ese tipo', rate_limited: '⏳ Has entrenado demasiadas tropas en la última hora'}[data.error];
      toast(msg || '⚠️ El servidor no aceptó este entrenamiento');
      if(data.error === 'queue_busy') troopsRefresh();   // el servidor ya tenía una cola: se copia al juego
      return null;
    }
    return data;
  }catch(e){
    console.warn('[troops] start', e && e.message);
    toast('⚠️ No se pudo entrenar: sin conexión o el servidor lo rechazó');
    return null;
  }finally{ troopsBusy = false; troopsEpoch++; }
}

/* ── Reclamar un lote terminado. game.js lo llama desde finishTrain cada vez que el reloj local llega a 0:
      el servidor solo lo entrega si de verdad pasó el tiempo. ── */
async function troopsClaim(cat){
  if(!troopsReady() || troopsClaimBusy[cat]) return;
  const now = Date.now();
  if(troopsClaimLast[cat] && now - troopsClaimLast[cat] < TROOPS_CFG.claimRetryMs) return;   // reintento cada 5 s
  troopsClaimLast[cat] = now;
  troopsClaimBusy[cat] = true; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())) return;
    if(!state.trainQueues[cat]) return;
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_train_claim', {p_server: troopsServer(), p_cat: cat}));
    if(error) throw error;
    if(data.ok){
      applyTrainedTroops(cat, data.troop_id, data.qty);   // las tropas que cuenta el servidor, no las del teléfono
      saveState(); renderHUD();
    }else if(data.error === 'not_ready'){
      if(state.trainQueues[cat]) state.trainQueues[cat].rem = Math.max(1, Number(data.rem) || 1);   // el reloj del móvil iba adelantado
    }else if(data.error === 'no_queue'){
      state.trainQueues[cat] = null; saveState(); renderMap(); renderHUD();   // cola que el servidor no conoce: se descarta
    }
  }catch(e){ console.warn('[troops] claim', e && e.message); }
  finally{ troopsClaimBusy[cat] = false; troopsEpoch++; }
}

/* ── Acelerar con 💎: el servidor calcula el precio, cobra y entrega el lote ── */
async function troopsSkip(cat){
  if(troopsBusy || !state.trainQueues[cat]) return;
  troopsBusy = true; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())){ toast('⚠️ Sin conexión con el servidor: no se gastaron 💎'); return; }
    if(typeof walletDrain === 'function') await walletDrain();   // primero se confirman las ganancias pendientes de 💎
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_train_skip', {p_server: troopsServer(), p_cat: cat}));
    if(error) throw error;
    if(!data.ok){
      if(data.error === 'insufficient_gems'){
        toast(`💎 Necesitas ${data.cost} diamantes para acelerar`);
        if(typeof walletApply === 'function') walletApply(data.gems);
      }else if(data.error === 'no_queue'){
        state.trainQueues[cat] = null; saveState(); renderMap(); renderHUD();
      }else toast('⚠️ El servidor no aceptó la aceleración');
      return;
    }
    if(typeof walletApply === 'function') walletApply(data.gems);   // saldo oficial de 💎
    applyTrainedTroops(cat, data.troop_id, data.qty);
    saveState(); renderHUD();
  }catch(e){
    console.warn('[troops] skip', e && e.message);
    toast('⚠️ No se pudo acelerar: sin conexión o el servidor lo rechazó');
  }finally{ troopsBusy = false; troopsEpoch++; }
}

/* ══ R4.2c · Tropas FUERA del castillo (marchas ahora; agrupaciones y trono en R4.2d) ══════════════════
   Salir = troopsLock: el servidor retira las tropas de tu inventario oficial y las guarda con un ref (el id de la marcha).
   Volver = troopsRelease: se pone en una cola de salida persistente (state.troopOutbox) y se envía al servidor con
   reintentos; el servidor devuelve como máximo lo que salió. Sin red, las tropas quedan guardadas y vuelven al reconectar. */
function troopsListToMap(list){
  const o = {};
  (list || []).forEach(a => { if(a && a.id && Number(a.qty) > 0) o[a.id] = (o[a.id] || 0) + Math.floor(Number(a.qty)); });
  return o;
}
function troopsOutbox(){ if(!Array.isArray(state.troopOutbox)) state.troopOutbox = []; return state.troopOutbox; }
function troopsIsRejection(error){ return !!(error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code) && error.code !== 'PGRST301'); }

/* Salida: true = el servidor retuvo las tropas y el juego puede enviarlas. Sin sesión (pruebas locales): siempre true. */
async function troopsLock(kind, ref, map){
  if(!troopsReady()) return true;
  troopsLockBusy++; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())){ toast('⚠️ Sin conexión con el servidor: las tropas no salieron'); return false; }
    await troopsDrainOutbox();   // primero vuelven las tropas pendientes, para que el inventario del servidor esté al día
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_lock', {p_server: troopsServer(), p_ref: String(ref), p_kind: kind, p_troops: map}));
    if(error) throw error;
    if(!data.ok){
      const msg = {not_enough_troops: '⚔️ El servidor no confirma que tengas esas tropas', too_many_out: '🚩 Ya tienes demasiadas tropas fuera del castillo',
                   too_many_refs: '🚩 Ya tienes demasiadas salidas abiertas', ref_in_use: '⚠️ Esa salida ya existe'}[data.error];
      toast(msg || '⚠️ El servidor no dejó salir a las tropas');
      return false;
    }
    return true;
  }catch(e){
    console.warn('[troops] lock', e && e.message);
    toast('⚠️ No se pudo enviar: sin conexión o el servidor lo rechazó');
    return false;
  }finally{ troopsLockBusy--; troopsEpoch++; }
}

/* Cola de salida: vueltas de tropas (unlock), bajas por fracción (loss) e informes de combate PvP (pvp).
   Persistente (state.troopOutbox) y en orden. game.js ya aplicó el cambio en pantalla; el servidor pone el tope. */
function troopsEnqueue(item){
  if(!troopsReady()) return;
  const q = troopsOutbox();
  if(q.some(x => x.ref === item.ref)) return;
  q.push(item);
  if(q.length > 60) q.splice(0, q.length - 60);
  try{ saveState(); }catch(e){}
  troopsDrainOutbox();
}
function troopsRelease(ref, returnedMap){
  troopsEnqueue({ref: String(ref).slice(0, 80), returned: {...(returnedMap || {})}});
}
/* R4.2d · Bajas por fracción de mis tropas en casa. kind: raid | assault | pvp_in. ref único por suceso. */
function troopsReportLoss(kind, ref, frac){
  frac = Number(frac); if(!(frac > 0)) return;
  troopsEnqueue({ref: String(ref).slice(0, 80), op: 'loss', kind: String(kind), frac: Math.min(1, frac)});
}
/* R4.2d · Fin de un combate PvP en vivo: bajas por tipo + fracción de curación (el servidor la acota). */
function troopsReportPvp(ref, lostMap, heal){
  const lost = {}; Object.keys(lostMap || {}).forEach(id => { const q = Math.floor(Number(lostMap[id]) || 0); if(q > 0) lost[id] = q; });
  if(!Object.keys(lost).length) return;
  troopsEnqueue({ref: String(ref).slice(0, 80), op: 'pvp', lost, heal: Math.max(0, Math.min(1, Number(heal) || 0))});
}

function troopsSendItem(q){
  const c = window.COKAuth.client, sv = troopsServer();
  if(q.op === 'loss') return c.rpc('troops_apply_loss', {p_server: sv, p_kind: q.kind, p_ref: q.ref, p_frac: q.frac});
  if(q.op === 'pvp') return c.rpc('troops_pvp_report', {p_server: sv, p_ref: q.ref, p_lost: q.lost, p_heal: q.heal});
  return c.rpc('troops_unlock', {p_server: sv, p_ref: q.ref, p_returned: q.returned});
}

let troopsDrainP = null;
function troopsDrainOutbox(){
  if(troopsDrainP) return troopsDrainP;
  troopsDrainP = (async () => {
    await Promise.resolve();
    try{
      while(troopsReady() && troopsSeeded && troopsOutbox().length){
        const q = troopsOutbox()[0];
        let res;
        try{ res = await troopsWithTimeout(troopsSendItem(q)); }
        catch(e){ break; }   // sin red: se reintenta luego
        if(res.error){
          if(!troopsIsRejection(res.error)) break;
          console.warn('[troops] envío rechazado', q.ref, res.error.message);
        }
        troopsOutbox().shift();
        try{ saveState(); }catch(e){}
        if(!res.error && res.data && res.data.troops) troopsMirrorIfSafe(res.data.troops);   // solo si ya no queda nada pendiente
      }
    }finally{ troopsDrainP = null; }
  })();
  return troopsDrainP;
}

/* ── R4.2d · ESPEJO: state.troops = inventario oficial del servidor (las tropas fuera, en escrow, no cuentan) ── */
function troopsMirror(serverTroops){
  if(!serverTroops || typeof serverTroops !== 'object' || typeof TROOPS === 'undefined') return;
  TROOPS.forEach(t => { state.troops[t.id] = Math.max(0, Math.floor(Number(serverTroops[t.id]) || 0)); });
  try{ saveState(); }catch(e){}
  try{ renderHUD(); }catch(e){}
}
/* Solo si no hay nada en vuelo: ni envíos pendientes, ni salidas, ni entrenamientos reclamándose */
function troopsMirrorIfSafe(serverTroops){
  if(troopsOutbox().length || troopsBusy || troopsLockBusy > 0 || Object.values(troopsClaimBusy).some(Boolean)) return false;
  troopsMirror(serverTroops); return true;
}

/* ── R4.2d · Paquete de 💎 con tropas: el servidor cobra y entrega. Devuelve {infantry, artillery} o null ── */
async function troopsBuyPack(){
  if(troopsBusy) return null;
  troopsBusy = true; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())){ toast('⚠️ Sin conexión con el servidor: no se gastaron 💎'); return null; }
    if(typeof walletDrain === 'function') await walletDrain();
    const ref = 'p' + Date.now() + Math.floor(Math.random() * 9999);
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_buy_pack', {p_server: troopsServer(), p_ref: ref}));
    if(error) throw error;
    if(!data.ok){
      if(data.error === 'insufficient_gems'){ toast(`💎 Necesitas ${data.cost} diamantes`); if(typeof walletApply === 'function') walletApply(data.gems); }
      else toast('⚠️ El servidor no aceptó la compra');
      return null;
    }
    if(typeof walletApply === 'function') walletApply(data.gems);
    state.troops.infantry = (state.troops.infantry || 0) + data.infantry;
    state.troops.artillery = (state.troops.artillery || 0) + data.artillery;
    saveState();
    return data;
  }catch(e){
    console.warn('[troops] pack', e && e.message);
    toast('⚠️ No se pudo comprar: sin conexión o el servidor lo rechazó');
    return null;
  }finally{ troopsBusy = false; troopsEpoch++; }
}

/* ── R4.2d · Admin: +1000 de cada tropa, concedidas por el SERVIDOR (solo cuentas de app_admins) ── */
async function troopsAdminGrantAll(){
  if(troopsBusy) return false;
  troopsBusy = true; troopsEpoch++;
  try{
    if(!troopsSeeded && !(await troopsInit())){ toast('⚠️ Sin conexión con el servidor'); return false; }
    for(const t of TROOPS){
      const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_admin_grant', {p_server: troopsServer(), p_troop_id: t.id, p_qty: 1000}));
      if(error) throw error;
      state.troops[t.id] = (state.troops[t.id] || 0) + 1000;
      if(data && data.troops && t === TROOPS[TROOPS.length - 1] && !troopsOutbox().length) troopsMirror(data.troops);
    }
    saveState();
    return true;
  }catch(e){
    console.warn('[troops] admin grant', e && e.message);
    toast('⚠️ El servidor no concedió las tropas (¿cuenta admin?)');
    return false;
  }finally{ troopsBusy = false; troopsEpoch++; }
}

/* ── Arranque: misma sesión que auth.js ── */
(function troopsBoot(){
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    troopsSession = sess;
    setInterval(() => { if(!document.hidden){ if(!troopsSeeded) troopsInit(); else troopsDrainOutbox(); } }, TROOPS_CFG.retrySec * 1000);
    setInterval(() => { if(!document.hidden) troopsRefresh(); }, TROOPS_CFG.refreshSec * 1000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) troopsRefresh(); });
  }).catch(() => {});
})();
