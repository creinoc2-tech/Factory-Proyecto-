# Cambio 89: fix(workflows): retry a dropped driver start, reap on every failed end, keep a failed commit

Commit: `875caa44` — *fix(workflows): retry a dropped driver start, reap on every failed end, keep a failed commit*.

## Qué se hizo

Corrige tres problemas encontrados en revisión (y endurece la matriz de auto-kill):

1. **Reintentar el arranque del driver si se cae el `exec`**
   - `host.start` también reporta un `exec` caído como `start_failed`. Antes un solo fallo pasajero durante un `revive` terminaba el turno en `failed_start` aunque el driver estuviera corriendo.
   - `streamTurn` ahora reintenta el `start` hasta **5 intentos** (`START_ATTEMPTS`) con la espera de reenganche (`reattachDelayMs`).

2. **Hacer `reap` en todo final fallido del turno**
   - `end_turn` ahora ejecuta `reap` en **cada** final del lado del sandbox excepto `sandbox_gone` (antes solo en `lost` o `hard_deadline`).
   - Evita dejar un driver/agente vivo gastando dinero tras un error de protocolo o un arranque rechazado.

3. **Conservar un commit fallido sobre una parada de protocolo**
   - En `TurnIngester.halt`, un `stop.kind === "failed"` **reemplaza** a un stop anterior (por ejemplo `protocol`).
   - Antes un commit que fallaba después de un error de protocolo terminaba el turno `failed_protocol` antes de guardar las líneas buenas; ahora el run reintenta desde la cabeza del stream.

4. **`after-pr-start` pasa a la lista de puntos que un reintento alcanza de nuevo**
   - `after-pr-start` se añade a `REACHED_AGAIN_BY_A_RETRY`: el arranque deduplicado devuelve el mismo run, así que `crashAt` lo rechaza.

5. **`dispatchTurn` reintenta `turn.dispatched` si el run arrancado escribió antes**
   - El bucle reintenta `append` hasta 3 veces si hay un `VersionConflict` (el run recién iniciado pudo registrar su primer hecho en la misma versión del stream de intento).

## Archivos principales

- `apps/workflows/src/turn/stream-turn.ts`: `START_ATTEMPTS = 5` y bucle de reintento de `host.start`.
- `apps/workflows/src/turn/run-turn.ts`: `reap` para cualquier `end.kind !== "sandbox_gone"`.
- `apps/workflows/src/turn/ingest.ts`: `halt()` da prioridad al stop `failed`.
- `apps/workflows/src/turn/crash.ts` y `crash.test.ts`: `after-pr-start` rechazado por `parseSelfKill`.
- `packages/db/src/dispatch.ts`: reintento de `turn.dispatched` ante `VersionConflict` (hasta 3 intentos).
- `docs/turn-contract.md` (y `.es.md`): 3 filas nuevas en la reconciliación del paso 5 y mención de `after-pr-start`.

## Pruebas nuevas

- `apps/workflows/src/turn/ingest.test.ts`: commit que falla tras un stop de protocolo se reporta como `failed`.
- `apps/workflows/src/turn/run-turn.test.ts`: un `start` con `ECONNRESET` se reintenta dos veces y el turno termina `done` con auditoría limpia.
- `apps/workflows/src/turn/crash.test.ts`: `after-pr-start` es rechazado por `parseSelfKill`.

## Traducción

Se tradujeron los comentarios nuevos de código (manteniendo identificadores y código en inglés) en `crash.ts`, `ensure-sandbox.ts`, `ingest.ts`, `stream-turn.ts`, `packages/db/src/dispatch.ts` y el JSDoc de `append` en `packages/db/src/store.ts`; se conservaron las traducciones previas vigentes y se actualizó `docs/turn-contract.es.md`.

## Comprobación

- `bun run typecheck` → sin errores (se alineó el literal `harness` de `session.ready` y sus pruebas con `"deepseek"`, consistente con la migración local a DeepSeek).
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **728 pasan, 142 omitidas, 24 fallan y 1 error** (las nuevas pruebas de BD quedan omitidas sin Postgres; fallos restantes son el baseline de Windows).

## En simple

El turno ahora es más resistente: si se cae la conexión al arrancar el driver, lo reintenta en vez de dar el turno por fallido; limpia siempre driver/agente al terminar mal (salvo sandbox desaparecido); si falla un guardado tras un error de protocolo, reintenta en vez de perder las líneas buenas; y `crashAt` ya no permite matar en `after-pr-start`.
