# Cambio 70: un agente que sale durante un stop termina el turno como `stopped`

Commit: `2a64243d` — *fix(driver): an agent that exits during a stop ends the turn stopped*.

## Qué se hizo

Se corrigió el caso en que el agente muere o sale mientras el driver ya estaba esperando su cancelación tras un control `stop`: antes eso se registraba como `agent_exited` (con error); ahora el turno termina como `stopped`, atribuido al control que lo pidió (`deadline`, `job-stop-1`, etc.). También se hizo configurable el tiempo de gracia antes de matar al agente (`cancelGraceMs`) en vez de ser una constante fija.

## Cambios principales

### `packages/driver/src/bin/core.ts`

- Se eliminó la constante `KILL_AFTER_MS = 30_000` y ahora el plazo sale de `this.turn.profile.cancelGraceMs`.
- Nuevo método `agentExit(code, signal)`:
  - si la fase es `cancelling`, termina con `stop: "stopped"`, `stopped_by: phase.controlId` y `error: null`;
  - si no, mantiene el comportamiento previo: `agent_exited` con el error `agent exited (code N)` o `(signal X)`.
- El mensaje al cumplirse la gracia usa los segundos configurados: `the agent did not stop within N s of session/cancel`.

### `packages/driver/src/bin/claude.ts` y `main.ts`

- `HarnessProfile` añade `cancelGraceMs`; `CLAUDE` lo fija en `30_000`.
- En `harnessProfile()` se puede sobrescribir con la variable de entorno `FACTORY_CANCEL_GRACE_MS` (solo para pruebas/sandbox local).

### Pruebas (`core.test.ts`)

- Las pruebas de la espera de cancelación usan `CLAUDE.cancelGraceMs` en vez de `KILL_AFTER_MS`.
- Nuevas pruebas:
  - un agente que sale tras un `stop` con control `deadline` termina `stopped` y `outcomeOf` da `stopped_deadline`;
  - con control `job-stop-1` da `stopped` y `outcomeOf` da `cancelled`;
  - un agente que sale a mitad del prompt sin stop sigue siendo `agent_exited` con error.

## Traducción

No hay comentarios nuevos; se conservaron las traducciones existentes sin conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **692 pasan, 83 omitidas, 18 fallan y 1 error** (+3 pruebas nuevas que pasan). Las fallas son las mismas limitaciones de Windows del commit anterior (WSL, CRLF, enlaces simbólicos, procesos y sockets).

## En simple

Si pedías parar el turno y el agente se moría en ese momento, antes se marcaba como fallo; ahora se marca como **detenido por esa orden**, sin error. Además el tiempo de espera antes de matarlo se puede configurar para pruebas en vez de estar fijo en 30 s.
