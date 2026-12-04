/* ┌─ GUÍA · world3d.js (M3D-1) — mundo 3D de la ciudad, AISLADO del juego
   │ QUÉ ES:       Módulo ES (se carga con <script type="module">) que dibuja el castillo en 3D (Three.js + GLB) dentro de #viewport,
   │               encima del mapa 2D. Expone window.World3D = {supported, show, hide, toggle, isOn}.
   │               M3D-1 = modo de prueba con el castillo. M3D-2 = cámara y gestos: 1 dedo/arrastre DESPLAZA el mapa (4 direcciones, nunca gira), 2 dedos (pellizco) o rueda = zoom.
   │ ACTIVAR:      Añade ?m3d=1 a la dirección del juego (o en la consola: localStorage.setItem('cok-m3d','1')). Sin eso este archivo
   │               no descarga Three.js, no crea botones y el juego se ve exactamente igual que antes.
   │ SEGURIDAD:    Si WebGL no existe, el GLB no descarga o el contexto WebGL se pierde, se vuelve solo al mapa 2D (#world).
   │ ✏️ EDITAR:     W3D_CFG (rutas, tamaño de celda, cámara). La ruta del GLB se cambia SOLO aquí.
   │ ⛔ NO TOCAR:   Los ids #viewport y #world (son del juego). No lee ni escribe state, localStorage de la partida ni Supabase.
   │ CRÉDITO:      El modelo del castillo es de Sloyd (autor anónimo, CC BY 4.0): ver CREDITOS_MODELOS_3D.md.
   │ NOTA:         Nunca escribir la secuencia de cierre de comentario dentro de este bloque.
   └────────────────────────────────────────────────────────── */

const W3D_CFG = {
  castleGlb: 'assets/buildings/castle.glb',   // ✏️ ruta del modelo del castillo (etapa 1 por ahora)
  three: './vendor/three/three.module.min.js',  // Three.js r160 fijo, copiado en el repositorio (sin CDN)
  loader: './vendor/three/GLTFLoader.js',
  CELL: 4,                    // unidades del mundo por celda lógica (contrato M3D-0 §5)
  castleCells: 3,             // el castillo ocupa 3×3 celdas
  castleFill: 0.9,            // el modelo ocupa como máximo el 90 % de su huella lógica
  camPitchDeg: 55,            // inclinación de la cámara (fija)
  camFov: 35,                 // campo de visión vertical
  camDistance: 42,            // distancia inicial de la cámara al punto de mira
  camMinDist: 18,             // zoom máximo (más cerca)
  camMaxDist: 80,             // zoom mínimo (más lejos)
  panLimit: 30,               // el punto de mira no sale de ±30 unidades (M3D-3 lo ajustará al terreno real)
  tapPx: 6,                   // movimiento máximo (px) para que un toque cuente como toque y no como arrastre
  flagKey: 'cok-m3d'          // interruptor de prueba (fuera de la partida guardada)
};

(function(){
  'use strict';
  let T = null;                 // módulo THREE (carga diferida)
  let on = false, loading = false, failed = false;
  let renderer = null, scene = null, camera = null, castle = null, ro = null;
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
    const lim = W3D_CFG.panLimit;
    view.x = Math.max(-lim, Math.min(lim, view.x));
    view.z = Math.max(-lim, Math.min(lim, view.z));
    view.d = Math.max(W3D_CFG.camMinDist, Math.min(W3D_CFG.camMaxDist, view.d));
    const pitch = W3D_CFG.camPitchDeg * Math.PI / 180;
    camera.position.set(view.x, Math.sin(pitch) * view.d, view.z + Math.cos(pitch) * view.d);
    camera.lookAt(view.x, 0, view.z);
    camera.updateMatrixWorld(true);
    requestDraw();
  }
  function centerView(){ view.x = 0; view.z = 0; view.d = W3D_CFG.camDistance; if(camera) placeCamera(); }

  /* Punto del terreno (plano y=0) bajo una posición de pantalla; null si el rayo no toca el suelo */
  function groundAt(clientX, clientY){
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = new T.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const rc = new T.Raycaster(); rc.setFromCamera(ndc, camera);
    const hit = new T.Vector3();
    return rc.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), hit) ? hit : null;
  }
  function cellOf(p){ const N = 15, c = Math.round(p.x / W3D_CFG.CELL) + 7, r = Math.round(p.z / W3D_CFG.CELL) + 7;
    return {r, c, idx: (r >= 0 && r < N && c >= 0 && c < N) ? r * N + c : -1}; }   // contrato M3D-0 (se ampliará con el terreno)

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
      if(g){ const ce = cellOf(g); window.dispatchEvent(new CustomEvent('world3d:tap', {detail: {x: g.x, z: g.z, ...ce}})); }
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

  function buildScene(){
    scene = new T.Scene();
    scene.background = new T.Color(0x6fa86a);
    const half = new T.HemisphereLight(0xffffff, 0x4a6b3a, 1.0);
    const sun = new T.DirectionalLight(0xfff1d0, 1.6);
    sun.position.set(-12, 24, 14);
    scene.add(half, sun);
    // Terreno provisional (M3D-3 construirá el terreno y la cuadrícula reales)
    const g = new T.Mesh(new T.PlaneGeometry(120, 120), new T.MeshLambertMaterial({color: 0x7fb873}));
    g.rotation.x = -Math.PI / 2;
    scene.add(g);
    camera = new T.PerspectiveCamera(W3D_CFG.camFov, 1, 0.5, 400);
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

  async function ensureLoaded(){
    if(castle || failed) return !failed;
    if(loading) return false;
    loading = true;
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
      castle = normalizeModel(gltf.scene);
      scene.add(castle);
      vp().appendChild(cv);
      return true;
    }catch(err){
      failed = true;
      console.warn('[World3D] no se pudo iniciar:', err);
      return false;
    }finally{ loading = false; }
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
    return true;
  }

  function hide(){
    on = false; ptrs.clear(); gesture = null;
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
    getView: () => ({x: view.x, z: view.z, d: view.d, cam: camera ? camera.position.toArray() : null, dir: camera ? camera.getWorldDirection(new T.Vector3()).toArray() : null}) };

  if(flagOn()){
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', makeTestButton);
    else makeTestButton();
  }
})();
