# ESTADO DE LOS SUBBLOQUES M3D
Última actualización del paquete: 4 de diciembre de 2026.  
Este documento es un registro complementario; el estado maestro sigue en `ESTADO_MUNDO_3D.md`.

## Estado heredado
| Bloque | Estado según el ZIP revisado |
|---|---|
| M3D-0 | Completado |
| M3D-1 | Completado |
| M3D-2 | Completado |
| M3D-3 | Completado |
| M3D-4 | Pendiente |
| M3D-5 a M3D-9 | Pendientes |

## M3D-4 — Castillo fijo
| Subbloque | Estado | Resultado |
|---|---|---|
| M3D-4.1 Auditoría puntual | **Completado (4-12-2026)** | `AUDITORIA_M3D_4_1_CASTILLO.md`. Hallazgo (el ZIP traía `world3d.js` 21×21) RESUELTO: M3D-3 rehecho a 51×51 el 4-12-2026 |
| M3D-4.2 Anclaje fijo | **Completado (4-12-2026)** | `world3d.js` (`anchorCastle`, `World3D.castleInfo`) + `test_m3d4_2_castillo.py`: 28 ✓ |
| M3D-4.3 Identidad/instancia única | Pendiente | Una representación ligada al castillo real |
| M3D-4.4 Nivel real | Pendiente | Reflejar nivel existente, sin inventar modelos |
| M3D-4.5 Carga segura/ciclo de vida | Pendiente | Fallback y sin duplicados |
| M3D-4.6 Murallas y puerta | Pendiente | Comprobar huella y separación |
| M3D-4.7 Selección/panel | Pendiente | Tocar el castillo abre la acción existente |
| M3D-4.8 Integración y cierre | Pendiente | Pruebas globales y documentación |

## Registro de ejecución
### Guía de modelos GLB — Bloque A (castillo, 6 etapas) — Completado (4-12-2026)
- Fuera de la numeración M3D: por petición del dueño. Archivos nuevos: `GUIA_MODELOS_GLB.md`, `GUIA_GLB_A_CASTILLO.md`, `GUIA_GLB_B_A_E_EDIFICIOS.md`, `tools/glb/*` (4 scripts) y `assets/models/procedural/castle/castle_s1..s6.glb`. Código del juego sin cambios.
- Pruebas: `validar_glb.py` TODO OK (232–5.504 triángulos, 10–105 KB, misma huella en las 6 etapas, base en y=0); vista previa con la cámara del juego revisada a ojo. No probado: carga in-game, Android, rendimiento.
- Decisión del dueño (4-12-2026): la etapa 1 del castillo será la versión procedural (`castle_s1.glb`).
- Pendiente: conectar a M3D-5.3 (cuando el dueño lo ordene) y Bloques B–E.

### M3D-4.1 — Completado
- Fecha: 4 de diciembre de 2026
- Subbloque: M3D-4.1 Auditoría puntual del castillo (solo lectura)
- Archivos modificados: ninguno de código. Nuevo `AUDITORIA_M3D_4_1_CASTILLO.md`; actualizados este registro, `ESTADO_MUNDO_3D.md` y `HISTORIAL_MUNDO_3D.md`.
- Resultado: flujo completo documentado (`getCastleLv`, idx 112, `onPlotClick` → `openSheet('plot')`, API de `World3D`, `world3d:tap` sin oyentes, GLB único sin placeholder, idx/gidx).
- Pruebas ejecutadas: lectura estática y comparación código/documentos; ninguna prueba de ejecución (no aplica a una auditoría).
- Pruebas no realizadas: Android, GitHub Pages, navegador. Git no verificable (el ZIP no trae `.git`).
- Riesgos/bloqueos: el `world3d.js` del ZIP era 21×21 (no 51×51 como dicen los documentos). RESUELTO: el dueño ordenó «Rehacer» y M3D-3 se rehízo a 51×51 (4-12-2026; ver `ESTADO_MUNDO_3D.md`).
- Confirmación de que el siguiente subbloque NO fue iniciado: M3D-4.2 no iniciado (se ejecutó después, por orden del dueño; ver abajo).

### M3D-4.2 — Completado
- Fecha: 4 de diciembre de 2026
- Subbloque: M3D-4.2 Anclaje fijo del castillo en la cuadrícula 51×51
- Archivos modificados: `world3d.js` (+22 líneas), nuevo `test_m3d4_2_castillo.py`; registros `ESTADO_M3D_SUBBLOQUES.md`, `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md`. `index.html`, `game.js`, `vendor/`, Supabase y datos sin cambios.
- Qué se hizo: `anchorCastle()` coloca el castillo en el centro de la celda reservada `cellCenter(MID, MID)` = (25,25) con Y=0, colgado de la escena (no de la cámara), con nombre `castle`. Nuevo `World3D.castleInfo()` de solo lectura (posición mundial, celda lógica, huella, `parentIsScene`; `null` antes de cargar). No se tocaron la cuadrícula, la muralla, la cámara ni la escala.
- Pruebas ejecutadas (Chromium sin pantalla, WebGL por software, toques reales): 28 ✓: posición (0,0,0) = celda (25,25) = idx antiguo 112; base en y=0; huella 16,2 × 15,3 dentro de la zona 3×3 (±9) y centrada; pan en 4 direcciones, `center()`, zoom 480 y 28 y resize (360×640, 412×915, 800×360, 390×630) no mueven el castillo en el mundo; centrado en horizontal tras resize; tocar el castillo tras mover todo → tipo castle, idx 112; ocultar/mostrar mantiene el mismo sitio; sin errores de JavaScript. También en verde: `test_m3d3_terreno.py` (32 ✓), `node --check world3d.js` y las 7 pruebas Node existentes.
- Pruebas no realizadas: Android real, FPS/memoria, juego completo con HUD, GitHub Pages. Git no verificable.
- Riesgos/bloqueos: ninguno nuevo. El castillo sigue mostrando siempre el modelo de etapa 1 y tocarlo aún no abre su hoja (M3D-4.4 y M3D-4.7).
- Confirmación de que el siguiente subbloque NO fue iniciado: M3D-4.3 no iniciado.

### Plantilla para cada cierre
- Fecha:
- Subbloque:
- Archivos modificados:
- Resultado:
- Pruebas ejecutadas:
- Pruebas no realizadas:
- Riesgos/bloqueos:
- Confirmación de que el siguiente subbloque NO fue iniciado:

## Recordatorio
El archivo maestro `ESTADO_MUNDO_3D.md` también debe actualizarse cuando se complete un subbloque relevante. No basta con actualizar este registro. El historial M3D debe registrar hechos ya realizados, no planes.
