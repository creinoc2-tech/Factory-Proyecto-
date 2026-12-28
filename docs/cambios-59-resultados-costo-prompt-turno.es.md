# Cambio 59: resultados del turno, costo, causa `turn_failed` y prompt del turno

Commit: `8f9284e1` — *feat(core): turn outcomes, turn cost, turn_failed and the turn prompt*.

## Qué se hizo

Se añadieron a `@factory/core` las piezas para traducir el final de un turno y construir el prompt que recibe el agente:

- **`TurnId` se movió** de `packages/db/src/streams.ts` a `packages/core/src/ids.ts` para que el paquete de eventos pueda nombrarlo. `streams.ts` ahora lo importa desde core y conserva solo `DeliveryId`.
- **Resultados del turno** en `packages/core/src/turns.ts`:
  - `StopReason`: motivos de parada de ACP más los propios del driver (`end_turn`, `cancelled`, `max_tokens`, `max_turn_requests`, `refusal`, `stopped`, `agent_exited`, `error`).
  - `TurnOutcome`: `done`, `cancelled`, `failed_agent`, `failed_lost`, `failed_start`, `failed_protocol`, `failed_sandbox`, `stopped_deadline`.
  - `OUTCOMES`: mapea cada resultado a su estado terminal (`done`, `cancelled` o `failed`) y a si hace fallar el trabajo (`failsJob`).
  - `DEADLINE_CONTROL_ID = "deadline"` y `outcomeOf(finished)`: `end_turn` → `done`; `cancelled` → `cancelled`; `stopped` por `deadline` → `stopped_deadline`, por cualquier otro control → `cancelled`; el resto → `failed_agent`.
  - `turnCost(prior, final)`: calcula el costo propio del turno como delta del costo acumulado de la sesión; devuelve `null` si no hubo costo, usa el valor final si la sesión es nueva (el acumulado bajó), y redondea a 9 decimales.
- **Causa `turn_failed`** en `packages/core/src/stages.ts`:
  - se añade a `FACTORY_CAUSES`;
  - `REPORTED` pasa a exportarse como **`REPORTED_STAGES`** (lo usará el esquema de la herramienta de reportes);
  - las etapas en trabajo pueden pasar a `failed` con `turn_failed`; `waiting` y `pr` no.
- **Prompt del turno** en `packages/core/src/prompts.ts` (exportado por `index.ts`):
  - `turnPrompt(kind, task)` antepone un preámbulo fijo: trabajar de forma autónoma, herramientas `report_stage` y `request_pr` (cargables con `ToolSearch`), reportar etapa en cada cambio y usar `waiting` con pregunta y 2-3 opciones si está bloqueado, y llamar a `request_pr` una vez al terminar con checks en verde;
  - añade una frase de apertura según `TurnKind` (`start`, `answer`, `steer`, `ci_fix`, `conflict`, `changes`, `nudge`, `handback`) y luego la tarea.
- **Pruebas**:
  - `prompts.test.ts`: cada tipo de turno nombra ambas herramientas y conserva la tarea;
  - `turns.test.ts`: totalidad de `outcomeOf`, estados alcanzables desde `running`, plazo que hace fallar el trabajo y casos de `turnCost`;
  - `stages.test.ts`: `turn_failed` permitido desde etapas en trabajo y prohibido en `waiting`/`pr` u otros destinos.

## Traducción

Se tradujeron al español los JSDoc nuevos de `TurnId` en `ids.ts`, `StopReason` y `turnCost` en `turns.ts`, y se conservó la traducción existente de `streams.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **645 pasan, 83 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se añadió la lógica de `core` que dice **cómo termina un turno** (`done`, cancelado o fallido; el plazo hace fallar el trabajo), **cuánto costó** el turno a partir del costo acumulado de la sesión, la causa **`turn_failed`** para etapas en trabajo y el **prompt** que se le da al agente con las herramientas `report_stage` y `request_pr`. `TurnId` pasó a `core` para compartirlo con eventos.
