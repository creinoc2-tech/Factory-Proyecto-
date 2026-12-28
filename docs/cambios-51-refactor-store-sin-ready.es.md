# Cambio 51: quitar el parámetro de tipo `Ready` del store y validar ids en las pruebas

Commit: `40a50995` — *refactor(sandbox): drop the store's Ready type parameter, parse ids in tests*.

## Qué se hizo

Fue un **refactor de tipos y pruebas** en `packages/sandbox`, sin cambiar el comportamiento de la construcción de instantáneas base.

### `packages/sandbox/src/base-snapshot.ts`

- Se eliminó el genérico `<Ready extends ReadyBaseSnapshot>` de:
  - `BaseSnapshotStore`
  - `BuildBaseSnapshotDeps`
  - `BaseSnapshotResult`
  - `buildBaseSnapshot`
- Ahora el store, las dependencias y el resultado usan directamente **`ReadyBaseSnapshot`**.
- Motivo: quien llama solo lee los campos que ya declara `ReadyBaseSnapshot`; no se necesita un tipo extra por genérico.

### `packages/sandbox/src/base-snapshot.test.ts`

- En lugar de forzar tipos con `as never`, los ids se validan con sus esquemas de Zod:
  - `ProvisionHash.parse(...)` para el sha256 del script;
  - `BaseSnapshotBuildId.parse(sandbox.name)` para el id de la construcción.
- Se importan `BaseSnapshotBuildId` y `ProvisionHash` desde `@factory/core`.

## Traducción

Sin comentarios nuevos en este commit; se mantuvieron las traducciones existentes de `base-snapshot.ts` y se resolvió el conflicto conservando la lógica nueva (`BaseSnapshotStore` sin genérico) y el JSDoc en español.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **561 pasan, 76 omitidas, 2 fallan** por las mismas causas ambientales de Windows (WSL para `bash` y CRLF en `render.yaml`).

## En simple

Se simplificaron los tipos: ya no hace falta un tipo genérico `Ready` para el store ni para el resultado de construir la instantánea base, porque siempre se usa `ReadyBaseSnapshot`. Además, las pruebas ahora validan de verdad los ids con Zod en vez de engañar al compilador con `as never`.
