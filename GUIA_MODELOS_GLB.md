# GUÍA DE MODELOS GLB PROCEDURALES — ÍNDICE Y REGLAS GENERALES
Creada el 4 de diciembre de 2026 por Claude, a petición del dueño. **Solo documenta y genera modelos 3D; no modifica el juego.**

## Para qué sirve
Crear por código modelos GLB sencillos («bajo polígono») de cada edificio, con **varias etapas visuales** que crecen según el nivel. Sirven de **versión jugable o marcador de posición** hasta que el dueño consiga modelos de artista. Son creación propia: sin enlaces, créditos ni licencias externas (si algún día se sustituyen por modelos descargados, ese modelo sí se anota en `CREDITOS_MODELOS_3D.md`).

## Cómo se conecta con los demás .md
| Documento | Relación |
|---|---|
| `PLAN_M3D_SUBBLOQUES.md` | **M3D-5** (etapas del castillo) usa las piezas del Bloque A. **M3D-7** (catálogo) usa los bloques B–E. Esta guía NO cambia ese plan ni sus números. |
| `ESTADO_MUNDO_3D.md` / `ESTADO_M3D_SUBBLOQUES.md` / `HISTORIAL_MUNDO_3D.md` | Aquí se registra qué modelos existen y que **ningún** modelo procedural está cargado todavía en el juego. |
| `CREDITOS_MODELOS_3D.md` | Solo para modelos de terceros. Los procedurales se mencionan como «creación propia». |
| `GUIA_GLB_A_CASTILLO.md` | Bloque A (**hecho**): castillo en 6 etapas. |
| `GUIA_GLB_B_A_E_EDIFICIOS.md` | Bloques B–E (**pendientes**): fichas de diseño de los otros 16 edificios, partidas en minibloques. |

## Bloques y minibloques (una orden = un minibloque)
| Bloque | Contenido | Estado |
|---|---|---|
| **A** | Castillo, 6 etapas | **Hecho (4-12-2026)** |
| **B** | Recursos: B1 Granja · B2 Aserradero · B3 Cantera · B4 Casa Moneda | Pendiente |
| **C** | Militares: C1 Cuartel infantería · C2 Establo · C3 Campo artillería · C4 Taller de asedio | Pendiente |
| **D** | Únicos: D1 Centro de Investigación · D2 Salón de Combate · D3 Forja de Almas · D4 Prisión · D5 Coliseo · D6 Tesorería Real | Pendiente |
| **E** | Infraestructura: E1 Almacén · E2 Muralla (módulos: tramo, torre, puerta) | Pendiente |
Los 17 edificios salen de `BUILDINGS_DATA` en `index.html` (ids: castle, farm, sawmill, quarry, mint, storage, techlab, barracks_inf, barracks_cav, barracks_art, barracks_siege, warhall, soulforge, prison, coliseum, wall, treasury).
**Forja de Almas (D3):** ya existe un GLB de terceros (`assets/models/buildings/soulforge/model.glb`, Pixabay). El procedural sería una alternativa de 6 etapas; el dueño elige si conviven o se reemplaza.

## Reglas obligatorias para TODO modelo (el juego depende de ellas)
1. **Ejes:** Y hacia arriba. **Frente (puerta/entrada) hacia +Z.** Centrado en x=0, z=0.
2. **Base en y=0** (nada flotando ni hundido).
3. **Misma huella en todas las etapas.** Cada etapa lleva una **plataforma base idéntica**. El juego escala cada modelo por su caja envolvente (`normalizeModel`: huella ≤ 90 % de la zona del edificio); si la huella cambiara entre etapas, el edificio «saltaría» de tamaño al mejorar. Solo cambia la **altura** y el detalle.
4. **Cada etapa contiene a la anterior** (las piezas se añaden o se mejoran; no se rehace todo): así la mejora se nota como crecimiento.
5. **Presupuesto:** ≤ 12.000 triángulos y ≤ 400 KB por archivo (los actuales: 232 a 5.504 triángulos, 10 a 105 KB). Alto ≤ 2,2 × el ancho de la huella.
6. **Pocos materiales** (≈ 6–8 por etapa) tomados de la paleta común (`PAL` en `tools/glb/glblib.py`): todos los edificios se ven de la misma familia.
7. **Sin cámaras, luces, suelo de escenario ni animaciones** dentro del GLB.
8. **Nombres de archivo:** `assets/models/procedural/<edificio>/<id>_s<N>.glb` (ej. `castle_s3.glb`).

## Etapas: regla propuesta
- **Castillo (etapa 1 = versión procedural, decidido por el dueño):** definida por el plan (M3D-5): etapa 1 = niveles 1–4, 2 = 5–9, 3 = 10–14, 4 = 15–19, 5 = 20–24, 6 = 25.
- **Otros edificios:** **propuesta, no confirmada.** Usar las mismas seis franjas de nivel (el nivel de un edificio no supera el del castillo, tope 25). Se confirma en **M3D-7.1/7.2** junto con el máximo real de cada edificio. Si algún edificio tiene pocos niveles, puede tener menos etapas (3 es suficiente).

## Herramientas (carpeta `tools/glb/`)
| Archivo | Para qué |
|---|---|
| `glblib.py` | Librería de formas: `box`, `cyl`, `cone`, `pyramid`, `roof` (dos aguas), `dome`, `sphere`, `flag`, `crenels` (almenas) + paleta + exportar GLB. |
| `gen_castle.py` | Ejemplo completo (Bloque A). **Copiar y adaptar** para cada edificio nuevo. |
| `validar_glb.py` | Comprueba base en y=0, centrado, misma huella entre etapas, triángulos, peso y proporción de altura. Debe terminar en «TODO OK». |
| `preview_glb.py` | Dibuja varios GLB en rejilla con el ángulo de cámara del juego (PNG) para revisarlos a ojo. |
Requisitos de la máquina de trabajo: `pip install trimesh numpy` y Playwright (solo para la vista previa).

## Receta para un minibloque nuevo (cualquier edificio)
1. Leer su ficha en `GUIA_GLB_B_A_E_EDIFICIOS.md` (silueta y qué cambia por etapa).
2. Copiar `gen_castle.py` → `gen_<edificio>.py`; definir la plataforma y las etapas 1–6 **acumulativas**.
3. Ejecutar el generador → `python3 tools/glb/validar_glb.py assets/models/procedural/<edificio>/*.glb` (debe dar «TODO OK»).
4. `preview_glb.py` y **mirar la captura**: ¿se reconoce el edificio?, ¿se nota el crecimiento?, ¿colores de la paleta?
5. Anotar el resultado en `ESTADO_M3D_SUBBLOQUES.md` y `HISTORIAL_MUNDO_3D.md` (modelo, triángulos, pruebas, qué NO se probó).
6. No tocar `index.html`, `game.js`, Supabase ni `world3d.js` (la carga en el juego es de M3D-5 / M3D-7).

## Límites honestos
- Estilo «bajo polígono»: limpio y legible, **sin texturas pintadas ni detalle fino**. No iguala a un artista 3D.
- La luz de las vistas previas es simple; en el juego el aspecto puede variar un poco (M3D-8: luces y sombras).
- Los modelos aún **no están conectados al juego**; verlos in-game depende de M3D-5.3 (castillo) y M3D-7 (resto).
