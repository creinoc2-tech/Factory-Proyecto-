# Software Factory V2: Arquitectura

Documento complementario de [prd.md](../prd.md). Este documento explica cómo se construye V2. La elección de librerías está en [tech-stack.md](tech-stack.md), y la reutilización de V1 está en [v1-port-map.md](archive/v1-port-map.md).

## 1. Restricciones de la plataforma que dan forma al diseño

De la documentación de Sandboxes y Workflows de Render (beta pública, revisada el 2026-11-23):

| Restricción | Consecuencia |
|---|---|
| Los Sandboxes no aceptan **ninguna conexión entrante** (sin puertos, URLs, SSH ni túneles) | Nada se conecta hacia un sandbox. Todo el control pasa por `exec` y la API de transferencia de archivos, iniciados por nuestros servicios |
| `exec` emite stdout/stderr en streaming y un código de salida. **No hay stdin ni PTY** | El agente no puede ser controlado por stdio desde fuera. Un **driver** dentro del sandbox es dueño del stdio del agente (§6) |
| Un comando sigue ejecutándose cuando el cliente de `exec` se desconecta, y mantiene despierto el sandbox más allá de su tiempo límite de inactividad (medido: [spike 02](archive/spikes/02-live-results.md)) | Una tarea de Workflow que falló puede volver a engancharse a un turno en ejecución siguiendo su archivo de log |
| Los procesos en segundo plano no mantienen despierto un sandbox. La suspensión los congela y se reanudan en el siguiente `exec` (medido) | El driver corre separado, y la tarea de Workflow mantiene un `exec` de `follow` sobre su log en segmentos de 10 minutos, que mantiene despierto el sandbox mientras corre el turno |
| Auto-suspensión cuando está inactivo (15 min por defecto). Los archivos sobreviven. Reanudable durante 30 días | Los trabajos en espera no cuestan nada. El estado de sesión en disco sobrevive |
| Snapshots de runtime y de sistema de archivos | Imagen precalentada por repo = un snapshot de sistema de archivos, restaurado por trabajo |
| Lista de permitidos de salida (≤ 100 hosts, solo HTTPS cuando se configura) | Todo host que necesite un harness o una receta debe estar listado |
| Tareas de Workflow: hasta 24 h por intento, reintentos automáticos, **sin primitiva de pausa ni de señal**. Un intento con `SIGKILL` se reintenta unos 4 s después; una ejecución cancelada no; un despliegue deja un intento en ejecución con su código antiguo hasta el final (medido, paso 5) | Una ejecución de Workflow por turno de agente. "Esperar a una persona" es la ausencia de una ejecución, no una ejecución que se bloquea. `reviveTurn` inicia la siguiente generación de ejecución para un turno cuya ejecución ya no existe |
| Las variables de entorno de un sandbox son legibles por cualquier código dentro de él | Solo entran credenciales de modelo y los secretos propios de los checks del repo. El acceso de escritura a GitHub y la base de datos nunca entran |

## 2. Componentes

```
                ┌───────────────────────── Render ─────────────────────────────┐
 GitHub ──┐     │                                                              │
 Linear ──┼─▶ Web Service (Next.js)  ── trigger runs ──▶  Workflow service     │
 Slack  ──┘     │  dashboard, API, webhooks,               pipeline tasks       │
 Browser ◀─SSE──│  SSE, auth                                    │               │
                │      │      ▲                                 │ exec / files  │
                │      ▼      │ pub/sub                         ▼               │
                │  Postgres  Key Value                  Sandbox (one per job)  │
                │      ▲                                  driver ⇄ agent (ACP) │
                │      └─────── Cron Job (reconcile every minute)              │
                └──────────────────────────────────────────────────────────────┘
```

| Componente | Tipo en Render | Responsabilidades |
|---|---|---|
| **web** | Web Service (siempre activo) | UI del panel; REST/server actions; receptores de webhooks (GitHub App, Linear, Slack); feed en vivo por SSE; Better Auth; disparar ejecuciones de Workflow; leer el sandbox en vivo para las pestañas Diff, Files y Command |
| **workflows** | Workflow service | Toda tarea del pipeline: onboarding, builds de snapshot, turnos de agente, el ciclo del PR, merges, reverts, write-backs, detenciones |
| **reconcile** | Cron Job (cada minuto) | Sondeo de respaldo para las fuentes; watchdog; barrido de sandboxes que ningún trabajo posee; timeouts de la vigilancia posterior al merge; reintento de entradas del outbox que ya vencieron |
| **db** | Render Postgres | Todo el estado duradero (§4) |
| **kv** | Render Key Value | Pub/sub para eventos en vivo; leases cortos (driver de toma de control, bloqueo por trabajo); contadores de rate limit |
| **sandbox** | Render Sandbox | Uno por intento de trabajo, más otros de vida corta para onboarding, builds de snapshot y logins de suscripción |

La regla de V1 sigue vigente: **un solo componente escribe hacia el mundo exterior.** Las escrituras a GitHub (push, PR, merge, revert, comentarios) y los write-backs a las fuentes ocurren solo en tareas de Workflow, a través del outbox (§5.4). El servicio web registra la intención e inicia ejecuciones. Nunca hace merge ni push por sí mismo.

## 3. Estructura del monorepo

```
apps/
  web/            Next.js dashboard + API + webhooks
  workflows/      Render Workflow service: task definitions
  reconcile/      Cron entrypoint (thin; calls packages/core)
packages/
  core/           Pure domain: stages, transitions, merge decision, recipe, assessment, ids, schemas
  db/             Drizzle schema, migrations, queries
  sources/        SourceAdapter + dashboard, github, linear, slack
  harness/        Harness registry: per-harness ACP launch config, auth materialization, allowlist hosts
  sandbox/        Render Sandbox client wrapper: lease, exec, files, snapshot, network policy
  driver/         Driver dentro del sandbox y el servidor MCP de reportes (dos bundles, subidos por turno), más DriverHost para el lado Workflow
  github/         GitHub App client: tokens, push-from-bundle, PRs, checks, merge, revert
  events/         Especificaciones de eventos (cada una etiquetada con su tipo de stream), el registro y el códec de líneas del driver
  testing/        Fakes for GitHub, Linear, Slack, Sandbox, ACP agent; fixtures
playbooks/        factory.md, onboarding.md (extend pstack)
render.yaml
```

`core` no importa nada de los demás paquetes y no tiene efectos secundarios. Todo lo que tiene efectos secundarios recibe sus dependencias como argumentos, de modo que los fakes de `testing/` pueden sustituirlas (el patrón `*-deps.ts` de V1).

## 4. Modelo de datos

Solo las tablas principales. El detalle a nivel de columna vive en `packages/db/schema.ts`. Los ids son texto, y se usan ids con prefijo (`job_…`, `run_…`) siempre que no exista una clave natural.

| Tabla | Propósito | Columnas clave |
|---|---|---|
| `users`, `sessions`, `accounts`, `verifications`, `passkeys` | Better Auth | El esquema propio de Better Auth, más `github_login` y `role` (`owner` o `member`) |
| `owner_binding` | La cuenta de GitHub a la que está vinculado el login del dueño (una fila) | `github_id`, `github_login` (el login configurado bajo el que se vinculó), `bound_at` |
| `invites` | Invitaciones de miembros | `github_login` o `email`, `role`, `expires_at`, `accepted_by` |
| `repos` | Repos en los que trabaja la factory | `full_name`, `default_branch`, `enabled`, `autonomy` (`off`, `trial` o `auto`, por defecto `auto`), `require_bugbot`, `default_harness`, `default_model`, `onboarding_state`, `recipe_hash`, `warm_snapshot_id`, `snapshot_state` |
| `base_snapshots` | Una fila por cada construcción de instantánea base | `id` (`base_<uuid>`, también el nombre del sandbox constructor), `provision_hash`, `status` (`building`, `ready`, `failed`, o `gone` cuando Render ya no tiene la instantánea), `sandbox_id`, `sandbox_group_id`, `snapshot_id`, `error`, `started_at`, `finished_at`, `retired_at`. La instantánea base actual es la fila `ready` más reciente para el hash del script incluido en el grupo de sandboxes donde corren los sandboxes de los trabajos, porque Render solo restaura una instantánea dentro de su propio grupo |
| `repo_secrets` | Secretos que necesitan los checks de la receta | `repo`, `name`, `ciphertext` |
| `connections` | Credenciales de proveedores | `provider` (`anthropic`, `openai`, `cursor`, `xai`), `kind` (`api_key` o `subscription`), `label`, `ciphertext`, `max_parallel`, `status`, `last_verified_at` |
| `connection_leases` | Un trabajo en ejecución por login de suscripción | `connection_id` (parte de la pk), `slot`, `job_id` |
| `jobs` | Uno por ticket (forma de V1) | `id` = `source:external_id`, `key`, `source`, `title`, `description`, `repo`, `writeback`, `source_state`, `stage`, `stage_at`, `stage_event_id`, `attempt`, `harness`, `model`, `connection_id`, `question`, `pr_url`, `pr_head`, `merge_assessment`, `merge_decision`, `takeover_by`, `takeover_at`, `stop`, `archived_at` |
| `attempts` | Uno por intento de un trabajo | `job_id`, `n`, `branch`, `sandbox_id`, `session_id`, `previous_failure`, `note`, `started_at`, `ended_at`, `outcome` |
| `turns` | Uno por turno de agente | `id`, `attempt_id`, `n`, `kind` (`start`, `answer`, `steer`, `ci_fix`, `conflict`, `changes`, `nudge`, `handback`), `input` (mensaje), `state` (`pending`, `running`, `done`, `cancelled`, `failed`), `run_id`, `generation`, `deadline`, `session_id`, `session_cost_usd`, `outcome`, `last_seq`, `cost_usd`. No hay offset de log: el cursor es la cabeza del stream `turn:<id>` |
| `events` | Log de eventos de solo agregado, por trabajo | `id` (determinista), `job_id`, `turn_id`, `at`, `type`, `payload`. Único sobre `id`, así que los duplicados se omiten |
| `inbox_items` | Lo que necesita a una persona | `job_id`, `kind`, `state`, `resolved_by`, `resolved_at` |
| `outbox` | Escrituras externas pendientes | `id` (determinista), `target` (`github`, `linear` o `slack`), `op`, `payload`, `state`, `attempts`, `next_at`, `result` |
| `webhook_deliveries` | Deduplicación y auditoría | `source`, `delivery_id` (único), `received_at`, `verdict` |
| `merges` | Merges que hizo la factory, y la vigilancia posterior al merge | La forma de `factoryMerge` de V1 más `watch_state` |
| `activity_log` | Cada acción humana | `user_id`, `action`, `target`, `detail`, `at` |
| `settings` | Valores por defecto del espacio de trabajo | valores por defecto de harness/modelo/límites, configuración de notificaciones, configuración de fuentes |

**Log de eventos (adoptado de la plantilla de Render, `app/db/store.ts`):** `events` es de solo agregado y está organizado en streams (`job:<id>`, `attempt:<id>`, `turn:<id>`, `delivery:<source>:<id>`). Cada agregado toma la siguiente versión del stream y puede exigir un `expectedVersion`. Un `VersionConflict` significa que alguien más actuó primero. Tablas como `jobs`, `turns` e `inbox_items` son **proyecciones**, actualizadas en la misma transacción que el agregado, y `bun run db:rebuild` las recrea reproduciendo el log. La propiedad de un intento de trabajo está cercada por la versión de su stream, de modo que dos ejecuciones de Workflow nunca pueden conducirlo ambas.

**La única invariante:** `jobs.stage` cambia solo a través de `decideStage()` en `core` (las `STAGE_TRANSITIONS` de V1, más una causa `ci_failed` para el bucle de corrección de CI; takeover es un flag en el trabajo, no un movimiento de etapa, ver §5.5). Cada cambio se aplica en la misma transacción que inserta su fila en `events`. Quien llama ejecuta `decideStage()` y añade `job.stage_changed` solo si es `apply`; la proyección `jobs` aplica ese evento como un hecho y nunca vuelve a decidir, así una reproducción produce las mismas filas.

## 5. Ciclo de vida de un trabajo

### 5.1 Tareas de Workflow

Las tareas son pequeñas, de un solo propósito y seguras de reintentar. Cada una empieza cargando el trabajo y comprobando que el trabajo todavía haga falta, así que un reintento o un disparo duplicado no hace nada.

| Tarea | Disparada por | Hace |
|---|---|---|
| `claimJob(draft)` (una función de `packages/db`, no una tarea) | webhook, formulario del panel, sondeo de reconcile | Insert-or-ignore del trabajo, crea el intento 1 y su primer turno, con cada id derivado del draft. Quien llama ejecuta luego `dispatchTurn`, que inicia `runTurn` bajo la clave `runTurn:<turn>:<generation>`. `announceClaim` a través del outbox viene después |
| `attachSandbox` y `prepareWorkspace` (pasos de `runTurn`, no tareas) | `runTurn` | Registra el nombre determinista del sandbox del intento **antes** de crearlo, para que una caída nunca deje uno que no podamos encontrar: la siguiente ejecución lista por nombre y lo adopta. Crea desde la instantánea base (más adelante la instantánea precalentada del repo) con la allow-list del trabajo. Cuando dos ejecuciones crean uno, el `sandbox.attached` cercado elige al ganador y el perdedor termina el suyo. Luego instala el driver y prepara el checkout |
| `runTurn(turnId)` | claim, answer, steer, fallo de CI, conflicto, review, nudge, handback | Ver §5.2 |
| `reviveTurn(turnId)` | el botón Resume de la página del trabajo (paso 6), a mano, más adelante el cron de reconcile | Si el turno no es terminal y su última ejecución ya no existe (fallida o cancelada), despacha la siguiente generación. Seguro de llamar en cualquier momento |
| `smokeTurn`, `auditTurn` | comprobaciones en vivo | Reclama un trabajo del panel para un prompt y lo despacha; compara el log del sandbox de un turno con su stream y sus hechos |
| `openPr(attemptId, request)` | el evento de la herramienta `request_pr` del agente | Recoge un árbol de candidatos acotado desde el sandbox (`collect-changes.sh`), lo escribe con la API de Git Data sobre la rama determinista (negándose a sobrescribir commits humanos), abre o actualiza el PR, registra `pr_url` y `pr_head`. Adoptado de la plantilla de Render |
| `prLoop(jobId)` | PR abierto o actualizado, eventos de check, eventos de review | Calcula la decisión de merge (`core`). O hace merge, o lo pasa a una persona (Inbox), o encola un turno `ci_fix`/`conflict`/`changes`, o espera el siguiente evento |
| `merge(jobId, via)` | `prLoop` (auto) o una aprobación humana | Vuelve a comprobar los límites duros en el head actual, hace merge, registra en `merges`, inicia la vigilancia posterior al merge |
| `postMergeWatch(mergeId)` | merge, eventos de check sobre main | Verde: terminado. Rojo: revert a través de un PR o un revert directo, y añade un ítem al Inbox si eso falla |
| `stopJob(jobId, reason)` | etiqueta eliminada, issue cancelado, botón Stop | Cancela el turno en ejecución (§6.4), confirma que el driver salió, liquida el trabajo, hace write-back |
| `finishJob(jobId)` | merged, closed, failed | Borra el sandbox, o lo conserva 3 días si falló. Libera los leases. Hace write-back. Archiva más tarde |
| `onboardRepo(repo)` | Add repository | PR de receta si hace falta, luego pide los secretos, luego `buildSnapshot` |
| `buildBaseSnapshot()` | deploy, o a mano después de que cambie `packages/sandbox/provision/base.sh` | Resuelve el grupo de sandboxes objetivo (`RENDER_SANDBOX_GROUP_ID`, o el grupo por defecto del workspace). Devuelve la fila `ready` de `base_snapshots` para el sha256 del script en ese grupo si Render sigue reportando su instantánea como `available`. Una instantánea para la que Render responde 404, o que reporta como `failed`, hace que su fila se retire como `gone` y la construcción siga. Cualquier otro error de la API hace fallar la tarea y deja la fila `ready`. Si no, escribe una fila `building`, crea un sandbox constructor con su nombre en el grupo objetivo bajo la allow-list de instalación (npm, GitHub, Debian), guarda su id en cuanto `create` devuelve, ejecuta `base.sh install` y `base.sh verify` (Bun fijado, `claude-agent-acp`, SDK ACP, usuario `runner`, `/workspace`, `/opt/factory`), captura una instantánea del sistema de archivos que nunca caduca, marca la fila `ready` o `failed`, y termina el constructor en cualquier caso |
| `buildSnapshot(repo)` | onboarding, cambio de receta o de lockfile sobre main | Sandbox desde la instantánea base, clone, ejecuta el setup y los checks de la receta, snapshot del sistema de archivos, cambia `warm_snapshot_id`, borra el snapshot anterior |
| `connectLogin(connectionId)` | Connections → Connect account | Un sandbox de vida corta ejecuta el login del proveedor, el código de dispositivo llega al navegador, y los archivos de credenciales resultantes se guardan cifrados (§8) |
| `flushOutbox()` | tras cualquier inserción en el outbox, y en reconcile | Ejecuta las entradas del outbox que ya vencieron; cada una es segura de ejecutar dos veces porque está indexada por su id |

### 5.2 Un turno de agente

```
runTurn(turnId)                       bucle: carga los hechos, nextTurnStep (puro, core), haz un paso, registra un hecho
  reserve_sandbox    sandbox.reserved { name }                      antes de crear
  attach_sandbox     adopta por nombre o crea; sandbox.attached { sandbox_id }
  prepare_workspace  instala el driver; checkout scratch o clonado; workspace.prepared { base_sha }
  start_turn         sube input.json; turn.started { deadline = now + 3 h }
  follow             exec: driver start <turn>   (idempotente: un driver separado por turno, para siempre, reclamado con link(2))
                     exec: driver follow <turn> --after <stream head> --max-ms 600000, en segmentos de 10 minutos
                     cada línea seq → turn:<id> en la versión seq, clave turn:<id>#<seq>, agrupadas por transacción,
                     con los efectos de etapa de las filas insertadas (stage report → moveStage → decideStage, al tiempo de BD de la fila)
  end_turn           turn.ended { outcome, last_seq, cost_usd }; un resultado fallido mueve el trabajo a failed (turn_failed)
  dispatch_pr        un turno done: inicia la tarea openPr bajo la clave openPr:<turn>, luego pr.dispatched
  finished           return
```

El driver corre separado y escribe cada evento como una línea numerada de `/opt/factory/turns/<turn>/events.jsonl`; `follow` es un visor aparte y puro. El archivo de log es la fuente de verdad, y `exec` es solo una forma de observarlo. Eso es lo que hace barato y exacto volver a engancharse tras una caída (medido en la comprobación en vivo del paso 4: un follow abortado y un reenganche desde el último seq impreso dieron seq 1..N sin huecos ni duplicados). La cabeza del stream del turno es el único cursor, así que un run reintentado, revivido o zombi reanuda desde la base de datos, nunca desde el sandbox. El paso 5 lo midió en Render: un run con `SIGKILL` justo después de confirmar el seq 20 se reintentó y reanudó desde la cabeza 20, un run cancelado se revivió desde la cabeza 8, y en ambos el stream igualó al log línea por línea ([spike 02, S6](archive/spikes/02-live-results.md)).

### 5.3 Espera, respuestas y steering

- **Espera:** el agente llama a `report_stage(waiting, question)` y termina su turno. No hay ninguna ejecución activa, así que el sandbox se auto-suspende.
- **Respuesta:** un webhook de una fuente, el Inbox o Slack inserta una fila en `turns` (`kind: answer`, deduplicada por el id de la respuesta) y dispara `runTurn`. `ensureSandbox` reanuda el sandbox suspendido, y el driver continúa la sesión.
- **Steer mientras un turno está en ejecución:** el servicio web sube `/factory/turns/<n>/control/<id>.json` (`{type: "steer", message}`) a través de la API de archivos. El driver lo ve, envía ACP `session/cancel`, espera a que el turno se detenga, y arranca el siguiente prompt en la misma sesión con el mensaje. Ambos prompts pertenecen al mismo `runTurn` desde el punto de vista del Workflow, y el turno registra ambas entradas.
- **Interrupción:** el mismo mecanismo con `{type: "cancel"}`. El turno termina como `cancelled`, y el trabajo se queda en su etapa.

### 5.4 Outbox

Cada efecto secundario externo es una fila en `outbox` con un id derivado de su causa (por ejemplo `writeback:linear:<job>:<stage_event_id>`). El trabajo consiste en: insertar en la misma transacción que el cambio de estado, y luego hacer flush. El flush realiza la llamada y guarda el resultado. Un reintento encuentra la fila ya en `done`. Esto reemplaza la mezcla de claves de write-back y `synced_event_id` de V1 por un único mecanismo.

### 5.5 Toma de control

- **Take over** establece `jobs.takeover_by` y toma un lease en KV (`takeover:<job>`, refrescado por la sesión de navegador del driver). Mientras está establecido:
  - `prLoop` solo pasa a una persona, nunca hace merge por su cuenta.
  - El watchdog omite el trabajo.
  - Los turnos nuevos solo los inician las acciones del driver (steer, command).
- **Hand back** limpia ambos y encola `runTurn(handback)` con un mensaje de sistema corto: "A human steered this run; continue from the current state" (se envía tal cual, en inglés, al agente)
- Si el lease vence (por ejemplo, porque se cerró el navegador), el trabajo se devuelve automáticamente tras un periodo de gracia.

## 6. El driver del sandbox

Dos bundles, `driver.mjs` y `report-mcp.mjs`, construidos por `bun run build:driver` y subidos direccionados por contenido a `/opt/factory/driver/<sha12>/` por `DriverHost.install`, así un cambio del driver no necesita una instantánea base nueva. La instantánea base lleva los CLIs de los harness, Node y el usuario `runner`. [El contrato del turno](turn-contract.md) §2 y §3 son la especificación completa.

### 6.1 Estructura dentro del sandbox

```
/opt/factory/                     propiedad de root; el agente (runner) puede leer pero no escribir
  driver/<sha12>/driver.mjs, report-mcp.mjs
  turns/<turnId>/
    input.json                    TurnInput, subido por el host
    owner.json                    { pid, start_ticks, boot_id, protocol }: la reclamación link(2), nunca se borra
    agent.pid                     { pgid, uid } del agente, para reap
    events.jsonl                  líneas ASCII numeradas: la fuente de verdad
    report.sock                   socket Unix de las herramientas de reporte (root:runner 0660)
    control/<id>.json             stop (Fase 1), cancel y steer (más adelante)
    driver.err                    stderr del driver y del agente
/workspace/<name>                 el checkout, propiedad de runner
```

### 6.2 Comandos

| Comando | Comportamiento |
|---|---|
| `driver start <turn>` | Lanza un `run` separado salvo que el turno ya tenga dueño. Un driver por turno, para siempre: un dueño muerto es `lost`, nunca se reinicia |
| `driver run <turn>` | Reclama el turno con `link(2)`, lanza el agente como `runner` y escribe el log |
| `driver follow <turn> --after <seq> --max-ms <ms>` | Un visor puro: imprime las líneas completas después de `seq` y sale `finished`, `lost` (dueño muerto por los start ticks de `/proc`, nunca `pgrep -f`), `not_started` o `paused` |
| `driver reap <turn>` | Detiene el grupo del agente, el driver y cualquier proceso del usuario del agente |
| `driver diff --base <ref>` | `git diff` como JSON (archivos, hunks) para la pestaña Diff |
| `driver tree` / `driver read <path>` | Pestaña Files |
| `driver run -- <cmd>` | Caja de comandos. Emite la salida y registra un evento |
| `driver bundle` | Escribe `/factory/out/branch.bundle` para que `openPr` lo descargue |

### 6.3 Hablar con el agente (ACP)

- Lanza el entrypoint ACP del harness (ver la tabla de abajo) y habla JSON-RPC sobre su stdio.
- `initialize`, luego `session/load` si hay una sesión guardada y el agente admite cargarla, si no `session/new`. El servidor MCP factory-report se pasa siempre en `mcpServers`.
- Las peticiones de permiso (`session/request_permission`) las responde la política del driver: permite todo dentro de `/workspace` y `/factory`, y deniega todo lo que el playbook prohíba. Una ejecución de la factory es una concesión de autonomía total (playbook de V1), así que no se pregunta a ninguna persona.
- Las notificaciones `session/update` (plan, fragmentos de mensaje del agente, llamadas a herramientas, diffs) se normalizan a eventos de la factory.

| Harness | Entrypoint ACP | Rarezas conocidas ([spike 01](archive/spikes/01-desk-research.md#r3-the-four-agents-over-acp)) |
|---|---|---|
| Claude Code | `@agentclientprotocol/claude-agent-acp` | El modo por defecto es `auto`. Bajo root, `bypassPermissions` existe solo con `IS_SANDBOX=1` y `set_mode` da error en caso contrario, así que el driver pone `IS_SANDBOX=1` y cambia de modo después de `session/new`. El costo es en USD y acumulado por sesión, incluso entre `session/load`. Un turno cancelado informa 0 tokens en `usage`; los conteos reales están en `_meta.quota.model_usage`. El agente encuentra las herramientas MCP mediante `ToolSearch`, así que las descripciones de las herramientas de `report-mcp` deben ser claras. Salida de red en runtime: solo `api.anthropic.com`. pstack vía `_meta.claudeCode.options.plugins` o `~/.claude` en la imagen |
| Codex | `@agentclientprotocol/codex-acp` | `INITIAL_AGENT_MODE=agent-full-access`. Solo tokens, así que calculamos el costo |
| Cursor | `agent acp` | Algunas herramientas siempre piden permiso, así que el driver debe responder `request_permission`. No informa uso. Autenticación solo por API key |
| Grok Build | `grok agent --always-approve stdio` | Informa el costo. Sesiones en `~/.grok/sessions` |

El driver habla ACP protocol v1 y siempre responde las peticiones de permiso él mismo. Tras `session/load` ignora las notificaciones `session/update` hasta que se resuelve la respuesta de carga (ese es el historial reproducido) y solo entonces envía el nuevo prompt. Medido para Claude: `session/cancel` detiene un turno en menos de 0,1 s y la sesión acepta el siguiente prompt ([spike 02](archive/spikes/02-live-results.md#s3-r3--r8-claude-code-over-acp-in-an-allow-list-sandbox)).

Si un harness no tiene `session/load`, el driver inicia una sesión nueva y antepone `resume_context` (comportamiento de V1): la pregunta anterior, la respuesta, y un resumen de lo que cambió en la rama.

### 6.4 Detención

`stopJob` sube `control/stop.json`. El driver envía `session/cancel`, espera hasta 30 s, y luego mata el grupo de procesos del agente y escribe `exit.json` con `stopped`. La tarea lo confirma leyendo `driver status`. Si el sandbox no responde, se borra y la detención cuenta como confirmada (la ruta `stop_unconfirmed` de V1 desaparece).

## 7. Actualizaciones en vivo

Adoptado de la plantilla de Render (`app/gateway/hub.ts`, ver [port map](archive/v1-port-map.md#borrowed-from-renders-software-factory-template)):

```
driver → events.jsonl → (exec stream) → runTurn → Postgres events (append, versioned)
                                                 → NOTIFY events / live (in the same tx)
browser ← SSE /api/jobs/<id>/stream ← web: one LISTEN connection per instance → readers read from their own cursor
```

- Una notificación solo despierta a los lectores. Cada lector lee desde su propio cursor, y los lectores además sondean cada 5 s, así que una notificación perdida cuesta latencia, nunca un evento.
- La Fase 1 no tiene canal de deltas en vivo (decisión del operador, 2026-11-24): el driver agrupa el texto de los mensajes en partes almacenadas de aproximadamente 1 s, así que cada línea es duradera. Más adelante puede añadirse un canal `live` como un tipo de línea extra que no se almacena.
- Al conectar, SSE reanuda desde `Last-Event-ID`.
- **Key Value** guarda los trabajos que necesitan estado compartido y con vencimiento: leases de toma de control, bloqueos por trabajo y rate limits.

## 8. Credenciales

| Credencial | Dónde se guarda | ¿Llega al sandbox? |
|---|---|---|
| Clave privada de la GitHub App | variable de entorno en web y workflows | **No.** `ensureSandbox` obtiene la referencia exacta con un token temporal **de solo lectura** para un único repo, luego elimina el token y verifica que ya no está antes de que arranque el agente (patrón de la plantilla de Render). El agente corre como un usuario sin privilegios. Las escrituras ocurren del lado del Workflow |
| URL de la base de datos, URL de KV | entorno (`fromDatabase` del Blueprint) | **No** |
| API keys de proveedores | `connections`, cifradas | Sí, como variable de entorno o archivo de credenciales durante la duración del trabajo |
| Logins de suscripción | `connections`, archivos de credenciales cifrados | Sí, escritos en `/factory/creds` y apuntados por la variable de entorno del directorio de configuración del harness |
| Secretos de los checks del repo | `repo_secrets`, cifrados | Sí, como variables de entorno para los checks |
| Tokens de Linear y Slack | `settings`/`connections`, cifrados | **No** |

Los **logins de suscripción** son de dos tipos ([spike 01](archive/spikes/01-desk-research.md#r4-subscription-logins-without-stdin)):

- **Pegar un token: Claude.** El usuario ejecuta `claude setup-token` una vez en su propia máquina y pega el token, que dura 1 año. Se inyecta como `CLAUDE_CODE_OAUTH_TOKEN`.
- **Código de dispositivo: Codex y Grok (`connectLogin`).**
  1. Un sandbox de vida corta ejecuta `codex login --device-auth` o `grok login --device-auth` con un exec mantenido abierto.
  2. El driver captura la URL y el código, los emite como un evento, y el panel los muestra.
  3. Cuando el usuario aprueba, el comando termina, y el driver sube `~/.codex/auth.json` o `~/.grok/auth.json`, que se cifra y se guarda.
  4. Estos tokens se refrescan, así que `finishJob` vuelve a descargar el archivo y guarda la versión más nueva.

  La autenticación por dispositivo de Codex está en beta y debe habilitarse en la configuración de seguridad de ChatGPT del usuario. El panel lo indica.
- **Cursor:** solo API key (no hay login sin interfaz documentado).

**Ruta de mejora:** la API `credentials` del SDK de Sandbox (Render Credential Brokering, acceso anticipado) inyecta las API keys en las peticiones salientes a nivel de red, así que nunca entran en el sandbox. Se mantiene fuera de la plantilla inicial y está prevista como una opción cuando esté disponible de forma general.

Cifrado: AES-256-GCM con `FACTORY_ENCRYPTION_KEY`, que el Blueprint genera (`generateValue: true`). La rotación de clave es un script que vuelve a cifrar cada fila.

## 9. Modelo de seguridad

- **Frontera de confianza:** el sandbox no es de confianza. Puede leer su propio entorno y sus propios archivos, y nada más de lo nuestro.
- **Qué llega al sandbox:**
  - las credenciales del modelo
  - los secretos de los checks del repo
  - un token de lectura de solo lectura
  - el manifiesto del trabajo
- **Qué sale del sandbox:**
  - eventos (vía stdout de `exec`)
  - un bundle de git (vía descarga de archivo)
  - nada más
- **Salida de red:** una lista de permitidos por sandbox, compuesta por:
  - los hosts del harness (desde `packages/harness`)
  - los registros de paquetes
  - `github.com` y `codeload.github.com`
  - hosts adicionales que nombre la receta

  La política se vuelve a aplicar tras cada restauración, nunca se hereda a ciegas.
- **Las peticiones del agente se comprueban.** `request_pr` solo puede hacer push a `factory/<KEY>[-aN]` para el repo propio del trabajo. El nombre de la rama, la base y el repo vienen de la fila del trabajo, nunca del payload del agente.
- **Webhooks:** firma verificada, deduplicación por id de entrega, ventana de replay aplicada.
- **Auth:** las comprobaciones de owner y member viven en un único guard del lado del servidor que usan todas las acciones y rutas (el `isOwner` de V1, generalizado). Las passkeys están disponibles para todos los usuarios.
- **Quién puede iniciar sesión:** `decideSignIn()` en `core` decide a partir de la cuenta de GitHub (id numérico y login), el login del dueño configurado y la vinculación del dueño. Hasta que existan invitaciones, solo se permite el login de `FACTORY_OWNER_GITHUB_LOGIN` (sin distinguir mayúsculas), y si no está definido se rechaza a todos. Los scopes de OAuth son `read:user` y `user:email`; el acceso a repositorios viene de la GitHub App.
- **El dueño es un id de GitHub, no un login.** GitHub puede entregar un login liberado a una cuenta no relacionada. El primer inicio de sesión permitido escribe `owner_binding`, una tabla de una fila que guarda el id de GitHub de esa cuenta, el login bajo el que se vinculó y cuándo. Las cuentas posteriores bajo el mismo login configurado deben traer el id vinculado, o se rechazan como `owner_account_mismatch`. Cuando el operador cambia `FACTORY_OWNER_GITHUB_LOGIN`, la vinculación queda obsoleta y el siguiente inicio permitido vuelve a vincular. Así también se sigue un rename del dueño: el dueño renombrado se rechaza hasta que el operador pone el nuevo login, y entonces se vincula de nuevo bajo el mismo id. La escritura es un compare-and-set sobre la fila leída, así que una cuenta que pierde una vinculación concurrente lee la ganadora y se decide otra vez.
- **La regla corre al iniciar sesión y en cada petición.** Al iniciar sesión corre en `user.validateUserInfo` de Better Auth, que controla la creación, vinculación e inicio de sesión de un usuario, así que una cuenta rechazada no deja ni usuario ni sesión. En cada petición, `enforceOwner()` en `apps/web/src/auth.ts` carga la sesión y repite la regla con el id y login de GitHub guardados del usuario. Un rechazo borra todas las sesiones de ese usuario y redirige a `/sign-in/error?error=<motivo>`. El proxy de Next.js hace esta comprobación en todas las rutas salvo `/sign-in`, `/api/auth/*` y `/api/health`, así que una página nueva queda protegida a menos que se haga pública a propósito. Las páginas y acciones de servidor también llaman a `requireOwner()`, porque una acción de servidor queda cubierta por el proxy solo mientras lo esté su ruta. El lint prohíbe `getSession` fuera de `auth.ts`, así que `requireOwner()` es la única forma de saber quién inició sesión.

## 10. Despliegue (esbozo de `render.yaml`)

Nombres de campo comprobados contra la especificación del Blueprint ([spike 01](archive/spikes/01-desk-research.md)). El subconjunto de despliegue del `render.yaml` del repo pasa `POST /v1/blueprints/validate`; este esbozo es el objetivo completo. Los Workflows no llevan campo `plan` (el cómputo se fija por tarea en el código), necesitan un `region`, y solo admiten runtimes `node` o `python`. Bun viene incluido en los runtimes nativos de Render.

```yaml
services:
  - type: web
    name: factory-web
    runtime: node            # Bun is included in native runtimes; pin with BUN_VERSION
    plan: starter
    buildCommand: bun install --frozen-lockfile && bun run build:web
    preDeployCommand: bun run db:migrate
    startCommand: bun run start:web
    healthCheckPath: /api/health
    envVars:
      - key: DATABASE_URL
        fromDatabase: { name: factory-db, property: connectionString }
      - key: KV_URL
        fromService: { type: keyvalue, name: factory-kv, property: connectionString }
      - key: FACTORY_ENCRYPTION_KEY
        generateValue: true
      - key: BETTER_AUTH_SECRET
        generateValue: true
      - key: GITHUB_CLIENT_ID      # la app OAuth de GitHub usada solo para iniciar sesión
        sync: false
      - key: GITHUB_CLIENT_SECRET
        sync: false
      - key: FACTORY_OWNER_GITHUB_LOGIN
        sync: false
      - fromGroup: factory-shared

  - type: workflow
    name: factory-workflows
    runtime: node
    region: oregon           # Sandboxes are Oregon-only
    buildCommand: bun install --frozen-lockfile
    startCommand: bun apps/workflows/src/index.ts      # confirmado en spike 02 (S4)
    envVars:
      - fromGroup: factory-shared

  - type: cron
    name: factory-reconcile
    runtime: node
    schedule: "* * * * *"
    buildCommand: bun install && bun run build:reconcile
    startCommand: bun run reconcile

  - type: keyvalue
    name: factory-kv
    plan: free
    ipAllowList: []

databases:
  - name: factory-db
    region: oregon

envVarGroups:
  - name: factory-shared
    envVars:
      - key: GITHUB_APP_ID
        sync: false
      - key: GITHUB_APP_PRIVATE_KEY
        sync: false
      - key: RENDER_API_KEY
        sync: false
```

Un Blueprint le da al servicio de Workflows un slug con un sufijo aleatorio (el primer despliegue obtuvo `factory-workflows-6r0b`), así que los nombres de tarea son `<slug>/<task>` y el servicio web lee el slug de la API de Render al arrancar, nunca de un nombre fijo en el código.

El Blueprint tampoco fija una URL pública. El inicio de sesión toma su URL base de `BETTER_AUTH_URL` cuando está definida (desarrollo local, un dominio propio) y, si no, de `RENDER_EXTERNAL_URL`, que Render define en cada servicio web. GitHub envía el callback de OAuth a `<URL base>/api/auth/callback/github`, así que la app OAuth de GitHub de cada despliegue indica su propia URL.

La GitHub App se crea con el flujo de manifiesto desde la lista de verificación de configuración del panel, que escribe su id y su clave de vuelta a través de la API de Render. De esa forma, un espectador nunca tiene que pegarlos a mano.

## 11. Futuro: la terminal

No forma parte de V2. El diseño deja la puerta abierta:

- El driver ya es el único proceso del sandbox que puede alojar un PTY (`node-pty` + `tmux`).
- Opción A (cuando Render ofrezca SSH o URLs públicas): exponer el PTY directamente.
- Opción B (ahora): el driver marca **hacia fuera** por `wss://` hacia el servicio web, que lo retransmite a xterm.js o ghostty-web en el navegador. Confirmado en vivo: `wss://` pasa la lista de permitidos cuando el host está listado y falla cuando no lo está. `ws://` en claro y los subdominios no listados están bloqueados.
- "Take over in the real TUI" = `claude --resume <session>` / `codex resume <id>` en ese PTY, y luego **Hand back** vuelve a ACP.

## 12. Spikes

Ejecutarlos antes de construir las partes que dependen de ellos. Cada spike termina con un resultado breve por escrito en `docs/spikes/`. La investigación de escritorio de todos ellos está hecha en [spikes/01-desk-research.md](archive/spikes/01-desk-research.md). Cada uno todavía necesita una ejecución real.

Dos hechos de la API de esa investigación dan forma a las tareas:

- Dentro de una tarea, `ctx.run` siempre espera su resultado. Para encolar la siguiente tarea sin esperar, una tarea llama a `render.workflows.startTask(..., { idempotencyKey })` con `RENDER_API_KEY`.
- La política de red de un sandbox no se puede cambiar después de crearlo, así que `ensureSandbox` la establece al crear o al restaurar.

| Id | Pregunta | Terminado cuando |
|---|---|---|
| R1 | ¿Puede una tarea de Workflow mantener un `exec` durante un turno de 2 h, y puede una tarea reintentada volver a engancharse siguiendo el log? | **Lado del sandbox confirmado** (540/540 líneas en 3 cortes, sin huecos ni duplicados). La prueba de matar la tarea de Workflow corre en la fase 1 |
| R2 | Build y restauración de snapshot: tiempo, tamaño, y ¿se mantiene la política de red? | **Confirmado.** La captura tarda unos 8 s para 381 MB (n=1). De la restauración al primer exec: 1,39 / 1,40 / 1,59 s mín/mediana/máx (n=5; limitado por idas y vueltas de la API desde Europa). Una restauración puede sobrescribir la política |
| R3 | Cada adaptador ACP sin interfaz en un sandbox: new/load/cancel, inyección de MCP, uso | **Claude confirmado.** Codex, Cursor y Grok en la fase 4 |
| R4 | Login de suscripción sin stdin, por proveedor | Un flujo que funciona, o un fallback de pegar token documentado, por proveedor |
| R5 | Bun en Render web + workflow (+ cron); `@renderinc/sdk` bajo Bun | **Confirmado para Workflows:** `bun index.ts` arranca el servicio y ejecuta tareas en Bun 1.4.5 ([spike 02](archive/spikes/02-live-results.md#s4-r5--r6-workflow-service-under-bun)). Web y Cron se comprueban aún en el primer despliegue |
| R6 | Workflows: disparar, consultar estado y cancelar desde web; claves de idempotencia al disparar | **Confirmado:** una clave de idempotencia deduplica, `DELETE /task-runs/{id}` cancela, y `startTask` desde dentro de una tarea inicia una ejecución raíz independiente |
| R8 | Hosts de salida por harness | **Claude: solo `api.anthropic.com` en runtime.** Los builds de snapshot añaden hosts de npm y GitHub (política de builder frente a la del trabajo) |
