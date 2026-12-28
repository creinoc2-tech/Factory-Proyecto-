# Cambio 83: usar `fileURLToPath` en el agente falso y en las pruebas de `runTurn`

Commit: `e5b19097` — *test: turn file URLs into paths with fileURLToPath in the fake agent and runTurn tests*.

## Qué se hizo

Se corrigieron dos rutas construidas con `URL(...).pathname` para que usen `fileURLToPath` y funcionen también en Windows (donde `.pathname` deja `/C:/...`):

- **`packages/testing/src/fake-acp.ts`**: `FAKE_ACP_AGENT` ahora se calcula con `fileURLToPath(new URL(...))`.
- **`apps/workflows/src/turn/run-turn.test.ts`**: `REPO_ROOT` usa `fileURLToPath` y se importa de `node:url`.

Es el mismo arreglo aplicado en el commit 69 para otras rutas de pruebas.

## Traducción

Sin comentarios nuevos ni modificados.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 134 omitidas, 24 fallan y 1 error**, igual que en el 82.

## En simple

Se arreglaron dos rutas de archivo para que funcionen en Windows usando `fileURLToPath`; no cambia la lógica, solo la forma de convertir la ruta.
