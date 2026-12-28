# Cambio 37: usar la URL de Render si falta `BETTER_AUTH_URL`

Commit: `00550fa7` — *fix: take the sign-in base URL from Render when BETTER_AUTH_URL is unset*.

## Problema

El `render.yaml` tenía **fija** la URL de este despliegue (`https://factory-web-a78w.onrender.com`) en `BETTER_AUTH_URL`. Si otra persona desplegaba el mismo Blueprint, el callback de OAuth de GitHub se enviaría a la web de este despliegue en vez de a la suya.

## Solución

### `render.yaml`

- Se **quita** `BETTER_AUTH_URL` fija del servicio web.

### `apps/web/src/auth.ts`

- `BETTER_AUTH_URL` ya no es obligatoria por sí sola. La URL base se toma así:
  1. **`BETTER_AUTH_URL`** si está definida (desarrollo local o dominio propio);
  2. si no, **`RENDER_EXTERNAL_URL`**, que Render pone automáticamente en cada servicio web.
- Si no existe ninguna de las dos, el error indica: `set BETTER_AUTH_SECRET, GITHUB_CLIENT_SECRET, BETTER_AUTH_URL or RENDER_EXTERNAL_URL.` (junto con cualquier otra variable que falte).

### Pruebas (`apps/web/src/auth.test.ts`)

- Nuevos casos de `authConfig`:
  - solo `BETTER_AUTH_URL` → usa esa;
  - solo `RENDER_EXTERNAL_URL` → usa esa;
  - ambas → gana `BETTER_AUTH_URL`;
  - ninguna → error nombrando ambas opciones.
- Con base de datos, comprueban que GitHub recibe el `redirect_uri` correcto según cuál URL se use.

### `docs/architecture.md`

- Se quita `BETTER_AUTH_URL` fija del ejemplo de `render.yaml`.
- Se añade un párrafo explicando la prioridad `BETTER_AUTH_URL` → `RENDER_EXTERNAL_URL` y que cada despliegue debe tener su propia OAuth App con su URL.

## Traducción

Se actualizó `docs/architecture.es.md` quitando la variable fija y añadiendo el párrafo traducido.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → pruebas nuevas de `authConfig` pasan; las de base de datos quedan omitidas.
- Con el Postgres local temporal, `bun test apps/web/src/auth.test.ts --timeout 60000` → **13 pasan, 0 fallan**.

## En simple

Antes la URL de la web estaba escrita a mano en `render.yaml`, y obligaba a usar la de un despliegue concreto. Ahora, si no defines `BETTER_AUTH_URL`, se usa **`RENDER_EXTERNAL_URL`** que Render pone sola en cada servicio. Así cualquier despliegue del Blueprint usa **su propia URL** para el callback de GitHub.
