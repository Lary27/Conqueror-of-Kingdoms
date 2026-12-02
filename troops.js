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
   ⛔ NO TOCAR:    Nombres de RPC (troops_get / troops_train_start / troops_train_claim / troops_train_skip / troops_admin_grant:
                  coinciden con supabase_reino_r4_2a.sql) y las funciones troopsServerMode / troopsClaim / troopsStart / troopsSkip
                  (las llama game.js).
   LÍMITE:        state.troops (cuántas tropas tienes) sigue siendo local hasta R4.2d. Se protege el ENTRENAMIENTO (R4.2b) y las
                  MARCHAS de recolección (R4.2c: el servidor retiene las tropas que salen y solo devuelve lo que salió).
                  Los recursos que cuesta entrenar los valida R4.3. Las recompensas de lo recolectado, R4.4.
   ──────────────────────────────────────────────────────────────────────── */
const TROOPS_CFG = {retrySec: 20, refreshSec: 180, initTimeoutMs: 8000, claimRetryMs: 5000};

let troopsSession = null, troopsSeeded = false, troopsBusy = false, troopsInitP = null, troopsEpoch = 0;   // troopsEpoch sube con cada acción: ignora respuestas de refresco antiguas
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
      troopsDrainOutbox();   // R4.2c: tropas que estaban volviendo cuando se cerró el juego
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
  if(!troopsReady() || troopsBusy || Object.values(troopsClaimBusy).some(Boolean)) return;
  if(!troopsSeeded){ await troopsInit(); return; }
  const ep = troopsEpoch;
  try{
    const {data, error} = await troopsWithTimeout(window.COKAuth.client.rpc('troops_get', {p_server: troopsServer(), p_seed: {}}));
    if(error) throw error;
    if(ep !== troopsEpoch || troopsBusy || Object.values(troopsClaimBusy).some(Boolean)) return;   // algo empezó mientras esperábamos
    const byCat = {};
    (data.queue || []).forEach(s => { if(s && s.cat) byCat[s.cat] = s; });
    TROOP_TYPES.forEach(cat => { state.trainQueues[cat] = byCat[cat] ? troopsQueueEntry(byCat[cat]) : null; });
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
  }
}

/* Vuelta: se encola y se envía. game.js ya suma las tropas en pantalla; el servidor pone el tope. */
function troopsRelease(ref, returnedMap){
  if(!troopsReady()) return;
  const q = troopsOutbox();
  if(q.some(x => x.ref === String(ref))) return;
  q.push({ref: String(ref).slice(0, 80), returned: {...(returnedMap || {})}});
  if(q.length > 60) q.splice(0, q.length - 60);
  try{ saveState(); }catch(e){}
  troopsDrainOutbox();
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
        try{ res = await troopsWithTimeout(window.COKAuth.client.rpc('troops_unlock', {p_server: troopsServer(), p_ref: q.ref, p_returned: q.returned})); }
        catch(e){ break; }   // sin red: se reintenta luego
        if(res.error){
          if(!troopsIsRejection(res.error)) break;
          console.warn('[troops] unlock rechazado', q.ref, res.error.message);
        }
        troopsOutbox().shift();
        try{ saveState(); }catch(e){}
      }
    }finally{ troopsDrainP = null; }
  })();
  return troopsDrainP;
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
