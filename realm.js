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
                  al día (Realtime para altas/bajas + refresco mientras miras el Reino). Se dibujan como kind 'player_castle'.
   R3:            Ataques entre jugadores: realm_attack_castle (el servidor valida y decide) y recepción de ataques (pvp_attacks).
   ↕️ MOVER:       Después de sync.js y antes del boot.
   ⛔ NO TOCAR:    Nombres de funciones RPC (coinciden con supabase_reino_r1.sql) y state.realmOnline.
   ──────────────────────────────────────────────────────────────────────── */
/* Ahorro del plan gratuito: la lista de jugadores se pide SOLO al mirar el Reino (cada viewRefreshSec) y el latido va cada 10 min.
   Realtime se usa solo para altas/bajas de castillos y para los ataques que recibes (pocos mensajes). */
const REALM_ONLINE_CFG = {touchEverySec: 600, initTimeoutMs: 8000, viewRefreshSec: 300, incomingPollSec: 60, maxPlayers: 1000};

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
let realmChan = null, realmPvpChan = null, realmApplyTimer = null, realmLastFetch = 0, realmAttackBusy = false, realmIncomingBusy = false;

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
  realmLastFetch = Date.now();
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
  // Solo se vuelve a pedir la lista si estás mirando el Reino (ahorra datos del plan gratuito)
  setInterval(() => {
    if(!document.hidden && state.mapView === 'realm' && Date.now() - realmLastFetch > REALM_ONLINE_CFG.viewRefreshSec * 1000) realmFetchPlayers();
  }, 5000);
  try{   // tiempo real SOLO para altas y bajas de castillos (los cambios de poder/posición llegan con el refresco)
    const sid = realmServerId(), me = realmSess().user.id, client = window.COKAuth.client;
    realmChan = client.channel('realm:' + sid)
      .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'realm_castles', filter: 'server_id=eq.' + sid}, payload => {
        const row = payload.new; if(row && row.user_id && row.user_id !== me){ realmPlayers.set(row.user_id, row); realmScheduleApply(); }
      })
      .on('postgres_changes', {event: 'DELETE', schema: 'public', table: 'realm_castles'}, payload => {
        const old = payload.old || {}; if(old.user_id){ realmPlayers.delete(old.user_id); realmScheduleApply(); }
      }).subscribe();
  }catch(e){ console.warn('[realm] realtime', e && e.message); }
  realmStartIncoming();
}

/* Ficha del castillo de otro jugador (la abre renderRealmTileSheet) */
function playerCastleSheetHtml(t){
  const sh = realmTileShielded(t), left = sh ? realmFmtLeft(t.shieldUntil - realmNowMs()) : '';
  const e = typeof esc === 'function' ? esc : (x => String(x));
  const mine = newbieShieldActive();
  return `<div class="sh-head"><div class="bigico" style="background:#7f1d1d">${sh ? '🛡️' : '🏰'}</div>
      <div><h2>${e(t.owner)}${t.tag ? ' <small>[' + e(t.tag) + ']</small>' : ''}</h2><p>Castillo Nv. ${t.lv} · ⚡ ${typeof fmtNum === 'function' ? fmtNum(t.power) : t.power} · 📍 ${t.r + 1}, ${t.c + 1}</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="info-box" style="font-size:12px">${sh ? `🛡️ <b>Escudo de novato</b>: no se le puede atacar durante ${left} más.` : '⚔️ Sin escudo. Los ataques entre jugadores se activan en el siguiente bloque (validados por el servidor).'}${mine ? '<br>🛡️ Tú también tienes escudo: tampoco puedes atacar todavía.' : ''}</div>
    ${!sh && !mine ? `<button type="button" class="btn gold" style="margin-top:8px;width:100%" onclick="openPlayerAssault('${t.uid}')">⚔️ Atacar a ${e(t.owner)}</button>` : ''}`;
}

/* ═══════════ R3 · Ataques entre jugadores (el SERVIDOR valida y decide el resultado) ═══════════ */
function realmErrText(e){
  const m = String((e && e.message) || e || ''), map = {
    attacker_shielded: '🛡️ Tu escudo de novato sigue activo: aún no puedes atacar', target_shielded: '🛡️ Ese castillo tiene escudo de novato',
    target_recovering: '⏳ Ese castillo acaba de ser atacado y se está recuperando', cooldown: '⏳ Espera un minuto entre ataques',
    cooldown_target: '⏳ Atacaste a ese jugador hace poco (espera 10 min)', same_guild: '🤝 Es de tu mismo gremio',
    no_power: '🪖 Tu castillo aún no informó su poder; espera unos minutos', target_not_found: '🏰 Ese castillo ya no existe', no_castle: '🏰 No tienes castillo registrado'};
  for(const k in map) if(m.includes(k)) return map[k];
  return '⚠️ No se pudo completar el ataque (revisa tu conexión)';
}
function realmPlayerTile(uid){ const i = state.realm.findIndex(t => t && t.kind === 'player_castle' && t.uid === uid); return i >= 0 ? {idx: i, tile: state.realm[i]} : null; }

function openPlayerAssault(uid){
  ensureLeaderState(); ensureRealmState();
  const f = realmPlayerTile(uid); if(!f) return toast('Selecciona un castillo de jugador');
  const tile = f.tile, mine = getTotalPower();
  if(newbieShieldActive()) return toast('🛡️ Escudo de novato activo: no puedes atacar hasta que termine');
  if(realmTileShielded(tile)) return toast('🛡️ Ese castillo tiene escudo de novato');
  const opts = [50, 75, 100].map(p => { const r = resolveCastleBattle(mine * p / 100, tile.power || 0); return `<button type="button" class="btn sm ${r.outcome === 'capture' ? 'gold' : ''}" style="margin-top:6px" onclick="startPlayerAssault('${uid}',${p})">⚔️ Enviar ${p}% · ${assaultOutcomeLabel(r.outcome)}<br><small>${fmtNum(mine * p / 100)} vs ${fmtNum(tile.power || 0)} · ratio ${r.ratio.toFixed(2)}</small></button>`; }).join('');
  showModal(`<div style="text-align:center"><div style="font-size:17px;font-weight:900">🏴 Atacar a ${esc(tile.owner)}</div>
    <div style="font-size:12px;color:var(--mute);margin:4px 0">${tile.tag ? '[' + esc(tile.tag) + '] ' : ''}Castillo Nv. ${tile.lv} · ⚡ ${fmtNum(tile.power || 0)}</div>
    <div class="info-box" style="text-align:left;font-size:11.5px">Es un <b>jugador real</b>: el servidor valida el ataque y decide el resultado (la predicción es aproximada). Con ratio ≥ ${PRISON_CFG.captureRatio} capturas a su Líder (necesitas la ${bldName('prison')} con celda libre). Tras ser golpeado queda protegido 30 min.</div>
    ${!prisonBuilt() ? `<div class="prereq-box">⛓️ Sin ${bldName('prison')}: su Líder escapará.</div>` : ''}
    <div style="margin-top:6px">${opts}</div><button type="button" class="btn dim sm" style="margin-top:8px" onclick="closeInfoModal()">Cancelar</button></div>`);
}

async function startPlayerAssault(uid, pct){
  ensureLeaderState(); ensureRealmState();
  const f = realmPlayerTile(uid); if(!f || realmAttackBusy) return;
  if(!realmSess()) return toast('📡 Necesitas conexión para atacar a otros jugadores');
  if(newbieShieldActive()) return toast('🛡️ Escudo de novato activo: no puedes atacar hasta que termine');
  if(getTroopsPower() <= 0) return toast('🪖 No tienes tropas');
  realmAttackBusy = true;
  try{
    await realmTouch();   // el servidor usa tu poder actual
    const {data, error} = await window.COKAuth.client.rpc('realm_attack_castle', {p_server: realmServerId(), p_target: uid, p_pct: Math.round(pct)});
    if(error) throw error;
    realmApplyOutgoing(data, f.idx, pct);
  }catch(e){ console.warn('[realm] attack', e && e.message); toast(realmErrText(e)); closeInfoModal(); }
  realmAttackBusy = false;
}

function realmApplyOutgoing(d, idx, pct){
  const frac = Math.max(0.25, Math.min(1, pct / 100)), kind = d.outcome;
  const aTroops = Math.floor(TROOPS.reduce((a, t) => a + (state.troops[t.id] || 0), 0) * frac), dTroops = powerToTroops(d.def_power);
  const res = {ratio: +d.ratio, outcome: kind, attLoss: +d.att_loss, defLoss: +d.def_loss, defRemaining: Math.max(0, 1 - d.def_loss)};
  res.aLost = applyTroopLoss(res.attLoss * frac, 'assault'); res.dLost = Math.round(dTroops * res.defLoss);
  const me = ensurePlayerState(), A = {name: me.name, tag: (state.guild && state.guild.tag && state.guild.id) ? state.guild.tag : '', kingdom: state.serverName || 'Valoria', power: Math.round(d.att_power), troops: aTroops, me: true};
  const D = {name: d.defender_name, tag: d.defender_tag || '', kingdom: state.serverName || 'Valoria', power: Math.round(d.def_power), troops: dTroops};
  let extra = '';
  if(kind === 'capture'){
    const p = captureEnemyLeader({npcId: null, name: D.name, owner: D.name, tag: D.tag, ico: '🦹', castleLv: d.defender_level || 1}, idx);
    extra = p ? `⛓️ <b>${esc(D.name)}</b> será llevado a tu castillo y encerrado en la ${esc(bldName('prison'))}.` : '🏃 Su Líder logró escapar (sin Prisión, celdas llenas o ya retenido).';
  }
  leaderSyncPush('castle_assault', {target: 'player', outcome: kind, ratio: +res.ratio.toFixed(3), aLost: res.aLost, dLost: res.dLost});
  GameHooks.emit('onCastleBattle', {kind, attacker: A, defender: D, res, mine: true});
  castleReport(kind, A, D, res, extra);
  saveState(); renderHUD(); closeInfoModal();
  showModal(`<div style="text-align:center"><div style="font-size:42px">${{capture: '⛓️', victory: '⚔️', defeat: '💀'}[kind]}</div>
    <div style="font-size:16px;font-weight:900;margin:4px 0">${assaultOutcomeLabel(kind)}</div>
    <div style="font-size:12.5px;line-height:1.5">${esc(A.name)} vs ${esc(D.name)}<br>Tus bajas: <b>−${fmtNum(res.aLost)}</b> · Bajas enemigas: <b>−${fmtNum(res.dLost)}</b><br>Defensores restantes: <b>${Math.round(res.defRemaining * 100)}%</b></div>
    ${extra ? `<div class="info-box" style="margin-top:8px;font-size:12px">${extra}</div>` : ''}
    <button type="button" class="btn gold" style="margin-top:10px" onclick="closeInfoModal()">Entendido</button></div>`);
  realmTouch();
}

/* Ataques que RECIBO: se aplican una sola vez (pvp_ack devuelve true solo la primera vez) */
async function realmPollIncoming(){
  const s = realmSess(); if(!s || realmIncomingBusy || typeof state === 'undefined') return;
  realmIncomingBusy = true;
  try{
    const client = window.COKAuth.client;
    const {data, error} = await client.from('pvp_attacks').select('id,attacker_id,attacker_name,attacker_tag,att_power,def_power,ratio,outcome,att_loss,def_loss').eq('defender_id', s.user.id).eq('applied', false).order('created_at', {ascending: true}).limit(20);
    if(error) throw error;
    for(const a of (data || [])){
      const ack = await client.rpc('pvp_ack', {p_id: a.id});
      if(!ack.error && ack.data === true) realmApplyIncoming(a);
    }
  }catch(e){ console.warn('[realm] incoming', e && e.message); }
  realmIncomingBusy = false;
}
function realmApplyIncoming(a){
  ensureLeaderState(); ensureRealmState();
  const outcome = a.outcome, kind = outcome === 'defeat' ? 'defended' : outcome, defLoss = +a.def_loss, attLoss = +a.att_loss;
  const myTroops = Math.floor(TROOPS.reduce((x, t) => x + (state.troops[t.id] || 0), 0)), aTroops = powerToTroops(a.att_power);
  const res = {ratio: +a.ratio, outcome, attLoss, defLoss, defRemaining: Math.max(0, 1 - defLoss)};
  res.dLost = applyTroopLoss(defLoss, 'pvp_in', 'pvp:' + a.id); res.aLost = Math.round(aTroops * attLoss);
  const me = ensurePlayerState(), A = {name: a.attacker_name, tag: a.attacker_tag || '', kingdom: state.serverName || 'Valoria', power: Math.round(a.att_power), troops: aTroops};
  const D = {name: me.name, tag: (state.guild && state.guild.id) ? state.guild.tag : '', kingdom: state.serverName || 'Valoria', power: Math.round(a.def_power), troops: myTroops, me: true};
  let extra = '';
  if(outcome === 'capture'){
    const f = realmPlayerTile(a.attacker_id);
    if(state.leader.heroId && state.leader.status === 'free'){ captureMyLeader(a.attacker_name, a.attacker_tag || '', 10, state.serverName || '', getMyRealmIndex(), f ? f.idx : 0); extra = `⛓️ Tu Líder <b>${esc(leaderHeroName())}</b> fue capturado y llevado a ${esc(a.attacker_name)}.`; }
    else extra = state.leader.heroId ? '🛡️ Tu Líder ya estaba fuera de combate.' : '👑 No tenías Líder elegido: no hubo captura (elígelo en tu Perfil).';
    state.leader.burned = state.leader.burned || state.leader.status !== 'free';
  }
  leaderSyncPush('castle_raid', {attacker: a.attacker_name, outcome: kind, ratio: +(+a.ratio).toFixed(3), aLost: res.aLost, dLost: res.dLost});
  GameHooks.emit('onCastleBattle', {kind, attacker: A, defender: D, res, mine: false});
  window.__noFeedPush = true;   // el chat compartido ya lo publica el atacante: no duplicar
  try{ castleReport(kind, A, D, res, extra); }finally{ window.__noFeedPush = false; }
  saveState(); renderHUD();
  toast({capture: '⛓️ ¡Capturaron a tu Líder!', victory: `⚔️ ${a.attacker_name} te asaltó y perdiste tropas`, defended: `🏰 ¡Defendiste tu castillo de ${a.attacker_name}!`}[kind] || '⚔️ Asalto');
  realmTouch();
}
function realmStartIncoming(){
  if(realmStartIncoming.on || !realmSess()) return;
  realmStartIncoming.on = true;
  setTimeout(realmPollIncoming, 3000);
  setInterval(() => { if(!document.hidden) realmPollIncoming(); }, REALM_ONLINE_CFG.incomingPollSec * 1000);
  try{
    const me = realmSess().user.id;
    realmPvpChan = window.COKAuth.client.channel('pvp:' + me)
      .on('postgres_changes', {event: 'INSERT', schema: 'public', table: 'pvp_attacks', filter: 'defender_id=eq.' + me}, () => realmPollIncoming()).subscribe();
  }catch(e){ console.warn('[realm] pvp realtime', e && e.message); }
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
