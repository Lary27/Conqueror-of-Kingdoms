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
| M3D-4.3 Identidad/instancia única | **Completado (4-12-2026)** | `world3d.js` (`castleIdentity`, `bindCastle`, `World3D.castle()`, carga única) + `test_m3d4_3_castillo.py`: 20 ✓ |
| M3D-4.4 Nivel real | **Completado (4-12-2026)** | `world3d.js` (`castleLevel`, `refreshCastle`, `World3D.refresh()`, evento `world3d:castlelevel`) + `test_m3d4_4_nivel.py`: 22 ✓ |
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

### M3D-4.3 — Completado
- Fecha: 4 de diciembre de 2026
- Subbloque: M3D-4.3 Vinculación del castillo visual con la identidad real
- Archivos modificados: `world3d.js` (+≈45 líneas), nuevo `test_m3d4_3_castillo.py`; registros `ESTADO_M3D_SUBBLOQUES.md`, `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md` y una línea de `CLAUDE.md`. `index.html`, `game.js`, `vendor/`, Supabase y datos sin cambios.
- Qué se hizo: (1) `castleIdentity()` lee en el momento la celda `bld:'castle'` de `state.grid` (idx antiguo real; nada guardado ni persistido). (2) `bindCastle()` marca la única instancia 3D (`userData.isCastle/bound/idx/legacyIdx`) sin moverla; si la partida aún no está lista, `watchBind()` reintenta cada 0,5 s (máx. ~30 s) y liga sin crear otro castillo. (3) `ensureLoaded()` usa una sola promesa: varios `show()` simultáneos esperan la misma carga (antes el 2.º mostraba un aviso falso de «no se pudo cargar»); además se retira cualquier otro objeto `isCastle` antes de añadir la instancia. (4) Nuevo `World3D.castle()` de solo lectura: `present, instances, bound, idx, legacyIdx (112), gidx (1300), r, c, contractOk, stateReady`. Si los datos pusieran el castillo en otra celda, `contractOk=false` + aviso no fatal en consola, y el 3D lo mantiene en el centro.
- Pruebas ejecutadas (Chromium sin pantalla, WebGL por software; página mínima que imita `state`/`getCastleLv` del juego): 20 ✓ — identidad leída antes de cargar; 1 instancia; ligado a idx 112 = (25,25) = gidx 1300; entrar/salir 6 veces y 3 `show()` simultáneos → 1 instancia y 1 sola petición del GLB; `state` reasignado (reinicio) → identidad fresca; castillo en otra celda → detectado sin moverlo ni duplicarlo; partida que llega tarde → se liga sola; GLB bloqueado → vuelve al 2D sin instancia (comportamiento de M3D-1 intacto); sin errores de JavaScript. Regresión: `test_m3d4_2_castillo.py` 28 ✓, `test_m3d3_terreno.py` 32 ✓, 7 pruebas Node (222 comprobaciones) y `node --check` de todos los .js en verde.
- Pruebas no realizadas: juego completo (`index.html` con `game.js` real, HUD, tutorial), Android real, GitHub Pages, Supabase, rendimiento. Git no verificable (el ZIP no trae `.git`).
- Riesgos/bloqueos: ninguno nuevo. El nivel todavía NO se lee (es M3D-4.4); tocar el castillo sigue sin abrir su hoja (M3D-4.7); si el GLB falla sigue sin placeholder ni reintento (M3D-4.5).
- Confirmación de que el siguiente subbloque NO fue iniciado: M3D-4.4 no iniciado.

### M3D-4.4 — Completado
- Fecha: 4 de diciembre de 2026
- Subbloque: M3D-4.4 Nivel real del castillo y sincronización visual básica
- Archivos modificados: `world3d.js` (+≈30 líneas), nuevo `test_m3d4_4_nivel.py`; registros `ESTADO_M3D_SUBBLOQUES.md`, `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md`, una línea de `CLAUDE.md`. `index.html`, `game.js`, Supabase y datos sin cambios.
- Qué se hizo: `castleLevel()` lee `getCastleLv()` (fuente real; no duplica su lógica) y valida entero 1…`CONFIG.maxCastleLv` (25 si no existe). `refreshCastle()` actualiza `userData.lv/stage` de la instancia y emite `world3d:castlelevel` ({lv, stage, prev}) solo cuando cambia. `stageOf(lv)` es función pura (1–4, 5–9, 10–14, 15–19, 20–24, 25 → etapas 1–6) y solo informa: el modelo sigue siendo el GLB único (`modelStage: 1`); las 6 etapas visuales y su animación son M3D-5. Como `game.js` no tiene evento de «nivel cambió», mientras el 3D está visible se lee el nivel cada 1 s (solo lee un número, no dibuja); al ocultarse se detiene y al volver a mostrarse se pone al día. Nivel inválido/ausente → se conserva el último válido (o 1) y se avisa UNA vez en consola (no fatal). `World3D.castle()` suma `lv, lvValid, stage, lvShown, modelStage`; nuevo `World3D.refresh()`.
- Pruebas ejecutadas (Chromium sin pantalla, WebGL por software; página mínima que imita `state`/`getCastleLv`/`CONFIG` del juego): 22 ✓ — nivel inicial; cambios a 2, 4 y 5 detectados solos; eventos solo en cambios; castillo sin cambio de posición/tamaño; límites de etapa 9/10/14/15/19/20/24/25; `refresh()`; sin sondeo con el 3D oculto y puesta al día al volver; partida cargada en nivel 12; valores inválidos ('x', 999, 2.5) conservan el último válido con un solo aviso y se recupera; sin `getCastleLv` no se rompe; sin errores de JS. Regresión: 4.3 (20 ✓), 4.2 (28 ✓), M3D-3 (32 ✓), 7 pruebas Node (222) y `node --check` de todos los .js.
- Pruebas no realizadas: juego completo con `game.js` real (mejora real de castillo, servidor R4.3c), HUD/tutorial, Android real, GitHub Pages, Supabase. Git no verificable.
- Riesgos/bloqueos: la detección es por lectura cada 1 s (retardo ≤ 1 s tras confirmarse la mejora); si el dueño autoriza más adelante un gancho mínimo en `game.js`, bastaría llamar a `World3D.refresh()`. Los niveles 0/null/NaN en los datos los convierte `getCastleLv()` en 1 antes de llegar al 3D.
- Confirmación de que el siguiente subbloque NO fue iniciado: M3D-4.5 no iniciado.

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
