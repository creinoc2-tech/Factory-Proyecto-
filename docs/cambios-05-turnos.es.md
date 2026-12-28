# Cambio 5: tipos de turno y tabla de estados de un turno

Este cambio añade en `packages/core/src/turns.ts` el concepto de **turno** (turn): una unidad de trabajo del agente dentro de un intento de un ticket.

## 1. Tipos de turno (`TURN_KINDS`)

Un turno puede ser de uno de estos tipos:

| Tipo | Significado |
|---|---|
| `start` | Inicio del trabajo del agente en el ticket |
| `answer` | Respuesta a una pregunta del agente |
| `steer` | El dueño le dice al agente que cambie de rumbo o corrija algo |
| `ci_fix` | Corregir un fallo de CI en el PR |
| `conflict` | Resolver un conflicto de merge en el PR |
| `changes` | Atender cambios pedidos en el PR (revisión o comentarios) |
| `nudge` | Recordatorio/empujón del watchdog porque el trabajo está callado |
| `handback` | Devolver el control al agente cuando el dueño deja de pilotar manualmente |

## 2. Estados de un turno (`TURN_STATES`)

Un turno siempre está en uno de estos estados:

- `pending`: pendiente de empezar.
- `running`: ejecutándose ahora mismo.
- `done`: terminado correctamente.
- `cancelled`: cancelado.
- `failed`: falló.

## 3. Tabla de transiciones (`TURN_TRANSITIONS`)

Define a qué estados puede pasar un turno desde cada estado:

| Desde | Puede pasar a |
|---|---|
| `pending` | `running`, `cancelled`, `failed` |
| `running` | `done`, `cancelled`, `failed` |
| `done` | ninguno (estado final) |
| `cancelled` | ninguno (estado final) |
| `failed` | ninguno (estado final) |

Un turno puede cancelarse o fallar **antes** de empezar a ejecutarse (`pending`), no solo cuando ya está corriendo.

## 4. Funciones auxiliares

- **`canTurnTransition(from, to)`**: responde si ese cambio de estado está permitido.
- **`isTerminalTurn(state)`**: responde `true` para `done`, `cancelled` y `failed` (ya no tienen salida).

## 5. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/core/src/turns.ts` | Define los tipos y estados de turno, la tabla de transiciones y las funciones auxiliares. |
| `packages/core/src/turns.test.ts` | Pruebas de transiciones permitidas, estados finales y que un turno nunca vuelva a `pending` ni se re-ejecute. |
| `packages/core/src/index.ts` | Exporta lo nuevo. |

## En simple

Un **turno** es cada vez que el agente trabaja (arrancar, responder, corregir CI, resolver un conflicto, etc.). Este cambio define **qué tipos de turno hay** y **cómo cambia su estado** (`pending → running → done/cancelled/failed`), impidiendo que un turno terminado vuelva a ejecutarse.
