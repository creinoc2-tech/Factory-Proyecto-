# Spike 01: Investigación documental sobre los elementos no confirmados

Fecha: 2026-11-23. Método: documentación de Render, las definiciones de tipos de `@renderinc/sdk` 1.10.0 (`npm pack`), el código fuente de los adaptadores ACP en GitHub y documentación de proveedores. **Nada de esto se ha ejecutado todavía contra una cuenta de Render en vivo.** Las comprobaciones en vivo se enumeran al final.

Leyenda: ✅ confirmado por documentación, tipos o código fuente · 🟡 inferido · ❓ desconocido, requiere prueba en vivo

## R5: Bun en Render

| Servicio | Resultado |
|---|---|
| Web Service, Cron Job | ✅ Bun viene incluido en todos los runtimes nativos de Render (desde abril de 2024). Configura `runtime: node`, luego `bun install` / `bun run …`. Fija la versión con `BUN_VERSION`. [changelog](https://render.com/changelog/added-native-support-for-bun), [guía de Bun](https://bun.com/guides/deployment/render) |
| Servicio Workflow | ✅ El runtime es **solo `node` o `python`, sin Docker** ([especificación de Blueprint](https://render.com/docs/blueprint-spec)). 🟡 `bun` probablemente también está en la imagen de node (mismo runtime nativo), pero ninguna documentación lo dice. 🟡 `@renderinc/sdk` es CJS puro sin dependencias nativas (`fetch`, `eventsource`, `redis`). Las tareas se comunican con el runner mediante un socket Unix (`RENDER_SDK_SOCKET_PATH`). ❓ Ese socket bajo Bun |

**Decisión:** Bun para instalar, compilar, probar y desarrollo local en todas partes. Web y Cron arrancan con Bun. El servicio Workflow **compila a JS y arranca con `node`**, que es la ruta documentada. Lo cambiamos a Bun solo si la comprobación en vivo pasa.

## R6: API de Workflows

- ✅ Los Workflows se pueden declarar en Blueprints (`type: workflow`, `runtime: node`, `region` obligatorio, **sin campo `plan`**: los planes de cómputo se configuran por tarea en el código). Los Workflows se omiten en los entornos de vista previa. [changelog 2026-09-16](https://render.com/changelog/added-blueprint-support-for-render-workflows)
- ✅ Desde el Web Service:
  - `render.workflows.startTask("<workflow-slug>/<task>", args, { idempotencyKey })` inicia una ejecución sin esperar y devuelve `taskRunId`.
  - `runTask` inicia y espera.
  - También están disponibles: `getTaskRun`, `listTaskRuns`, `cancelTaskRun`, `taskRunEvents`.
- ✅ Una clave de idempotencia está acotada al servicio de workflow. Reutilizarla dentro de **24 h** devuelve la ejecución original, incluso si los datos de entrada difieren. No afecta a los reintentos, así que los efectos secundarios deben seguir siendo seguros de repetir (nuestro outbox).
- ✅ Estados de ejecución: pending, running, paused, suspended, sleeping, succeeded, failed, canceled.
- ✅ Dentro de una tarea, `ctx.run(task, …)` **siempre espera** el resultado. No hay fire-and-forget desde dentro de una tarea. 🟡 Alternativa: llamar a `new Render().workflows.startTask(...)` con `RENDER_API_KEY` desde dentro de la tarea. Eso es lo que `runTurn` necesita para encolar la siguiente tarea.
- ✅ Valores predeterminados: tiempo de espera de 2 h por intento (configurable de 30 s a 24 h), 3 reintentos con retroceso exponencial.

## R1: Exec de larga duración y reconexión

- ✅ `sandboxes.exec(id, command)` devuelve un **AsyncGenerator** de `{type:"output", stream, data}` / `{type:"exit", exit_code}` y se ejecuta mediante `bash -c`. **No hay id de ejecución ni API de reconexión.** Una salida distinta de cero no lanza una excepción.
- ✅ "Desconectar tu cliente no detiene un comando en ejecución dentro del sandbox."
- ✅ "Un sandbox se considera inactivo si no hay ninguna ejecución de comando ni transferencia de archivos en curso." Un exec retenido, por tanto, mantiene despierto el sandbox. Los procesos en segundo plano desacoplados, no.
- ❓ El exec no tiene una duración máxima documentada. Solo aplica el `timeoutSeconds` del sandbox (predeterminado 24 h).

**Efecto en el diseño:** nuestro diseño (el driver escribe primero `events.jsonl`, la tarea lo sigue y un reintento ejecuta `driver turn <n> --from <offset>`) coincide exactamente con lo que ofrece la plataforma. Un riesgo que probar en vivo: después de que una tarea de Workflow sufra un fallo, el exec huérfano sigue "en progreso", así que el sandbox permanece despierto hasta que termina el turno. Ese es el comportamiento que queremos.

## R2: Imágenes y snapshots

- ✅ Imágenes personalizadas: **imágenes OCI importadas desde un registro** (`images.import({ name, source: "ghcr.io/…", registryCredentials? })`), solo linux/amd64. Render no compila Dockerfiles. Publicamos una imagen pública `ghcr.io/<owner>/factory-base` (CLIs de harness, adaptadores ACP, driver, report-mcp, pstack, playbooks), y el onboarding la importa en el grupo de sandboxes del usuario.
- ✅ Snapshots: `snapshots.create({ sandboxId, kind: "filesystem" | "runtime", name, ttlSeconds })`.
  - La captura es asíncrona.
  - El TTL es de 30 días por defecto, se renueva en cada restauración, y `0` significa conservar para siempre.
  - Restaurar con `create({ snapshotId | snapshotName })`.
  - Los snapshots de runtime solo se restauran en el mismo plan y en el mismo grupo de sandboxes.
- ✅ Una restauración hereda la política de red y los tiempos de espera del origen a menos que se sobrescriban al crear.
- ❓ Tiempo de restauración: el blog dice "menos de un segundo" hasta el primer comando, y que restaurar es "aún más rápido". No medido.
- ✅ No existe API de suspensión ni reanudación. La suspensión es automática, y cualquier exec o transferencia de archivos reanuda el sandbox (dentro de 30 días).
- ✅ Límites de tasa: crear 100/min, exec 1000/min, snapshot 10/min.

**Snapshots en caliente:** usar `kind: "filesystem"` y `ttlSeconds: 0`, y eliminar nosotros mismos el snapshot anterior.

## R8: Política de red

- ✅ `allow-all` (predeterminada), `deny-all`, o `allow-list` con reglas `{ domain, protocol: "https" }`, hasta 100. Los comodines solo valen como la etiqueta más a la izquierda.
- ✅ **No hay forma de cambiar la política en un sandbox en ejecución** (ningún método del SDK, ninguna ruta PATCH). Se configura al crear o restaurar.
- ❓ wss a través de una lista de permitidos (solo importa para la terminal futura).

## Credenciales

- ✅ El SDK ya expone `sandboxes.credentials.create/get/list/update/delete`. Render inyecta estas credenciales en las solicitudes salientes que coinciden, de modo que el sandbox nunca ve el secreto. Esta es la función Credential Brokering, que está en **acceso anticipado (early access)**. Se deja fuera de la plantilla de inicio según la propuesta de Render, pero es una vía de actualización limpia: las claves API de los proveedores podrían dejar de vivir en el sandbox.

## R3: Los cuatro agentes sobre ACP

SDK cliente: **`@agentclientprotocol/sdk`**. Fíjalo y habla el protocolo **v1** (v2 está en vista previa).

| | Claude Code | Codex | Cursor | Grok Build |
|---|---|---|---|---|
| Punto de entrada ACP | `@agentclientprotocol/claude-agent-acp` (el paquete de Zed se renombró; incluye `claude`) | `@agentclientprotocol/codex-acp` (el repositorio de Zed está archivado; ahora se construye sobre Codex App Server) | `agent acp` | `grok agent --always-approve stdio` |
| Servidores MCP en `session/new` | ✅ stdio/http/sse, ruta absoluta de `command` | ✅ | 🟡 fijo según el personal de Cursor, con antecedentes de ser ignorado silenciosamente | 🟡 |
| Reanudar | ✅ `session/load` (reproduce el historial) | ✅ `session/load`, `session/resume` | ✅ `session/load` | ✅ `session/load`, almacenado en `~/.grok/sessions` |
| Cancelar | ✅ | ✅ | 🟡 | 🟡 |
| Modo sin solicitudes de permiso | ✅ `bypassPermissions`. **Si se ejecuta como root, vuelve silenciosamente al modo seguro a menos que se configure `IS_SANDBOX=1`** | ✅ `INITIAL_AGENT_MODE=agent-full-access` | 🟡 `--force`. La búsqueda web siempre pide permiso, así que el driver debe responder automáticamente a `request_permission` | ✅ `--always-approve` / `_meta.yoloMode` |
| Uso / costo | ✅ tokens + costo en USD (`usage_update`) | 🟡 solo tokens. Calculamos el costo nosotros | ❓ ninguno | ✅ tokens + `total_cost_usd` |
| Plugin de pstack | 🟡 mediante `_meta.claudeCode.options.plugins`, o instalándolo en `~/.claude` dentro de la imagen | n/a | n/a | n/a |

**Efecto en el diseño:**

- El driver siempre responde él mismo a `session/request_permission` (permitir dentro de `/workspace` y `/factory`). Nunca depende solo del indicador de bypass de un harness.
- Drena el historial reproducido después de `session/load`.
- El costo es "desconocido" para Cursor, y el panel lo indica.

## R4: Inicios de sesión de suscripción sin stdin

| Proveedor | Clave API | Inicio de sesión de suscripción | ¿Sin interfaz (headless)? |
|---|---|---|---|
| Anthropic (Claude Code) | `ANTHROPIC_API_KEY` | `claude setup-token` crea un `CLAUDE_CODE_OAUTH_TOKEN` válido por 1 año | ✅ El usuario lo ejecuta una vez en su propia máquina y pega el token. No hace falta flujo en el sandbox |
| OpenAI (Codex) | `CODEX_API_KEY` / `OPENAI_API_KEY` | `codex login --device-auth` crea `~/.codex/auth.json` (se renueva por sí mismo) | ✅ El código de dispositivo funciona en un sandbox. Es **beta y debe habilitarse en la configuración de seguridad de ChatGPT**. El archivo se puede copiar (la documentación dice que se use `scp`) |
| xAI (Grok) | `XAI_API_KEY` | `grok login --device-auth` crea `~/.grok/auth.json` | ✅ Código de dispositivo. Un token de sesión almacenado prevalece sobre la clave API |
| Cursor | `CURSOR_API_KEY` | `agent login` (navegador). El archivo de credenciales no está documentado | ❌ **Solo clave API** por ahora |

**Efecto en el diseño:** "Conectar cuenta" tiene dos tipos:

1. **Pegar un token**: Claude.
2. **Código de dispositivo en un sandbox de corta duración**: Codex y Grok. Guardar el `auth.json` resultante y volver a escribirlo después de cada trabajo, porque los tokens se renuevan.

Cursor solo ofrece una clave API. Actualizar el PRD §4.1 en consecuencia.

## Antecedentes: la propia plantilla `software-factory` de Render

[render-examples/software-factory](https://github.com/render-examples/software-factory) ([página de la plantilla](https://render.com/templates/software-factory)) ya existe:

- Un Web Service de puerta de enlace (gateway) verifica los webhooks de GitHub e inicia tareas de Workflow, usando los ids de entrega de GitHub como claves de idempotencia.
- El agente es un bucle mínimo personalizado (no un CLI) en un sandbox restaurado desde un snapshot del repositorio.
- Las credenciales de la GitHub App y todas las escrituras a GitHub permanecen en el host de Workflow. El sandbox recibe una credencial de clonación de solo lectura que se elimina antes de que se ejecute el agente, además de la clave de Anthropic.

Ejemplos relacionados: [sandcastle-workflows](https://github.com/render-examples/sandcastle-workflows) ejecuta el CLI real de Claude Code en un sandbox con una imagen importada de Node 24 y un token OAuth de Claude. [vibe-coding-app](https://github.com/render-examples/vibe-coding-app) separa el sandbox de compilación (solo npm) del sandbox de publicación (solo GitHub). [codebase-researcher](https://github.com/render-examples/codebase-researcher) tiene un cron por hora que reconstruye snapshots.

**Lo que valida:** nuestro modelo de seguridad (escrituras en el host, clonación de solo lectura en el sandbox) y el enfoque de un snapshot por repositorio son los patrones que usa el propio Render.

**Lo que V2 añade más allá de eso:**

- harnesses reales (cuatro, sobre ACP) en lugar de un bucle de juguete
- playbooks de pstack
- Linear y Slack
- la máquina de estados de trabajos, el outbox y la recuperación ante fallos
- merge cuando hay confianza, con reversión automática
- equipos y roles
- el panel de toma de control

## Aún pendiente de verificar en vivo (requiere una clave API de Render)

1. Bun como comando de inicio del Workflow, y el socket del SDK bajo Bun.
2. Matar una tarea de Workflow en medio de un exec. El comando huérfano sigue ejecutándose, el sandbox permanece despierto y el reintento sigue el registro desde su desplazamiento.
3. Importación de imagen de nuestra imagen base, compilación del snapshot del sistema de archivos y tiempo de restauración.
4. Cada harness: un turno real a través del driver con la lista de permitidos activada (encuentra hosts de egress faltantes).
5. Deduplicación con clave de idempotencia de `startTask`, y `cancelTaskRun` sobre una tarea en ejecución.
6. wss bajo una lista de permitidos (solo para la terminal futura).
