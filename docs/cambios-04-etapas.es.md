# Cambio 4: etapas de un trabajo y reglas para cambiarlas

Este cambio añade en `packages/core/src/stages.ts` las **etapas** por las que pasa un trabajo y la función que decide **si se puede cambiar de una etapa a otra**.

## 1. Las etapas (`STAGES`)

Un trabajo siempre está en una de estas etapas:

| Etapa | Significado |
|---|---|
| `queued` | En cola, esperando ser atendido |
| `triage` | Clasificando el ticket |
| `investigating` | Investigando el problema o la tarea |
| `implementing` | Escribiendo el código |
| `verifying` | Probando y verificando los cambios |
| `pr` | Pull Request abierto |
| `waiting` | Esperando algo (ej. respuesta del usuario o revisión) |
| `merged` | Fusionado |
| `failed` | Ha fallado |

## 2. Por qué se mueve un trabajo (`Cause`)

Un cambio de etapa tiene una causa:

- **`report`**: lo reporta el propio agente.
- Causas de la fábrica:
  - `resume`: reanudar un trabajo en espera
  - `conflict`: el PR tiene conflictos con la base
  - `merged`: se fusionó
  - `watchdog`: vigilancia/tiempo agotado
  - `stop`: se ordenó parar
  - `closed`: se cerró la issue/PR
  - `reclaim`: recuperar un trabajo fallido para reintentarlo
  - `inferred`: la fábrica lo deduce (ej. viendo el PR en GitHub)
  - `changes`: el dueño pidió cambios en el PR
  - `ci_failed`: falló el CI del PR y hay que volver a corregir

## 3. La tabla de transiciones (`STAGE_TRANSITIONS`)

Es la **única fuente de verdad** de qué cambios de etapa se permiten y con qué causa.

Ejemplos:

- Desde `queued`, `triage`, `investigating`, `implementing` o `verifying`:
  - el agente puede reportar cualquiera de las etapas de trabajo, `pr`, `waiting` o `failed`;
  - `watchdog` o `stop` → `failed`;
  - `merged` → `merged`;
  - `inferred` → `pr` o `waiting`.
- Desde `pr`:
  - `conflict`, `changes` o `ci_failed` → vuelve a `implementing` (o `failed`);
  - `merged` → `merged`;
  - `stop` → `failed`.
- Desde `waiting`:
  - `resume` → `queued`;
  - `closed` o `stop` → `failed`;
  - `merged` → `merged`.
- Desde `merged`: no se puede mover a ninguna otra.
- Desde `failed`: `reclaim` → `queued` (reintento) y `merged` → `merged`.

`canTransition(from, to, cause)` responde sí o no según esa tabla.

## 4. `decideStage`: ¿se aplica el cambio?

Recibe el estado actual del trabajo y un movimiento de etapa, y devuelve una de tres cosas:

- **`apply`**: el cambio es válido y se aplica.
- **`skip`**: se ignora, porque:
  - llega dos veces el mismo evento (`already applied`),
  - es un evento antiguo (`stale`),
  - pertenece a un intento anterior del trabajo (`earlier attempt`).
- **`refuse`**: se rechaza porque la tabla no permite ese cambio; el trabajo se queda en su etapa actual y se registra el motivo.

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/core/src/stages.ts` | Define etapas, causas, tabla de transiciones, `canTransition` y `decideStage`. |
| `packages/core/src/stages.test.ts` | Pruebas de transiciones, causas y decisiones (aplicar, saltar, rechazar). |
| `packages/core/src/index.ts` | Exporta lo nuevo. |

## En simple

Son las **reglas del tablero**: en qué estados puede estar un ticket y qué movimientos están permitidos (por ejemplo, de "implementando" a "abriendo PR", o de "fallido" a "en cola" para reintentar). Así la fábrica no puede saltar a estados imposibles ni aplicar eventos repetidos o viejos.
