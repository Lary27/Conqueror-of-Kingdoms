# INFORME DE PRUEBAS — Rediseño visual de HUD (V16)

## Entorno
Chromium headless (Playwright) emulando móvil, sin internet. Para poder arrancar sin red se SIMULARON (solo en la prueba, no en el proyecto): la librería supabase-js, `auth.js` (sesión de invitado local con servidor «S1 · Valoria») y `splash.js` (pantalla de inicio). Todo lo demás es el código real del proyecto.

## Pruebas automáticas ejecutadas (todas OK)
- Sintaxis: `node --check` en los 11 `.js` y en los 3 bloques de script inline de `index.html`.
- Orden de carga de scripts correcto (supabase-js → game → map → auth → splash → alliance → sync → wallet → troops → resources → realm → admin).
- IDs: 0 duplicados; todas las referencias `getElementById / $('#…') / querySelector('#…')` de los JS apuntan a elementos existentes o creados por JS.
- Todos los `onclick` del HTML y de las plantillas JS apuntan a funciones definidas.
- Etiquetas HTML balanceadas (div, button, nav, header, main, aside, span); llaves CSS balanceadas; reglas CSS de elementos eliminados borradas (30 reglas, 3.3 KB) sin cambio visual (diferencia de píxeles < 0.2 %, solo reloj, cifras y ciudadanos animados).
- Rutas de archivos referenciados: todas existen; las 5 ausentes (`fondo.jpg`, `logo.png`, `img/alianza-heroes.webp`, `img/prision-fondo.webp`, `models/x.glb`) están solo en comentarios o son opciones vacías de configuración.
- Restos de elementos eliminados (zoom, guía, Mi cuenta antiguo, 🔊/❔ de cabecera, Ciudad/Reino de la barra): 0 referencias en JS/HTML.

## Pruebas visuales y funcionales (Chromium, 390×844 · 360×740 · 320×640 y 412×900 en etapas previas)
- 0 errores JS en consola; `scrollWidth = clientWidth` (sin desbordamiento horizontal).
- Cabecera de una sola línea de alto (~73 px) y sin solapes entre cabecera, recursos, colas, riel, Cofre, botón de mapa, chat y barra inferior.
- Se abren sin error las hojas: Héroes, Ejército, Misiones, Correo, Chat, Alianza, Energía, Colas, Tienda, Tecnología, Construir y Combate.
- Juego: se construyó una Granja con recursos concedidos, apareció en el panel de colas («Cola de construcción: 1/2»), se guardó y tras recargar la página la obra y el contador seguían (persistencia local OK).
- Barra inferior: Ejército abre su hoja; Héroes, Alianza y Aventura bloqueados avisan sin abrirse; Más abre su menú; Mi cuenta (sin sesión) muestra aviso; Sonido alterna; burbuja de recursos abre y cierra (tocar fuera / 4 s); Paquete y Cofre muestran «Próximamente»; Tienda abre su hoja.
- Tutorial de la Princesa Jess: arranca al empezar, oculta barra/colas/riel, se ve correctamente.

## Pruebas NO realizadas (importante)
- Android o iPhone reales (notch, barra de gestos, teclado virtual, rendimiento en gama baja, pellizco real con dos dedos; el código de pellizco no se modificó).
- Autenticación real con Supabase: login, registro, cambio de servidor, «Mi cuenta» con sesión real y cerrar sesión (solo se probó el caso sin sesión). `auth.js` fue modificado (V15d) para no crear el botón flotante antiguo.
- Multijugador real: alianzas, prisión, Líder, feed de ataques, chat (el chat Mundial/Gremio es simulado en local desde antes del rediseño).
- Reino desbloqueado y su mapa, Aventura/campaña, combate completo, tutorial completo hasta el final, y Aventura/Depósito con edificios construidos.
- Modo claro/oscuro del sistema, navegadores de escritorio distintos de Chromium, GitHub Pages en vivo.
- Validación HTML con herramienta externa (no disponible sin internet).

## Problemas conocidos
- El botón flotante «Mapa Reino/Castillo» se superpone a una parcela del mapa (es flotante, como en el diseño anterior).
- La insignia de nivel sobre el avatar muestra el nivel del castillo (hace de nivel de jugador hasta que exista esa mecánica).
- Faltan en el juego y están como «Próximamente»: Eventos, Paquete, Cofre, nivel/EXP de jugador, VIP, lingote como 5.º recurso.
