# Cambio 34: exportar `migrate` para las pruebas de otros paquetes

Commit: `f6aa850f` — *feat(db): export migrate for other packages' tests*.

## Qué se hizo

Un solo cambio en **`packages/db/package.json`**:

```diff
-  "exports": { ".": "./src/index.ts" },
+  "exports": { ".": "./src/index.ts", "./migrate": "./src/migrate.ts" },
```

Se añadió el **subpath export** `@factory/db/migrate` → `packages/db/src/migrate.ts`.

Así otros paquetes (y sus pruebas) pueden hacer `import { migrate } from "@factory/db/migrate"` sin tener que volver a exponer `migrate` desde el índice principal `@factory/db` (que en el commit 23 se había quitado para no romper el bundle de Next.js).

No cambia ni la implementación de `migrate` ni `packages/db/src/index.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **524 pasan, 40 omitidas, 0 fallan**.

## En simple

Se habilitó la ruta **`@factory/db/migrate`** para que otras partes del proyecto puedan usar `migrate` en sus pruebas, sin cargarlo desde el índice principal de `@factory/db`.
