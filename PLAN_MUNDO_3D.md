# PLAN DEL MUNDO 3D — Conqueror of Kingdoms

**Documento independiente.** No sustituye el plan técnico R1–R6 ni el rediseño del HUD V1–V16.  
**Estado inicial:** pendiente de iniciar.  
**Activo de prueba disponible:** un GLB del castillo nivel 1. No se da por hecho que existan modelos de las otras etapas.

## 0. Decisiones del dueño (4 dic 2026) — VINCULANTES para los bloques

1. **Cámara:** vista **de frente** (filas/columnas alineadas con la pantalla), sin giro por deslizamiento.
2. **Terreno/cuadrícula:** el dueño NO quiere solo ampliarlo «de adorno»: pide un **terreno más grande junto con los edificios** (el mundo y las celdas crecen). Interpretación de Claude (confirmar en M3D-3): ampliar de verdad la cuadrícula lógica (p. ej. 21×21; el servidor admite hasta 999 celdas = máx. 31×31) con el Castillo y las murallas fijos y centrados. Esto cambia la fórmula `idx = r·N + c` ⇒ exige un bloque técnico que migre `player_buildings.cells` y `state.grid` sin perder partidas.
3. **Construcción libre con botón 🔨** (sustituye a las parcelas fijas). Flujo pedido:
   1. Botón **🔨** en el HUD. Su icono debe poder cambiarse por una **imagen con ruta exacta** (constante editable, p. ej. `BUILD_BTN_ICON`; si la imagen falta o falla, se muestra 🔨).
   2. Al tocarlo abre la lista de **edificios** disponibles; el jugador elige uno.
   3. El edificio aparece como **vista previa**: tinte **verde** si el lugar está disponible, **rojo** si no.
   4. Abajo, **tres iconos**: (izquierda) **girar** el edificio sobre su misma posición, 90° a la izquierda por toque (4 toques = orientación original); (centro) **construir**; (derecha) **✕ cancelar**.
4. **Supabase SÍ se toca en M3D-6 (autorizado por el dueño):** el servidor debe validar y guardar dónde construye el jugador (celda, orientación, no solapar, no en Castillo/murallas, dentro del terreno). Se hace como bloque técnico coordinado: SQL idempotente + prueba con usuario simulado + cliente. Es una **excepción expresa a la regla 10** de la cola 3D, limitada a posición/orientación de edificios.
5. **Crédito del modelo:** `castle.glb` es de Sloyd, autor anónimo, **CC BY 4.0** (exige crédito). Ver `CREDITOS_MODELOS_3D.md`.

## 1. Resultado que debe conseguirse

Transformar la vista de ciudad en un escenario 3D que se sienta como un reino/castillo visto desde una cámara inclinada, no como una cuadrícula plana con iconos pequeños.

- Terreno y mapa de ciudad más amplios.
- Parcelas/celdas de edificios mayores, con separación visual suficiente para apreciar los modelos.
- Modelos 3D GLB con materiales y detalles visibles.
- Castillo principal y murallas en posiciones fijas.
- El jugador decide dónde colocar los demás edificios.
- Cámara estable: deslizar arriba/abajo/izquierda/derecha desplaza el mapa; no hace girar la cámara.
- Pellizcar con dos dedos acerca/aleja.
- El castillo cambia de aspecto por etapas a medida que sube de nivel, con transición animada y escala controlada.
- El nivel 25 es la etapa visual máxima y debe destacar como centro de la ciudad.
- Mantener una experiencia fluida en Android y un retorno seguro al mapa actual mientras se desarrolla.

## 2. Reglas de diseño que no se deben reinterpretar

### 2.1 Colocación

| Elemento | Regla |
|---|---|
| Castillo principal | Posición fija y central; el jugador no lo mueve |
| Murallas | Trazado/posiciones establecidos; el jugador no las mueve |
| Otros edificios | El jugador elige la ubicación dentro del terreno permitido |
| Edificio en colocación | Mostrar una previsualización antes de confirmar |
| Casilla ocupada o ubicación inválida | No permitir colocar; indicar claramente el motivo |
| Reubicar edificio | Permitido solo si las reglas del juego lo permiten y la operación queda validada |

La colocación libre no significa colocar objetos en cualquier punto sin reglas: se debe usar una cuadrícula de referencia, límites del terreno, huellas de ocupación, separación mínima y comprobación de colisiones.

### 2.2 Cámara y controles

- Perspectiva 3D inclinada, tipo estrategia/isométrica, con el castillo visible y el terreno legible.
- El gesto de un dedo desplaza la cámara sobre el plano del terreno en cuatro direcciones.
- El gesto de dos dedos controla el zoom.
- El gesto de arrastrar con un dedo NO rota la cámara ni hace una órbita de 360°.
- No activar giro automático.
- La orientación inicial debe ser fija. Si más adelante se aprueba girar la vista, usar controles explícitos y giros discretos (por ejemplo, cuartos de vuelta), nunca mezclar el giro con el desplazamiento.
- Limitar el desplazamiento para que el usuario no pierda el terreno ni deje el castillo fuera del mundo.
- Los botones/HUD no deben interceptar los gestos destinados al escenario.

### 2.3 Escala y estética

- Aumentar el tamaño del terreno y de las celdas de construcción en relación con la vista actual.
- No escalar el castillo sin límite al subir de nivel.
- Definir una huella máxima y una altura máxima visual para cada etapa.
- Dejar márgenes para murallas, caminos, edificios cercanos y cámara.
- Priorizar el detalle del modelo y la silueta antes que hacerlo desproporcionadamente grande.
- Mantener coherencia de escala entre todos los GLB; aplicar normalización de escala/origen al importar.

### 2.4 Etapas visuales del castillo

| Etapa | Niveles | Intención visual |
|---|---:|---|
| 1 | 1–4 | Castillo básico, pequeño y sencillo |
| 2 | 5–9 | Más fortificado, algo más alto y detallado |
| 3 | 10–14 | Fortaleza desarrollada, torres y defensas más notorias |
| 4 | 15–19 | Castillo avanzado, mayor riqueza arquitectónica |
| 5 | 20–24 | Fortaleza de alto nivel, muy elaborada y majestuosa |
| 6 | 25 | Modelo culminante, el más impresionante y reconocible |

El sistema debe seleccionar etapa con una función única y comprobable. Solo se cambia el modelo al cruzar los límites 5, 10, 15, 20 y 25. Dentro de una etapa, subir un nivel actualiza estadísticas y etiquetas, pero no sustituye el modelo.

**Activos actuales:** solo está disponible el GLB del castillo básico/nivel 1. Hasta que se entreguen los demás GLB, las etapas 2–6 deben figurar como pendientes o usar una representación provisional claramente documentada. No fingir que son modelos distintos. El sistema debe permitir reemplazar las rutas de los modelos sin cambiar la lógica de niveles.

### 2.5 Animación de mejora

Al cruzar a una nueva etapa:
1. Confirmar que la mejora del edificio ya fue aceptada por la lógica existente del juego.
2. Cargar el nuevo GLB sin retirar prematuramente el modelo anterior.
3. Alinear ambos modelos por el mismo punto de apoyo, orientación y escala de referencia.
4. Ejecutar una transición breve y legible (por ejemplo, fundido/ensamblaje de piezas/efecto de construcción), sin bloquear los controles.
5. Liberar geometrías, materiales y texturas del modelo anterior cuando ya no se usen.
6. Si falla la carga del nuevo GLB, conservar el modelo anterior y mostrar un error recuperable; nunca dejar el castillo invisible.

No reproducir una animación completa cada vez que el jugador recarga la página. La animación es para el momento real de mejora o para una opción de vista previa.

## 3. Plan de bloques independientes

Cada bloque debe terminar en un estado funcional, con pruebas y documentación actualizada. No ejecutar más de un bloque por orden del dueño.

### M3D-0 — Auditoría técnica y contrato del mundo 3D (sin modificar el juego)

**Objetivo:** conocer exactamente cómo está construido el mapa actual antes de elegir la integración.

**Tareas completas del bloque:**
- Revisar los archivos reales del repositorio y localizar el mapa de ciudad, mapa de reino, estado `state.grid`, niveles, parcelas, murallas, cámara/zoom, gestos táctiles, tutorial y renderizado.
- Identificar cómo se guardan actualmente las posiciones y los niveles de edificios, qué datos son locales y cuáles ya tienen respaldo de servidor.
- Revisar el GLB de prueba: dimensiones, origen/pivote, orientación, materiales, texturas, número aproximado de mallas/materiales y peso.
- Evaluar una solución 3D compatible con el proyecto actual (por ejemplo, Three.js + GLTFLoader, solo si la auditoría confirma que encaja). No convertir todo el proyecto a framework ni introducir un proceso de compilación sin necesidad.
- Definir el contrato de coordenadas: unidades del mundo, tamaño de celda, origen, orientación y huella de cada edificio.
- Definir el contrato de cámara y gestos según las reglas de la sección 2.2.
- Identificar la dependencia con R4.3d y el futuro guardado autoritativo de edificios/posiciones.
- Proponer estructura de carpetas y nombres para los GLB de las seis etapas.

**No hacer:** no cambiar archivos del juego, no instalar dependencias, no tocar Supabase/SQL, no reemplazar el mapa 2D.

**Entregables:** informe de auditoría, lista de riesgos/bloqueos, decisión técnica justificada y contrato de coordenadas/controles.  
**Aceptación:** cualquier otra IA puede implementar M3D-1 sin tener que adivinar el formato del mapa, los gestos o la fuente de verdad de las posiciones.

### M3D-1 — Renderizador 3D aislado con el GLB de prueba

**Objetivo:** demostrar que el castillo GLB se puede mostrar dentro del juego sin romper el mapa actual.

**Tareas completas:**
- Crear un módulo 3D aislado y su contenedor; no reescribir los scripts clásicos existentes.
- Cargar el GLB actual y mostrarlo con cámara, iluminación y materiales adecuados.
- Normalizar escala y punto de apoyo para que el castillo no aparezca hundido, flotando o fuera de cuadro.
- Añadir indicador de carga y manejo de error; si falla WebGL o la descarga, mostrar el mapa anterior.
- Activar el 3D solo en una ruta/modo de prueba claramente controlado; conservar el mapa 2D como alternativa.
- Evitar cargar el GLB repetidamente en cada render del HUD.

**No hacer:** no cambiar aún las reglas de construcción, ubicación, Supabase ni los datos guardados.  
**Aceptación:** el GLB aparece correctamente, se puede cerrar/volver al mapa anterior y no hay errores nuevos de JavaScript.

### M3D-2 — Cámara 3D y gestos móviles

**Objetivo:** conseguir la sensación 3D y controles predecibles.

**Tareas completas:**
- Cámara inclinada estable, con perspectiva elegida y documentada.
- Desplazamiento del escenario con un dedo en arriba/abajo/izquierda/derecha.
- Zoom con pellizco de dos dedos.
- El desplazamiento no modifica el ángulo de cámara.
- Sin rotación automática ni órbita libre de 360°.
- Límites de cámara, velocidad y sensibilidad adecuados para Android vertical.
- Evitar conflictos entre gestos del mapa, botones, ventanas y tutorial.
- Si el entorno permite pruebas automatizadas, simular desplazamiento/zoom; dejar anotado que no equivale a una prueba táctil real.

**Aceptación:** los cuatro deslizamientos desplazan el mundo en el sentido esperado; el pellizco acerca/aleja; un deslizamiento normal nunca da vueltas al mapa.

### M3D-3 — Terreno ampliado, cuadrícula y celdas mayores

**Objetivo:** que el escenario deje de verse pequeño y apretado.

**Tareas completas:**
- Construir el terreno 3D con dimensiones claramente mayores que la representación actual **y ampliar la cuadrícula lógica junto con los edificios (decisión 2 del dueño; fijar tamaño y plan de migración de índices antes de tocar datos).**
- Aumentar el tamaño útil de las celdas/huellas de construcción y la separación visual.
- Conservar coordenadas lógicas y correspondencia con los edificios existentes.
- Crear caminos/zonas transitables y límites del terreno sin tapar edificios.
- Mantener el castillo y el trazado de murallas en las ubicaciones definidas.
- Ajustar cámara y zoom inicial para que el usuario aprecie detalles sin perder la visión general.
- Probar diferentes tamaños de pantalla y evitar que el HUD reduzca excesivamente el área del mundo.

**Aceptación:** se distinguen el terreno, las celdas y los edificios; el mapa ofrece más espacio visual sin perder la correspondencia con los datos del juego.

### M3D-4 — Castillo fijo: integración del modelo base

**Objetivo:** integrar el GLB disponible como castillo principal.

**Tareas completas:**
- Vincular el castillo 3D con el nivel real del castillo del juego.
- Fijar su posición y orientación; el jugador no puede moverlo.
- Ajustar base, escala, altura y huella dentro de la zona central reservada.
- Mantener murallas en posiciones fijas y comprobar que no atraviesen el modelo.
- Respetar selección, panel de información y demás acciones existentes del castillo.
- Mantener una alternativa segura si el GLB no carga.

**Aceptación:** el castillo aparece en su ubicación establecida, coincide con el nivel del juego y no rompe las funciones actuales.

### M3D-5 — Sistema de seis etapas visuales del castillo

**Objetivo:** dejar preparado el progreso visual del nivel 1 al 25.

**Tareas completas:**
- Implementar y probar la función de conversión de nivel a etapa: 1–4, 5–9, 10–14, 15–19, 20–24, 25.
- Crear un catálogo de rutas/configuración de GLB por etapa, separado del código de cámara y construcción.
- Asignar el GLB existente solo a la etapa 1.
- Para las etapas sin GLB, usar un placeholder provisional o mantener la etapa anterior, informando claramente qué falta; no inventar modelos.
- Definir escala/huella máximas por etapa para impedir crecimiento desproporcionado.
- Ejecutar la animación únicamente al cruzar de etapa tras una mejora confirmada.
- Manejar errores de descarga conservando el modelo anterior.
- Preparar una prueba con niveles 1, 4, 5, 9, 10, 14, 15, 19, 20, 24 y 25.

**Aceptación:** todos los límites seleccionan la etapa correcta; el nivel 25 selecciona la etapa máxima; el castillo nunca se vuelve gigante ni desaparece por un fallo de carga.

### M3D-6 — Colocación libre de edificios (excepto castillo y murallas)

**Dependencia:** revisar primero el estado de R4.3c/R4.3d (ya hechos; edificios en `player_buildings`) y acordar cómo se guardarán las posiciones en la fuente de verdad del servidor. Este bloque no puede crear un guardado local paralelo que luego contradiga Supabase.

**Objetivo:** permitir que el jugador escoja dónde colocar los edificios permitidos con el flujo de la decisión 3 (botón 🔨 con imagen configurable → lista de edificios → vista previa verde/roja → girar / construir / ✕). **Incluye SQL en Supabase** (decisión 4): validación y guardado de celda y orientación (`rot` 0–3 en `cells`), con prueba en seco antes de aplicar.

**Tareas completas:**
- Modo de colocación con previsualización del edificio.
- Ajuste/snap a la cuadrícula lógica.
- Indicadores de ubicación válida/no válida.
- Comprobación de huella, colisiones, límites, murallas, caminos y edificios vecinos.
- Confirmar/cancelar sin perder el edificio si la posición es inválida.
- Selección y reubicación de edificios existentes, si las reglas actuales lo permiten.
- Mantener castillo y murallas bloqueados en sus posiciones.
- Conectar la confirmación con la RPC del servidor creada en este bloque (autorizada por el dueño); si falla, no construir y avisar.

**Aceptación:** no se pueden superponer edificios ni mover castillo/murallas; la ubicación elegida se conserva de forma compatible con la fuente de verdad del juego.

### M3D-7 — Catálogo y carga de modelos GLB de edificios

**Objetivo:** que los demás edificios puedan usar modelos 3D intercambiables.

**Tareas completas:**
- Definir una ruta estable por edificio y, si corresponde, por etapa de nivel.
- Crear un catálogo de modelos con escala, orientación, punto de apoyo, huella y versión.
- Mostrar placeholders explícitos para modelos aún no entregados.
- Cargar bajo demanda los modelos cercanos/visibles y liberar los que ya no se necesitan.
- Validar licencia y procedencia de cada GLB antes de incorporarlo al repositorio.
- Mantener una estética y escala coherentes entre edificios.

**Aceptación:** reemplazar un GLB por otro no requiere reescribir el motor 3D ni las reglas del edificio.

### M3D-8 — Rendimiento, memoria y compatibilidad móvil

**Objetivo:** que el modo 3D funcione de forma estable en teléfonos Android.

**Tareas completas:**
- Medir peso de descarga, tiempo de carga, memoria, FPS y cantidad de polígonos/materiales en el entorno disponible.
- Aplicar compresión/optimización apropiada solo tras comprobar compatibilidad con el cargador.
- Usar carga diferida, caché controlada y liberación de recursos.
- Ajustar sombras, luces, antialiasing y resolución según capacidad del dispositivo.
- Respetar `prefers-reduced-motion` cuando corresponda.
- Probar pérdida de contexto WebGL y recuperación o retorno al mapa anterior.
- Documentar teléfonos/navegadores realmente probados y límites no verificados.

**Aceptación:** el mapa no acumula modelos ni memoria al cambiar de vista; los dispositivos de prueba mantienen una experiencia estable y existe una alternativa funcional si 3D no está disponible.

### M3D-9 — Integración final y paquete

**Objetivo:** entregar el modo 3D integrado sin pérdida de sistemas existentes.

**Tareas completas:**
- Revisar carga de scripts, IDs, eventos, tutorial Jess, HUD, autenticación, selección de servidor y mapas.
- Confirmar que el progreso existente no se reinicia ni se migra de forma destructiva.
- Confirmar compatibilidad con las colas técnicas R1–R6 y con los datos de edificios del servidor.
- Ejecutar pruebas de sintaxis, carga de GLB, etapas, gestos, colocación y retorno al mapa anterior.
- Probar en Android real solo si se dispone del dispositivo; separar pruebas simuladas de pruebas reales.
- Generar ZIP con rutas correctas y actualizar documentación/estado.
- No publicar en GitHub ni tocar SQL sin autorización expresa.

**Aceptación:** el modo 3D se puede activar, usar y abandonar sin romper el juego anterior; se documentan claramente todas las pruebas y limitaciones.

## 4. Estructura prevista de recursos

La estructura definitiva se decide en M3D-0 tras revisar el repositorio. Como referencia inicial:

```text
models/
  castle/
    tier-01.glb
    tier-02.glb
    tier-03.glb
    tier-04.glb
    tier-05.glb
    tier-06.glb
  buildings/
    farm/
    lumber_mill/
    quarry/
    barracks/
    ...
```

Los nombres son una propuesta, no archivos que ya existan. No crear archivos vacíos con apariencia de modelos terminados.

## 5. Qué no se hará en esta cola

- No alterar el orden ni el estado del plan técnico R1–R6.
- No repetir el rediseño HUD V1–V16.
- No rehacer el juego completo en Unity, Unreal, React u otro framework.
- No borrar el mapa 2D antes de validar el 3D.
- No tocar autenticación, partidas, recursos, tropas, gremios ni Supabase salvo la coordinación autorizada con los bloques técnicos.
- No prometer que un GLB descargado de terceros es libre de uso sin revisar su licencia.
- No asumir que la IA puede producir todos los GLB sin coste; cada modelo debe tener procedencia/licencia y coste confirmados.

## 6. Cómo reanudar

1. Leer `CLAUDE.md` completo.
2. Leer `PLAN_MUNDO_3D.md` y `ESTADO_MUNDO_3D.md`.
3. Verificar que están disponibles los archivos reales del proyecto y el GLB de prueba.
4. Ejecutar solo el primer bloque 3D pendiente.
5. Entregar archivos completos y pruebas reales.
6. Actualizar el estado y detenerse.

El primer bloque siempre es **M3D-0 — Auditoría técnica y contrato del mundo 3D**.
