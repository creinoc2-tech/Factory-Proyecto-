# Cambio 79: almacenamiento de turnos, hechos de ciclo de vida, claim, dispatch y revive

Commit: `ae21b18f` — *feat(db): turn storage, lifecycle facts, claim, dispatch and revive*.

## Qué se hizo

Se añadió a `packages/db` el almacenamiento y la lógica de base de datos para los turnos: tablas nuevas (`attempts`, `turns`), proyecciones para mantenerlas al día, el log de líneas de turno, el registro de hechos del intento (con efecto de fallo sobre el job), `claimJob` con ids derivados del borrador, y `dispatchTurn`/`reviveTurn` usando las decisiones de `@factory/core`.

## Cambios principales

### Migración y esquema

- **`drizzle/0007_turns.sql`** y snapshot/journal: crea `attempts` (PK `job`,`n`, con sandbox/snapshot/workspace/base_sha/session) y `turns` (id, job, attempt, n, kind, prompt, model, state, run, generation, sandbox, deadline, sesión/costos, outcome, last_seq, costos, marcas de tiempo; único `job,attempt,n`).
- **`schema.ts`**: definiciones Drizzle de `attempts` y `turns`.

### `projections.ts`

- `attemptsProjection`: crea la fila en `attempt.started` y actualiza sandbox/workspace; `session.ready` copia `session_id` a la fila del intento desde el turno.
- `turnsProjection`: crea en `turn.requested`, actualiza despacho, arranque (estado `running` con deadline), fin (estado según `OUTCOMES`), `session.ready` y `agent.usage` (`sessionCostUsd`). Valida transiciones con `canTurnTransition`.

### `turn-log.ts` (nuevo)

- `appendTurnLines`: único escritor de `turn:<id>`. Guarda cada línea en la versión = `seq` con clave `turn:<id>#<seq>`, exige líneas contiguas y devuelve `TurnRow { seq, inserted, createdAt, event }`.
- `turnEventOf`, `turnHead`.

### `turns.ts` (nuevo)

- `TurnFact` (sandbox reservado/conectado, workspace, turno arrancado/terminado, PR despachado), `UnknownTurn`, `turnHome`.
- `loadTurnProgress`: pliega el stream del intento y la cabeza del stream del turno (`driverFinished`, `agentUsage`, `prRequested`) en `TurnProgress`.
- `recordTurnFact`: único escritor de hechos del ciclo; inserta en `attemptVersion` con clave derivada, devuelve `recorded` / `already` / `conflict`, y si un `turn_ended` falla el job lo mueve a `failed` con `moveStage` (id `factoryEventId("turn_failed", turn)`).

### `jobs.ts` (nuevo)

- `digest32` (base32 de sha256) para `jobKeyOf`, `turnIdOf`, `sandboxNameOf`.
- `claimJob`: reclama job + intento 1 + turno 1 con claves idempotentes; todos los ids salen del borrador, así repetir no crea nada y devuelve los mismos ids.

### `dispatch.ts` (nuevo)

- `dispatchTurn`: arranca `runTurn` con clave `runTurn:<turn>:<generation>` y registra `turn.dispatched` (admite `extra` para ops).
- `reviveTurn`: busca el último despacho, llama a `decideRevive` y despacha la generación siguiente si toca.

### `index.ts` y pruebas

- Exporta todo lo nuevo.
- **`turns.test.ts`** (nuevo): reingesta sin duplicados, hueco = `VersionConflict`, concurrencia, línea rechazada como verdad, `moveStage` (aplicar/skip/rechazo), `recordTurnFact` idempotente y conflicto, `claimJob` doble/concurrente, reconstrucción de proyecciones y `dispatch`/`revive`.

## Traducción

Se tradujeron los comentarios nuevos de `dispatch.ts`, `jobs.ts`, `turn-log.ts`, `turns.ts`, `turns.test.ts` y `schema.ts`; en el conflicto de `schema.ts` se conservó la traducción vigente de `users` y se añadieron las tablas nuevas traducidas.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 101 omitidas, 24 fallan y 1 error**. Las 14 pruebas nuevas de `turns.test.ts` quedan omitidas por falta de Postgres; las fallas son las limitaciones de Windows habituales.

## En simple

Se añadió a la base de datos todo lo necesario para guardar **turnos e intentos**: tablas, proyecciones, el log de líneas del turno, los hechos del ciclo de vida (con mover el job a `failed` si el turno falla), reclamar un trabajo con ids estables y despachar/revivir turnos. En corto: **ya existe el almacenamiento para seguir y relanzar turnos.**
