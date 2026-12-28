# Cambio 41: documentar la vinculación del dueño y su comprobación por petición

Commit: `66b7dc4e` — *docs: the owner binding and the per-request owner check*.

## Qué se hizo

Solo documentación: se describen los commits 38–40 (tabla `owner_binding`, vinculación por id de GitHub y comprobación en cada petición) en **`docs/architecture.md`** y **`prd.md`**. Sin cambios de código.

### `docs/architecture.md`

- **§4 (tabla de datos)**: nueva fila de **`owner_binding`**: la cuenta de GitHub a la que está vinculado el login del dueño (una fila), con `github_id`, `github_login` (el login configurado bajo el que se vinculó) y `bound_at`.
- **§9 (seguridad)**:
  - Se actualiza **"Who may sign in"**: `decideSignIn()` decide a partir de la **cuenta de GitHub (id y login)**, el login del dueño configurado y la vinculación.
  - Nuevo punto **"The owner is a GitHub id, not a login"**: el primer login permitido escribe la vinculación; después, otra cuenta con el mismo login pero distinto id se rechaza como `owner_account_mismatch`; cambiar el dueño configurado revincula; el rename se sigue así; y la escritura es un compare-and-set.
  - Nuevo punto **"The rule runs at sign-in and on every request"**: al entrar se aplica en `validateUserInfo`; en cada petición `checkOwner()` relee la sesión, repite la regla y borra todas las sesiones si rechaza; el proxy protege todo salvo `/sign-in`, `/api/auth/*` y `/api/health`; `requireOwner()` es obligatorio también en acciones de servidor; el lint prohíbe `getSession` fuera de `auth.ts`.

### `prd.md`

- **Roles**: ya no "el primero en entrar es el owner"; el despliegue define `FACTORY_OWNER_GITHUB_LOGIN` y el primer login de esa cuenta lo vincula a su id, rechazando a otra cuenta que se quede con el login.
- **§5.1 paso 2**: iniciar sesión como el owner definido al desplegar.
- **§6.7**: el registro está cerrado salvo invitación, aparte del owner definido al desplegar.

## Traducción

Se actualizaron las mismas secciones en **`docs/architecture.es.md`** y **`prd.es.md`**.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **549 pasan, 64 omitidas, 0 fallan**.

## En simple

Se documentó lo que ya hace el código: **el dueño es un id de GitHub** guardado en `owner_binding`, y **cada petición vuelve a comprobar** que siga siendo el dueño. No se tocó código.
