# Cambio 74: renombrar los helpers de señales y vivencia por lo que devuelven

Commit: `2ace092e` — *refactor(driver): name the signal and liveness helpers for what they return*.

## Qué se hizo

Refactor de nombres en el driver para que las funciones digan qué devuelven; sin cambios de comportamiento. También se quitaron comentarios que ya no hacen falta al ser los nombres claros.

## Cambios principales

- **`processes.ts`**: `signal` → `signalUnlessGone` (y todos sus usos); se elimina su comentario.
- **`fixtures/root.ts`**: `running` → `alive`; actualizados `driver.test.ts` y `processes.test.ts`; se elimina su comentario.
- **`processes.ts`**: el JSDoc de `agentProcesses` se acorta a una sola línea (el porqué de Claude y las herramientas huérfanas).
- **`report-socket.ts`**: se elimina el comentario de `LIMITS`.

## Traducción

Se tradujo el JSDoc acortado de `agentProcesses`; los comentarios eliminados upstream se dejaron borrados. Sin conflictos de lógica.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **696 pasan, 83 omitidas, 21 fallan y 1 error**, igual que antes (solo cambian nombres y comentarios).

## En simple

Se les pusieron nombres más claros a dos funciones de apoyo (`signalUnlessGone` y `alive`) y se acortó un comentario; el driver hace exactamente lo mismo.
