# Cambio 78: `append` informa si insertó, rechaza eventos de escritor único y notifica

Commit: `0827cc98` — *feat(db): append reports inserted, refuses single-writer events, and notifies*.

## Qué se hizo

En la base de datos (`packages/db`) se endureció el `append` de eventos: ahora dice si cada evento se insertó o ya existía, impide que cualquiera escriba eventos reservados a un escritor concreto (streams de turno, hechos de intento y movimientos de etapa), añade un helper de etapa con bloqueo, notifica por job tras el commit y evita transacciones colgadas.

## Cambios principales

### `packages/db/src/store.ts`

- Nuevo tipo `Appended = LogEvent & { inserted: boolean }`.
- `append` ahora rechaza streams de turno (`only appendTurnLines writes it`) y tipos con dueño en `OWNERS`:
  - `sandboxReserved`, `sandboxAttached`, `workspacePrepared`, `turnStarted`, `turnEnded`, `prDispatched` → solo `recordTurnFact`;
  - `jobStageChanged`, `jobStageRefused` → solo `moveStage`.
- Nuevo `insertEvents` (sin chequeos de escritor único):
  - valida que el evento pertenezca al tipo de stream (`belongs on a ... stream`),
  - usa un savepoint alrededor de los inserts con clave de idempotencia para que una carrera que pierda en el índice de versión no rompa la transacción,
  - `existingOrConflict` acepta cualquier tipo en streams de turno (la primera fila guardada en un seq manda),
  - agrupa los jobs insertados y hace `pg_notify('events', job)` una vez por job.
- `read.ts`: nuevo `streamHead` (última versión del stream, 0 si vacío).

### `packages/db/src/stage.ts` (nuevo)

- `moveStage(tx, job, move, source = "factory")`: único llamador de `decideStage`. Bloquea la fila del job con `for update`, calcula el veredicto y:
  - `skip` → no añade nada;
  - `apply` → añade `job.stage_changed` con clave `stage:<job>:<moveId>`;
  - `refuse` → añade `job.stage_refused` (motivo recortado a `TITLE_MAX`) con clave `stage-refused:<job>:<moveId>`.

### `packages/db/src/pool.ts`

- El pool configura `idle_in_transaction_session_timeout: 30_000` para que una transacción abierta olvidada no frene el filtro `xmin` de `readJob` a todos los lectores.

### `index.ts`, pruebas

- `index.ts` exporta `streamHead`, `moveStage` y `Appended`.
- `projections.test.ts` usa `moveStage` en vez de su copia local y espera `job.stage_refused` cuando se rechaza un movimiento.
- `store.test.ts` añade pruebas de rechazo de stream de turno/eventos con escritor único/tipo incorrecto y de notificación por job (commit sí, rollback no).

## Traducción

Se tradujeron todos los comentarios nuevos/modificados de `store.ts`, `pool.ts`, `read.ts` y `stage.ts`; en los dos conflictos de `store.ts` se conservó la traducción vigente y se añadió el texto nuevo. Sin conflictos de lógica.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 87 omitidas, 24 fallan y 1 error**. Hay 4 omitidas más que en el 77 porque las pruebas nuevas de Postgres se saltan sin base de datos; las fallas son las limitaciones de Windows habituales.

## En simple

- `append` ahora avisa si el evento es nuevo o repetido, y **bloquea que se escriban eventos que solo puede escribir su dueño** (turnos, hechos de intento y cambios de etapa).
- Se añadió `moveStage`, que decide el cambio de etapa con el job bloqueado y guarda tanto el aplicado como el rechazado.
- Tras guardar, se notifica a los suscriptores una vez por job.
- Las transacciones olvidadas se cierran a los 30 s para no bloquear las lecturas.
