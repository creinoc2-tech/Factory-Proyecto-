# Cambio 25: registrar una tarea ping en Workflows

Commit: `45a6412f` — *feat(workflows): register a ping task*.

## Qué se añadió

Aparece **`apps/workflows`**, el servicio de **Render Workflows**:

### `apps/workflows/package.json`

- Nuevo paquete del workspace: `@factory/workflows`.
- Dependencia: **`@renderinc/sdk` 1.10.0**.

### `apps/workflows/src/index.ts`

```ts
import { task } from "@renderinc/sdk/workflows";

task({ name: "ping", plan: "starter" }, () => ({ ok: true, runtime: `bun ${Bun.version}` }));
```

Registra la tarea **`ping`** en el plan `starter`. Al ejecutarse devuelve:

```json
{ "ok": true, "runtime": "bun 1.4.5" }
```

Así se puede comprobar que el servicio de Workflows arranca y qué versión de Bun está usando.

### `bun.lock`

Actualizado con `@renderinc/sdk` y sus dependencias (`redis`, `eventsource`, `openapi-fetch`, etc.).

## Comprobación

- `bun install` → 13 paquetes instalados.
- `bun run typecheck` → sin errores (incluye `apps/workflows`).
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 40 omitidas, 0 fallan**.

## En simple

Se creó **`apps/workflows`** con el SDK de Render y una tarea **`ping`** que devuelve `{ ok: true, runtime: "bun X" }`. Sirve para probar en Render que el servicio de Workflows arranca y con qué Bun corre.
