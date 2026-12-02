# Conqueror of Kingdoms — Guía del proyecto (leer primero)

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
- `troops.js`: entrenamiento de tropas validado por el servidor (R4.2b). Con sesión, `startTrain`/`finishTrain`/`skipTrain` de game.js pasan por `troopsStart`/`troopsClaim`/`troopsSkip` (RPC troops_train_start/claim/skip). La cola oficial vive en el servidor y se copia al juego al entrar (`troopsInit`, después de `walletInit`) y cada 3 min. `applyTrainedTroops` (game.js) entrega el lote. Sin sesión (pruebas locales) el entrenamiento local de siempre sigue funcionando. `state.troops` sigue siendo local hasta R4.2c/d.
- `admin.js`: modo Admin SOLO para cuentas en la tabla `app_admins` (se añaden desde el SQL Editor). Las funciones admin* llaman `adminAllowed()`.
- `supabase_multiplayer_fase1.sql`, `supabase_alianzas.sql`, `supabase_prision.sql`, `supabase_reino_r1.sql`, `supabase_reino_r2.sql`, `supabase_reino_r3.sql`, `supabase_reino_r4_1.sql`, `supabase_reino_r4_2a.sql`: SQL ya aplicado (respaldo, idempotente).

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
- R4.1 HECHO para diamantes. Siguen en localStorage (editables): tropas, edificios y recursos (R4.2–R4.3).
- Mientras no llegue R4.4, las recompensas de 💎 las calcula el teléfono: el servidor solo las acota (máximo por motivo, tope por hora y diario). El precio de las aceleraciones también lo dice el teléfono (el servidor solo acota el máximo) hasta R4.3.
- La 1.ª vez que se crea la cartera, un jugador normal arranca con sus 💎 locales con tope de 3.000; las cuentas de `app_admins` arrancan con el valor completo.
- Depósitos de Tesorería hechos ANTES de R4.1 (sin `ref`) ya no se pueden cobrar.
- Existe aún `wallet_sync(p_server, p_gems)` (cartera parcial previa, el teléfono informa el saldo con tope de crecimiento). El juego ya no la usa: REVOCARLA cuando el nuevo cliente esté subido a GitHub (`revoke execute on function public.wallet_sync(text, bigint) from authenticated;`).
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
  - [ ] **R4.2 Tropas** en el servidor (cuántas tienes y validar el entrenamiento). Se hace en mini-bloques:
    - [x] **R4.2a SQL base** (HECHO y aplicado: tablas player_troops, troop_queue, troop_ledger, troop_rules, troop_settings; RPC troops_get / troops_train_start / troops_train_claim / troops_train_skip / troops_admin_grant; probado con usuario normal simulado). El servidor pone la hora de la cola, acota lote (130) y tiempo mínimo (×0.25), tope 2.000 tropas/hora y calcula él el precio de acelerar (1 💎 por 20 s, mínimo 2). Topes editables en `troop_settings`. Primera vez: el teléfono propone sus tropas con tope 1.000 por tipo y 5.000 total (admins sin tope).
    - [x] **R4.2b Cliente de entrenamiento** (HECHO: troops.js nuevo; game.js: startTrain ahora es async, finishTrain y skipTrain delegan en el servidor, nueva applyTrainedTroops; index.html: script y troopsInit). Probado en Node con servidor simulado (18 comprobaciones). Pendiente de probar por el dueño en el teléfono. Límites: `state.troops` sigue local (marchas, bajas y botín no pasan por el servidor aún); `adminFinishTimers` ya no termina el entrenamiento en modo servidor (usar Acelerar con 💎); los costes en recursos los valida R4.3.
    - [ ] **R4.2c Marchas, rallies y guarnición** (salida/regreso de tropas).
    - [ ] **R4.2d Bajas y botín** (pérdidas en batalla y tropas ganadas, con topes). Al cerrar: quitar adminAllTroops local (usar troops_admin_grant) y revocar wallet_sync.
  - [ ] **R4.3 Edificios y colas** en el servidor (mejoras, tiempos y costes; así se podrán validar los precios de aceleración, hoy el servidor solo acota el máximo).
  - [ ] **R4.4 Recompensas en el servidor**: cada fuente de 💎 (campaña, jefes, misiones, torre…) se calcula en el servidor y se retiran los topes provisionales.

### Bloques añadidos por el dueño
(Escribir aquí nuevas ideas, una línea cada una. Ejemplo: `- [ ] **R5 Nombre**: qué debe hacer`)

## Plan gratuito de Supabase (todo el proyecto es 100% gratis)
- Realtime: ~200 conexiones simultáneas y 2 M mensajes/mes. Con 500+ jugadores registrados está bien, pero >200 conectados a la vez requeriría plan Pro.
- Base de datos 500 MB: las tablas del juego son pequeñas. "Leaked password protection" es solo del plan Pro: ignorar ese aviso.
- Seguridad real del estado (diamantes/tropas) llega con R4; hasta entonces el modo admin y los datos locales se protegen solo en la interfaz.

## Ahorro de cuota Realtime/egress (plan gratuito)
- Realtime SOLO para INSERT/DELETE de realm_castles y para ataques recibidos (pvp_attacks filtrado por defender_id). NO suscribirse a UPDATE de realm_castles: con N jugadores serían N² mensajes.
- La lista de jugadores se pide al entrar y cada 5 min SOLO si el jugador mira el Reino. Latido (realm_touch_castle) cada 10 min.
- Admins: tabla app_admins (por user_id exacto: mikedurand67@gmail.com y jennifergavidia83@gmail.com). No dar admin por nombre.
