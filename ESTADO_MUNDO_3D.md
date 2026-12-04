# ESTADO DEL MUNDO 3D — Conqueror of Kingdoms

> Cola independiente del plan técnico R1–R6 y del rediseño HUD V1–V16.  
> No modifica ni representa el estado de esas otras colas.

## Resumen

- **Estado:** en curso.
- **Último bloque completado:** M3D-1 (4 dic 2026, Claude). Antes: M3D-0 (`AUDITORIA_MUNDO_3D_M3D-0.md`).
- **Siguiente bloque:** M3D-2 — Cámara 3D y gestos móviles.
- **Activo disponible:** un GLB de castillo básico/nivel 1, aportado por el dueño.
- **Activos que faltan:** GLB de las etapas 2–6 y modelos de los demás edificios. No se consideran existentes hasta recibirlos.
- **Decisión del dueño:** castillo principal y murallas en posiciones fijas; el jugador escoge dónde colocar los demás edificios (botón 🔨, vista previa verde/roja, girar/construir/✕).
- **Licencia del GLB:** CC BY 4.0, autor anónimo (Sloyd): crédito obligatorio en `CREDITOS_MODELOS_3D.md` y, más adelante, dentro del juego.
- **Cámara deseada:** perspectiva 3D inclinada y estable; deslizar en cuatro direcciones desplaza el mapa, no rota la cámara; pellizco para zoom; sin giro libre de 360°.
- **Progreso visual del castillo:** seis etapas: niveles 1–4, 5–9, 10–14, 15–19, 20–24 y 25.
- **Persistencia:** no crear una segunda fuente local de verdad; coordinar ubicación/nivel con el bloque técnico de edificios y su persistencia autoritativa.

## Lista de control

- [x] M3D-0 Auditoría técnica y contrato del mundo 3D (4 dic 2026, Claude)
- [x] M3D-1 Renderizador 3D aislado con el GLB de prueba (4 dic 2026, Claude)
- [ ] M3D-2 Cámara 3D y gestos móviles
- [ ] M3D-3 Terreno ampliado, cuadrícula y celdas mayores
- [ ] M3D-4 Castillo fijo: integración del modelo base
- [ ] M3D-5 Sistema de seis etapas visuales del castillo
- [ ] M3D-6 Colocación libre de edificios (excepto castillo y murallas)
- [ ] M3D-7 Catálogo y carga de modelos GLB de edificios
- [ ] M3D-8 Rendimiento, memoria y compatibilidad móvil
- [ ] M3D-9 Integración final y paquete

## Registro de trabajo

### M3D-0 — COMPLETADO (4 dic 2026, Claude)
- **Archivos:** solo documentación: `AUDITORIA_MUNDO_3D_M3D-0.md` (nuevo), este estado y el historial. Ningún archivo del juego ni Supabase modificado.
- **Resultado:** auditoría del mapa actual (CSS 15×15, idx = r·15+c, parcelas fijas con `need`), de la fuente de verdad (servidor `player_buildings.cells` por idx, sin validar geometría), del GLB (9.798 triángulos, 1 material, textura PNG 2048² = 2,6 MB, 0,38×0,45×0,36, pivote en la base; idéntico al de `assets/buildings/`), decisión técnica (Three.js + GLTFLoader en módulo aislado, versión fija incluida en el repo), contratos de coordenadas y cámara, riesgos y decisiones pendientes.
- **Pruebas ejecutadas:** análisis del GLB con script, comparación byte a byte, búsqueda en el código, comprobación de WebGL en Chromium sin pantalla.
- **No realizadas:** Android real, GitHub Pages, Supabase real, medición de FPS/memoria.
- **Decisiones del dueño recibidas (4 dic 2026):** vista de frente; terreno/cuadrícula más grandes con los edificios; construcción libre con 🔨; Supabase autorizado en M3D-6; modelo de Sloyd CC BY 4.0 (anónimo). Ver `PLAN_MUNDO_3D.md` §0 y `CREDITOS_MODELOS_3D.md`. Por confirmar: tamaño de la nueva cuadrícula (M3D-3).
- **Siguiente:** M3D-1.

### M3D-1 — COMPLETADO (4 dic 2026, Claude)
- **Archivos:** `world3d.js` (nuevo, módulo ES aislado), `vendor/three/` (nuevo: `three.module.min.js` r160, `GLTFLoader.js`, `BufferGeometryUtils.js` y `LICENSE-three.txt`; los dos .js de ejemplos solo cambian sus rutas de importación a relativas), `index.html` (SOLO 2 líneas: comentario guía + `<script type="module" src="world3d.js">` después de `admin.js`).
- **Cómo probarlo:** abrir el juego con `?m3d=1` al final de la dirección → aparece el botón «🧊 3D» (izquierda, bajo la cabecera). Un toque muestra el castillo en 3D; «🗺️ 2D» vuelve al mapa de siempre. Sin `?m3d=1` no aparece nada y no se descarga Three.js.
- **Qué hace:** carga Three.js y el GLB solo al pulsar; escala el modelo a 3×3 celdas (huella ≤ 90 %, base en y=0), cámara fija de frente (inclinación 55°, FOV 35°), luz suave; el mapa 2D solo se oculta. El GLB se descarga una sola vez. Si falla WebGL, la descarga o se pierde el contexto, vuelve solo al 2D con aviso. Los toques sobre el 3D no mueven el mapa 2D oculto.
- **Hallazgo:** el castillo mira de frente a la cámara (la puerta queda hacia el sur/+z), sin necesidad de girarlo; escala del modelo real resuelta.
- **Pruebas ejecutadas (Chromium sin pantalla con WebGL por software, Playwright):** sin bandera no hay botón ni se pide Three; con bandera el 3D se muestra (canvas 390×630), vuelve al 2D, reabre pidiendo el GLB una sola vez; con el GLB bloqueado vuelve al 2D sin quedarse bloqueado; captura revisada visualmente; `node --check world3d.js`; las 7 pruebas Node existentes siguen en verde. Solo aparecieron avisos de rendimiento del driver de software.
- **No realizadas:** Android real, FPS/memoria, arranque del `index.html` completo en navegador (el entorno no alcanza Supabase/CDN; se probó el módulo con una página mínima que imita `#viewport`/`#world`), GitHub Pages.
- **Límites conocidos:** el castillo es fijo (no sigue aún el nivel real: M3D-4/5); cámara sin gestos (M3D-2); terreno verde provisional (M3D-3); la textura de 2,6 MB (2048²) no se redujo todavía (M3D-8); crédito dentro del juego pendiente (`CREDITOS_MODELOS_3D.md`).
- **Siguiente:** M3D-2.

## Dependencias y límites

- La cola técnica principal conserva su propio orden; R4 ya está cerrado y el siguiente es R5. El plan 3D no autoriza a saltarlo.
- La colocación libre de edificios depende de una solución de persistencia compatible con el servidor. Si el servidor aún no guarda posiciones de edificios (R4.3c solo guarda nivel y casilla fija), M3D-6 debe esperar o limitarse a una previsualización no persistente.
- GLB revisado en M3D-0: escala diminuta (se normaliza), pivote en la base, textura de 2,6 MB que conviene reducir; orientación del frente y licencia sin confirmar.
- No se han realizado pruebas 3D en Android, Chromium ni GitHub Pages.
- No se ha añadido ninguna dependencia ni se ha generado código del renderizador.

## Formato de actualización obligatorio

Al cerrar cada bloque, registrar:
1. Bloque, fecha e IA que lo ejecutó.
2. Archivos completos modificados y motivo.
3. Resultado y criterios de aceptación.
4. Pruebas ejecutadas y entorno exacto.
5. Pruebas no realizadas.
6. Problemas conocidos y bloqueos.
7. Siguiente bloque pendiente.

No marcar `[x]` si falta una parte esencial, si el juego queda roto o si solo se ha escrito código sin las pruebas disponibles.
