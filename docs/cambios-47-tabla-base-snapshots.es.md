# Cambio 47: tabla `base_snapshots` para construir instantáneas base

Commit: `72361ad2` — *feat(db): base_snapshots table for base snapshot builds*.

## Qué se hizo

Se creó la tabla **`base_snapshots`** (con su tipo enum, migración `0004`, funciones de acceso, export y pruebas) para registrar cada **construcción de una instantánea base** (la imagen preparada de la que arrancan los sandboxes).

## Tabla y enum

- **`base_snapshot_status`** (enum de Postgres): `building`, `ready`, `failed`.
- Columnas de **`base_snapshots`**:
  - `id` (`base_<uuid>`), clave primaria.
  - `provision_hash`: hash del script de provisión.
  - `status`: por defecto `building`.
  - `sandbox_id`, `sandbox_group_id`: el sandbox constructor y su grupo.
  - `snapshot_id`: la instantánea creada, si está lista.
  - `error`: motivo si falló.
  - `started_at`, `finished_at`.
- **Restricciones `CHECK`**:
  - `base_snapshots_finished_iff_settled`: `finished_at` está puesto **si y solo si** ya no está `building`.
  - `base_snapshots_ready_has_snapshot`: si `status = 'ready'`, debe tener `snapshot_id` y `sandbox_group_id`.
  - `base_snapshots_failed_has_error`: si `status = 'failed'`, debe tener `error`.
- **Índice parcial `base_snapshots_ready`** sobre `(provision_hash, finished_at DESC)` solo para las filas `ready`: permite encontrar en una consulta la instantánea lista más reciente para un hash.

## Funciones (`packages/db/src/base-snapshots.ts`)

- **`getBaseSnapshotBuild(db, id)`**: lee una construcción; devuelve `null` si no existe.
- **`readyBaseSnapshot(db, provisionHash)`**: la instantánea `ready` más reciente de ese hash, o `null`.
- **`reserveBaseSnapshotBuild(db, provisionHash)`**: crea la fila en `building` y devuelve su id. La fila existe **antes** de crear el sandbox constructor, así un fallo no deja un sandbox huérfano.
- **`recordBuilderSandbox(db, id, sandbox)`**: guarda `sandbox_id` y `sandbox_group_id` (solo si sigue `building`).
- **`markBaseSnapshotReady(db, id, snapshotId)`**: pasa a `ready` con su instantánea y `finished_at`.
- **`markBaseSnapshotFailed(db, id, error)`**: pasa a `failed` con el error (máx. 4.000 caracteres) y `finished_at`.
- **`baseSnapshotStore(db)`**: agrupa esas operaciones en el objeto store que usará `buildBaseSnapshot` en `@factory/sandbox`.

**Todas las transiciones** solo afectan a filas que siguen en `building`: una construcción ya terminada (`ready` o `failed`) no puede volver a cambiar; si se intenta, lanza `is not building`.

## Migración

- `packages/db/drizzle/0004_base_snapshots.sql` crea el enum, la tabla, las tres restricciones y el índice parcial; se actualizan `0004_snapshot.json` y `_journal.json`.

## Pruebas (`packages/db/src/base-snapshots.test.ts`)

Pruebas de base de datos (`describeDb`, se omiten con `SKIP_DB_TESTS=1`):

- Reservar → `building`; registrar el sandbox → guarda id y grupo; marcar `ready` → devuelve la instantánea y `readyBaseSnapshot` la encuentra.
- La instantánea lista actual es la **más reciente** para ese hash; las fallidas y otros hashes no cuentan.
- Solo una fila en `building` avanza; las ya terminadas lanzan `is not building`.
- La tabla rechaza filas en las que estado y columnas no cuadran (las tres restricciones).

## Traducción

Se tradujeron al español los comentarios nuevos de `schema.ts` y `base-snapshots.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **560 pasan, 69 omitidas, 0 fallan**.

## En simple

Se creó el **registro de construcciones de instantáneas base**: cada intento de construir la imagen base tiene una fila con estado `building`, `ready` o `failed`. La base de datos garantiza que una fila terminada no cambie y que `ready` tenga su instantánea, y permite encontrar rápido la última instantánea lista para un script de provisión.
