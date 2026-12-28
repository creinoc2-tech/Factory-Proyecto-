# Cambio 29: retirar conexiones atascadas en las sondas de salud

Commit: `c52c3c20` — *fix(web): retire stalled connections in the health probes*.

## Problema

`checkHealth` solo tenía una carrera de **2 s** para dejar de esperar la respuesta HTTP. Si una consulta a Postgres se quedaba colgada en una conexión muda, esa conexión seguía ocupando su slot del pool; y un socket de Key Value que dejaba de responder seguía recibiendo `PING`s. La sonda daba error, pero los recursos quedaban atrapados.

## Solución

### `apps/web/src/services.ts`

- Nueva constante **`DRIVER_TIMEOUT_MS = 1_500`**: queda por debajo del límite externo de 2 s de `checkHealth`, para que el propio driver retire la conexión antes de que la sonda se rinda.
- **`pingDatabase(pool)`**: ejecuta `select 1` con **`query_timeout: DRIVER_TIMEOUT_MS`** en la consulta. `pg` respeta ese timeout por consulta y destruye el cliente atascado.
- **`createKeyValue(url)`**: factoría del cliente Redis con **`socketTimeout: DRIVER_TIMEOUT_MS`**, además de `maxRetriesPerRequest: 1`. Si el socket se queda callado, el cliente lo corta y fuerza reconexión. `keyValue()` ahora usa esta factoría.

### `apps/web/src/app/api/health/route.ts`

La comprobación de base de datos usa **`pingDatabase(db().pool)`** en lugar de `pool.query("select 1")` directo.

### `packages/testing`

- **`redis.ts`**: `redisServer()` levanta un Redis desechable en Docker (`redis:7.4-alpine`) para las pruebas, con limpieza automática al terminar el proceso.
- **`stall-proxy.ts`**: `stallProxy()` es un proxy TCP que puede **congelar las conexiones ya abiertas** sin cerrarlas (`stallOpenConnections()`), reproduciendo un par que deja de responder; las conexiones nuevas siguen funcionando.
- Se exportan ambos desde `packages/testing/src/index.ts`.

### Prueba nueva (`apps/web/src/services.test.ts`)

Con el proxy congelando conexiones ya establecidas:

- **Postgres**: con un pool de **1 solo slot**, tras congelar la conexión la sonda falla una vez y en la siguiente ya vuelve a estar `ok` (no se queda atrapado el slot).
- **Key Value**: tras congelar el socket, en un máximo de dos sondas vuelve a responder `ok` (el cliente descarta el socket y reconecta).

Se usa `describeDb`, así que se omiten si `SKIP_DB_TESTS=1`.

### Dependencias

`apps/web` añade como devDependencies `@factory/testing` y `@types/pg` (reflejado en `bun.lock`).

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → las pruebas de base de datos se omiten; las de `health` pasan.

## En simple

Antes, si Postgres o Redis dejaban de responder pero sin cerrar la conexión, la sonda de salud fallaba pero **dejaba la conexión colgada**. Ahora Postgres corta la consulta por timeout a los **1,5 s** (destruyendo el cliente) y Redis corta el socket para reconectar. Se añadieron un proxy de prueba que congela conexiones y pruebas que confirman que la salud se recupera.
