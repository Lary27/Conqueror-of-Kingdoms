# PLAN M3D — DESGLOSE GRANULAR Y CONTROL DE CONTEXTO
Proyecto: Conqueror of Kingdoms  
Complemento de `PLAN_MUNDO_3D.md`; no lo sustituye.

## 1. Estado de partida
Según el ZIP `Conqueror-of-Kingdoms-main.zip` revisado el 4-12-2026:
- M3D-0 a M3D-3: completados según `ESTADO_MUNDO_3D.md`.
- Siguiente bloque pendiente: M3D-4, castillo fijo e integración con el juego.
- Renderizador aislado: `world3d.js`.
- Librería: `vendor/three/` (Three.js r160 y GLTFLoader).
- Modelo disponible: `assets/buildings/castle.glb`.
- Mundo: cuadrícula 51×51, `CELL=6`; el centro lógico está definido por el diseño actual de `world3d.js`.
- M3D-3 usa conversión entre coordenadas 3D nuevas y los índices antiguos; NO asumir que `gidx` y `idx` son intercambiables.
- La cuadrícula de 51×51 es un mundo visual/espacial 3D. No modificar por ello el esquema ni los índices de Supabase.
- M3D-4 no debe implementar todavía colocación libre ni SQL.

## 2. Reglas obligatorias para todos los subbloques
1. Ejecutar exactamente un subbloque por petición del dueño.
2. Antes de editar, leer el código y documentos actuales; nunca confiar solo en este plan.
3. No rehacer M3D-0..3 ni reescribir `world3d.js` completo si basta un cambio localizado.
4. Mantener modo 2D como alternativa y no alterar su funcionamiento.
5. No tocar Supabase, SQL, Auth, RLS, datos ni RPC en M3D-4.
6. No crear almacenamiento local paralelo ni inventar niveles/posiciones.
7. No cambiar el tamaño 51×51, la cámara, los gestos, el terreno ni los caminos ya aceptados salvo que el subbloque lo exija y el dueño lo autorice.
8. No modificar reglas económicas, construcción, tropas, combate, tutorial de Princesa Jess ni progreso multijugador.
9. No publicar, hacer commit ni push.
10. No añadir dependencias, frameworks o proceso de compilación.
11. No afirmar que algo funciona en Android real o GitHub Pages si no se probó allí.
12. Si una dependencia no está clara, detenerse y documentar la duda; no improvisar.
13. Cada subbloque debe dejar el proyecto en un estado coherente, ejecutable y reversible.
14. Al finalizar, informar archivos modificados, pruebas reales, pruebas no realizadas, riesgos y siguiente subbloque. Actualizar el documento de estado.
15. Si Claude está cerca del límite de contexto, terminar el subbloque actual en un punto seguro; nunca empezar otro.

## 3. M3D-4 — Castillo fijo e integración con el juego
**Objetivo general:** que el castillo 3D represente al castillo real del jugador, permanezca en su posición central reservada y conserve las interacciones existentes. Dividido en ocho subbloques.

### M3D-4.1 — Auditoría puntual del castillo (SOLO LECTURA)
**Objetivo:** averiguar exactamente cómo el juego identifica el castillo, obtiene su nivel, procesa toques y dibuja el modelo 3D actual.

Tareas:
- Leer `world3d.js`, `game.js`, `map.js`, `index.html`, `ESTADO_MUNDO_3D.md` y los documentos M3D.
- Localizar `getCastleLv()` y confirmar cómo se encuentra la celda `bld:'castle'`.
- Localizar `World3D.layout`, centro de la cuadrícula, celda tipo castle y evento `world3d:tap`.
- Determinar qué métodos públicos tiene `window.World3D` y cómo se inicia/detiene el renderizador.
- Seguir el flujo de selección actual del castillo en 2D y los paneles/acciones que abre.
- Confirmar si el GLB actual se crea una vez, si ya tiene posición y si existe un placeholder.
- Identificar la diferencia entre índice antiguo (`idx`) e índice de cuadrícula 3D (`gidx`).

No hacer:
- No editar código.
- No cambiar la posición, modelo, escala, eventos ni paneles.
- No tocar SQL/Supabase.

Entregables:
- `AUDITORIA_M3D_4_1_CASTILLO.md` con rutas y nombres exactos de funciones, flujo de datos, hallazgos, riesgos y propuesta mínima.
- Actualizar solo el estado documental indicando M3D-4.1 completado, si realmente se completó.

Aceptación:
- La auditoría permite que otra sesión implemente el siguiente subbloque sin buscar de nuevo todo el proyecto.
- `git diff` vacío en código.

### M3D-4.2 — Anclaje fijo del castillo en la cuadrícula 51×51
**Dependencia:** M3D-4.1 aprobado.

Objetivo: asegurar que el objeto visual del castillo se sitúe en el centro reservado del mundo, sin depender de la posición de cámara ni de la celda seleccionada.

Tareas:
- Usar el contrato de coordenadas y `World3D.layout` ya existentes.
- Calcular la posición desde la celda central reservada mediante funciones existentes; no duplicar fórmulas si ya hay helper.
- Mantener Y en el suelo, orientación del GLB ya comprobada y escala/huella dentro de la zona 3×3 reservada.
- Evitar que `pan`, zoom, resize o `World3D.center()` desplacen el castillo respecto al terreno.
- No alterar el trazado de murallas ni el tamaño de la cuadrícula.

Pruebas:
- Comprobar posición en coordenadas del mundo y celda lógica.
- Comprobar que pan en cuatro direcciones y zoom no alteran la relación castillo-terreno.
- Comprobar que el castillo permanece centrado después de resize.
- `node --check` y pruebas existentes.

Aceptación: el castillo queda anclado al centro de su zona y no flota, se hunde ni se desplaza con la cámara.

### M3D-4.3 — Vinculación del castillo visual con la identidad real
**Dependencia:** M3D-4.1; M3D-4.2.

Objetivo: distinguir el castillo principal real de otros objetos y evitar crear duplicados.

Tareas:
- Identificar la única instancia visual que representa al `bld:'castle'`.
- Vincularla al estado de la partida por medio de las funciones/estado existentes.
- No crear una segunda fuente de verdad ni un objeto persistente paralelo.
- Si el estado aún no está listo al iniciar el renderizador, esperar a que esté disponible y actualizar sin duplicar.
- Manejar carga inicial, reentrada al modo 3D y retorno al 2D.

Pruebas:
- Inicialización con estado ya cargado.
- Inicialización antes de que el estado esté disponible, si esa secuencia existe.
- Entrar/salir de 3D repetidamente: una sola instancia.
- Recarga de escena: sin duplicados.

Aceptación: existe una única representación 3D del castillo, asociada al castillo de la partida.

### M3D-4.4 — Nivel real del castillo y sincronización visual básica
**Dependencia:** M3D-4.3.

Objetivo: que el nivel mostrado por el sistema 3D sea el nivel real que el juego ya reconoce, sin crear aún las seis etapas visuales.

Tareas:
- Leer el nivel mediante la fuente actual (confirmar `getCastleLv()` y el momento en que se actualiza).
- Mantener el modelo base disponible; no inventar modelos de etapas 2–6.
- Exponer/actualizar un dato visual de nivel si el renderizador necesita mostrarlo, sin duplicar lógica de juego.
- Refrescar cuando la mejora del castillo se confirme y cuando se cargue una partida.
- No reproducir todavía una animación de cambio de GLB ni simular modelos inexistentes.

Pruebas:
- Nivel inicial.
- Cambios a nivel 2, 4 y 5 en entorno de prueba, sin alterar progreso real.
- Recarga con nivel distinto, si el entorno permite simularlo.
- Valor inválido/ausente: conservar visual seguro y registrar advertencia no fatal.

Aceptación: el sistema 3D consulta y refleja el nivel real; el GLB único sigue siendo explícitamente el modelo de prueba base.

### M3D-4.5 — Carga segura, error y ciclo de vida del modelo
**Dependencia:** M3D-4.3.

Objetivo: evitar que el castillo desaparezca o se duplique cuando falla la carga o se reabre el modo 3D.

Tareas:
- Revisar el manejo actual del GLTFLoader antes de cambiarlo.
- Mantener el fallback actual 2D cuando WebGL o GLB no estén disponibles.
- Evitar peticiones repetidas innecesarias y liberaciones prematuras.
- Si se destruye el renderer, liberar recursos solo cuando ya no se usan.
- Gestionar errores de carga sin dejar una promesa/reintento infinito.
- No optimizar texturas en este subbloque; eso pertenece a M3D-8.

Pruebas:
- GLB disponible.
- GLB bloqueado o ruta incorrecta en entorno controlado.
- Entrar/salir varias veces.
- Pérdida de contexto WebGL si la prueba automatizada lo permite.

Aceptación: no hay duplicados, pantalla 3D vacía permanente ni pérdida de la alternativa 2D.

### M3D-4.6 — Separación visual con murallas y puerta
**Dependencia:** M3D-4.2.

Objetivo: comprobar que el castillo no atraviesa las murallas, la puerta, caminos ni límites de su zona.

Tareas:
- Leer el trazado real creado en M3D-3; no reconstruirlo a ojo.
- Comparar la huella visual del GLB con la zona central 3×3 y los caminos/plaza adyacentes.
- Ajustar solo escala, altura o alineación local si las pruebas muestran un defecto.
- No mover murallas, puerta, caminos ni castillo de su posición contractual.
- Documentar cualquier solapamiento que dependa de un futuro GLB distinto.

Pruebas:
- Vista inicial y zoom cercano.
- Vista de frente y paneo alrededor del centro.
- Confirmar que el GLB no ocupa accidentalmente celdas de construcción vecinas.

Aceptación: el modelo base no invade visualmente las zonas reservadas y mantiene proporción legible.

### M3D-4.7 — Selección y panel del castillo desde el mundo 3D
**Dependencia:** M3D-4.1 y M3D-4.3.

Objetivo: que tocar el castillo en 3D active la misma selección/panel del castillo que el mapa actual, sin duplicar reglas.

Tareas:
- Seguir el evento `world3d:tap` y el flujo de `onPlotClick` o su equivalente real.
- Detectar el toque en el área del castillo usando la celda/huella que ya define el mundo.
- Invocar la ruta de selección existente, no copiar el contenido del panel.
- Evitar que un toque en el castillo se interprete como toque de una celda vecina.
- Respetar bloqueo del tutorial y overlays del HUD.

Pruebas:
- Toque corto en el centro del castillo.
- Toques cerca de sus bordes.
- Arrastre y pellizco: no deben abrir el panel.
- Modo 2D: comportamiento sin cambios.
- Tutorial: no saltar ni romper los pasos.

Aceptación: tocar el castillo en 3D abre el panel/acción existente del castillo una sola vez; los demás gestos no lo activan.

### M3D-4.8 — Integración final y cierre de M3D-4
**Dependencia:** M3D-4.2 a M3D-4.7.

Objetivo: verificar todo el conjunto y dejar documentación coherente.

Tareas:
- Ejecutar pruebas unitarias existentes y añadir pruebas específicas mínimas si hacen falta.
- Verificar que no hay duplicados, errores de consola ni regresiones conocidas.
- Revisar modo 2D, modo 3D, cámara, selección, nivel, carga y fallback.
- Revisar `git diff` y descartar cambios fuera del alcance.
- Actualizar `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md` y este registro.
- Entregar resumen de archivos cambiados, pruebas y limitaciones.

Aceptación:
- Todos los criterios de 4.2–4.7 están satisfechos.
- Documentación refleja exactamente lo probado.
- M3D-4 se marca completado solo después de esta revisión.

## 4. Desglose futuro: no ejecutar todavía
Los bloques siguientes también deben dividirse antes de ejecutarse, para evitar sesiones demasiado largas. Esta tabla es una planificación preliminar, no una autorización para empezar.

### M3D-5 — Etapas visuales del castillo
- 5.1: auditar niveles, eventos de mejora y contrato de actualización.
- 5.2: crear catálogo independiente de etapas y función nivel→etapa.
- 5.3: conectar etapa 1 con el GLB disponible y placeholders honestos 2–6.
- 5.4: implementar sustitución segura de modelo sin salto de posición.
- 5.5: transición animada solo tras mejora confirmada.
- 5.6: pruebas de límites 1, 4, 5, 9, 10, 14, 15, 19, 20, 24 y 25.
- 5.7: documentación, limpieza y cierre.

### M3D-6 — Colocación libre y persistencia de ubicación
**Importante:** el dueño autorizó expresamente tocar Supabase en M3D-6, solo para validar y guardar celda/orientación de edificios. Esa autorización NO se extiende a otros cambios de base de datos.
- 6.1: auditoría del estado actual de construcción, RPC, esquema, RLS y formato `cells` (solo lectura).
- 6.2: especificación de reglas de ubicación, huellas, límites y orientación; sin SQL.
- 6.3: diseño y revisión del SQL/RPC idempotente; no ejecutar aún.
- 6.4: prueba en seco/entorno seguro y revisión de seguridad; no tocar datos reales.
- 6.5: aprobación explícita del dueño antes de ejecutar SQL en Supabase.
- 6.6: implementar el modo de previsualización y validación visual en cliente.
- 6.7: conectar la confirmación a la RPC y manejar errores.
- 6.8: pruebas de no solapamiento, límites, rotación y sincronización entre dos jugadores.
- 6.9: documentación y cierre.
No asumir que una autorización anterior permite ejecutar SQL sin presentar el SQL final y recibir aprobación explícita.

### M3D-7 — Catálogo y modelos de edificios
- 7.1: auditar lista de edificios y activos disponibles/licencias.
- 7.2: definir formato del catálogo (rutas, huellas, escala, pivote, orientación).
- 7.3: integrar Forja de Almas como primer modelo no-castillo, si el activo y licencia se verifican.
- 7.4: integrar edificios restantes uno por uno o por grupos pequeños.
- 7.5: carga diferida/caché de modelos cercanos.
- 7.6: pruebas y cierre.

### M3D-8 — Rendimiento y móviles
- 8.1: medir baseline (descarga, tiempo, FPS, memoria si disponible).
- 8.2: optimizar texturas/GLB con método compatible comprobado.
- 8.3: ajustar calidad adaptativa y sombras.
- 8.4: ciclo de vida, liberación de recursos y pérdida de contexto.
- 8.5: pruebas en dispositivos/navegadores disponibles y registro honesto.
- 8.6: cierre.

### M3D-9 — Integración final
- 9.1: auditoría de regresiones 2D/3D.
- 9.2: compatibilidad con HUD y tutorial Princesa Jess.
- 9.3: prueba de persistencia/multijugador sin alterar reglas.
- 9.4: documentación, empaquetado y checklist de publicación.
- 9.5: preparar entrega; publicar solo con autorización expresa.

## 5. Regla para crear más subbloques
Si cualquier subbloque futuro parece requerir más de una sesión corta o mezcla auditoría, arquitectura, implementación y pruebas, dividirlo antes de ejecutarlo. No superar un objetivo principal por subbloque. Cada subbloque nuevo debe incluir objetivo, dependencias, alcance, pasos, exclusiones, pruebas, aceptación y entregables.
