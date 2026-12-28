# Cambio 87: refactor(workflows): only self-kill where a retry passes alive, and drop restating comments

Commit: `e8402902` — *refactor(workflows): only self-kill where a retry passes alive, and drop restating comments*.

## Qué se hizo

Se refactorizó la lógica de autodestrucción (`self-kill` / `crashAt`) en `apps/workflows` para distinguir entre:

- **Puntos que un reintento alcanza una vez**: matar aquí solo mata al run actual (no al reintento).
- **Puntos que un reintento alcanza de nuevo**: matar aquí mataría **todos** los reintentos, así que se prohiben.

También se renombraron variables para mayor claridad y se eliminaron comentarios que solo repetían lo que el código ya decía.

## Cambios principales

### `apps/workflows/src/turn/crash.ts`
- Se añadió `parseSelfKill(spec)`: valida y convierte la especificación `crashAt<point>[@seq<N>]` en un objeto `SelfKill`.
- `REACHED_AGAIN_BY_A_RETRY`: lista de 5 puntos donde un reintento de Render vuelve a pasar (`after-prepare`, `after-input`, `ingest-before-commit`, `ingest-after-commit`, `after-finished-ingested`). Si el proceso muere en cualquiera de estos, el reintento también moriría, así que se prohíbe.
- `SelfKill` type: distingue si el punto se alcanza una vez (`seq: null`) o es `ingest-after-commit@seq<N>` (con seq numérico).
- `selfKillAt(kill: SelfKill)`: ahora recibe un objeto en vez de un string, y solo mata si el punto actual no se alcanza otra vez.

### `apps/workflows/src/turn/deps.ts`
- `backoffMs` → `reattachDelayMs` en `TURN_TIMINGS` y en la interfaz `TurnTimings`. Mismo cálculo (`Math.min(1_000 * 2 ** (n - 1), 30_000)`), nombre más descriptivo.

### `apps/workflows/src/turn/ensure-sandbox.ts`
- `workspace.root` → `workspace.rootInSandbox`: más claro que apunta al path dentro del sandbox.
- Se añade `holdLockDir(lock)`: genera comandos de shell para esperar y liberar un directorio de lock si está stale (más de 1 minuto).
- Se elimina el bloque de comentarios `// A zombie and its retry can prepare at once...` y se reemplaza por una llamada a `holdLockDir`.

### `apps/workflows/src/turn/ingest.ts`
- `BACKLOG_MAX` → `MAX_UNCOMMITTED_LINES` (mismo valor: 5 000).
- Lógico de `commitFailed`: antes se usaba `stopped?.kind !== "failed"`, ahora se usa `this.stopped?.kind === "failed"` (más directo: solo un fallo de commit corta la confirmación, no un error de protocolo).
- Se actualizó el JSDoc de `flush`: «Un protocolo stop todavía confirma las líneas antes de la mala; solo un commit fallido termina la confirmación».

### `apps/workflows/src/turn/run-turn.ts`
- `endTurn` → `endTurnUnlessDecided`: nueva función que recarga el progreso del turno y **solo registra `turn.finished` si la vida del turno no terminó aún**. Si ya terminó, retorna inmediatamente sin hacer nada (para no pisar un `driver.finished` ya registrado por otro run).

### `apps/workflows/src/turn/stream-turn.ts`
- `backoffMs` → `reattachDelayMs` al dormir después de que un segmento de follow se caiga.

## Otro archivo(s) destacado(s)

### `apps/workflows/src/pr/open-pr.ts`
- Se eliminó el comentario JSDoc que explicaba la función (ahora es solo código).

### `packages/core/src/dispatch.ts` y `packages/core/src/turns.ts`
- `decideRevive`: lógicas simplificadas para decidir si revivir un turn o darlo por terminado.
- `TurnProgress`: se redujo la interfaz (se quitaron `attemptVersion` y `ingestedSeq` de la definición pública, son internos).
- `nextTurnStep`: ajustado al nuevo formato de `TurnProgress`.

### `packages/db/src/...` (varios)
- `JobDraft.by` → `JobDraft.claimedBy`: más claro quién reclamó el job.
- `Claimed.by` → `Claimed.claimedBy`: idem.
- Se quitaron muchos comentarios JSDoc que solo repetían el nombre de la variable/función.
- `packages/db/src/pool.ts`: añadido `XMIN_GATE_HOLD_MAX_MS = 30_000` para el timeout de transacciones PostgreSQL.

### `apps/workflows/src/turn/crash.test.ts` (nuevo)
- 7 pruebas unitarias para `parseSelfKill`:
  - specs inválidos lanzan error.
  - `ingest-before-commit@seq5`, `ingest-after-commit`, `after-input`, `after-prepare`, `after-finished-ingested` son rechazados (se alcanzan de nuevo por reintento).
  - `after-turn-started` y puntos sin `@seq` son aceptados (se alcanzan una sola vez).
  - `parseSelfKill("ingest-after-commit@seq20")` → `{ point: "ingest-after-commit", seq: 20 }`.
  - `parseSelfKill("after-turn-started")` → `{ point: "after-turn-started", seq: null }`.

### `apps/workflows/src/turn/run-turn.test.ts`
- `crashAt(point, k)` → `throwOnNthHit(point, k)` (mismo comportamiento, nombre más claro).
- `shape(c)` → `eventsWithoutMessageParts(c)`: selecciona solo `stream`, `version`, `type` sin las partes dependientes del tiempo del mensaje.
- `timings.backoffMs` → `timings.reattachDelayMs`.
- Llamadas a `crashAt` reemplazadas por `throwOnNthHit` en todas las pruebas.

## Traducción

Sin comentarios nuevos de upstream (solo se trasladaron/comentaron los existentes). El doc en español registra los cambios de nomenclatura y lógica.

## Comprobación

- `bun run typecheck` → sin errores (el cambio es puramente de refactor/internal, no afecta tipos públicos).
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 140 omitidas, 24 fallan y 1 error** (mismo baseline de Windows; las pruebas nuevas de `crash.test.ts` y los ajustes de `run-turn.test.ts` se incluyen en el recuento).

## En simple

La matriz de `crashAt` ahora **sabe qué puntos mataría también al reintento** y los evita. Se cambiaron nombres como `backoffMs` → `reattachDelayMs`, `BACKLOG_MAX` → `MAX_UNCOMMITTED_LINES`, `by` → `claimedBy`, y `endTurn` → `endTurnUnlessDecided` para que el código sea más claro y sin comentarios que solo repetían lo obvio.
