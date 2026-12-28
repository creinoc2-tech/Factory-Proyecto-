# Cambio 69: convertir URLs `file:` a rutas con `fileURLToPath`

Commit: `317e1582` — *fix(driver): turn file URLs into paths with fileURLToPath*.

## Qué se hizo

Se corrigió cómo el driver y sus pruebas convierten URLs `file:` en rutas del sistema: antes usaban `.pathname`, que en Windows deja rutas como `/C:/...` y además no decodifica espacios; ahora usan `fileURLToPath` de `node:url`. Se añadió una prueba que comprueba que el driver se construye y carga desde una ruta con espacio.

## Cambios principales

- **`packages/driver/scripts/build.ts`**: `PACKAGE` y `BUILD_SCRIPT` usan `fileURLToPath`.
- **`packages/driver/src/host.ts`**: la ruta por defecto de `loadDriverBundle` usa `fileURLToPath`.
- **`packages/driver/scripts/live-turn.ts`**: `FIXTURES` usa `fileURLToPath`.
- **`packages/driver/src/bin/core.test.ts`**, **`packages/driver/src/bin/fixtures/root.ts`** y **`packages/driver/src/host.test.ts`**: `FIXTURES`, `WRITER` y `CLAIMER` usan `fileURLToPath`.
- **`packages/driver/scripts/build.test.ts`** (nuevo): copia el paquete del driver a una carpeta temporal llamada `Factory V2` (con espacio), enlaza `node_modules`, ejecuta `build.ts`, comprueba que existen `dist/driver.mjs` y `dist/report-mcp.mjs` y que `loadDriverBundle()` devuelve el mismo `sha12` que imprimió la construcción.

## Traducción

El commit no añade comentarios ni JSDoc; no hubo conflictos con las traducciones.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **689 pasan, 83 omitidas, 18 fallan y 1 error**. Ahora las pruebas del driver sí encuentran sus archivos, llegan a ejecutarse y chocan con limitaciones de Windows, no con el bug de rutas:
  - `base snapshot` (CRLF en `render.yaml`) y `base.sh parses` (WSL roto), las de siempre;
  - `build.test.ts` no puede crear el enlace simbólico en Windows (`EPERM`);
  - las pruebas que usan `LocalSandboxApi` fallan con el `install`/`bash` vía WSL y al limpiar la carpeta temporal;
  - `claim`/`follow` no pueden identificar procesos en Windows (`identify` es de Linux/macOS) y los sockets de reporte no funcionan igual;
  - `core.test.ts` da `non_ascii` porque los fixtures se descargan con CRLF en Windows.
  - En Linux esas condiciones no ocurren y el commit está pensado justo para que las rutas funcionen en ambos sistemas.

## En simple

Se cambió `.pathname` por `fileURLToPath` para que las rutas de archivos funcionen también en Windows y con espacios, y se añadió una prueba que construye el driver desde una carpeta con espacio. En Windows ahora las pruebas del driver avanzan más, pero se topan con otras cosas propias de Windows (WSL, permisos de enlaces, procesos, CRLF); no es un fallo de la lógica del commit.
