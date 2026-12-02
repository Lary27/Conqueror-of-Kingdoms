# ESTADO DEL REDISEÑO VISUAL DE HUD

> Estado propio del plan visual (CLAUDE.md → «PLAN ADICIONAL — REDISEÑO VISUAL DE HUD»).
> No refleja ni modifica el estado de los bloques técnicos R1–R6.

## Resumen
- **Último subbloque completado:** V9 — Accesos laterales (+ ajustes pedidos por el dueño tras V9: chat en el HUD y 2 filas de obra)
- **Siguiente pendiente:** V10 — Ventanas y paneles emergentes
- Subbloques: V1 [x] · V2 [x] · V3 [x] · V4 [x] · V5 [x] · V6 [x] · V7 [x] · V8 [x] · V9 [x] · V10 [ ] · V11 [ ] · V12 [ ] · V13 [ ] · V14 [ ] · V15 [ ] · V16 [ ]

## Cambio extra pedido por el dueño (antes de V2): VIP «Próximamente»
- Autorizado expresamente por el dueño; excepción a la regla 7 (no inventar elementos).
- `game.js`: en `openProfile()` se añadió la fila «👑 VIP · Próximamente» y el botón «👑 Sistema VIP · Próximamente»; nueva función `openVipSoon()` (modal «¡Disponible próximamente!», botón Volver al perfil).
- Es solo un marcador: sin niveles, sin estado, sin guardado, sin Supabase. Cuando el dueño defina cómo funciona VIP, se reemplaza `openVipSoon()`.
- No se añadió chip VIP a la cabecera: ya está muy llena en móviles estrechos. V3 decidirá su sitio en el HUD del perfil.

## Ajustes del dueño tras V9 (chat en el HUD y 2 filas de obra)
- **Archivos modificados:** `index.html` y `game.js` (3 líneas: `postChat` acepta `tag` opcional, `sendChat` lo envía, `sanitizeSocial` lo normaliza). Sin SQL ni Supabase.
- **Colas:** el panel muestra SIEMPRE las 2 filas de obra. Fila 1 libre → «toca para construir». Fila 2 bloqueada → «🔒 Fila de obra 2 · bloqueada · Castillo Nv.10 (n/10) + 2,000 💎 · toca para desbloquear» (llama a `unlockRow2()`, que ya valida requisitos y cobra). Pie: «Cola de construcción: usadas/2».
- **Chat:** el botón 💬 del riel se ELIMINÓ (`#openChatBtn` ya no existe; ningún JS lo usaba). Nueva franja `#chatStrip` dentro del escenario, abajo, de lado a lado, fondo 100 % transparente (legibilidad con sombra de texto). Muestra las 2 últimas líneas mezclando Mundial y Gremio: `(Mundial) [TAG] nombre: mensaje` y `(Gremio) nombre: mensaje`. Icono 💬 con contador de mensajes sin leer (cuenta desde que se abrió el chat; no cuenta los propios). Tocarla abre la hoja de Chat existente (ahí se escribe y están las 3 pestañas).
- **Ataques:** su texto NUNCA sale en la franja. Si llega un ataque nuevo, las 4 esquinas brillan en dorado 20 s (animación CSS: «L» con degradado metálico, resplandor que respira y chispa; sin sprites) y se apaga al abrir el chat. Al arrancar no brilla por ataques antiguos.
- **Controles del mapa:** `.zoom-hud`, `#realmSwitchBtn` y el riel lateral suben `--chat-h` (50 px; 46 en ≤359 px) para no quedar bajo el chat. Con el tutorial activo la franja se oculta (`body.tut-lock`).
- **LÍMITES (importantes):** (1) El chat Mundial/Gremio es SIMULADO en local (NPC de game.js): no hay chat multijugador real en Supabase; solo el feed de ataques está sincronizado (`sync.js`). Un chat en vivo entre jugadores necesita un bloque técnico nuevo con SQL (tabla + Realtime + RPC); no se hizo porque este plan visual no toca Supabase. (2) El TAG solo aparece en mensajes que traen `tag` (los tuyos con gremio); los NPC no lo tienen. (3) La franja queda sobre la barra guía y el HUD inferior comparte el fondo; la barra guía queda justo debajo del chat.
- **Pruebas:** `node --check` OK; llaves CSS 962/962; sin IDs duplicados; prueba Node con DOM simulado de la franja (formato Mundial/Gremio, badge, brillo al llegar ataque, apagado al abrir chat): OK.
- **No probado:** aspecto real en Android, legibilidad del texto sobre zonas claras del mapa, rendimiento de la animación, ni choque del chat con teclado virtual (la franja no tiene entrada de texto).

## V9 — detalle (accesos laterales)
- **Archivos modificados:** `index.html` únicamente (`game.js` idéntico). Sin SQL ni Supabase.
- **Referencia:** riel vertical azul/dorado con Eventos, Misiones, Paquete, Gremio, Correo, En curso y flecha para contraer.
- **Existentes reorganizados (mismos ids/eventos):** Misiones `#openQuestsBtn`, Correo `#openMailBtn` (antes «Buzón»), En curso `#openRallyBtn` (antes «🚩 Rally», mismo `openRally()`; ahora ⚔️), Chat `#openChatBtn`, Admin `#adminHudBtn` (solo `body.admin-on`), `#openBagsBtn` (sigue oculto).
- **Creados (autorizado por el dueño, no existían):** Eventos `#openEventsBtn` y Paquete `#openPackBtn` → `openSideSoon()` («¡Disponible próximamente!»). Gremio `#openGuildBtn` → `openAlliance()` (existente), visible con castillo ≥ `CONFIG.allianceCastle` (`updateSideRail()` en `renderHUD`); su insignia `#guildHudBadge` copia la de `#alDot` de la nav.
- **Sin choques:** botones de ancho fijo (58 px; 54 px en ≤359), icono 23 px + etiqueta de una línea con recorte «…», insignia dentro de la esquina del propio botón (antes sobresalía −5/−4 px), panel con alto máximo que deja libre la píldora de zoom y **scroll interno** si no caben todos (p. ej. teléfonos bajos). La flecha inferior (`toggleSideRail`) contrae el riel a una pastilla.
- **Pruebas:** `node --check` OK; llaves CSS balanceadas; sin IDs duplicados; los 14 ids presentes una vez; Centrar sigue fuera del riel.
- **No probado:** aspecto en Android real (320/360/412 px), scroll del riel con 8 botones, choque con el panel de colas en 320 px, ni con tutorial (el riel se oculta con `body.tut-lock` como antes).
- **Nota:** el riel empieza abierto. El botón Chat se conservó (existe y funciona) aunque no sale en la imagen.

## V8 — detalle (colas y actividades en curso)
- **Archivos modificados:** `index.html` únicamente. `game.js` idéntico al de V7 (comprobado con `cmp`). Sin SQL, sin Supabase.
- **Referencia:** imagen del dueño (panel arriba a la izquierda con 3 filas: icono con marco dorado, título, nombre, tiempo, barra verde y botón azul «»», y pie «Cola de construcción: n/m» con flecha para contraer).
- **Qué cambia:** `renderQueuesDrawer()` reescrita + nueva `qdRows()`. Filas SOLO de actividades reales en curso: **Construyendo** (`state.buildQueues`, «Granja (Lv.12)»), **Entrenando** (`state.trainQueues`, «Lancero x 800») e **Investigando** (`state.research`). Tiempo con `fmtClock` (h:mm:ss) y barra de progreso verde. Pie = `#drawerToggleBtn` con texto «Cola de construcción: usadas/total» (total = 1, o 2 con la fila 2 desbloqueada) y flecha. Se quitaron las pestañas Recinto/Mundo: las marchas pasan a una línea «🚩 Marchas en el mundo n/3» (solo si hay marchas) y hay una línea «Constructor libre» si queda fila de obra libre; sin actividades sale «Sin actividades en curso».
- **Botón «»»:** abre la hoja que ya existía (`openSheet('queues')` para obras y entrenamiento, `openSheet('tech')` para investigación), donde se ve el precio en 💎 de «Omitir/Acelerar». No gasta 💎 de un toque a propósito.
- **Mejora de fiabilidad:** antes el panel se reconstruía cada segundo (toques perdidos). Ahora solo se redibuja si cambia la estructura; cada segundo solo se actualizan tiempo y barra. No hay temporizadores nuevos (sigue colgando de `renderHUD`).
- **Panel abierto al arrancar** (como la imagen): `queuesDrawerOpen = true` tras el listener del botón; el pie lo contrae. Con el tutorial activo sigue oculto (`body.tut-lock`).
- **Conservado:** ids `queuesDrawer`, `queuesPanelContent`, `drawerToggleBtn`; `toggleQueuesDrawer` (solo deja de cambiar el texto ◀/▶ y alterna la clase `open`); `queuesDrawerTab` sigue declarada en game.js aunque ya no se usa. CSS viejo `.qd-item/.qd-tab/...` queda sin uso (no borrado).
- **Pruebas:** `node --check` OK (game.js y script principal de index.html); llaves CSS 893/893; sin IDs duplicados; prueba en Node con DOM simulado (filas de obra/entrenamiento/investigación, pie 1/2 y 0/2, sin redibujar entre ticks, estado vacío): OK.
- **No probado:** aspecto real en Android (320/360/412 px), choque con el botón Ciudad⇄Reino al abrir el panel con muchas filas, rendimiento, ni el scroll interno con 6+ filas.
- **Pendiente del dueño (V9 en adelante):** la imagen muestra accesos laterales (Eventos, Misiones, Paquete, Gremio, Correo, En curso) y una barra inferior (Ciudad, Reino, Héroes, Ejército, Gremio, Más). Lo que no exista se creará con aviso «¡Disponible próximamente!» (autorizado por el dueño, igual que VIP y Servidor).

## V7 — detalle (controles del mapa)
- **Archivos modificados:** `index.html` únicamente (HTML: el botón `#centerCastleBtn` pasó de `.right-hud` a `.zoom-hud`; CSS nuevo «1.15 · CONTROLES DEL MAPA»). `map.js` y `game.js` sin cambios.
- **Controles existentes reorganizados (no se creó ninguno):** `#centerCastleBtn` 🎯 Centrar, `#zoomInBtn` +, `#zoomOutBtn` −, `#zoomResetBtn` 1x, `#realmSwitchBtn` Ciudad⇄Reino. Todos conservan id, clase original y evento (map.js 654–692 y 655).
- **Nueva distribución:** píldora horizontal abajo a la derecha `[🎯][+][−][1x]` con botones de 44 px (40 px en ≤359 px) y el botón Ciudad⇄Reino abajo a la izquierda (alto mínimo 44 px, conserva el gris cuando el Reino está bloqueado, que pone `map.js` en línea). Así la columna derecha queda libre para los accesos laterales (V9) y ya no se amontonan 3 columnas en el borde derecho.
- **Detalle:** la etiqueta «Centrar» sigue en el HTML (UI_TEXT) pero queda oculta visualmente; se entiende por el icono 🎯 y el `title`. Con el tutorial activo siguen ocultos (antes se ocultaban `.right-hud`, `.zoom-hud` y `.realm-switch-btn`; ahora Centrar va dentro de `.zoom-hud`, mismo efecto).
- **Pruebas:** llaves CSS 867/867, comentarios 59/59; `node --check` OK; los 7 ids presentes una sola vez; Centrar ya no está dentro de `.right-hud`; sin IDs duplicados.
- **No probado:** que los cinco botones respondan al tacto en un Android real, el choque con el cajón de colas abierto (queda por encima del botón Ciudad⇄Reino), ni el ancho en 320 px.

## V6 — detalle (área central del mapa)
- **Archivos modificados:** `index.html` únicamente, solo CSS (bloque «1.14 · ÁREA CENTRAL DEL MAPA» al final del `<style>`). `map.js`, `game.js` y el HTML del mapa idénticos al original.
- **Qué cambia:** (1) fondo del `.stage` con capas (resplandor central, tonos de agua en esquinas, verde oscuro) para que el espacio alrededor no se vea vacío al alejar el zoom; (2) viñeta suave `.stage::after` (`pointer-events:none`, z-index 1, bajo todos los HUD) que centra la mirada en el castillo; (3) `.guide-bar` más compacta (padding 7→4 px) que devuelve unos 6 px de alto al mapa.
- **Qué NO se tocó (a propósito):** tamaño/padding/borde de `#world` (1120 px), `#map` (rejilla 11×11), `transform`, `will-change`, capas del mapa, zoom, arrastre, selección, coordenadas, tutorial. El tamaño del mapa lo calcula `map.js` con el tamaño real de `#viewport` y un `ResizeObserver`, por lo que se adapta solo al cambiar la altura del escenario (nueva fila V4, barra guía).
- **Análisis de espacio:** el escenario ya ocupa todo el alto sobrante (`flex:1`). La altura del mapa en un móvil depende de lo que hay encima y debajo: cabecera + fila servidor (V4) + barra guía + recursos + navegación. Las ganancias grandes están en V11 (navegación) y V14 (alturas reales); mover la barra guía dentro del mapa se descartó por tapar parcelas.
- **Pruebas:** llaves CSS 857/857, comentarios 57/57; `node --check` OK (index.html, game.js, map.js); `map.js` idéntico al original.
- **No probado:** aspecto real, rendimiento de la viñeta en móviles de gama baja, ni el pintado del mapa tras zoom (el parche `#mapPaintFix` de map.js no se alteró). Si ves zonas verdes a medio pintar o lentitud, desactivar la viñeta borrando la regla `.stage::after`.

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
