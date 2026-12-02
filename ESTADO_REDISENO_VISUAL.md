# ESTADO DEL REDISEÑO VISUAL DE HUD

> Estado propio del plan visual (CLAUDE.md → «PLAN ADICIONAL — REDISEÑO VISUAL DE HUD»).
> No refleja ni modifica el estado de los bloques técnicos R1–R6.

## Resumen
- **Último subbloque completado:** V5 — Barra de recursos
- **Siguiente pendiente:** V6 — Área central del mapa
- Subbloques: V1 [x] · V2 [x] · V3 [x] · V4 [x] · V5 [x] · V6 [ ] · V7 [ ] · V8 [ ] · V9 [ ] · V10 [ ] · V11 [ ] · V12 [ ] · V13 [ ] · V14 [ ] · V15 [ ] · V16 [ ]

## Cambio extra pedido por el dueño (antes de V2): VIP «Próximamente»
- Autorizado expresamente por el dueño; excepción a la regla 7 (no inventar elementos).
- `game.js`: en `openProfile()` se añadió la fila «👑 VIP · Próximamente» y el botón «👑 Sistema VIP · Próximamente»; nueva función `openVipSoon()` (modal «¡Disponible próximamente!», botón Volver al perfil).
- Es solo un marcador: sin niveles, sin estado, sin guardado, sin Supabase. Cuando el dueño defina cómo funciona VIP, se reemplaza `openVipSoon()`.
- No se añadió chip VIP a la cabecera: ya está muy llena en móviles estrechos. V3 decidirá su sitio en el HUD del perfil.

## V5 — detalle (barra de recursos)
- **Archivos modificados:** `index.html` únicamente, y solo CSS (nuevo bloque «1.13 · BARRA DE RECURSOS» al final del `<style>`). HTML, JS, `renderHUD`, ids y clases sin cambios.
- **Recursos reales (no se añadió ni quitó ninguno):** 🌾 comida, 🪵 madera, 🪨 piedra, 🪙 oro (array `RES`), cada tarjeta con cantidad, producción por segundo (o «LLENO»), capacidad 🛡️ y barra; fila de datos con almacén, tropas y poder.
- **Qué cambia:** fila de datos en 3 columnas iguales tipo píldora (la etiqueta se recorta con «…» antes que la cifra); tarjetas con degradado, filete superior del color de cada recurso, icono 15 px, cantidad 13 px con cifras tabulares y recorte seguro, producción 11 px, capacidad 10,5 px, barra 4 px; ajuste extra para ≤359 px. Los estados `.full` (pulso rojo) y `.over` (cifra roja) se conservan.
- **No se tocó:** cálculos, `getProdRates`, `getMaxCap`, `fmtNum`, tooltip de capacidad, ni la lógica de crear las tarjetas una sola vez.
- **Pruebas:** llaves CSS 854/854, comentarios 56/56, `node --check` de los scripts de `index.html` OK; colores `--rc` coinciden con los de `RES`.
- **No probado:** aspecto real en Android (360/390/412 px), cifras largas tipo «123.4k»/«1.23B» en la tarjeta, ni el estado LLENO en pantalla.

## V4 — detalle (servidor y Mi cuenta)
- **Archivos modificados:** `index.html` (nueva fila HTML `#serverBar`, 1 línea en `renderHUD`, bloque JS que acomoda Mi cuenta, CSS «1.12»), `game.js` (nueva `openServerSoon()`). `auth.js` NO se modificó.
- **Servidor:** no existía en el HUD, se creó `#serverChip` («🌐 nombre ▾») a petición del dueño. Muestra el nombre real del servidor elegido al entrar (`COKAuth.ready` → `server.name`, guardado en `window.COKServerName`) o `state.serverName` como respaldo. Al tocarlo abre «¡Disponible próximamente!» (sin cambio de servidor ni lógica).
- **Mi cuenta:** el botón de `auth.js` era `position:fixed` arriba a la derecha (encima de la cabecera). Ahora se mueve (mismo nodo, mismos ids y eventos) a `#accountSlot`, en la fila nueva bajo la cabecera, a la derecha. Cerrar sesión / cambiar servidor funcionan igual. Si el acomodo no ocurre, el botón queda donde auth.js lo puso (sin pérdida de función).
- **Efectos colaterales (consecuencia de añadir una fila de 32 px):** el escenario del mapa mide 32 px menos de alto; `#shieldChip`, `#noLeaderChip` y `.tut-hint` bajaron 32 px (variable `--ui-srv-h`) para no tapar la fila nueva. Mi cuenta deja de estar por encima de todo (antes z-index 1000000): ahora queda bajo las hojas/ventanas, lo que es lo esperado.
- **Pruebas:** `node --check` OK (game.js y scripts de index.html); llaves CSS 831/831, comentarios 55/55; sin IDs duplicados; prueba en Node con DOM simulado del acomodo (antes/después de que auth.js cree el botón) y de la lectura del nombre del servidor: OK.
- **No probado:** aspecto real en Android, panel de Mi cuenta abierto en 360 px, flujo de cerrar sesión desde la nueva posición, ni con el tutorial activo.

## V3 — detalle (perfil del jugador)
- **Archivos modificados:** `index.html` únicamente (HTML del bloque izquierdo de `.top-bar`, 1 línea en `renderHUD`, CSS nuevo «1.11 · PERFIL DEL JUGADOR» al final del `<style>`). `game.js` sin cambios en V3.
- **Qué muestra ahora (solo datos reales):** avatar del héroe principal (`#profileBtn`, aro dorado, abre el perfil), nombre del jugador (`#topPlayerName`, NUEVO, sale de `state.player.name`, con puntos suspensivos), nivel de castillo (`#topCastleLv`), poder (`#topPowerBtn`/`#topPowerText`), chip «👑 VIP» (`#topVipBtn`, NUEVO, abre el aviso «Próximamente») y el reloj `#peruClock`.
- **No se muestra:** nivel de jugador ni EXP (no existen en el juego). VIP es solo el marcador pedido por el dueño.
- **Conservado:** todos los IDs originales, la clase `.brand` (el toque ×5 de Admin escucha ese contenedor, ahora el nombre/chips del perfil cuentan como parte del toque), `onclick` de perfil y poder, actualización de icono y poder por `refreshPowerUI`, `data-t` de insignia y reloj.
- **Cambios a tener en cuenta:** (1) el título «🏰 Conqueror of Kingdoms» ya no se ve en la cabecera: su `<span data-t="game_title">` sigue existiendo pero oculto (`display:none`) para no romper `UI_TEXT`; para volver a verlo basta quitar la regla `.pf-title-hid`. (2) El gesto de Admin ×5 ahora se hace tocando 5 veces el bloque del perfil (nombre/chips); los chips de poder y VIP abren su ventana en cada toque, como antes con el poder.
- **Límite conocido:** la anchura disponible a la izquierda depende de los botones de la derecha (energía, 💎, 🔊, ❔, Tienda). En ~360 px el nombre se recorta mucho y la fila poder+VIP puede quedar justa; se resuelve ordenando la derecha en V4/V5 y se revisa en V14.

## V2 — detalle
- **Archivos modificados:** `index.html` (solo CSS: nuevo sub-bloque «1.10 · SISTEMA VISUAL BASE» al final de `<style>`), `game.js` (solo el VIP de arriba).
- **Archivos de documentación:** este archivo; `MAPA_DE_HUD.md` sin cambios.
- **Qué añade:** tokens `--ui-*` (paleta azul/dorado, tipografía 10,5–18 px, espaciado, tamaños táctiles 36/44 px, radios, bordes, sombras, degradados, áreas seguras, referencia de capas) y clases `.ui-title/.ui-text/.ui-sub/.ui-num/.ui-ellipsis`, `.ui-panel(.gold/.glass)`, `.ui-btn(.gold/.icon/.off)`, `.ui-chip`, `.ui-badge`, `.ui-bar`, `.ui-window` (cabecera/cuerpo con scroll/pie), `.ui-safe-top/bottom`, `.ui-row/.ui-col`. Breakpoints: ≤359 px, base, ≥760 px.
- **Efecto visual actual:** ninguno. Ningún HUD existente usa `.ui-*`; las variables antiguas (`--bg`, `--gold`...) no cambiaron. Se reutilizan (`--ui-gold` = `--gold`).
- **No se tocó:** reglas existentes, orden de CSS, IDs, clases, funciones, Supabase, tutorial, localStorage.
- **Pendiente deliberado (hallazgos de V1):** reglas `.cell.env-road` repetidas, `.queues-box` huérfano y z-index actuales no se tocaron; se resolverán donde corresponda (V10/V13/V15).

## Pruebas ejecutadas
- V3: scripts de `index.html` con `node --check` OK; llaves CSS 819/819; IDs únicos (incl. `topPlayerName`, `topVipBtn`); IDs originales del perfil presentes una vez.
- `node --check game.js`: OK. Scripts reales de `index.html` (los 2 `<script>` con código): sintaxis OK. (Los otros 2 resultados de mi extractor son comentarios HTML que contienen la palabra «<script>», no código.)
- CSS: llaves balanceadas (807/807 sin comentarios) y 18/18 comentarios cerrados; sin colisiones de nombres `ui-` en otros archivos.
- Sin IDs duplicados.
- Diff contra el ZIP original: solo cambian `game.js` e `index.html`; nuevos `.md`.

## Pruebas NO realizadas
- V3: no se vio el nuevo perfil en un celular; no se midió el ancho real en 360/390/412 px.
- Ninguna prueba visual ni en Android/GitHub Pages (sin navegador aquí). El modal VIP y el CSS nuevo deben revisarse en el celular.
- No hay pruebas automatizadas en el repositorio. No se hizo commit/push.

## Problemas conocidos (para subbloques posteriores)
1. (Resuelto en V4) `#cok-account-control` ya no se superpone a la cabecera.
2. Avisos centrales con `top` fijo (`#shieldChip`, `.tut-hint`, `#noLeaderChip`, `#kingBanner`) → V4/V12/V13.
3. Columna `.right-hud` + `.zoom-hud` + `#realmSwitchBtn` densas → V7/V9.
4. Cajón de colas de 270 px sin resumen cerrado → V8.
5. Textos de 9–10 px y pocos breakpoints en el CSS antiguo → V14 (los tokens nuevos ya usan mínimo 10,5–11 px).
6. CSS huérfano `.queues-box`; `.cell.env-road` duplicada.
7. VIP es solo un marcador «Próximamente»; no existe EXP de jugador.
