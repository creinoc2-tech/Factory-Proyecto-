# Cambio 48: construir la instantánea base con un script de provisión fijado

Commit: `84c7c004` — *feat(sandbox): base snapshot pipeline from a pinned provision script*.

## Qué se hizo

Se añadió el **script de provisión** de la imagen base y el **pipeline `buildBaseSnapshot`** que crea la instantánea base en Render.

### `packages/sandbox/provision/base.sh`

- Instala sobre la imagen por defecto de Render:
  - **Bun 1.4.5**;
  - **`@agentclientprotocol/claude-agent-acp` 0.110.1** (global);
  - **`@agentclientprotocol/sdk` 2.9.1** en `/opt/factory`.
- Instala `git` si falta (por apt, cambiando las fuentes a HTTPS porque la salida de red solo permite HTTPS).
- Crea el usuario sin privilegios **`runner`**, `/workspace` (escribible por `runner`) y `/opt/factory` (solo lectura para `runner`).
- Dos modos:
  - `install`: hace la instalación como root.
  - `verify`: comprueba que están `node`, `npm`, `git`, `bun`, `claude-agent-acp`, `runuser`; que la versión de Node es ≥ 22; que Bun y los paquetes están **en su versión fijada**; y que `runner` existe, no es root, puede escribir `/workspace` y leer `/opt/factory` y ejecutar bun. Imprime las versiones en JSON.
- El **sha256 del script** es el `provisionHash`.

### `packages/sandbox/src/base-snapshot.ts`

- Constantes `FACTORY_DIR = /opt/factory`, `BASE_SCRIPT_PATH = /opt/factory/base.sh` y **`BUILDER_EGRESS`**: allow-list de red durante la instalación (`registry.npmjs.org`, `github.com`, `codeload.github.com`, `objects.githubusercontent.com`, `deb.debian.org`).
- **`provision(script)`** calcula el hash sha256; **`baseProvision()`** lee el `base.sh` del paquete.
- **`ToolVersions`**: esquema Zod con las versiones verificadas (`node`, `bun`, `git`, `claudeAgentAcp`, `acpSdk`, `runnerUid`).
- **`verifyBase(sandboxes, id)`**: ejecuta `base.sh verify` en el sandbox y analiza el JSON de su última línea.
- **`BaseSnapshotStore`**: interfaz que implementa `baseSnapshotStore` de `@factory/db`.
- **`buildBaseSnapshot(deps)`**:
  1. Si ya hay una instantánea `ready` para ese hash, la devuelve **sin crear sandbox** (`outcome: "existing"`).
  2. Si no, **reserva la fila** de construcción.
  3. Crea el sandbox constructor **con el nombre igual al id de la construcción** (`base_…`), imagen base, `BUILDER_EGRESS` y timeout de 1 hora.
  4. Guarda el id del sandbox **en cuanto `create` responde** (si el proceso muere, la fila permite encontrarlo).
  5. Espera a que esté `running`, crea `/opt/factory`, sube `base.sh`, ejecuta `install` (timeout 20 min) y `verify`.
  6. Captura una **instantánea de sistema de archivos** llamada `factory-base-<hash parcial>` con `ttlSeconds: 0` (nunca caduca) y marca la construcción `ready`.
  7. Si algo falla, marca la construcción `failed` con el error y relanza el error.
  8. **Siempre** (en `finally`) **termina el sandbox constructor**, salvo que `create` no llegara a devolver id.
- Resultado: `{ outcome: "built", snapshot, sandboxId, versions }` o `{ outcome: "existing", snapshot }`.

### `index.ts`

- Reexporta `base-snapshot`.

## Pruebas (`packages/sandbox/src/base-snapshot.test.ts`)

- `base.sh` pasa `bash -n`, y su sha256 coincide con `baseProvision().hash`; cambiar el script cambia el hash.
- Con base de datos y el falso de sandbox:
  - una construcción pasa de `building` a `ready`, provisiona con la allow-list del constructor, guarda el id del sandbox, captura la instantánea con `ttlSeconds: 0` y termina el constructor;
  - si `install` falla, la fila queda `failed` con el error, **no captura instantánea** y termina el constructor;
  - si el proceso se cuelga justo tras `create`, la fila queda `building` con el id del sandbox;
  - si ya hay una instantánea `ready` para ese hash, se reutiliza sin crear sandbox; si el script cambia, se construye otra.

## Traducción

Se tradujeron al español los comentarios nuevos de `base.sh` y los JSDoc de `base-snapshot.ts`.

## Comprobación

- `bun run typecheck` → sin errores.
- `bun run lint` → sin errores.
- `bun test apps/web packages --timeout 30000` con `SKIP_DB_TESTS=1` → **560 pasan, 76 omitidas, 1 falla**: falla `base.sh parses, and its sha256 is the provision hash` porque en Windows `bash` resuelve al WSL roto (el mismo problema conocido de `spawnSync("bash", …)`). Validado a mano con Git Bash: `bash -n packages/sandbox/provision/base.sh` → salida 0; y `baseProvision().hash` coincide con el sha256 del archivo. Las pruebas con base de datos quedan omitidas (el Postgres temporal local no estaba corriendo).

## En simple

Ya está el **script que prepara la imagen base** (Bun, el agente claude-agent-acp y el SDK fijados en versiones exactas) y el **pipeline que construye la instantánea base**: si ya existe una lista para ese script la usa; si no, crea un sandbox constructor, instala, verifica, guarda una instantánea que no caduca y siempre cierra el constructor. Si falla, queda registrado el error.
