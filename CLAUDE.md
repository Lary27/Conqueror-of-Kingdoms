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
- `admin.js`: modo Admin SOLO para cuentas en la tabla `app_admins` (se añaden desde el SQL Editor). Las funciones admin* llaman `adminAllowed()`.
- `supabase_multiplayer_fase1.sql`, `supabase_alianzas.sql`, `supabase_prision.sql`, `supabase_reino_r1.sql`, `supabase_reino_r2.sql`, `supabase_reino_r3.sql`: SQL ya aplicado (respaldo, idempotente).

## Reglas técnicas importantes
- Scripts clásicos (variables globales). Orden de carga: catálogos → supabase-js (CDN) → game.js → render/controles → map.js → auth.js → alliance.js → sync.js → realm.js → admin.js → arranque (espera `window.COKAuth.ready`).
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
- Diamantes, tropas y edificios viven en localStorage (el cliente puede editarlos). Se arreglará en R4.
- Bonos de "tecnología" de alianza aún no se aplican en el juego.
- Pendiente del dueño: activar "leaked password protection" en Supabase (Authentication → Password security).
- El entorno de pruebas no tiene internet: se usa Supabase simulado; pruebas multijugador reales requieren GitHub Actions o entorno real.

## PLAN DE BLOQUES (el dueño puede añadir bloques aquí; Claude los sigue en orden)
Estado: [ ] pendiente · [x] hecho

- [x] **R1 Castillos y escudo** (HECHO: tabla realm_castles, RPC realm_claim_castle/realm_touch_castle/realm_move_castle, realm.js; mapa fijo 57×57, zonas Nv.1→Nv.2, separación 3 casillas; la ampliación del mapa queda para cuando se llene): tabla `realm_castles` (server, user, fila, columna, nombre, nivel, poder, alianza, shield_until, last_seen); asignación de casilla libre por el servidor (RPC); escudo de novato 3 días con hora del servidor (no atacar ni ser atacado). Mapa que crece al llenarse; casilla liberada tras 30 días inactivo.
- [x] **R2 Jugadores en el mapa** (HECHO: mapa 87×87 con 654 casillas de rejilla paso 3 = capacidad ≥500 jugadores; config en tabla realm_settings y constantes REALM_* de index.html, deben coincidir; Realtime + refresco 90 s; ficha playerCastleSheetHtml): mostrar castillos reales con Realtime (nombre, nivel, alianza, icono de escudo).
- [x] **R3 Ataques validados** (HECHO: RPC realm_attack_castle y pvp_ack, tabla pvp_attacks; escudos, protección 30 min tras ser golpeado, cooldown 60 s global y 10 min por objetivo, mismo gremio bloqueado; el defensor aplica el resultado una sola vez; el poder lo sigue informando el teléfono hasta R4): asaltos entre jugadores validados por el servidor (escudo, cooldowns, resultado), reutilizando prisión y héroe líder.
- [ ] **R4 Anti-trampa**: mover diamantes, tropas y edificios al servidor, en partes pequeñas.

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
