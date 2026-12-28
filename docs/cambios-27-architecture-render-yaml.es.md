# Cambio 27: la §10 coincide con el `render.yaml` validado

Commit: `7bcb1625` — *docs: §10 matches the validated render.yaml*.

## Qué se hizo

Solo **documentación** (`docs/architecture.md`, 7 líneas cambiadas). Se actualizó la sección **§10. Deployment** para que su esbozo coincida con el `render.yaml` real añadido en el commit 26:

- **Texto introductorio**: ya no dice que el archivo "todavía no ha sido validado"; aclara que el subconjunto de despliegue del `render.yaml` del repo **pasa `POST /v1/blueprints/validate`** y que el esbozo es el objetivo completo.
- **Web**:
  - `buildCommand`: ahora `bun install --frozen-lockfile && bun run build:web`.
  - se añade `preDeployCommand: bun run db:migrate` (las migraciones ya no están en el build, sino antes de desplegar).
- **Workflows**:
  - `buildCommand`: ahora `bun install --frozen-lockfile` (sin `bun run build:workflows`, que no existe).

No cambia código ni `render.yaml`.

## Traducción

Se actualizó `docs/architecture.es.md` (§10) con los mismos cambios.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 40 omitidas, 0 fallan**.

## En simple

Se corrigió la documentación de despliegue para que muestre lo mismo que el `render.yaml` real: build con `--frozen-lockfile`, migraciones en `preDeployCommand` y Workflows sin `build:workflows`. Solo tocó el documento.
