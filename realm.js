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
   R2:            También carga los castillos de los demás jugadores del servidor (tabla realm_castles) y los mantiene al día
                  en vivo (Supabase Realtime + refresco cada 90 s). Se dibujan en el mapa como kind 'player_castle'.
   ↕️ MOVER:       Después de sync.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de funciones RPC (coinciden con supabase_reino_r1.sql) y state.realmOnline.
   ──────────────────────────────────────────────────────────────────────── */
const REALM_ONLINE_CFG = {touchEverySec: 120, initTimeoutMs: 8000, pollPlayersSec: 90, maxPlayers: 1000};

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

/* ── Deja libre una casilla (vacía o con un nodo local) o devuelve null si es una casilla fija ── */
function realmFreeTile(target){
  const t = state.realm[target];
  if(!t || !(t.kind === 'empty' || t.kind === 'node')) return null;
  if(t.kind === 'node'){   // un nodo local estorba: se cancela su marcha y se devuelven las tropas
    (state.marches || []).filter(m => m.idx === target).forEach(m => returnMarchTroops(m));
    state.marches = (state.marches || []).filter(m => m.idx !== target);
  }
  return t;
}

/* ── Colocar MI castillo en la casilla que dice el servidor ── */
function realmPlaceMyCastle(r, c){
  ensureRealmState();
  const target = r * REALM_SIZE + c, cur = getMyRealmIndex();
  if(target === cur) return true;
  const t = realmFreeTile(target);
  if(!t) return false;   // casilla fija del catálogo: se conserva la local
  const mine = {...state.realm[cur]};
  state.realm[cur] = {r: state.realm[cur].r, c: state.realm[cur].c, kind: 'empty'};
  state.realm[target] = {...mine, r: t.r, c: t.c};
  return true;
}

/* ── Inicio: reclama/recupera mi castillo (se llama desde el boot, con tiempo límite) ── */
async function realmOnlineInit(){
  realmClearPlayerTiles();   // castillos ajenos guardados de otra sesión: se vuelven a pedir al servidor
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
    realmStartPlayers();   // R2: castillos de otros jugadores (sin esperar: no frena el arranque)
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


/* ═══════════ R2 · Castillos de otros jugadores ═══════════ */
const realmPlayers = new Map();   // user_id → fila de realm_castles
let realmChan = null, realmApplyTimer = null;

function realmClearPlayerTiles(){
  if(typeof state === 'undefined' || !Array.isArray(state.realm)) return;
  state.realm.forEach((t, i) => { if(t && t.kind === 'player_castle') state.realm[i] = {r: t.r, c: t.c, kind: 'empty'}; });
}
function realmTileShielded(t){ return !!(t && t.shieldUntil && t.shieldUntil > realmNowMs()); }

function realmApplyPlayers(){
  if(typeof state === 'undefined' || !Array.isArray(state.realm) || state.realm.length !== REALM_TOTAL) return;
  realmClearPlayerTiles();
  const me = realmSess() && realmSess().user.id;
  realmPlayers.forEach((p, uid) => {
    if(uid === me || p.r < 0 || p.c < 0 || p.r >= REALM_SIZE || p.c >= REALM_SIZE) return;
    const idx = p.r * REALM_SIZE + p.c, t = realmFreeTile(idx);
    if(!t) return;   // casilla fija del catálogo: no se pisa
    state.realm[idx] = {r: t.r, c: t.c, kind: 'player_castle', uid, owner: p.name || 'Jugador', lv: p.level || 1, power: p.power || 0, tag: p.guild_tag || '', shieldUntil: Date.parse(p.shield_until) || 0, ico: '🏰'};
  });
  if(typeof state.mapView !== 'undefined' && state.mapView === 'realm' && typeof renderMap === 'function'){ try{ renderMap(); }catch(e){} }
}
function realmScheduleApply(){ clearTimeout(realmApplyTimer); realmApplyTimer = setTimeout(realmApplyPlayers, 300); }

async function realmFetchPlayers(){
  const s = realmSess(); if(!s) return;
  try{
    const {data, error} = await window.COKAuth.client.from('realm_castles').select('user_id,r,c,name,level,power,guild_tag,shield_until').eq('server_id', realmServerId()).limit(REALM_ONLINE_CFG.maxPlayers);
    if(error) throw error;
    realmPlayers.clear();
    (data || []).forEach(p => { if(p.user_id !== s.user.id) realmPlayers.set(p.user_id, p); });
    realmApplyPlayers();
  }catch(e){ console.warn('[realm] players', e && e.message); }
}

function realmStartPlayers(){
  if(realmStartPlayers.on || !realmSess()) return;
  realmStartPlayers.on = true;
  realmFetchPlayers();
  setInterval(() => { if(!document.hidden) realmFetchPlayers(); }, REALM_ONLINE_CFG.pollPlayersSec * 1000);
  try{   // tiempo real: aparece/se mueve/desaparece un castillo sin recargar
    const sid = realmServerId(), me = realmSess().user.id;
    realmChan = window.COKAuth.client.channel('realm:' + sid)
      .on('postgres_changes', {event: '*', schema: 'public', table: 'realm_castles', filter: 'server_id=eq.' + sid}, payload => {
        const row = payload.new && payload.new.user_id ? payload.new : null, old = payload.old || {};
        if(payload.eventType === 'DELETE'){ if(old.user_id) realmPlayers.delete(old.user_id); }
        else if(row && row.user_id !== me){ realmPlayers.set(row.user_id, row); }
        realmScheduleApply();
      }).subscribe();
  }catch(e){ console.warn('[realm] realtime', e && e.message); }
}

/* Ficha del castillo de otro jugador (la abre renderRealmTileSheet) */
function playerCastleSheetHtml(t){
  const sh = realmTileShielded(t), left = sh ? realmFmtLeft(t.shieldUntil - realmNowMs()) : '';
  const e = typeof esc === 'function' ? esc : (x => String(x));
  const mine = newbieShieldActive();
  return `<div class="sh-head"><div class="bigico" style="background:#7f1d1d">${sh ? '🛡️' : '🏰'}</div>
      <div><h2>${e(t.owner)}${t.tag ? ' <small>[' + e(t.tag) + ']</small>' : ''}</h2><p>Castillo Nv. ${t.lv} · ⚡ ${typeof fmtNum === 'function' ? fmtNum(t.power) : t.power} · 📍 ${t.r + 1}, ${t.c + 1}</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="info-box" style="font-size:12px">${sh ? `🛡️ <b>Escudo de novato</b>: no se le puede atacar durante ${left} más.` : '⚔️ Sin escudo. Los ataques entre jugadores se activan en el siguiente bloque (validados por el servidor).'}${mine ? '<br>🛡️ Tú también tienes escudo: tampoco puedes atacar todavía.' : ''}</div>`;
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
