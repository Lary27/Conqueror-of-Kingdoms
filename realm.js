/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ realm.js · REINO ONLINE (Bloque R1): castillo asignado por el servidor + Escudo de novato
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Al entrar, pide al servidor (Supabase RPC realm_claim_castle) TU casilla en el reino y la fecha de fin del
                  escudo de novato (3 días, medida con la hora del SERVIDOR: cambiar la hora del móvil no sirve).
                  Mientras el escudo está activo no puedes atacar castillos ni recibir incursiones.
                  Si no hay sesión/red, el juego sigue en local sin escudo online.
   ✏️ EDITAR:      REALM_ONLINE_CFG (frecuencia del latido). La DURACIÓN del escudo (3 días) está en el SQL
                  (supabase_reino_r1.sql → realm_claim_castle, "interval '3 days'").
   🔁 REEMPLAZAR:  El archivo completo. Si lo quitas, el juego funciona igual (sin escudo ni casilla del servidor).
   ↕️ MOVER:       Después de sync.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de funciones RPC (coinciden con supabase_reino_r1.sql) y state.realmOnline.
   ──────────────────────────────────────────────────────────────────────── */
const REALM_ONLINE_CFG = {touchEverySec: 120, initTimeoutMs: 8000};

let realmSession = null;   // se llena cuando COKAuth.ready resuelve {user, server, ...}
function realmSess(){ const s = realmSession; return window.COKAuth && window.COKAuth.client && s && s.user && s.server ? s : null; }
function realmServerId(){ const s = realmSess(); return s ? String(s.server.id) : null; }

/* ── Hora del servidor y escudo ── */
function realmNowMs(){ const o = state && state.realmOnline; return Date.now() + (o && Number.isFinite(o.offset) ? o.offset : 0); }
function newbieShieldLeftMs(){
  const o = state && state.realmOnline;
  if(!o || !o.shieldUntil) return 0;
  return Math.max(0, o.shieldUntil - realmNowMs());
}
function newbieShieldActive(){ return newbieShieldLeftMs() > 0; }
function realmFmtLeft(ms){
  const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d > 0 ? `${d}d ${h}h` : (h > 0 ? `${h}h ${m}m` : `${m}m`);
}

/* ── Colocar MI castillo en la casilla que dice el servidor ── */
function realmPlaceMyCastle(r, c){
  ensureRealmState();
  const target = r * REALM_SIZE + c, cur = getMyRealmIndex();
  if(target === cur) return true;
  const t = state.realm[target];
  if(!t || !(t.kind === 'empty' || t.kind === 'node')) return false;   // casilla fija del catálogo: se conserva la local
  if(t.kind === 'node'){   // un nodo local estorba: se cancela su marcha y se devuelven las tropas
    (state.marches || []).filter(m => m.idx === target).forEach(m => returnMarchTroops(m));
    state.marches = (state.marches || []).filter(m => m.idx !== target);
  }
  const mine = {...state.realm[cur]};
  state.realm[cur] = {r: state.realm[cur].r, c: state.realm[cur].c, kind: 'empty'};
  state.realm[target] = {...mine, r: t.r, c: t.c};
  return true;
}

/* ── Inicio: reclama/recupera mi castillo (se llama desde el boot, con tiempo límite) ── */
async function realmOnlineInit(){
  const s = realmSess(); if(!s) return false;
  try{
    const call = window.COKAuth.client.rpc('realm_claim_castle', {p_server: realmServerId(), p_name: state.player && state.player.name ? String(state.player.name).slice(0, 40) : null});
    const {data, error} = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), REALM_ONLINE_CFG.initTimeoutMs))]);
    if(error) throw error;
    const serverNow = Date.parse(data.server_now) || Date.now();
    state.realmOnline = {serverId: realmServerId(), r: data.r, c: data.c, shieldUntil: Date.parse(data.shield_until) || 0, offset: serverNow - Date.now(), at: Date.now()};
    realmPlaceMyCastle(data.r, data.c);
    if(data.created) setTimeout(() => { try{ toast(`🛡️ Escudo de novato: ${realmFmtLeft(newbieShieldLeftMs())} sin ataques`); }catch(e){} }, 1500);
    saveState();
    return true;
  }catch(e){ console.warn('[realm] init', e && e.message); return false; }
}

/* ── Latido: nivel/poder para mostrar a otros + refresco del escudo ── */
async function realmTouch(){
  const s = realmSess(); if(!s || !state.realmOnline) return;
  try{
    const g = state.guild && state.guild.id ? String(state.guild.tag || '') : '';
    const {data, error} = await window.COKAuth.client.rpc('realm_touch_castle', {p_server: realmServerId(), p_level: Math.round(getCastleLv() || 1), p_power: Math.round(getTotalPower() || 0), p_guild_tag: g});
    if(error) throw error;
    state.realmOnline.shieldUntil = Date.parse(data.shield_until) || state.realmOnline.shieldUntil;
    state.realmOnline.offset = (Date.parse(data.server_now) || Date.now()) - Date.now();
  }catch(e){ console.warn('[realm] touch', e && e.message); }
}

/* ── Traslado validado por el servidor. Devuelve true si se puede aplicar (o si juegas sin conexión). ── */
async function realmServerMove(r, c){
  if(!realmSess() || !state.realmOnline) return true;
  try{
    const {error} = await window.COKAuth.client.rpc('realm_move_castle', {p_server: realmServerId(), p_r: r, p_c: c});
    if(error) throw error;
    state.realmOnline.r = r; state.realmOnline.c = c;
    return true;
  }catch(e){ console.warn('[realm] move', e && e.message); return false; }
}

/* ── Chip visual del escudo (se actualiza solo) ── */
function realmUpdateShieldChip(){
  let c = document.getElementById('shieldChip');
  const left = newbieShieldLeftMs();
  if(left <= 0){ if(c) c.remove(); return; }
  if(!c){
    c = document.createElement('div'); c.id = 'shieldChip';
    c.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:62px;z-index:30;background:rgba(30,64,175,.92);border:1px solid #93c5fd;color:#fff;font-weight:900;font-size:12px;padding:4px 11px;border-radius:99px;pointer-events:none';
    document.body.appendChild(c);
  }
  c.textContent = `🛡️ Escudo de novato · ${realmFmtLeft(left)}`;
}

if(window.COKAuth && window.COKAuth.ready){
  window.COKAuth.ready.then(sess => {
    realmSession = sess;
    setInterval(() => { if(typeof state !== 'undefined') realmUpdateShieldChip(); }, 15000);
    setTimeout(realmUpdateShieldChip, 3000);
    setInterval(() => { if(!document.hidden) realmTouch(); }, REALM_ONLINE_CFG.touchEverySec * 1000);
    setTimeout(realmTouch, 4000);
  });
}
