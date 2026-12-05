# AUDITORÍA M3D-4.1 — Castillo (SOLO LECTURA)
Fecha: 4 de diciembre de 2026 · Ejecutada por Claude · Código y datos NO modificados (solo documentación).
Base revisada: el ZIP `Conqueror-of-Kingdoms-main.zip` subido por el dueño (sin carpeta `.git`; no se pudo comprobar el último estado de Git).

## 0. HALLAZGO CRÍTICO (RESUELTO el 4-12-2026: M3D-3 se rehízo a 51×51 por orden del dueño; la tabla describe el ZIP original)
**El `world3d.js` del ZIP NO es el de 51×51 que describen los documentos.**
| Dato | Documentos (`ESTADO_MUNDO_3D.md`, README M3D) | Código real del ZIP |
|---|---|---|
| `W3D_CFG.N` | 51 | **21** |
| `wallHalf` | 20 | **8** |
| `camMaxDist` | 480 (rango 28–480) | **190** |
| `outerTrees` | 520 | **220** |
| Celdas libres | 1.296 | **195** (441 celdas: 195 libres + 23 camino + 9 castillo + 63 muralla + 1 puerta + 150 exterior) |
| Puerta | (45,25), idx nuevo 2320 | (18,10) |
| Castillo: idx nuevo | 1300 | 220 |
| `test_m3d3_terreno.py` | — | comprueba N=21, MID=10, OFF=3 y 441 celdas |
| Comentario guía de `world3d.js` | — | habla de 21×21 «pendiente de confirmar» |
Conclusión: el ZIP contiene la versión **anterior** (M3D-3 con 21×21); el rehecho a 51×51 descrito en la documentación no está en este ZIP (posible subida incompleta o ZIP antiguo). `CLAUDE.md` (línea de `world3d.js`) también dice 21×21.
**Decisión necesaria del dueño antes de M3D-4.2:** (a) subir el `world3d.js` y `test_m3d3_terreno.py` de 51×51, o (b) pedir que se rehaga. M3D-4.2 depende de los números reales de la cuadrícula.
El resto de esta auditoría es válido para cualquiera de las dos versiones, salvo los números marcados «(21×21)».

## 1. Cómo identifica el juego al castillo
- Fuente de verdad: `state.grid` (15×15 = 225 celdas, `idx = r·15 + c`). `makeInitialGrid()` (`game.js` ~l.97) crea la celda `{kind:'plot', slot:'castle', bld:'castle', lv:1}` en `LAYOUT.castle_plot` = (r7,c7) → **idx 112**. `LAYOUT` está en `index.html` ~l.2376.
- Las otras 8 celdas del bloque 3×3 (`LAYOUT.castle_block` = r0 6, c0 6, size 3) son `{kind:'castlepart'}`: idx 96,97,98,111,113,126,127,128. No son tocables en 2D (`map.js` las salta).
- `getCastleLv()` (`game.js` ~l.2547): `state.grid.find(x => x && x.bld==='castle')` → `c.lv || 1`; devuelve 1 si no hay celda. Es declaración de función (accesible como `window.getCastleLv`). Máx. `MAX_CASTLE_LV = CONFIG.maxCastleLv` (`index.html` ~l.2232).
- `tutTargetIdx()` (`game.js` ~l.1892) también busca la celda `bld==='castle'` con `findIndex`.
- Hay otro «castillo» distinto: los castillos de otros jugadores/NPC del Mapa del Reino (`state.mapView==='realm'`, `realm.js`, `playerCastleSheetHtml`). **No** tienen relación con la celda `bld:'castle'` de la ciudad.

## 2. Cómo cambia el nivel
- `finishBuildTask(qIdx)` (`game.js` ~l.2716) y `startBuild`/`instantBuildOrUpgrade` escriben `cell.lv`; con servidor (`resServerMode()`) el nivel viene de `buildStart` y la sincronización de obras (R4.3c). `adminCastle(v, absolute)` (`game.js` ~l.3704) lo cambia a mano (solo admin).
- **No existe evento ni gancho de «nivel del castillo cambió».** `GameHooks` (`game.js` ~l.396) solo emite eventos de combate y energía. Tras cambiar el nivel el juego llama a `renderMap(); renderHUD()`.
- `state` es `let state = loadState()` (`game.js` l.447): **variable global léxica, NO `window.state`**. Desde un módulo ES se alcanza con el identificador `state` (como ya hace `world3d.js` con `toast` e `isTutLocked`), no con `window.state`. Además `game.js` l.3764 hace `state = defaultState()` (reinicio) y `saveState`/`sanitizeState` reemplazan objetos anidados: **no guardar una referencia a la celda; leer siempre `getCastleLv()` en el momento**.

## 3. Flujo de toque del castillo en 2D (el que hay que reproducir)
1. `map.js` ~l.262–272: el botón del castillo (`.cell.castle`, `dataset.idx`) se coloca en 3×3 (`gridRow = r / span 3`) y su `click` llama `onPlotClick(idx)` (si no hubo arrastre).
2. `onPlotClick(idx)` (`game.js` ~l.3132): (a) si el tutorial está bloqueado solo deja pasar el objetivo (`isTutLocked`, `tutTargetIdx`); (b) para una celda con `bld` y `lv>0` que no sea coliseo ni prisión llama `openSheet('plot', idx)`.
3. `openSheet` (`index.html` ~l.5396) → `renderPlotSheet(idx)` (`index.html` ~l.3964): hoja del edificio con Detalles / Mejorar, etc. Hay envolturas posteriores de `startBuild`/`instantBuildOrUpgrade` (~l.5441–5465) que reabren la hoja tras mejorar.
- **Acción de 3D a conectar:** para el castillo basta `onPlotClick(112)` (idx antiguo), exactamente como el botón 2D. No hay que tocar `onPlotClick`.

## 4. `world3d.js`: lo que existe hoy
- Módulo ES aislado, 392 líneas, solo actúa con `?m3d=1` o `localStorage 'cok-m3d'='1'` (`flagOn`). Botón de prueba `#world3dToggle`.
- **API pública `window.World3D`:** `supported, show, hide, toggle, isOn, cfg, center, layout{N,CELL,MID,OFF,cellType,isBuildable,cellCenter,gridToLegacy,legacyToGrid}, info, project, getView`. No hay método para el castillo (ni `getCastle`, ni `refresh`, ni `setLevel`).
- **Inicio/parada:** `show()` → `ensureLoaded()` (una vez: importa Three y GLTFLoader, crea `WebGLRenderer`, `buildScene()`, carga el GLB, `castle = normalizeModel(gltf.scene)`, `scene.add(castle)`, añade el canvas) → `on=true`, oculta `#world` con `visibility:hidden`, `ResizeObserver`. `hide()` solo oculta (no destruye nada). `fail()` marca `failed=true` y vuelve al 2D.
- **GLB del castillo:** se crea **una sola vez** (variable de módulo `castle`; `ensureLoaded` sale pronto si `castle || failed`). No hay posición explícita: `normalizeModel` centra X/Z en el origen y apoya la base en y=0, y `scene.add(castle)` lo deja en (0,0,0) = centro de la celda central (`MID`). **No hay placeholder**: si el GLB falla, `failed=true`, se vuelve al 2D y el 3D queda desactivado para toda la sesión. Escala: huella ≤ 90 % de 3×3 celdas (`castleFill 0.9`, `CELL 6` → 16,2 unidades).
- **El castillo 3D no sabe de la partida:** `world3d.js` no lee `state` ni `getCastleLv()`. Siempre muestra el modelo de etapa 1.
- **Cámara:** `centerView()` pone `view` = (0,0) y distancia inicial; el castillo no se mueve con la cámara (está en coordenadas del mundo). `World3D.center()` solo mueve la cámara. Por tanto el «anclaje» ya es fijo por construcción; M3D-4.2 consistirá sobre todo en **comprobarlo con pruebas** y dejarlo explícito.
- **Evento `world3d:tap`:** se lanza en `onUp` (toque corto) con `detail {x, z, r, c, gidx, idx, type, buildable}`. **Nadie lo escucha** (búsqueda en todos los .js e index.html). `markCell` pinta el marcador verde/rojo; para el castillo lo pinta rojo en la celda tocada.
- Tutorial: `tutBlocked()` ignora los gestos mientras `isTutLocked()`; el evento `world3d:tap` no se lanza en ese caso (no se llega a `onUp` con gesto). El 3D no cambia `state.mapView`.

## 5. `idx` antiguo vs `gidx` nuevo
- `idx` ANTIGUO = `r'·15 + c'` (juego, servidor `player_buildings.cells`, `state.grid`, `buildQueues[].idx`). `gidx` NUEVO = `r·N + c` (solo 3D). **No son intercambiables.**
- Conversión (solo lectura): `gridToLegacy(r,c)` y `legacyToGrid(idx)`; `r = r' + OFF`, `c = c' + OFF` con `OFF = (N−15)/2` (3 en 21×21; 18 en 51×51).
- Castillo: idx antiguo **112** ⇄ centro (10,10) en 21×21 (gidx 220) / (25,25) en 51×51 (gidx 1300).
- **Detalle importante para M3D-4.7:** el castillo 3D ocupa 9 celdas (`cellType === 'castle'`). `gridToLegacy` devuelve 112 solo para la celda central; las otras 8 devuelven 96–98, 111, 113, 126–128 (las `castlepart`, sin acción en 2D). Para que tocar cualquier parte del castillo abra su hoja hay que mapear `type==='castle'` → `onPlotClick(112)`, no usar el `idx` tal cual.
- La puerta/muralla: en 2D la acción «Muralla» es el idx 202 (r13,c7). Con 21×21 el anillo 3D (±8) **no coincide** con el anillo antiguo embebido (±6): la puerta 3D (18,10) cae fuera de la zona antigua (`idx = −1`). En 51×51 el desfase es el que describe `ESTADO_MUNDO_3D.md` (idx 2320). Esto es de M3D-4.6/4.7.

## 6. Riesgos
1. **ZIP desactualizado respecto a la documentación** (ver §0). Mayor riesgo: trabajar sobre números equivocados.
2. Sin gancho de cambio de nivel: M3D-4.4/4.5 necesitará **sondear** `getCastleLv()` (p. ej. al `show()`, al volver a la pestaña, o con un intervalo corto mientras el 3D está activo) sin tocar `game.js`; o pedir autorización para añadir una llamada mínima.
3. `state` no es `window.state` y puede reasignarse (reinicio): leerlo por nombre cada vez, con `typeof getCastleLv === 'function'`.
4. Si el GLB falla, no hay placeholder y `failed` bloquea el 3D toda la sesión (M3D-4.5 debe definir fallback/placeholder y permitir reintento).
5. Hoy `show()` no se llama hasta pulsar el botón de prueba; entrar/salir repetidamente no duplica el castillo (variable única), pero `scene.add` ocurre solo en `ensureLoaded`.
6. El castillo 3D y `markCell` rojo: tocar el castillo hoy no abre nada (rojo sin acción).
7. Textura del GLB 2,6 MB (2048²) pendiente de M3D-8; `castle.glb` pesa 3.008.860 bytes.

## 7. Propuesta mínima para los siguientes subbloques
- **M3D-4.2:** (tras resolver §0) no mover nada: añadir `castleAnchor = cellCenter(MID, MID)` y fijar `castle.position` desde ese helper; prueba: tras pan/zoom/resize/`center()` la posición mundial del castillo no cambia.
- **M3D-4.3:** guardar el castillo como instancia única en el módulo y exponer solo lectura `World3D.castle` (id lógico `bld:'castle'`, idx 112) sin crear estado persistente.
- **M3D-4.4:** `World3D.refresh()` que lea `getCastleLv()` y, mientras solo exista el GLB de etapa 1, deje el mismo modelo (el sistema de 6 etapas es M3D-5); la etapa visual = función pura de `lv` (1–4, 5–9, 10–14, 15–19, 20–24, 25) pero sin cargar modelos inexistentes.
- **M3D-4.5:** placeholder (caja simple) si falla el GLB, reintento al reabrir 3D, `show()`/`hide()` sin duplicados.
- **M3D-4.6:** comprobar huella del castillo (16,2 u de 18 u) frente al anillo-plaza (`plazaHalf 2`) y la muralla/puerta con la cuadrícula definitiva.
- **M3D-4.7:** un único `addEventListener('world3d:tap', …)` (en `world3d.js` o en un archivo propio) que, si `type==='castle'` y no `isTutLocked()` fuera de objetivo, llame `onPlotClick(112)`; la muralla → su idx antiguo solo cuando la puerta 3D corresponda.

## 8. Qué NO se hizo
No se modificó código, `index.html`, Supabase ni datos. No se ejecutó el juego en navegador ni Android. No se pudo verificar Git (el ZIP no trae `.git`). No se ejecutaron pruebas (auditoría estática de lectura).
