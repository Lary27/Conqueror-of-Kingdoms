/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ wallet.js · BILLETERA DE 💎 VALIDADA POR EL SERVIDOR (Bloque R4.1)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        El saldo OFICIAL de diamantes vive en Supabase (tabla player_wallet). state.gems es solo un ESPEJO para
                  mostrarlo. Gastar = walletSpend (el servidor comprueba motivo, importe y saldo ANTES de que el juego dé nada).
                  Ganar = una función por fuente (walletClaim, walletProgress, walletSweep, walletBattle, walletBank): se suma al instante en pantalla y
                  el servidor lo valida (importe, orden, ritmo, topes, sin repetir). Si el servidor da menos, el espejo se corrige solo. Editar localStorage ya no sirve:
                  el saldo se vuelve a leer del servidor al entrar y cada pocos minutos.
   R4.4a:         walletClaim(clave, importeVisible, periodo?) = recompensas de catálogo: el SERVIDOR pone el importe y comprueba requisitos (RPC reward_claim).
   R4.4b:         walletProgress('campaign'|'tower', n, importeVisible) = «gané la etapa/nivel n»: el SERVIDOR valida el orden (n ≤ superado+1), el ritmo (tiempo mínimo)
                  y pone el importe (RPC progress_win). El progreso oficial (etapa de campaña / nivel de torre superados) vive en player_progress y se copia a
                  state.campaign.cleared / state.adventure.cleared (progressInit, solo si no hay victorias pendientes de confirmar). Va por la MISMA cola que las
                  demás ganancias, así el primer Jefe (boss:n) siempre llega después de la victoria que lo desbloquea.
   R4.4c:         walletSweep(etapa, veces, importeVisible) = «barrí la etapa n, t veces»: el SERVIDOR exige etapa ya superada (según su progreso), lote 1 o 10,
                  cuenta el tope diario de barridas y pone el importe (RPC progress_sweep). Usa la misma cola que el progreso (kind 'sweep').
   R4.4f:         walletBank(ref, importeVisible) = cobro de la Tesorería (RPC bank_claim: depósito real previo, plazo mínimo y hasta 3×). walletEarn YA NO EXISTE:
                  wallet_earn está revocada a los jugadores; solo la llaman por dentro los RPC del servidor.
   ✏️ EDITAR:      WALLET_CFG (intervalos). Los topes y motivos están en la tabla wallet_rules de Supabase (se editan con SQL).
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, los botones de gasto dejan de funcionar (game.js los llama).
   ↕️ MOVER:       Después de sync.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de RPC (wallet_get / wallet_spend / wallet_admin_grant / reward_claim / progress_win / progress_sweep / battle_claim / bank_claim: coinciden con
                  supabase_reino_r4_1.sql) y state.walletQueue (ganancias pendientes de confirmar; se guardan con la partida).
   ──────────────────────────────────────────────────────────────────────── */
const WALLET_CFG = {retrySec: 20, refreshSec: 120, initTimeoutMs: 8000, maxQueue: 60};

let walletSession = null, walletSeeded = false, walletBusy = false, walletDrainP = null, progressSeeded = false, progressInitP = null;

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
    progressInit();   // R4.4b: progreso oficial de campaña/torre (no bloquea el arranque)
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
  progressInit();   // R4.4b: vuelve a leer el progreso oficial (solo si no hay victorias pendientes)
}

/* ── R4.4b · Progreso oficial de campaña y torre ──
   progress_get crea la fila la 1.ª vez (un jugador normal conserva como máximo camp_seed_max / tower_seed_max; admins sin tope) y devuelve
   {camp_cleared, tower_cleared}. El valor del servidor MANDA: se copia a state.campaign.cleared y state.adventure.cleared, salvo que haya
   victorias aún sin confirmar en la cola (entonces se espera, para no borrar un avance recién ganado). ── */
function progressPending(){ return walletQueue().some(q => q.kind === 'progress'); }
function progressApply(data){
  if(!data || progressPending()) return;
  let changed = false;
  try{
    const C = ensureCampaignState(), A = ensureAdventureState();
    if(Number.isFinite(Number(data.camp_cleared)) && C.cleared !== Number(data.camp_cleared)){ C.cleared = Number(data.camp_cleared); changed = true; }
    if(Number.isFinite(Number(data.tower_cleared)) && A.cleared !== Number(data.tower_cleared)){ A.cleared = Number(data.tower_cleared); changed = true; }
  }catch(e){}
  if(changed){
    try{ saveState(); renderHUD(); }catch(e){}
    try{ if(campaignUI.open) renderCampaignScreen(); }catch(e){}
    try{ if(adventureUI.open) renderAdventureScreen(); }catch(e){}
  }
}
function progressInit(){
  if(progressInitP) return progressInitP;
  progressInitP = (async () => {
    try{
      if(!walletReady()) return false;
      let seed = {camp: 0, tower: 0};
      try{ seed = {camp: ensureCampaignState().cleared, tower: ensureAdventureState().cleared}; }catch(e){}
      const {data, error} = await window.COKAuth.client.rpc('progress_get', {p_server: walletServer(), p_seed: seed});
      if(error) throw error;
      progressSeeded = true;
      progressApply(data);
      return true;
    }catch(e){ console.warn('[progress] init', e && e.message); return false; }
    finally{ progressInitP = null; }
  })();
  return progressInitP;
}

/* ── R4.4f · Cobro de la Tesorería: el teléfono solo dice QUÉ depósito (ref). El SERVIDOR exige que ese depósito exista, que haya pasado el plazo
      mínimo y paga una sola vez (hasta 3× lo depositado) con el RPC bank_claim. 'amount' es solo lo que se ve al instante: el saldo oficial lo corrige
      al confirmar (si el servidor rechaza, se revierte). Sin sesión: queda en local. ── */
function walletBank(ref, amount){
  amount = Math.floor(Number(amount) || 0);
  if(amount <= 0) return 0;
  state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({kind: 'bank', reason: 'bank_payout', ref: String(ref || walletRid()).slice(0, 80), amount});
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

/* ── R4.4b · «Gané la etapa/nivel n»: el teléfono solo informa el número. El SERVIDOR comprueba que no te saltaste etapas (n ≤ superado+1),
      que pasó el tiempo mínimo desde la victoria anterior, calcula el importe (campaña 10+2n, torre 20·n; repetición ×0.25), paga y
      actualiza el progreso oficial. 'amount' es solo lo que se ve al instante: el saldo oficial lo corrige al confirmar. Sin sesión: local. ── */
function walletProgress(kind, n, amount){
  amount = Math.floor(Number(amount) || 0);
  if(amount > 0) state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({kind: 'progress', pk: kind === 'tower' ? 'tower' : 'campaign', n: Math.max(1, Math.floor(Number(n) || 1)), reason: 'progress', ref: walletRid(), amount: Math.max(1, amount)});
  if(q.length > WALLET_CFG.maxQueue) q.splice(0, q.length - WALLET_CFG.maxQueue);
  try{ saveState(); }catch(e){}
  walletDrain();
  return amount;
}

/* ── R4.4c · «Barrí la etapa n, t veces»: el teléfono solo informa etapa y veces. El SERVIDOR comprueba que la etapa ya está superada en SU progreso,
      que t es 1 o 10, que no se pasó del tope diario de barridas, calcula el importe y paga. 'amount' es solo lo que se ve al instante: el saldo
      oficial lo corrige al confirmar (si el servidor rechaza, se revierte). Sin sesión: local. ── */
function walletSweep(stage, times, amount){
  amount = Math.floor(Number(amount) || 0);
  if(amount > 0) state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({kind: 'sweep', n: Math.max(1, Math.floor(Number(stage) || 1)), times: Math.max(1, Math.floor(Number(times) || 1)), reason: 'sweep', ref: walletRid(), amount: Math.max(1, amount)});
  if(q.length > WALLET_CFG.maxQueue) q.splice(0, q.length - WALLET_CFG.maxQueue);
  try{ saveState(); }catch(e){}
  walletDrain();
  return amount;
}

/* ── R4.4d/R4.4e · Botín de batalla: el teléfono solo dice el TIPO ('rally:center|bastion|player|city', 'coliseum', 'pvp:0|1|2', 'camp:2|3|4|6').
      El SERVIDOR pone el importe, exige un ritmo mínimo entre cobros del mismo tipo y un tope diario (RPC battle_claim). 'amount' es solo lo que
      se ve al instante: el saldo oficial lo corrige al confirmar (si el servidor rechaza, se revierte). Sin sesión: queda en local. ── */
function walletBattle(kind, amount){
  amount = Math.floor(Number(amount) || 0);
  if(amount <= 0) return 0;
  state.gems = (state.gems || 0) + amount;
  if(!walletReady()) return amount;   // sin sesión (pruebas locales): queda solo en local
  const q = walletQueue();
  q.push({kind: 'battle', bk: String(kind).slice(0, 30), reason: 'battle', ref: walletRid(), amount});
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
        const isProg = q.kind === 'progress' || q.kind === 'sweep';   // R4.4c: los barridos necesitan el progreso oficial igual que las victorias
        if(isProg && !progressSeeded && !(await progressInit())) break;   // R4.4b: sin progreso oficial aún: se reintenta luego
        try{ res = q.kind === 'claim'   // R4.4a: recompensa de catálogo (importe y ref los pone el servidor)
                ? await window.COKAuth.client.rpc('reward_claim', {p_server: walletServer(), p_key: q.key, p_period: q.period})
                : q.kind === 'progress'   // R4.4b: victoria de campaña/torre (orden, ritmo e importe los valida el servidor; q.ref = id único del suceso)
                ? await window.COKAuth.client.rpc('progress_win', {p_server: walletServer(), p_kind: q.pk, p_n: q.n, p_rid: q.ref})
                : q.kind === 'sweep'   // R4.4c: barrido (etapa superada, lote, tope diario e importe los valida el servidor)
                ? await window.COKAuth.client.rpc('progress_sweep', {p_server: walletServer(), p_stage: q.n, p_times: q.times, p_rid: q.ref})
                : q.kind === 'battle'   // R4.4d: botín de batalla (importe, ritmo y tope diario por tipo los pone el servidor; q.ref = id único del suceso)
                ? await window.COKAuth.client.rpc('battle_claim', {p_server: walletServer(), p_kind: q.bk, p_rid: q.ref})
                : q.kind === 'bank'   // R4.4f: cobro de Tesorería (depósito real previo, plazo mínimo y hasta 3× los valida el servidor; q.ref = ref del depósito)
                ? await window.COKAuth.client.rpc('bank_claim', {p_server: walletServer(), p_ref: q.ref, p_amount: q.amount})
                : {data: null, error: {code: 'XX000', message: 'obsolete_queue_entry'}}; }   // R4.4f: entrada antigua sin tipo (wallet_earn ya no existe para el teléfono): se descarta y se revierte
        catch(e){ break; }   // sin red: se reintenta luego
        if(res.error){
          if(!walletIsRejection(res.error)) break;
          console.warn('[wallet] earn rechazado', q.reason, res.error.message);
          walletQueue().shift();
          state.gems = Math.max(0, (state.gems || 0) - q.amount);   // era una ganancia optimista: se revierte
          try{ saveState(); renderHUD(); }catch(e){}
          continue;
        }
        if(isProg && res.data && res.data.error === 'no_progress'){ progressSeeded = false; break; }   // aún sin fila de progreso: se crea y se reintenta
        walletQueue().shift();
        if(res.data.gems != null) walletApply(res.data.gems);
        if(q.kind === 'claim' && res.data.ok === false){ console.warn('[wallet] claim no aprobado', q.key, res.data.error); try{ toast('⚠️ El servidor no aprobó esa recompensa'); }catch(e){} }
        if(q.kind === 'progress'){   // R4.4b: el progreso oficial manda (se copia al juego cuando no queden victorias pendientes)
          if(res.data.ok === false){
            console.warn('[progress] no aprobado', q.pk, q.n, res.data.error);
            try{ toast(res.data.error === 'too_soon' ? '⚠️ Victorias demasiado seguidas: esa no dio 💎' : '⚠️ El servidor no aprobó ese progreso'); }catch(e){}
          }
          progressApply(res.data);
        }
        if(q.kind === 'battle' && res.data.ok === false){   // R4.4d
          console.warn('[battle] no aprobado', q.bk, res.data.error);
          try{ toast(res.data.error === 'too_soon' ? '⚠️ Batallas demasiado seguidas: esa no dio 💎' : res.data.error === 'battle_limit' ? '⚠️ Límite diario de botín: esa no dio 💎' : '⚠️ El servidor no aprobó ese botín'); }catch(e){}
        }
        if(q.kind === 'bank' && res.data.ok === false){   // R4.4f
          console.warn('[bank] no aprobado', q.ref, res.data.error);
          try{ toast(res.data.error === 'too_soon' ? '⚠️ El servidor aún no ve cumplido el plazo del depósito' : '⚠️ El servidor no aprobó ese cobro de Tesorería'); }catch(e){}
        }
        if(q.kind === 'sweep'){   // R4.4c
          if(res.data.ok === false){
            console.warn('[sweep] no aprobado', q.n, q.times, res.data.error);
            try{ toast(res.data.error === 'sweep_limit' ? '⚠️ Límite diario de barridas: esa no dio 💎' : '⚠️ El servidor no aprobó esa barrida'); }catch(e){}
          }
          progressApply(res.data);
        }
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
