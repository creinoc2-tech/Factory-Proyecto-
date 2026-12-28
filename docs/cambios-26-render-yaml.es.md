# Cambio 26: `render.yaml` para el despliegue

Commit: `3143390a` — *feat: render.yaml for the deploy shell*.

## Qué se añadió

Se creó **`render.yaml`** (48 líneas): el blueprint que describe toda la infraestructura en **Render**, en la región **`oregon`**:

### Base de datos y Key Value

- **`factory-db`**: PostgreSQL **17**, plan `basic-256mb`.
- **`factory-kv`**: Key Value, plan `free`, sin IP allowlist (`ipAllowList: []`).

### `factory-web` (servicio web)

- `type: web`, `runtime: node`, plan `starter`.
- `buildCommand`: `bun install --frozen-lockfile && bun run build:web`.
- **`preDeployCommand`: `bun run db:migrate`** → si una migración falla, el despliegue se detiene antes de mover tráfico.
- `startCommand`: `bun run start:web`.
- `healthCheckPath`: `/api/health`.
- `BUN_VERSION`: `1.4.5` (la versión que usó el spike 02).
- `DATABASE_URL` desde `factory-db` y `KV_URL` desde `factory-kv`.

### `factory-workflows` (servicio Workflows)

- `type: workflow`, `runtime: node`.
- `buildCommand`: `bun install --frozen-lockfile`.
- `startCommand`: `bun apps/workflows/src/index.ts`.
- `BUN_VERSION`: `1.4.5` y `DATABASE_URL` desde `factory-db`.

El mensaje del commit indica que se validó con `POST /v1/blueprints/validate`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 40 omitidas, 0 fallan**.

## En simple

Es el archivo que le dice a **Render** qué crear y cómo desplegarlo: Postgres 17, Key Value, la web (build, migraciones antes de publicar, health check `/api/health`) y el servicio Workflows. Todo en `oregon` y fijado a Bun **1.4.5**.
