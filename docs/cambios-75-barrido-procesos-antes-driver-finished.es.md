# Cambio 75: barrer los procesos del agente antes de escribir `driver.finished`

Commit: `2bc08d34` — *fix(driver): sweep the agent's processes before writing driver.finished*.

## Qué se hizo

Antes el driver escribía `driver.finished` en el log y recién después (al apagar) intentaba limpiar al agente; una caída, una salida durante `cancelling` o un proceso en segundo plano tras `end_turn` podían quedar vivos cuando el host ya veía el turno terminado. Ahora el reductor marca el final con una salida única `end { event }`, el shell barre primero los procesos del agente y **después** escribe la línea terminal. Así, cuando el host ve `driver.finished`, no queda ningún proceso del agente (importante porque el barrido va por uid y el host puede arrancar el siguiente turno en ese sandbox).

## Cambios principales

### `packages/driver/src/bin/core.ts`

- Nuevo tipo `DriverFinished = Extract<AgentEvent, { type: "driver.finished" }>`.
- `DriverOutput`: `emit` deja de poder llevar `driver.finished` (`Exclude<AgentEvent, DriverFinished>`) y se reemplaza `exit` por `end { event: DriverFinished }`.
- `finish()` ahora empuja un único `{ kind: "end", event: { type: "driver.finished", ... } }` en vez de emitir el evento + `exit`.

### `packages/driver/src/bin/shell.ts`

- `finished` resuelve con el `DriverFinished` recibido; al procesar `end` se guarda `terminal` y `dispatch` ignora entradas posteriores (respondiendo error a reportes pendientes).
- Nuevo `sweepAgent()`: si el agente ya salió o fue matado por `killAgent`, corre `killAgentProcesses` (sincrónico) para sus sobrantes; si sigue vivo, `await stopAgent(agentPid, TERM_GRACE_MS)`.
- Al terminar: cierra timers y reportes, hace `await sweepAgent()`, recién entonces `log.event(last, new Date())` (escribe `driver.finished`) y cierra el log.

### Pruebas y contrato

- **`fixtures/leaky-agent.ts`** (nuevo): agente de prueba con tres modos (`crash`, `exit_on_cancel`, `end_turn`) que lanza una herramienta (`sleep 300`) en su propio grupo de procesos y luego sale/termina; `fixtures/root.ts` exporta `LEAKY_AGENT`.
- **`driver.test.ts`**: tres pruebas que congelan el driver justo cuando aparece `driver.finished` en el log y comprueban que el agente y la herramienta ya están muertos antes de esa línea (caída, salida durante cancelación y `end_turn` con proceso en segundo plano).
- **`core.test.ts`**: `Harness.events` incluye eventos de `end`; se espera `["killAgent", "end"]` y un `end` final con `driver.finished`.
- **`docs/turn-contract.md`**: fila nueva documentando que `end` es la única salida con `driver.finished` y que el barrido ocurre antes de escribirla; traducida en `docs/turn-contract.es.md`.

## Traducción

No hay comentarios nuevos en código; se actualizó la traducción de la fila nueva del contrato. Sin conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **696 pasan, 83 omitidas, 24 fallan y 1 error**. Las 3 pruebas nuevas de `driver.test.ts` fallan en Windows por las limitaciones ya conocidas (WSL/bash, señales y procesos de Unix), igual que el resto de pruebas del driver; `core.test.ts` mantiene el error por CRLF.

## En simple

Ahora el driver **mata primero todo lo que lanzó el agente y al final escribe en el log que el turno terminó**. Así, cuando la fábrica ve el fin del turno, no queda nada del agente corriendo por detrás.
