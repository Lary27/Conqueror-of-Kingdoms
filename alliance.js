/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ alliance.js · ALIANZAS / GREMIOS (interfaz + conexión con Supabase)
   ╚══════════════════════════════════════════════════════════════════════╝
   QUÉ ES:        Todo el sistema de gremios: aviso de invitación (3 opciones), unirse rápido, buscador, crear gremio,
                  recompensa única de 500 💎, hoja "Alianza" con pestañas (Resumen · Miembros · Solicitudes · Aportes ·
                  Eventos · Ajustes) y rangos R5 / R4 / miembros. Todas las acciones pasan por funciones RPC de Supabase
                  (ver supabase_alianzas.sql): el cliente nunca escribe directo en las tablas.
   ✏️ EDITAR:      Números y textos → ALLIANCE_CFG (arriba). Imagen de héroes → ALLIANCE_HERO_IMG (marca ★ más abajo).
   🔁 REEMPLAZAR:  Cualquier función por otra con el mismo nombre. Para quitar el sistema: elimina la etiqueta <script src="alliance.js">.
   ↕️ MOVER:       Se carga en index.html DESPUÉS de auth.js y ANTES del script de arranque (boot).
   ⛔ NO TOCAR:    Los nombres de las RPC (guild_create, guild_join…) y de las tablas: coinciden con el SQL de Supabase.
                  state.guild {id,name,tag,rank,joinType} es la misma estructura que usan Chat de Gremio, Trono y Rallies.
   ──────────────────────────────────────────────────────────────────────── */

/* ┌─ ALLIANCE_CFG · números fáciles de editar
   │ createCost: costo de crear un gremio (💎). Elegido 600 > 500 (la recompensa de bienvenida) para que crear un gremio
   │   NUNCA sea una ganancia neta de diamantes, y a la vez sea alcanzable con la recompensa + un poco de juego.
   │   Se cobra en el cliente DESPUÉS de que Supabase confirma la creación (los diamantes viven en el estado local).
   │ joinRewardGems: recompensa única por entrar a un gremio (también controlada en Supabase: player_rewards).
   └────────────────────────────────────────────────────────── */
const ALLIANCE_CFG = {
  createCost: 600,
  joinRewardGems: 500,
  rewardId: 'guild_join_500',
  fundPerLevel: 100000,          // aportes necesarios por nivel de alianza
  donateSteps: [1000, 10000, 100000],
  languages: [['es', 'Español'], ['en', 'English'], ['pt', 'Português'], ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский'], ['ar', 'العربية']],
  joinTypes: {public: '🟢 Público · entrada libre', approval: '🟡 Con aprobación R4/R5', closed: '🔴 Cerrado'},
  rankNames: {5: 'R5 · Líder', 4: 'R4 · Oficial', 3: 'R3 · Miembro', 2: 'R2 · Miembro', 1: 'R1 · Miembro'},
  syncEverySec: 30
};

/* ┌─ ★ IMAGEN DE HÉROES (aviso de invitación) ─────────────────────────────
   │ ✏️ Pega aquí la URL de tu imagen ligera (WebP/JPG ≤ 60 KB, ~600×300 px).
   │ Con GitHub Pages: sube la imagen a tu repo (p. ej. carpeta img/) y usa la ruta RELATIVA: 'img/alianza-heroes.webp'
   │ (funciona porque index.html y la carpeta img/ están en el mismo sitio).
   │ Sin Pages, usa la URL "raw": 'https://raw.githubusercontent.com/USUARIO/REPO/main/img/alianza-heroes.webp'
   │ Si queda vacío ('') se muestra una cabecera ligera con los héroes en emoji.
   └────────────────────────────────────────────────────────── */
const ALLIANCE_HERO_IMG = '';   // ← ★ AQUÍ

/* ---------- Estado de interfaz y sesión ---------- */
const allianceUI = {tab: 'resumen', loading: false, dirty: true, data: null, sig: '', ask: null, search: '', searchTimer: 0, lastSync: 0, busy: false};
let allianceSession = null;     // {user, server, displayName, castleName} que entrega auth.js

(function injectAllianceStyle(){
  const st = document.createElement('style');
  st.id = 'allianceStyle';
  st.textContent = `
#navAlliance{position:relative}
.al-dot{position:absolute;top:2px;right:6px;min-width:16px;height:16px;padding:0 4px;border-radius:99px;background:#ef4444;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;border:1px solid #fff}
.al-hero{position:relative;height:110px;border-radius:14px;overflow:hidden;background:linear-gradient(135deg,#1e3a8a,#7c2d12);display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:8px}
.al-hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.al-hero span{font-size:38px;filter:drop-shadow(0 3px 4px rgba(0,0,0,.5))}
.al-x{position:absolute;top:6px;right:8px;z-index:2;width:28px;height:28px;border-radius:99px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.45);color:#fff;font-weight:900}
.al-reward{border:1px solid rgba(250,204,21,.6);background:rgba(250,204,21,.12);border-radius:12px;padding:8px 10px;font-size:12.5px;margin:6px 0;text-align:center}
.al-reward.done{border-color:rgba(74,222,128,.6);background:rgba(74,222,128,.12)}
.al-row{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:10px;background:rgba(255,255,255,.05);margin-bottom:5px;font-size:12px}
.al-row .grow{flex:1;min-width:0}
.al-row b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.al-row small{color:var(--mute);font-size:10.5px}
.al-badge{font-size:10px;font-weight:900;padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.12)}
.al-badge.r5{background:#facc15;color:#241800}.al-badge.r4{background:#60a5fa;color:#06203f}
.al-mini{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:4px 7px;font-size:11px;font-weight:800}
.al-mini.bad{border-color:rgba(248,113,113,.6);color:#fca5a5}
.al-form label{display:block;font-size:11px;color:var(--mute);margin:8px 0 3px;font-weight:800}
.al-form input,.al-form select,.al-form textarea{width:100%;border-radius:10px;border:1px solid rgba(255,255,255,.22);background:#0d1522;color:#fff;padding:8px 10px;font:inherit;font-size:13px}
.al-form textarea{min-height:58px;resize:vertical}
.al-tabs{overflow-x:auto}.al-tabs .mtab{flex:0 0 auto;padding:7px 10px;white-space:nowrap}
.al-list{max-height:46vh;overflow:auto;margin-top:8px}
`;
  document.head.appendChild(st);
})();

/* ┌─ 1 · CONEXIÓN SUPABASE (helpers) ─────────────────────────────────────
   │ allianceClient() devuelve el cliente de auth.js (window.COKAuth.client). allianceCall() llama a una RPC y
   │ devuelve {ok, data, error}. Los errores de las funciones SQL ya vienen en español (raise exception).
   └────────────────────────────────────────────────────────── */
function allianceClient(){ return (window.COKAuth && window.COKAuth.client) || null; }
function allianceServerId(){ return allianceSession && allianceSession.server ? String(allianceSession.server.id) : null; }
function allianceReady(){ return !!(allianceClient() && allianceSession && allianceSession.user); }
async function allianceCall(fn, args){
  const sb = allianceClient();
  if(!sb) return {ok:false, error:'Sin conexión con Supabase'};
  try{
    const {data, error} = await sb.rpc(fn, args || {});
    if(error) return {ok:false, error:error.message || String(error)};
    return {ok:true, data};
  }catch(e){ return {ok:false, error:(e && e.message) || 'Error de red'}; }
}
function allianceFail(r){ toast('⚠️ ' + ((r && r.error) || 'No se pudo completar')); }
function myRank(){ return hasAllianceId() ? Math.max(0, Number(state.guild.rank) || 0) : 0; }
function hasAllianceId(){ return !!(state.guild && state.guild.id); }
function allianceCanManage(){ return myRank() >= 4; }
function allianceNum(v){ v = Number(v); return Number.isFinite(v) ? v : 0; }
function allianceFmt(n){ return typeof fmtNum === 'function' ? fmtNum(n) : String(n); }

/* ┌─ 2 · SINCRONIZACIÓN con Supabase ─────────────────────────────────────
   │ allianceSync() lee MI membresía real (guild_members + guilds) y actualiza state.guild, que es lo que leen el Chat de
   │ Gremio, el Trono y las Agrupaciones. Si me expulsaron / disolvieron el gremio, lo limpia y avisa en el Buzón.
   └────────────────────────────────────────────────────────── */
function allianceClearGuild(why){
  const had = hasAllianceId();
  state.guild = {name: 'Sin gremio', tag: '—', rank: 0};
  allianceUI.data = null; allianceUI.dirty = true;
  if(had && why) addMail('🤝 Ya no estás en tu gremio', esc(why), 'alianza');
}
async function allianceSync(){
  if(!allianceReady() || allianceUI.busy) return false;
  const sb = allianceClient();
  try{
    const {data, error} = await sb.from('guild_members')
      .select('guild_id,rank,contrib,guilds(id,name,tag,join_type,server_id)')
      .eq('user_id', allianceSession.user.id).eq('server_id', allianceServerId()).maybeSingle();
    if(error) throw error;
    if(data && data.guilds){
      const g = data.guilds;
      const prevRank = myRank();
      state.guild = {id: g.id, name: g.name, tag: g.tag, rank: Number(data.rank) || 1, joinType: g.join_type};
      if(prevRank && prevRank !== state.guild.rank) addMail('🤝 Tu rango cambió', `Ahora eres <b>${esc(ALLIANCE_CFG.rankNames[state.guild.rank] || 'Miembro')}</b> en ${esc(g.name)}.`, 'alianza');
      await allianceClaimReward(false);
    }else{
      if(hasAllianceId()) allianceClearGuild('Fuiste expulsado o el gremio fue disuelto.');
      else if(state.guild && state.guild.name && state.guild.name !== 'Sin gremio') state.guild = {name: 'Sin gremio', tag: '—', rank: 0};   // gremio de demostración antiguo
    }
    allianceUI.lastSync = Date.now();
    saveState(); allianceUpdateBadge();
    return true;
  }catch(e){ console.warn('[alianza] sync', e && e.message); return false; }
}

/* ┌─ 3 · RECOMPENSA ÚNICA · "Únete a un gremio y obtén 500 diamantes" ─────
   │ Seguridad: la RPC claim_guild_join_reward inserta (user, 'guild_join_500') en player_rewards (clave primaria):
   │ devuelve TRUE solo la primera vez en toda la cuenta. Solo si es TRUE se suman los diamantes. state.guildReward
   │ guarda el resultado en la partida para no volver a preguntar.
   └────────────────────────────────────────────────────────── */
function allianceRewardClaimed(){ return !!state.guildReward; }
async function allianceClaimReward(showModalOnWin){
  if(state.guildReward || !hasAllianceId()) return false;
  const r = await allianceCall('claim_guild_join_reward');
  if(!r.ok){ console.warn('[alianza] reward', r.error); return false; }
  state.guildReward = true;
  if(r.data === true){
    if(typeof walletRefresh === 'function') await walletRefresh();   // R4.1: el servidor ya acreditó los 💎; se relee el saldo oficial
    addMail('🎁 ¡Recompensa de alianza!', `Te uniste a un gremio y ganaste <b>${ALLIANCE_CFG.joinRewardGems} 💎</b>.`, 'alianza');
    saveState(); renderHUD(); allianceUpdateBadge();
    showModal(`<div style="text-align:center"><div style="font-size:46px">🎉</div>
      <div style="font-size:17px;font-weight:900;margin:6px 0;color:#facc15">¡Felicidades!</div>
      <div style="font-size:13px;line-height:1.4">Cumpliste <b>«Únete a un gremio»</b>.<br>Recibes <b style="color:#5ce1e6">+${ALLIANCE_CFG.joinRewardGems} 💎</b></div>
      <button type="button" class="btn gold" style="margin-top:12px" onclick="closeInfoModal()">¡Genial!</button></div>`);
    return true;
  }
  saveState();
  return false;
}
function allianceRewardCardHtml(){
  const done = allianceRewardClaimed();
  return `<div class="al-reward ${done ? 'done' : ''}">${done ? '✅' : '🎁'} <b>Únete a un gremio y obtén ${ALLIANCE_CFG.joinRewardGems} 💎</b><br><small style="color:var(--mute)">${done ? 'Recompensa ya reclamada' : 'Se entrega una sola vez al entrar a cualquier gremio'}</small></div>`;
}
function allianceQuestCardHtml(){   // tarjeta visible en la hoja de Misiones
  if(typeof getCastleLv === 'function' && getCastleLv() < CONFIG.allianceCastle) return '';
  return `<div class="card" style="cursor:pointer" onclick="openAlliance()">${allianceRewardCardHtml()}<button type="button" class="btn sm ${hasAllianceId() ? 'dim' : 'gold'}" onclick="event.stopPropagation();openAlliance()">${hasAllianceId() ? '🤝 Ver mi alianza' : '🤝 Ir a Alianza'}</button></div>`;
}
function allianceUpdateBadge(){
  const nav = document.getElementById('navAlliance'); if(!nav) return;
  let dot = document.getElementById('alDot');
  let n = 0;
  if(!hasAllianceId() && !allianceRewardClaimed()) n = '🎁';
  else if(allianceCanManage() && allianceUI.data && allianceUI.data.requests) n = allianceUI.data.requests.length || 0;
  if(!n){ if(dot) dot.remove(); return; }
  if(!dot){ dot = document.createElement('span'); dot.id = 'alDot'; dot.className = 'al-dot'; nav.appendChild(dot); }
  dot.textContent = n;
}

/* ┌─ 4 · AVISO DE INVITACIÓN (sin gremio) · exactamente 3 opciones ─────── */
function allianceHeroHtml(){
  const emojis = (typeof HEROES !== 'undefined' ? HEROES.slice(0, 4).map(h => h.ico || '🦸') : ['🦸', '🛡️', '🏹', '🔮']).map(e => `<span>${e}</span>`).join('');
  const img = ALLIANCE_HERO_IMG ? `<img src="${esc(ALLIANCE_HERO_IMG)}" alt="Héroes de la alianza" loading="lazy" decoding="async" onerror="this.remove()">` : '';
  return `<div class="al-hero">${emojis}${img}</div>`;
}
function allianceNotLogged(){
  showModal(`<div style="text-align:center"><div style="font-size:40px">🔐</div><div style="font-size:15px;font-weight:900;margin:6px 0">Inicia sesión</div><div style="font-size:12.5px;color:var(--mute)">Las alianzas usan tu cuenta de Supabase. Entra con tu cuenta para continuar.</div><button type="button" class="btn" style="margin-top:12px" onclick="closeInfoModal()">Cerrar</button></div>`);
}
function openAlliance(){
  closeSheet && closeSheet();
  if(!allianceReady()){ allianceNotLogged(); return; }
  if(hasAllianceId()){ allianceOpenSheet(); allianceSync().then(() => { if(!hasAllianceId()){ closeSheet(); allianceInviteModal(); } }); return; }
  allianceInviteModal();
  allianceSync().then(() => { if(hasAllianceId()){ closeInfoModal(); allianceOpenSheet(); } });
}
function allianceInviteModal(){
  showModal(`<div style="position:relative"><button type="button" class="al-x" onclick="closeInfoModal()">✕</button>
    ${allianceHeroHtml()}
    <div style="text-align:center;font-size:17px;font-weight:900">🤝 ¡Únete a una Alianza!</div>
    <div style="text-align:center;font-size:12px;color:var(--mute);margin-top:3px">Comparte ayuda, convoca Agrupaciones y conquista el Trono con tu gremio.</div>
    ${allianceRewardCardHtml()}
    <div style="display:grid;gap:7px;margin-top:6px">
      <button type="button" class="btn gold" onclick="allianceQuickJoin()">⚡ Unirse a un gremio rápido<br><small>Entra al instante a un gremio público</small></button>
      <button type="button" class="btn" onclick="allianceBrowseModal()">🔍 Unirse a un gremio<br><small>Busca y elige a cuál entrar o postular</small></button>
      <button type="button" class="btn" onclick="allianceCreateModal()">🏰 Crear gremio<br><small>Costo: ${ALLIANCE_CFG.createCost} 💎</small></button>
    </div></div>`);
}

/* ---- Opción 1 · gremio rápido (solo públicos, sin aprobación) ---- */
async function allianceQuickJoin(){
  if(allianceUI.busy) return; allianceUI.busy = true;
  toast('⚡ Buscando un gremio público…');
  const r = await allianceCall('guild_quick_join', {p_server: allianceServerId(), p_power: Math.floor(allianceNum(getTotalPower()))});
  allianceUI.busy = false;
  if(!r.ok){ allianceFail(r); return; }
  await allianceAfterJoin();
}
async function allianceAfterJoin(){
  await allianceSync();
  if(!hasAllianceId()) return;
  postChat('Sistema', `Te uniste a ${state.guild.name} [${state.guild.tag}]. ¡Bienvenido!`, true, 'guild');
  addMail('🤝 Bienvenido a ' + esc(state.guild.name), `Ahora eres miembro de <b>${esc(state.guild.name)}</b> [${esc(state.guild.tag)}]. Podrás usar el Chat de Gremio y las Agrupaciones.`, 'alianza');
  if(typeof ensureSocialState === 'function'){ ensureSocialState(); state.socialNext.rally = gameNow() + 4000; }
  if(typeof spawnNpcRally === 'function') spawnNpcRally();
  saveState(); renderHUD();
  closeInfoModal();
  const won = await allianceClaimReward(true);
  if(!won){ toast('🛡️ Te uniste a ' + state.guild.name); }
  allianceOpenSheet();
}

/* ---- Opción 2 · buscador / lista ---- */
function allianceBrowseModal(){
  allianceUI.search = '';
  showModal(`<div style="position:relative"><button type="button" class="al-x" onclick="allianceInviteModal()">←</button>
    <div style="text-align:center;font-size:16px;font-weight:900;margin-bottom:6px">🔍 Buscar gremio</div>
    <div class="al-form"><input id="alSearch" maxlength="24" placeholder="Nombre o etiqueta…" oninput="allianceSearchInput(this.value)"></div>
    <div class="al-list" id="alList"><div class="info-box">Cargando…</div></div></div>`);
  allianceLoadList();
}
function allianceSearchInput(v){ allianceUI.search = v; clearTimeout(allianceUI.searchTimer); allianceUI.searchTimer = setTimeout(allianceLoadList, 350); }
async function allianceLoadList(){
  const box = document.getElementById('alList'); if(!box) return;
  const r = await allianceCall('guild_search', {p_server: allianceServerId(), p_q: allianceUI.search || ''});
  const el = document.getElementById('alList'); if(!el) return;
  if(!r.ok){ el.innerHTML = `<div class="prereq-box">⚠️ ${esc(r.error)}</div>`; return; }
  const list = r.data || [];
  if(!list.length){ el.innerHTML = `<div class="info-box">No hay gremios${allianceUI.search ? ' con ese nombre' : ' todavía'}. ¡Crea el primero!</div>`; return; }
  el.innerHTML = list.map(g => {
    const full = allianceNum(g.members) >= allianceNum(g.max_members), closed = g.join_type === 'closed';
    const label = closed ? '🔴 Cerrado' : (full ? 'Lleno' : (g.join_type === 'approval' ? 'Postular' : 'Unirse'));
    return `<div class="al-row"><div class="grow"><b>[${esc(g.tag)}] ${esc(g.name)}</b><small>${esc(ALLIANCE_CFG.joinTypes[g.join_type] || '')} · 👥 ${g.members}/${g.max_members}${g.min_power > 0 ? ' · ⚔️ ' + allianceFmt(g.min_power) : ''} · ${esc(g.language)}</small>${g.motto ? `<small>“${esc(g.motto)}”</small>` : ''}</div>
      <button type="button" class="al-mini ${closed || full ? '' : 'gold'}" ${closed || full ? 'disabled' : ''} onclick="allianceJoin('${esc(g.id)}')">${label}</button></div>`;
  }).join('');
}
async function allianceJoin(gid){
  if(allianceUI.busy) return; allianceUI.busy = true;
  const r = await allianceCall('guild_join', {p_guild: gid, p_power: Math.floor(allianceNum(getTotalPower()))});
  allianceUI.busy = false;
  if(!r.ok){ allianceFail(r); return; }
  if(r.data === 'requested'){
    addMail('📨 Solicitud enviada', 'Tu solicitud fue enviada. Los R4/R5 del gremio la revisarán.', 'alianza'); saveState();
    showModal(`<div style="text-align:center"><div style="font-size:40px">📨</div><div style="font-size:15px;font-weight:900;margin:6px 0">Solicitud enviada</div><div style="font-size:12.5px;color:var(--mute)">Un R4 o R5 la aprobará o rechazará. Te avisaremos cuando entres.</div><button type="button" class="btn" style="margin-top:12px" onclick="closeInfoModal()">Entendido</button></div>`);
    return;
  }
  await allianceAfterJoin();
}

/* ---- Opción 3 · crear gremio ---- */
function allianceCreateModal(){
  const langs = ALLIANCE_CFG.languages.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  const types = Object.keys(ALLIANCE_CFG.joinTypes).map(k => `<option value="${k}">${ALLIANCE_CFG.joinTypes[k]}</option>`).join('');
  const enough = (state.gems || 0) >= ALLIANCE_CFG.createCost;
  showModal(`<div style="position:relative"><button type="button" class="al-x" onclick="allianceInviteModal()">←</button>
    <div style="text-align:center;font-size:16px;font-weight:900">🏰 Crear gremio</div>
    <div class="al-form">
      <label>Nombre (3–24)</label><input id="alcName" maxlength="24" placeholder="Guardianes del Alba">
      <label>Etiqueta / Tag (2–4 letras o números)</label><input id="alcTag" maxlength="4" placeholder="GDA" style="text-transform:uppercase">
      <label>Lema / descripción</label><textarea id="alcMotto" maxlength="140" placeholder="Honor, disciplina y victoria."></textarea>
      <label>Idioma / región</label><select id="alcLang">${langs}</select>
      <label>Tipo de ingreso</label><select id="alcType">${types}</select>
    </div>
    <div class="info-box" style="margin-top:8px">Costo: <b>${ALLIANCE_CFG.createCost} 💎</b> · Tienes <b>${allianceFmt(state.gems || 0)} 💎</b></div>
    <button type="button" class="btn ${enough ? 'gold' : 'dim'}" style="margin-top:8px;width:100%" onclick="allianceCreate()">Crear gremio</button></div>`);
}
async function allianceCreate(){
  if(allianceUI.busy) return;
  const v = id => (document.getElementById(id) || {}).value || '';
  const name = v('alcName').trim(), tag = v('alcTag').trim().toUpperCase(), motto = v('alcMotto').trim();
  if(name.length < 3 || name.length > 24){ toast('⚠️ El nombre debe tener entre 3 y 24 caracteres'); return; }
  if(!/^[A-Z0-9]{2,4}$/.test(tag)){ toast('⚠️ La etiqueta: 2 a 4 letras o números'); return; }
  if((state.gems || 0) < ALLIANCE_CFG.createCost){ toast(`⚠️ Necesitas ${ALLIANCE_CFG.createCost} 💎`); return; }
  allianceUI.busy = true;
  const r = await allianceCall('guild_create', {p_server: allianceServerId(), p_name: name, p_tag: tag, p_motto: motto, p_lang: v('alcLang') || 'es', p_join_type: v('alcType') || 'public'});
  allianceUI.busy = false;
  if(!r.ok){ allianceFail(r); return; }
  if(typeof walletRefresh === 'function') await walletRefresh();   // R4.1: guild_create ya cobró los 💎 en el servidor; se relee el saldo oficial
  await allianceAfterJoin();
}

/* ┌─ 5 · HOJA "ALIANZA" (ya en un gremio) ────────────────────────────────
   │ sheetMode = 'alliance'. renderHUD() llama a allianceRender() cada segundo, pero solo redibuja si allianceUI.dirty
   │ (así no se borra lo que escribes en los formularios).
   └────────────────────────────────────────────────────────── */
function allianceOpenSheet(){ allianceUI.tab = allianceUI.tab || 'resumen'; allianceUI.dirty = true; openSheet('alliance'); allianceLoad(); }
async function allianceLoad(){
  if(!hasAllianceId() || !allianceReady()) return;
  const sb = allianceClient(), gid = state.guild.id;
  try{
    const [g, m] = await Promise.all([
      sb.from('guilds').select('*').eq('id', gid).maybeSingle(),
      sb.from('guild_members').select('user_id,player_name,rank,contrib,joined_at').eq('guild_id', gid).order('rank', {ascending: false}).order('contrib', {ascending: false})
    ]);
    if(g.error) throw g.error; if(m.error) throw m.error;
    let requests = [];
    if(allianceCanManage()){
      const q = await sb.from('guild_requests').select('id,user_id,player_name,power,created_at').eq('guild_id', gid).eq('status', 'pending').order('created_at');
      if(!q.error) requests = q.data || [];
    }
    const data = {guild: g.data, members: m.data || [], requests};
    const sig = JSON.stringify(data);
    if(sig !== allianceUI.sig){ allianceUI.sig = sig; allianceUI.data = data; allianceUI.dirty = true; }
    else if(!allianceUI.data){ allianceUI.data = data; allianceUI.dirty = true; }
    if(!g.data){ await allianceSync(); }
    allianceUpdateBadge();
  }catch(e){ console.warn('[alianza] load', e && e.message); }
}
function allianceRender(){
  if(!allianceUI.dirty) return;
  const ae = document.activeElement;
  if(ae && ae.closest && ae.closest('#sheet') && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) && allianceUI.sig) return;   // no interrumpas la escritura
  allianceUI.dirty = false;
  const D = allianceUI.data, rank = myRank();
  const reqN = D ? D.requests.length : 0;
  const tabs = [['resumen', '📋 Resumen'], ['miembros', '👥 Miembros'], ...(rank >= 4 ? [['solicitudes', `📨 Solicitudes${reqN ? ' (' + reqN + ')' : ''}`]] : []), ['aportes', '💰 Aportes'], ['eventos', '⚔️ Eventos'], ...(rank >= 4 ? [['ajustes', '⚙️ Ajustes']] : [])];
  if(!tabs.some(t => t[0] === allianceUI.tab)) allianceUI.tab = 'resumen';
  const g = D && D.guild;
  let body = '<div class="info-box">Cargando alianza…</div>';
  if(g){
    body = ({resumen: allianceTabResumen, miembros: allianceTabMiembros, solicitudes: allianceTabSolicitudes, aportes: allianceTabAportes, eventos: allianceTabEventos, ajustes: allianceTabAjustes})[allianceUI.tab](D, rank);
  }
  $('#sheet').innerHTML = `<div class="sh-head"><div class="bigico" style="background:#1e3a8a">🤝</div>
      <div><h2>${g ? `[${esc(g.tag)}] ${esc(g.name)}` : 'Alianza'}</h2><p>${esc(ALLIANCE_CFG.rankNames[rank] || 'Miembro')}${g ? ' · 👥 ' + D.members.length + '/' + g.max_members : ''}</p></div>
      <button type="button" class="x" onclick="closeSheet()">✕</button></div>
    <div class="mtabs al-tabs">${tabs.map(([id, n]) => `<button type="button" class="mtab ${allianceUI.tab === id ? 'on' : ''}" onclick="allianceTab('${id}')">${n}</button>`).join('')}</div>
    ${body}`;
}
function allianceTab(id){ allianceUI.tab = id; allianceUI.dirty = true; allianceRender(); }
function allianceLevel(fund){ return 1 + Math.floor(allianceNum(fund) / ALLIANCE_CFG.fundPerLevel); }

/* ---- Pestaña: Resumen / Tablero ---- */
function allianceTabResumen(D, rank){
  const g = D.guild, lv = allianceLevel(g.fund), into = allianceNum(g.fund) % ALLIANCE_CFG.fundPerLevel;
  const leader = D.members.find(m => m.rank === 5);
  return `${allianceRewardCardHtml()}
    <div class="card"><b>📜 Anuncio</b><div style="font-size:12.5px;margin-top:4px;white-space:pre-wrap">${esc(g.announcement || 'Sin anuncio. Los R4/R5 pueden escribirlo en Ajustes.')}</div></div>
    <div class="card"><b>🏰 ${esc(g.name)}</b> <span class="al-badge">Nv. ${lv}</span>
      ${g.motto ? `<div style="font-size:12px;color:var(--mute);margin:3px 0">“${esc(g.motto)}”</div>` : ''}
      <div style="font-size:12px">👑 Líder: <b>${esc(leader ? leader.player_name : '—')}</b> · ${esc(ALLIANCE_CFG.joinTypes[g.join_type] || '')} · 🌐 ${esc(g.language)}${g.min_power > 0 ? ' · ⚔️ mín. ' + allianceFmt(g.min_power) : ''}</div>
      <div class="en-bar"><span style="width:${Math.round(into / ALLIANCE_CFG.fundPerLevel * 100)}%"></span></div>
      <div style="font-size:11px;color:var(--mute)">Fondo ${allianceFmt(g.fund)} · ${allianceFmt(ALLIANCE_CFG.fundPerLevel - into)} para el Nv. ${lv + 1}</div></div>
    <div class="card"><b>🚪 Salir del gremio</b>
      <div style="font-size:11.5px;color:var(--mute)">${rank >= 5 ? 'Como R5 debes transferir el liderazgo antes de salir (o disolver el gremio en Ajustes).' : 'Puedes salir cuando quieras; tus aportes quedan en el fondo.'}</div>
      <button type="button" class="btn sm dim" onclick="allianceAskLeave()">Salir del gremio</button></div>`;
}

/* ---- Pestaña: Miembros y rangos ---- */
function allianceTabMiembros(D, rank){
  const me = allianceSession.user.id;
  return `<div style="font-size:11px;color:var(--mute);margin-bottom:6px">R5 Líder · R4 Oficiales · R1–R3 miembros. R4 expulsa hasta R3; solo el R5 ordena rangos y transfiere el liderazgo.</div>` +
    D.members.map(m => {
      const mine = m.user_id === me, r = Number(m.rank) || 1;
      const acts = [];
      if(!mine && rank === 5 && r < 5){
        if(r < 4) acts.push(`<button type="button" class="al-mini" title="Ascender" onclick="allianceSetRank('${m.user_id}',${r + 1})">▲</button>`);
        if(r > 1) acts.push(`<button type="button" class="al-mini" title="Degradar" onclick="allianceSetRank('${m.user_id}',${r - 1})">▼</button>`);
        acts.push(`<button type="button" class="al-mini" title="Transferir liderazgo" onclick="allianceAskTransfer('${m.user_id}','${esc(m.player_name)}')">👑</button>`);
      }
      if(!mine && rank >= 4 && rank > r) acts.push(`<button type="button" class="al-mini bad" title="Expulsar" onclick="allianceAskKick('${m.user_id}','${esc(m.player_name)}')">✖</button>`);
      return `<div class="al-row"><span class="al-badge ${r >= 5 ? 'r5' : (r === 4 ? 'r4' : '')}">R${r}</span>
        <div class="grow"><b>${esc(m.player_name)}${mine ? ' (tú)' : ''}</b><small>Aportes ${allianceFmt(m.contrib)}</small></div>${acts.join('')}</div>`;
    }).join('');
}
async function allianceSetRank(uid, r){
  const x = await allianceCall('guild_set_rank', {p_guild: state.guild.id, p_user: uid, p_rank: r});
  if(!x.ok) return allianceFail(x); toast('✅ Rango actualizado'); allianceLoad();
}
function allianceAsk(msg, fn){
  allianceUI.ask = fn;
  showModal(`<div style="text-align:center"><div style="font-size:34px">❓</div><div style="font-size:13.5px;margin:8px 0;line-height:1.4">${msg}</div>
    <div class="grid2"><button type="button" class="btn dim" onclick="closeInfoModal()">Cancelar</button><button type="button" class="btn gold" onclick="closeInfoModal();allianceUI.ask && allianceUI.ask()">Confirmar</button></div></div>`);
}
function allianceAskKick(uid, name){ allianceAsk(`¿Expulsar a <b>${esc(name)}</b>?`, async () => { const x = await allianceCall('guild_kick', {p_guild: state.guild.id, p_user: uid}); if(!x.ok) return allianceFail(x); toast('✖ Miembro expulsado'); allianceLoad(); }); }
function allianceAskTransfer(uid, name){ allianceAsk(`¿Transferir el liderazgo R5 a <b>${esc(name)}</b>? Tú pasarás a R4.`, async () => { const x = await allianceCall('guild_transfer_leader', {p_guild: state.guild.id, p_user: uid}); if(!x.ok) return allianceFail(x); toast('👑 Liderazgo transferido'); await allianceSync(); allianceLoad(); }); }
function allianceAskLeave(){
  allianceAsk('¿Seguro que quieres salir del gremio?', async () => {
    const x = await allianceCall('guild_leave', {p_guild: state.guild.id}); if(!x.ok) return allianceFail(x);
    allianceClearGuild(''); saveState(); closeSheet(); renderHUD(); toast('🚪 Saliste del gremio');
  });
}

/* ---- Pestaña: Solicitudes (R4/R5) ---- */
function allianceTabSolicitudes(D){
  const g = D.guild;
  const note = g.join_type === 'approval' ? '' : `<div class="info-box" style="margin-bottom:6px">Ahora el gremio es <b>${esc(ALLIANCE_CFG.joinTypes[g.join_type])}</b>: no llegan solicitudes nuevas. Cámbialo en Ajustes para usar aprobación.</div>`;
  if(!D.requests.length) return note + '<div class="info-box">No hay solicitudes pendientes.</div>';
  return note + D.requests.map(q => `<div class="al-row"><div class="grow"><b>${esc(q.player_name)}</b><small>⚔️ ${allianceFmt(q.power)} de poder</small></div>
      <button type="button" class="al-mini" onclick="allianceResolve('${q.id}',true)">✔ Aprobar</button><button type="button" class="al-mini bad" onclick="allianceResolve('${q.id}',false)">✖</button></div>`).join('');
}
async function allianceResolve(id, ok){
  const x = await allianceCall('guild_resolve_request', {p_request: id, p_approve: ok});
  if(!x.ok){ allianceFail(x); allianceLoad(); return; }
  toast(ok ? '✅ Solicitud aprobada' : '🚫 Solicitud rechazada'); allianceLoad();
}

/* ---- Pestaña: Aportes / Donaciones / Tecnología ---- */
function allianceTabAportes(D){
  const g = D.guild, lv = allianceLevel(g.fund), top = D.members.slice().sort((a, b) => allianceNum(b.contrib) - allianceNum(a.contrib)).slice(0, 5);
  return `<div class="card"><b>💰 Aportar al fondo</b>
      <div style="font-size:11.5px;color:var(--mute)">Dona recursos del almacén. Suben el nivel de la alianza y tu ranking.</div>
      ${RES.map(r => `<div style="margin-top:6px;font-size:12px">${r.ico} ${esc(r.name || r.id)} · tienes <b>${allianceFmt(Math.floor(state.res[r.id] || 0))}</b></div>
        <div class="grid2" style="grid-template-columns:repeat(${ALLIANCE_CFG.donateSteps.length},1fr)">${ALLIANCE_CFG.donateSteps.map(n => `<button type="button" class="btn sm ${(state.res[r.id] || 0) >= n ? '' : 'dim'}" onclick="allianceDonate('${r.id}',${n})">+${allianceFmt(n)}</button>`).join('')}</div>`).join('')}</div>
    <div class="card"><b>🔬 Tecnología de alianza · Nv. ${lv}</b>
      <div style="font-size:11.5px;color:var(--mute);margin-top:3px">El nivel sube con el fondo. Las bonificaciones de alianza (producción, velocidad de ayuda, capacidad de Agrupación) se conectan en la siguiente fase; el nivel ya queda guardado en Supabase.</div></div>
    <div class="card"><b>🏅 Mejores aportantes</b>${top.map((m, i) => `<div class="al-row"><span class="al-badge">#${i + 1}</span><div class="grow"><b>${esc(m.player_name)}</b></div><b>${allianceFmt(m.contrib)}</b></div>`).join('')}</div>`;
}
async function allianceDonate(resId, amount){
  if(!RES.some(r => r.id === resId)) return;
  if((state.res[resId] || 0) < amount){ toast('⚠️ No tienes suficientes recursos'); return; }
  if(!(await resSpend('alliance_donate', {[resId]: amount}))) return;   // R4.3b: el servidor cobra primero…
  const x = await allianceCall('guild_contribute', {p_guild: state.guild.id, p_amount: amount});
  if(!x.ok){ resRefund({[resId]: amount}); renderHUD(); return allianceFail(x); }   // …y si la alianza no lo acepta, se devuelve
  saveState(); renderHUD(); toast(`💰 +${allianceFmt(amount)} al fondo`); allianceLoad();
}

/* ---- Pestaña: Eventos / Ayuda / Guerras (accesos a funciones ya existentes) ---- */
function allianceTabEventos(){
  return `<div class="card"><b>💬 Chat de Gremio</b><div style="font-size:11.5px;color:var(--mute)">Habla con tu alianza.</div><button type="button" class="btn sm" onclick="chatUI.tab='guild';openSheet('chat')">Abrir chat</button></div>
    <div class="card"><b>🚩 Agrupaciones (Rallies)</b><div style="font-size:11.5px;color:var(--mute)">Convoca o únete a ataques conjuntos contra ciudades, bastiones y el Trono.</div><button type="button" class="btn sm" onclick="openRally()">Ver Agrupaciones</button></div>
    <div class="card"><b>👑 Trono del Soberano</b><div style="font-size:11.5px;color:var(--mute)">El R5 del gremio ocupante es el Rey. Coordina tropas para el Trono y los Bastiones.</div><button type="button" class="btn sm" onclick="closeSheet();toast('👑 Abre el Trono desde el Mapa del Reino')">Cómo participar</button></div>
    <div class="card"><b>📬 Buzón de Alianza</b><div style="font-size:11.5px;color:var(--mute)">Novedades de tu gremio.</div><button type="button" class="btn sm" onclick="mailUI.tab='alianza';openSheet('mail')">Abrir Buzón</button></div>`;
}

/* ---- Pestaña: Ajustes (R4/R5; acciones exclusivas del R5) ---- */
function allianceTabAjustes(D, rank){
  const g = D.guild, langs = ALLIANCE_CFG.languages.map(([c, n]) => `<option value="${c}" ${g.language === c ? 'selected' : ''}>${n}</option>`).join('');
  const types = Object.keys(ALLIANCE_CFG.joinTypes).map(k => `<option value="${k}" ${g.join_type === k ? 'selected' : ''}>${ALLIANCE_CFG.joinTypes[k]}</option>`).join('');
  return `<div class="card al-form"><b>⚙️ Ajustes de Alianza</b>
      <label>Lema / descripción</label><textarea id="alsMotto" maxlength="140">${esc(g.motto)}</textarea>
      <label>Anuncio para los miembros</label><textarea id="alsAnn" maxlength="300">${esc(g.announcement)}</textarea>
      <label>Idioma / región</label><select id="alsLang">${langs}</select>
      <label>Tipo de ingreso</label><select id="alsType">${types}</select>
      <label>Requisito: poder mínimo (0 = sin requisito)</label><input id="alsPow" type="number" min="0" value="${allianceNum(g.min_power)}">
      <button type="button" class="btn gold" style="margin-top:10px;width:100%" onclick="allianceSaveSettings()">💾 Guardar ajustes</button></div>
    ${rank >= 5 ? `<div class="card"><b>👑 Acciones exclusivas del R5</b>
        <div style="font-size:11.5px;color:var(--mute)">Ascender/degradar y transferir el liderazgo: en la pestaña Miembros (▲ ▼ 👑).</div>
        <button type="button" class="btn sm dim" style="margin-top:6px" onclick="allianceAskDisband()">🗑️ Disolver gremio</button></div>`
      : `<div class="card"><b>🚪 Salir</b><button type="button" class="btn sm dim" onclick="allianceAskLeave()">Salir del gremio</button></div>`}`;
}
async function allianceSaveSettings(){
  const v = id => (document.getElementById(id) || {}).value || '';
  const x = await allianceCall('guild_update_settings', {p_guild: state.guild.id, p_motto: v('alsMotto').trim(), p_announcement: v('alsAnn').trim(), p_lang: v('alsLang') || 'es', p_join_type: v('alsType') || 'public', p_min_power: Math.max(0, Math.floor(allianceNum(v('alsPow'))))});
  if(!x.ok) return allianceFail(x);
  state.guild.joinType = v('alsType'); saveState(); toast('💾 Ajustes guardados'); allianceUI.sig = ''; allianceLoad();
}
function allianceAskDisband(){
  allianceAsk('¿<b>Disolver</b> el gremio? Se expulsará a todos los miembros. No se puede deshacer.', async () => {
    const x = await allianceCall('guild_disband', {p_guild: state.guild.id}); if(!x.ok) return allianceFail(x);
    allianceClearGuild(''); saveState(); closeSheet(); renderHUD(); toast('🗑️ Gremio disuelto');
  });
}

/* ┌─ 6 · ARRANQUE · se engancha a la sesión de auth.js sin tocar el boot ───
   │ Espera COKAuth.ready (la misma promesa que usa el boot), guarda la sesión y sincroniza la membresía.
   └────────────────────────────────────────────────────────── */
(function allianceInit(){
  if(!window.COKAuth || !window.COKAuth.ready) return;
  window.COKAuth.ready.then(sess => {
    allianceSession = sess;
    setTimeout(() => { allianceSync(); }, 1500);
    setInterval(() => {
      if(document.hidden) return;
      if(sheetMode === 'alliance') allianceLoad();
      else if(Date.now() - allianceUI.lastSync > ALLIANCE_CFG.syncEverySec * 1000) allianceSync();
    }, 10000);
    setInterval(allianceUpdateBadge, 5000);
  }).catch(() => {});
})();
