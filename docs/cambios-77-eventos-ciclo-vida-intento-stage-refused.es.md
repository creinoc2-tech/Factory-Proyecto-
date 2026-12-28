# Cambio 77: hechos del ciclo de vida del intento y `job.stage_refused`

Commit: `4436ef83` — *feat(events): the attempt lifecycle facts and job.stage_refused*.

## Qué se hizo

Se añadieron al catálogo de eventos de fábrica (`packages/events`) los hechos nuevos para registrar el rechazo de un movimiento de etapa y todo el ciclo de vida de un intento/turno, y se registraron en `FACTORY_SPECS`.

## Cambios principales

### `packages/events/src/factory.ts`

- **`job.stage_refused`**: un movimiento que `decideStage` rechazó; el job conserva su etapa. Payload: `from`, `to`, `cause`, `move_id`, `reason` (máx. `TITLE_MAX`).
- Helpers locales: `sha` (40 hex), `sandboxName` (1–64), `runId = id`, `count` (entero ≥ 0).
- Eventos nuevos en `attempt:<job>#<n>`:
  - **`turn.requested`**: `turn_id`, `n` (>0), `kind`, `prompt` (máx. `TEXT_MAX`), `model` anulable.
  - **`turn.dispatched`**: `turn_id`, `generation` (>0), `run_id`.
  - **`sandbox.reserved`**: `name` (se registra antes de crear).
  - **`sandbox.attached`**: `name`, `sandbox_id`, `snapshot_id`.
  - **`workspace.prepared`**: `path`, `base_sha`, `mode` (`scratch` | `clone`).
  - **`turn.started`**: `turn_id`, `run_id`, `sandbox_id`, `deadline` (se registra antes de que el driver pueda arrancar).
  - **`turn.ended`**: `turn_id`, `outcome`, `last_seq`, `cost_usd` anulable.
  - **`pr.dispatched`**: `turn_id`, `request_seq` anulable (>0), `run_id`.

### `packages/events/src/registry.ts`

- Importa los eventos nuevos y los añade, junto a `jobStageRefused`, a `FACTORY_SPECS` (que alimenta `EVENT_SPECS`).

## Traducción

Se tradujeron los 5 comentarios nuevos/modificados de `factory.ts`; en el conflicto se conservó el comentario traducido de `attemptStarted` y se añadió arriba el código nuevo. `registry.ts` no tiene comentarios.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 83 omitidas, 24 fallan y 1 error**, igual que en el 76 (las fallas son las limitaciones de Windows habituales).

## En simple

Se añaden al registro de eventos los avisos nuevos que la fábrica podrá escribir: que se rechazó un cambio de etapa y todos los pasos de un intento (pedir turno, despacharlo, reservar/conectar sandbox, preparar workspace, arrancar, terminar y despachar el PR).
