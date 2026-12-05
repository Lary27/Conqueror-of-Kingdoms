# DOCUMENTOS NUEVOS — PLAN M3D GRANULAR
Proyecto: Conqueror of Kingdoms  
Fecha: 4 de diciembre de 2026

## Para qué sirve este paquete
Estos documentos reducen el tamaño de las instrucciones que Claude recibe. El trabajo se divide en unidades pequeñas y completas, con subbloques numerados. Claude debe ejecutar **un solo subbloque por orden** y detenerse al terminarlo.

## Estado confirmado en el ZIP revisado
- M3D-0, M3D-1, M3D-2 y M3D-3 aparecen marcados como completados en `ESTADO_MUNDO_3D.md`.
- M3D-3 dejó una cuadrícula 3D de 51×51, celdas de 6 unidades, terreno ampliado, caminos, murallas provisionales y 1.296 celdas libres/construibles.
- Existe `world3d.js`, Three.js r160 en `vendor/three/` y el GLB de castillo `assets/buildings/castle.glb`.
- Guía de modelos GLB procedurales (castillo en 6 etapas ya generado, resto de edificios en fichas): `GUIA_MODELOS_GLB.md`.
- Existe también `assets/models/buildings/soulforge/model.glb`; su integración corresponde a la cola posterior de catálogo/edificios, no al castillo.
- M3D-4 está pendiente. No se debe asumir que sus tareas ya están hechas.

## Archivos del paquete
1. `PLAN_M3D_SUBBLOQUES.md`: mapa de los bloques M3D-4.1 a M3D-4.8 y reglas para dividir los siguientes.
2. `M3D_4_INSTRUCCIONES_CLAUDE.md`: instrucciones operativas para que Claude trabaje en sesiones pequeñas.
3. `ESTADO_M3D_SUBBLOQUES.md`: registro de estado para actualizar al completar cada subbloque.

## Cómo incorporarlos
Añadir los tres archivos a la raíz del repositorio. No borrar ni reemplazar los documentos originales. En particular, conservar `CLAUDE.md`, `PLAN_MUNDO_3D.md`, `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md`, `AUDITORIA_MUNDO_3D_M3D-0.md` y el resto de documentación.

Estos documentos son un complemento granular. Si hay una diferencia, prevalecen las decisiones del dueño recogidas en el plan original y el código/estado real del repositorio. No se deben marcar tareas como completadas sin pruebas.

## Primera orden para Claude
`Lee CLAUDE.md, PLAN_MUNDO_3D.md, ESTADO_MUNDO_3D.md, HISTORIAL_MUNDO_3D.md, PLAN_M3D_SUBBLOQUES.md y M3D_4_INSTRUCCIONES_CLAUDE.md. Ejecuta únicamente M3D-4.1. No avances a M3D-4.2 hasta que te lo ordene.`
