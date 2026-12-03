# Rediseño visual de HUD — Conqueror of Kingdoms

Paquete final (V16, dic 2026). Contiene el proyecto COMPLETO con el HUD rediseñado según la imagen de referencia.

## Qué cambió (resumen)
- Cabecera en 3 zonas: avatar con nivel del castillo + nombre + poder + VIP · ⚡ · 💎 (izquierda), servidor y hora (centro), botón Paquete (derecha).
- Barra de recursos compacta bajo la cabecera; al tocar un recurso sale una burbuja semitransparente con producción por segundo y recursos protegidos.
- Colas y actividades en curso (izquierda), riel de accesos (derecha: Eventos, Misiones, Tienda, Correo, En curso), botón Cofre, botón flotante Mapa Reino/Castillo y chat sobre la barra inferior.
- Barra inferior de 5 destinos: Aventura, Héroes, Ejército, Alianza, Más. «Más» agrupa Mi cuenta, Sonido, Ayuda y Depósito.
- Zoom del mapa solo con el pellizco de dos dedos (y rueda del ratón en PC). Se eliminaron los botones de zoom/centrar, la barra guía y las filas informativas antiguas.
- Elementos de la imagen que el juego aún no tiene (Eventos, Paquete, Cofre, nivel de jugador, VIP) son marcadores «¡Disponible próximamente!».
- Tutorial de la Princesa Jess, ventanas emergentes, notificaciones y adaptación a móvil vertical (320–412 px) rediseñados.

## Cómo instalarlo en GitHub Pages (sin SQL y sin tocar Supabase)
1. Descomprime `Conqueror_of_Kingdoms_REDISENO_VISUAL.zip`. Los archivos están en la raíz del ZIP, sin carpeta extra.
2. En tu repositorio (rama `main`) sube y SUSTITUYE: `index.html`, `game.js`, `map.js`, `auth.js` (y, por completitud, el resto de `.js` que ya tienes: no cambiaron respecto a la versión anterior del rediseño). Los `.sql`, imágenes y videos son los de siempre.
3. NO ejecutes ningún `.sql` y NO borres tablas ni datos de Supabase: este rediseño no cambia la base de datos.
4. Espera 1–2 minutos a que GitHub Pages republique y recarga con caché limpia (en el móvil: cerrar y abrir la pestaña).
5. Si algo se ve mal, vuelve a subir los archivos anteriores desde el historial de commits de GitHub (Revert); las partidas guardadas no se ven afectadas.

Este paquete NO se publicó ni se subió a ningún sitio: lo haces tú cuando lo decidas.

## Documentos
- `ESTADO_REDISENO_VISUAL.md`: estado y detalle técnico de cada subbloque.
- `INFORME_PRUEBAS_REDISENO.md`: qué se probó, cómo y qué NO se probó.
- `HISTORIAL_REDISENO.md`: cronología V1–V16.
- `CLAUDE.md` y `MAPA_DE_HUD.md`: plan y mapa del HUD.
