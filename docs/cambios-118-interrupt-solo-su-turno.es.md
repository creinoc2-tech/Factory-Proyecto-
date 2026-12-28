# Cambio 118: un interrupt marca como `Interrupting` solo el turno para el que se registró

Commit: `138abdb0d66928ce230dc9af900ae81447c33ab0` - *fix(web): an interrupt marks only the turn it was recorded for as Interrupting*.

Este cambio hace que la página de un trabajo recuerde a qué turno apuntaba cada interrupt, para no mostrar `Interrupting` en un turno posterior que no era el suyo.

## 1. Qué problema resuelve

El estado del turno en curso se derivaba de `interruptOf(view)`, que miraba si el control de interrupt había sido recibido por el turno actual o por uno anterior. Si un interrupt se registraba para un turno y luego empezaba otro turno antes de que el interrupt se resolviera, el interrupt viejo podía hacer que el turno nuevo pareciera estar interrumpiéndose.

## 2. El campo `turn` del control

En `timeline.ts`:

- La interfaz `ControlView` agrega `turn: TurnId | null`: el turno más reciente del intento cuando se registró el control (el turno al que apunta un interrupt). Es `null` si todavía no había turnos.
- Al aplicar el evento `control.requested`, se guarda `latestTurn(view)?.id ?? null`.
- `interruptOf(view)` solo acepta un interrupt si `c.turn === turn.id` y su fase es `recorded`, `delivered` o `applied`.

Así un interrupt dirigido a un turno anterior nunca cuenta para el turno que está corriendo ahora.

## 3. Pruebas

- `apps/web/src/live/timeline.test.ts` (a través de los usos del fold) y `apps/web/src/components/job/replay/model.test.ts` actualizan la forma del control.
- `apps/web/src/components/job/replay/run-replay.test.tsx` agrega el caso de un interrupt dirigido a un turno anterior que no marca al turno nuevo como `Interrupting`.

## 4. Archivos

| Archivo | Qué hace |
|---|---|
| `apps/web/src/live/timeline.ts` | Agrega `ControlView.turn`, lo llena en `control.requested` y lo comprueba en `interruptOf`. |
| `apps/web/src/components/job/replay/model.test.ts` | Ajusta las expectativas del modelo del replay. |
| `apps/web/src/components/job/replay/run-replay.test.tsx` | Prueba que solo el turno apuntado se marca como `Interrupting`. |

## 5. Estado en este sistema

- El commit es ancestro de `HEAD`; el campo `turn` y la comprobación en `interruptOf` ya están en `timeline.ts`.
- No se aplicó código nuevo.
- Se creó este resumen adaptado a la convención de los cambios 3–10.
- Comprobación relacionada: `bun test apps/web/src/components/job/replay/run-replay.test.tsx --timeout 30000` (incluida en la tanda de pruebas del lote).

## En simple

Cada interrupt recuerda el turno que estaba corriendo cuando se pidió. La página solo muestra `Interrupting` si ese turno sigue siendo el actual; un interrupt viejo ya no confunde a un turno nuevo.
