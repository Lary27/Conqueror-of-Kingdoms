# Conqueror of Kingdoms — Guía del proyecto (leer primero)

> PARA CUALQUIER ASISTENTE DE IA (Claude, Gemini u otro) que continúe el proyecto: lee este archivo completo y sigue el
> **PLAN DE BLOQUES** de abajo en orden, tomando el primer bloque `[ ]` pendiente. Un bloque = SQL (si hace falta) + código + pruebas.
> - Si NO tienes conector de Supabase: escribe el `.sql` completo e idempotente y dile al dueño que lo pegue en Supabase → SQL Editor → Run; no avances al cliente hasta que confirme que se aplicó.
> - Si NO puedes subir a GitHub: entrega los archivos COMPLETOS (nunca fragmentos) y el dueño los sube a `main`.
> - Al terminar cada bloque, actualiza este archivo: marca `[x]`, anota límites nuevos y deja el siguiente bloque descrito con detalle.
> - Prueba el SQL con el patrón de "Prueba de RLS" (más abajo) y el cliente con Node + un servidor simulado antes de dar el bloque por hecho.

Juego de estrategia 4X móvil (JS vanilla, sin framework) con Supabase.
Meta del dueño: ser mejor que Lords Mobile y Rise of Kingdoms.
El dueño NO es programador: Claude es el experto. Hablar en español, claro, paso a paso.

## Cómo trabajar (preferencias del dueño)
- Trabajar por BLOQUES pequeños para no agotar el límite. Al terminar uno, seguir con el siguiente.
- Entregar archivos COMPLETOS, nunca truncados. Con pocos archivos, entregar solo los necesarios (en un ZIP con las rutas del repositorio) para no agotar el límite.
- Estado del rediseño visual: ver la «Lista de control del rediseño visual» (abajo) y `ESTADO_REDISENO_VISUAL.md`. Al terminar un subbloque, marcar `[x]` ahí.
- No cambiar ids, clases ni nombres de funciones existentes.
- Mantener los comentarios guía (QUÉ ES / EDITAR / REEMPLAZAR / NO TOCAR) y añadirlos en código nuevo.
- Al terminar cada bloque: probar, aplicar SQL en Supabase (conector), subir a `main` en GitHub y decir qué archivos cambiaron y qué debe probar el dueño.
- Explicar siempre los pasos de GitHub/Supabase si el dueño debe hacer algo a mano.
- No decir "no pude hacerlo"; intentar con las herramientas disponibles y decir con claridad qué falta.

## Archivos
- `index.html`: catálogos, interfaz, CSS, hojas/modales, arranque.
- `game.js`: estado, guardado, energía, barridos, EXP, GameHooks, líder, prisión, asaltos, incursiones NPC.
- `map.js`: mapa del reino, efectos visuales del líder.
- `auth.js`: login, selector de servidor. Expone `window.COKAuth = {client, ready}`.
- `alliance.js`: sistema de alianzas/gremios (RPC de Supabase).
- `sync.js`: sincroniza eventos de líder y feed de ataques con Supabase.
- `realm.js`: reino online: casilla asignada por el servidor (R1), escudo de novato 3 días con hora del servidor (R1) y castillos de otros jugadores en vivo (R2).
- `wallet.js`: billetera de 💎 validada por el servidor (R4.1). R4.4a: `walletClaim(key, importeVisible, period?)` para recompensas de catálogo (importe y requisitos los pone el servidor, RPC `reward_claim`); `walletEarn` queda para los motivos aún no migrados. `state.gems` es solo un espejo; gastar = `await walletSpend(importe, motivo, ref?)` (devuelve true/false, el juego solo entrega lo comprado si es true); ganar = `walletEarn(importe, motivo, ref?)` (se ve al instante y el servidor lo valida; cola persistente `state.walletQueue`). Admin: `walletAdminGrant`.
- `troops.js`: entrenamiento de tropas validado por el servidor (R4.2b). Con sesión, `startTrain`/`finishTrain`/`skipTrain` de game.js pasan por `troopsStart`/`troopsClaim`/`troopsSkip` (RPC troops_train_start/claim/skip). La cola oficial vive en el servidor y se copia al juego al entrar (`troopsInit`, después de `walletInit`) y cada 3 min. `applyTrainedTroops` (game.js) entrega el lote. R4.2c: `troopsLock`/`troopsRelease` (marchas, agrupaciones, trono). R4.2d: cola de salida única `state.troopOutbox` (op: unlock | loss | pvp) con `troopsReportLoss`, `troopsReportPvp`, `troopsBuyPack`, `troopsAdminGrantAll`; `state.troops` es un ESPEJO del inventario oficial (`troopsMirror`: al entrar y cada 3 min, solo si no hay nada pendiente/en vuelo). Sin sesión (pruebas locales) todo funciona en local como siempre.
- `splash.js`: pantalla inicial (R6.1): video de fondo `fondo.mp4` (opcional `fondo-vertical.mp4` para celular vertical, `logo.png`, `fondo.jpg`), fase 1 barra de carga con % y mensajes, fase 2 botones Google / Correo / Invitado. Se dibuja ENCIMA del acceso de auth.js y reutiliza `window.COKAuth.client` (no duplica claves). Tras iniciar sesión con correo/invitado recarga la página (clave `sessionStorage 'cok-splash-skip'` para saltar la carga) y auth.js muestra el selector de servidor; Google vuelve a la misma URL. Se configura solo en `SPLASH_CFG` (arriba del archivo). NO modifica auth.js ni el juego.
- `resources.js`: recursos 🌾🪵🪨🪙 validados por el servidor (R4.3b); también obras (R4.3c-2) e investigación (R4.3d-2: `techInit/techStart/techSkip/techClaim`). `state.res` es solo un ESPEJO del saldo oficial (`player_resources`; el servidor acumula la producción con el tiempo real). Gastar = `await resSpend(motivo, coste, ref?)` (true/false; el juego solo entrega lo comprado si es true; sin sesión usa `hasRes`/`payRes` locales); ganar = `resEarn({food,wood,stone,gold}, motivo, ref?)` (se ve al instante, cola persistente `state.resOutbox`, el servidor valida y si rechaza se revierte); devolver = `resRefund(coste)`. Admin: `resAdminGrant`. Motivos en uso: build, instant_build, train, research, alliance_donate (gastar) y gather, bag, quest_reward, battle_loot, gem_pack, refund (ganar). Espejo cada 3 min y al volver a la pestaña, solo si no hay nada en vuelo. `resSkipLocalProd(dt)`: tras estar fuera, `advanceSimulation` no suma producción local (el servidor ya la acumuló).
- `admin.js`: modo Admin SOLO para cuentas en la tabla `app_admins` (se añaden desde el SQL Editor). Las funciones admin* llaman `adminAllowed()`.
- `supabase_multiplayer_fase1.sql`, `supabase_alianzas.sql`, `supabase_prision.sql`, `supabase_reino_r1.sql`, `supabase_reino_r2.sql`, `supabase_reino_r3.sql`, `supabase_reino_r4_1.sql`, `supabase_reino_r4_2a.sql`, `supabase_reino_r4_2c.sql`, `supabase_reino_r4_2d.sql`, `supabase_reino_r4_3a.sql`, `supabase_reino_r4_4a.sql`: SQL ya aplicado (respaldo, idempotente). `supabase_reino_r4_3c.sql`: APLICADO (dic 2026, migración `reino_r4_3c_colas_obras`). `supabase_reino_r4_3d.sql`: APLICADO (3 dic 2026, migración `reino_r4_3d_investigacion_servidor`).

## Cómo se aplica el SQL
- Los `supabase_*.sql` de la raíz son el respaldo/documentación de lo YA aplicado en la base. No hace falta volver a ejecutarlos (son idempotentes, pero no es necesario).
- Un SQL nuevo se aplica una sola vez (conector de Supabase o SQL Editor) y se guarda también en la raíz con el nombre del bloque (`supabase_reino_r4_3b.sql`, etc.).

## Reglas técnicas importantes
- Scripts clásicos (variables globales). Orden de carga: catálogos → supabase-js (CDN) → game.js → render/controles → map.js → auth.js → splash.js → alliance.js → sync.js → wallet.js → troops.js → resources.js → realm.js → admin.js → arranque (`walletInit`, `troopsInit`, `resInit` y `techInit` van antes de `realmOnlineInit`; `techInit` siempre después de `resInit`) (espera `window.COKAuth.ready`).
- Las constantes usadas por `sanitizeState`/`loadState` deben definirse ANTES de `let state = loadState()`.
- `saveState` pasa por `sanitizeState` y reemplaza objetos anidados: no guardar referencias viejas.
- En comentarios de bloque nunca escribir `*/`.
- Supabase: clave pública solo en el cliente. Tablas con RLS de solo lectura; las escrituras van por funciones RPC `SECURITY DEFINER` (search_path vacío, revocadas a `public`/`anon`, concedidas a `authenticated`). Helper privado en esquema `app_private`.
- Prueba de RLS: bloque DO que simula un usuario con `set_config('request.jwt.claims', ...)` y `set local role authenticated`, terminando en `RAISE EXCEPTION` para revertir.

## Sistemas ya hechos
- Energía (máx 200, regen 360 s), barridos, objetos de EXP, bus GameHooks.
- Alianzas: rangos R5 líder / R4 oficial / R1–R3; reclutamiento público / aprobación / cerrado; crear cuesta 600💎; recompensa de unirse 500💎 una vez. Botón Alianza desde castillo nivel 8 (`CONFIG.allianceCastle`).
- Prisión (castillo ≥12, 3 celdas), Héroe Líder, captura/ejecución/rescate/revivir, asaltos a castillos (ratio <1 derrota, 1–1.5 victoria, ≥1.5 captura), incursiones NPC.
- Imágenes pendientes: `ALLIANCE_HERO_IMG` (alliance.js línea ~40) y `PRISON_IMG` (index.html ~línea 3829).

## Límites conocidos
- R4.1 (💎) y R4.2 (tropas) HECHOS: su verdad vive en el servidor. Siguen en localStorage (editables): edificios y recursos (R4.3).
- Mientras no llegue R4.4, las recompensas de 💎 las calcula el teléfono: el servidor solo las acota (máximo por motivo, tope por hora y diario). El precio de las aceleraciones también lo dice el teléfono (el servidor solo acota el máximo) hasta R4.3.
- La 1.ª vez que se crea la cartera, un jugador normal arranca con sus 💎 locales con tope de 3.000; las cuentas de `app_admins` arrancan con el valor completo.
- Depósitos de Tesorería hechos ANTES de R4.1 (sin `ref`) ya no se pueden cobrar.
- `wallet_sync(text,bigint)` ya está REVOCADA (R4.2d): nadie puede fijar su saldo desde el teléfono.
- Bonos de "tecnología" de alianza aún no se aplican en el juego.
- Pendiente del dueño: activar "leaked password protection" en Supabase (Authentication → Password security).
- El entorno de pruebas no tiene internet: se usa Supabase simulado; pruebas multijugador reales requieren GitHub Actions o entorno real.

## PLAN DE BLOQUES (el dueño puede añadir bloques aquí; Claude los sigue en orden)
Estado: [ ] pendiente · [x] hecho

- [x] **R1 Castillos y escudo** (HECHO: tabla realm_castles, RPC realm_claim_castle/realm_touch_castle/realm_move_castle, realm.js; mapa fijo 57×57, zonas Nv.1→Nv.2, separación 3 casillas; la ampliación del mapa queda para cuando se llene): tabla `realm_castles` (server, user, fila, columna, nombre, nivel, poder, alianza, shield_until, last_seen); asignación de casilla libre por el servidor (RPC); escudo de novato 3 días con hora del servidor (no atacar ni ser atacado). Mapa que crece al llenarse; casilla liberada tras 30 días inactivo.
- [x] **R2 Jugadores en el mapa** (HECHO: mapa 87×87 con 654 casillas de rejilla paso 3 = capacidad ≥500 jugadores; config en tabla realm_settings y constantes REALM_* de index.html, deben coincidir; Realtime + refresco 90 s; ficha playerCastleSheetHtml): mostrar castillos reales con Realtime (nombre, nivel, alianza, icono de escudo).
- [x] **R3 Ataques validados** (HECHO: RPC realm_attack_castle y pvp_ack, tabla pvp_attacks; escudos, protección 30 min tras ser golpeado, cooldown 60 s global y 10 min por objetivo, mismo gremio bloqueado; el defensor aplica el resultado una sola vez; el poder lo sigue informando el teléfono hasta R4): asaltos entre jugadores validados por el servidor (escudo, cooldowns, resultado), reutilizando prisión y héroe líder.
- [ ] **R4 Anti-trampa** (EN CURSO, en partes pequeñas):
  - [x] **R4.1 Billetera de diamantes** (HECHO: tablas player_wallet, wallet_rules, wallet_ledger; RPC wallet_get/wallet_spend/wallet_earn/wallet_admin_grant; wallet.js). El saldo oficial vive en el servidor; editar localStorage no sirve (se relee al entrar, al volver a la app y cada 2 min). Todo gasto lo cobra el servidor ANTES de entregar lo comprado. Ganancias: importe máximo por motivo, tope por hora, tope diario 20.000 y sin repetir (ref). Tesorería: el cobro solo se acepta con un depósito real hecho antes (ref) y hasta 3×. Crear alianza (600 💎) y la recompensa de unirse (500 💎) las cobra/acredita el SERVIDOR dentro de guild_create / claim_guild_join_reward. Los topes se editan en la tabla `wallet_rules` (UPDATE en SQL Editor), sin tocar el juego.
  - [x] **R4.2 Tropas** en el servidor (HECHO: a–d) (cuántas tienes y validar el entrenamiento). Se hace en mini-bloques:
    - [x] **R4.2a SQL base** (HECHO y aplicado: tablas player_troops, troop_queue, troop_ledger, troop_rules, troop_settings; RPC troops_get / troops_train_start / troops_train_claim / troops_train_skip / troops_admin_grant; probado con usuario normal simulado). El servidor pone la hora de la cola, acota lote (130) y tiempo mínimo (×0.25), tope 2.000 tropas/hora y calcula él el precio de acelerar (1 💎 por 20 s, mínimo 2). Topes editables en `troop_settings`. Primera vez: el teléfono propone sus tropas con tope 1.000 por tipo y 5.000 total (admins sin tope).
    - [x] **R4.2b Cliente de entrenamiento** (HECHO: troops.js nuevo; game.js: startTrain ahora es async, finishTrain y skipTrain delegan en el servidor, nueva applyTrainedTroops; index.html: script y troopsInit). Probado en Node con servidor simulado (18 comprobaciones). Pendiente de probar por el dueño en el teléfono. Límites: `state.troops` sigue local (marchas, bajas y botín no pasan por el servidor aún); `adminFinishTimers` ya no termina el entrenamiento en modo servidor (usar Acelerar con 💎); los costes en recursos los valida R4.3.
    - [x] **R4.2c-1 Marchas de recolección** (HECHO: SQL `supabase_reino_r4_2c.sql` aplicado y probado; tabla troop_escrow, RPC troops_lock / troops_unlock; troops.js: troopsLock, troopsRelease, cola de salida `state.troopOutbox`; game.js: marchGo async, returnMarchTroops avisa al servidor). El servidor retiene las tropas que salen y solo devuelve como máximo lo que salió (bajas permitidas por tipo en troop_settings: marcha 0, agrupación 0.5, trono 1). Si no hay red al volver, la vuelta queda en cola y se reintenta. Marchas antiguas sin escrow se aceptan (el servidor responde duplicado).
    - [x] **R4.2c-2 Agrupaciones y trono** (HECHO, sin SQL nuevo: usa troops_lock/unlock existentes). game.js: `createRally`, `joinRally` y `occupyThrone` ahora son async: calculan las tropas (`peekRallyTroops`), el servidor las retiene (`troopsLock('rally','ral:<id>')` / `troopsLock('throne','throne')`, refuerzos se suman) y solo entonces se descuentan en pantalla; si algo cambió durante la espera, las tropas se devuelven. `resolveRally` devuelve al servidor lo que vuelve (`troopsRelease('ral:<id>')`, bajas 8 %/30 % ≤ tope 50 %) y `closeThrone` la guarnición (`troopsRelease('throne')`).
    - [x] **R4.2d Bajas, curación, paquetes y ESPEJO** (HECHO: `supabase_reino_r4_2d.sql` aplicado y probado con usuario simulado; tabla troop_op_log; RPC `troops_apply_loss` (fracción de bajas que el SERVIDOR aplica a su inventario, tope loss_frac_max 0.9, sin repetir por ref), `troops_pvp_report` (bajas del combate PvP + curación ≤ heal_max_pct 0.5 y nunca más de lo perdido), `troops_buy_pack` (cobra 💎 y entrega el paquete: pack_cost/pack_infantry/pack_artillery en troop_settings)). game.js: `applyTroopLoss(frac, kind, ref)` informa al servidor (raid/assault/pvp_in; el ataque recibido usa ref `pvp:<id>`), `recoverPvpLosses` informa el combate, `buyGemPack('troops')` y `adminAllTroops` pasan por el servidor. `wallet_sync` REVOCADO (dic 2026). Probado en Node con servidor simulado (13 comprobaciones).
      · LÍMITE: las bajas siguen siendo calculadas por el teléfono (el servidor solo acota y aplica sobre SU inventario). Cerrar la app a mitad de un combate PvP evita informar sus bajas. Se cierra en R4.4 (combates en el servidor).
      · LÍMITE: marchas/agrupaciones/guarniciones iniciadas ANTES de R4.2c-2 no tienen escrow: al volver, el servidor no las suma y el espejo las descartaría. Solo afecta a partidas de prueba ya en curso.
      · Primera vez tras actualizar: el espejo reemplaza `state.troops` por el inventario oficial. Tropas que solo existían en localStorage (admin local, paquetes antiguos) desaparecen; las cuentas admin usan el botón «+1,000 tropas» (ahora lo concede el servidor).
  - [ ] **R4.3 Edificios, recursos y colas** en el servidor (el dueño eligió PRODUCCIÓN 100 % EN SERVIDOR). Mini-bloques:
    - [x] **R4.3a SQL base** (HECHO, aplicado y probado con usuario simulado: tablas build_settings, building_rules, res_rules, player_buildings, player_resources, res_ledger; RPC res_get / res_spend / res_earn / res_admin_grant). El servidor calcula la producción con la MISMA fórmula del juego (Castillo `1+0.5L+0.15L²` + edificios `prodLevelMult×baseProd`) y la capacidad del almacén (`600 + castillo×25% + almacenes + lv×40`), acumulando por tiempo real (máx. 7 días). Primera vez: recursos (20.000 c/u), Castillo (Nv.10) y edificios acotados (admins sin tope). Multiplicadores de investigación/héroes/títulos: el teléfono los informa y el servidor los ACOTA (build_settings: prod_mult_max 4, cap_mult_max 3) hasta que investigación y héroes estén en el servidor. Motivos y topes de ganar/gastar en `res_rules`.
    - [x] **R4.3b Cliente de recursos** (HECHO, sin SQL nuevo: `resources.js` nuevo; game.js: `startBuild` ahora es async, `instantBuildOrUpgrade`, `startTrain`, `doResearchNode`, `buyGemPack`, `withdrawFromDeposit`, `useBag`, `tutClaim`, botín PvP y `adminAddRes` usan resSpend/resEarn; alliance.js: `allianceDonate`; index.html: script, `resInit` en el arranque, `advanceSimulation` con `resSkipLocalProd` e informe offline con `resBootBefore`; `state.resOutbox` en `sanitizeState`). Probado en Node con servidor simulado (30 comprobaciones: modo local, espejo, trampa en localStorage, gasto sin saldo, motivo inválido, refs repetidos, rechazo/tope por hora que revierte, sin red, doble toque, admin, salto de producción offline). Pendiente de probar por el dueño en el teléfono.
      · Orden de cobro: recursos primero y 💎 después (construcción instantánea e investigación instantánea); si los 💎 fallan se devuelven los recursos (`resRefund`, motivo `refund`). En `startTrain`, si el servidor rechaza el lote, también se devuelven. En la donación a alianza se cobra primero y se devuelve si `guild_contribute` falla.
      · LÍMITE IMPORTANTE: los edificios del servidor (`player_buildings`) se fijan en la 1.ª llamada a `res_get` y NO suben con las mejoras hechas después, así que la producción oficial no crece hasta R4.3c. Los recursos y el gasto ya son oficiales; los niveles de edificio siguen siendo locales.
      · LÍMITE: el motivo `refund` no comprueba en el servidor que lo devuelto se gastara antes (solo acota 100 M). Cerrar en R4.3c (devolver solo lo cobrado por `build_start`/`train`) o R4.4.
      · LÍMITE: si el servidor rechaza un paquete de recursos de 💎 (tope por hora de `gem_pack`) los 💎 ya cobrados no se devuelven; las bolsas, el depósito, misiones y botín PvP siguen informados por el teléfono con topes (R4.4).
      · (Descripción original del bloque:) Crear `resources.js` (mismo estilo que `wallet.js` y `troops.js`; cargar después de troops.js y antes de realm.js; `resInit()` en el arranque de index.html tras `troopsInit`, y añadirlo al orden de carga de «Reglas técnicas»). SQL ya aplicado: `res_get(p_server, p_seed, p_mult)`, `res_spend(p_server, p_reason, p_cost, p_ref)`, `res_earn(p_server, p_reason, p_amounts, p_ref)`, `res_admin_grant(p_server, p_amount)`; todos devuelven `{res:{food,wood,stone,gold}, rates, cap, buildings, ok?, error?}`.
      · `resInit`: llamar `res_get` con `p_seed={res:state.res, grid:[{idx,b,lv}…de state.grid]}` y `p_mult` = multiplicadores actuales (food/wood/stone/gold = `getProdRates()` ÷ producción sin bonos, `cap` = `getMaxCap()` ÷ capacidad sin bonos; mínimo 1). Copiar `res` a `state.res` (espejo) y repetir cada 3 min y al volver a la pestaña, solo si no hay envíos pendientes ni operaciones en vuelo (patrón `troopsMirrorIfSafe`).
      · Producción en pantalla: `advanceSimulation` (index.html ~línea 5135) puede seguir sumando localmente para que se vea fluida; el servidor manda en cada refresco.
      · Gastar: `payRes(cost)` (game.js ~2636) hoy es síncrona. Crear `resSpend(reason, cost, ref)` async (devuelve true/false) y convertir en `async` sus llamadores: construir (game.js ~3171, motivo `build`), construcción instantánea (~3341, `instant_build`), entrenar (~3476, `train`), investigar (~3834, `research`), donar a alianza (alliance.js ~424, `alliance_donate`). Solo entregar lo comprado si el servidor devolvió ok. Sin sesión: modo local de siempre.
      · Ganar: `withdrawFromDeposit` (~3360, `gather`), `useBag` (~2384, `bag`), `tutClaim` (~1913, `quest_reward`), `buyGemPack('res')` (~3592, `gem_pack`; además el 💎 lo cobra `walletSpend`), botín PvP (~4589, `battle_loot`), reembolso (~3482, `refund`). Usar cola persistente `state.resOutbox` (como `walletQueue`/`troopOutbox`), con `ref` único por suceso; sanitizarla en `sanitizeState`.
      · Admin: `adminAddRes` (~3611) pasa a `res_admin_grant`.
      · Casos límite: (1) bolsas y depósito pueden superar el tope del almacén (el servidor ya lo permite); (2) la hora la pone el servidor, no `Date.now()`; (3) mostrar «sin conexión» si falla y NO entregar nada; (4) no cambiar ids ni nombres de funciones existentes.
      · Pruebas: Node con servidor simulado (ver `troops.js` como ejemplo) + una prueba de SQL con el patrón de RLS para cualquier RPC nuevo.
    - [ ] **R4.3c Colas de obras** en el servidor (EN CURSO, en dos partes; arregla el límite de producción de R4.3b):
      - [x] **R4.3c-1 SQL** (HECHO: APLICADO con el conector de Supabase tras una PRUEBA EN SECO que se revirtió sola: migración + usuario simulado con claim/start/plot_busy/skip/claim/instant/tutorial/row2/res_get, todo OK; verificado después: tabla y 4 funciones existen, `anon` sin permiso, 💎 intactos). Texto original: (ESCRITO; NO PROBADO contra una base real porque el entorno no tenía Postgres ni internet). Añade tabla `build_queue`, columnas `building_rules.need_castle/unique_bld/max_lv/first_lv` y `player_buildings.row2`, ajustes en `build_settings` (fórmulas, topes, 2.ª fila, tutorial) y RPC `build_start(p_server,p_idx,p_bld,p_info,p_instant)`, `build_claim(p_server)`, `build_skip(p_server,p_slot)`, `build_unlock_row2(p_server)`. REEMPLAZA `app_private.res_accrue` (termina las obras vencidas en su instante exacto: producción vieja antes del fin, nueva después) y `app_private.res_payload` (ahora añade `queue:[{slot,idx,bld,target_lv,rem,total}]` y `row2`). `p_info` = `{cost_red≤0.4, time_red≤0.6, tutorial}`: el teléfono solo informa reducciones y el servidor las acota; coste y duración los calcula él (fórmulas de `getBuildCost`/`getBuildDuration`). Errores devueltos con `ok:false`: cell_taken, bad_cell, max_level, plot_busy, queue_full, castle_too_low, prereq_building, unique_building, producer_limit, barracks_limit, tutorial_not_allowed, tutorial_done, insufficient_resources, insufficient_gems. Hay una prueba opcional comentada al final del .sql (termina en RAISE EXCEPTION para revertir).
        · Para aplicarlo: Supabase → SQL Editor → pegar todo → Run. Mejor probarlo antes en el proyecto gratuito de PRUEBAS. Después de aplicar, avisar a Claude para hacer R4.3c-2.
        · Mientras NO se aplique, NO subir el cliente de R4.3c-2 (los RPC no existirían).
      - [x] **R4.3c-2 Cliente de obras** (HECHO, pendiente de probar por el dueño en el teléfono; sin SQL nuevo). `resources.js`: `resCall`, `buildInfo`, `buildStart`, `buildSkip`, `buildUnlockRow2`, `buildClaim` (silencioso, pausa de 4 s), `buildErrorText`, `resApplyBuild` (copia `queue`→`state.buildQueues`, `row2`→`state.row2Unlocked`, `buildings`→`state.grid[i].bld/lv`; ignora respuestas más viejas por `server_now`; la 1.ª vez descarta sin avisar obras locales que el servidor no conoce; avisa «✅ … listo» cuando una obra sale de la cola). `game.js` (solo con sesión, `resServerMode()`): `startBuild`, `instantBuildOrUpgrade`, `skipBuildQueue`, `unlockRow2`, `finishBuildTask` (→ `buildClaim`), `adminFinishTimers` (no toca obras) y `applySpeedupBank` (no acelera obras en local). Sin sesión todo sigue local. Probado en Node con servidor simulado: `test_r43c2_obras.js` (9 grupos de comprobaciones OK).
        · EFECTOS QUE EL DUEÑO DEBE SABER: (1) el nivel que dice el servidor SIEMPRE gana: un edificio local más alto que el del servidor baja al del servidor; (2) la obra local en curso de antes de R4.3c-2 se descarta (no hay devolución); (3) quien ya había desbloqueado la 2.ª fila en local debe volver a pagarla o usar `UPDATE public.player_buildings SET row2 = true WHERE user_id = '...';`; (4) los aceleradores banqueados (`speedupMin`) ya no acortan obras en modo servidor; (5) Libros de guerra/Sellos de Bóveda siguen locales.
        · (Texto original del bloque:) `resources.js`: `buildStart(idx,bldId,{instant})` → `build_start` con `p_info` = `{cost_red: min(0.4, getHeroSpecPct('build_cost')/100), time_red: techReduction(≤0.45)+getHeroSpecPct('build_time')/100+titleMod('build') (el servidor añade el Centro de Tec.), tutorial: isTutLocked()}`; `buildSkip(slot)`, `buildUnlockRow2()`, `buildClaim()`. `resApply` debe copiar también `data.queue` → `state.buildQueues[slot]` ({idx,bld,targetLv,rem,total}), `data.row2` → `state.row2Unlocked` y `data.buildings` → `state.grid[idx].bld/lv` (solo bld y lv; no tocar slot/ghost/need) en modo servidor. `game.js`: `startBuild` e `instantBuildOrUpgrade` dejan de llamar a `resSpend('build'|'instant_build')` y usan `buildStart` (el coste lo muestra y cobra el servidor; con `data.ok === false` mostrar el aviso según `error`); `skipBuildQueue` → `buildSkip`; `unlockRow2` → `buildUnlockRow2`; `finishBuildTask` en modo servidor → `buildClaim` (el servidor decide si ya terminó; si no, esperar); `adminFinishTimers` no termina obras en modo servidor. Mirror de edificios cada 3 min con el resto. Los Libros de guerra/Sellos de Bóveda siguen locales. Quitar el motivo `refund` de `build` (ya no hace falta). Probar en Node con servidor simulado + una prueba de SQL con el patrón de RLS.
    - [x] **R4.3d Investigación** (nodos, costes, cola) en el servidor (HECHO en dos partes; dic 2026, Claude; pendiente de probar por el dueño en el teléfono):
      - [x] **R4.3d-1 SQL** (HECHO: **APLICADO** el 3 dic 2026 con migración `reino_r4_3d_investigacion_servidor`; verificado después: 33 nodos en `tech_rules`, 17 ajustes `tech_*`/`seed_tech_lv_max`, tablas con RLS, las 5 RPC solo para `authenticated` (`anon` sin permiso), `res_rates`/`res_advance`/`res_accrue`/`res_payload` reemplazadas, y PRUEBA EN SECO repetida tras aplicar con usuario simulado —tech_get con seed acotado a max_lv, research_start con coste/duración del servidor y reducciones acotadas, research_skip con 💎, requisito `locked/parent`, regresión `build_claim`— todo OK y revertido sin dejar datos). Texto original: (ESCRITO y PROBADO EN SECO). Archivo `supabase_reino_r4_3d.sql`. Añade `tech_rules` (33 nodos, copia de BRANCH_NODES), `player_tech` (niveles oficiales), `research_queue` (una a la vez), ajustes `tech_*` en `build_settings`, RPC `tech_get(p_server,p_seed)`, `research_start(p_server,p_node,p_info,p_instant)`, `research_claim(p_server)`, `research_skip(p_server)` y `tech_admin_set(p_server,p_levels)`. REEMPLAZA `res_rates` (ahora 3 parámetros), `res_advance` (4), `res_accrue` y `res_payload`: la producción por investigación (prod_*) y la capacidad (log_store) las calcula el SERVIDOR con los niveles oficiales y todo se reparte en el instante exacto en que termina cada obra o investigación; `res_payload` añade `tech` (niveles o null) y `research` (en curso o null). `p_info` = `{cost_red≤0.4, time_red≤0.5}` (héroes/títulos; el servidor suma Tiempo Investigación con SUS niveles). Errores con `ok:false`: no_tech, max_level, research_busy, locked (need: military|parent|node|warhall), insufficient_resources, insufficient_gems, no_research.
        · PRUEBA EN SECO (se revirtió sola): seed acotado, coste/duración (prod_food Nv.3 = 4.800 comida + 2.880 madera, 55 s con Tiempo Inv. Nv.1), cola ocupada, acelerar (6 💎), requisitos (padre, T3→T4, Sala de Combate), completar por tiempo, instantánea (💎 = 10+5·nivel+⌈s/10⌉), reducciones acotadas y regresión de `build_start`/`build_skip`: OK. La prueba encontró un fallo real (nodos no enviados salían al nivel máximo del seed por un NULL) y ya está corregido en el archivo; falta repetir la prueba después de aplicar.
        · COMPATIBILIDAD: un jugador SIN fila en `player_tech` (cliente viejo) funciona como antes. Aplicar este SQL no cambia nada hasta que el cliente llame a `tech_get`.
        · YA APLICADO: no hace falta pegarlo otra vez (queda como respaldo idempotente). Siguiente: R4.3d-2 (cliente). Aplicar este SQL no cambia nada para los jugadores hasta que el cliente llame a `tech_get`.
        · LÍMITES: log_build, log_train, log_cap, log_heal, log_speed, march_cap, gath_* y la rama militar (ataque/defensa/salud) aún se aplican en el teléfono con el nivel oficial; el servidor no los usa para validar (siguiente mini-bloque). Quien ya investigó en local conserva solo hasta `seed_tech_lv_max` (2) por nodo la 1.ª vez (admins sin tope).
      - [x] **R4.3d-2 Cliente de investigación** (HECHO 3 dic 2026, Claude; sin SQL nuevo; pendiente de probar por el dueño en el teléfono). `resources.js`: `techInit` (va DESPUÉS de `resInit`; llama `tech_get` con los niveles locales como siembra y, al activarse, vuelve a llamar `res_get` para guardar los multiplicadores nuevos), `techStart`, `techSkip`, `techClaim` (silencioso, pausa de 4 s), `techInfo`, `techErrorText`, `techServerMode()` (= hay sesión Y el servidor ya tiene la cuenta de investigación), `resApplyTech` (copia `tech`→`state.tech` y `tier2Unlock…tier5Unlock` desde `army_t2…t5`; `research`→`state.research`; ignora respuestas viejas por `server_now`; avisa «✅ … completado»), `resRetryTick` (latido de 20 s: reintenta `techInit` solo si falló por falta de red, no si el servidor rechazó). `resMult()` en modo servidor informa SOLO héroes×títulos y `cap`=1. `game.js` (solo con `techServerMode()`): `doResearchNode`, `skipResearch`, `finishResearch` (→ `techClaim`), `adminFinishTimers` (no toca la investigación) y `applySpeedupBank` (no acelera la investigación en local). `index.html`: `techInit()` en el arranque tras `resInit()`. Sin cuenta de investigación en el servidor (o sin red/SQL) todo sigue LOCAL como antes. Probado en Node con servidor simulado: `test_r43d2_investigacion.js` (50 comprobaciones: modo local, siembra acotada, el nivel del servidor gana, multiplicadores sin investigación, empezar/ocupada/requisito/sin recursos, acelerar, instantánea, terminar por tiempo, pausa del claim, respuesta vieja, servidor sin cuenta, sin red, reintento, rechazo sin reintentos, investigación local previa descartada; además compara los 33 ids de `BRANCH_NODES` con `tech_rules` del SQL).
        · EFECTOS QUE EL DUEÑO DEBE SABER: (1) el nivel que dice el servidor SIEMPRE gana: la 1.ª vez un jugador normal conserva como máximo `seed_tech_lv_max` (2) por nodo, lo demás se pierde (admins sin tope); (2) la investigación local en curso de antes se descarta (sin devolución); (3) los aceleradores banqueados ya no acortan la investigación en modo servidor; (4) el coste que se ve en pantalla lo calcula el teléfono, pero el que se cobra es el del servidor (si difieren, manda el servidor).
        · (Texto original del bloque:) `resources.js`: `techInit` (tech_get con `p_seed={levels:state.tech}` tras `resInit`), `techStart(nodeId,{instant})`, `techSkip`, `techClaim`, `resApply` copia `tech`→`state.tech` (y `tier2Unlock…tier5Unlock` desde army_t2…t5) y `research`→`state.research` ({nodeId,nextLv,rem,total}); ignorar respuestas más viejas por `server_now`. `game.js` (solo con `resServerMode()`): `doResearchNode`, `skipResearch`, `finishResearch` y `adminFinishTimers` pasan por el servidor (no tocar el modo local). `p_mult` de `res_get`: con tech del servidor enviar SOLO héroes×títulos (sin investigación) y `cap`=1. Costes y 💎 los dice el servidor. Probar en Node con servidor simulado (patrón de `test_r43c2_obras.js`).
  - [ ] **R4.4 Recompensas en el servidor**: cada fuente de 💎 (campaña, jefes, misiones, torre…) se calcula en el servidor y se retiran los topes provisionales. (PLANIFICADO el 3 dic 2026, Claude, sin tocar código; el dueño pidió «solo planificar». Se hace en mini-bloques; tomar el primer `[ ]`.)
    · INVENTARIO de las 13 fuentes de 💎 que hoy llaman `walletEarn` (game.js; el servidor solo acota por `wallet_rules`: máximo por motivo + tope por hora + tope diario 20.000 + sin repetir por `ref`): `expedition` (grantReward ~790), `battle_loot` (agrupaciones ~1093: 25/15/12/8 según tipo; Coliseo ~4538: 12 fijo, sin ref), `campaign_stage` (~1393: `(10+2n)` ×1 la 1.ª vez o ×0.25; y 50 por primer Jefe con ref `boss:n` ~1400), `hero_story` (~1611: `HERO_STORY_GEMS[k]` = 50/100/200/350/500, ref `story:id:k`), `quest_reward` (tutorial ~1916 con ref `tut:paso`; misiones ~3575 `q.gems` SIN ref), `tower_level` (~1991: `gemsPerLevel×nivel` ×1/×0.25), `camp_tile` (~3106: `tile.gems||10`), `bank_payout` (~3629, YA validado contra su depósito), `daily_mail` (~4123: suma de `col.pending` del Coliseo, que es local), `pvp_raid` (~4687: `pvp.reward.gems||10`), `sweep` (~4978: gems × veces).
    · LÍMITE DE FONDO: lo que depende de GANAR un combate (campaña, torre, barridos, botín, pvp, Coliseo) solo se valida de verdad cuando el combate corra en el servidor. Antes se puede cerrar: importes inventados (el servidor pone la fórmula), repetición (refs) y saltarse el orden (nivel n solo si n ≤ superado+1).
    - [x] **R4.4a Importes fijos por catálogo** (HECHO 3 dic 2026, Claude; pendiente de probar por el dueño en el teléfono). SQL YA APLICADO (migración `reino_r4_4a_recompensas_fijas`; respaldo en `supabase_reino_r4_4a.sql`, idéntico a la base: mismo hash de las 82 filas): tabla `reward_catalog` (key = el mismo ref de siempre: `story:<héroe>:<k>`, `tut:4`, `boss:<n>`, `q:<id>`; con `req` para las misiones principales: castle_lv / any_bld_lv / food / troops, que el SERVIDOR comprueba con SUS datos) y RPC `reward_claim(p_server, p_key, p_period)` (el importe lo pone el servidor; una sola vez; diarias/semanales con el día / lunes que manda el teléfono, aceptado solo si es hoy±1 día UTC o un lunes de los últimos 8 días, y sin cobrar un periodo más viejo que otro ya cobrado). CLIENTE: `wallet.js` → `walletClaim(key, importeVisible, period?)` (cola `state.walletQueue` con entradas `kind:'claim'`; el importe del teléfono es solo provisional y el saldo oficial lo corrige; si el servidor rechaza o ya estaba pagado se revierte, y si no aprueba el requisito avisa «El servidor no aprobó esa recompensa»). `game.js`: `claimHeroStory`, `tutClaim`, `claimQuest` (con `periodKeys().day/.week` en diarias/semanales) y el primer jefe de `endCampaignBattle` usan `walletClaim`. Probado: `test_r44a_recompensas.js` (42 comprobaciones: catálogo SQL vs index.html/game.js, importes y requisitos, trampa de importe, duplicados, clave inventada, requisito no cumplido, sin red, periodos con la `periodKeys()` real) y prueba en seco con usuario simulado contra la función real de la base (revertida sola). EFECTOS QUE EL DUEÑO DEBE SABER: (1) «Soberano Supremo» (Castillo Nv.25) ahora paga los 5.000 💎 que muestra el juego (antes `wallet_earn` los recortaba a 2.000). (2) Las misiones principales solo pagan si el SERVIDOR ve el requisito cumplido (castillo, comida 150, 6 tropas, edificio Nv.2); si el servidor discrepa, la misión queda marcada como reclamada en el teléfono pero no paga (aparece el aviso). (3) El día de las diarias es el del aparato (±1 día UTC); la semana empieza el lunes. LÍMITES: que el héroe tenga ★, que la misión diaria/semanal esté cumplida y que el jefe se haya vencido sigue informándolo el teléfono (R4.4b y combates en el servidor); `wallet_earn` sigue abierto a esos motivos hasta R4.4f. Estos pagos no cuentan para el tope diario de 20.000. (Texto original del bloque:) tabla `reward_catalog(reason,key,gems)` copiada del juego (historia de héroes, pasos del tutorial, misiones con `q.gems`, primer jefe 50) y RPC `reward_claim(p_server,p_reason,p_key,p_ref)`: el SERVIDOR busca el importe (el teléfono ya no lo dice), paga una sola vez por ref y reutiliza `wallet_ledger`. Misiones: añadir ref (`q:<id>` único; diarias/semanales con la clave de día/semana que pone el servidor) porque hoy `quest_reward` no tiene ref y solo lo frena el tope. Cliente: `walletClaim(reason,key,ref)` en wallet.js y cambiar esos 4 puntos de game.js. LÍMITE: que el héroe tenga ★ o la misión esté cumplida sigue informándolo el teléfono.
    - [ ] **R4.4b Progreso mínimo en el servidor** (`player_progress`: etapa de campaña superada, nivel de torre superado, jefes cobrados): el servidor calcula `(10+2n)` y `gemsPerLevel×nivel` con la regla de «1.ª vez ×1, repetición ×0.25» y rechaza n > superado+1 y repeticiones demasiado seguidas (tiempo mínimo por etapa). Cubre `campaign_stage` y `tower_level`.
    - [ ] **R4.4c Barridos** (`sweep`): el servidor cuenta los barridos disponibles por día (y la energía si se mueve allí) y paga `per.gems × veces` solo de etapas ya superadas según R4.4b.
    - [ ] **R4.4d Botín y PvP** (`battle_loot`, `pvp_raid`, Coliseo): importes por tipo de objetivo calculados por el servidor y ligados a un ataque real ya registrado (`pvp_attacks` de R3 para PvP; agrupaciones/Coliseo con ref único y tope por tipo). Depende de que R3 ya valida el ataque.
    - [ ] **R4.4e Resto** (`expedition`, `camp_tile`, `collection_daily`, `daily_mail`): `daily_mail` necesita que la lista pendiente del Coliseo viva en el servidor; `camp_tile` y `expedition` con tabla de importes por nivel/tipo y ref por casilla/expedición.
    - [ ] **R4.4f Cierre**: cuando todas las fuentes pasen por RPC propios, REVOCAR `wallet_earn` a `authenticated` (como se hizo con `wallet_sync`), quitar los topes provisionales de `wallet_rules` que ya no hagan falta y borrar el aviso «recompensas las calcula el teléfono» de «Límites conocidos».

### Bloques añadidos por el dueño
- [ ] **R5 Todo por el servidor** (pedido del dueño): lo que afecta a la competición debe tener su verdad en Supabase: 💎 (hecho R4.1), tropas (R4.2), recursos y edificios con colas (R4.3), recompensas/combates (R4.4), héroes/investigación/poder. El teléfono solo guarda copia para mostrar y una cola de envíos pendientes. NO es posible ni útil quitar todo localStorage: el juego necesita memoria para dibujarse y Supabase guarda su sesión ahí; lo que se elimina es que sea la FUENTE de la verdad. Lo no competitivo (preferencias, tutoriales, vista del mapa) puede quedar local. Guardado en la nube (copia de seguridad entre dispositivos) NO da seguridad por sí solo: es un extra aparte.
- Decisión de infraestructura (dic 2026): Supabase solo es suficiente para este juego por turnos/temporizadores. NO conectar un segundo Supabase como respaldo de datos (dos bases no comparten transacciones). SÍ crear un segundo proyecto gratuito SOLO de pruebas (plan gratis permite 2 proyectos activos). Cloudflare Pages es opcional para alojar los archivos estáticos (mejor que depender del egress de Supabase) y Workers/Turnstile para anti-bots; no lo necesita hasta tener muchos jugadores.
- [ ] **R6 Pantalla inicial (Splash + Login)** (pedido del dueño, estilo Honor of Kings / Minecraft China; se hace en bloques para no tocar el código existente):
  - [x] **R6.1 Pantalla y botones** (HECHO: `splash.js` nuevo + una línea `<script src="splash.js">` en index.html justo después de auth.js; auth.js, game.js y el resto NO cambian). Video de fondo a pantalla completa (autoplay, loop, muted, playsinline) con degradado oscuro de respaldo, adaptado a vertical/horizontal (`object-fit: cover`; `fondo-vertical.mp4` opcional), logo/título dorado, fase 1 con barra de progreso, % y mensajes dinámicos (botones ocultos), fase 2 con «Continuar con Google» (destacado), «Iniciar sesión / Registrarse con Correo» (panel con correo y contraseña; el registro pide nombre de jugador ≥3 y contraseña ≥6) y «Entrar como Invitado». Usa `signInWithOAuth({provider:'google'})`, `signInWithPassword`/`signUp` y `signInAnonymously()` con el cliente de auth.js (URL y clave publishable ya están en auth.js). Sin Facebook. Probada la lógica del progreso en Node (8 comprobaciones); la parte visual y el login real NO se han probado en navegador (el entorno no tiene navegador ni internet): el dueño debe probarla en el celular y en PC.
    · Si ya hay sesión guardada: tras la carga la pantalla se desvanece y se ve el selector de servidor de auth.js. Al volver de Google o tras iniciar con correo/invitado la pantalla se salta.
    · Invitado: `accountName` de auth.js lo llama «Jugador» y `user.email` viene vacío (ya se maneja). Una cuenta anónima se pierde si se borra el navegador (ofrecer «vincular con Google» sería un bloque futuro).
  - [x] **R6.2 Configuración de Supabase (HECHO por el dueño: Google ya conectado)**: (1) Authentication → Sign In / Providers → activar **Google** (Client ID y Secret de Google Cloud; en Google Cloud la URI de redirección autorizada es `https://irufnbzujueqohwlgyqe.supabase.co/auth/v1/callback`); (2) activar **Allow anonymous sign-ins**; (3) Authentication → URL Configuration: Site URL = la dirección de GitHub Pages del juego y añadirla también en Redirect URLs; (4) subir `fondo.mp4` a la raíz del repositorio (junto a index.html).
  - [x] **R6.2-fix Girar el teléfono en la pantalla de carga** (HECHO, solo `splash.js` + 2 líneas CSS en `index.html`; sin SQL). Síntomas: al girar durante la carga el HUD y los botones salían gigantes o desaparecían y el video quedaba por encima. Causas y arreglo: (1) faltaba `text-size-adjust:100%` (Android/iOS inflan el texto al girar) → añadido en `index.html` (1.1) y en `splash.js`; (2) `100dvh` podía quedarse con el alto viejo → `splash.js` mide el alto real en `--cok-vh` (resize, orientationchange, visualViewport) y `#app` tiene `height:100%` de respaldo; (3) el video seguía pintado encima → `closeSplash()` lo detiene (`pause`, quita `src`, `load`) y elimina la capa; (4) al girar se cambia entre `fondo-vertical.mp4` y `fondo.mp4` y se lanzan eventos `resize` (120/400/900 ms) para que mapa y HUD se midan de nuevo; (5) horizontal: la pantalla de carga usa dos columnas compactas con scroll interno. NO PROBADO en un celular real (el entorno no tiene navegador): el dueño debe girar el teléfono en la carga, en los botones y justo al entrar al juego.
  - [x] **R6.2-fix2 Doble pantalla de acceso y contraseña guardada** (HECHO, solo `splash.js`). (1) El acceso antiguo de `auth.js` (`#cok-auth-gate`) se asomaba debajo de la pantalla nueva: ahora se oculta con `visibility:hidden` mientras `#cok-sp` esté abierta y se libera en `closeSplash()`; además `#cok-sp` nunca es más corta que la ventana. (2) El panel de correo es un `<form>` real (`name`, `autocomplete="username"`/`current-password`, botón `type=submit`) y tras iniciar sesión se llama `navigator.credentials.store(PasswordCredential)` para que Chrome/Android ofrezca guardar y luego autocompletar. NO PROBADO en celular real.
  - [ ] **R6.3 Pulido opcional** (SOLO si el dueño lo pide): logo en imagen, música/sonido al tocar, video vertical dedicado, pantalla de «Toca para comenzar», vincular cuenta de invitado con Google, idioma. Siempre dentro de `splash.js`/`SPLASH_CFG`.
(Escribir aquí nuevas ideas, una línea cada una. Ejemplo: `- [ ] **R5 Nombre**: qué debe hacer`)

## Plan gratuito de Supabase (todo el proyecto es 100% gratis)
- Realtime: ~200 conexiones simultáneas y 2 M mensajes/mes. Con 500+ jugadores registrados está bien, pero >200 conectados a la vez requeriría plan Pro.
- Base de datos 500 MB: las tablas del juego son pequeñas. "Leaked password protection" es solo del plan Pro: ignorar ese aviso.
- Seguridad real del estado (diamantes/tropas) llega con R4; hasta entonces el modo admin y los datos locales se protegen solo en la interfaz.

## Ahorro de cuota Realtime/egress (plan gratuito)
- Realtime SOLO para INSERT/DELETE de realm_castles y para ataques recibidos (pvp_attacks filtrado por defender_id). NO suscribirse a UPDATE de realm_castles: con N jugadores serían N² mensajes.
- La lista de jugadores se pide al entrar y cada 5 min SOLO si el jugador mira el Reino. Latido (realm_touch_castle) cada 10 min.
- Admins: tabla app_admins (por user_id exacto: mikedurand67@gmail.com y jennifergavidia83@gmail.com). No dar admin por nombre.

---

# PLAN ADICIONAL — REDISEÑO VISUAL DE HUD (NO ALTERA EL PLAN TÉCNICO)

> **IMPORTANTE: este plan se añade como una cola independiente. No sustituye, reordena, marca como hecho ni cancela ninguno de los bloques técnicos R1–R6, R4.x o R5 definidos anteriormente.**
>
> El plan técnico original de `PLAN DE BLOQUES` conserva su prioridad y su estado actual. Claude debe continuar ese plan como hasta ahora cuando el dueño pida continuar el desarrollo técnico. El rediseño visual solo comienza cuando el dueño lo solicite expresamente diciendo: **«Inicia el plan de rediseño visual de HUD»**.
>
> Una vez iniciado, ejecutar únicamente el siguiente subbloque visual pendiente por cada solicitud. No ejecutar varios subbloques en una misma petición. No interpretar los `[ ]` de esta sección como parte de la cola técnica R1–R6.

## Objetivo visual

Ordenar y modernizar la interfaz de Conqueror of Kingdoms para teléfonos Android en orientación vertical, dentro del navegador web. Estética medieval elegante, azul oscuro y dorado, paneles diferenciados, botones táctiles y el castillo/mapa como protagonista. Evitar HUD superpuestos, huecos innecesarios, textos cortados y controles que tapen edificios.

## Reglas específicas de este plan

1. Es un trabajo de presentación y distribución; no es una migración de Supabase ni una nueva fase anti-trampas.
2. No modificar tablas, SQL, RPC, RLS, Edge Functions, credenciales ni datos de Supabase.
3. No cambiar autenticación, sesión, selector de servidor ni `auth.js`, salvo que un ajuste estrictamente visual lo requiera y se conserve su comportamiento.
4. No desactivar el tutorial de la Princesa Jess.
5. No borrar ni reiniciar `localStorage`, IndexedDB, partidas, perfiles, colas ni progreso.
6. No reemplazar el mapa dinámico por una imagen o fondo estático.
7. No inventar botones, contadores, recursos, accesos ni pantallas. Solo reorganizar elementos y funciones que existan en el código.
8. No cambiar IDs, clases, nombres de funciones, eventos, propiedades de estado ni claves persistentes salvo necesidad demostrada. Si fuera imprescindible, actualizar todas las referencias afectadas y documentarlo.
9. No quitar comentarios guía existentes (QUÉ ES / EDITAR / REEMPLAZAR / NO TOCAR).
10. Trabajar siempre sobre la versión más reciente de todos los archivos, incluyendo los archivos adicionales que realmente existan en el repositorio. La lista de archivos de este documento es orientativa y no autoriza a ignorar `alliance.js`, `sync.js`, `realm.js`, `wallet.js`, `troops.js`, `resources.js`, `splash.js`, `admin.js` u otros módulos existentes.
11. Antes de editar un bloque, revisar qué archivos y módulos participan. Modificar únicamente los imprescindibles.
12. No hacer commit, push ni publicar en GitHub sin autorización expresa.
13. No afirmar que se probó visualmente en Android o en GitHub Pages si no se hizo realmente.

## Entrega obligatoria de cada subbloque visual

- Entregar archivos COMPLETOS (nunca fragmentos) y coherentes entre sí. Solo se entregan los archivos NECESARIOS: los que se modificaron en ese subbloque, más `ESTADO_REDISENO_VISUAL.md` y `CLAUDE.md` actualizados. No volver a incluir los que no cambiaron (el video `fondo.mp4` y las imágenes pesan mucho y agotan el límite).
- **Marcar el avance (obligatorio):** al terminar un subbloque, poner `[x]` y la fecha en la «Lista de control» de este archivo (`CLAUDE.md`) y en `ESTADO_REDISENO_VISUAL.md`, y escribir quién lo hizo (Claude, Gemini u otra IA). Así cualquier otra IA sabe que ya está hecho y toma el primer `[ ]`. Si la prueba falla o queda a medias, NO marcarlo: dejar `[ ]` y anotar el motivo.
- Actualizar `ESTADO_REDISENO_VISUAL.md` con: último subbloque completado, siguiente pendiente, archivos modificados, resumen, pruebas ejecutadas, pruebas no realizadas y problemas conocidos.
- Entregar UN ZIP con esos archivos necesarios, con las mismas rutas que tienen en el repositorio (en la raíz del ZIP, sin carpeta extra), para que el dueño los suba a `main` y sustituyan a los anteriores. Excepción: V16 genera el ZIP del proyecto completo.
- Mantener los nombres y rutas exactos que espera el proyecto/GitHub Pages.
- Ejecutar `node --check` en todos los JavaScript modificados y las pruebas pertinentes disponibles.
- Revisar el diff para detectar borrados o cambios accidentales.
- Si no se puede generar un ZIP o ejecutar una prueba, decirlo claramente y no fingir que se hizo.
- Detenerse al terminar cada subbloque y esperar la siguiente orden.

## Lista de control del rediseño visual (MARCAR AL TERMINAR · para cualquier IA)

> Regla: la IA que termine un subbloque cambia `[ ]` por `[x]` aquí y en `ESTADO_REDISENO_VISUAL.md`, con fecha e IA. La siguiente IA ejecuta SOLO el primer `[ ]`. Estos marcadores no tienen relación con la cola técnica R1–R6.

- [x] V1 Inventario de HUD · [x] V2 Sistema visual base · [x] V3 Perfil · [x] V4 Servidor y Mi cuenta · [x] V5 Recursos · [x] V6 Mapa
- [x] V7 Controles del mapa · [x] V8 Colas · [x] V9 Accesos laterales · [x] V10 Ventanas · [x] V11 Navegación inferior
- [x] V12 Tutorial de la Princesa Jess (dic 2026, Claude)
- [x] V13 Notificaciones, cofres e indicadores (dic 2026, Claude)
- [x] V14 Adaptación a Android vertical (dic 2026, Claude)
- [x] V15 Integración entre módulos (dic 2026, Claude)
- [x] V15b Elementos de la imagen de referencia con «Próximamente» (dic 2026, Claude; autorizado por el dueño)
- [x] V15c Recursos arriba, nivel del castillo en el avatar y limpieza de la parte baja (dic 2026, Claude)
- [x] V15d Cabecera nueva, Aventura en la barra y limpieza real de HUD (dic 2026, Claude)
- [x] V16 Auditoría y paquete final (dic 2026, Claude) — plan visual completo

## Cola independiente de subbloques visuales

Estado visual: `[ ]` pendiente · `[x]` completado. Estos marcadores solo pertenecen a este plan visual.

### V1 — Inventario de HUD sin modificar código

Analizar `index.html` y todos los módulos que interactúen con la interfaz. Identificar cabecera, perfil, servidor, recursos, mapa, controles, colas, accesos laterales, navegación inferior, tutorial, ventanas, modales, notificaciones y temporizadores. Localizar IDs, clases, funciones, eventos, `position: fixed/absolute`, `z-index`, `pointer-events` y dependencias entre archivos. No modificar código. Crear `MAPA_DE_HUD.md` y `ESTADO_REDISENO_VISUAL.md`.

### V2 — Sistema visual base

Preparar una base CSS coherente y reutilizable: paleta azul oscuro/dorado, fondos, tipografía, jerarquía de texto, espaciados, tamaños, bordes, radios, sombras moderadas, botones, paneles, ventanas, breakpoints y áreas seguras. No reorganizar aún todos los HUD ni cambiar la lógica del juego. Evitar reglas duplicadas o contradictorias.

### V3 — Perfil del jugador

Rediseñar únicamente el HUD del perfil superior izquierdo. Conservar y mostrar solo los datos que realmente existan: avatar, nombre, nivel, poder, VIP y experiencia. Mantener datos, funciones y eventos originales. No cambiar autenticación ni progreso.

### V4 — Servidor y Mi cuenta

Ordenar únicamente el área superior central/derecha con la información real del servidor y el acceso Mi cuenta. Conservar el panel y comportamiento existentes de `auth.js`; no crear otra autenticación ni modificar Supabase. Evitar que se superponga con el perfil en pantallas estrechas.

### V5 — Barra de recursos

Ordenar únicamente los recursos reales. Conservar iconos, cantidades, capacidades, producción, actualizaciones y accesos funcionales. No inventar recursos ni cambiar sus cálculos. Asegurar que cifras y etiquetas sean legibles en móviles estrechos.

### V6 — Área central del mapa

Ajustar únicamente el contenedor y la distribución del mapa de ciudad/reino para aprovechar el espacio disponible. Mantener mapa dinámico, castillo, edificios, parcelas, murallas, terreno, cuadrícula, coordenadas, zoom, desplazamiento, selección e interacciones. No tocar el formato de partidas guardadas ni sustituir el mapa por una imagen.

### V7 — Controles del mapa

Reorganizar únicamente los controles existentes para acercar, alejar, centrar, restablecer zoom y cambiar entre ciudad/reino, si están implementados. Conservar sus funciones y hacerlos cómodos al tacto sin tapar edificios importantes.

### V8 — Colas y actividades en curso

Ordenar únicamente las colas reales de construcción, entrenamiento, investigación y otras actividades existentes. Mostrar solo datos disponibles: icono, nombre, nivel/cantidad, tiempo restante, progreso y acceso a detalles. Hacer el panel compacto y contraíble si es compatible. No duplicar temporizadores ni alterar la lógica.

### V9 — Accesos laterales

Reorganizar solo los accesos que existan realmente: eventos, misiones, recompensas, gremio, correo, actividades u otros. Unificar iconos y etiquetas, usar indicadores discretos y permitir contraer el panel si resulta útil. No inventar funciones ni eliminar accesos funcionales.

### V10 — Ventanas y paneles emergentes

Unificar la presentación de ventanas existentes: cabecera, título, contenido, botones, cierre y scroll interno. Evitar que se salgan de pantalla, queden ocultas detrás de otros HUD o no puedan cerrarse. Conservar contenido, formularios y lógica.

### V11 — Navegación inferior

Ordenar la navegación inferior usando exclusivamente destinos funcionales que existan. Ciudad, Reino, Héroes, Ejército, Gremio y Más son solo referencias: no crear pantallas vacías. Mantener navegación, estado activo y retorno. Evitar que la barra tape el mapa.

### V12 — Tutorial de la Princesa Jess

Rediseñar solo la presentación del tutorial. Conservar retrato, mensajes, progreso, lecciones, objetivos y restricciones. Hacerlo compacto y contraíble si es compatible. No ocultar el castillo, bloquear el renderizado del mapa ni desactivar el tutorial.

### V13 — Notificaciones, cofres e indicadores

Ordenar solo las notificaciones, insignias, avisos, cofres y temporizadores que ya existan. Evitar que tapen iconos o textos. No inventar recompensas, contadores ni temporizadores.

### V14 — Adaptación a Android vertical

Revisar distintas anchuras y alturas móviles. Corregir desbordamiento horizontal, textos cortados, botones demasiado pequeños, HUD superpuestos, paneles fuera de pantalla y espacios vacíos excesivos. Respetar áreas seguras superior/inferior, scroll interno, teclado virtual y controles táctiles. No cambiar mecánicas ni datos.

### V15 — Integración entre módulos

Auditar que los cambios visuales sigan siendo compatibles con `index.html`, `game.js`/`Game.js` (según el nombre real), `map.js`, `auth.js` y todos los demás módulos existentes que interactúen con la interfaz. Comprobar IDs, funciones, eventos, selectores, clases, orden de carga, inicialización, renderizado del mapa/HUD, tutorial y autenticación. Corregir solo problemas introducidos por este plan visual; no hacer refactorizaciones generales ni cambiar Supabase.

### V16 — Auditoría y paquete final del rediseño

Revisar el proyecto completo y ejecutar pruebas disponibles: sintaxis JavaScript, validación HTML si hay herramienta, IDs duplicados, referencias a funciones inexistentes, rutas, orden de scripts y pruebas automatizadas. Hacer prueba visual solo si hay navegador disponible. Comprobar que autenticación, mapa, partidas, edificios, recursos, colas, tutorial y módulos adicionales se conservan.

Generar `Conqueror_of_Kingdoms_REDISENO_VISUAL.zip` con el proyecto completo y documentación `README_REDISENO_VISUAL.md`, `INFORME_PRUEBAS_REDISENO.md`, `HISTORIAL_REDISENO.md` y `ESTADO_REDISENO_VISUAL.md`. Explicar cómo sustituir archivos en GitHub Pages sin ejecutar SQL ni borrar datos de Supabase. No publicar sin autorización.

## Cómo reanudar el rediseño visual

Cuando el dueño diga **«Inicia el plan de rediseño visual de HUD»** o **«Continúa con el siguiente bloque visual»**:

1. Leer este plan y `ESTADO_REDISENO_VISUAL.md`.
2. Confirmar que están disponibles los archivos actuales del proyecto.
3. Ejecutar solo el primer subbloque visual `[ ]` pendiente.
4. No cambiar el estado de los bloques técnicos R1–R6.
5. Entregar ZIP completo, actualizar el estado visual y detenerse.

Si el dueño pide «continúa con el desarrollo técnico», volver al `PLAN DE BLOQUES` original y seguir su primer pendiente. Los dos planes tienen estados separados y nunca deben marcarse mutuamente como completados.
