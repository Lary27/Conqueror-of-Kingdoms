/* ┌─ GUÍA · world3d.js (M3D-1 a M3D-3) — mundo 3D de la ciudad, AISLADO del juego
   │ QUÉ ES:       Módulo ES (se carga con <script type="module">) que dibuja el castillo en 3D (Three.js + GLB) dentro de #viewport,
   │               encima del mapa 2D. Expone window.World3D = {supported, show, hide, toggle, isOn}.
   │               M3D-1 = modo de prueba con el castillo. M3D-2 = cámara y gestos: 1 dedo/arrastre DESPLAZA el mapa (4 direcciones, nunca gira), 2 dedos (pellizco) o rueda = zoom.
   │               M3D-3 = terreno ampliado: cuadrícula lógica N×N (51×51, confirmada por el dueño), celdas de 6 unidades, caminos, muralla provisional con puerta,
   │               zona exterior con árboles y resalte de la celda tocada. Los datos del juego NO se tocan: la correspondencia con el índice antiguo (15×15) es solo de lectura.
   │               M3D-4.3 = el castillo 3D es UNA sola instancia ligada al castillo real de la partida (celda bld:'castle' de state.grid, leída en el momento; no guarda estado propio).
   │               M3D-4.4 = el 3D conoce el nivel REAL del castillo (getCastleLv) y su etapa visual (solo dato: el modelo sigue siendo el GLB único de prueba; las 6 etapas son M3D-5).
   │ ACTIVAR:      Añade ?m3d=1 a la dirección del juego (o en la consola: localStorage.setItem('cok-m3d','1')). Sin eso este archivo
   │               no descarga Three.js, no crea botones y el juego se ve exactamente igual que antes.
   │ SEGURIDAD:    Si WebGL no existe, el GLB no descarga o el contexto WebGL se pierde, se vuelve solo al mapa 2D (#world).
   │ ✏️ EDITAR:     W3D_CFG (rutas, tamaño de celda y de cuadrícula, muralla, cámara). La ruta del GLB se cambia SOLO aquí.
   │ CUADRÍCULA:   N (impar), CELL, wallHalf y plazaHalf mandan todo el trazado; cambiar uno ajusta terreno, muralla, caminos y límites de cámara sin tocar más código.
   │ ⛔ NO TOCAR:   Los ids #viewport y #world (son del juego). No lee ni escribe state, localStorage de la partida ni Supabase.
   │ CRÉDITO:      El modelo del castillo es de Sloyd (autor anónimo, CC BY 4.0): ver CREDITOS_MODELOS_3D.md.
   │ NOTA:         Nunca escribir la secuencia de cierre de comentario dentro de este bloque.
   └────────────────────────────────────────────────────────── */

const W3D_CFG = {
  castleGlb: 'assets/buildings/castle.glb',   // ✏️ ruta del modelo del castillo (etapa 1 por ahora)
  three: './vendor/three/three.module.min.js',  // Three.js r160 fijo, copiado en el repositorio (sin CDN)
  loader: './vendor/three/GLTFLoader.js',
  CELL: 6,                    // unidades del mundo por celda lógica (M3D-3: antes 4; celdas un 50 % mayores)
  N: 51,                      // ✏️ celdas por lado de la cuadrícula lógica NUEVA (impar). CONFIRMADO por el dueño: 51×51 (2.601 celdas)
  LEGACY_N: 15,               // cuadrícula antigua del juego (idx = r*15 + c). Solo lectura: no se migra nada en M3D-3
  castleCells: 3,             // el castillo ocupa 3×3 celdas (centro de la cuadrícula)
  castleFill: 0.9,            // el modelo ocupa como máximo el 90 % de su huella lógica
  wallHalf: 20,               // la muralla es el anillo a ±20 celdas del centro (puerta al sur); el interior es de 39×39
  plazaHalf: 2,               // anillo-plaza alrededor del castillo a ±2 celdas (camino)
  innerRoad: 19,              // camino perimetral: anillo a ±19 celdas (pegado a la cara interior de la muralla); la avenida este-oeste va de la plaza a este anillo
  outerTrees: 520,            // árboles decorativos FUERA de la cuadrícula (nunca sobre celdas construibles)
  camPitchDeg: 55,            // inclinación de la cámara (fija)
  camFov: 35,                 // campo de visión vertical
  camDistance: 105,           // distancia inicial de la cámara al punto de mira (castillo, plaza y primeras celdas libres a la vista en vertical)
  camMinDist: 28,             // zoom máximo (más cerca)
  camMaxDist: 480,            // zoom mínimo (más lejos: se ve cerca de la mitad de la ciudad de un vistazo)
  panMargin: -12,            // margen del punto de mira respecto al borde de la cuadrícula (unidades); negativo = se queda dentro (−12 = 2 celdas)
  tapPx: 6,                   // movimiento máximo (px) para que un toque cuente como toque y no como arrastre
  flagKey: 'cok-m3d'          // interruptor de prueba (fuera de la partida guardada)
};

(function(){
  'use strict';
  /* ───────── Contrato de la cuadrícula (M3D-3). Funciones puras: no necesitan Three.js ni el juego ─────────
     Origen (0,0,0) = centro de la celda central (r=c=MID). x = (c−MID)·CELL, z = (r−MID)·CELL (fila 0 = norte = −z). Y arriba.
     idx NUEVO  = r·N + c.   idx ANTIGUO (el que usa hoy el juego y el servidor) = r'·15 + c' con r = r' + OFF, c = c' + OFF.
     La migración real de datos NO se hace aquí: es un bloque técnico coordinado (ver ESTADO_MUNDO_3D.md, plan de migración). */
  const NN = W3D_CFG.N, LN = W3D_CFG.LEGACY_N, MID = (NN - 1) / 2, OFF = (NN - LN) / 2;
  function cellType(r, c){
    if(!(r >= 0 && c >= 0 && r < NN && c < NN) || r !== Math.floor(r) || c !== Math.floor(c)) return 'void';
    const dr = r - MID, dc = c - MID, ring = Math.max(Math.abs(dr), Math.abs(dc)), wh = W3D_CFG.wallHalf, ph = W3D_CFG.plazaHalf;
    if(ring <= (W3D_CFG.castleCells - 1) / 2) return 'castle';
    if(ring === wh) return (dr === wh && dc === 0) ? 'gate' : 'wall';
    if(dc === 0 && dr > ph) return 'road';                 // avenida norte-sur hacia el sur: de la plaza, por la puerta, y sigue por fuera
    if(ring > wh) return 'outside';
    if(dr === 0 && ring > ph) return 'road';               // avenida este-oeste (dentro de la muralla)
    if(ring === W3D_CFG.innerRoad) return 'road';          // camino perimetral junto a la cara interior de la muralla
    if(ring === ph) return 'road';                         // anillo-plaza alrededor del castillo
    return 'free';
  }
  const isBuildable = (r, c) => cellType(r, c) === 'free';
  const cellCenter = (r, c) => ({x: (c - MID) * W3D_CFG.CELL, z: (r - MID) * W3D_CFG.CELL});
  const gridToLegacy = (r, c) => { const rr = r - OFF, cc = c - OFF; return (rr >= 0 && cc >= 0 && rr < LN && cc < LN) ? rr * LN + cc : -1; };
  const legacyToGrid = idx => { const rr = Math.floor(idx / LN), cc = idx % LN; if(!(idx >= 0 && idx < LN * LN)) return null; const r = rr + OFF, c = cc + OFF; return {r, c, gidx: r * NN + c}; };
  const panLim = () => NN * W3D_CFG.CELL / 2 + W3D_CFG.panMargin;

  let T = null;                 // módulo THREE (carga diferida)
  let on = false, loadPromise = null, failed = false, bindTimer = 0, lvTimer = 0, lvShown = 0, lvWarned = false;
  let renderer = null, scene = null, camera = null, castle = null, ro = null, marker = null;
  let view = {x: 0, z: 0, d: W3D_CFG.camDistance};   // punto de mira sobre el terreno y distancia (la orientación NO cambia nunca)
  let rafId = 0;
  const ptrs = new Map();       // punteros activos del canvas
  let gesture = null;           // {mode:'pan'|'pinch', ...}
  let overlay = null, btn = null;

  function flagOn(){
    try{ if(/[?&]m3d=1(&|$)/.test(location.search)) return true; }catch(_){}
    try{ return localStorage.getItem(W3D_CFG.flagKey) === '1'; }catch(_){ return false; }
  }
  function supported(){
    try{
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    }catch(_){ return false; }
  }
  const vp = () => document.getElementById('viewport');
  const w2d = () => document.getElementById('world');
  function say(msg){ try{ if(typeof toast === 'function') toast(msg); }catch(_){} }

  function setOverlay(text){
    const host = vp(); if(!host) return;
    if(!text){ if(overlay){ overlay.remove(); overlay = null; } return; }
    if(!overlay){
      overlay = document.createElement('div');
      overlay.id = 'world3dMsg';
      overlay.style.cssText = 'position:absolute;inset:0;z-index:7;display:flex;align-items:center;justify-content:center;pointer-events:none;color:#fff3c4;font:600 14px system-ui,sans-serif;text-shadow:0 1px 4px #000;background:rgba(10,18,34,.55)';
      host.appendChild(overlay);
    }
    overlay.textContent = text;
  }

  function sizeRenderer(){
    const host = vp(); if(!host || !renderer) return;
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }
  function draw(){ if(on && renderer && scene && camera) renderer.render(scene, camera); }
  function requestDraw(){ if(rafId) return; rafId = requestAnimationFrame(() => { rafId = 0; draw(); }); }   // dibuja solo cuando algo cambia (ahorra batería)

  /* Cámara: orientación FIJA (de frente, inclinación constante); solo cambian el punto de mira y la distancia */
  function placeCamera(){
    const lim = panLim();
    view.x = Math.max(-lim, Math.min(lim, view.x));
    view.z = Math.max(-lim, Math.min(lim, view.z));
    view.d = Math.max(W3D_CFG.camMinDist, Math.min(W3D_CFG.camMaxDist, view.d));
    const pitch = W3D_CFG.camPitchDeg * Math.PI / 180;
    camera.position.set(view.x, Math.sin(pitch) * view.d, view.z + Math.cos(pitch) * view.d);
    camera.lookAt(view.x, 0, view.z);
    camera.updateMatrixWorld(true);
    requestDraw();
  }
  function centerView(){ view.x = 0; view.z = 0; view.d = W3D_CFG.camDistance; if(marker) marker.visible = false; if(camera) placeCamera(); }

  /* Punto del terreno (plano y=0) bajo una posición de pantalla; null si el rayo no toca el suelo */
  function groundAt(clientX, clientY){
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = new T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const rc = new T.Raycaster(); rc.setFromCamera(ndc, camera);
    const hit = new T.Vector3();
    return rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), hit) ? hit : null;
  }
  function cellOf(p){   // celda lógica (cuadrícula NUEVA) bajo un punto del terreno; idx = índice ANTIGUO (−1 si cae fuera de la zona antigua) para seguir siendo compatible con los datos
    const r = Math.round(p.z / W3D_CFG.CELL) + MID, c = Math.round(p.x / W3D_CFG.CELL) + MID, type = cellType(r, c);
    return {r, c, gidx: type === 'void' ? -1 : r * NN + c, idx: type === 'void' ? -1 : gridToLegacy(r, c), type, buildable: type === 'free'};
  }

  function tutBlocked(){ try{ return typeof isTutLocked === 'function' && isTutLocked(); }catch(_){ return false; } }
  function dist2(a, b){ return Math.hypot(a.x - b.x, a.y - b.y); }

  function onDown(e){
    if(tutBlocked() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
    try{ renderer.domElement.setPointerCapture(e.pointerId); }catch(_){}
    startGesture(e);
  }
  function startGesture(e){
    const list = [...ptrs.values()];
    if(list.length >= 2){
      gesture = {mode: 'pinch', d0: Math.max(1, dist2(list[0], list[1])), view0: view.d, moved: true};
    }else if(list.length === 1){
      const afterPinch = !!(gesture && gesture.mode === 'pinch');   // el dedo que queda tras un pellizco nunca cuenta como toque
      gesture = {mode: 'pan', sx: list[0].x, sy: list[0].y, moved: afterPinch, anchor: groundAt(list[0].x, list[0].y)};
    }
  }
  function onMove(e){
    const p = ptrs.get(e.pointerId); if(!p || !gesture) return;
    p.x = e.clientX; p.y = e.clientY;
    if(gesture.mode === 'pinch' && ptrs.size >= 2){
      const l = [...ptrs.values()];
      view.d = gesture.view0 * (gesture.d0 / Math.max(1, dist2(l[0], l[1])));   // dedos se separan → se acerca
      placeCamera();
    }else if(gesture.mode === 'pan' && ptrs.size === 1){
      if(!gesture.moved && Math.hypot(p.x - gesture.sx, p.y - gesture.sy) <= W3D_CFG.tapPx) return;
      gesture.moved = true;
      const hit = groundAt(p.x, p.y);
      if(hit && gesture.anchor){            // el punto agarrado sigue al dedo: el mapa se mueve hacia donde deslizas
        view.x += gesture.anchor.x - hit.x;
        view.z += gesture.anchor.z - hit.z;
        placeCamera();
        gesture.anchor = groundAt(p.x, p.y) || gesture.anchor;   // recalcula tras el límite para no acumular error
      }
    }
  }
  function onUp(e){
    const wasPan = gesture && gesture.mode === 'pan' && !gesture.moved;
    const p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    try{ renderer.domElement.releasePointerCapture(e.pointerId); }catch(_){}
    if(wasPan && p && e.type === 'pointerup'){   // toque corto: dice qué celda se tocó (en M3D-4/6 se conectará con onPlotClick)
      const g = groundAt(p.x, p.y);
      if(g){ const ce = cellOf(g); markCell(ce); window.dispatchEvent(new CustomEvent('world3d:tap', {detail: {x: g.x, z: g.z, ...ce}})); }
    }
    if(ptrs.size === 0) gesture = null;
    else startGesture(e);                      // queda 1 dedo: sigue desplazando desde donde está, sin saltos
  }
  function onWheel(e){
    if(tutBlocked()) return;
    e.preventDefault();
    view.d *= (e.deltaY < 0 ? 1 / 1.1 : 1.1);
    placeCamera();
  }

  /* ───────── Terreno (M3D-3) ───────── */
  const GROUND_COLORS = {   // ✏️ colores por tipo de celda
    free: ['#86bd78', '#7db56f'], road: ['#cdb88e', '#c4af85'], castle: ['#b9b3a2', '#b9b3a2'],
    wall: ['#8f8f8f', '#8f8f8f'], gate: ['#cdb88e', '#cdb88e'], outside: ['#6aa35f', '#649c5a']
  };
  function makeGroundTexture(){
    const PX = 24, size = NN * PX, cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    for(let r = 0; r < NN; r++) for(let c = 0; c < NN; c++){
      const t = cellType(r, c); g.fillStyle = GROUND_COLORS[t][(r + c) & 1]; g.fillRect(c * PX, r * PX, PX, PX);
    }
    g.lineWidth = 1.5;                                          // cuadrícula visible solo donde se puede construir
    for(let r = 0; r < NN; r++) for(let c = 0; c < NN; c++){
      if(cellType(r, c) !== 'free') continue;
      g.strokeStyle = 'rgba(255,255,255,.28)'; g.strokeRect(c * PX + .75, r * PX + .75, PX - 1.5, PX - 1.5);
    }
    g.lineWidth = 6; g.strokeStyle = 'rgba(40,70,35,.55)'; g.strokeRect(3, 3, size - 6, size - 6);   // límite del terreno
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  function rng(seed){ return function(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function buildTerrain(){
    const C = W3D_CFG.CELL, size = NN * C, half = size / 2;
    // Tierra exterior (decorativa, no construible) y suelo de la cuadrícula
    const outer = new T.Mesh(new T.PlaneGeometry(2400, 2400), new T.MeshLambertMaterial({color: 0x5b9654}));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.06; scene.add(outer);
    const ground = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshLambertMaterial({map: makeGroundTexture()}));
    ground.rotation.x = -Math.PI / 2; scene.add(ground);

    // Muralla PROVISIONAL (sin GLB de muralla todavía): anillo de bloques con la puerta al sur. M3D-4 comprobará que no atraviesa el castillo.
    const wallMat = new T.MeshLambertMaterial({color: 0x9a9690}), towerMat = new T.MeshLambertMaterial({color: 0x86827c});
    const wh = W3D_CFG.wallHalf, H = 2.8, TH = 4.4, THK = 0.42;
    const walls = [], towers = [];
    for(let r = 0; r < NN; r++) for(let c = 0; c < NN; c++){
      const t = cellType(r, c); if(t !== 'wall') continue;
      const dr = r - MID, dc = c - MID, corner = Math.abs(dr) === wh && Math.abs(dc) === wh, gateFlank = dr === wh && Math.abs(dc) === 1;
      const p = cellCenter(r, c);
      if(corner || gateFlank) towers.push(p);
      else walls.push({p, sx: Math.abs(dr) === wh ? 1 : THK, sz: Math.abs(dr) === wh ? THK : 1});
    }
    const wm = new T.InstancedMesh(new T.BoxGeometry(C, H, C), wallMat, walls.length), m4 = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3();
    walls.forEach((w, i) => { m4.compose(ps.set(w.p.x, H / 2, w.p.z), q, sc.set(w.sx, 1, w.sz)); wm.setMatrixAt(i, m4); });
    const tm = new T.InstancedMesh(new T.BoxGeometry(C * 0.78, TH, C * 0.78), towerMat, towers.length);
    towers.forEach((w, i) => { m4.compose(ps.set(w.x, TH / 2, w.z), q, sc.set(1, 1, 1)); tm.setMatrixAt(i, m4); });
    scene.add(wm, tm);

    // Árboles decorativos SOLO fuera de la cuadrícula y fuera de la avenida (nunca tapan celdas construibles)
    const rnd = rng(20261204), trunkM = new T.InstancedMesh(new T.CylinderGeometry(0.3, 0.4, 1.6, 5), new T.MeshLambertMaterial({color: 0x6b4a2b}), W3D_CFG.outerTrees),
      crownM = new T.InstancedMesh(new T.ConeGeometry(2.3, 7, 6), new T.MeshLambertMaterial({color: 0xffffff}), W3D_CFG.outerTrees), col = new T.Color();
    let n = 0, guard = 0;
    while(n < W3D_CFG.outerTrees && guard++ < 20000){
      const x = (rnd() * 2 - 1) * (half + 150), z = (rnd() * 2 - 1) * (half + 150);
      if(Math.abs(x) <= half + 4 && Math.abs(z) <= half + 4) continue;           // dentro/borde de la cuadrícula
      if(Math.abs(x) < C * 1.3 && z > 0) continue;                               // corredor de la avenida sur
      const k = 0.8 + rnd() * 0.7;
      m4.compose(ps.set(x, 0.8 * k, z), q, sc.set(k, k, k)); trunkM.setMatrixAt(n, m4);
      m4.compose(ps.set(x, 5 * k, z), q, sc.set(k, k, k)); crownM.setMatrixAt(n, m4);
      crownM.setColorAt(n, col.setHSL(0.30 + rnd() * 0.05, 0.45, 0.24 + rnd() * 0.08));
      n++;
    }
    trunkM.count = crownM.count = n;
    scene.add(trunkM, crownM);

    // Resalte de la celda tocada (verde = construible, rojo = no)
    marker = new T.Mesh(new T.PlaneGeometry(C * 0.96, C * 0.96), new T.MeshBasicMaterial({color: 0x44dd66, transparent: true, opacity: 0.5, depthWrite: false}));
    marker.rotation.x = -Math.PI / 2; marker.position.y = 0.08; marker.visible = false; scene.add(marker);
  }
  function markCell(ce){
    if(!marker) return;
    if(ce.type === 'void'){ marker.visible = false; requestDraw(); return; }
    const p = cellCenter(ce.r, ce.c);
    marker.position.set(p.x, 0.08, p.z);
    marker.material.color.setHex(ce.buildable ? 0x44dd66 : 0xe0483c);
    marker.visible = true; requestDraw();
  }

  function buildScene(){
    scene = new T.Scene();
    scene.background = new T.Color(0xa9cfa2);
    scene.fog = new T.Fog(0xa9cfa2, 700, 1700);                 // difumina el borde lejano de la tierra exterior (suave: con zoom 480 no tapa la ciudad)
    const half = new T.HemisphereLight(0xffffff, 0x4a6b3a, 1.0);
    const sun = new T.DirectionalLight(0xfff1d0, 1.6);
    sun.position.set(-18, 36, 22);
    scene.add(half, sun);
    camera = new T.PerspectiveCamera(W3D_CFG.camFov, 1, 1, 2600);
    buildTerrain();
    view = {x: 0, z: 0, d: W3D_CFG.camDistance};
    placeCamera();                       // de frente: la cámara mira hacia −z (norte)
  }

  /* Normaliza el GLB: base apoyada en y=0, centrado en X/Z y escala para que la huella ≤ 90 % de 3×3 celdas */
  function normalizeModel(root){
    const box = new T.Box3().setFromObject(root);
    const size = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3());
    const target = W3D_CFG.castleCells * W3D_CFG.CELL * W3D_CFG.castleFill;
    const k = target / Math.max(size.x, size.z, 1e-6);
    const holder = new T.Group();
    root.position.set(-ctr.x, -box.min.y, -ctr.z);
    holder.add(root);
    holder.scale.setScalar(k);
    return holder;
  }

  /* M3D-4.2 · Anclaje fijo: el castillo cuelga de la ESCENA (no de la cámara) y su posición sale de la celda central reservada
     por el mismo helper `cellCenter` que usa el resto del terreno. Y=0 (base en el suelo, lo garantiza normalizeModel).
     Pan, zoom, resize y centerView() solo mueven la cámara: nunca tocan esta posición. */
  function anchorCastle(obj){
    const p = cellCenter(MID, MID);
    obj.name = 'castle';
    obj.position.set(p.x, 0, p.z);
    obj.updateMatrixWorld(true);
    return obj;
  }
  /* Solo lectura: dónde está el castillo (mundo, celda lógica y huella). null si aún no se cargó. */
  function castleInfo(){
    if(!castle) return null;
    castle.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(castle), pos = castle.getWorldPosition(new T.Vector3());
    return {x: pos.x, y: pos.y, z: pos.z, r: Math.round(pos.z / W3D_CFG.CELL) + MID, c: Math.round(pos.x / W3D_CFG.CELL) + MID,
      min: b.min.toArray(), max: b.max.toArray(), parentIsScene: castle.parent === scene};
  }

  /* M3D-4.3 · Identidad real del castillo. La verdad es la celda `bld:'castle'` de state.grid (idx ANTIGUO, hoy 112). Se lee SIEMPRE en el momento
     (state es una variable global del juego que puede reasignarse): aquí no se guarda ninguna referencia a celdas ni se crea estado persistente. */
  function castleIdentity(){
    try{
      if(typeof state === 'undefined' || !state || !Array.isArray(state.grid)) return null;      // la partida aún no está lista
      const i = state.grid.findIndex(x => x && x.bld === 'castle');
      if(i < 0) return null;
      const g = legacyToGrid(i);
      return {idx: i, grid: g, contractOk: !!(g && g.r === MID && g.c === MID)};
    }catch(_){ return null; }
  }
  function castleCount(){ let n = 0; if(scene) scene.traverse(o => { if(o.userData && o.userData.isCastle) n++; }); return n; }
  /* Vincula la instancia visual con el castillo real (solo marca userData; NO mueve nada: la posición es contractual, M3D-4.2). Devuelve true si ya está ligada. */
  function bindCastle(){
    if(!castle) return false;
    const id = castleIdentity(), u = castle.userData;
    u.isCastle = true; u.bld = 'castle';
    u.legacyIdx = gridToLegacy(MID, MID);                 // idx antiguo de la celda central reservada (112)
    u.bound = !!id; u.idx = id ? id.idx : null;
    if(id && !id.contractOk) console.warn('[World3D] el castillo de la partida (idx ' + id.idx + ') no está en la celda central reservada; el 3D lo mantiene en el centro');
    return u.bound;
  }
  /* Si la partida aún no estaba lista al abrir el 3D, espera (máx. ~30 s) y vincula sin crear otro castillo. */
  function watchBind(){
    if(bindTimer || !castle || bindCastle()) return;
    let tries = 0;
    bindTimer = setInterval(() => { if(bindCastle() || ++tries >= 60){ clearInterval(bindTimer); bindTimer = 0; } }, 500);
  }
  /* M3D-4.4 · Nivel real. La verdad es getCastleLv() del juego (lee la celda bld:'castle'); aquí NO se duplica esa lógica ni se guarda como verdad.
     Valor inválido o ausente → se conserva el último nivel válido (o 1) y se avisa UNA vez en consola (no fatal). */
  const stageOf = lv => lv >= 25 ? 6 : lv >= 20 ? 5 : lv >= 15 ? 4 : lv >= 10 ? 3 : lv >= 5 ? 2 : 1;   // niveles 1–4, 5–9, 10–14, 15–19, 20–24, 25 (función pura; el modelo por etapa llega en M3D-5)
  function castleLevel(){
    let raw = null, max = 25;
    try{ if(typeof CONFIG !== 'undefined' && CONFIG && Number.isFinite(CONFIG.maxCastleLv)) max = CONFIG.maxCastleLv; }catch(_){}
    try{ if(typeof getCastleLv === 'function') raw = getCastleLv(); }catch(_){ raw = null; }
    if(Number.isInteger(raw) && raw >= 1 && raw <= max){ lvWarned = false; return {lv: raw, valid: true}; }
    if(!lvWarned){ lvWarned = true; console.warn('[World3D] nivel del castillo no válido (' + raw + '); se conserva el último válido'); }
    return {lv: lvShown || 1, valid: false};
  }
  /* Lee el nivel real y, si cambió, actualiza el dato visual y avisa con el evento `world3d:castlelevel` ({lv, stage, prev}). Devuelve el nivel mostrado. */
  function refreshCastle(){
    if(!castle) return 0;
    const {lv} = castleLevel(), prev = lvShown;
    castle.userData.lv = lv; castle.userData.stage = stageOf(lv);
    if(lv !== prev){ lvShown = lv; window.dispatchEvent(new CustomEvent('world3d:castlelevel', {detail: {lv, stage: stageOf(lv), prev}})); }
    return lv;
  }
  /* game.js no emite un evento de «nivel del castillo cambió»: mientras el 3D está visible se consulta cada segundo (solo lee un número; no dibuja). */
  function startLvWatch(){ if(!lvTimer) lvTimer = setInterval(refreshCastle, 1000); }
  function stopLvWatch(){ if(lvTimer){ clearInterval(lvTimer); lvTimer = 0; } }

  /* Solo lectura y siempre fresco: ¿existe el castillo 3D?, ¿cuántas instancias hay?, ¿está ligado al castillo real? */
  function castleStatus(){
    const id = castleIdentity();
    return {present: !!castle, instances: castleCount(), bound: !!(castle && castle.userData.bound), idx: id ? id.idx : null, legacyIdx: gridToLegacy(MID, MID),
      gidx: MID * NN + MID, r: MID, c: MID, contractOk: id ? id.contractOk : null, stateReady: !!id,
      ...(() => { const q = castleLevel(); return {lv: q.lv, lvValid: q.valid, stage: stageOf(q.lv), lvShown, modelStage: 1}; })()};   // modelStage 1 = el único GLB (modelo de prueba base)
  }

  /* Una sola carga aunque show() se llame varias veces a la vez: todos esperan la misma promesa (sin peticiones ni castillos duplicados). */
  function ensureLoaded(){
    if(castle) return Promise.resolve(true);
    if(failed) return Promise.resolve(false);
    if(!loadPromise) loadPromise = loadOnce().finally(() => { loadPromise = null; });
    return loadPromise;
  }
  async function loadOnce(){
    try{
      T = await import(W3D_CFG.three);
      const { GLTFLoader } = await import(W3D_CFG.loader);
      renderer = new T.WebGLRenderer({antialias: true, alpha: false, powerPreference: 'high-performance'});
      renderer.outputColorSpace = T.SRGBColorSpace;
      const cv = renderer.domElement;
      cv.id = 'world3dCanvas';
      cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:6;touch-action:none;display:block';
      // Gestos del 3D. Se detiene la propagación para que NO muevan la cámara del mapa 2D que está oculta debajo.
      cv.addEventListener('pointerdown', e => { e.stopPropagation(); onDown(e); });
      cv.addEventListener('pointermove', e => { e.stopPropagation(); onMove(e); });
      cv.addEventListener('pointerup', e => { e.stopPropagation(); onUp(e); });
      cv.addEventListener('pointercancel', e => { e.stopPropagation(); onUp(e); });
      cv.addEventListener('touchstart', e => e.stopPropagation(), {passive: true});
      cv.addEventListener('touchmove', e => { e.stopPropagation(); e.preventDefault(); }, {passive: false});
      cv.addEventListener('wheel', e => { e.stopPropagation(); onWheel(e); }, {passive: false});
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('Se perdió el contexto 3D'); });
      buildScene();
      const gltf = await new GLTFLoader().loadAsync(W3D_CFG.castleGlb);
      const inst = anchorCastle(normalizeModel(gltf.scene));
      inst.userData.isCastle = true;
      scene.children.filter(o => o.userData && o.userData.isCastle).forEach(o => scene.remove(o));   // nunca dos castillos en la escena
      castle = inst;
      scene.add(castle);
      bindCastle(); refreshCastle();
      vp().appendChild(cv);
      return true;
    }catch(err){
      failed = true;
      console.warn('[World3D] no se pudo iniciar:', err);
      return false;
    }
  }

  function fail(msg){
    console.warn('[World3D]', msg);
    failed = true;
    hide();
    say('⚠️ Modo 3D no disponible: se usa el mapa normal');
  }

  async function show(){
    if(on) return true;
    if(!supported()){ say('⚠️ Tu navegador no admite 3D'); return false; }
    const host = vp(), w = w2d(); if(!host || !w) return false;
    setOverlay('Cargando 3D…');
    const ok = await ensureLoaded();
    setOverlay(null);
    if(!ok){ say('⚠️ No se pudo cargar el 3D: se usa el mapa normal'); return false; }
    on = true;
    ptrs.clear(); gesture = null; centerView();
    w.style.visibility = 'hidden';            // el mapa 2D sigue existiendo, solo se oculta
    renderer.domElement.style.display = 'block';
    if(window.ResizeObserver && !ro){ ro = new ResizeObserver(sizeRenderer); ro.observe(host); }
    sizeRenderer();
    updateBtn();
    watchBind();                              // M3D-4.3: liga el castillo 3D a la partida (espera si aún no está lista)
    refreshCastle(); startLvWatch();          // M3D-4.4: nivel real al abrir y mientras está visible
    return true;
  }

  function hide(){
    on = false; ptrs.clear(); gesture = null; stopLvWatch();
    const w = w2d(); if(w) w.style.visibility = '';
    if(renderer) renderer.domElement.style.display = 'none';
    setOverlay(null);
    updateBtn();
  }

  function toggle(){ return on ? (hide(), false) : show(); }

  function updateBtn(){ if(btn) btn.textContent = on ? '🗺️ 2D' : '🧊 3D'; }
  function makeTestButton(){
    if(btn || !document.body) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'world3dToggle';
    btn.style.cssText = 'position:fixed;left:8px;top:calc(env(safe-area-inset-top,0px) + 120px);z-index:60;padding:8px 12px;border-radius:12px;border:1px solid #e6c36a;background:rgba(12,22,44,.9);color:#ffe9a8;font:700 13px system-ui,sans-serif';
    btn.addEventListener('click', toggle);
    document.body.appendChild(btn);
    updateBtn();
  }

  window.World3D = { supported, show, hide, toggle, isOn: () => on, cfg: W3D_CFG, center: centerView,
    layout: {N: NN, CELL: W3D_CFG.CELL, MID, OFF, cellType, isBuildable, cellCenter, gridToLegacy, legacyToGrid},   // contrato de la cuadrícula (solo lectura)
    castleInfo,   // M3D-4.2: posición/huella del castillo en el mundo (solo lectura)
    refresh: refreshCastle,   // M3D-4.4: fuerza la lectura del nivel real (devuelve el nivel mostrado)
    castle: castleStatus,   // M3D-4.3: identidad del castillo 3D (instancias, ligado a la partida, idx real) · solo lectura
    info: () => { const o = {counts: {}}; for(let r = 0; r < NN; r++) for(let c = 0; c < NN; c++){ const t = cellType(r, c); o.counts[t] = (o.counts[t] || 0) + 1; }
      if(renderer){ o.triangles = renderer.info.render.triangles; o.calls = renderer.info.render.calls; o.textures = renderer.info.memory.textures; } return o; },
    project: (x, z, y = 0) => { if(!camera || !renderer) return null; const v = new T.Vector3(x, y, z).project(camera), r = renderer.domElement.getBoundingClientRect();   // punto del mundo → píxeles de pantalla (para etiquetas HTML en M3D-4/6)
      return {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, visible: v.z < 1}; },
    getView: () => ({x: view.x, z: view.z, d: view.d, cam: camera ? camera.position.toArray() : null, dir: camera ? camera.getWorldDirection(new T.Vector3()).toArray() : null}) };

  if(flagOn()){
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', makeTestButton);
    else makeTestButton();
  }
})();
