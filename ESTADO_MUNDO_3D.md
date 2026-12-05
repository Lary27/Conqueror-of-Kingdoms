# ESTADO DEL MUNDO 3D — Conqueror of Kingdoms

> Cola independiente del plan técnico R1–R6 y del rediseño HUD V1–V16.  
> No modifica ni representa el estado de esas otras colas.

## Resumen

- **Estado:** en curso.
- **Último bloque completado:** M3D-3 (4 dic 2026, Claude). Antes: M3D-2, M3D-1 y M3D-0.
- **Siguiente bloque:** M3D-4 — Castillo fijo: integración del modelo base.
- **Activo disponible:** un GLB de castillo básico/nivel 1, aportado por el dueño.
- **Activo recibido (4 dic 2026):** GLB de la Forja de Almas (esfera mágica, PixelLabs/Pixabay), optimizado a 1,6 MB y guardado en `assets/models/buildings/soulforge/model.glb`. Aún NO se carga en el juego: lo integrará M3D-7 (catálogo) y lo colocará M3D-6. Geometría de ≈50.000 triángulos: si M3D-8 mide mal rendimiento, simplificarla.
- **Modelos procedurales propios (4 dic 2026):** guía en `GUIA_MODELOS_GLB.md`; Bloque A hecho = castillo en 6 etapas (`assets/models/procedural/castle/castle_s1..s6.glb`), aún NO cargado en el juego (lo conectará M3D-5.3). Bloques B–E (resto de edificios) pendientes.
- **Activos que faltan:** GLB de las etapas 2–6 y modelos de los demás edificios. No se consideran existentes hasta recibirlos.
- **Decisión del dueño:** castillo principal y murallas en posiciones fijas; el jugador escoge dónde colocar los demás edificios (botón 🔨, vista previa verde/roja, girar/construir/✕).
- **Licencia del GLB:** CC BY 4.0, autor anónimo (Sloyd): crédito obligatorio en `CREDITOS_MODELOS_3D.md` y, más adelante, dentro del juego.
- **Cámara deseada:** perspectiva 3D inclinada y estable; deslizar en cuatro direcciones desplaza el mapa, no rota la cámara; pellizco para zoom; sin giro libre de 360°.
- **Progreso visual del castillo:** seis etapas: niveles 1–4, 5–9, 10–14, 15–19, 20–24 y 25.
- **Persistencia:** no crear una segunda fuente local de verdad; coordinar ubicación/nivel con el bloque técnico de edificios y su persistencia autoritativa.

## Lista de control

- [x] M3D-0 Auditoría técnica y contrato del mundo 3D (4 dic 2026, Claude)
- [x] M3D-1 Renderizador 3D aislado con el GLB de prueba (4 dic 2026, Claude)
- [x] M3D-2 Cámara 3D y gestos móviles (4 dic 2026, Claude)
- [x] M3D-3 Terreno ampliado, cuadrícula y celdas mayores (4 dic 2026, Claude)
- [ ] M3D-4 Castillo fijo: integración del modelo base (en curso: M3D-4.1 auditoría, M3D-4.2 anclaje, M3D-4.3 identidad y M3D-4.4 nivel real COMPLETADOS 4 dic 2026 → `AUDITORIA_M3D_4_1_CASTILLO.md`; M3D-4.5 a 4.8 pendientes; ver `ESTADO_M3D_SUBBLOQUES.md`)
- [ ] M3D-5 Sistema de seis etapas visuales del castillo
- [ ] M3D-6 Colocación libre de edificios (excepto castillo y murallas)
- [ ] M3D-7 Catálogo y carga de modelos GLB de edificios
- [ ] M3D-8 Rendimiento, memoria y compatibilidad móvil
- [ ] M3D-9 Integración final y paquete

## Registro de trabajo

### M3D-0 — COMPLETADO (4 dic 2026, Claude)
- **Archivos:** solo documentación: `AUDITORIA_MUNDO_3D_M3D-0.md` (nuevo), este estado y el historial. Ningún archivo del juego ni Supabase modificado.
- **Resultado:** auditoría del mapa actual (CSS 15×15, idx = r·15+c, parcelas fijas con `need`), de la fuente de verdad (servidor `player_buildings.cells` por idx, sin validar geometría), del GLB (9.798 triángulos, 1 material, textura PNG 2048² = 2,6 MB, 0,38×0,45×0,36, pivote en la base; idéntico al de `assets/buildings/`), decisión técnica (Three.js + GLTFLoader en módulo aislado, versión fija incluida en el repo), contratos de coordenadas y cámara, riesgos y decisiones pendientes.
- **Pruebas ejecutadas:** análisis del GLB con script, comparación byte a byte, búsqueda en el código, comprobación de WebGL en Chromium sin pantalla.
- **No realizadas:** Android real, GitHub Pages, Supabase real, medición de FPS/memoria.
- **Decisiones del dueño recibidas (4 dic 2026):** vista de frente; terreno/cuadrícula más grandes con los edificios; construcción libre con 🔨; Supabase autorizado en M3D-6; modelo de Sloyd CC BY 4.0 (anónimo). Ver `PLAN_MUNDO_3D.md` §0 y `CREDITOS_MODELOS_3D.md`. Por confirmar: tamaño de la nueva cuadrícula (M3D-3).
- **Siguiente:** M3D-1.

### M3D-1 — COMPLETADO (4 dic 2026, Claude)
- **Archivos:** `world3d.js` (nuevo, módulo ES aislado), `vendor/three/` (nuevo: `three.module.min.js` r160, `GLTFLoader.js`, `BufferGeometryUtils.js` y `LICENSE-three.txt`; los dos .js de ejemplos solo cambian sus rutas de importación a relativas), `index.html` (SOLO 2 líneas: comentario guía + `<script type="module" src="world3d.js">` después de `admin.js`).
- **Cómo probarlo:** abrir el juego con `?m3d=1` al final de la dirección → aparece el botón «🧊 3D» (izquierda, bajo la cabecera). Un toque muestra el castillo en 3D; «🗺️ 2D» vuelve al mapa de siempre. Sin `?m3d=1` no aparece nada y no se descarga Three.js.
- **Qué hace:** carga Three.js y el GLB solo al pulsar; escala el modelo a 3×3 celdas (huella ≤ 90 %, base en y=0), cámara fija de frente (inclinación 55°, FOV 35°), luz suave; el mapa 2D solo se oculta. El GLB se descarga una sola vez. Si falla WebGL, la descarga o se pierde el contexto, vuelve solo al 2D con aviso. Los toques sobre el 3D no mueven el mapa 2D oculto.
- **Hallazgo:** el castillo mira de frente a la cámara (la puerta queda hacia el sur/+z), sin necesidad de girarlo; escala del modelo real resuelta.
- **Pruebas ejecutadas (Chromium sin pantalla con WebGL por software, Playwright):** sin bandera no hay botón ni se pide Three; con bandera el 3D se muestra (canvas 390×630), vuelve al 2D, reabre pidiendo el GLB una sola vez; con el GLB bloqueado vuelve al 2D sin quedarse bloqueado; captura revisada visualmente; `node --check world3d.js`; las 7 pruebas Node existentes siguen en verde. Solo aparecieron avisos de rendimiento del driver de software.
- **No realizadas:** Android real, FPS/memoria, arranque del `index.html` completo en navegador (el entorno no alcanza Supabase/CDN; se probó el módulo con una página mínima que imita `#viewport`/`#world`), GitHub Pages.
- **Límites conocidos:** el castillo es fijo (no sigue aún el nivel real: M3D-4/5); cámara sin gestos (M3D-2); terreno verde provisional (M3D-3); la textura de 2,6 MB (2048²) no se redujo todavía (M3D-8); crédito dentro del juego pendiente (`CREDITOS_MODELOS_3D.md`).
- **Siguiente:** M3D-2.

### M3D-2 — COMPLETADO (4 dic 2026, Claude)
- **Archivos:** solo `world3d.js` (más estado/historial/CLAUDE.md). `index.html` y `vendor/` sin cambios respecto a M3D-1.
- **Qué hace:** un dedo (o ratón) arrastra y el mapa SIGUE al dedo en las 4 direcciones (el punto agarrado queda bajo el dedo, calculado con un rayo contra el suelo); dos dedos = zoom (separar acerca, juntar aleja); rueda del ratón = zoom. **La orientación de la cámara nunca cambia** (sin giro ni órbita; inclinación 55° y rumbo fijos). Límites: punto de mira ±30 unidades (provisional hasta M3D-3), distancia 18–80. Toque corto (≤6 px) lanza el evento `world3d:tap` con la celda tocada (`r`, `c`, `idx`; aún NO abre ventanas: se conectará con `onPlotClick` en M3D-4/6). Se respeta el bloqueo del tutorial (`isTutLocked()`). Se dibuja solo cuando algo cambia. Los gestos no llegan al mapa 2D oculto. `World3D.center()` recentra.
- **Pruebas ejecutadas (Chromium sin pantalla, eventos táctiles reales por CDP, WebGL por software):** deslizar izquierda/derecha/arriba/abajo mueve el punto de mira en el sentido esperado; el vector de dirección de la cámara es idéntico antes y después de mover (sin giro); límite de desplazamiento; pellizco acerca/aleja con topes; rueda con topes; arrastre con ratón; toque devuelve la celda correcta (centro = r7,c7, idx 112); un arrastre no genera toque; un pellizco no genera toque falso (error encontrado y corregido durante la prueba); ningún `pointerdown` llega a `#viewport`; sin errores de JavaScript; `node --check`; las 7 pruebas Node existentes en verde.
- **No realizadas:** Android real (sensación, sensibilidad y velocidad del pellizco con dedos reales), choque con ventanas/HUD del juego completo (la prueba usó una página mínima), tutorial real.
- **Límites conocidos:** la sensibilidad del zoom está sin ajustar con un teléfono real (`camMinDist/camMaxDist/panLimit` en `W3D_CFG`); el terreno sigue siendo provisional.
- **Siguiente:** M3D-3.

### M3D-3 — COMPLETADO (4 dic 2026, Claude) · rehecho con 51×51 tras la orden del dueño «50×50, cuéntalo tú del catálogo»
- **Archivos:** solo `world3d.js` (más estado/historial/CLAUDE.md). `index.html`, `vendor/`, Supabase y datos del juego sin cambios.
- **Dimensionado (contado del catálogo real):** hoy el juego tiene 37 parcelas en 2D; por reglas del servidor el máximo de edificios es castillo 1 + muralla 1 + generadores 8 (4 tipos × 2) + cuarteles 20 (4 tipos × 5) + únicos 6 (taller técnico, sala de guerra, forja de almas, prisión, tesoro, coliseo) + almacenes (sin tope) ≈ 37. Con huella de 3×3 más 1 celda de margen (16 celdas) serían ≈ 600 celdas: el 46 % de las 1.296 libres. Queda más de la mitad para ampliar el catálogo, decoraciones y calles.
- **Tamaño: 51×51 y no 50×50.** Con un número par el castillo 3×3 no puede quedar centrado en una celda. 51 es el par más cercano que sí centra (2.601 celdas). Cambiar `N` en `W3D_CFG` lo ajusta todo (debe ser impar).
- **Qué hace:** celdas de 6 unidades (antes 4). Tipos de celda (`World3D.layout.cellType`): castillo 9; muralla 159 + puerta 1 (anillo a ±20 celdas, puerta al sur, torres en las esquinas y junto a la puerta; **provisional**, sin GLB de muralla); caminos 221 (anillo-plaza a ±2 del castillo, avenida norte-sur hacia el sur que cruza la puerta y sigue por fuera, avenida este-oeste, camino perimetral junto a la cara interior de la muralla); **libres/construibles 1.296** (interior de 39×39); exterior 915 (franja de 5 celdas fuera de la muralla, no construible por ahora). Cuadrícula dibujada solo sobre celdas construibles, borde del terreno marcado, tierra exterior de 2.400 unidades con niebla suave y 520 árboles decorativos SOLO fuera de la cuadrícula. Un toque resalta la celda (verde = construible, rojo = no) y `world3d:tap` trae `r, c, gidx, idx, type, buildable`. Cámara: zoom inicial 105, rango 28–480 (a 480 se ve cerca de la mitad de la ciudad de un vistazo), el punto de mira queda a ≥2 celdas dentro del borde. Utilidades de solo lectura: `World3D.layout` (`cellType`, `isBuildable`, `cellCenter`, `gridToLegacy`, `legacyToGrid`), `World3D.project(x,z)`, `World3D.info()`. Todo el trazado depende de `N`, `CELL`, `wallHalf`, `plazaHalf` e `innerRoad` en `W3D_CFG`.
- **Contrato de índices (sin migrar datos):** `idx` NUEVO = `r·51 + c`. `idx` ANTIGUO = `r'·15 + c'` con `r = r' + 18`, `c = c' + 18` (la cuadrícula antigua queda embebida en el centro). `world3d:tap` conserva `idx` = ANTIGUO (−1 fuera de la zona antigua) y añade `gidx` = NUEVO. Castillo: antiguo 112 → nuevo 1300. Muralla tocable antigua (idx 202) → por desfase caería en (31,25) (idx nuevo 1606), pero la puerta nueva está en (45,25) (idx nuevo 2320): la acción «Muralla» se vincula a la puerta (decidido por el dueño; M3D-4 lo implementa).
- **Bloqueo del servidor (a resolver en M3D-6):** `build_start` rechaza `p_idx > 999` y la nueva cuadrícula llega a 2.600: hay que subir ese tope (y revisar `build_queue.idx` y cualquier otra comprobación de idx) o guardar fila/columna. Sin esto no se puede construir en celdas con idx > 999.
- **Plan de migración (NO ejecutado; requiere autorización del dueño y va junto a M3D-6):** (1) convertir cada idx antiguo `i` en `(⌊i/15⌋+18)·51 + (i mod 15)+18` en `player_buildings.cells`, `state.grid` y `state.buildQueues[].idx`; (2) migración SQL idempotente con marca de versión de cuadrícula, con prueba en seco antes; (3) migración local versionada en `sanitizeState` sin borrar `localStorage`; (4) cliente y servidor pasan a 51×51 a la vez; (5) subir el tope de `p_idx`. Hasta entonces el 3D solo lee; el juego sigue en 15×15.
- **Colisiones:** M3D-3 no coloca edificios (eso es M3D-6). Regla fijada para M3D-6: cada edificio declara su huella en celdas (más margen de 1), solo se coloca sobre celdas `free`, sin solaparse con otro edificio ni salir del terreno; el servidor valida lo mismo (SQL de M3D-6).
- **Pruebas ejecutadas (Chromium 158 sin pantalla con WebGL por software, Playwright, eventos táctiles reales por CDP, página mínima que imita `#viewport`/`#world` servida por HTTP local):** 31 comprobaciones OK: las 2.601 celdas comparadas una a una con una implementación independiente en Python, conteo por tipo (suma 2.601), ida y vuelta exacta de las 225 celdas antiguas, castillo 112→(25,25), toques en castillo/camino/libre/muralla/puerta/exterior con índices correctos, topes de zoom 28 y 480, límites de desplazamiento en las 4 direcciones (±141), dirección de cámara idéntica tras mover/zoom (sin giro), castillo visible en la vista inicial en 390×630, 360×640, 412×915 y 800×360, vuelve al 2D, sin errores de JavaScript. Capturas revisadas a ojo. Render medido: ≈31.500 triángulos, 7 llamadas de dibujo, 2 texturas (suelo de 1.224², unos 6 MB). `node --check world3d.js` y las 7 pruebas Node existentes en verde. `index.html` idéntico byte a byte.
- **No realizadas:** Android real (legibilidad, fluidez, tamaño de toque), FPS/memoria reales (el render por software no es representativo), HUD/ventanas/tutorial del juego completo (la prueba usó una página mínima: «no reducir el área del mundo por el HUD» sin verificar), GitHub Pages, Supabase.
- **Decisiones del dueño (4 dic 2026):** CONFIRMADO 51×51; CONFIRMADO que la acción «Muralla» se vincula a la puerta nueva (el dueño escribió «388», que era el índice de la puerta en la propuesta anterior de 21×21; en 51×51 la puerta es (45,25) = idx **2320**, y el idx 388 sería una celda exterior al norte: se usa 2320). Siguen por confirmar (editables en `W3D_CFG`): muralla a ±20 con camino perimetral interior y si la franja exterior de 5 celdas será construible.
- **Límites conocidos:** muralla y torres son bloques provisionales; árboles y color del terreno son decorativos; la textura del suelo se genera por código; el castillo sigue fijo en etapa 1 (M3D-4/5); sin sombras (M3D-8).
- **Siguiente:** M3D-4.

### M3D-4.1 — COMPLETADO (4 dic 2026, Claude) · auditoría de solo lectura
- **Archivos:** solo documentación (`AUDITORIA_M3D_4_1_CASTILLO.md` nuevo). Código, Supabase y datos sin cambios.
- **Discrepancia detectada:** el ZIP revisado contenía un `world3d.js` con N=21 (wallHalf 8, 441 celdas), no el 51×51 descrito arriba en M3D-3. **Resuelta:** el dueño ordenó «Rehacer» y el 4 dic 2026 se rehízo M3D-3 a 51×51 (ver abajo).

### M3D-3 REHECHO a 51×51 (4 dic 2026, Claude) · tras la orden «Rehacer»
- **Archivos:** `world3d.js` y `test_m3d3_terreno.py` (más `CLAUDE.md` y estos registros). `index.html`, `vendor/`, Supabase y datos sin cambios.
- **Qué cambió respecto a la versión 21×21 del ZIP:** `N` 21→51, `wallHalf` 8→20, nuevo `innerRoad` 19 (camino perimetral pegado a la cara interior de la muralla), avenida este-oeste dentro de la muralla (plaza → camino perimetral), `camMaxDist` 190→480, árboles 220→520 (repartidos hasta 150 unidades fuera del borde), tierra exterior 900→2.400 unidades, niebla 700–1.700, plano lejano de cámara 2.600, textura del suelo 24 px/celda (1.224²). Sin cambios: `CELL` 6, cámara/gestos, castillo, resalte de celda, API `World3D`.
- **Conteo real:** 2.601 celdas = 1.296 libres + 221 camino (216 dentro + 5 de avenida fuera) + 9 castillo + 159 muralla + 1 puerta + 915 exterior, igual que las cifras de este documento. Puerta (45,25) = idx nuevo 2320; castillo antiguo 112 → (25,25) = 1300; muralla antigua 202 → (31,25) = 1606.
- **Pruebas ejecutadas (Chromium sin pantalla, WebGL por software, Playwright, toques reales por CDP):** 32 comprobaciones OK: las 2.601 celdas comparadas una a una con una implementación independiente en Python, conteo por tipo, ida y vuelta exacta de las 225 celdas antiguas, toques en castillo/plaza/celda libre/muralla/puerta/avenida exterior con índices correctos, topes de zoom 28 y 480, límites de desplazamiento ±141 en las 4 direcciones, dirección de cámara sin cambio, castillo visible en 390×630, 360×640, 412×915 y 800×360, vuelta al 2D, sin errores de JavaScript. Captura del zoom lejano revisada a ojo. Render: ≈31.470 triángulos, 7 llamadas, 2 texturas. `node --check world3d.js` y las 7 pruebas Node existentes en verde.
- **No realizadas:** Android real, FPS/memoria reales, HUD/tutorial del juego completo (página mínima), GitHub Pages, Supabase.
- **Siguiente:** (ver M3D-4.2 abajo).

### M3D-4.2 — COMPLETADO (4 dic 2026, Claude) · anclaje fijo del castillo
- **Archivos:** `world3d.js` (`anchorCastle`, `World3D.castleInfo`), nuevo `test_m3d4_2_castillo.py`. Cuadrícula, muralla, cámara y escala sin cambios.
- **Resultado:** el castillo queda en la celda central (25,25) = idx antiguo 112, posición mundial (0,0,0), base en y=0, huella ≤ 90 % de la zona 3×3 y centrada; cuelga de la escena, así que pan/zoom/resize/`center()` no lo mueven.
- **Pruebas:** 28 ✓ (nuevas) + 32 ✓ de M3D-3 + 7 pruebas Node + `node --check`. No probado: Android real, rendimiento, HUD del juego completo.
- **Siguiente:** M3D-4.3 (solo cuando el dueño lo ordene).

### M3D-4.3 — COMPLETADO (4 dic 2026, Claude) · identidad e instancia única del castillo
- **Archivos:** `world3d.js` (`castleIdentity`, `bindCastle`, `watchBind`, `castleStatus`, carga con promesa única), nuevo `test_m3d4_3_castillo.py`. Cuadrícula, muralla, cámara, gestos, escala, posición y `index.html` sin cambios.
- **Resultado:** el castillo 3D es UNA instancia (`userData.isCastle`) ligada a la celda `bld:'castle'` de la partida (idx antiguo 112 = (25,25) = gidx 1300). La identidad se lee siempre fresca de `state.grid` (sin guardar referencias ni estado propio). Si la partida llega tarde se liga sola; varios `show()` simultáneos comparten una carga; reentrar/ocultar no duplica. Nueva API de solo lectura `World3D.castle()`.
- **Pruebas:** 20 ✓ nuevas + 28 ✓ (4.2) + 32 ✓ (M3D-3) + 7 pruebas Node + `node --check`. Detalle en `ESTADO_M3D_SUBBLOQUES.md`.
- **No realizadas:** juego completo con `game.js` real, HUD/tutorial, Android real, GitHub Pages, Supabase.
- **Siguiente:** M3D-4.4 (solo cuando el dueño lo ordene).

### M3D-4.4 — COMPLETADO (4 dic 2026, Claude) · nivel real del castillo
- **Archivos:** `world3d.js` (`castleLevel`, `refreshCastle`, `stageOf`, sondeo de 1 s solo con el 3D visible), nuevo `test_m3d4_4_nivel.py`. Posición, cuadrícula, cámara, gestos y modelo sin cambios.
- **Resultado:** el 3D lee el nivel real con `getCastleLv()`, expone `lv`, `stage` (1–6, función pura de niveles 1–4/5–9/10–14/15–19/20–24/25) y `modelStage: 1` (único GLB base) en `World3D.castle()`, y emite `world3d:castlelevel` al cambiar. No se simulan modelos 2–6 (M3D-5). Inválido → último válido + aviso único.
- **Pruebas:** 22 ✓ nuevas + 20 ✓ (4.3) + 28 ✓ (4.2) + 32 ✓ (M3D-3) + 7 pruebas Node + `node --check`.
- **No realizadas:** juego completo con `game.js` real, HUD/tutorial, Android real, GitHub Pages, Supabase.
- **Siguiente:** M3D-4.5 (solo cuando el dueño lo ordene).

## Dependencias y límites

- La cola técnica principal conserva su propio orden; R4 ya está cerrado y el siguiente es R5. El plan 3D no autoriza a saltarlo.
- La colocación libre de edificios depende de una solución de persistencia compatible con el servidor. Si el servidor aún no guarda posiciones de edificios (R4.3c solo guarda nivel y casilla fija), M3D-6 debe esperar o limitarse a una previsualización no persistente.
- GLB revisado en M3D-0: escala diminuta (se normaliza), pivote en la base, textura de 2,6 MB que conviene reducir; orientación del frente y licencia sin confirmar.
- No se han realizado pruebas 3D en Android, Chromium ni GitHub Pages.
- No se ha añadido ninguna dependencia ni se ha generado código del renderizador.

## Formato de actualización obligatorio

Al cerrar cada bloque, registrar:
1. Bloque, fecha e IA que lo ejecutó.
2. Archivos completos modificados y motivo.
3. Resultado y criterios de aceptación.
4. Pruebas ejecutadas y entorno exacto.
5. Pruebas no realizadas.
6. Problemas conocidos y bloqueos.
7. Siguiente bloque pendiente.

No marcar `[x]` si falta una parte esencial, si el juego queda roto o si solo se ha escrito código sin las pruebas disponibles.
