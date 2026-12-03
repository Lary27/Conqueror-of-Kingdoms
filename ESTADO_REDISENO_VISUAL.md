# ESTADO DEL REDISEÑO VISUAL DE HUD

> Estado propio del plan visual (CLAUDE.md → «PLAN ADICIONAL — REDISEÑO VISUAL DE HUD»).
> No refleja ni modifica el estado de los bloques técnicos R1–R6.

## Resumen
- **Último subbloque completado:** V16 — Auditoría y paquete final (plan visual COMPLETO, falta que el dueño suba el paquete)
- **Siguiente pendiente:** ninguno del plan visual. Cambios nuevos que pida el dueño se anotan como V17+.
- Marcas confirmadas por: Claude (V12–V16, dic 2026). La lista de control espejo está en `CLAUDE.md`; al terminar un subbloque marcar ambas.
- Subbloques: V1 [x] · V2 [x] · V3 [x] · V4 [x] · V5 [x] · V6 [x] · V7 [x] · V8 [x] · V9 [x] · V10 [x] · V11 [x] · V12 [x] · V13 [x] · V14 [x] · V15 [x] · V16 [x]

> **Nota V16:** las secciones V3, V4, V5, V7 y V9 describen cosas que V15c/V15d reemplazaron o eliminaron (cabecera, recursos, zoom, Mi cuenta, serv./guía). Lo vigente está en V15d y en `HISTORIAL_REDISENO.md`.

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

## V16 — detalle (auditoría y paquete final)
- **Archivos modificados:** `index.html` (solo CSS: 30 reglas sin uso borradas de `.zoom-hud`, `.guide-bar`, `.srv-bar`, `.srv-account`, `.res-meta`, `.top-right`, cuenta antigua y botones ya inexistentes; sin cambio visual medido, <0.2 % de píxeles) y documentación nueva. Sin SQL ni Supabase.
- **Entregables:** `Conqueror_of_Kingdoms_REDISENO_VISUAL.zip` (proyecto completo), `README_REDISENO_VISUAL.md`, `INFORME_PRUEBAS_REDISENO.md`, `HISTORIAL_REDISENO.md`, este estado.
- **Pruebas y límites:** ver `INFORME_PRUEBAS_REDISENO.md`. No probado en Android real ni con Supabase real; no se publicó nada.

## V15d — cabecera nueva, Aventura en la barra, limpieza real de HUD (pedido del dueño, dic 2026)
- **Archivos modificados:** `index.html`, `auth.js`, `map.js`, `game.js`. Sin SQL ni Supabase (auth.js solo cambia cómo se muestra «Mi cuenta»).
- **Barra inferior (5):** Aventura, Héroes, Ejército, Alianza, Más. Ciudad y Reino salieron de la barra; el botón flotante «Mapa Reino / Mapa Castillo» (`#realmSwitchBtn`) volvió a verse sobre el chat como antes. Aventura, Héroes y Alianza salen atenuados con aviso si falta su requisito (Forja de Almas / Castillo Nv.`CONFIG.allianceCastle`).
- **Eliminado de verdad (HTML + JS, no oculto):** píldora de zoom (🎯 Centrar, +, −, 1x) y sus listeners en map.js; barra guía `#guideBar` y `updateGuide()`; fila Almacén/Tropas/Poder (`capText`, `troopsTotalText`, `powerText`); insignia «Castillo Nv.» de la cabecera (`topCastleLv`); fila servidor/Mi cuenta (`#serverBar`, `#accountSlot`); botones 🔊 y ❔ de la cabecera (`audioToggleBtn`, `tutorialHelpBtn`); botones Ciudad/Reino de la barra. Zoom: pellizco con dos dedos (ya existía) + rueda del ratón en PC (nuevo, 1 línea en map.js). Para centrar el castillo ya no hay botón.
- **Cabecera en 3 zonas:** izquierda = avatar con nivel del castillo (`#topPlayerLvl`, hace de nivel de jugador por ahora), nombre, poder y, en la fila de abajo, VIP · ⚡energía · 💎; centro = 🌐 servidor (`#serverChip`, «S1 · Valoria») y debajo la hora; derecha = botón Paquete. Energía ahora muestra solo el valor actual (el máximo está en el tooltip y en su hoja) para que quepa junto al VIP.
- **Tienda ↔ Paquete:** Tienda ocupa el lugar de Paquete en el riel derecho (`#openShopBtn`, abre la hoja `shop`); Paquete pasó a la esquina superior derecha (`#openPackBtn`, sigue siendo «Próximamente»).
- **Más:** modal con Mi cuenta, Sonido (alterna y muestra 🔊/🔇), Ayuda (repite el tutorial) y Depósito. Para añadir funciones futuras: una línea `item(...)` en `openMoreMenu()`. «Mi cuenta» (`openAccountInfo()`) lee `COKAuth.account` que ahora guarda `auth.js` (nombre, correo, servidor, `signOut`); el botón flotante antiguo de auth.js ya no se crea.
- **Recursos:** al tocar un recurso sale una burbuja semitransparente con «⏱ +X/s» (o LLENO) y «🛡️ Protegido: N»; se cierra al tocar fuera o a los 4 s. Se quitaron las barras de progreso de los chips.
- **Pruebas (Chromium real, login simulado):** 390, 360 y 320 px sin errores JS ni desbordamiento; cabecera en una sola línea de alto (~73 px) en los 3 anchos; sin IDs duplicados ni referencias rotas; todos los `onclick` apuntan a funciones definidas; Más, Mi cuenta (sin sesión), burbuja de recursos, Paquete, Tienda, Ejército y Aventura bloqueada verificados por clic; tutorial activo se ve bien. **No probado:** Android real; «Mi cuenta» con sesión real de Supabase (solo se verificó el caso sin sesión); Aventura/Depósito desde Más con edificios construidos; pellizco real con dos dedos (el código de pellizco no se tocó); Reino desbloqueado.
- **Pendiente para V16:** CSS antiguo sin uso (`.zoom-hud`, `.guide-bar`, `.srv-bar`, `.res-meta`, `.srv-account`, `.top-right`) sigue en la hoja de estilos sin efecto; limpiarlo en la auditoría. El botón «Mapa Reino» se solapa con una parcela del mapa (es flotante, como antes).
- **Si algo se ve raro:** restaurar los 4 archivos del ZIP V15c.

## V15c — recursos arriba, nivel del castillo en el avatar y limpieza de la parte baja (pedido del dueño, dic 2026)
- **Archivos modificados:** `index.html` únicamente (HTML: `.res-dock` movido bajo la fila de servidor, ahora `#resBarTop`; JS: 1 línea en `renderHUD`; CSS «1.23»). Sin SQL ni Supabase. El chat NO se tocó.
- **Recursos:** barra compacta de 4 chips (icono + cantidad) justo bajo cabecera y servidor. Se ocultan producción/s, capacidad y barra de cada chip (el estado LLENO/rojo y el tooltip siguen) y la fila Almacén/Tropas/Poder (`.res-meta`; el poder sigue en la cabecera).
- **Nivel:** la insignia «Castillo Nv.X» de la cabecera se oculta (`.brand-badge`, el nodo `#topCastleLv` sigue existiendo) y el nivel del castillo se muestra sobre el avatar (`#topPlayerLvl`, se actualiza en `renderHUD`). Al tocarla abre el perfil. Cuando exista nivel de jugador, separarlos (hoy es el mismo número).
- **Parte baja:** se ocultan con CSS (`display:none!important`, sin borrar HTML ni ids que usan map.js/renderHUD) la barra guía `#guideBar`, el botón Ciudad⇄Reino `#realmSwitchBtn` y toda la píldora de zoom `.zoom-hud` (incluye 🎯 Centrar, +, −, 1x). Quedan: chat, botón Cofre (bajado a la altura del chat), riel lateral, colas y la barra de 6 destinos. Ciudad y Reino de la barra hacen su función; Ciudad también centra el castillo; el zoom sigue con los dedos (pellizco). En PC no hay zoom con botones (rueda del ratón si existe).
- **Pruebas:** Chromium real 390×844 y 320×640, 0 errores JS, sin desbordamiento, sin solapes inesperados. **No probado:** Android real; tutorial con la barra de recursos nueva (los avisos `.tut-hint` usan posiciones fijas calculadas antes de la barra, revisar en V16).
- **Si algo se ve raro:** quitar el bloque «1.23» y mover `.res-dock` otra vez dentro de `.bottom-dock`.

## V15b — elementos de la imagen de referencia que no existían (autorizado por el dueño, dic 2026)
- **Autorización expresa:** el dueño pidió añadir lo que se ve en la imagen y no existe en el juego, con aviso «¡Disponible próximamente!». Excepción a la regla 7. **El chat (`#chatStrip`) NO se tocó** (orden del dueño).
- **Archivos modificados:** `index.html` únicamente (HTML de la barra inferior y 2 botones nuevos, función `updateNav` reescrita, funciones nuevas `navGoCity`, `navGoRealm`, `navGoArmy`, `openMoreMenu`, CSS «1.22»). Sin SQL ni Supabase.
- **Barra inferior = 6 destinos como la imagen:** Ciudad, Reino, Héroes, Ejército, Gremio (texto actual «Alianza»), Más. Siempre visibles. Reales: Ciudad/Reino (`toggleMapView`, con su aviso si el Reino sigue bloqueado), Héroes, Ejército (hoja `army` existente), Alianza. Héroes y Alianza siguen exigiendo Forja de Almas / Castillo Nv.`CONFIG.allianceCastle`: ahora salen atenuados (`.locked`) y al tocarlos avisan el requisito (antes se ocultaban). Más abre un menú con Aventura y Depósito, que antes estaban en la barra (`#navAdventure` y `#navBags` siguen en el HTML, ocultos por CSS, para no romper ids).
- **Nuevos con «Próximamente»:** insignia de nivel de jugador `#topPlayerLvl` sobre el avatar (muestra «1» fijo: el nivel de jugador no existe) y botón `#chestBtn` «Cofre» (sin cuenta atrás ni recompensa). Ambos se ocultan en el tutorial.
- **No añadido (a propósito):** 5.º recurso (lingote) y barra de recursos bajo la cabecera de la imagen: mover los recursos reales es otro bloque y el 5.º recurso necesitaría mecánica de producción; botón «+» de oro y flecha de VIP; contador `03:25:45` falso en el cofre. Si los quieres, dímelo.
- **Pruebas (Chromium real, login simulado):** 390×844 y 320×640: 0 errores JS, sin desbordamiento, los 6 botones caben con etiqueta completa, sin solapes inesperados (cofre sobre zoom y bajo el riel); clic en Más, Cofre y nivel abre el modal; Ejército abre la hoja `army`; Héroes y Alianza bloqueados avisan sin abrirse; Reino bloqueado avisa y Ciudad centra. `node --check` OK en los scripts reales.
- **No probado:** Android real, Reino desbloqueado, Aventura/Depósito desde Más con edificios construidos.
- **Si algo se ve raro:** quitar el bloque «1.22» y restaurar la barra de V15 (`index.html` del ZIP anterior).

## V15 — detalle (integración entre módulos)
- **Archivos modificados:** `index.html` únicamente (1 regla CSS: el corte de la cabecera a 2 filas pasa de `max-width:339px` a `max-width:479px`, con comentario; 2 líneas modificadas, 0 borradas). `game.js`, `map.js`, `auth.js` y el resto idénticos a V14. Sin SQL ni Supabase.
- **Problema real encontrado y corregido (introducido por V3/V14):** en 340–479 px la cabecera quedaba en UNA fila con perfil + 5 botones; no cabía y la derecha (energía, 💎…) se montaba sobre el poder y el VIP del perfil (medido: a 390 px energía x84–177 sobre VIP x124–177; a 412 px también). V14 solo había previsto 2 filas hasta 339 px. Ahora toda la banda ≤479 px usa 2 filas (perfil arriba; energía/💎/🔊/❔/Tienda abajo). Coste: el mapa pierde ~34 px de alto; `hudMeasure()` (V13) recalcula el hueco solo.
- **Auditoría estática (sin hallazgos):** `node --check` OK en los 11 `.js` y en los 2 `<script>` con código de `index.html`; orden de carga correcto (supabase-js → game.js → map.js → auth.js → splash.js → alliance.js → sync.js → wallet.js → troops.js → resources.js → realm.js → admin.js); 92 IDs estáticos sin duplicados; 103 IDs referenciados desde JS (`getElementById`, `$('#…')`, `querySelector('#…')`): todos existen en el HTML o se crean por JS (los 5 prefijos `cu_/cn_/cx_/cp_/ppr_` son IDs dinámicos del combate); todos los `onclick` apuntan a funciones definidas; llaves CSS 1061/1061; comentarios CSS 80/80.
- **PRUEBA VISUAL REAL (primera vez en este plan):** había Chromium + Playwright en el entorno. Se cargó `index.html` con el login de Supabase SIMULADO (`auth.js` y `splash.js` sustituidos solo en la prueba, no en el proyecto; supabase-js simulado; sin internet) en 412×900, 390×844, 360×740, 340×700 y 320×640: 0 errores JS, sin desbordamiento horizontal (`scrollWidth = clientWidth`), mapa pintado (217 celdas), tutorial de la Princesa Jess activo al arrancar y salto con `tutSkip()`. Con el tutorial saltado se midieron las cajas de cabecera, fila de servidor, cola, riel lateral, zoom, Ciudad⇄Reino, franja de chat, barra guía y dock: 0 solapes en 412, 390, 360 y 320 px (`.top-bar`, `#serverBar`, `#queuesDrawer`, `.right-hud`, `.zoom-hud`, `#realmSwitchBtn`, `#chatStrip`, `#guideBar`, `.bottom-dock`). Se abrieron las hojas heroes, army, quests, mail, chat, alliance, deposit, energy y queues en 360 y 320 px: ninguna se sale de la pantalla y sin errores.
- **Comparación con la imagen de referencia (vista en 390 px):** estructura equivalente (perfil, servidor, recursos abajo, cola a la izquierda, riel derecho, chat). Diferencias conocidas y deliberadas por la regla 7: recursos y navegación inferior (Aventura/Héroes/Depósito/Alianza) son los reales del juego, no Ciudad/Reino/Héroes/Ejército/Gremio/Más; sin cofre con cuenta atrás ni retrato de Jess con imagen (falta `CONFIG.tutorial.guide.image`); sin barra de EXP/nivel de jugador porque no existen.
- **No probado:** Android real (solo Chromium de escritorio emulando móvil, sin teclado virtual ni notch real); `auth.js`/`splash.js` reales con Supabase real (se sustituyeron en la prueba; la fila Mi cuenta `#accountSlot` y el selector de servidor NO se vieron con el módulo real); GitHub Pages; modo claro/oscuro del sistema; rendimiento en gama baja; zoom y arrastre del mapa con dedos.
- **Observación para V16 (no corregida, fuera de V15):** el botón Ciudad⇄Reino se ve como un círculo dorado sin texto en 390 px cuando el Reino está bloqueado (se ve «🔒 Mapa Reino» tras jugar); la pantalla de carga de `splash.js` falla si se quita `#cok-sp` a mano durante la carga (solo ocurrió en la prueba, no en uso normal).
- **Si algo se ve raro:** volver `@media (max-width:479px)` a `339px` en el bloque «1.21» devuelve el comportamiento de V14.

## V14 — detalle (adaptación a Android vertical)
- **Archivos modificados:** `index.html` únicamente (meta viewport + CSS nuevo «1.21 · ADAPTACIÓN A ANDROID VERTICAL»; 1 línea modificada, 41 añadidas, 0 borradas). Resto idéntico a V13. Sin SQL ni Supabase.
- **Cabecera en 320 px (límite conocido desde V3):** con 5 botones a la derecha, el perfil (nombre, nivel, poder) quedaba recortado. En ≤339 px la cabecera pasa a 2 filas (perfil arriba, energía/💎/🔊/❔/Tienda abajo, a la derecha). Entre 340 y 412 px sigue en una fila. `hudMeasure()` (V13) recalcula el hueco bajo el mapa solo.
- **Teclado virtual:** `<meta viewport … interactive-widget=resizes-content>`: al abrir el teclado el área de la página se reduce (las hojas y formularios en `dvh` quedan sobre el teclado en vez de quedar tapados).
- **Textos pequeños:** los textos de interfaz de 7,5–9 px pasan a 10 px (10,5 los de 9,5): `.q-top`, `.chip .rate/.capline`, `.tag`, `.hcard .h-role/.h-st`, insignias de pestañas, ranuras de escuadra, barras de cola, nombres/efectos del combate, `.b-name`, chips de campaña. NO se tocó el texto dentro del mapa (`.slot-name`, `.rm-*`), porque escala con el zoom.
- **Botones táctiles:** `.btn` mín. 40 px, `.btn.sm` 36 px; energía, 💎, Tienda, 🔊 y ❔ de la cabecera mín. 32 px con zona táctil ampliada 4 px.
- **Pantallas bajas:** ≤640 px de alto: chat 42 px, cabecera algo más baja, cola y texto del tutorial con menos alto máximo; ≤520 px: se oculta la franja de chat (se sigue abriendo desde el riel/hoja).
- **Áreas seguras:** cabecera y fila de servidor respetan `safe-area-inset-left/right`.
- **Extra:** `overscroll-behavior-y:none` en `html,body` (evita que «tirar hacia abajo» recargue la página en Chrome/Android).
- **Pruebas ejecutadas:** `node --check` OK en los scripts con código de `index.html`; llaves CSS balanceadas (verificado tras quitar una regla duplicada); comentarios 80/80; sin IDs duplicados nuevos. No hay JS nuevo.
- **No probado:** NO hay navegador aquí: ningún ancho real (320/360/390/412) ni alto real se vio en pantalla; el teclado virtual con el chat; la cabecera a 2 filas; que `interactive-widget` lo respete tu Chrome (Chrome 108+; si no, el teclado se comporta como antes).
- **Límites:** (1) 3 textos con `font-size` en línea dentro de JS (p. ej. «¡NUEVO HÉROE!» 9 px y botones de orden de escuadra) siguen pequeños: tocarlos exige editar `game.js`/JS. (2) Orientación horizontal no se trabajó (el plan es vertical). (3) Con la cabecera en 2 filas el mapa pierde ~34 px de alto en 320 px.
- **Si algo se ve raro:** quitar el bloque «1.21» y volver el meta viewport a su valor anterior devuelve V13.

## V13 — detalle (notificaciones, cofres e indicadores)
- **Archivos modificados:** `index.html` únicamente (CSS nuevo «1.20 · AVISOS, TOAST E INSIGNIAS» + función `hudMeasure()` llamada al final de `updateNav` y en `resize`). Resto idéntico a V12. Sin SQL ni Supabase.
- **Avisos centrales (existentes, no se creó ninguno):** `#shieldChip` (escudo de novato, realm.js), `#noLeaderChip` (sin líder, map.js) y `#kingBanner` (aviso del Rey). Antes iban a posiciones fijas arriba (62/92 px) y podían taparse con la cola de obras, el riel lateral y la barra de recursos. Ahora forman una PILA abajo-centro, justo encima de los botones Ciudad⇄Reino y zoom: escudo en la fila 1, «sin líder» encima y el aviso del Rey sobre ambos; si falta alguno, los demás bajan (selectores `:has`). Texto con «…» y ancho máximo de pantalla.
- **`--stage-gap`:** `hudMeasure()` mide el hueco entre el borde inferior del mapa (`.stage`) y el de la pantalla y lo guarda en esa variable CSS para que los avisos `position:fixed` queden pegados al mapa. Solo lee tamaños; no toca el estado.
- **Con tutorial activo** (`body.tut-lock`) los tres avisos se ocultan para no chocar con el diálogo de la Princesa; reaparecen al terminar (no se borran ni se desactivan).
- **Toast:** z-index 85 (antes 75, quedaba DETRÁS del tutorial), marco dorado, sube por encima de la pila de avisos y de la franja de chat; ancho máximo de pantalla.
- **Insignias numéricas** (`.dot`, `#alDot`/`.al-dot`, `.cs-badge`): mismo aspecto (rojo, borde blanco, 16 px, cifras tabulares), `pointer-events:none` (ya no roban toques al botón), y en la barra inferior quedan dentro de la esquina del botón. La lógica de mostrar/ocultar no cambió (`.show` / `remove()`).
- **Cofres y temporizadores:** NO se tocó nada porque en el HUD no existen. El único «Cofre» del juego es el Cofre del Soberano (pantalla del Trono), sin icono ni temporizador en el HUD. El cofre con cuenta atrás de la imagen de referencia no se creó (regla 7). Si lo quieres, necesita autorización expresa y definir qué recompensa/tiempo tiene.
- **Pruebas ejecutadas:** `node --check` OK en los scripts con código de `index.html`; llaves CSS 1034/1034; comentarios 74/74; sin IDs duplicados nuevos; diff contra V12: 30 líneas añadidas, 0 borradas.
- **No probado:** aspecto real en Android (sin navegador aquí), que los selectores `:has` funcionen en el navegador del dueño (Chrome/Android 105+; si no, los avisos se superponen entre sí pero siguen visibles), la altura real de `--hud-notice-base` con el botón Ciudad⇄Reino en 320 px, ni el toast sobre ventanas abiertas.
- **Si algo se ve raro:** borrar el bloque «1.20» y la llamada `hudMeasure();` devuelve el comportamiento de V12.

## V12 — detalle (tutorial de la Princesa Jess)
- **Archivos modificados:** `index.html` únicamente (CSS nuevo «1.19 · TUTORIAL DE LA PRINCESA JESS»; función nueva `tutToggleFold()` con la variable `tutFolded`; 2 retoques en `renderTutorial`). Resto idéntico a V11. Sin SQL ni Supabase.
- **Qué cambia (solo presentación):** diálogo compacto abajo, retrato de 58 px (50 px en ≤359) con aro dorado, globo azul/dorado con «cola» hacia el retrato, cabecera de una línea «Princesa Jess · Lección» + contador verde «n/total», barra de progreso dorado→verde de 4 px, texto de 12,5 px con scroll interno si es largo (máx. 30 % del alto), áreas seguras laterales e inferior, ancho máximo 560 px centrado. La pista de la fase `wait` (`.tut-hint`) puede partirse en 2 líneas y ya no se sale en pantallas estrechas.
- **Contraíble (nuevo botón ▾):** toca ▾ o el retrato para contraer: queda solo el retrato (con rebote suave) y la píldora «Princesa Jess · n/total ▲». Tocar el retrato o la píldora lo despliega. Cada mensaje o fase nueva vuelve a desplegarlo solo, para que nunca se pierda una instrucción o la recompensa («🎁 Reclamar recompensa»).
- **Conservado:** retrato (`artHTML`), mensajes, progreso, lecciones, objetivos, `tutNext` (tocar el globo avanza), `tutClaim`, `tutSkip` («Saltar tutorial»), `tutFocus`/`tutMark`, `body.tut-lock`, `pointer-events` (capa `none`, diálogo `auto`), ids y clases originales. El castillo y el mapa siguen visibles y tocables; el tutorial no se desactiva.
- **Pruebas ejecutadas:** `node --check` OK en los scripts con código de `index.html`; llaves CSS 1019/1019; comentarios 73/73; sin IDs duplicados nuevos (el `'...'` ya existía en V11, es texto de comentario); diff contra V11: 45 líneas añadidas y 2 modificadas, 0 borradas; prueba Node con DOM simulado de `renderTutorial` (HTML con botón contraer y píldora, plegar/desplegar, nuevo mensaje redespliega, fase `claim` conserva Reclamar y Saltar, fase `wait` solo pista): 6/6 OK.
- **No probado:** aspecto real en Android (320/360/412 px), el retrato con una imagen real (`CONFIG.tutorial.guide.image` sigue en `null`; sale el emoji 👸), cola del globo con fondo degradado, choque del globo con las parcelas del mapa en teléfonos bajos, ni con teclado virtual.
- **Límites:** (1) el diálogo sigue dibujándose sobre el dock inferior (la navegación ya está oculta en tutorial). (2) Plegado solo visual, no se guarda. (3) El retrato de la imagen de referencia (Princesa rubia) requiere que el dueño suba la imagen y la ponga en `CONFIG.tutorial.guide.image`; no se inventó ningún archivo.
- **Si algo se ve raro:** quitar el bloque «1.19» devuelve el diálogo anterior (el botón ▾ y la píldora quedarían sin estilo; se pueden ocultar con `.tut-fold,.tut-pill{display:none}`).

## V11 — detalle (navegación inferior)
- **Archivos modificados:** `index.html` únicamente (CSS nuevo «1.18 · NAVEGACIÓN INFERIOR» + 3 líneas JS al final de `updateNav`). Resto idéntico a V10. Sin SQL ni Supabase.
- **Destinos reales (no se creó ninguno):** 🗺️ Aventura (`#navAdventure`), 🦸 Héroes (`#navHeroes`), 🎒 Depósito (`#navBags`), 🤝 Alianza (`#navAlliance`). Ciudad, Reino, Ejército y Más NO existen como destinos de la barra (Ciudad⇄Reino es `#realmSwitchBtn`; Ejército es una hoja sin botón en la barra), así que no se añadieron.
- **Qué cambia:** (1) botones con alto táctil mínimo 44 px, icono 19 px y etiqueta de una línea con «…»; (2) la barra se centra y cada botón mide como máximo 112 px, así con 1 o 2 destinos visibles ya no se estiran a todo el ancho; (3) relleno lateral con áreas seguras; (4) NUEVO estado activo: el botón del destino abierto se resalta en dorado con una rayita inferior (`.active`), lo marca `updateNav()` cada segundo: Héroes = hoja `heroes`, Alianza = hoja `alliance`, Depósito = hoja `deposit`, Aventura = pantalla de Aventura o Campaña abierta; (5) ≤359 px: separación y letra algo menores.
- **No tapa el mapa:** la barra está en el flujo de `.bottom-dock` (no flota) y el escenario ocupa el resto; no se añadió altura (antes ≈44 px, ahora mínimo 44 px).
- **Conservado:** ids, `data-nav`, `onclick`, visibilidad progresiva y ocultar la barra entera si no hay destinos o hay tutorial (`updateNav`), insignia `#alDot` de alliance.js (sigue dentro de la esquina del botón), retorno a la ciudad al cerrar la hoja.
- **Pruebas:** `node --check` OK (todos los `.js` y el script principal de `index.html`); llaves CSS 990/990; comentarios 72/72; sin IDs duplicados nuevos; prueba en Node con DOM simulado de `updateNav` (ninguno activo, Héroes, Alianza, Depósito, Aventura, apagado y barra oculta sin destinos): 7/7 OK; diff contra V10: 15 líneas añadidas, 0 borradas.
- **No probado:** aspecto real en Android (320/360/412 px), el resaltado dorado con una hoja abierta (el fondo oscuro lo atenúa), ni la barra con 4 etiquetas largas en 320 px.
- **Límite:** el estado activo es solo visual; con la hoja abierta el fondo oscuro tapa la barra, por lo que el resaltado se ve atenuado.

## V10 — detalle (ventanas y paneles emergentes)
- **Archivos modificados:** `index.html` únicamente, solo CSS (nuevo bloque «1.17 · VENTANAS Y PANELES EMERGENTES» al final del `<style>`; 34 líneas añadidas, 0 borradas). `game.js` y demás módulos idénticos a V9b. Sin SQL ni Supabase.
- **Ventanas existentes unificadas (no se creó ninguna, mismo contenido y lógica):** hojas `#sheet`, modales `#heroModal`/`#infoModal`, `#techDetailModal` y cabeceras de las pantallas completas.
- **Qué cambia:**
  1. Hojas: la cabecera (`.sheet>.sh-head:first-child`, título + ✕) queda FIJA arriba mientras el contenido se desplaza (antes el ✕ se iba con el scroll en hojas largas); borde superior dorado; alto máximo `min(85dvh, 100dvh − área segura − 48px)`; `overscroll-behavior:contain`; títulos largos con «…».
  2. Botón ✕ (`.x`, `.td-close`): 36 px visibles y zona táctil de 44 px (extensión invisible con `::after`).
  3. Modales: marco dorado, relleno con áreas seguras (`max(14px, env(...))`) y alto máximo en `dvh` (antes `#heroModalCard` usaba `88vh`, que en Android con barra de URL podía salirse de la pantalla). El fondo oscuro siempre deja margen tocable para cerrar.
  4. `#shieldChip` y `#noLeaderChip` pasan de z-index 30 a 19 (con `!important`, porque el de `#shieldChip` es estilo en línea de `realm.js`): antes se pintaban ENCIMA de hojas y de la pantalla de Tecnología; ahora quedan debajo. Siguen por encima del mapa y del HUD.
  5. Pantallas completas: botones de volver (`.tech-back`, `.col-back`, `.ts-btn`) con alto táctil mínimo 36 px; títulos de `.sum-top`/`.ts-top` recortados con «…»; el Coliseo ahora respeta áreas seguras arriba y abajo; el cuerpo del Trono deja el área segura inferior.
- **Comprobado en el código (sin cambios necesarios):** las pantallas completas ya tienen scroll interno (`.sum-body`, `.col-body`, `.tech-body`, `.ts-body`); los flujos que abren una hoja desde una pantalla completa (Invocación → tienda, Tecnología → depósito) ya cierran la pantalla antes, así que ninguna hoja queda detrás.
- **Pruebas ejecutadas:** `node --check` OK en todos los `.js` y en los 2 `<script>` con código de `index.html`; llaves CSS 981/981; comentarios 71/71; sin IDs duplicados; diff contra V9b: solo `index.html`, 34 líneas añadidas y ninguna borrada.
- **No probado:** aspecto real en Android (320/360/412 px); comportamiento de `position:sticky` en la cabecera de cada hoja (alianza, correo, chat, héroes, prisión…) con contenido largo; modal de héroe con contenido muy largo (su ✕ sigue arriba de la tarjeta; se cierra también tocando el fondo); tutorial encima de ventanas (z-index 80, queda para V12).
- **Límites conocidos:** (1) el ✕ del modal de héroe NO es fijo (su cabecera mide ~130 px por el arte; fijarla comería demasiada pantalla): se cierra tocando fuera de la tarjeta. (2) Las hojas cuyo primer elemento no es `.sh-head` (p. ej. cabecera anidada) no tienen cabecera fija; siguen como antes. (3) No se añadió cierre con el botón «Atrás» de Android (cambiaría la navegación).
- **Si algo se ve raro:** quitar la regla `.sheet>.sh-head:first-child` devuelve la cabecera que se desplaza; quitar `#shieldChip,#noLeaderChip{...}` devuelve el z-index antiguo.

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
