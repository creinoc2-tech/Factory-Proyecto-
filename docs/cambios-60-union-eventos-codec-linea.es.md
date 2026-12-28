# Cambio 60: la unión de eventos y el códec de líneas del driver

Commit: `d14cd884` — *feat(events): the event union and the driver's line codec*.

## Qué se hizo

Se creó el paquete **`@factory/events`** (`packages/events`) con todos los eventos de la factory, los eventos del log del driver y el códec de líneas del driver. Es un paquete puro: solo puede importar `zod`, `@factory/core` y archivos propios.

## Cambios principales

### Nuevo paquete `packages/events`

- **`define.ts`**: `StreamKind` (`job`, `attempt`, `turn`, `delivery`), `EventSpec` (con `stream`) y `defineEvent(stream, type, version, payload)`.
- **`limits.ts`**: límites compartidos (`TEXT_MAX`, `MESSAGE_PART_MAX`, `PREVIEW_MAX`, `TITLE_MAX`, `SUMMARY_MAX`, `PATH_MAX`, `ID_MAX`) y `clip()`, usado por los `.max()` de zod y por la truncación del driver.
- **`agent.ts`**: vocabulario del stream `turn:<id>`:
  - `StageReport` (con pregunta y 2-3 opciones para `waiting`) y `PrRequest`;
  - eventos `session.ready`, `prompt.sent`, `agent.message`, `agent.plan`, `tool.started`, `tool.finished`, `permission.decided`, `stage.reported`, `pr.requested`, `agent.usage`, `control.received`, `driver.notice`, `driver.finished` y `line.rejected`.
- **`factory.ts`**: los cuatro eventos de fábrica (`job.claimed`, `job.stage_changed`, `attempt.started`, `delivery.recorded`) movidos desde `packages/db/src/catalog.ts` (que se elimina y deja de exportarse desde `@factory/db`), ahora con su `stream` (`job`, `attempt`, `delivery`).
- **`registry.ts`**: listas `LINE_SPECS`, `TURN_SPECS`, `FACTORY_SPECS`, `EVENT_SPECS`; tipos `AgentEvent`, `TurnEvent`, `FactoryEvent`, `StoredEvent`; y búsquedas `specFor()` y `lineSpecFor()`.
  - Las líneas de log solo pueden nombrar especificaciones de `turn` (nunca `line.rejected`), así una línea no puede falsificar un evento de fábrica.
- **`line.ts`**:
  - `LINE_VERSION = 1`, `MAX_LINE_BYTES = 200_000`.
  - **`encodeLine(seq, at, event)`**: valida el payload contra su especificación y codifica `{ v, seq, at, type, p }` escapando toda unidad UTF-16 fuera de ASCII imprimible (`0x20..0x7E`) como `\uXXXX`; así `line.length === byteLength`. Lanza `LineProtocolError` (`bad_event` / `oversize`).
  - **`parseLine(raw)`** en tres niveles:
    - sobre roto (no ASCII, demasiado grande, JSON inválido, sobre inválido o versión distinta) → lanza `LineProtocolError`;
    - tipo desconocido o payload inválido → `{ kind: "rejected", ... }` (`unknown_type` o `bad_payload`), para guardarlo como `line.rejected` y mantener `seq` denso;
    - lo demás → `{ kind: "event", seq, event }`.

### Integración en `@factory/db` y lint

- `packages/db/package.json` añade la dependencia `@factory/events`; `packages/db/src/{store,projections}.ts` y sus pruebas importan los eventos desde `@factory/events`.
- `NewEvent` en `store.ts` pasa a `EventSpec<string, S>` y la prueba `noted` usa `defineEvent("delivery", ...)`.
- `eslint.config.js` define la frontera pura de `packages/events` (solo `zod`, `@factory/core` y archivos hermanos; prohíbe `process`, `Buffer`, `fetch`, `require`, etc.) y `tests/lint-boundary.test.ts` la comprueba.
- `bun.lock` registra el nuevo workspace `@factory/events`.

### Pruebas

- **`line.test.ts`**: escapado ASCII exacto, ida y vuelta con `parseLine`, payload inválido, prefijos de una línea válida, versión/seq/sobre, rechazo de tipo desconocido y de eventos de fábrica, y `waiting` sin pregunta.
- **`registry.test.ts`**: cada especificación exportada está registrada una vez, tipos únicos, `specFor`, restricciones de streams y tamaño máximo de cada tipo de línea.
- **`lint-boundary.test.ts`**: pruebas de la frontera de imports de `events`.

## Traducción

Se tradujeron al español los JSDoc nuevos de `define.ts`, `limits.ts`, `agent.ts`, `line.ts` y `registry.ts`, y se conservaron las traducciones existentes al resolver conflictos en `store.ts` y `factory.ts`.

## Comprobación

- `bun install --frozen-lockfile` → enlaza el nuevo workspace `@factory/events` sin modificar el lockfile.
- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **665 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se creó el paquete de **eventos** con el vocabulario completo del turno y de la factory, y el **códec de líneas** del driver: escribe líneas JSON en ASCII imprimible con `seq`, y al leerlas distingue entre **sobre roto** (error), **evento desconocido o payload malo** (se guarda como rechazado para no romper la numeración) y **evento válido**. Además una línea solo puede traer eventos de turno, no falsificar eventos de fábrica.
