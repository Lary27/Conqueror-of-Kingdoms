# M3D-0 — Auditoría técnica y contrato del mundo 3D

> Cola 3D (independiente de R1–R6 y V1–V16). Hecho el 4 dic 2026 por Claude. **No se modificó ningún archivo del juego, ni Supabase, ni se instaló nada.**
> Fuente: el repositorio real (`index.html`, `game.js`, `map.js`, `resources.js`, `supabase_reino_r4_3a/3c.sql`) y el GLB `castle.glb` aportado por el dueño.

## 1. Cómo funciona hoy la ciudad (hallazgos)

| Tema | Hallazgo real |
|---|---|
| Tecnología del mapa | **HTML/CSS, sin canvas ni WebGL.** `#viewport > #world > #map` es una cuadrícula CSS de 15×15 `<button class="cell">`; `renderMap()` (map.js ~212) la reconstruye entera. No hay Three.js ni ningún motor 3D en el proyecto. |
| Tamaño | `GRID_SIZE = 15`, `WORLD_PX = 1500` (96 px por celda + 30 px de borde). El Castillo ocupa 3×3 (`LAYOUT.castle_block = {r0:6,c0:6,size:3}`, celda tocable r7,c7). Anillo de muralla `wall_ring` min 1 / max 13; la Muralla tocable (puerta sur) está en r13,c7. |
| Índice de celda | `idx = r*15 + c` (0..224), igual en `state.grid`, en `state.buildQueues[].idx` y **en el servidor**. |
| Edificios | NO se colocan libremente: hay **parcelas fijas** (`PLOTS`/`SLOT_LAYOUT`, ids `plot_*`, con `slot`, `r`, `c` y `need` = nivel de Castillo que la desbloquea). Los cuarteles tienen 20 parcelas (4 tipos × 5). Las parcelas aún bloqueadas se ven como «ghost» con 🔒. |
| Cámara 2D | `map.js`: `cam {x,y}`, `userZoom` (0,3–2,6), `getWorldScale()`, `clampCam()` (margen 80 px), `applyCam()` = `transform: translate3d + scale`. Arrastre con `pointerdown/move/up` (umbral 6 px → `wasDragging`), pellizco con `touchstart/move` (2 dedos) y rueda en PC. `#viewport{touch-action:none}`. |
| Toque en edificios | Cada celda es un botón con `click → onPlotClick(idx)` (game.js ~3132), ignorado si `wasDragging`. |
| Cosas ligadas al DOM de las celdas | Temporizadores `.busy-tag[data-bq]` y `[data-train]` (se actualizan por DOM cada segundo), `tutMark()` (resalta celdas del tutorial de Jess), `renderLifeLayer()`/`#castleLifeLayer` (personajes que caminan), `centerOnCell/centerOnCastle`, `normalizeCastleGridForRender()` (repara `state.grid` con la plantilla de `makeInitialGrid()`). Todo esto necesita un equivalente en 3D. |
| Nivel del Castillo | `getCastleLv()` (game.js 2547) lee la celda con `bld:'castle'`; `CONFIG.maxCastleLv = 25`. Con sesión, el nivel lo manda el servidor y `resApplyBuild` lo copia a `state.grid[i].lv`. |
| Arte actual | Iconos emoji + PNG pequeños (`assets/buildings/castle.png` 1,6 KB, `farm.png`). `game.js` ya prevé `registerVisual(..., {model:'models/x.glb'})` pero **ningún código carga GLB** hoy. |
| Scripts | Clásicos, sin bundler ni TypeScript; supabase-js por CDN; orden de carga documentado en CLAUDE.md. |

## 2. Fuente de verdad de edificios y posiciones (dependencia con R4.3)

- **Servidor** (`player_buildings.cells`): `{"<idx>": {"b":"farm","lv":3}}`, clave = idx de celda (0..224 hoy; `build_start` acepta `p_idx` 0..999).
- `build_start` solo comprueba: idx 0..999, que la celda no tenga OTRO edificio (`cell_taken`), nivel/castillo/límites por tipo (`producer_limit`, `barracks_limit`…) y recursos. **No valida que esa celda sea una parcela legal** (ni `slot`, ni `need`, ni que no esté en el bloque del Castillo o en la muralla): eso lo decide hoy el cliente.
- Consecuencia: **guardar una posición libre ya cabe en `cells` sin cambiar el esquema**, mientras se mantenga el mismo índice `r*15+c`. Pero **validar** que la posición sea legal requiere un SQL nuevo → es un bloque técnico aparte (esta cola no toca Supabase, regla 10). Hasta entonces la colocación libre sería «honesta» solo por el cliente (igual que hoy las parcelas).
- Si se amplía la cuadrícula lógica (p. ej. 21×21), cambia la fórmula del idx y las partidas/servidor existentes quedarían desalineadas. El servidor admite hasta 999 celdas (máx. 31×31) pero habría que migrar `cells` → **decisión del dueño** (ver §7).

## 3. Auditoría del GLB `castle.glb`

Es **idéntico byte a byte** al que ya está en el repositorio (`assets/buildings/castle.glb`); ningún código lo usa todavía.

| Propiedad | Valor medido |
|---|---|
| Formato | glTF 2.0 binario, 3.008.860 bytes (3,0 MB). Generador: `trimesh`. Sin extensiones (sin Draco, sin KTX2/Basis, sin `KHR_*`). |
| Estructura | 2 nodos (`world` → `Castle`), 1 malla, **1 primitiva, 1 material**, sin animaciones ni esqueleto. |
| Geometría | **9.798 triángulos / 8.735 vértices** (POSITION, NORMAL, TEXCOORD_0, float32). Ligero para móvil. |
| Material | PBR metal-rough: color base ×1, rugosidad 0,8, metalicidad 0, una cara (`doubleSided:false`). |
| Textura | **1 PNG 2048×2048 RGB (sin alfa) = 2,61 MB** (87 % del archivo). En la GPU ocupa ~16 MB sin mipmaps (~22 MB con ellos) **por modelo**; con 6 etapas + edificios es lo que más pesará. Recomendado: reducir/convertir en M3D-1/M3D-8 (p. ej. 1024² WebP/JPEG, o KTX2 solo si se valida el cargador). |
| Tamaño | 0,381 × 0,450 × 0,359 unidades (x, y, z): **diminuto**, hay que escalarlo al importar. |
| Pivote/orientación | Y arriba; **el origen está en la base** (y mín = 0) y centrado en X/Z (±0,190 / ±0,179) → buen punto de apoyo. Hacia qué lado mira el frente **no está comprobado** (se verá en M3D-1). |
| Procedencia / licencia | **Desconocida** (solo consta el generador). El dueño debe confirmarla antes de publicar (regla 19 y §5 del plan). |

Prueba de entorno: Chromium sin pantalla de esta sesión **sí tiene WebGL** (render por software), así que M3D-1 se podrá verificar con capturas; eso NO equivale a un Android real.

## 4. Decisión técnica

**Three.js + GLTFLoader, aislado en un módulo propio** (`world3d.js`, `<script type="module">`), con los archivos de Three **incluidos en el repositorio** (`vendor/three/…`, versión FIJA, p. ej. r160) en vez de depender de un CDN. Justificación:
- Es el estándar para GLB en web, gratuito (MIT), sin proceso de compilación: un módulo ES se carga junto a los scripts clásicos y se comunica por un objeto global `window.World3D`.
- Alternativas descartadas: `<model-viewer>` (visor de un solo objeto, no sirve para una ciudad con cámara propia), Babylon.js (mucho más pesado), WebGL a mano (coste y riesgo desproporcionados).
- No se toca el mapa 2D: el 3D usa su propio `<canvas>` dentro de `#viewport`, **visible solo en modo 3D**; al fallar WebGL o la descarga se vuelve a `#world`.
- Activación controlada durante el desarrollo por un interruptor fuera del estado de la partida (parámetro `?m3d=1` o clave `localStorage` propia envuelta en try/catch), sin tocar `sanitizeState` ni las partidas guardadas.
- La instalación de Three en M3D-1 requiere red (npm); la versión se documentará.

## 5. Contrato de coordenadas

- **Unidades:** 1 celda lógica = `CELL = 4` unidades del mundo (constante única editable).
- **Origen:** el centro de la cuadrícula 15×15 (celda r7,c7 = centro del Castillo) = (0, 0, 0). **Y arriba**.
- **Conversión:** `x = (c − 7)·CELL`, `z = (r − 7)·CELL` (fila 0 = norte = −z). Inversa: `c = round(x/CELL)+7`, `r = round(z/CELL)+7`. **idx = r·15 + c** (idéntico al juego y al servidor).
- **Huellas** (en celdas): Castillo 3×3 (r6–8, c6–8, fijo); resto de edificios 1×1 por ahora (la huella de cada modelo vivirá en el catálogo de M3D-7). Murallas: anillo r/c = 1 y 13, puerta en (13,7), fijos.
- **Normalización de GLB:** al importar se escala para que su huella (máx. de X/Z) ocupe como máximo el 90 % de su huella lógica (castillo: 3·CELL·0,9 = 10,8 unidades ⇒ factor ≈ 28,3 sobre el GLB actual), pivote en la base y altura máxima por etapa en el catálogo.
- **Terreno visual:** puede extenderse más allá de la cuadrícula (solo decorativo, no construible) sin cambiar el índice lógico.

## 6. Contrato de cámara y gestos (de la sección 2.2 del plan)

- Cámara en perspectiva, inclinación fija (propuesta: pitch ≈ 55°, FOV ≈ 35°, constantes editables) y **orientación fija** (propuesta: sin giro, filas/columnas alineadas con la pantalla; la vista a 45° queda como decisión §7).
- **Un dedo / arrastre:** desplaza el punto de mira sobre el plano del terreno (el punto agarrado sigue al dedo, calculado por rayo contra y=0); nunca cambia ángulo ni guiña. Límites: el centro de la cámara no sale del terreno ni deja el Castillo fuera de la vista.
- **Dos dedos:** pellizco = zoom (distancia de la cámara con mínimo/máximo). Sin rotación con dos dedos.
- **Toque corto** (<6 px de movimiento, igual que hoy): rayo → celda/edificio → `onPlotClick(idx)`. Un arrastre nunca dispara toque (misma regla `wasDragging`).
- `touch-action:none` en el canvas; los botones y hojas del HUD siguen interceptando sus propios toques; el tutorial mantiene su bloqueo (`isTutLocked()`).
- Giro opcional: solo con botones explícitos y en cuartos de vuelta (no incluido en la primera versión).
- Etiquetas/temporizadores sobre edificios: capa HTML proyectada (no texto 3D) para reutilizar `fmtTime` y los estilos actuales.

## 7. Riesgos, bloqueos y decisiones del dueño

**Riesgos**
1. **Colocación libre ≠ parcelas fijas.** Hoy cada parcela tiene su `slot` y su `need`, y `normalizeCastleGridForRender()` repara la cuadrícula con la plantilla fija. M3D-6 debe redefinir cómo se desbloquea construir (por cantidad/nivel, no por parcela) sin romper límites por tipo ni partidas guardadas.
2. **El servidor no valida geometría** (ver §2). Una colocación realmente anti-trampa necesita un SQL nuevo, coordinado como bloque técnico.
3. **Peso:** 3 MB por castillo (2,6 MB de textura) × 6 etapas + edificios. Requiere reducir texturas y cargar bajo demanda.
4. **Equivalentes 3D** de: temporizadores en celdas, resalte del tutorial de Jess (`tutMark`), personajes de `#castleLifeLayer`, `centerOnCell`.
5. Orientación del frente del GLB y escala real: se resuelven al verlo en M3D-1.
6. Memoria/contexto WebGL perdido en Android: pruebas reales pendientes (M3D-8).

**Bloqueos / faltan activos:** GLB de las etapas 2–6 y de los demás edificios (se usarán placeholders explícitos); licencia/procedencia del GLB actual sin confirmar.

**Decisiones del dueño — RESUELTAS el 4 dic 2026 (ver `PLAN_MUNDO_3D.md` §0). Texto original de las preguntas:**
1. ¿Vista de frente (filas/columnas alineadas con la pantalla) o diagonal a 45° tipo isométrica? *(Recomiendo frente: deslizar a los 4 lados coincide con el mapa.)*
2. ¿Mantener la cuadrícula lógica 15×15 y hacer el terreno «más grande» solo visualmente, o ampliarla de verdad (exige migrar posiciones del servidor)? *(Recomiendo mantener 15×15.)*
3. ¿Cómo debe funcionar construir en 3D: libre dentro del anillo con límite por tipo/nivel de Castillo, o mantener las parcelas pero más grandes y bonitas?
4. ¿Confirmas procedencia y licencia del `castle.glb`?

## 8. Propuesta de recursos (a confirmar; no se creó nada)

```text
assets/models/castle/tier-01.glb … tier-06.glb   (tier-01 = copia del castle.glb actual al llegar M3D-5)
assets/models/buildings/<id>/model.glb
world3d.js                    módulo 3D aislado (window.World3D)
world3d-catalog.js            rutas, escala, huella, altura máx. por etapa
vendor/three/                 Three.js + GLTFLoader (versión fija)
```
Etapa del castillo: `lv<=4→1, <=9→2, <=14→3, <=19→4, <=24→5, 25→6` (función única y testeable en M3D-5).

## 9. Pruebas de esta auditoría
- Hechas: análisis del GLB con un script (estructura, geometría, material, textura, límites); comparación byte a byte con `assets/buildings/castle.glb`; búsqueda en el código de uso de GLB/WebGL/Three; lectura de map.js, index.html, game.js y los SQL R4.3a/3c; comprobación de que el Chromium de la sesión tiene WebGL.
- No hechas: nada en Android real, GitHub Pages ni Supabase real; no se midieron FPS ni memoria (no hay renderizador aún).

**Siguiente bloque: M3D-1 — Renderizador 3D aislado con el GLB de prueba.**
