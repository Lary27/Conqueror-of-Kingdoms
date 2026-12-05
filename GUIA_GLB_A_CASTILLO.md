# BLOQUE A — CASTILLO EN 6 ETAPAS (HECHO el 4-12-2026)
Reglas generales: `GUIA_MODELOS_GLB.md`. Plan que lo usará: `PLAN_M3D_SUBBLOQUES.md` → **M3D-5**.

## Archivos
- Generador: `tools/glb/gen_castle.py` (se ejecuta con `python3 tools/glb/gen_castle.py`).
- Modelos: `assets/models/procedural/castle/castle_s1.glb` … `castle_s6.glb`.

## Qué cambia por etapa (cada una incluye lo anterior, mejorado)
| Etapa | Niveles | Qué se ve | Tejados | Triáng. | KB |
|---|---|---|---|---|---|
| 1 | 1–4 | Torreón central bajo con tejado piramidal y bandera; muro bajo con puerta de madera; cuatro garitas de esquina | Rojo | 232 | 10 |
| 2 | 5–9 | Muro más alto; **cuatro torres redondas** de esquina con tejado cónico; torreón más alto; casita de madera en el patio | Rojo | 732 | 20 |
| 3 | 10–14 | **Almenas** en el muro; torreón de **dos pisos**; **garitas a los lados de la puerta**; banderas en las torres; salón de madera | Rojo | 1.408 | 33 |
| 4 | 15–19 | Torres y muro más altos; **cuatro torretas** sobre el torreón; **dos salones laterales**; banderas azules | **Azul** | 1.668 | 37 |
| 5 | 20–24 | **Remates dorados** (franjas en torres, cinta sobre la puerta, esferas en torretas, cima del muro); torreón más alto con **aguja dorada** | Azul | 2.284 | 49 |
| 6 | 25 | **Cúpulas doradas** en torres y garitas; **tejado dorado** con aguja y esfera; **arco dorado en la puerta**; salones con tejado dorado | **Dorado** | 5.504 | 105 |
La progresión de color es rojo → azul → dorado: se lee de un vistazo sin mirar el número de nivel.

## Reglas que cumple (comprobadas con `validar_glb.py`: «TODO OK»)
- Base en y=0 y centrado; puerta hacia +Z; **plataforma base de 12,4 × 12,4 idéntica en las 6 etapas** (misma escala en el juego, sin salto de tamaño).
- Alturas del modelo: 8,9 / 10,5 / 13,1 / 15,1 / 16,6 / 17,7 (en unidades del archivo; el juego escala por la huella).
- Todos bajo 5.600 triángulos y 110 KB (límite 12.000 / 400 KB).

## Cómo encaja con el plan M3D-5 (sin modificarlo)
- **5.3** dice «etapa 1 con el GLB disponible y placeholders honestos 2–6». Estos modelos pueden ser esos placeholders. **Decisión del dueño (4-12-2026): la etapa 1 es la versión procedural `castle_s1.glb`**, no el modelo de terceros `assets/buildings/castle.glb`. Las 6 etapas son punto de partida: otra IA puede continuar y mejorarlas con esta guía y `tools/glb/`.
- **5.4** (sustitución sin salto de posición) funciona porque todas las etapas comparten huella, base en y=0 y centro.
- **5.6** (pruebas en niveles 1, 4, 5, 9, 10, 14, 15, 19, 20, 24 y 25) debe confirmar la etapa correcta en cada borde.
- Rutas en el catálogo de etapas (M3D-5.2): `assets/models/procedural/castle/castle_s<N>.glb`.

## Cómo se probó
`validar_glb.py` (todas ✓) y una vista previa con la cámara del juego (inclinación 55°, FOV 35°) en WebGL por software; captura revisada a ojo: las 6 etapas se distinguen y el castillo es reconocible.
**No probado:** carga dentro del juego (aún no conectado), Android real, rendimiento, luces y sombras del juego.

## Mejoras posibles (minibloque A+, solo si el dueño lo pide)
Ventanas y detalles de ladrillo; variante de color por facción; piezas de ruina o «en obras» para mostrar la mejora en curso; versión con menos triángulos para móviles muy antiguos.
