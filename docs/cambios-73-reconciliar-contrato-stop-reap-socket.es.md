# Cambio 73: reconciliar el contrato del turno con los arreglos de stop, reap y socket de reportes

Commit: `45c86e1b` — *docs: reconcile the turn contract with the stop, reap and report socket fixes*.

## Qué se hizo

Solo documentación (en inglés): se actualizó `docs/turn-contract.md` en la tabla de reconciliación del paso 4 para registrar los fixes de los commits 70–72. No cambia código.

## Cambios principales

- **Grupo del agente para `reap` y `killAgent`**: se describe que `killAgentProcesses` (`bin/processes.ts`) se encarga de todo lo que arrancó el agente (su grupo, descendientes y procesos de su uid): los congela con SIGSTOP y luego los mata con SIGKILL; `killAgent` la corre de forma síncrona antes de `driver.finished`; `reap` congela otros grupos, da la gracia de 5 s al grupo del agente y del driver y ejecuta el barrido; `ESRCH` nunca se salta el barrido; sin usuario de agente (pruebas locales) solo se encuentran descendientes.
- **Nuevas filas**:
  - `agent.exit` durante `cancelling` termina `stopped` con `stopped_by` del control (cancelación, no caída).
  - Socket de reportes: cierre si no llega la petición completa en 5 s, rechazo si pasa de `REPORT_REQUEST_MAX_BYTES` aunque el newline venga en el mismo chunk, y al apagar se responden pendientes y se destruyen todas las conexiones abiertas.
- **Variables de entorno de prueba/local**: se añade `FACTORY_CANCEL_GRACE_MS` (para acortar la gracia de 30 s) a la fila de `TurnInput.cwd`.

## Traducción

Se actualizaron las filas equivalentes en `docs/turn-contract.es.md` (archivo sin seguimiento). No hubo conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **696 pasan, 83 omitidas, 21 fallan y 1 error**, igual que antes (solo cambió documentación).

## En simple

Solo se puso al día el contrato del turno para que explique los arreglos recientes: cómo se matan todos los procesos del agente al parar o limpiar, que una salida durante un stop cuenta como detenido, y los límites y cierre del socket de reportes.
