# Panel de Regalos por ID — Guía para crearlo (Conqueror of Kingdoms)

> Para cualquier IA (Gemini, Claude u otra) o programador que vaya a construirlo.
> Este documento es la ESPECIFICACIÓN y el PASO A PASO. No contiene el código final.
> Leer antes `CLAUDE.md` del proyecto (reglas de Supabase, RPC y seguridad).

> **ESTADO (4 dic 2026):** la Parte A (SQL, ya aplicado en Supabase, archivo `supabase_regalos_admin.sql`) y la Parte D (buzón en el juego, `gifts.js`) YA ESTÁN HECHAS. Falta construir solo el panel web (Partes B y C). Ignorar los pasos 1–3 y 11 de §9.

## 1. Qué se quiere

Una página aparte (`index.html` propia, **no** la del juego) alojada en Cloudflare Pages, donde el dueño entra con su cuenta de admin, escribe el **ID de un jugador** y le regala:

- 💎 Diamantes
- Recursos (🌾 🪵 🪨 🪙)
- Tropas
- Ítems (bolsas de recursos, aceleradores, libros de guerra, sellos de bóveda, etc.)

## 2. Reglas de seguridad (OBLIGATORIAS)

1. **NUNCA poner la `service_role` key** (ni ninguna clave secreta) en el `index.html`. Todo lo que está en una página web lo ve cualquiera.
2. El `index.html` solo lleva la **URL del proyecto** y la **clave publishable** (la misma que ya usa `auth.js`). Son públicas por diseño.
3. La protección real está en Supabase: el regalo se hace con un **RPC `SECURITY DEFINER`** que comprueba que quien llama está en la tabla `app_admins`. Si alguien copia la página y no es admin, el servidor responde «not_admin».
4. El admin inicia sesión con su cuenta normal (Google o correo). Los admins actuales están en `app_admins` (por `user_id`, nunca por nombre).
5. Cada regalo queda en un **registro de auditoría** (quién, a quién, qué, cuándo).
6. Topes por regalo en una tabla editable (ej. máx. 100.000 💎 por envío) para limitar un error de dedo.
7. Opcional pero recomendado: proteger la URL de Cloudflare con **Cloudflare Access** (solo tu correo entra a la página).

## 3. Cómo se identifica al jugador (el «ID»)

- El ID es el `user_id` (un UUID, ej. `3f2a…-…`) de Supabase Auth.
- El jugador debe poder **verlo y copiarlo** en el juego (pantalla «Mi cuenta»). Si hoy no lo muestra, añadir un botón «Copiar mi ID» es un mini-bloque aparte en el juego.
- El panel debe **validar el ID** antes de enviar: mostrar nombre del jugador, servidor y nivel del castillo (de `realm_castles`) para confirmar que es la persona correcta.
- Regalos son por **servidor** (`server_id`): el panel pide también el servidor.

## 4. Punto clave de diseño: qué vive en el servidor y qué no

| Regalo | ¿Dónde vive el dato oficial? | Cómo se entrega |
|---|---|---|
| 💎 Diamantes | Servidor (`player_wallet`) | El RPC suma directo y anota en `wallet_ledger` |
| Recursos | Servidor (`player_resources`) | El RPC suma directo (con el mismo cálculo de almacén que usa `res_*`) |
| Tropas | Servidor (`player_troops`) | El RPC suma directo y anota en `troop_ledger` |
| Ítems (bolsas, aceleradores, libros, sellos) | **Teléfono (`localStorage`)**, aún no están en el servidor | **No se pueden escribir desde fuera.** Hay que usar un **buzón de regalos** (ver §5) |

Conclusión: para ítems hace falta un **buzón** en el servidor y que el **juego lo lea al entrar** y entregue el ítem al reclamar. Los 💎, recursos y tropas también pueden ir por buzón (recomendado: el jugador ve «Has recibido un regalo» y lo reclama).

## 5. Modelo de datos propuesto (a escribir en SQL idempotente)

**Tabla `admin_gifts`** (el buzón y la auditoría a la vez)

- `id` (uuid o bigint), `created_at`
- `server_id` (text), `target_user` (uuid), `created_by` (uuid del admin)
- `kind` (`gems` | `resources` | `troops` | `item`)
- `payload` (jsonb), ejemplos:
  - gems: `{"amount": 500}`
  - resources: `{"food":1000,"wood":1000,"stone":0,"gold":0}`
  - troops: `{"infantry":100,"artillery":0}` (usar los ids reales de tropas del juego)
  - item: `{"item":"bag_food","size":3,"qty":2}` (usar los ids reales del catálogo `ITEMS_DATA`)
- `message` (texto corto que verá el jugador, ej. «Compensación por el fallo»)
- `claimed_at` (null hasta que el jugador lo reclame)
- RLS activado, **sin escritura directa**; el jugador solo puede LEER sus propios regalos pendientes.

**Tabla `gift_settings`**: topes máximos por tipo (gems, cada recurso, tropas, qty de ítems) y lista de ítems permitidos.

## 6. RPC a crear (todos `SECURITY DEFINER`, `search_path` vacío, revocados a `public`/`anon`, concedidos a `authenticated`)

1. `admin_gift_lookup(p_server, p_user)` → solo admins. Devuelve nombre, nivel de castillo y si existe cuenta. Sirve para confirmar el ID.
2. `admin_gift_send(p_server, p_user, p_kind, p_payload, p_message)` → solo admins (`app_admins`). Valida tipo, topes de `gift_settings`, que el jugador exista en ese servidor; inserta en `admin_gifts`. Devuelve el id del regalo.
3. `admin_gift_history(p_server, p_limit)` → solo admins. Últimos regalos enviados (auditoría).
4. `gift_list(p_server)` → jugador: sus regalos pendientes.
5. `gift_claim(p_server, p_gift_id)` → jugador: marca `claimed_at` **una sola vez** (idempotente) y, según `kind`:
   - gems: suma a `player_wallet` + `wallet_ledger` (motivo `gift`; añadirlo a `wallet_rules`).
   - resources: suma con la lógica de `res_*` (motivo `gift`).
   - troops: suma a `player_troops` + `troop_ledger`.
   - item: devuelve el `payload` para que el **cliente** lo agregue al inventario local (limitación actual: los ítems aún son locales).

Ver cómo lo hacen `reward_claim`, `battle_claim` y `bank_claim` en los `.sql` del proyecto: es el mismo patrón (comprobar, pagar una vez, anotar en el libro de cuentas).

## 7. La página `index.html` del panel (qué debe tener)

1. **Pantalla de acceso**: botón «Entrar con Google» y/o correo + contraseña, con `supabase-js` (CDN) y la URL + clave publishable. Misma sesión que el juego si está en el mismo dominio; si no, se inicia sesión de nuevo.
2. **Comprobación de admin**: tras entrar, llamar a un RPC de admin (ej. `admin_gift_history`); si responde «not_admin», mostrar «No tienes permiso» y cerrar sesión.
3. **Formulario**: servidor (desplegable), ID del jugador, botón «Buscar» (usa `admin_gift_lookup` y muestra nombre/castillo), tipo de regalo, cantidades, mensaje.
4. **Confirmación** antes de enviar: «¿Enviar 500 💎 a <nombre>?».
5. **Historial** de los últimos regalos (de `admin_gift_history`) con estado «pendiente / reclamado».
6. Diseño móvil, azul oscuro y dorado como el juego. Todo en un solo `index.html` (HTML + CSS + JS), sin frameworks.
7. Mensajes de error claros en español (sin red, sin permiso, ID inexistente, tope superado).

## 8. Cambios necesarios en el JUEGO (bloque aparte)

Sin esto, los regalos se envían pero el jugador no los ve:

- En `index.html`/`game.js`: un botón o aviso «🎁 Regalos» (puede ir en Correo) que llame a `gift_list` al entrar y cada pocos minutos.
- Pantalla para listar y **Reclamar** (`gift_claim`). Tras reclamar: para gems/recursos/tropas, refrescar el espejo (`walletRefresh`, `resMirror`, `troopsMirror`); para ítems, agregarlos al inventario local.
- Respetar las reglas del proyecto: no cambiar ids/clases existentes, comentarios guía, archivos completos.
- Sin sesión (modo local) no se muestra nada.

## 9. Paso a paso

**Parte A — Supabase (lo hace Claude con el conector, o tú en SQL Editor)**
1. Crear `supabase_regalos_admin.sql` con tablas, ajustes y los 5 RPC de §5–§6.
2. Probarlo con la «Prueba de RLS» de `CLAUDE.md` (usuario simulado + `RAISE EXCEPTION` final): admin puede enviar, no-admin recibe «not_admin», regalo se reclama una sola vez, topes funcionan.
3. Aplicarlo una sola vez y guardar el `.sql` en la raíz del repositorio.

**Parte B — La página del panel**
4. Crear una carpeta nueva (ej. `panel-admin/`) con un solo `index.html`. Que NO se mezcle con los archivos del juego.
5. Poner arriba del archivo: `SUPABASE_URL` y `SUPABASE_KEY` (la **publishable**, la misma de `auth.js`). Nada más.
6. Revisar con `grep` que no aparezca `service_role` ni ninguna clave secreta.

**Parte C — Publicar en Cloudflare Pages**
7. En Cloudflare → **Workers & Pages** → **Create** → **Pages** → subir la carpeta `panel-admin/` (Direct Upload) o conectar un repositorio de GitHub aparte.
8. Cloudflare da una URL tipo `https://tu-panel.pages.dev`.
9. En Supabase → Authentication → URL Configuration: añadir esa URL en **Redirect URLs** (necesario para el login con Google).
10. (Recomendado) En Cloudflare → **Zero Trust → Access** → proteger esa URL para que solo entre tu correo.

**Parte D — Juego**
11. Hacer el bloque de §8 (buzón de regalos en el juego) y subirlo a `main`.

**Parte E — Pruebas finales**
12. Con tu cuenta admin: buscar un ID de prueba, enviar 10 💎, comprobar que en el juego del jugador aparece el regalo y que al reclamar el saldo sube una sola vez.
13. Con una cuenta NO admin: abrir el panel y comprobar que dice «No tienes permiso».
14. Repetir con recursos, tropas y un ítem.

## 10. Lo que NO se debe hacer

- No usar la `service_role` key en el navegador (ni «solo por un rato»).
- No hacer que el panel escriba directo en las tablas: todo por RPC.
- No dar admin «por nombre»: solo por `user_id` en `app_admins`.
- No regalar ítems escribiendo en `localStorage` del jugador: imposible desde fuera y rompería la seguridad de R4/R5.
- No reutilizar `wallet_admin_grant` / `res_admin_grant` / `troops_admin_grant`: esos solo funcionan sobre la **propia cuenta** del admin.

## 11. Orden recomendado

1. Parte A (SQL) → 2. Parte D (buzón en el juego) → 3. Parte B/C (panel y Cloudflare) → 4. Pruebas.
Así, cuando el panel exista, el juego ya sabe recibir y reclamar regalos.
