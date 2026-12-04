/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ wallet.js · BILLETERA DE 💎 VALIDADA POR EL SERVIDOR (Bloque R4.1)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        El saldo OFICIAL de diamantes vive en Supabase (tabla player_wallet). state.gems es solo un ESPEJO para
                  mostrarlo. Gastar = walletSpend (el servidor comprueba motivo, importe y saldo ANTES de que el juego dé nada).
                  Ganar = walletEarn (se suma al instante en pantalla y el servidor lo valida: importe máximo, tope por hora,
                  sin repetir). Si el servidor da menos, el espejo se corrige solo. Editar localStorage ya no sirve:
                  el saldo se vuelve a leer del servidor al entrar y cada pocos minutos.
   R4.4a:         walletClaim(clave, importeVisible, periodo?) = recompensas de catálogo: el SERVIDOR pone el importe y comprueba requisitos (RPC reward_claim).
   ✏️ EDITAR:      WALLET_CFG (intervalos). Los topes y motivos están en la tabla wallet_rules de Supabase (se editan con SQL).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, los botones de gasto dejan de funcionar (game.js los llama).
   ↕️ MOVER:       Después de sync.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de RPC (wallet_get / wallet_spend / wallet_earn / wallet_admin_grant / reward_claim: coinciden con
                  supabase_reino_r4_1.sql) y state.walletQueue (ganancias pendientes de confirmar; se guardan con la partida).
   ──────────────────────────────────────────────────────────────────────── */
const WALLET_CFG = {retrySec: 20, refreshSec: 120, initTimeoutMs: 8000, maxQueue: 60};

let walletSession = null, walletSeeded = false, walletBusy = false, walletDrainP = null;

function walletReady(){ return !!(window.COKAuth && window.COKAuth.client && walletSession && walletSession.user && walletSession.server); }
function walletServer(){ return String(walletSession.server.id); }
function walletRid(){ return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function walletQueue(){ if(!Array.isArray(state.walletQueue)) state.walletQueue = []; return state.walletQueue; }
function walletQueuedSum(){ return walletQueue().reduce((a, q) => a + (Number(q.amount) || 0), 0); }

/* El servidor dice cuánto hay; encima se suman las ganancias aún sin confirmar (se ven al instante). */
function walletApply(serverGems){
  state.gems = Math.max(0, Math.floor(Number(serverGems) || 0) + walletQueuedSum());
  try{ saveState(); renderHUD(); }catch(e){}
}

/* Un rechazo del servidor (motivo/ref inválido) trae código SQLSTATE; un fallo de red no. */
function walletIsRejection(error){ return !!(error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code) && error.code !== 'PGRST301'); }

/* ── Inicio: lee el saldo oficial (la 1.ª vez se crea la cartera con tus 💎 actuales, con tope para jugadores normales) ── */
async function walletInit(){
  if(!walletSession && window.COKAuth && window.COKAuth.ready){ try{ walletSession = await window.COKAuth.ready; }catch(e){} }
  if(!walletReady()) return false;
  try{
    const call = window.COKAuth.client.rpc('wallet_get', {p_server: walletServer(), p_seed: Math.floor(state.gems || 0)});
    const {data, error} = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), WALLET_CFG.initTimeoutMs))]);
    if(error) throw error;
    walletSeeded = true;
    walletApply(data.gems);
    walletDrain();
    return true;
  }catch(e){ console.warn('[wallet] init', e && e.message); return false; }
}

/* ── Releer el saldo del servidor (pisa cualquier cambio hecho a mano en el móvil) ── */
async function walletRefresh(){
  if(!walletReady() || walletBusy) return;
  if(!walletSeeded){ await walletInit(); return; }
  await walletDrain();
  try{
    const {data, error} = await window.COKAuth.client.rpc('wallet_get', {p_server: walletServer(), p_seed: 0});
    if(error) throw error;
    walletApply(data.gems);
  }catch(e){ console.warn('[wallet] refresh', e && e.message); }
}

/* ── Ganar 💎: se ve al instante y se confirma en el servidor (cola persistente, sin duplicados por ref) ── */
function walletEarn(amount, reason, ref){
  amount = Math.floor(Number(amount) || 0);
  if(amount <= 0) return 0;
  state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({ref: String(ref || walletRid()).slice(0, 80), reason: String(reason), amount});
  if(q.length > WALLET_CFG.maxQueue) q.splice(0, q.length - WALLET_CFG.maxQueue);
  try{ saveState(); }catch(e){}
  walletDrain();
  return amount;
}

/* ── R4.4a · Reclamar una recompensa de CATÁLOGO: el teléfono solo dice QUÉ recompensa (key = el mismo ref de siempre:
      'story:aya:0', 'tut:4', 'q:m1', 'boss:5'…) y, si es diaria/semanal, el día/lunes (period 'AAAA-MM-DD'). El SERVIDOR pone el
      importe, comprueba los requisitos (castillo, recursos, tropas…) y paga una sola vez (RPC reward_claim).
      'amount' es solo lo que se ve al instante en pantalla: el saldo oficial lo corrige al confirmar (si el servidor
      rechaza o ya estaba pagado, lo mostrado se revierte). Sin sesión: queda en local. ── */
function walletClaim(key, amount, period){
  amount = Math.floor(Number(amount) || 0);
  if(amount <= 0) return 0;
  state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({kind: 'claim', key: String(key).slice(0, 70), period: period ? String(period) : null, reason: 'claim', ref: String(key).slice(0, 50) + '|' + (period || '') + '|' + walletRid(), amount});
  if(q.length > WALLET_CFG.maxQueue) q.splice(0, q.length - WALLET_CFG.maxQueue);
  try{ saveState(); }catch(e){}
  walletDrain();
  return amount;
}

/* ── Envía las ganancias pendientes al servidor, una a una y en orden ── */
function walletDrain(){
  if(walletDrainP) return walletDrainP;
  walletDrainP = (async () => {
    await Promise.resolve();   // asegura que walletDrainP ya está asignado antes de que el bucle pueda terminar
    try{
      while(walletReady() && walletSeeded && walletQueue().length){
        const q = walletQueue()[0];
        let res;
        try{ res = q.kind === 'claim'   // R4.4a: recompensa de catálogo (importe y ref los pone el servidor)
                ? await window.COKAuth.client.rpc('reward_claim', {p_server: walletServer(), p_key: q.key, p_period: q.period})
                : await window.COKAuth.client.rpc('wallet_earn', {p_server: walletServer(), p_reason: q.reason, p_amount: q.amount, p_ref: q.ref}); }
        catch(e){ break; }   // sin red: se reintenta luego
        if(res.error){
          if(!walletIsRejection(res.error)) break;
          console.warn('[wallet] earn rechazado', q.reason, res.error.message);
          walletQueue().shift();
          state.gems = Math.max(0, (state.gems || 0) - q.amount);   // era una ganancia optimista: se revierte
          try{ saveState(); renderHUD(); }catch(e){}
          continue;
        }
        walletQueue().shift();
        walletApply(res.data.gems);
        if(q.kind === 'claim' && res.data.ok === false){ console.warn('[wallet] claim no aprobado', q.key, res.data.error); try{ toast('⚠️ El servidor no aprobó esa recompensa'); }catch(e){} }
      }
    }finally{ walletDrainP = null; }
  })();
  return walletDrainP;
}

/* ── Gastar 💎: el juego solo entrega lo comprado si esto devuelve true ── */
async function walletSpend(amount, reason, ref){
  amount = Math.floor(Number(amount) || 0);
  if(amount <= 0) return true;
  if(!walletReady()){   // sin sesión (pruebas locales): modo local de siempre
    if((state.gems || 0) < amount) return false;
    state.gems -= amount; return true;
  }
  if(walletBusy) return false;   // evita doble toque mientras el servidor responde
  walletBusy = true;
  try{
    if(!walletSeeded && !(await walletInit())){ toast('⚠️ Sin conexión con el servidor: no se gastaron 💎'); return false; }
    await walletDrain();   // primero se confirman las ganancias pendientes
    const {data, error} = await window.COKAuth.client.rpc('wallet_spend', {p_server: walletServer(), p_reason: reason, p_amount: amount, p_ref: ref || null});
    if(error) throw error;
    walletApply(data.gems);
    if(!data.ok){ toast('⚠️ No tienes suficientes 💎'); return false; }
    return true;
  }catch(e){
    console.warn('[wallet] spend', e && e.message);
    toast('⚠️ No se pudo gastar: sin conexión o el servidor lo rechazó');
    return false;
  }finally{ walletBusy = false; }
}

/* ── Admin: +💎 de prueba, SOLO si tu cuenta está en app_admins (lo valida el servidor) ── */
async function walletAdminGrant(n){
  if(!walletReady()) return false;
  try{
    const {data, error} = await window.COKAuth.client.rpc('wallet_admin_grant', {p_server: walletServer(), p_amount: n});
    if(error) throw error;
    walletApply(data.gems);
    return true;
  }catch(e){ console.warn('[wallet] admin', e && e.message); toast('⛔ El servidor no permitió esta acción'); return false; }
}

/* ── Arranque: misma sesión que auth.js ── */
(function walletBoot(){
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    walletSession = sess;
    setInterval(() => { if(!document.hidden && !walletBusy){ if(!walletSeeded) walletInit(); else walletDrain(); } }, WALLET_CFG.retrySec * 1000);
    setInterval(() => { if(!document.hidden) walletRefresh(); }, WALLET_CFG.refreshSec * 1000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) walletRefresh(); });
  }).catch(() => {});
})();
