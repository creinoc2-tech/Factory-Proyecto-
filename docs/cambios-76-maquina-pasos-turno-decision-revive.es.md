# Cambio 76: la máquina de pasos del turno y la decisión de revivir

Commit: `93202106` — *feat(core): the turn step machine and the revive decision*.

## Qué se hizo

Se añadió en `@factory/core` la lógica pura que decide, dado el estado actual de un intento/turno, cuál es el siguiente paso a dar, y otra que decide si un turno hay que revivirlo, darlo por vivo o darlo por terminado. Sin efectos secundarios: todo se puede reintentar y converge al mismo resultado.

## Cambios principales

### `packages/core/src/turns.ts`

- Constantes `TURN_DEADLINE_MS` (3 h) y `HARD_DEADLINE_GRACE_MS` (2 min de gracia antes de reapear un driver que ignora el stop).
- Tipos `SandboxSlot` (`none` / `reserved` / `attached`), `TurnLife` (`pending` / `running` con `deadline` / `ended` con `outcome`) y `turnStateOf`.
- `TurnProgress`: todo lo que `runTurn` necesita, plegado desde `attempt:<job>#<n>` y `turn:<id>` (job, intento, versión, sandbox, workspace, turno, `ingestedSeq`, `finished`, costos, `prRequestSeq`, `prDispatched`).
- `TurnStep`: pasos posibles (`reserve_sandbox`, `attach_sandbox`, `prepare_workspace`, `start_turn`, `follow`, `end_turn`, `dispatch_pr`, `finished`).
- `nextTurnStep(p)`: función pura y total que elige el paso:
  - turno `ended`: si `done` y aún no despachó PR → `dispatch_pr`; si no → `finished`;
  - `finished` del driver → `end_turn` con su outcome;
  - sin sandbox → reservar; reservado → adjuntar; sin workspace → preparar;
  - turno `pending` → `start_turn`; si corre → `follow` desde `ingestedSeq` con su `deadline`.

### `packages/core/src/dispatch.ts` (nuevo)

- Tipos `TaskName` (`runTurn`/`openPr`), `RunStatus` y `TaskStarter` (`start` idempotente por clave 24 h en la misma versión del workflow, `status`).
- `Revive`: `done` | `alive` | `dispatch` con `generation`.
- `decideRevive(turn, run)`:
  - turno terminal → `done`;
  - hay despacho previo y el run está `pending`/`running`/`unknown` (o ilegible) → `alive`;
  - si no → `dispatch` con la generación siguiente (`1` si nunca se despachó).

### Exportación y pruebas

- `packages/core/src/index.ts` exporta `./dispatch`.
- `packages/core/src/turn-step.test.ts` (nuevo, 23 pruebas): todos los pasos de `nextTurnStep` y `decideRevive`, incluido que un turno terminal nunca repite efectos secundarios.

## Traducción

Se tradujeron los JSDoc nuevos de `dispatch.ts` (2) y `turns.ts` (5); se conservaron las traducciones existentes de `turns.ts`. Sin conflictos.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages/core/src/turn-step.test.ts` → **23 pasan**.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **719 pasan, 83 omitidas, 24 fallan y 1 error** (las 23 pruebas nuevas pasan; las fallas son las mismas limitaciones de Windows de siempre).

## En simple

Se añadió al núcleo la receta que dice **qué hacer después con un turno** (reservar sandbox, preparar workspace, arrancarlo, seguirlo, cerrarlo, abrir PR o dar por terminado) y la que decide si un turno se **revive** o se da por vivo/terminado, de forma que repetir el cálculo siempre da lo mismo.
