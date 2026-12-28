# Cambio 30: merge del shell de despliegue (PR #3)

Commit: `f9593005` — *Merge pull request #3 from ski043/phase-1-deploy-shell* (título: `Deploy shell: render.yaml, web health route, ping workflow`).

## Qué es

Es el **merge commit** que integra en `main` la rama `phase-1-deploy-shell`, que contiene los commits **23 al 29** ya revisados:

- `be6ebc77`: contar migraciones aplicadas (`migrationCount`).
- `3b3a8678`: shell de Next.js con `/` y `/api/health`.
- `45a6412f`: tarea `ping` de Workflows.
- `3143390a`: `render.yaml` de despliegue.
- `7bcb1625`: §10 de arquitectura alineada con `render.yaml`.
- `f7699d08`: slugs de Workflows con sufijo aleatorio.
- `c52c3c20`: retirar conexiones atascadas en las sondas de salud.

Padres:

- `59f002cc`: merge anterior (PR #2, commit 22).
- `c52c3c20`: punta de `phase-1-deploy-shell` (commit 29).

## Cambios que entran en main

Respecto al `main` anterior entran 25 archivos y ~585 líneas:

- `apps/web`: app Next.js, página principal, `/api/health`, servicios de Postgres/Key Value, pruebas de health y de conexiones atascadas.
- `apps/workflows`: tarea `ping` con `@renderinc/sdk`.
- `render.yaml`: Postgres 17, Key Value, web y Workflows en `oregon`.
- `packages/db`: `migrationCount` y su prueba; se quita `migrate` del índice.
- `packages/testing`: Redis desechable y proxy de atascos.
- configuración: `package.json`, `tsconfig.json`, `eslint.config.js`, `.gitignore`, `bun.lock`.
- `docs/architecture.md`: §10 actualizada.

**No hay código nuevo respecto al commit 29**: el árbol resultante es exactamente el mismo. Solo es la fusión en `main`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **516 pasan, 42 omitidas, 0 fallan**.

## En simple

Es el **merge** que mete en `main` todo el **shell de despliegue** (commits 23–29): la web Next.js con su health check, el ping de Workflows, `render.yaml` y los arreglos de conexiones atascadas. No añade nada nuevo sobre el commit 29; solo lo integra en la rama principal.
