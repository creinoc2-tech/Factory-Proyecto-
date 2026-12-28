# Cambio 10: proyección de trabajos y reconstrucción desde el log

Este cambio añade la tabla **`jobs`** como **proyección** del log de eventos y la función **`rebuild`** para reconstruirla desde cero.

## 1. ¿Qué es una proyección?

Es una tabla "normal" (como `jobs`) que se mantiene **a partir del log de eventos** en la misma transacción en que se añade cada evento. Así el log es la verdad y la tabla es una vista rápida del estado actual.

## 2. Tabla `jobs` (`schema.ts` + migración `0001_jobs.sql`)

| Columna | Significado |
|---|---|
| `id` | JobId (clave primaria) |
| `source` | Origen (`dashboard`, `github`, `linear`, `slack`) |
| `key` | Clave corta del ticket (ej. `FAC-7`) |
| `title` | Título del trabajo |
| `repo` | Repositorio (`dueño/nombre`) |
| `stage` | Etapa actual |
| `stage_at` | Cuándo se movió a esa etapa |
| `stage_event_id` | Id del movimiento de etapa aplicado |
| `attempt` | Número de intento (0 hasta que empieza el primero) |

La migración SQL está en `packages/db/drizzle/0001_jobs.sql`.

## 3. Proyección de trabajos (`projections.ts`)

La proyección `jobsProjection` reacciona a tres eventos:

- **`job.claimed`** → inserta la fila del trabajo en etapa `queued`, con `attempt: 0`.
- **`job.stage_changed`** → actualiza `stage`, `stage_at` y `stage_event_id`.
- **`attempt.started`** → actualiza `attempt` al número del intento.

Si un evento intenta actualizar un trabajo que no existe, lanza **`ProjectionError`**. Como todo corre en la misma transacción del append, si la proyección falla **no queda ni el evento ni la fila** (todo se revierte).

## 4. Reconstrucción (`rebuild`)

`rebuild(db)`:

1. Bloquea la tabla `events` en modo `share` para que no entren appends mientras tanto.
2. Vacía las tablas de proyección (`truncate`).
3. Recorre todos los eventos en orden de `seq` y los vuelve a aplicar.
4. Devuelve cuántos eventos reprodujo.

Sirve para reconstruir `jobs` desde cero si la tabla se corrompe o queda desactualizada. El log es la fuente de verdad.

## 5. CLI (`cli.ts`)

Ahora acepta dos comandos:

- `migrate` → aplica migraciones.
- `rebuild` → reconstruye proyecciones desde el log y dice cuántos eventos reprodujo.

En el `package.json` raíz ya existen los scripts `db:migrate` y `db:rebuild`.

## 6. Pruebas (`projections.test.ts`)

Prueban contra Postgres que:

- Un `claim`, un intento y movimientos de etapa aplicados construyen la fila del trabajo.
- Un movimiento rechazado o saltado (`refuse`/`skip` de `decideStage`) no añade evento y deja la fila igual.
- Las causas de fábrica (`watchdog`, etc.) también se aplican.
- Un segundo `claim` del mismo trabajo falla con `VersionConflict`.
- Si la proyección falla o la transacción se revierte, no queda ni evento ni fila.
- `rebuild()` reproduce exactamente la proyección (aunque alguien la haya alterado o metido filas de más).

## 7. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/db/src/schema.ts` | Añade la tabla `jobs` |
| `packages/db/drizzle/0001_jobs.sql` | Migración SQL de `jobs` |
| `packages/db/src/projections.ts` | Proyección de trabajos y `rebuild` |
| `packages/db/src/cli.ts` | Añade el comando `rebuild` |
| `packages/db/src/index.ts` | Exporta `ProjectionError`, `rebuild`, etc. |
| `packages/db/src/projections.test.ts` | Pruebas de la proyección y reconstrucción |
| `docs/architecture.md` | Pequeño ajuste de documentación |

## En simple

Ahora existe la tabla **`jobs`** con el estado actual de cada trabajo. Se actualiza automáticamente con cada evento del log (`claimed`, `stage_changed`, `started`) en la misma transacción. Y si hace falta, `rebuild` borra esa tabla y la vuelve a armar desde cero leyendo todos los eventos: el log manda.
