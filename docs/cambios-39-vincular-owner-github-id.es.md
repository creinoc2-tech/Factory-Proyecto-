# Cambio 39: vincular el login del dueño al id de GitHub

Commit: `0750d784` — *feat: bind the owner login to the owner's GitHub id*.

## Problema

En GitHub, un **login** se puede liberar y reasignar a una cuenta distinta. Si el dueño solo se identificara por el login, otra persona podría quedarse con ese nombre y entrar como dueño. **El login solo no es identidad.**

## Solución

En el **primer inicio de sesión** bajo el login configurado del dueño se guarda en `owner_binding` el **id numérico** de esa cuenta de GitHub. En inicios posteriores bajo ese mismo login, la cuenta debe traer **el mismo id**; si no, se rechaza con **`owner_account_mismatch`**.

- Si el operador **cambia** `FACTORY_OWNER_GITHUB_LOGIN`, se **revuelve a vincular**: así se sigue un rename del dueño en GitHub.
- La vinculación es un **compare-and-set**, así que si dos cuentas compiten a la vez, la que pierde lee la ganadora y vuelve a decidir.

## `packages/core/src/sign-in.ts`

- Nuevos tipos:
  - **`GitHubAccount`**: `{ id, login }` (el id de GitHub como texto; nunca se reasigna).
  - **`OwnerBinding`**: `{ githubId, githubLogin }`.
- **`SignInRefusal`** añade `{ reason: "owner_account_mismatch"; githubLogin; setting }`.
- **`SignInDecision`** añade `{ kind: "bind"; role; binding }`.
- **`SignInInput`** pasa a `{ account, ownerLogin, binding }` (antes solo `githubLogin` y `ownerLogin`).
- **`decideSignIn`** decide en este orden:
  1. Sin dueño configurado → `owner_not_configured`.
  2. El login de la cuenta no coincide (sin mayúsculas) → `not_invited`.
  3. No hay vinculación o se hizo bajo otro login → `bind` (con la cuenta actual).
  4. La vinculación tiene el **mismo id** → `allow` como dueño.
  5. Mismo login pero **otro id** → `owner_account_mismatch`.
- **`describeRefusal`** explica el nuevo rechazo: el login ahora pertenece a otra cuenta y, si el dueño se renombró, hay que actualizar el setting.

## `apps/web/src/auth.ts`

- **`BIND_ATTEMPTS = 3`** y **`OwnerDecision`** (la decisión sin `bind`).
- **`authorizeOwner(database, ownerLogin, account)`**:
  - lee la fila de `owner_binding`;
  - llama a `decideSignIn`;
  - si la decisión no es `bind`, la devuelve;
  - si es `bind`, intenta escribirla con `replaceBinding`: si gana, `allow`; si pierde, repite (máx. 3) y, si se agota, lanza error.
- **`replaceBinding(database, current, next)`**: `insert … onConflictDoUpdate` sobre `singleton`, con `setWhere` que exige que la fila siga teniendo la vinculación leída (`false` si no había fila). Devuelve si escribió alguna.
- **`githubAccount(profile)`**: saca `id` (número o texto → texto) y `login` del perfil de GitHub; si faltan, `null`.
- **`validateUserInfo`** ahora es `async`: usa `authorizeOwner` y registra también el `githubId` en el aviso de rechazo.

## `apps/web/src/app/sign-in/error/page.tsx`

- Nueva entrada **`owner_account_mismatch`**: título *"Owner account changed"* y el texto de `describeRefusal`.

## Pruebas

### `packages/core/src/sign-in.test.ts`

- Sin dueño (o vacío) se rechaza todo, incluso login vacío.
- Logins que no son el dueño → `not_invited`, con o sin vinculación.
- El primer login del dueño → `bind`.
- Cambiar el dueño configurado → `bind` con el nuevo id.
- Rename seguido por el operador → `bind` con el mismo id y nuevo login.
- La cuenta ya vinculada → `allow`.
- Comparación sin mayúsculas entre login de la cuenta, dueño configurado y login vinculado.
- Otra cuenta con el login del dueño → `owner_account_mismatch`.
- `describeRefusal` del nuevo rechazo menciona el login y el setting.

### `apps/web/src/auth.test.ts`

- `fakeGitHub` ahora recibe un perfil (`OCTOCAT`, `HUBOT`) en vez de un nombre.
- Nuevas pruebas con base de datos:
  - el primer login del dueño **crea la vinculación** con su id;
  - una cuenta que se queda con el login liberado es rechazada, **sin usuario ni sesión nueva**;
  - el dueño renombrado es rechazado hasta que el operador sigue el cambio, y mantiene el **mismo id** vinculado;
  - **carrera**: una transacción rival inserta la vinculación y la otra cuenta pierde, lee la ganadora y es rechazada.
- `afterEach` limpia también `owner_binding`.

## Traducción

Se tradujeron al español los JSDoc nuevos de `sign-in.ts` (`GitHubAccount`, `OwnerBinding`, `decideSignIn`) y de `auth.ts` (`authorizeOwner`, `replaceBinding`), resolviendo los conflictos con las traducciones anteriores.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **538 pasan, 57 omitidas, 0 fallan**.
- Con el Postgres local: `bun test packages/core/src/sign-in.test.ts apps/web/src/auth.test.ts` → **34 pasan, 0 fallan** (incluye las pruebas de vinculación, suplantación, rename y carrera).

## En simple

Ya no basta con llamarse `octocat`: la **primera** vez que entra el dueño se guarda el **id** de su cuenta de GitHub. Después, si alguien logra el login `octocat` pero es otra cuenta, se le rechaza (`owner_account_mismatch`). Si el dueño se renombra, el operador cambia el login configurado y se vuelve a vincular conservando el mismo id.
