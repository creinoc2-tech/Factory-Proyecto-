# Cambio 20: S4 confirmado, Workflows arrancan con Bun

Este commit es **solo de documentación**. Actualiza los resultados de la prueba S4 tras darle acceso de Render al repositorio. No cambia código.

## Qué quedó confirmado en S4 (Workflows + Bun)

- **Arranque con Bun:** `bun index.ts` inicia el servicio de Workflow, registra las tareas y las ejecuta. Dentro de una tarea, `Bun.version` es **1.4.5** (el valor por defecto actual de Render, no 1.1.0 como suponía la investigación de escritorio).
- **Idempotencia:** repetir el inicio con la misma `idempotencyKey` devuelve la **primera** ejecución e ignora la entrada nueva.
- **Cancelar:** `DELETE /task-runs/{id}` devuelve 204 y la ejecución pasa a `canceled` en segundos.
- **Tarea desde tarea:** `new Render().workflows.startTask` funciona dentro de una tarea con `RENDER_API_KEY`. La tarea hija es una **ejecución raíz independiente** (`parentTaskRunId` vacío), así que no se cancela junto con la que la lanzó.

## Cambios en la documentación

- **`docs/architecture.md`**
  - El `startCommand` del servicio de Workflow ahora es `bun apps/workflows/src/index.ts` (se elimina el respaldo de compilar a JS y arrancar con `node`).
  - **R5** pasa de bloqueado a **confirmado para Workflows** (Web y Cron se verificarán en el primer despliegue).
  - **R6** pasa a **confirmado**.
  - **R1** ahora dice que la prueba de matar la tarea de Workflow corre en la fase 1.
- **`docs/spikes/02-live-results.md`**
  - S4 pasa a **CONFIRMADO** (repetición del 2026-11-24).
  - Se añade la ejecución real (servicio creado con 201, tareas registradas, pruebas de idempotencia, cancelación y `startTask`).
  - Se documenta que hay que dar a la GitHub App de Render acceso al repo (si no, la API devuelve 404).
  - Se actualiza la limpieza: el servicio de Workflow se borró al terminar.
- **`docs/tech-stack.md`**
  - El runtime de producción dice ahora que **Workflows también usa Bun** en el runtime `node`.

## Traducción y documentación en español

- Actualizados `docs/architecture.es.md`, `docs/tech-stack.es.md` y `docs/spikes/02-live-results.es.md`.

## En simple

Render ya tiene acceso al repo y se volvió a probar Workflows: **arranca con Bun, la idempotencia funciona, cancelar funciona y una tarea puede lanzar otra**. Se actualizaron los documentos y se quitó el plan de respaldo con Node.
