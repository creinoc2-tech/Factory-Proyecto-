# Cambio 82: `runTurn`, ingesta, matriz de caídas y tareas de operaciones

Commit: `8097ac37` — *feat(workflows): runTurn, ingest, the kill matrix and the ops tasks*.

## Qué se hizo

En `apps/workflows` se añadió el flujo real de un turno sobre la máquina de pasos de `@factory/core` y el almacenamiento de `@factory/db`: `runTurn` ejecuta paso a paso hasta terminar, `TurnIngester` ingiere el log del driver por lotes, `streamTurn` sigue el log con reintentos y plazos, y se registran las tareas de Render (`runTurn`, `reviveTurn`, `openPr`, `smokeTurn`, `auditTurn`) junto con la auditoría, el smoke y la matriz de caídas para probar fallos.

## Cambios principales

### Dependencias y tareas (`package.json`, `index.ts`, `bun.lock`)

- `apps/workflows` añade dependencias de `@factory/core`, `@factory/driver`, `@factory/events`, `zod` y `@factory/testing` (dev).
- Tareas registradas:
  - **`runTurn`**: timeout 4 h, reintentos con backoff; acepta `ops.crashAt` (`selfKillAt`) para pruebas.
  - **`reviveTurn`**: llama a `reviveTurn`.
  - **`openPr`**: llama a `openPr` (sustituto del paso 7).
  - **`smokeTurn`** y **`auditTurn`**.
- `bun.lock` actualizado por upstream con los nuevos enlaces de workspace.

### `services.ts`

- `JOB_EGRESS` (dominios permitidos), mapa de estados de Render a `RunStatus`, `workflowSlug` y `renderTasks` (`start`/`status` con el SDK de Render).
- `withTurnDeps`: exige `DATABASE_URL`, `RENDER_API_KEY` y `ANTHROPIC_API_KEY`, crea el cliente de sandboxes, la base y el grupo, y arma `TurnDeps` (incluido `sandboxEnv` solo con la clave de Anthropic) y cierra el pool al terminar.

### `turn/deps.ts`, `turn/crash.ts`

- `TurnDeps` y `TURN_TIMINGS` (segmento 10 min, backoff, lotes de 50 líneas cada 250 ms).
- `CRASH_POINTS` (12 puntos desde `after-reserve` hasta `after-pr-start`), `CrashHook`, `noCrash` y `selfKillAt("<point>[@seq<N>]")` que se mata con SIGKILL (en ingesta solo para el lote que contiene el seq).

### `turn/run-turn.ts`

- `runTurn(deps, turnId, runId)`: bucle que carga `TurnProgress`, llama a `nextTurnStep` y ejecuta el paso:
  - reservar/adjuntar sandbox, preparar workspace, arrancar turno (deadline = ahora + 3 h), seguir (`streamTurn`), terminar (`recordTurnFact turn_ended` con `turnCost`), despachar PR (`tasks.start("openPr", ...)`).
  - Si el sandbox desaparece (404/410) en preparar/arrancar, termina `failed_sandbox`.
  - Aplica los puntos de caída de la matriz.
  - `endTurn` recarga antes de cerrar para no pisar un final ya registrado.

### `turn/ensure-sandbox.ts`

- `attachSandbox`: busca por nombre un sandbox vivo, lo crea desde el snapshot base si no existe, espera a que corra y registra `sandbox_attached`; si dos runs crearon uno, el que pierde termina el suyo.
- `prepareWorkspace`: instala el driver y crea `/workspace/<jobKey>` como repo git (modo scratch con commit vacío) con un lock de un minuto para evitar carreras entre zombi y reintento.

### `turn/ingest.ts`, `turn/stream-turn.ts`

- `TurnIngester`: parsea líneas al llegar, las confirma en lotes (uno en vuelo) con `appendTurnLines` y aplica efectos: `stage.reported` → `moveStage(... report:<turn>:<seq>)`; detecta `line.rejected`, huecos (`gap`) y errores de protocolo, y corta el exec si el atraso supera 5 000 líneas.
- `streamTurn`: arranca el driver y sigue el log en segmentos acotados; a los 10 min de plazo envía `stop` con `deadline`; pasado plazo + gracia se rinde (`hard_deadline`); reconecta tras errores con backoff y distingue `lost`, `not_started`, `protocol_mismatch`, `protocol_error`, `sandbox_gone`.

### `ops/audit.ts`, `ops/smoke.ts`, `pr/open-pr.ts`

- **`auditTurn`**: compara `events.jsonl` del sandbox con `turn:<id>` (mismas líneas, claves, contiguidad), revisa un `turn.ended`, un `pr.dispatched` si terminó `done`, un movimiento por reporte de etapa y la proyección del job; con `terminate` apaga el sandbox. Devuelve `{ pass, failures, ... }`.
- **`smokeTurn`**: reclama un job de dashboard y despacha su primer turno (repo demo por defecto).
- **`openPr`**: sustituto que devuelve `{ skipped: "step 7" }`.

### Pruebas (`turn/run-turn.test.ts`)

- Nuevas pruebas con Postgres + sandbox local + driver real: run limpio, **matriz de caídas** (12 puntos × 2 repeticiones) que debe converger a los mismos eventos, zombi + reintento, dos sandboxes creados a la vez, driver muerto a mitad (`failed_lost`, job `failed`, reap), plazo vencido (`stopped_deadline`), exec cortado y reconexión, y falta de snapshot base (`failed_start`).

## Traducción

Se tradujeron todos los comentarios/JSDoc nuevos de `apps/workflows/src` (servicios, auditoría, smoke, open-pr, crash, deps, ensure-sandbox, ingest, run-turn, stream-turn y pruebas). Sin conflictos de git; `bun.lock` se fusionó limpio.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 134 omitidas, 24 fallan y 1 error**. Las 33 pruebas nuevas de `run-turn.test.ts` quedan omitidas por no haber Postgres; las fallas son las limitaciones de Windows de siempre.

## En simple

Se conectó todo el flujo de un turno dentro de `apps/workflows`: la tarea **`runTurn`** va haciendo los pasos (sandbox, workspace, arrancar, seguir el log, cerrar, abrir PR) hasta terminar; un ingestor guarda las líneas del log en lotes y mueve la etapa cuando el agente la reporta; el seguidor reintenta si se corta y manda stop al vencer el plazo; y se añadieron tareas de **auditoría**, **smoke** y una **matriz de caídas** para probar que todo converge aunque el proceso muera en cualquier punto.
