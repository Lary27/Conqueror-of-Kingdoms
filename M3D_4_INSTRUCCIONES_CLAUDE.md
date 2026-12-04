# INSTRUCCIONES DE EJECUCIÓN PARA CLAUDE — M3D GRANULAR

Este archivo complementa `CLAUDE.md`; no lo sustituye ni cambia sus prioridades.

## Antes de cada sesión
1. Lee las reglas principales de `CLAUDE.md`.
2. Lee `PLAN_MUNDO_3D.md`, `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md` y `PLAN_M3D_SUBBLOQUES.md`.
3. Comprueba el repositorio real y el último estado de Git.
4. Identifica el único subbloque que el dueño ha ordenado.
5. Si el dueño no indicó un subbloque concreto, pregunta cuál ejecutar. No elijas por tu cuenta.

## Límite de trabajo
- Una orden = un subbloque.
- No avances automáticamente al siguiente.
- No intentes completar M3D-4 entero en una sesión.
- No agrupes varios subbloques aunque parezcan fáciles.
- Termina el subbloque actual con pruebas y documentación antes de detenerte.
- Si detectas que el subbloque es demasiado grande, detente antes de modificar código y propón una división más pequeña.

## Estado inicial conocido
M3D-0, M3D-1, M3D-2 y M3D-3 están marcados como completados en el ZIP revisado el 4-12-2026. M3D-4 está pendiente. Verifica que el repositorio no haya cambiado desde ese ZIP antes de actuar.

## Orden de inicio
El siguiente subbloque es M3D-4.1 (auditoría puntual, solo lectura). No empezar M3D-4.2 hasta recibir una orden explícita.

## Prohibiciones y límites
- No tocar Supabase, SQL, RLS, Auth, RPC ni datos durante M3D-4.
- La autorización del dueño para una modificación limitada de Supabase corresponde únicamente a M3D-6, y requiere presentar el SQL concreto y recibir aprobación explícita antes de ejecutarlo.
- No cambiar las partidas guardadas ni crear almacenamiento local paralelo.
- No cambiar la cuadrícula 51×51, el tamaño de celda, la cámara ni los gestos ya terminados.
- No eliminar ni reescribir el mapa 2D.
- No romper ni eliminar el tutorial de Princesa Jess.
- No cambiar otras colas: plan técnico R1–R6, rediseño HUD V1–V16, panel de regalos admin ni otros sistemas.
- No publicar, hacer commit ni push.
- No añadir dependencias ni migrar el proyecto a un framework.
- No afirmar pruebas que no se hayan ejecutado realmente.

## Formato obligatorio de cierre de cada subbloque
Al terminar, informa brevemente:
1. Subbloque ejecutado y resultado.
2. Archivos creados/modificados.
3. Qué cambió y qué no cambió.
4. Pruebas ejecutadas y resultado exacto.
5. Pruebas pendientes (Android real, GitHub Pages, Supabase, etc., si aplica).
6. Riesgos o bloqueos.
7. Estado actualizado en `ESTADO_MUNDO_3D.md`, `HISTORIAL_MUNDO_3D.md` y `ESTADO_M3D_SUBBLOQUES.md`.
8. Confirmación de que no se avanzó al siguiente subbloque.

No marques un bloque como completado por haber escrito el código. Debe pasar sus criterios de aceptación y tener pruebas documentadas.

## Instrucción de arranque recomendada
`Ejecuta únicamente M3D-4.1 según PLAN_M3D_SUBBLOQUES.md. Es una auditoría de solo lectura. No modifiques código ni datos. Entrega AUDITORIA_M3D_4_1_CASTILLO.md y actualiza los registros de estado. Detente al terminar.`
