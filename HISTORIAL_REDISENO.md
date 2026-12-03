# HISTORIAL DEL REDISEÑO VISUAL DE HUD

| Bloque | Qué se hizo | Estado final |
|---|---|---|
| V1 | Inventario de HUD sin tocar código (`MAPA_DE_HUD.md`) | Vigente como mapa |
| V2 | Sistema visual base (variables de color, tamaños, tipografía) | Vigente |
| V3 | Perfil del jugador en la cabecera (avatar, nombre, poder, VIP, reloj) | Rehecho en V15d (3 zonas) |
| V4 | Fila de servidor y «Mi cuenta» | Reemplazado en V15d: servidor al centro de la cabecera; Mi cuenta dentro de «Más» |
| V5 | Barra de recursos con chips | Reemplazado en V15c/V15d: barra compacta arriba con burbuja al tocar |
| V6 | Área central del mapa | Vigente |
| V7 | Controles del mapa (zoom, centrar, Ciudad⇄Reino) | Zoom/centrar eliminados en V15d (pellizco); botón Mapa Reino/Castillo vigente |
| V8 | Panel de colas y actividades en curso | Vigente (2 filas de obra) |
| V9 | Accesos laterales (Eventos, Misiones, Paquete, Correo, En curso…) | Vigente; Tienda ocupa el lugar de Paquete (V15d) |
| V10 | Ventanas y paneles emergentes; franja de chat | Vigente (el chat no se toca) |
| V11 | Navegación inferior | Rehecha: 5 destinos Aventura · Héroes · Ejército · Alianza · Más (V15d) |
| V12 | Tutorial de la Princesa Jess | Vigente |
| V13 | Notificaciones, cofres e indicadores | Vigente |
| V14 | Adaptación a Android vertical | Vigente; cabecera compacta hasta 320 px |
| V15 | Integración entre módulos; auditoría y prueba real en Chromium; corregido solape de cabecera | Cerrado |
| V15b | Elementos de la imagen que no existían, con «Próximamente» (Cofre, nivel) | Cofre vigente |
| V15c | Recursos bajo la cabecera, nivel del castillo en el avatar, limpieza de parte baja | Absorbido por V15d |
| V15d | Cabecera nueva, Aventura en la barra, burbuja de recursos, Más con Mi cuenta/Sonido/Ayuda/Depósito, eliminación real de HUD sin uso | Vigente |
| V16 | Auditoría final, limpieza de CSS sin uso, informe y paquete completo | Este paquete |

Cada subbloque se entregó como ZIP con los archivos modificados (sin SQL ni cambios en Supabase). Los detalles técnicos están en `ESTADO_REDISENO_VISUAL.md`.
