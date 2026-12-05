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
| M3D-4.2 Anclaje fijo | Pendiente | Castillo unido al centro de la cuadrícula |
| M3D-4.3 Identidad/instancia única | Pendiente | Una representación ligada al castillo real |
| M3D-4.4 Nivel real | Pendiente | Reflejar nivel existente, sin inventar modelos |
| M3D-4.5 Carga segura/ciclo de vida | Pendiente | Fallback y sin duplicados |
| M3D-4.6 Murallas y puerta | Pendiente | Comprobar huella y separación |
| M3D-4.7 Selección/panel | Pendiente | Tocar el castillo abre la acción existente |
| M3D-4.8 Integración y cierre | Pendiente | Pruebas globales y documentación |

## Registro de ejecución
### M3D-4.1 — Completado
- Fecha: 4 de diciembre de 2026
- Subbloque: M3D-4.1 Auditoría puntual del castillo (solo lectura)
- Archivos modificados: ninguno de código. Nuevo `AUDITORIA_M3D_4_1_CASTILLO.md`; actualizados este registro, `ESTADO_MUNDO_3D.md` y `HISTORIAL_MUNDO_3D.md`.
- Resultado: flujo completo documentado (`getCastleLv`, idx 112, `onPlotClick` → `openSheet('plot')`, API de `World3D`, `world3d:tap` sin oyentes, GLB único sin placeholder, idx/gidx).
- Pruebas ejecutadas: lectura estática y comparación código/documentos; ninguna prueba de ejecución (no aplica a una auditoría).
- Pruebas no realizadas: Android, GitHub Pages, navegador. Git no verificable (el ZIP no trae `.git`).
- Riesgos/bloqueos: el `world3d.js` del ZIP era 21×21 (no 51×51 como dicen los documentos). RESUELTO: el dueño ordenó «Rehacer» y M3D-3 se rehízo a 51×51 (4-12-2026; ver `ESTADO_MUNDO_3D.md`).
- Confirmación de que el siguiente subbloque NO fue iniciado: M3D-4.2 no iniciado.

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
