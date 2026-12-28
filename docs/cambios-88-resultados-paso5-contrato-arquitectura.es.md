# Cambio 88: docs: step 5 live results, the turn contract reconciliation and architecture

Commit: `27d4d91c` — *docs: step 5 live results, the turn contract reconciliation and architecture* (solo documentación, 3 archivos).

## Qué se hizo

Se documentaron los resultados en vivo del paso 5 (servicio de Workflow desplegado) y se reconciliaron el contrato del turno y la arquitectura con lo que realmente se construyó.

## Archivos cambiados

### `docs/spikes/02-live-results.md` (y su `.es.md`)
- Nueva sección **S6 (paso 5): la tarea del turno en el servicio Workflow desplegado**.
- Mide qué hace Render ante:
  - **`SIGKILL` a un intento**: Render **sí lo reintenta**; el siguiente intento arranca 3–4 s después del kill y reanuda el turno desde la cabeza del stream unos 10 s después.
  - **Run cancelado con `DELETE /task-runs/{id}`**: no se reintenta; `reviveTurn` lo reanuda como generación 2 desde la cabeza del stream.
  - **Despliegue a mitad de turno**: el intento sigue corriendo con su código antiguo hasta el final (2 min 9 s tras estar la nueva versión lista, sin kill ni reintento).
  - **Auditoría**: en las 4 comprobaciones (`auditTurn`) todas las líneas del driver se guardaron exactamente una vez, con un `turn.ended`, un `pr.dispatched`, un movimiento de etapa por reporte y `ps -u runner` vacío.
- Costo: 8 turnos Haiku, ~$0,0252; 15,5 minutos de sandbox en total; todos los sandboxes terminados.

### `docs/turn-contract.md` (y su `.es.md`)
- **§7 Matriz de kill**: el crash se pasa como argumento de `smokeTurn` (`crashAt: "<point>[@seq<N>]"`), no por env `FACTORY_CRASH_AT`. `parseSelfKill` acepta solo `ingest-after-commit@seq<N>` y los puntos que un run alcanza una vez.
- **Paso 5 (comprobación en vivo)**: ahora `smokeTurn` recibe `{ prompt, model, crashAt }` y devuelve `{ job, attempt, turn, runId }`; sin variable de entorno del servicio.
- **Reconciliación del paso 5** (nueva sección): tabla de contrato vs. construido con todas las desviaciones aceptadas (por ejemplo `turn.life`, `dispatchTurn` con `{ generation, ops }`, `0007_turns`, savepoint en `insertEvents`, rechazo de streams de turno en `append`, claves de etapa globales, sin reintento de lote, `readLog`, workspace por job key, etc.) y las guardas que se rompieron a propósito para probar cada una.
- **Preguntas abiertas**: las tres preguntas de reintento tras `SIGKILL`, cancelación y despliegue a mitad de turno quedan **resueltas** con las mediciones del paso 5.
- Se actualiza la lista de secciones reconciliadas: el paso 5 reconcilió §1, §4, §5.1 y §5.2.

### `docs/architecture.md` (y su `.es.md`)
- **§1 restricciones de la plataforma**:
  - El driver corre separado y la tarea de Workflow mantiene un `exec` de `follow` sobre su log en segmentos de 10 minutos (en vez de "primer plano").
  - Se documenta que un intento con `SIGKILL` se reintenta ~4 s después, que una ejecución cancelada no se reintenta, y que un despliegue deja el intento en ejecución con su código antiguo hasta el final; `reviveTurn` inicia la siguiente generación.
- **§4 modelo de datos**: la tabla `turns` actualiza sus columnas (`run_id`, `generation`, `deadline`, `session_id`, `session_cost_usd`, `outcome`, `last_seq`, `cost_usd`) y elimina `workflow_run_id`, `log_offset` y `usage`; se aclara que no hay offset de log: el cursor es la cabeza del stream `turn:<id>`.
- **§5.1 tareas**:
  - `claimJob(draft)` es una función de `packages/db`, no una tarea; crea el intento 1 y su primer turno y luego `dispatchTurn` lanza `runTurn` con la clave `runTurn:<turn>:<generation>`.
  - `attachSandbox` y `prepareWorkspace` son pasos de `runTurn`, no tareas: registran el nombre del sandbox antes de crear, adoptan por nombre o crean desde la instantánea base, y preparan el checkout.
  - Se añaden `reviveTurn(turnId)`, `smokeTurn` y `auditTurn`.
- **§5.2 un turno de agente**: se reemplaza el diagrama por el bucle de pasos (`nextTurnStep` puro en `core`): `reserve_sandbox`, `attach_sandbox`, `prepare_workspace`, `start_turn`, `follow`, `end_turn`, `dispatch_pr`, `finished`. Se añade que la cabeza del stream del turno es el único cursor, así que un run reintentado, revivido o zombi reanuda desde la base de datos, nunca desde el sandbox (medido en S6: seq 20 → cabeza 20 y cabeza 8 → revive).

## Traducción

Se actualizaron las traducciones vigentes:
- `docs/architecture.es.md`
- `docs/spikes/02-live-results.es.md` (nueva sección S6 traducida)
- `docs/turn-contract.es.md` (matriz, live check, reconciliación del paso 5 y preguntas resueltas)

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **727 pasan, 140 omitidas, 24 fallan y 1 error** (baseline de Windows; sin cambios de código en este commit; una prueba de `follow` falló por timeout/flaky respecto al commit 87).

## En simple

Solo documentación: el paso 5 midió en Render que un run muerto por `SIGKILL` **sí se reintenta** (~10 s después reanuda desde el stream), que un run cancelado **no se reintenta** (pero `reviveTurn` lo reanuda) y que un despliegue **no corta** un turno en curso. Se actualizó el contrato y la arquitectura con estos hechos y cómo quedó construido el sistema.
