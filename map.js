/* ┌─ GUÍA · map.js
   │ QUÉ ES:       Cámara, zoom, pellizco, arrastre, render del castillo/reino y detección de toques.
   │ ✏️ EDITAR:     Zoom mín/máx y tamaños de casilla (constantes al inicio de cada bloque).
   │ 🔁 REEMPLAZAR: El archivo completo, o una función (renderMap, normalizeCastleGridForRender…) conservando su nombre.
   │ ⛔ NO TOCAR:   La detección de toques y el parche injectMapPaintFix (evita el mapa cargando "por partes").
   └────────────────────────────────────────────────────────── */
/* ╔══════════════════════════════════════════════════════════════════════╗
   ║ map.js · Mapa del Castillo y del Reino: cámara, zoom, render y toques
   ╚══════════════════════════════════════════════════════════════════════╝
   Se carga desde index.html DESPUÉS del script principal (catálogos, estado y reglas)
   y ANTES del bloque de arranque (boot). Usa las variables globales state, cam,
   REALM_*, GRID_SIZE, WORLD_PX, etc. definidas por el script principal. */

/* ---------- Estado de cámara y entrada ---------- */
let cam = {x:0, y:0};
let dragging = false;
let wasDragging = false;
let dragStart = {x:0, y:0};
let userZoom = 1;
let pinchStartDist = 0;
let pinchStartZoom = 1;
let pinchMid = {x:0, y:0};
let lastSimPerf = performance.now();   // instante del último avance de la simulación (para animar entre ticks de 1 s)
let _visLast = 0;

/* ---------- Corrección de pintado del mapa ---------- */
(function injectMapPaintFix(){
  const st = document.createElement('style');
  st.id = 'mapPaintFix';
  st.textContent = `
/* Corrección de pintado: sin capas 3D ni will-change gigantes (causan tiles a medio rasterizar y zonas verdes hasta hacer zoom) */
.world,.world.realm-big{transform-style:flat!important;will-change:auto!important;backface-visibility:hidden}
.world.realm-big{box-shadow:none!important;border-radius:0!important;background:linear-gradient(155deg,#2e632c 0%,#204a21 55%,#163519 100%)!important}
.map.realm-on{transform:none!important}
`;
  document.head.appendChild(st);
})();
let _paintFixT = 0;
// Fuerza una re-rasterización limpia a la escala actual (evita zonas verdes / carga por partes tras zoom o redibujado)
function forceMapRepaint(){
  const w = document.getElementById('world');
  if(!w) return;
  const t = w.style.transform;
  w.style.transform = 'none';
  void w.offsetWidth;
  w.style.transform = t;
}
function schedulePaintFix(){
  clearTimeout(_paintFixT);
  _paintFixT = setTimeout(() => { applyCam(); forceMapRepaint(); }, 140);
}
function afterMapRender(){
  requestAnimationFrame(() => { applyCam(); requestAnimationFrame(() => { applyCam(); schedulePaintFix(); }); });
}

/* ---------- Funciones del mapa (extraídas sin cambios salvo las marcadas en el informe) ---------- */

function getWorldPx(){ return state.mapView === 'realm' ? REALM_WORLD_PX : WORLD_PX; }

function getWorldScale(){
  if(state.mapView === 'realm') return Math.max(0.12, Math.min(2.6, 0.55 * userZoom));
  const vp = $('#viewport');
  const vw = (vp && vp.clientWidth) || window.innerWidth || 360;
  const vh = (vp && vp.clientHeight) || (window.innerHeight - 190) || 480;
  const fitScale = Math.min((vw - 12) / WORLD_PX, (vh - 12) / WORLD_PX);
  const halfMapBase = Math.max(0.45, fitScale * 1.9);
  return Math.max(0.2, Math.min(2.6, halfMapBase * userZoom));
}

function clampCam(){
  const vp = $('#viewport');
  if(!vp) return;
  const vw = vp.clientWidth || 360;
  const vh = vp.clientHeight || 500;
  const sc = getWorldScale();
  const scaledW = getWorldPx() * sc;
  const scaledH = getWorldPx() * sc;
  const margin = 80;

  if(scaledW <= vw){
    cam.x = (vw - scaledW) / 2;
  }else{
    const minX = vw - scaledW - margin;
    const maxX = margin;
    cam.x = Math.max(minX, Math.min(maxX, cam.x));
  }

  if(scaledH <= vh){
    cam.y = (vh - scaledH) / 2;
  }else{
    const minY = vh - scaledH - margin;
    const maxY = margin;
    cam.y = Math.max(minY, Math.min(maxY, cam.y));
  }
}

function applyCam(){
  clampCam();
  const sc = getWorldScale();
  const w = $('#world');
  if(w) w.style.transform = `translate3d(${Math.round(cam.x)}px, ${Math.round(cam.y)}px, 0) scale(${sc.toFixed(3)})`;
}

function centerOnCell(r, c){
  const vp = $('#viewport');
  if(!vp) return;
  const vw = vp.clientWidth || 360;
  const vh = vp.clientHeight || 500;
  const sc = getWorldScale();
  const cellPx = (WORLD_PX - 60) / GRID_SIZE;
  cam.x = vw / 2 - (30 + (c + 0.5) * cellPx) * sc;
  cam.y = vh / 2 - (30 + (r + 0.5) * cellPx) * sc;
  applyCam();
}

function centerOnCastle(){
  const vp = $('#viewport');
  if(!vp) return;
  const vw = vp.clientWidth || 360;
  const vh = vp.clientHeight || 500;
  const sc = getWorldScale();
  const mapEl = $('#map'), myT = (state.mapView === 'realm' && Array.isArray(state.realm)) ? state.realm[getMyRealmIndex()] : null;
  if(mapEl && myT){   // en el Reino, «Centrar» lleva la cámara a tu castillo
    const x = mapEl.offsetLeft + (myT.c + 0.5) / REALM_SIZE * mapEl.offsetWidth, y = mapEl.offsetTop + (myT.r + 0.5) / REALM_SIZE * mapEl.offsetHeight;
    cam.x = vw / 2 - x * sc; cam.y = vh / 2 - y * sc;
    applyCam();
    return;
  }
  cam.x = (vw - getWorldPx() * sc) / 2;
  cam.y = (vh - getWorldPx() * sc) / 2;
  applyCam();
}

function centerOnRealmTile(t){
  const vp = $('#viewport'), mapEl = $('#map'); if(!vp || !mapEl || !t) return;
  const sc = getWorldScale(), vw = vp.clientWidth || 360, vh = vp.clientHeight || 500;
  cam.x = vw / 2 - (mapEl.offsetLeft + (t.c + 0.5) / REALM_SIZE * mapEl.offsetWidth) * sc;
  cam.y = vh / 2 - (mapEl.offsetTop + (t.r + 0.5) / REALM_SIZE * mapEl.offsetHeight) * sc;
  applyCam();
}

function setZoomFactor(nextZoom, anchorX, anchorY){
  const vp = $('#viewport');
  const prevScale = getWorldScale();
  userZoom = Math.max(0.3, Math.min(2.6, nextZoom));
  const nextScale = getWorldScale();
  if(vp && typeof anchorX === 'number' && typeof anchorY === 'number'){
    const rect = vp.getBoundingClientRect();
    const px = anchorX - rect.left;
    const py = anchorY - rect.top;
    const worldX = (px - cam.x) / prevScale;
    const worldY = (py - cam.y) / prevScale;
    cam.x = px - worldX * nextScale;
    cam.y = py - worldY * nextScale;
  }
  applyCam();
  schedulePaintFix();
}

function toggleMapView(){
  ensureRealmState();
  if(state.mapView !== 'realm' && !isRealmUnlocked()){ toast(realmLockMsg()); return; }
  state.mapView = (state.mapView === 'realm') ? 'castle' : 'realm';
  userZoom = 1;
  saveState();
  renderMap();
  centerOnCastle();
  renderHUD();
  toast(state.mapView === 'realm' ? '🌍 Mapa del Reino (Mundo exterior)' : ('🏰 Mapa del ' + bldName('castle') + ' (Construcciones)'));
}

function realmDist(r, c){ return Math.max(Math.abs(r - REALM_CENTER), Math.abs(c - REALM_CENTER)); }

function realmZoneLv(r, c){
  const d = realmDist(r, c);
  if(d <= REALM_CORE_HALF) return 0;
  const z = REALM_ZONES.find(z => d >= z.min && d <= z.max);
  return z ? z.lv : 1;
}

function realmQuadrant(r, c){ return (r < REALM_CENTER ? 0 : 2) + (c < REALM_CENTER ? 0 : 1); }

// Repara partidas antiguas o parcialmente guardadas sin reiniciar el reino.
// Conserva cada parcela/edificio válido y solo completa coordenadas o casillas dañadas.
function normalizeCastleGridForRender(){
  const expected = GRID_SIZE * GRID_SIZE;
  const source = Array.isArray(state.grid) ? state.grid : [];
  const fresh = makeInitialGrid();
  let changed = source.length !== expected;
  const validKinds = new Set(['plot','castlepart','wall','ground','road','nature','water']);
  const next = Array.from({length:expected}, (_, idx) => {
    const r = Math.floor(idx / GRID_SIZE), c = idx % GRID_SIZE;
    const cell = source[idx];
    if(!cell || typeof cell !== 'object' || !validKinds.has(cell.kind) || (cell.kind === 'plot' && !cell.slot && !cell.bld)){
      changed = true;
      return {...fresh[idx]};
    }
    if(cell.kind === 'plot' && cell.bld && !cell.slot){
      changed = true;
      cell = {...cell, slot:cell.bld};
    }
    if(cell.r !== r || cell.c !== c){
      changed = true;
      return {...cell, r, c};
    }
    return cell;
  });
  state.grid = next;
  return changed;
}

function renderMap(){
  ensureRealmState();
  const mapEl = $('#map');
  if(!mapEl) return;
  const swIco = $('#realmSwitchIco');
  const swLbl = $('#realmSwitchLbl');
  if(state.mapView === 'realm' && !isRealmUnlocked()) state.mapView = 'castle';   // sin Muralla no se puede estar en el Reino
  if(state.tutorial && state.tutorial.active) state.mapView = 'castle';           // el tutorial siempre comienza en la ciudad
  const swBtn = $('#realmSwitchBtn');
  if(swBtn){ const lk = !isRealmUnlocked(); swBtn.style.opacity = lk ? '.6' : ''; swBtn.style.filter = lk ? 'grayscale(.6)' : ''; }

  if(state.mapView === 'realm'){
    if(swIco) swIco.textContent = '🏰';
    if(swLbl) swLbl.textContent = T('realm_btn_castle');
    mapEl.style.gridTemplateColumns = `repeat(${REALM_SIZE}, 1fr)`;
    mapEl.style.gridTemplateRows = `repeat(${REALM_SIZE}, 1fr)`;
    const _w = $('#world');
    if(_w && !_w.classList.contains('realm-big')){ _w.classList.add('realm-big'); _w.style.setProperty('--rw', REALM_WORLD_PX + 'px'); mapEl._rm = null; }
    renderRealmLayer(mapEl);
    renderLifeLayer();
    afterMapRender();
    return;
  }


  if(swIco) swIco.textContent = isRealmUnlocked() ? '🌍' : '🔒';
  if(swLbl) swLbl.textContent = T('realm_btn_realm');
  mapEl.style.gridTemplateColumns = `repeat(${GRID_SIZE}, 1fr)`;
  mapEl.style.gridTemplateRows = `repeat(${GRID_SIZE}, 1fr)`;

  // Una cuadrícula incompleta podía dejar visible únicamente el fondo verde del mundo.
  // Normalizamos antes de leer niveles o dibujar; no se borran edificios válidos.
  const gridWasRepaired = normalizeCastleGridForRender();
  const castleLv = getCastleLv();
  mapEl.classList.remove('realm-on');
  mapEl._rm = null;
  { const _w = $('#world'); if(_w) _w.classList.remove('realm-big'); }
  mapEl.innerHTML = '';
  const place = (el, cell, span = 1) => {
    el.style.gridRow = `${cell.r + 1} / span ${span}`;
    el.style.gridColumn = `${cell.c + 1} / span ${span}`;
    mapEl.appendChild(el);
  };

  state.grid.forEach((cell, idx) => {
    if(cell.kind === 'castlepart') return;
    const activeTask = state.buildQueues.find(q => q && q.idx === idx);

    if(cell.kind === 'plot'){
      const btn = document.createElement('button');
      btn.type = 'button';
      const bq = activeTask ? state.buildQueues.indexOf(activeTask) : -1;
      const busyTag = activeTask ? `<span class="busy-tag" data-bq="${bq}">${fmtTime(activeTask.rem)}</span>` : '';

      if(cell.bld === 'castle'){
        btn.className = 'cell castle';
        btn.innerHTML = `<span>🏰</span><span class="b-name">${bldName('castle')}</span><span class="lv-tag">Nv.${cell.lv || 1}</span>${busyTag}`;
        btn.dataset.idx = idx;
      btn.addEventListener('click', () => { if(!wasDragging) onPlotClick(idx); });
        // el Castillo ocupa 3x3 (empieza una fila/columna antes de su celda central)
        btn.style.gridRow = `${cell.r} / span 3`;
        btn.style.gridColumn = `${cell.c} / span 3`;
        mapEl.appendChild(btn);
        return;
      }

      if(cell.bld === 'wall'){
        btn.className = 'cell built wall-plot';
        btn.innerHTML = `<span class="bld-main-ico">🏯</span><span class="b-name">${bldName('wall')}</span><span class="lv-tag">Nv.${cell.lv}</span>${busyTag}`;
      }else if(!cell.bld && cell.slot === 'coliseum' && (cell.need || 1) > castleLv && !activeTask){
        btn.className = 'cell coliseum-locked';
        btn.innerHTML = `<span class="ghost-ico">${bldArt('coliseum')}</span>`;
      }else if(!cell.bld && cell.slot && (cell.need || 1) > castleLv && !activeTask){
        btn.className = 'cell locked-slot';
        btn.innerHTML = `<span class="ghost-ico">${bldArt(cell.slot)}</span><span class="lk">🔒 Nv.${cell.need}</span>`;
      }else if(cell.bld && (cell.lv || 0) > 0){
        const info = BLD[cell.bld] || {name:'Edificio', ico:'🏗️', tile:'#4a78a8'};
        btn.className = 'cell built';
        btn.style.setProperty('--tile', info.tile);
        const trainQ = info.troopType ? state.trainQueues[info.troopType] : null;
        const innerMark = activeTask
          ? busyTag
          : (trainQ ? `<span class="busy-tag train" data-train="${info.troopType}">⚔️ ${fmtTime(trainQ.rem)}</span>` : '');
        btn.innerHTML = `<span class="bld-main-ico">${artHTML(info)}</span><span class="b-name">${info.name}</span><span class="lv-tag">Nv.${cell.lv}</span>${innerMark}`;
      }else if(activeTask){
        btn.className = 'cell built';
        btn.style.setProperty('--tile', BLD[activeTask.bld]?.tile || '#4a78a8');
        btn.innerHTML = `<span>${BLD[activeTask.bld]?.ico || '🏗️'}</span>${busyTag}`;
      }else{
        btn.className = 'cell ghost-slot';
        const nm = isBarracksBuilding(cell.slot) ? '' : `<span class="slot-name">${BLD[cell.slot].name}</span>`;
        btn.innerHTML = `<span class="ghost-ico">${bldArt(cell.slot)}</span>${nm}`;
      }
      btn.dataset.idx = idx;
      btn.addEventListener('click', () => { if(!wasDragging) onPlotClick(idx); });
      place(btn, cell);
      return;
    }

    const div = document.createElement('div');
    if(cell.kind === 'wall'){
      div.className = 'cell env-wall' + (cell.corner ? ' corner' : '');
      div.innerHTML = cell.corner ? '<span aria-hidden="true">🗼</span>' : '';
    }else{
      div.className = 'cell env-ground';   // terreno liso: sin caminos, estatuas ni decoraciones (aunque la partida guardada los tuviera)
    }
    place(div, cell);
  });
  renderLifeLayer();
  tutMark();
  afterMapRender();
  if(gridWasRepaired && typeof saveState === 'function') saveState();
}

function realmItemView(t){
  const k = REALM_VIS_K[t.kind] || 3, myLv = getCastleLv(), L = (a, b) => `<span class="rm-ico">${a}</span>${b}`;
  if(t.kind === 'core'){
    const th = state.throne || {}, o = th.occupant, open = th.phase === 'open';
    return {k, cls:'rm-core ' + (open ? 'open' : 'shield'),
      sig:['core', th.phase, o && o.name, o && o.server, o && o.guild, o && o.avatar, state.serverName].join('|'),
      html:`<span class="th-bg">${REALM_CORE.ico}</span><span class="th-title">👑 ${throneTitle(o)}</span>
        <span class="th-av ${o ? '' : 'empty'}">${o ? o.avatar : '👤'}</span><span class="th-q">?</span>
        <div class="th-info"><b>${o ? o.name : 'Trono libre'}</b>${o ? `${o.server} · ${o.guild}<br>📍 ${o.r + 1}, ${o.c + 1}<br>` : ''}<span class="th-timer">${throneTimerText()}</span></div>`};
  }
  if(t.kind === 'my_castle'){   // Bloque P3: castillo quemado con la marca «Sin Líder» mientras el Líder está capturado/caído
    const burned = !!(state.leader && state.leader.burned && state.leader.status !== 'free');
    return {k, cls:'rm-my-castle' + (burned ? ' rm-burned' : ''), sig:'m' + myLv + titleSig('me') + '|' + ensurePlayerState().name + (burned ? '|burn' : ''), html:L(burned ? '🔥' : '🏰', `<span class="rm-lbl">${esc(ensurePlayerState().name)}</span><span class="rm-lbl sub">${burned ? '🔥 Sin Líder' : 'Nv.' + myLv}</span>` + titleBadge('me'))};
  }
  if(t.kind === 'ally_castle' || t.kind === 'enemy_castle')
    return {k, cls:t.kind === 'ally_castle' ? 'rm-ally-castle' : 'rm-enemy-castle', sig:[t.kind, t.ico, t.owner, t.lv, titleSig(t.id)].join('|'), html:L(t.ico, `<span class="rm-lbl">${String(t.owner || '').split(' ')[0]}</span><span class="rm-lbl sub">Nv.${t.lv}</span>` + titleBadge(t.id))};
  if(t.kind === 'player_castle'){   // R2: castillo de otro jugador real (viene de Supabase)
    const shield = typeof realmTileShielded === 'function' && realmTileShielded(t), mine = state.guild && state.guild.id && t.tag && state.guild.tag === t.tag;
    return {k, cls:mine ? 'rm-ally-castle' : 'rm-enemy-castle', sig:['pc', t.owner, t.lv, t.tag, shield ? 1 : 0].join('|'), html:L(shield ? '🛡️' : '🏰', `<span class="rm-lbl">${esc(String(t.owner || '').slice(0, 14))}</span><span class="rm-lbl sub">${t.tag ? '[' + esc(t.tag) + '] ' : ''}Nv.${t.lv}</span>`)};
  }
  if(t.kind === 'node') return {k, cls:'rm-node', sig:['n', t.ico, t.lv, t.marchId ? 1 : 0].join('|'), html:L(t.ico, `<span class="rm-lbl">${t.marchId ? '⏳' : 'Nv.' + t.lv}</span>`)};
  if(t.kind === 'barb') return {k, cls:'rm-barb', sig:['b', t.ico, t.lv].join('|'), html:L(t.ico, `<span class="rm-lbl">Nv.${t.lv}</span>`)};
  if(t.kind === 'city') return {k, cls:'rm-ally-castle', sig:['c', t.ico, t.lv].join('|'), html:L(t.ico || '🏙️', `<span class="rm-lbl">Nv.${t.lv || 1}</span>`)};
  if(t.kind === 'bastion') return {k, cls:'rm-bastion', sig:['bs', t.ico, t.name, t.holder && t.holder.tag].join('|'), html:L(t.ico, `<span class="rm-lbl">${t.name}</span><span class="rm-lbl sub">${t.holder ? '🚩 ' + t.holder.tag : 'Libre'}</span>`)};
  return null;
}

function renderRealmLayer(mapEl){
  mapEl.classList.add('realm-on');
  mapEl.style.setProperty('--rs', REALM_SIZE);
  const pct = v => (v / REALM_SIZE * 100).toFixed(4) + '%';
  if(!mapEl._rm){
    const html = ['<div class="rm-grid"></div>'];
    [...REALM_ZONES].sort((a, b) => a.lv - b.lv).forEach(z => {
      const lo = REALM_CENTER - z.max, side = 2 * z.max + 1;
      html.push(`<div class="rm-zone rm-zl${z.lv}" style="left:${pct(lo)};top:${pct(lo)};width:${pct(side)};height:${pct(side)}"></div>`);
    });
    REALM_ZONES.forEach(z => {
      const mid = (z.min + z.max) / 2, o = REALM_CENTER + 0.5;
      [[o, o - mid], [o, o + mid], [o - mid, o], [o + mid, o]].forEach(([x, y]) => html.push(`<span class="rm-zlabel" style="left:${pct(x)};top:${pct(y)}">Nv.${z.lv}</span>`));
    });
    html.push('<div class="rm-items" id="realmItems"></div><div class="rm-fx" id="realmFx"></div>');
    mapEl.innerHTML = html.join('');
    mapEl.style.setProperty('--cpx', ((mapEl.offsetWidth || (REALM_WORLD_PX - 70)) / REALM_SIZE).toFixed(3) + 'px');
    mapEl._rm = {els:new Map(), items:mapEl.querySelector('#realmItems')};
    const _g = mapEl.querySelector('.rm-grid');
    if(_g){ const _c = ((mapEl.offsetWidth || (REALM_WORLD_PX - 70)) / REALM_SIZE).toFixed(3) + 'px'; _g.style.backgroundSize = _c + ' ' + _c; }
  }
  const rm = mapEl._rm, seen = new Set();
  state.realm.forEach((tile, idx) => {
    if(!tile || tile.kind === 'empty' || (tile.kind === 'core' && !tile.center)) return;
    const v = realmItemView(tile); if(!v) return;
    seen.add(idx);
    let rec = rm.els.get(idx);
    if(!rec){
      const el = document.createElement('div');
      el.dataset.ridx = idx; el.style.left = pct(tile.c + 0.5); el.style.top = pct(tile.r + 0.5);
      rm.items.appendChild(el); rec = {el, sig:null}; rm.els.set(idx, rec);
    }
    if(rec.sig !== v.sig){ rec.sig = v.sig; rec.el.className = 'cell rm-item ' + v.cls; rec.el.style.setProperty('--k', v.k); rec.el.innerHTML = v.html; }
  });
  rm.els.forEach((rec, idx) => { if(!seen.has(idx)){ rec.el.remove(); rm.els.delete(idx); } });
  updateRealmFx();
}

function updateThroneTimer(){
  const now = performance.now();
  if(updateThroneTimer._t && now - updateThroneTimer._t < 250) return;
  updateThroneTimer._t = now;
  const el = document.querySelector('#map .th-timer'); if(!el) return;
  const txt = throneTimerText();
  if(el._txt !== txt){ el._txt = txt; el.textContent = txt; }
}

function realmTileFromPoint(cx, cy){
  const mapEl = $('#map'), rect = mapEl && mapEl.getBoundingClientRect();
  if(!rect || !rect.width || !rect.height) return -1;
  const N = REALM_SIZE, fx = (cx - rect.left) / rect.width * N, fy = (cy - rect.top) / rect.height * N;
  const r0 = Math.floor(fy), c0 = Math.floor(fx);
  if(r0 < 0 || c0 < 0 || r0 >= N || c0 >= N) return -1;
  let best = -1, bp = 99, bd = 1e9;
  for(let dr = -3; dr <= 3; dr++) for(let dc = -3; dc <= 3; dc++){
    const rr = r0 + dr, cc = c0 + dc;
    if(rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
    const t = state.realm[rr * N + cc], p = t ? REALM_HIT_PRIO[t.kind] : undefined;
    if(p === undefined) continue;
    const half = (REALM_VIS_K[t.kind] || 3) / 2 + 0.3, dx = Math.abs(cc + 0.5 - fx), dy = Math.abs(rr + 0.5 - fy);
    if(dx > half || dy > half) continue;
    const d = Math.hypot(dx, dy);
    if(p < bp || (p === bp && d < bd)){ best = rr * N + cc; bp = p; bd = d; }
  }
  if(best >= 0) return best;
  const lo = REALM_CENTER - REALM_CORE_HALF, hi = REALM_CENTER + REALM_CORE_HALF + 1;
  if(fx >= lo && fx < hi && fy >= lo && fy < hi){
    if(Math.hypot(fx - (REALM_CENTER + 0.5 + THRONE_INFO_BTN.dx), fy - (REALM_CENTER + 0.5 + THRONE_INFO_BTN.dy)) <= THRONE_INFO_BTN.rad) return -2;
    return REALM_CENTER * N + REALM_CENTER;
  }
  return r0 * N + c0;
}

function onRealmMapClick(e){
  if(state.mapView !== 'realm' || wasDragging) return;
  const idx = realmTileFromPoint(e.clientX, e.clientY);
  if(idx === -2){ openThroneInfo(); return; }
  if(idx < 0 || !state.realm[idx]) return;
  { const hk = tileHolderKey(state.realm[idx]), td = hk && titleDef(titleIdOf(hk)); if(td) toast(`${td.ico} ${td.name}: ${td.fx}`); }
  sheetMode = 'realm_tile';
  selectedPlot = idx;
  $('#sheetWrap').classList.add('open');
  renderRealmTileSheet(idx);
}

function marchVisual(m){
  const extra = Math.min(1.5, (performance.now() - lastSimPerf) / 1000) * (DEBUG.speed || 1);
  const t = (m.t || 0) + extra;
  if(m.phase === 'go') return {phase:'go', f:Math.min(1, t / Math.max(0.001, m.travel)), left:Math.max(0, m.travel - t)};
  if(m.phase === 'back') return {phase:'back', f:1 - Math.min(1, t / Math.max(0.001, m.travel)), left:Math.max(0, m.travel - t)};
  const g = Math.min(m.gain, (m.rate || 0) * t);
  return {phase:'gather', f:1, gathered:g, left:Math.max(0, m.gatherSecs - t)};
}

/* ┌─ GUÍA · LÍDERES EN EL MAPA DEL REINO (Bloque P3)
   │ QUÉ ES:       Dibuja al Líder capturado viajando (línea + figura) hacia el castillo del captor, y la animación DISTINTA de liberación
   │               (vuelve a casa). Lee state.prisoners (enemigos que yo capturé) y state.leader.cap (mi Líder capturado).
   │ ✏️ EDITAR:     Duración de la animación de liberación (LEADER_RELEASE_FX_SEC) y los emoji/sprites en LEADER_VISUAL_STATES (game.js).
   │ 🔁 REEMPLAZAR: Sustituye el emoji por un sprite con registerVisual('leader', id, {sprite:'img/x.webp'}) — sin tocar este archivo.
   │ ⛔ NO TOCAR:   Los hooks onLeaderCapture / onLeaderRelease y las clases .rm-lead (ver CSS en index.html).
   └────────────────────────────────────────────────────────── */
const LEADER_RELEASE_FX_SEC = 9;
const _leaderRelFx = [];   // animaciones de liberación en curso {from, to, start, ico}
if(typeof GameHooks !== 'undefined'){
  GameHooks.on('onLeaderRelease', e => {
    if(!e) return;
    const from = e.mine ? (e.cap && e.cap.toIdx) : (e.prisoner && e.prisoner.toIdx);
    const to = e.mine ? (e.cap && e.cap.fromIdx) : (e.prisoner && e.prisoner.fromIdx);
    if(from == null || to == null) return;
    _leaderRelFx.push({from, to, start:performance.now(), ico:(e.visual && e.visual.ico) || '🕊️', who:e.mine ? '👑' : ((e.prisoner && e.prisoner.ico) || '🦹')});
  });
}
function leaderFxEl(fx, key, cls){
  fx._lead = fx._lead || {};
  let e = fx._lead[key];
  if(!e){
    e = document.createElement('div'); e.className = 'rm-lead ' + cls;
    e.innerHTML = '<i class="rm-line"></i><b class="rm-unit"><span class="lf-a"></span><span class="lf-b"></span><small></small></b>';
    fx.appendChild(e); fx._lead[key] = e; e._u = e.querySelector('.rm-unit'); e._l = e.querySelector('.rm-line'); e._a = e.querySelector('.lf-a'); e._b = e.querySelector('.lf-b'); e._s = e.querySelector('small');
  }
  return e;
}
function leaderFxPlace(e, from, to, f, ico, who, label){
  if(!from || !to) return;
  const S = REALM_SIZE, x1 = (from.c + 0.5) / S * 100, y1 = (from.r + 0.5) / S * 100, dx = to.c - from.c, dy = to.r - from.r;
  e._l.style.cssText = `left:${x1}%;top:${y1}%;width:${Math.hypot(dx, dy) / S * 100}%;transform:rotate(${Math.atan2(dy, dx)}rad)`;
  e._u.style.left = ((from.c + dx * f + 0.5) / S * 100) + '%'; e._u.style.top = ((from.r + dy * f + 0.5) / S * 100) + '%';
  if(e._ia !== who){ e._ia = who; e._a.textContent = who; } if(e._ib !== ico){ e._ib = ico; e._b.textContent = ico; } if(e._st !== label){ e._st = label; e._s.textContent = label; }
}
function updateLeaderFx(fx){
  if(!state.realm) return;
  const now = Date.now(), alive = {}, cs = (typeof LEADER_VISUAL_STATES !== 'undefined') ? LEADER_VISUAL_STATES : {capture:{ico:'⛓️'}, release:{ico:'🕊️'}};
  (state.prisoners || []).forEach(p => {   // enemigo capturado → viaja a MI castillo
    if(p.phase !== 'travel') return;
    const k = 'p' + p.id; alive[k] = 1;
    const f = Math.min(1, Math.max(0, (now - p.since) / Math.max(1, p.travelEnd - p.since)));
    leaderFxPlace(leaderFxEl(fx, k, 'capture'), state.realm[p.fromIdx], state.realm[p.toIdx], f, cs.capture.ico, p.ico, '⛓️ ' + fmtTime(Math.max(0, (p.travelEnd - now) / 1000)));
  });
  const L = state.leader;
  if(L && L.status === 'captured' && L.cap && L.cap.phase === 'travel'){   // MI Líder → castillo del captor
    alive.mine = 1;
    const c = L.cap, f = Math.min(1, Math.max(0, (now - c.since) / Math.max(1, c.travelEnd - c.since)));
    leaderFxPlace(leaderFxEl(fx, 'mine', 'capture mine'), state.realm[c.fromIdx], state.realm[c.toIdx], f, cs.capture.ico, '👑', '⛓️ ' + fmtTime(Math.max(0, (c.travelEnd - now) / 1000)));
  }
  for(let i = _leaderRelFx.length - 1; i >= 0; i--){   // liberación: animación distinta (vuelve a casa)
    const r = _leaderRelFx[i], f = (performance.now() - r.start) / (LEADER_RELEASE_FX_SEC * 1000);
    if(f >= 1){ _leaderRelFx.splice(i, 1); continue; }
    const k = 'r' + r.start; alive[k] = 1;
    leaderFxPlace(leaderFxEl(fx, k, 'release'), state.realm[r.from], state.realm[r.to], f, r.ico, r.who, '🕊️ libre');
  }
  if(fx._lead) Object.keys(fx._lead).forEach(k => { if(!alive[k]){ fx._lead[k].remove(); delete fx._lead[k]; } });
}
function updateNoLeaderChip(){   // chip «Sin Líder» visible en Ciudad y Reino
  let c = document.getElementById('noLeaderChip');
  const on = !!(state.leader && state.leader.burned && state.leader.status !== 'free');
  if(!on){ if(c) c.remove(); return; }
  if(!c){ c = document.createElement('button'); c.type = 'button'; c.id = 'noLeaderChip'; c.onclick = () => (typeof openPrisonScreen === 'function' ? openPrisonScreen() : null); document.body.appendChild(c); }
  const txt = state.leader.status === 'dead' ? '☠️ Líder caído' : '🔥 Sin Líder';
  if(c.textContent !== txt) c.textContent = txt;
}

function updateRealmFx(){
  if(state.mapView !== 'realm') return;
  updateThroneTimer();
  const fx = document.getElementById('realmFx');
  if(!fx) return;
  updateLeaderFx(fx);
  const ms = ensureMarches(), alive = {};
  ms.forEach(m => {
    alive[m.id] = true;
    const from = state.realm[m.from != null ? m.from : getMyRealmIndex()], to = state.realm[m.idx];
    if(!from || !to) return;
    let e = fx._els && fx._els[m.id];
    if(!e){
      fx._els = fx._els || {};
      e = document.createElement('div');
      e.className = 'rm-march';
      const x1 = (from.c + 0.5) / REALM_SIZE * 100, y1 = (from.r + 0.5) / REALM_SIZE * 100;
      const dx = to.c - from.c, dy = to.r - from.r;
      e.innerHTML = `<i class="rm-line" style="left:${x1}%;top:${y1}%;width:${Math.hypot(dx, dy) / REALM_SIZE * 100}%;transform:rotate(${Math.atan2(dy, dx)}rad)"></i><b class="rm-unit">${m.ico || '🚩'}<small></small></b><span class="rm-gather"></span>`;
      fx.appendChild(e);
      e._u = e.querySelector('.rm-unit'); e._tag = e.querySelector('small'); e._g = e.querySelector('.rm-gather');
      fx._els[m.id] = e;
    }
    const v = marchVisual(m);
    const px = from.c + (to.c - from.c) * v.f, py = from.r + (to.r - from.r) * v.f;
    e._u.style.left = ((px + 0.5) / REALM_SIZE * 100) + '%';
    e._u.style.top = ((py + 0.5) / REALM_SIZE * 100) + '%';
    e._u.style.display = v.phase === 'gather' ? 'none' : '';
    const tag = v.phase === 'gather' ? '' : (v.phase === 'go' ? '→ ' : '↩ ') + fmtTime(v.left);
    if(e._tagTxt !== tag){ e._tagTxt = tag; e._tag.textContent = tag; }
    if(v.phase === 'gather'){
      const r = RES.find(x => x.id === m.res) || RES[0];
      const txt = `${r.ico} ${fmtNum(v.gathered)} / ${fmtNum(m.gain)}<br><small>faltan ${fmtNum(Math.max(0, m.gain - v.gathered))} · ${fmtTime(v.left)}</small>`;
      e._g.style.left = ((to.c + 0.5) / REALM_SIZE * 100) + '%';
      e._g.style.top = ((to.r + 0.5) / REALM_SIZE * 100) + '%';
      e._g.style.display = '';
      if(e._gTxt !== txt){ e._gTxt = txt; e._g.innerHTML = txt; }
    }else e._g.style.display = 'none';
  });
  if(fx._els) Object.keys(fx._els).forEach(id => { if(!alive[id]){ fx._els[id].remove(); delete fx._els[id]; } });
}

function renderLifeLayer(){
  const layer = document.getElementById('castleLifeLayer');
  if(!layer) return;
  if(state.mapView === 'realm'){
    layer.innerHTML = '';
    return;
  }
  const marchCats = ['infantry','cavalry','artillery','siege'].filter(cat => getTroopCountByCat(cat) > 0);
  const producerCount = state.grid.filter(c => c && c.bld && isResourceProducer(c.bld) && (c.lv || 0) > 0).length;
  layer.innerHTML = [
    ...WALKER_PATHS.map((_, i) => `<div class="walker" id="walker${i}">🧑‍🌾<span class="walker-tag">${T('walker_tag')}</span></div>`),
    ...marchCats.map((cat, i) => `<div class="walker march-unit" id="marchUnit${i}">${({infantry:'🗡️',cavalry:'🐎',artillery:'🎯',siege:'🧱'})[cat]}<span class="walker-tag march-badge">Patrulla</span></div>`),
    ...Array.from({length:producerCount}, (_, i) => `<div class="walker worker-unit" id="prodWorker${i}">🧑‍🌾<span class="walker-tag worker-badge">Trabajo</span></div>`)
  ].join('');
}

function placeEntityAlongPath(el, pts, timeSec, speed, phase){
  if(!el || !pts || pts.length < 2) return;
  const layer = document.getElementById('castleLifeLayer');
  const w = (layer && layer.clientWidth) || 1020;
  const h = (layer && layer.clientHeight) || 1020;
  const total = pts.length;
  const pos = (((timeSec * speed) + phase) % total + total) % total;
  const i0 = Math.floor(pos) % total;
  const i1 = (i0 + 1) % total;
  const t = pos - Math.floor(pos);
  const x = (pts[i0][0] + (pts[i1][0] - pts[i0][0]) * t) * w;
  const y = (pts[i0][1] + (pts[i1][1] - pts[i0][1]) * t) * h;
  const bob = Math.sin(timeSec * 9.5 + phase * 3) * 2.4;
  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y + bob)}px, 0)`;
  el.style.zIndex = String(10 + Math.round((y / Math.max(1, h)) * 30));
}

function updateCastleWalkers(timeSec){
  if(state.mapView === 'realm') return;
  const speedBonus = 1 + getResearchPct('log_speed') / 100;
  WALKER_PATHS.forEach((pts, idx) => {
    placeEntityAlongPath(document.getElementById('walker' + idx), pts, timeSec, (0.22 + idx * 0.05) * speedBonus, idx * 1.4);
  });

  // Tropas en marcha según categoría entrenada
  const marchCats = ['infantry','cavalry','artillery','siege'].filter(cat => getTroopCountByCat(cat) > 0);
  marchCats.forEach((cat, idx) => {
    const route = MARCH_ROUTES[idx % MARCH_ROUTES.length];
    placeEntityAlongPath(document.getElementById('marchUnit' + idx), route, timeSec, (0.28 + idx * 0.04) * speedBonus, idx * 2.1);
  });

  // Trabajadores caminando afuera entre el edificio productor y el castillo central (0.5, 0.5)
  const builtProducers = state.grid
    .map((c, idx) => ({c, idx}))
    .filter(item => item.c && item.c.bld && isResourceProducer(item.c.bld) && (item.c.lv || 0) > 0);

  builtProducers.forEach((bp, idx) => {
    const bx = (bp.c.c + 0.5) / GRID_SIZE;
    const by = (bp.c.r + 0.5) / GRID_SIZE;
    const cx = 0.5;
    const cy = 0.5;
    const midX = (bx + cx) / 2;
    const midY = by;
    const route = [[bx, by], [midX, midY], [cx, cy], [midX, midY]];
    placeEntityAlongPath(document.getElementById('prodWorker' + idx), route, timeSec, 0.34, idx * 1.7);
  });
}

function visualLoop(ts){
  requestAnimationFrame(visualLoop);
  if(document.hidden || ts - _visLast < 33) return;
  _visLast = ts;
  if(state.mapView === 'realm') updateRealmFx();
  else updateCastleWalkers(performance.now() / 1000);
  updateNoLeaderChip();
}

/* ---------- Eventos de arrastre, zoom y toques ---------- */
const vpEl = $('#viewport');
vpEl.addEventListener('pointerdown', (e) => {
  if(isTutLocked()) return;
  if(e.button && e.button !== 0) return;
  dragging = true;
  wasDragging = false;
  dragStart = {x: e.clientX - cam.x, y: e.clientY - cam.y};
});

window.addEventListener('pointermove', (e) => {
  if(!dragging) return;
  const nx = e.clientX - dragStart.x;
  const ny = e.clientY - dragStart.y;
  if(Math.hypot(nx - cam.x, ny - cam.y) > 6) wasDragging = true;
  cam.x = nx;
  cam.y = ny;
  applyCam();
});

window.addEventListener('pointerup', () => {
  dragging = false;
  setTimeout(() => { wasDragging = false; }, 40);
});

$('#centerCastleBtn').addEventListener('click', () => { centerOnCastle(); toast(('🎯 Centrado en el ' + bldName('castle'))); });
$('#realmSwitchBtn').addEventListener('click', toggleMapView);
$('#map').addEventListener('click', onRealmMapClick);   // un único listener: la casilla tocada se calcula por posición
window.addEventListener('resize', () => { applyCam(); schedulePaintFix(); });
if(window.ResizeObserver) new ResizeObserver(() => { applyCam(); schedulePaintFix(); }).observe(document.getElementById('viewport'));

vpEl.addEventListener('touchstart', (e) => {
  if(isTutLocked()) return;
  if(e.touches && e.touches.length === 2){
    dragging = false;
    wasDragging = true;
    const t0 = e.touches[0], t1 = e.touches[1];
    pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
    pinchStartZoom = userZoom;
    pinchMid = {x:(t0.clientX + t1.clientX)/2, y:(t0.clientY + t1.clientY)/2};
  }
}, {passive:true});

vpEl.addEventListener('touchmove', (e) => {
  if(e.touches && e.touches.length === 2){
    e.preventDefault();
    const t0 = e.touches[0], t1 = e.touches[1];
    const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
    const midX = (t0.clientX + t1.clientX)/2;
    const midY = (t0.clientY + t1.clientY)/2;
    setZoomFactor(pinchStartZoom * (dist / pinchStartDist), midX, midY);
  }
}, {passive:false});

vpEl.addEventListener('touchend', (e) => {
  if(!e.touches || e.touches.length < 2){
    pinchStartDist = 0;
    schedulePaintFix();
  }
}, {passive:true});

const _zIn = document.getElementById('zoomInBtn');
const _zOut = document.getElementById('zoomOutBtn');
const _zRst = document.getElementById('zoomResetBtn');
if(_zIn) _zIn.addEventListener('click', () => setZoomFactor(userZoom * 1.2, window.innerWidth/2, window.innerHeight/2));
if(_zOut) _zOut.addEventListener('click', () => setZoomFactor(userZoom / 1.2, window.innerWidth/2, window.innerHeight/2));
if(_zRst) _zRst.addEventListener('click', () => { userZoom = 1; centerOnCastle(); });

requestAnimationFrame(visualLoop);

/* ┌─ GUÍA · Hooks visuales (Energía)
   │ QUÉ ES:       Suscripción a GameHooks: refresca el chip ⚡ (visible en Ciudad y Reino) cuando cambia la energía.
   │ ✏️ EDITAR:     Aquí se enganchan sprites/.glb: GameHooks.on('onBasicAttack' | 'onUltimateAim' | 'onUltimateCast' | 'onAdventureStepMove', fn).
   │ ⛔ NO TOCAR:   El nombre de los eventos (los emite game.js).
   └────────────────────────────────────────────────────────── */
if(typeof GameHooks !== 'undefined'){
  GameHooks.on('onEnergyChange', () => { const el = document.getElementById('topEnergy'); if(el && typeof energyMax === 'function') el.textContent = getEnergy() + '/' + energyMax(); });
}
