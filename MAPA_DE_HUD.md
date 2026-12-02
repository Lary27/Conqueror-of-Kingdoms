# MAPA DE HUD — Conqueror of Kingdoms (V1: inventario, sin modificar código)

> Generado en el subbloque **V1**. Solo lectura del código: no se tocó ningún `.js`, `.html` ni `.sql`.
> Los números de línea corresponden a esta versión del repositorio (`index.html` 5274 líneas, `game.js` 5263, `map.js` 706).
> Todo lo marcado **(inferido)** sale de leer el CSS/JS, NO de verlo en un navegador o en un Android real.

## 1. Archivos que participan en la interfaz

| Archivo | Papel en el HUD |
|---|---|
| `index.html` | CSS (líneas 11–1321, sub-bloques 1.1–1.9), esqueleto HTML (1326–1476), `renderHUD`, `renderQueuesDrawer`, `updateGuide`, `updateNav`, `renderTutorial`, `toast`, `showModal`, `openSheet/closeSheet`, arranque y bucles. |
| `game.js` | `openProfile`, `refreshPowerUI`, `openPowerBreakdown`, `updateMailBadge`, `updateRallyBadge`, `updateKingBanner`, estado y reglas. |
| `map.js` | Mapa (`#viewport/#world/#map`), cámara/zoom, botón Ciudad⇄Reino, `#noLeaderChip`, inyecta CSS `#mapPaintFix`. |
| `auth.js` | Inyecta `#cok-auth-gate` (acceso) y `#cok-account-control` («☰ Mi cuenta», `position:fixed`). |
| `splash.js` | Pantalla inicial `#cok-sp` (z-index 2147483600); oculta `#cok-auth-gate` mientras está abierta. |
| `alliance.js` | Inyecta CSS propio y la insignia `#alDot` dentro de `#navAlliance`; abre hoja `alliance`. |
| `realm.js` | Crea `#shieldChip` (escudo de novato) con estilos en línea `position:fixed`. |
| `sync.js`, `wallet.js`, `troops.js`, `resources.js`, `admin.js` | Sin elementos HUD propios; actualizan estado que `renderHUD` pinta. `admin.js` solo activa `body.admin-on`. |

Orden de carga real (index.html 2428–5128): supabase-js → game.js → script principal → map.js → auth.js → splash.js → alliance.js → sync.js → wallet.js → troops.js → resources.js → realm.js → admin.js → arranque.

## 2. Estructura del HUD (de arriba abajo)

`#app` (flex columna, `height:100dvh`, `padding-top:env(safe-area-inset-top)`)

### 2.1 Cabecera `header.top-bar` (HTML 1337–1356, CSS 1.2 líneas 42–65, z-index 10)
Izquierda (**actualizado en V3**: ahora `div.brand.pf-hud` con filas `.pf-row1` nombre `#topPlayerName` + castillo; `.pf-row2` poder + `#topVipBtn` (👑 VIP, `openVipSoon()`); reloj debajo; el título del juego queda oculto en `.pf-title-hid`):
- `#profileBtn.pf-btn` → `openProfile()`; el icono lo cambia `refreshPowerUI` (icono del héroe principal).
- Bloque `.brand`: título (`data-t=game_title`), insignia castillo `.brand-badge` con `#topCastleLv`; segunda fila: `#peruClock` (reloj 🇵🇪, `updatePeruClock`) y `#topPowerBtn.pw-chip` con `#topPowerText` → `openPowerBreakdown()`.

Derecha `.top-right`:
- `#energyChip.en-chip` (`#topEnergy`, `getEnergy()/energyMax()`) → `openSheet('energy')`
- `.gem-pill` con `#topGems`
- `#audioToggleBtn`, `#tutorialHelpBtn` (→ `replayTutorial()`), `#openShopBtn`

**Datos que EXISTEN para el perfil:** icono de héroe principal, nombre (`state.player.name`, solo dentro del modal), nivel de castillo, poder total. **NO existen** en el código: nivel de jugador ni barra de experiencia del jugador (la EXP del juego es de héroes). **VIP** existe solo como marcador «Próximamente» dentro del modal de perfil (`openVipSoon`, añadido tras V1). → V3 no debe inventar más.

### 2.1b Fila de servidor y cuenta `#serverBar.srv-bar` (NUEVA en V4, entre la cabecera y el escenario, z-index 20, alto `--ui-srv-h` 32 px)
- `#serverChip` (🌐 `#serverChipName` ▾) → `openServerSoon()` (game.js, «Próximamente»). Nombre: `window.COKServerName` (de `COKAuth.ready`) o `state.serverName`, actualizado en `renderHUD`.
- `#accountSlot`: aquí se mueve `#cok-account-control` (creado por auth.js) con un `MutationObserver`; ids `cok-account-toggle/panel/change/logout` intactos.
- Los avisos fijos `#shieldChip`, `#noLeaderChip` y `.tut-hint` suman `--ui-srv-h` a su `top`.

### 2.2 Escenario `main.stage#stage` (`position:relative; flex:1; overflow:hidden`)
Capas internas, todas `position:absolute` sobre el mapa:

| Elemento | Posición / z-index | Contenido / función |
|---|---|---|
| `#viewport` > `#world` > `#map`, `#castleLifeLayer` | `inset:0`; `.life-layer` z5 `pointer-events:none` | Mapa dinámico (grid 11×11 en ciudad, reino 87×87). **No tocar su lógica.** |
| `aside#queuesDrawer.queues-drawer.collapsed` | `top:8; left:0; z11; pointer-events:none` (hijos `auto`) | Panel `#queuesPanelContent` (270 px, pestañas Recinto/…) + pestaña `#drawerToggleBtn` (26×48, `margin-top:84px`). Render: `renderQueuesDrawer` (3047). Toggle: `toggleQueuesDrawer` (4795). |
| `#kingBanner` | `top:8; left:50%; z12` | Aviso del Rey, `updateKingBanner` (game.js 868). Oculto por defecto. |
| `.right-hud` | `top:8; right:8; z9`, columna | Botones `.side-btn` (V7: `#centerCastleBtn` ya no está aquí, está en `.zoom-hud`): `#openQuestsBtn` 📜 (`#questHudBadge`), `#openMailBtn` ✉️ (`#mailHudBadge`), `#openRallyBtn` 🚩 (`#rallyHudBadge`), `#openChatBtn` 💬, `#adminHudBtn` 🛠️ (solo con `body.admin-on`), `#openBagsBtn` 🎒 (oculto por CSS línea 1104, se dispara desde `#navBags`). |
| `.zoom-hud` | V7: `bottom:8; right:8; z10`, fila horizontal | `#centerCastleBtn` 🎯, `#zoomInBtn`, `#zoomOutBtn`, `#zoomResetBtn` (listeners en map.js). |
| `#realmSwitchBtn.realm-switch-btn` | V7: `bottom:8; left:8; z10` | Ciudad⇄Reino (`#realmSwitchIco`, `#realmSwitchLbl`); listener map.js 655. |
| `.queues-box` | — | **CSS huérfano**: no existe HTML ni JS que lo use (línea 69, 7 clases `.q-*`). No borrar sin autorización; documentado. |

### 2.3 Barra guía `#guideBar.guide-bar` (hermana de `.stage`, z9)
Texto de siguiente paso; `updateGuide` (3136). Clicable (`cursor:pointer`).

### 2.4 Dock inferior `.bottom-dock` (z10, `padding-bottom:env(safe-area-inset-bottom)`)
- `.res-dock`: `.res-meta` con `#capText` (almacén), `#troopsTotalText`, `#powerText`; `#resGrid` = 4 `.chip[data-res]` (🌾 food, 🪵 wood, 🪨 stone, 🪙 gold; array `RES`, index 1741). Cada chip: `.v` cantidad, `.rate` +/s o «LLENO», `.capline` capacidad, `.bar`. Se crean una vez y se actualizan en `renderHUD` (no recrear: evita toques perdidos).
- `nav#mainNav.nav` (4 botones): `#navAdventure` 🗺️ (`openAdventureScreen`), `#navHeroes` 🦸 (`data-nav=heroes`), `#navBags` 🎒, `#navAlliance` 🤝 (`openAlliance`, con `#alDot`). Visibilidad la decide `updateNav` (2669) por `style.display` según edificios/nivel de castillo/tutorial; la barra entera se oculta si no hay ninguno.
- `div[style=display:none]` con `#questDot` y `#queueDot`: elementos de apoyo ocultos que `renderHUD` actualiza. **No quitar.**

## 3. Capas globales fuera de `#app`

| Elemento | Posición / z-index | Función |
|---|---|---|
| `#sheetWrap` (`.backdrop` + `.sheet#sheet`) | fixed inset 0, **z25** | Hojas inferiores (`max-height:85dvh`, `max-width:560px`). `openSheet(mode)` 4804 / `closeSheet` 4813. Modos: plot, build, tech, army, quests, queues, combat, heroes, summon_shop, shop, energy, alliance, prison, realm_tile, march, admin, deposit, offline, mail, chat, rally. `renderHUD` re-renderiza la hoja abierta cada segundo. |
| `#techScreen` / `#techDetailModal` | fixed, z30 / z40 | Pantalla Tecnología y detalle. |
| `#coliseumScreen` | fixed, z45 | Coliseo. |
| `#summonScreen`, `#adventureScreen` | fixed, z50 | Invocación, Aventura. |
| `#campaignScreen` | fixed, z52 | Campaña. |
| `#heroModal`, `#infoModal` | fixed, z60 / z70 | Modales. `showModal(html)` escribe en `#infoModalCard`; cierre por clic en fondo o `closeInfoModal()`. |
| `#throneScreen` | fixed, z65 | Trono. |
| `#toast` | fixed, z75, `pointer-events:none` | `toast(msg)` 2,3 s. |
| `#tutorialLayer` | fixed inset 0, **z80**, `pointer-events:none` (diálogo `auto`) | Princesa Jess. Render `renderTutorial` (2695), clave `t.step|phase|msg`. |
| `#shieldChip` | fixed, `top:62px`, centro, z30 (estilo en línea en realm.js 296) | Escudo de novato; se crea/elimina cada 15 s. |
| `#noLeaderChip` | fixed, `top:92px`, centro, z30 | Aviso sin héroe líder (map.js 509). |
| `#cok-account-control` | (V4: ahora dentro de `#accountSlot`, `position:relative`; original en auth.js 35: fixed `top:12; right:12`, z 1000000) | «☰ Mi cuenta» + panel `#cok-account-panel` (230 px). |
| `#cok-auth-gate` | fixed, z 2147483000 | Acceso antiguo. |
| `#cok-sp` | fixed, z 2147483600 | Splash. |

## 4. Tutorial (Princesa Jess)
- `body.tut-lock` (lo pone `renderTutorial`) **oculta con `display:none!important`**: `.guide-bar`, `.queues-drawer`, `.right-hud`, `.zoom-hud`, `.realm-switch-btn`; pone `pointer-events:none` en `.top-bar`; oculta botones de gemas en `.dual-action-row`; oculta parcelas bloqueadas/fantasma salvo `.tut-target`. `updateNav` oculta toda la navegación inferior en tutorial.
- Diálogo `.tut-dialog`: fixed abajo (`bottom:14px+safe`), `.tut-guide` (66 px), `.tut-box` (`.tut-name`, `.tut-progress`, `.tut-text`, `.tut-skip`, `.tut-next`). Fase `wait`: `.tut-hint` centrada `top:64px` + «Saltar».
- Objetivo: `.cell.tut-target` (contorno dorado, z6). `tutFocus` centra y cierra hojas.
- Condición de rediseño: no ocultar el castillo ni bloquear el mapa; no desactivar el tutorial.

## 5. Temporizadores y actualizaciones que tocan el HUD
- **index.html 5258**: cada 1000 ms → `advanceSimulation`, `updateBusyTags`, `renderHUD()` (relee TODO el HUD y redibuja la hoja abierta). Es la única fuente de refresco de recursos, cola, energía, poder y reloj.
- 5269: `saveState` cada 5 s. 5235 (250 ms) y 5244 (100 ms): combates Coliseo/Campaña.
- map.js 621/697: `visualLoop` por `requestAnimationFrame` (efectos del mapa).
- realm.js: 15 s chip escudo; resto de módulos: sincronizaciones de datos (sin DOM de HUD).
- alliance.js 481: `allianceUpdateBadge` cada 5 s (`#alDot`).
- Reloj Perú: `updatePeruClock` desde `renderHUD`.
**Regla V8:** no crear temporizadores nuevos para colas; reutilizar `renderQueuesDrawer`/`renderHUD`.

## 6. Dependencias de IDs entre archivos (críticas, no renombrar)

- Solo `index.html`: `topCastleLv, peruClock, energyChip, topEnergy*, topGems, audioToggleBtn, openShopBtn, queuesDrawer, queuesPanelContent, drawerToggleBtn, openQuestsBtn, questHudBadge, openMailBtn, openChatBtn, adminHudBtn, openBagsBtn, guideBar, capText, troopsTotalText, resGrid, mainNav, navAdventure, navHeroes, navBags, questDot, queueDot, tutorialLayer, backdrop, heroModal, toast`.
- `index.html` + `game.js`: `profileBtn, topPowerBtn, topPowerText, powerText, tutorialHelpBtn, kingBanner, mailHudBadge, openRallyBtn, rallyHudBadge, world, sheetWrap, sheet, infoModal`.
- `index.html` + `map.js`: `viewport, world, map, castleLifeLayer, zoomInBtn, zoomOutBtn, zoomResetBtn, centerCastleBtn, realmSwitchBtn, realmSwitchIco, realmSwitchLbl, noLeaderChip, topEnergy` (*map.js también lo lee).
- `alliance.js`: `navAlliance` (+ crea `alDot`, y usa `sheet`). `realm.js`: crea `shieldChip`. `auth.js`: crea `cok-account-control`, `cok-account-toggle`, `cok-account-panel`, `cok-account-change`, `cok-account-logout`. `splash.js`: `cok-sp*` y toca `cok-auth-gate`.
- Atributos `data-t` / `data-t-title`: los rellena `UI_TEXT` (Sección 3); no escribir texto fijo en esos nodos.
- Comprobación hecha: **no hay IDs duplicados** en el HTML estático.

## 7. Hallazgos para los siguientes subbloques (a verificar en dispositivo real)

1. **Mi cuenta pisa la cabecera (V4, prioritario)**: `#cok-account-control` es `fixed` en `top:12; right:12` con z-index 1000000, justo sobre `.top-right` (energía, 💎, 🔊, ❔, Tienda). Además queda por encima de modales (70), tutorial (80) y toast. (inferido por CSS)
2. **Avisos centrales apilados (V4/V13)**: `#kingBanner` (stage top 8), `#shieldChip` (fixed top 62), `.tut-hint` (top 64) y `#noLeaderChip` (top 92) usan posiciones fijas de píxeles a mitad de pantalla; pueden superponerse entre sí y con la cola o `.right-hud`. Alturas de cabecera distintas al asumido 54 px los desalinean. (inferido)
3. **Columna derecha densa (V7/V9)**: `.right-hud` con hasta 6 botones (~40 px c/u + huecos) desde `top:8`, más `.zoom-hud` (`bottom:56`) y `#realmSwitchBtn` (`bottom:10`). En pantallas bajas con tutorial apagado pueden tocarse o tapar edificios. (inferido)
4. **Cola lateral (V8)**: el cajón abierto mide 270 px (`max-width:calc(100vw - 54px)`), cubre media pantalla; la pestaña `#drawerToggleBtn` usa `margin-top:84px` fijo. Sin barra resumen cuando está cerrado.
5. **Tutorial vs dock (V12)**: `.tut-dialog` (fixed, z80) se dibuja encima de `.bottom-dock`; el dock y la nav quedan tapados o duplicados visualmente durante el tutorial, aunque la nav se oculta. Toast (z75) queda por detrás del tutorial (z80).
6. **Responsive pobre (V14)**: solo 2 `@media` (`min-width:760px` y `prefers-reduced-motion`). Muchos textos de 9–12 px (`.side-btn` 9,5 px, `.q-top` 9 px, `.chip .rate` 9,5 px, `.capline` 9 px). No hay breakpoint estrecho (<360 px). `html,body{touch-action:none; overflow:hidden}`: los inputs reponen `touch-action:auto` (línea 1129).
7. **Estilos repartidos**: hay CSS en línea en HTML, CSS inyectado desde `map.js`, `auth.js`, `alliance.js`, `splash.js` y estilos en línea en `realm.js`. `.sheet`, `.hm-card`, `#techScreen`, `#coliseumScreen`, etc. tienen cabeceras/cierres distintos (V10). La última regla gana: no reordenar CSS.
8. **Solapamiento de reglas**: hay reglas repetidas de `.cell.env-road` (líneas 128 y 584) y `.top-bar .shop-btn` sobrescribe `.shop-btn` (1320). Anotado para V2 (no consolidar sin revisar cascada).
9. **Seguridad de refresco**: `renderHUD` corre cada segundo; cualquier nodo reconstruido con `innerHTML` en ese ciclo pierde foco/toques. Respetar el patrón «crear una vez, actualizar después» (como `#resGrid`).
10. **Elementos condicionados**: `#adminHudBtn` (`body.admin-on`), `#openBagsBtn` (oculto, vía `#navBags`), nav completa (`updateNav`), `#kingBanner`, `#shieldChip`, `#noLeaderChip`, `.dot` (`.show`). El rediseño debe contemplar los estados oculto/visible.

## 8. Qué NO existe (no inventar)
Sistema VIP real (solo marcador «Próximamente»), nivel y EXP del jugador, selector/indicador de servidor dentro de `index.html` (el nombre del servidor solo aparece en el panel de `#cok-account-panel`), botones de «Eventos», «Recompensas», «Correo» distinto de «Buzón», botón «Reino» separado en la nav (el cambio Ciudad⇄Reino es `#realmSwitchBtn`), ni nav «Más» o «Ejército» en la barra inferior (Ejército es una hoja `openSheet('army')`).

## 9. Actualización V8 (colas)
`#queuesDrawer` ahora: `#queuesPanelContent` (filas `.qd-row` Construyendo/Entrenando/Investigando creadas por `qdRows()`/`renderQueuesDrawer()`) + `#drawerToggleBtn` como pie («Cola de construcción: n/m», `#qdFootText`, `#qdChev`). Abierto por defecto (`queuesDrawerOpen = true` en index.html). Ya no hay pestañas Recinto/Mundo. Ancho 262 px a `left:8px`.
