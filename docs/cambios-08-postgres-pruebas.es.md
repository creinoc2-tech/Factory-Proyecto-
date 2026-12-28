# Cambio 8: Postgres 17 desechable para las pruebas

Este cambio añade herramientas para que las pruebas puedan usar una **base de datos Postgres 17 temporal**, aislada y desechable.

## 1. ¿Para qué sirve?

Las próximas partes de la fábrica van a usar Postgres (event log, jobs, etc.). Para probarlas sin tocar una base real, este commit crea un Postgres de prueba:

- Si existe la variable `TEST_DATABASE_URL`, usa ese servidor.
- Si no existe, levanta **un contenedor Docker `postgres:17` desechable** por proceso de prueba.

## 2. Archivo `packages/testing/src/postgres.ts`

### `SKIP_DB_TESTS` y `describeDb`

- `SKIP_DB_TESTS` es `true` solo si se define `SKIP_DB_TESTS=1`.
- `describeDb` es `describe` normal, o `describe.skip` cuando se piden saltar las pruebas de base de datos.
- Si no hay `TEST_DATABASE_URL` ni Docker funcionando, las pruebas de Postgres **fallan** (salvo que se ponga `SKIP_DB_TESTS=1`).

### `postgresServer()`

Devuelve la URL de administrador del servidor de pruebas:

- `TEST_DATABASE_URL` si está definida.
- Si no, arranca un contenedor Docker de Postgres 17 con contraseña aleatoria, puerto libre del host y una etiqueta; espera hasta 60 segundos a que acepte conexiones.

Incluye un **recolector separado** que borra el contenedor cuando termina el proceso de prueba, incluso si el proceso se cae (porque `bun test` no emite un evento de salida).

### `freshDatabase({ setup })`

Crea una **base de datos nueva y vacía** en el servidor de pruebas:

- Nombre único (`sf_test_...`).
- Ejecuta `setup(url)` si se pasa (por ejemplo, para aplicar migraciones).
- Si `setup` falla, borra la base creada y relanza el error.
- Devuelve `{ url, drop }`: la URL de la base y una función para eliminarla (`drop database ... with (force)`).

## 3. Pruebas (`postgres.test.ts`)

Comprueban que:

- El servidor es Postgres 17.
- Cada llamada a `freshDatabase` recibe su propia base, con lo que haya hecho su `setup`.
- `drop()` elimina la base de datos.

## 4. Cómo ejecutar

```bash
# Con Docker funcionando o TEST_DATABASE_URL definida:
bun test

# Para saltar las pruebas de Postgres:
SKIP_DB_TESTS=1 bun test
```

## En simple

Para probar la parte de base de datos sin usar una base real, este cambio levanta un **Postgres 17 temporal en Docker** (o usa uno indicado en `TEST_DATABASE_URL`), crea una base nueva para cada prueba, ejecuta lo necesario (como migraciones) y la borra al terminar.
