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
- Entregar archivos COMPLETOS, nunca truncados.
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
- `wallet.js`: billetera de 💎 validada por el servidor (R4.1). `state.gems` es solo un espejo; gastar = `await walletSpend(importe, motivo, ref?)` (devuelve true/false, el juego solo entrega lo comprado si es true); ganar = `walletEarn(importe, motivo, ref?)` (se ve al instante y el servidor lo valida; cola persistente `state.walletQueue`). Admin: `walletAdminGrant`.
- `troops.js`: entrenamiento de tropas validado por el servidor (R4.2b). Con sesión, `startTrain`/`finishTrain`/`skipTrain` de game.js pasan por `troopsStart`/`troopsClaim`/`troopsSkip` (RPC troops_train_start/claim/skip). La cola oficial vive en el servidor y se copia al juego al entrar (`troopsInit`, después de `walletInit`) y cada 3 min. `applyTrainedTroops` (game.js) entrega el lote. R4.2c: `troopsLock`/`troopsRelease` (marchas, agrupaciones, trono). R4.2d: cola de salida única `state.troopOutbox` (op: unlock | loss | pvp) con `troopsReportLoss`, `troopsReportPvp`, `troopsBuyPack`, `troopsAdminGrantAll`; `state.troops` es un ESPEJO del inventario oficial (`troopsMirror`: al entrar y cada 3 min, solo si no hay nada pendiente/en vuelo). Sin sesión (pruebas locales) todo funciona en local como siempre.
- `admin.js`: modo Admin SOLO para cuentas en la tabla `app_admins` (se añaden desde el SQL Editor). Las funciones admin* llaman `adminAllowed()`.
- `supabase_multiplayer_fase1.sql`, `supabase_alianzas.sql`, `supabase_prision.sql`, `supabase_reino_r1.sql`, `supabase_reino_r2.sql`, `supabase_reino_r3.sql`, `supabase_reino_r4_1.sql`, `supabase_reino_r4_2a.sql`, `supabase_reino_r4_2c.sql`, `supabase_reino_r4_2d.sql`, `supabase_reino_r4_3a.sql`: SQL ya aplicado (respaldo, idempotente).

## Cómo se aplica el SQL
- Los `supabase_*.sql` de la raíz son el respaldo/documentación de lo YA aplicado en la base. No hace falta volver a ejecutarlos (son idempotentes, pero no es necesario).
- Un SQL nuevo se aplica una sola vez (conector de Supabase o SQL Editor) y se guarda también en la raíz con el nombre del bloque (`supabase_reino_r4_3b.sql`, etc.).

## Reglas técnicas importantes
- Scripts clásicos (variables globales). Orden de carga: catálogos → supabase-js (CDN) → game.js → render/controles → map.js → auth.js → alliance.js → sync.js → wallet.js → troops.js → realm.js → admin.js → arranque (`walletInit` y `troopsInit` van antes de `realmOnlineInit`) (espera `window.COKAuth.ready`).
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
    - [ ] **R4.3b Cliente de recursos** (PRÓXIMO). Crear `resources.js` (mismo estilo que `wallet.js` y `troops.js`; cargar después de troops.js y antes de realm.js; `resInit()` en el arranque de index.html tras `troopsInit`, y añadirlo al orden de carga de «Reglas técnicas»). SQL ya aplicado: `res_get(p_server, p_seed, p_mult)`, `res_spend(p_server, p_reason, p_cost, p_ref)`, `res_earn(p_server, p_reason, p_amounts, p_ref)`, `res_admin_grant(p_server, p_amount)`; todos devuelven `{res:{food,wood,stone,gold}, rates, cap, buildings, ok?, error?}`.
      · `resInit`: llamar `res_get` con `p_seed={res:state.res, grid:[{idx,b,lv}…de state.grid]}` y `p_mult` = multiplicadores actuales (food/wood/stone/gold = `getProdRates()` ÷ producción sin bonos, `cap` = `getMaxCap()` ÷ capacidad sin bonos; mínimo 1). Copiar `res` a `state.res` (espejo) y repetir cada 3 min y al volver a la pestaña, solo si no hay envíos pendientes ni operaciones en vuelo (patrón `troopsMirrorIfSafe`).
      · Producción en pantalla: `advanceSimulation` (index.html ~línea 5135) puede seguir sumando localmente para que se vea fluida; el servidor manda en cada refresco.
      · Gastar: `payRes(cost)` (game.js ~2636) hoy es síncrona. Crear `resSpend(reason, cost, ref)` async (devuelve true/false) y convertir en `async` sus llamadores: construir (game.js ~3171, motivo `build`), construcción instantánea (~3341, `instant_build`), entrenar (~3476, `train`), investigar (~3834, `research`), donar a alianza (alliance.js ~424, `alliance_donate`). Solo entregar lo comprado si el servidor devolvió ok. Sin sesión: modo local de siempre.
      · Ganar: `withdrawFromDeposit` (~3360, `gather`), `useBag` (~2384, `bag`), `tutClaim` (~1913, `quest_reward`), `buyGemPack('res')` (~3592, `gem_pack`; además el 💎 lo cobra `walletSpend`), botín PvP (~4589, `battle_loot`), reembolso (~3482, `refund`). Usar cola persistente `state.resOutbox` (como `walletQueue`/`troopOutbox`), con `ref` único por suceso; sanitizarla en `sanitizeState`.
      · Admin: `adminAddRes` (~3611) pasa a `res_admin_grant`.
      · Casos límite: (1) bolsas y depósito pueden superar el tope del almacén (el servidor ya lo permite); (2) la hora la pone el servidor, no `Date.now()`; (3) mostrar «sin conexión» si falla y NO entregar nada; (4) no cambiar ids ni nombres de funciones existentes.
      · Pruebas: Node con servidor simulado (ver `troops.js` como ejemplo) + una prueba de SQL con el patrón de RLS para cualquier RPC nuevo.
    - [ ] **R4.3c Colas de obras** (RPC build_start/claim/skip: costes y tiempos del servidor con building_rules, requisitos de Castillo, 2.ª fila; el precio de acelerar lo calcula el servidor).
    - [ ] **R4.3d Investigación** (nodos, costes, cola) y entonces los multiplicadores dejan de ser informados por el teléfono.
  - [ ] **R4.4 Recompensas en el servidor**: cada fuente de 💎 (campaña, jefes, misiones, torre…) se calcula en el servidor y se retiran los topes provisionales.

### Bloques añadidos por el dueño
- [ ] **R5 Todo por el servidor** (pedido del dueño): lo que afecta a la competición debe tener su verdad en Supabase: 💎 (hecho R4.1), tropas (R4.2), recursos y edificios con colas (R4.3), recompensas/combates (R4.4), héroes/investigación/poder. El teléfono solo guarda copia para mostrar y una cola de envíos pendientes. NO es posible ni útil quitar todo localStorage: el juego necesita memoria para dibujarse y Supabase guarda su sesión ahí; lo que se elimina es que sea la FUENTE de la verdad. Lo no competitivo (preferencias, tutoriales, vista del mapa) puede quedar local. Guardado en la nube (copia de seguridad entre dispositivos) NO da seguridad por sí solo: es un extra aparte.
- Decisión de infraestructura (dic 2026): Supabase solo es suficiente para este juego por turnos/temporizadores. NO conectar un segundo Supabase como respaldo de datos (dos bases no comparten transacciones). SÍ crear un segundo proyecto gratuito SOLO de pruebas (plan gratis permite 2 proyectos activos). Cloudflare Pages es opcional para alojar los archivos estáticos (mejor que depender del egress de Supabase) y Workers/Turnstile para anti-bots; no lo necesita hasta tener muchos jugadores.
(Escribir aquí nuevas ideas, una línea cada una. Ejemplo: `- [ ] **R5 Nombre**: qué debe hacer`)

## Plan gratuito de Supabase (todo el proyecto es 100% gratis)
- Realtime: ~200 conexiones simultáneas y 2 M mensajes/mes. Con 500+ jugadores registrados está bien, pero >200 conectados a la vez requeriría plan Pro.
- Base de datos 500 MB: las tablas del juego son pequeñas. "Leaked password protection" es solo del plan Pro: ignorar ese aviso.
- Seguridad real del estado (diamantes/tropas) llega con R4; hasta entonces el modo admin y los datos locales se protegen solo en la interfaz.

## Ahorro de cuota Realtime/egress (plan gratuito)
- Realtime SOLO para INSERT/DELETE de realm_castles y para ataques recibidos (pvp_attacks filtrado por defender_id). NO suscribirse a UPDATE de realm_castles: con N jugadores serían N² mensajes.
- La lista de jugadores se pide al entrar y cada 5 min SOLO si el jugador mira el Reino. Latido (realm_touch_castle) cada 10 min.
- Admins: tabla app_admins (por user_id exacto: mikedurand67@gmail.com y jennifergavidia83@gmail.com). No dar admin por nombre.
