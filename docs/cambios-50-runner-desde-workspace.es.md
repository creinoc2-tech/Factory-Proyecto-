# Cambio 50: ejecutar las comprobaciones de `runner` desde `/workspace`

Commit: `27757d4d` — *fix(sandbox): run base.sh runner checks from /workspace*.

## Qué se hizo

Se corrigió **`packages/sandbox/provision/base.sh`** para que las comprobaciones del usuario `runner` durante `verify` se ejecuten desde `/workspace`.

### El problema

- `runuser -u runner -- ...` **conserva el directorio de trabajo de root** (`/root`).
- Al arrancar desde ahí, `node` intenta leer el `package.json` más cercano (`/root/package.json`) y falla con `ERR_INVALID_PACKAGE_CONFIG`.
- Por eso la primera construcción real en Render falló en el paso `verify`.

### El arreglo

- Se añadió la función **`as_runner`**:
  ```bash
  as_runner() { (cd "$WORKSPACE_DIR" && runuser -u "$RUNNER" -- "$@"); }
  ```
  Cambia a `/workspace` y luego ejecuta el comando como `runner`.
- En `verify`, las cuatro comprobaciones de `runner` ahora usan `as_runner`:
  - que `/workspace` sea escribible;
  - que `/opt/factory` **no** sea escribible;
  - que `runner` pueda ejecutar `bun --version`;
  - que `runner` pueda leer el `package.json` de `@agentclientprotocol/sdk`.

### Dato de la ejecución real

La primera construcción en vivo falló en `verify`, y eso confirmó que el camino de error también funciona: la construcción quedó fallida y su sandbox constructor fue terminado.

## Traducción

Se tradujo al español el comentario nuevo de `as_runner` en `base.sh`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages apps/workflows --timeout 30000` con `SKIP_DB_TESTS=1` → **561 pasan, 76 omitidas, 2 fallan**: las mismas 2 fallas ambientales de Windows (WSL roto para `bash` y CRLF en `render.yaml`), no por esta lógica.
- Validación manual con Git Bash: `bash -n packages/sandbox/provision/base.sh` → salida 0; `baseProvision().hash` coincide con el sha256 del archivo (`a18d98de…`).

## En simple

Al ejecutar comandos como el usuario `runner`, el proceso se quedaba parado en la carpeta de root, donde `node` no podía leer su configuración. Ahora, antes de ejecutar como `runner`, se entra en `/workspace` y desde ahí se hacen las comprobaciones. Así `verify` pasa correctamente.
