# Cambio 9: event log append-only sobre Drizzle y Postgres

Este cambio añade la **base de datos** del sistema: un **log de eventos append-only** (solo se añaden eventos, nunca se modifican ni se borran) construido con **Drizzle** y **Postgres**.

## 1. ¿Qué es un event log append-only?

En lugar de guardar solo el estado actual de un trabajo, la fábrica guarda **todos los eventos** que pasaron, en orden. Cada evento es una fila nueva en la tabla `events`. Nada se actualiza ni se borra: el historial completo es la verdad.

## 2. Tabla `events` (`schema.ts` + migración)

La tabla tiene:

- `seq`: número de secuencia único (clave primaria).
- `tx`: id de la transacción que escribió el evento (`xid8`, como texto).
- `stream`: el "flujo" al que pertenece el evento (`job:...`, `attempt:...`, `turn:...`, `delivery:...`).
- `stream_version`: versión del evento dentro de su stream (1, 2, 3...).
- `job`: trabajo al que pertenece (opcional).
- `type` y `version`: tipo de evento y versión de su formato.
- `source`: quién lo escribió (`web`, `workflows`, etc.).
- `idempotency_key`: clave única para no duplicar eventos si se reintenta.
- `payload`: datos del evento en JSON.
- `created_at`: fecha de creación.

Restricciones:

- Único `(stream, stream_version)` → no puede haber dos eventos con la misma versión en el mismo stream.
- Índice por `(job, tx, seq)` para leer los eventos de un trabajo en orden.

La migración SQL está en `packages/db/drizzle/0000_event_log.sql` (generada por Drizzle Kit).

## 3. Streams (`streams.ts`)

Un **stream** es una secuencia ordenada de eventos. Hay cuatro tipos:

- `job:<JobId>` → eventos de un trabajo.
- `attempt:<JobId>#<n>` → eventos de un intento.
- `turn:<TurnId>` → eventos de un turno.
- `delivery:<fuente>:<id>` → entregas de webhook/eventos de una fuente.

Funciones:

- `jobStream`, `attemptStream`, `turnStream`, `deliveryStream`: construyen el nombre del stream.
- `parseStream(stream)`: valida y separa el nombre en sus partes; lanza `InvalidStream` si no es válido.
- `jobOfStream(key)`: devuelve el trabajo al que pertenece un stream (o `null`).

## 4. Catálogo de eventos (`catalog.ts`)

Define los tipos de evento que se pueden escribir y valida su contenido con Zod:

- `job.claimed`: un trabajo entra a la fábrica (en `queued`).
- `job.stage_changed`: un cambio de etapa aceptado por `decideStage`.
- `attempt.started`: empieza un intento.
- `delivery.recorded`: se recibió una entrega de webhook/evento y lo que se decidió.

Cada evento tiene tipo, versión y esquema de payload (`defineEvent`). `Cause` pasó a ser un `z.enum` en `core` para poder validar la causa del evento `job.stage_changed`.

## 5. Append (`store.ts`)

`append(tx, stream, events, { expectedVersion })`:

- Añade uno o varios eventos a un stream, en orden, cada uno en la siguiente versión.
- Valida el payload contra el catálogo y limita su tamaño a 256 KB (`MAX_PAYLOAD_BYTES`).
- Con `expectedVersion`, falla con **`VersionConflict`** si alguien escribió antes (control de concurrencia optimista).
- Con `idempotencyKey`, si ya existe un evento con esa clave, devuelve el primero sin insertar otro.
- Aplica las **proyecciones** en la misma transacción.
- Gracias al índice único `(stream, stream_version)`, si dos escrituras compiten por la misma versión solo una gana.

## 6. Lectura (`read.ts`)

- `readStream(db, stream, afterVersion)`: lee los eventos de un stream en orden de versión.
- `readJob(db, job, after = JOB_START)`: lee los eventos de un trabajo en todos sus streams, ordenados por transacción y secuencia, usando un cursor (`{ tx, seq }`) para reanudar.
- Solo devuelve eventos de transacciones ya terminadas (compara con `pg_snapshot_xmin`), así un lector nunca se salta un evento que hizo commit tarde.

## 7. Proyecciones (`projections.ts`)

Las **proyecciones** son tablas que se mantienen a partir del log (por ejemplo, la tabla de trabajos). Aquí está la interfaz `Projection` y el `project()` que las aplica; todavía la lista `PROJECTIONS` está vacía.

## 8. Migraciones y conexión (`migrate.ts`, `pool.ts`, `cli.ts`)

- `migrate(url)`: aplica las migraciones pendientes de Drizzle usando un **lock de sesión** para que dos procesos no migren a la vez.
- `createDatabase(url)`: crea el pool de conexiones de Postgres y la instancia de Drizzle.
- CLI: `bun packages/db/src/cli.ts migrate` (con `DATABASE_URL` definida) aplica las migraciones.

## 9. Pruebas

`packages/db/src/store.test.ts` prueba contra Postgres real (con el Postgres temporal del commit 8): append, versiones, conflictos, idempotencia, lectura por stream y por trabajo, etc. Requieren Docker o `TEST_DATABASE_URL`; se pueden saltar con `SKIP_DB_TESTS=1`.

## 10. Archivos

| Archivo | Qué hace |
|---|---|
| `packages/db/src/schema.ts` | Tabla `events` en Drizzle |
| `packages/db/src/catalog.ts` | Tipos de evento y validación de payloads |
| `packages/db/src/streams.ts` | Nombres y parseo de streams |
| `packages/db/src/store.ts` | `append`, versiones, idempotencia y conflictos |
| `packages/db/src/read.ts` | Lectura de streams y de trabajos con cursor |
| `packages/db/src/projections.ts` | Interfaz y aplicación de proyecciones |
| `packages/db/src/migrate.ts` | Aplicar migraciones con lock |
| `packages/db/src/pool.ts` | Pool de conexiones y Drizzle |
| `packages/db/src/cli.ts` | Comando `migrate` |
| `packages/db/drizzle/0000_event_log.sql` | Migración SQL inicial |
| `packages/db/src/store.test.ts` | Pruebas de base de datos |

## En simple

Ahora la fábrica tiene un **cuaderno de eventos** en Postgres: cada cosa que pasa se escribe como una fila nueva (nunca se edita), agrupada por flujos (`job`, `attempt`, `turn`, `delivery`). Se puede leer ordenada, sin duplicados (idempotencia), sin perder eventos por carreras (cursor y transacciones) y con control de concurrencia (`expectedVersion` → `VersionConflict`).
