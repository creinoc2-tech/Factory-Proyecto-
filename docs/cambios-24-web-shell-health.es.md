# Cambio 24: shell de Next.js con ruta de health

Commit: `3b3a8678` — *feat(web): Next.js shell with a health route*.

## Qué se añadió

Aparece por primera vez **`apps/web`**, una app **Next.js 16.4.6** con **React 19.3.1** que ya se puede compilar y arrancar.

### Dependencias y configuración

- `apps/web/package.json`: `next`, `react`, `react-dom`, `ioredis` y `@factory/db`.
- `apps/web/next.config.ts`: `transpilePackages: ["@factory/core", "@factory/db"]`.
- `apps/web/tsconfig.json`: su propio TypeScript con `DOM` y JSX.
- `package.json` raíz:
  - `typecheck` ahora revisa el proyecto raíz **y** `apps/web`.
  - nuevos scripts `build:web` y `start:web`.
- `.gitignore`: ignora `.next/` y `next-env.d.ts`.
- `eslint.config.js`: ignora `.next` y `next-env.d.ts`.

### Página principal (`/`)

`apps/web/src/app/page.tsx`:

- Renderiza **"Marshal Factory"**.
- Llama a **`migrationCount(db().db)`** y muestra `N migrations applied` (el número de migraciones aplicadas).
- Es dinámica (`dynamic = "force-dynamic"`), así que consulta la base en cada petición.

### Ruta de salud (`GET /api/health`)

`apps/web/src/app/api/health/route.ts`:

- Comprueba **Postgres** con `select 1` y **Key Value** con `ping()`.
- Responde JSON `{ db, kv }` con estado **200** si ambos están `ok`, o **503** si alguno falla.
- Cada comprobación tiene **2 s de timeout**.
- La lógica vive en `apps/web/src/health.ts` (`checkHealth`), que recibe las comprobaciones como argumentos para poder probarla sin servicios reales.

### Servicios (`apps/web/src/services.ts`)

- `db()` crea (una sola vez) la conexión a Postgres usando `DATABASE_URL`.
- `keyValue()` crea (una sola vez) el cliente Redis con `KV_URL`, con `maxRetriesPerRequest: 1` y registro de errores.

### Pruebas (`apps/web/src/health.test.ts`)

- Todo responde → `200` y `{ db: "ok", kv: "ok" }`.
- Falla `db` → `503` con `{ db: "error", kv: "ok" }`.
- Falla `kv` → `503` con `{ db: "ok", kv: "error" }`.
- Una comprobación que nunca responde → `503` por el timeout.

## Comprobación

- `bun install` → 30 paquetes instalados.
- `bun run typecheck` → sin errores (raíz y `apps/web`).
- `bun run lint` → sin errores.
- `bun run build:web` → **build correcto**; rutas `/` y `/api/health` dinámicas.
- `bun test packages --timeout 30000` con `SKIP_DB_TESTS=1` → **512 pasan, 40 omitidas, 0 fallan**.
- `bun test apps/web tests --timeout 30000` → pruebas de `health` pasan; siguen los 3 fallos locales conocidos de `version-pins` por el `bash` de WSL en Windows.

## En simple

Se creó la **primera app web** con Next.js: una página que muestra cuántas migraciones hay aplicadas y una ruta `/api/health` que dice si Postgres y Key Value están bien (200 o 503). Ya compila y pasa sus pruebas; todavía no tiene interfaz completa.
