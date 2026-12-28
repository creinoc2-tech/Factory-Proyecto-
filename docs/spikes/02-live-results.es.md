# Spike 02: ejecuciones en vivo en Render (S1 a S5)

Fecha: 2026-11-23, de 23:35 a cerca de 00:00 UTC. Cuenta: "Jan's workspace" (`tea-dc1jdi9ksfps7392tav0`), región Oregón, plan `1c-2g`. SDK `@renderinc/sdk` 1.10.0, `@agentclientprotocol/sdk` 2.9.1 (protocolo v1), `@agentclientprotocol/claude-agent-acp` 0.110.1. Equipo cliente: un portátil en Europa, así que cada ida y vuelta a la API cruza el Atlántico.

Los scripts eran instrumentos desechables en un directorio local temporal y no forman parte del repo. Los secretos se pasaron solo por variables de entorno del proceso y el `env` del sandbox al crear. Se revisaron los logs guardados buscando `sk-ant` (0 coincidencias).

| Spike | Veredicto |
|---|---|
| S1 reengancharse | **CONFIRMADO** |
| S2 snapshots | **CONFIRMADO** (restaurar tarda unos 1,4 s y una restauración puede sobrescribir la política) |
| S3 Claude por ACP + salida de red | **CONFIRMADO**, con dos correcciones a la investigación de escritorio |
| S4 Workflows + Bun | **CONFIRMADO** (repetido el 2026-11-24 tras dar Render acceso al repo) |
| S5 `wss` bajo allow-list | **CONFIRMADO** (`wss` pasa cuando el host está listado y falla cuando no) |

---

## S1 (R1): `exec` largo, aborto del cliente y reenganche por offset en bytes

**Pregunta.** ¿Se cumple "el archivo de log es la verdad y `exec` es solo un visor"? ¿Sobrevive el comando a un aborto del cliente? ¿Puede un reenganche desde el offset en bytes perder o repetir líneas? ¿Sigue despierto el sandbox más allá de `idleTimeoutSeconds` mientras corre un comando huérfano?

**Qué se ejecutó.** `s1.ts` (arnés, con un port del `LineRelay` de Render y su seguimiento `tail -c +N -f --pid`) y `s1-emit.mjs` (una línea JSON con caracteres ASCII escapados por segundo, 540 líneas, cada una con `seq` y `grüße ✓` escapado). El comando corrió como `node emit.mjs 540 | tee -p /factory/run.jsonl`, que es el patrón de runner de Render. Sandbox `sbx-18p4gdc2crku7bikc738990cg`, `idleTimeoutSeconds: 300`.

Línea de tiempo (segundos desde el inicio):

```
   1s seg1 start: held exec of emitter, will abort at 60s
  61s seg1 ended: threw AbortError  lines 60 lastSeq 59 offset 4060
  68s probe A pid=684 alive=yes bytes=4468 lines=66   status running
  79s probe B pid=684 alive=yes bytes=5216 lines=77   status running
  79s seg2 reattach from offset 4060
 119s seg2 ended: threw AbortError  lines 57 firstSeq 60 lastSeq 116 offset 7970
 119s .. 562s  no execs, sandbox status polled every 20 s: "running" every time (23 polls)
 582s seg3: final reattach from offset 7970
 702s seg3 ended  lines 423 firstSeq 117 lastSeq 539
 TOTAL received 540 expected 540 dups 0 gaps []
 file bytes 37580 relay offset 37580 all ascii true
 file lines 540 max inter-line ms 1011 lines with >2s gap []
 unicode roundtrip line0 msg: grüße ✓ line 0
```

**Observaciones.**

- `AbortSignal` en el iterador de `exec` rechaza con `AbortError` y **no** detiene el comando remoto. Dos `exec` nuevos, 7 s y 18 s después del aborto, mostraron el mismo pid vivo y el archivo creciendo a 1 línea/s.
- Ambos reenganches empezaron exactamente en el siguiente número de secuencia (60 tras 59, 117 tras 116). En 3 segmentos el cliente recibió 540 de 540 líneas, sin duplicados ni huecos. El offset del relay en bytes coincidió exactamente con el tamaño del archivo (37580), así que los offsets en bytes de líneas ASCII escapadas son exactos.
- De 119 s a 540 s no hubo cliente conectado ni `exec` ni transferencia de archivos. Son 421 s, más que el timeout de inactividad de 300 s. El sandbox informó `running` en todas las consultas. El mayor hueco entre dos líneas del archivo es 1011 ms, así que el proceso nunca se congeló.
- `tee -p` siguió escribiendo el archivo cuando el lector de stdout del `exec` desapareció, así que la tubería no murió por SIGPIPE.
- Una trampa en el comando de seguimiento: `pgrep -f emit.mjs` también coincide con el `bash -c` que ejecuta el seguimiento, porque la línea de comando contiene ese texto. Tras salir el emisor, el seguimiento obtuvo el `--pid` de su propio shell y nunca terminó. El seg3 solo terminó por mi aborto a los 120 s, y sus datos estaban completos. La versión de Render lo evita leyendo un archivo de pid, y la nuestra debe hacer lo mismo.

**Control: proceso separado sin `exec` mantenido.** `s1-control.ts` lanzó `setsid nohup node emit.mjs 480 &` en un `exec` que volvió enseguida. Luego consultó estado durante 440 s sin `exec` y leyó el archivo buscando huecos.

```
   1s control: detached emitter, exec returned 0 started
   1s .. 428s status running (22 polls, no execs)
 463s after resume exec: 461 lines | uptime 1228 s
 551s bg lines 480 gaps >2s []
```

**Este control no es válido.** Un `ps` posterior mostró que el `exec` de seguimiento del seg3 seguía vivo durante todo el control, como un `tail -f --pid=<su propio shell>` huérfano dejado por la trampa de `pgrep`. Así que había un `exec` huérfano en curso todo el tiempo, y la ejecución no dice nada sobre procesos separados. Lo maté antes de los controles siguientes. Dos incidentes durante los controles: una descarga tardó 88 s y un `exec` falló con `ECONNRESET` en `…sandbox.onrender.com/runs/stream`. El `exec` siguiente funcionó de inmediato (`s1-control2-attempt1.log`).

**Control 2: nada corriendo, consultando `get()` cada 30 s** (`s1-control2.ts`, tras ver con `ps` que solo estaba `sandboxserver`):

```
   1s control2: nothing running. loadavg 0.00
   1s .. 274s status running (10 polls, get ~285 ms each)
 304s status suspending
```

El sandbox se suspendió unos 300 s después del último `exec`, lo que coincide con `idleTimeoutSeconds: 300`. Así que las consultas `get()` no cuentan como actividad, y el sondeo de S1 y los controles no distorsionan las mediciones.

**Control 3: proceso separado, sin `exec`** (`s1-control.ts` repetido en un sandbox limpio):

```
   1s control: detached emitter (setsid nohup ... &), exec returned 0 started   (ps beforehand: no node/tail)
   2s .. 306s status running (16 polls, no execs)
 326s status suspended
 327s after resume exec: 314 lines | uptime 2200 s (no reboot)
 328s bg lines 315 gaps >2s [[312, 12911 ms]]
```

El proceso separado **no** mantuvo despierto el sandbox. Se suspendió entre 306 s y 326 s, lo que coincide con el timeout de 300 s. El proceso se congeló durante 12,9 s (el hueco tras `seq` 312) y luego simplemente **continuó tras el `exec` que lo reanudó**. El uptime siguió contando, así que la suspensión conserva la memoria del proceso y no reinicia. La línea de los docs "los procesos en segundo plano no mantienen despierto un sandbox" queda confirmada.

Junto con la ejecución principal, los controles aíslan la variable. Con un `exec` huérfano en curso el sandbox siguió despierto 421 s. Con solo un proceso separado, o con nada, se suspendió alrededor de 300 s. El sondeo con `get()` no tiene efecto.

**Respuesta: CONFIRMADO.** El archivo de log es la verdad. `exec` es un visor desechable que se puede soltar y reconectar por offset en bytes sin huecos ni duplicados. Un `exec` huérfano, es decir un comando cuyo cliente se fue, mantiene despierto el sandbox más allá del timeout de inactividad. Un proceso separado no. n = 1 por condición, con sondeo cada 20 a 30 s, así que el tiempo de suspensión se conoce con unos 20 s de precisión.

**Consecuencias para `architecture.md`.**

- §5.2 paso 4 y §6.2 valen tal como están. Mantener la regla de JSONL con ASCII escapado, que es lo que hace que el offset en bytes equivalga al offset en caracteres. Escribirlo en el contrato del driver.
- El comando de seguimiento debe tomar el pid de `driver.pid`, nunca de `pgrep -f`, y salir cuando aparezca `exit.json`.
- Tabla de §1: ambas filas ahora están medidas. "Un comando sigue ejecutándose cuando el cliente de `exec` se desconecta": sí, y además mantiene el sandbox despierto. "Los procesos en segundo plano no mantienen despierto un sandbox": sí, y un proceso suspendido se reanuda intacto en el siguiente `exec`. Así que el driver debe correr en primer plano del `exec` mantenido (§5.2), como estaba diseñado. Si una tarea de Workflow se cae, el `exec` huérfano mantiene vivo el turno hasta que el reintento se reengancha.
- Extra: la suspensión congela procesos y no los mata. Un turno que se separa accidentalmente queda pausado, no perdido. No depender de esto, porque las conexiones API del agente expirarán mientras esté congelado.
- El transporte de `exec` es ocasionalmente inestable. En unos 100 llamados de `exec` y transferencia (estimado; no los conté), se vio un `ECONNRESET` en `/runs/stream` y una descarga de 88 s. Tratar `ECONNRESET` en `exec` como reintentable en el cliente, junto a los 429/503 de la plantilla. El bucle de seguimiento ya lo tolera.

---

## S2 (R2): captura y restauración de snapshots de sistema de archivos

**Pregunta.** ¿La restauración es lo bastante rápida para "primer evento ≤ 30 s"? ¿Puede una restauración sobrescribir la política de red de la fuente?

**Qué se ejecutó.** `s2-prep.ts` construyó el sandbox fuente `sbx-18p4gdc2csobncjis73ciom9g` con allow-list de `registry.npmjs.org, github.com, codeload.github.com, objects.githubusercontent.com, deb.debian.org`. Dentro: Node 24.22.1 y git 2.39.5 (ambos preinstalados en la imagen base, así que nada se instaló), `npm i -g @agentclientprotocol/claude-agent-acp` (0.110.1, 13,4 s), el SDK de ACP, el SDK de MCP y zod en `/factory/acp`, y un clon de `octocat/Hello-World`. Luego `s2-restore.ts` corrió 5 veces.

**Captura.**

```
snapshot create returned 353 ms snp-dc2cstj5lo3g009g81v0 creating
snapshot available after 8162 ms  sizeBytes 380952222  kind filesystem
  requestedAt 23:38:30.718  capturedAt 23:38:30.944
source status after snapshot: running
```

La captura terminó 0,23 s después de la petición (`capturedAt`). Los 7,9 s restantes hasta `available` son presumiblemente la subida de 381 MB. El intervalo de sondeo era 500 ms, lo que acota la precisión. La fuente siguió corriendo durante y después de la captura. n = 1.

**Restauración (n = 5, de la llamada create al primer `exec` completado).**

| Ejecución | Política | `create()` volvió | primer `exec` hecho | uptime en el primer `exec` |
|---|---|---|---|---|
| r1 | heredada | 538 ms | 1401 ms | 0,72 s |
| r2 | heredada | 476 ms | 1396 ms | 0,76 s |
| r3 | heredada | 490 ms | 1392 ms | 0,76 s |
| r4 | heredada | 539 ms | 1418 ms | 0,74 s |
| r5 | sobrescrita + env | 420 ms | 1585 ms | 1,02 s |

El tiempo al primer `exec` tuvo mínimo 1392 ms, mediana 1401 ms y máximo 1585 ms. Todos los primeros `exec` funcionaron al primer intento, sin reintentos por 404 o no listo. Cada uno leyó el README clonado y encontró `claude-agent-acp`.

**Qué acota el número.** El RTT de un `exec` en caliente sobre un sandbox ya corriendo fue de 555 a 850 ms (n = 10, `s5.ts`), medido desde este portátil en Europa. Así que unos 0,5 s son la llamada create y unos 0,9 s una ida y vuelta de `exec`, y ambos son casi todo latencia transatlántica. El sandbox llevaba solo 0,7 s encendido en el primer comando. Desde una tarea de Workflow en Oregón, ambas idas y vueltas deberían ser mucho más cortas, pero no se midió (suposición).

**Sobrescritura de política.** El snapshot no arrastra una política a la que la restauración quede atada:

```
r4 (inherited) effective policy = source list (npm, github x3, deb.debian.org)
  github.com: 200   api.anthropic.com: 000   deb.debian.org: 200   example.com: 000
r5 (override)  effective policy = api.anthropic.com, npm, github x3, ws.postman-echo.com
  github.com: 200   api.anthropic.com: 404   deb.debian.org: 000   example.com: 000
```

`deb.debian.org` está en la lista de la fuente y no en la sobrescrita. Funcionó en r4 y falló en r5. `api.anthropic.com` al revés (404 es la API respondiendo a `/`). Un host bloqueado falla rápido con `curl: (35) Recv failure: Connection reset by peer` para HTTPS, o `(56)` para HTTP plano. El DNS sigue resolviendo hosts bloqueados.

**Respuesta: CONFIRMADO.** Una restauración alcanza su primer comando en unos 1,4 s desde un cliente lejano. Es unas 20 veces más rápido que el presupuesto de 30 s, lo que deja el presupuesto para el arranque del harness (S3: unos 0,5 s de initialize más 1,5 a 2,5 s de `session/new`). `networkPolicy` y `env` pasados al restaurar reemplazan los de la fuente, y `get()` informa la política efectiva.

**Consecuencias para `architecture.md`.**

- §1 y §12 R2: N = 1,4 s (mediana de 5, medido desde Europa; el límite es el RTT de la API, no la restauración). Captura de un sistema de archivos de 381 MB: unos 8 s hasta disponible. La fuente sigue corriendo.
- `ensureSandbox` puede construir un snapshot por repo con política de builder y restaurarlo con la política del trabajo. Es el split `builderEgress` / `taskEgress` de la plantilla, y ahora está probado en vivo.
- Node 24 y git vienen en la imagen base, así que ni la imagen base ni el snapshot necesitan instalar Node.

---

## S3 (R3 + R8): Claude Code por ACP en un sandbox con allow-list

**Pregunta.** ¿ACP nos da reportes de etapa vía MCP, steering vía cancelar más prompt, reanudar vía `session/load` y costo? ¿Qué hosts de salida necesita?

**Qué se ejecutó.** Dentro de r5 (`sbx-18p4gdc2ctbflk1mc739j4mp0`), con política `api.anthropic.com, registry.npmjs.org, github.com, codeload.github.com, objects.githubusercontent.com` más `ws.postman-echo.com` para S5:

- `s3-client.mjs` es el cliente ACP v1, construido con `client().connectWith(ndJsonStream(...))`. Lanza `claude-agent-acp` y responde automáticamente `request_permission` con `allow_once`.
- `s3-mcp.mjs` es un servidor MCP por stdio con una herramienta, `report_stage(stage, summary)`, que añade a `/factory/stages.jsonl`.
- `s3.ts` sube ambos archivos y los ejecuta. Modelo: `ANTHROPIC_MODEL=haiku`, que resolvió a `claude-haiku-5-5`.

El log completo de eventos es `s3-acp-events.jsonl`. Los logs por ejecución son `s3-A.log`, `s3-B.log`, `s3-C.log` y `s3-D.log`.

| Ejecución | Usuario / env | Modo | Resultado |
|---|---|---|---|
| A | root, sin `IS_SANDBOX` | `auto` por defecto; `set_mode bypassPermissions` → **error** `Invalid params: Mode bypassPermissions is not available in this session` | p1 `end_turn` 5,5 s, 0 peticiones de permiso |
| B | root, `IS_SANDBOX=1` | `set_mode bypassPermissions` → ok | p1 `end_turn` 2,9 s, 0 peticiones de permiso; p2 cancelado |
| C | proceso nuevo, `session/load` del id de B | `bypassPermissions` restaurado del transcript | load 1,3 s; p3 `end_turn` 1,1 s |
| D | root, sin `IS_SANDBOX` | `set_mode default` | p1 `end_turn` 3,1 s, **2** peticiones de permiso (Bash y `factory: report_stage`), ambas respondidas |

**Reporte de etapa por MCP.** Funcionó en A, B y D. La herramienta apareció como llamada `factory: report_stage`, y `/factory/stages.jsonl` recibió una línea por ejecución:

```
{"stage":"implementing","summary":"Created /workspace/repo/hello.txt containing \"hi\"."}
```

`hello.txt` contenía `hi`. El agente cargó la herramienta MCP mediante una llamada `ToolSearch` primero, que es carga diferida de herramientas, así que esperar una llamada extra por sesión.

**Tipos de `session/update` vistos.** `available_commands_update`, `config_option_update`, `usage_update`, `tool_call`, `tool_call_update`, `session_info_update` (título), `agent_message_chunk` y `user_message_chunk` (solo en la reproducción). Ni `plan` ni `agent_thought_chunk` aparecieron con estos prompts tan pequeños.

**Cancelación.** p2 pidió un ensayo de 1500 palabras. `session/cancel` se envió 3003 ms después del prompt, y el prompt resolvió 57 ms después con `stopReason: "cancelled"`. No se escribió `essay.md`. El `PromptResponse.usage` del turno cancelado informa 0 tokens, pero `_meta.quota.model_usage` muestra los 19k tokens realmente usados, y el `cost` acumulado siguió subiendo.

**Reanudación.** Maté el agente con SIGKILL, lancé un proceso nuevo y ejecuté `initialize` y `session/load`. El load reprodujo el historial como notificaciones antes de su respuesta: 3 `user_message_chunk` (p1, p2 y `[Request interrupted by user]`), 3 `tool_call`, 3 `tool_call_update` y 1 `agent_message_chunk`. La respuesta del load restauró `currentModeId: bypassPermissions`. p3 ("¿Qué archivo creaste antes?") respondió: *"I created `/workspace/repo/hello.txt`, which contained the single line `hi`."* Los transcripts viven en `~/.claude/projects/<cwd>/<sessionId>.jsonl`.

**Uso y costo.** Cada `usage_update` trae `used` y `size` (ventana de contexto, 1.000.000), más `_meta._claude/model`. El último update de un turno añade `cost: {amount, currency: "USD"}`. El `PromptResponse` trae `usage` (input, output, cachedRead, cachedWrite, total) y `_meta.quota.model_usage` por modelo. **`cost.amount` es acumulado por sesión y sobrevive a `session/load`:** B p1 0.000918, B tras cancelar 0.001216, C tras load 0.001438. El driver debe guardar el último valor y calcular la diferencia.

**Root e IS_SANDBOX.** El código del adaptador (`dist/permissions/modes.js`) tiene `ALLOW_BYPASS = !IS_ROOT || !!process.env.IS_SANDBOX`. Como root sin `IS_SANDBOX`, `bypassPermissions` queda fuera de `availableModes`, y `set_mode` a ese modo falla estrepitosamente. La ejecución A muestra esto. No se degrada en silencio, lo que corrige el spike 01. El modo por defecto en esta versión es `auto` ("Claude maneja las decisiones de permisos"). Bajo `auto` y `bypassPermissions` no llegó ninguna petición de permiso para una escritura de Bash o una llamada MCP. Bajo `default`, llegaron ambas y la respuesta del cliente se respetó.

**Salida de red.** Las 4 ejecuciones funcionaron con `api.anthropic.com` como único host de modelo, y **no se añadió ningún host**. Los hosts de npm y GitHub solo se necesitaron para construir el snapshot. El binario de claude viene como el paquete npm `@anthropic-ai/claude-agent-sdk-linux-x64`, así que la instalación solo necesita `registry.npmjs.org`. stderr no mostró errores de conexión. Si el CLI intentó hosts de telemetría, quedaron bloqueados sin romper nada (inferido: no capturé sus intentos de conexión).

**Gasto.** 5 prompts (A p1, B p1, B p2 cancelado, C p3, D p1), Haiku. El costo total reportado fue unos $0,0040: A 0,00163 + B 0,00122 + C 0,00022 incremental + D 0,00092.

**Respuesta: CONFIRMADO.** Los reportes de etapa vía MCP, el steering vía cancelar más prompt nuevo, la reanudación vía `session/load` con reproducción y el costo en USD funcionan en un sandbox restaurado bajo allow-list. La única salida de red necesaria en runtime es `api.anthropic.com`.

**Consecuencias para `architecture.md`.**

- §6.3 rarezas de Claude Code: reemplazar "Pon `IS_SANDBOX=1` o `bypassPermissions` se degrada en silencio bajo root" por "Bajo root, `bypassPermissions` solo se ofrece con `IS_SANDBOX=1`, y `set_mode` da error si no. El modo por defecto es `auto`." Poner `IS_SANDBOX=1` en el env del driver y llamar `set_mode bypassPermissions` después de `session/new`. Mantener las respuestas propias del driver a `request_permission`, porque el modo `default` sí pregunta (D).
- §6.3 "drena el historial reproducido": confirmado. La reproducción llega como `session/update` antes de la respuesta de `session/load`, así que "drenar" significa: ignorar los updates hasta que se resuelva la respuesta del load. No volver a registrarlos como eventos nuevos.
- §5.2 paso 5 `usage → turn.usage`: por turno, el costo es `cost.amount` al final menos el valor al inicio. Los tokens de un turno cancelado deben salir de `_meta.quota.model_usage`, no de `usage`.
- §5.3 steer: `session/cancel` detiene un turno en menos de 0,1 s, y la sesión acepta el siguiente prompt (C usó la sesión después de un cancel). Es "cancelar, esperar parada, prompt" como estaba diseñado.
- R8: la salida de red del harness para Claude es `api.anthropic.com`. La salida del builder añade `registry.npmjs.org` y los hosts de GitHub.
- Esperar una llamada `ToolSearch` antes del primer uso de una herramienta MCP, y mantener claras las descripciones de herramientas de `report-mcp`, porque el agente encuentra herramientas buscando.

---

## S4 (R5 + R6): servicio de Workflow bajo Bun

**Pregunta.** ¿Arranca un servicio de Workflow con `bun`? ¿Deduplica una clave de idempotencia? ¿Funciona `cancelTaskRun`? ¿Puede una tarea iniciar otra tarea?

**Qué se ejecutó.** La rama desechable `spike/workflows` en `github.com/ski043/marshal-factory-v2` contiene solo `spike/package.json` y `spike/index.ts`, con las tareas `ping`, `sleepy` y `spawner`. `s4-api.ts create` llamó a `POST /v1/workflows` con `runtime: node`, `rootDir: spike`, `buildCommand: bun install`, `runCommand: bun index.ts`, región Oregón, `autoDeployTrigger: off`, y `RENDER_API_KEY` como variable de entorno.

El primer intento (2026-11-23) devolvió `404 not found: repository … (your connected Git account may not have access)`. Tras instalar el usuario la GitHub App de Render con acceso al repo, la misma llamada devolvió 201. La repetición fue el 2026-11-24 entre 09:26 y 09:28 UTC.

**Observación cruda.**

```
09:26:04  POST /workflows                 201  wfl-dc2lgb68bjmc7382lrrg
09:26:20  POST /workflowversions          201  wfv-dc2lgf6c6qcc73fd5r90  (autoDeploy off, so the build is triggered by hand)
09:26:25  version status building
09:26:41  version status registering
09:26:43  tasks registered: ping, sleepy, spawner
09:26:47  version status ready

ping("hello")                           completed  {"runtime":"bun 1.4.5","x":"hello"}
ping x2, same idempotencyKey            both return trn-09t4gdc2lgs2qnrhg00f9rjsg, input ["idem-1"] (the second input is ignored)
sleepy(300), DELETE /task-runs/{id}     204; status canceled, completedAt 17 s after start (the run was asked for 300 s)
spawner("spike-workflows")              completed  {"parent":"trn-…jg","child":"trn-…t0"}
  child ping                            completed  {"runtime":"bun 1.4.5","x":"from-inside-trn-…jg"}
  child parentTaskRunId ""              rootTaskRunId = its own id
```

**Respuestas.**
- (a) Bun como comando de arranque: **CONFIRMADO.** `bun index.ts` inicia el SDK, registra las tareas y las ejecuta. `Bun.version` dentro de una tarea es 1.4.5, que es el valor por defecto actual de Render (no 1.1.0 como suponía la investigación de escritorio).
- (b) Clave de idempotencia: **CONFIRMADO.** Un inicio repetido con la misma clave devuelve la primera ejecución y su entrada se ignora.
- (c) Cancelar: **CONFIRMADO.** `DELETE /task-runs/{id}` devuelve 204, y la ejecución pasa a `canceled` en segundos.
- (d) `startTask` dentro de una tarea: **CONFIRMADO.** `new Render().workflows.startTask` funciona desde dentro de una tarea con `RENDER_API_KEY` en el entorno. El hijo es su propia ejecución raíz (`parentTaskRunId` vacío), así que no se cancela con quien lo inició. Ese es el comportamiento "lanzar y olvidar" que necesita el bucle de turnos.

**Consecuencia de diseño.** El servicio de Workflow arranca con Bun desde el código TypeScript, así que §10 elimina el respaldo de compilar a JS y arrancar con `node`. Fijar `BUN_VERSION` a la versión con la que se prueba. Un hijo iniciado con `startTask` no hereda la cancelación, así que cancelar un trabajo debe cancelar su ejecución de turno activa por id (el outbox ya la registra). El onboarding necesita un paso de "dar a la GitHub App de Render acceso al repo de la fábrica", porque la única señal de la API es un 404 que nombra el repo.

---

## S5 (R8): WebSocket a través de la allow-list

**Qué se ejecutó.** `s5.ts` usó el `WebSocket` global de Node 24 para abrir `wss://ws.postman-echo.com/raw`, enviar `hi-spike` y esperar el eco, en dos sandboxes:

```
r4 (ws.postman-echo.com NOT listed)  wss exit 2  error: error        (failed in ~0.7 s)
r5 (ws.postman-echo.com listed)      wss exit 0  open 420ms  echo: hi-spike
```

Sondas extra en r5: `http://github.com` (host listado, HTTP plano) dio `000` (bloqueado). `https://api.github.com` (no listado, pero subdominio de un host listado) dio `000`. La coincidencia es de host exacto y el protocolo es solo HTTPS.

**Respuesta: CONFIRMADO.** Un upgrade de WebSocket sobre TLS en el puerto 443 pasa la allow-list HTTPS cuando su host está listado, y se resetea cuando no lo está. `ws://` y `http://` planos están bloqueados incluso para hosts listados.

**Consecuencia de diseño.** §11 opción B (el driver marca hacia fuera por `wss://` al servicio web) funciona. Añadir el hostname del servicio web a la allow-list, y usar `wss://`, nunca `ws://`.

---

## S6 (paso 5): la tarea del turno en el servicio Workflow desplegado

**Preguntas.** ¿Reintenta Render un intento de tarea cuyo proceso recibió `SIGKILL`? ¿Qué pasa con una ejecución cancelada con `DELETE /task-runs/{id}`, y con un intento en ejecución cuando se despliega el servicio Workflow? En cada caso, ¿termina igual el turno con cada línea del driver almacenada exactamente una vez?

**Qué se ejecutó.** Rama `phase-1-turn` en `9653581` (sobre `phase-1-driver` en `2bc08d3`) para las comprobaciones 1 a 4, desplegada a `factory-web` y `factory-workflows` el 2026-11-24. Cada comprobación inició `smokeTurn` mediante `POST /v1/task-runs`, observó la ejecución de `runTurn` con `GET /v1/task-runs/{id}`, y terminó con `auditTurn(turn, { terminate: true })`. La auditoría descarga `events.jsonl` del sandbox y comprueba que los seqs 1..N del archivo igualan las versiones 1..N del stream línea por línea (tipo y payload), que cada clave `turn:<id>#<seq>` aparece una vez, que el intento tiene un `turn.ended` y un `pr.dispatched`, que cada `stage.reported` tiene un `job.stage_changed`, que las proyecciones `jobs` y `turns` coinciden, y que `ps -u runner` en el sandbox está vacío. El modelo fue Haiku. El script es `scratchpad/live.py` en la sesión (no commiteado). Las horas son UTC de los registros de ejecución y de los logs del servicio Workflow.

**Observación cruda.**

```
check 1, normal turn          runTurn trn-09t4gdc2rfba1vrg000993qlg  1 attempt  16:13:33.5 → 16:13:53.7 (20.2 s)
  audit pass   29 lines in file and stream, reports 6 investigating, 11 implementing, 20 verifying → 3 job.stage_changed
               one turn.ended done, one pr.dispatched, jobs.stage verifying, ps -u runner empty, cost $0.0038

check 2, self-SIGKILL         runTurn trn-09t4gdc2rflaqnrhg00f9rtpg  crashAt ingest-after-commit@seq20
  16:14:18.1  step follow, head 0
  16:14:27.8  crashAt: SIGKILL after committing lines 20..20
  16:14:32.1  attempt 1 failed "Task exited with non-zero exit code"; attempt 2 starts 16:14:32.1 (retries 1)
  16:14:37.9  attempt 2: step follow, head 20
  16:14:38.5  step end_turn, head 25; then dispatch_pr; run completed 16:14:38.9
  audit pass   25 lines, one turn.ended, one pr.dispatched, ps -u runner empty, cost $0.0030
  (the same check on 79a7688, before the driver rebase: kill 16:01:58.8 after lines 19..21, attempt 2 at 16:02:01.8,
   follow from head 21 at 16:02:07.7, audit pass, 29 lines)

check 3, cancelled run        runTurn trn-09t4gdc2rg6es1gv0008j8drg  (a turn with a 60 s foreground command)
  16:15:25.3  step follow, head 0
  ~16:15:53   DELETE /task-runs/{id} → status canceled, completedAt 16:15:52.9, retries 0, no further attempt
  16:15:56.1  reviveTurn → { dispatched: 2 }, runTurn trn-09t4gdc2rgfa1vrg000993qpg
  16:15:58.4  generation 2: step follow, head 8
  16:16:39.2  step end_turn, head 25; run completed 16:16:39.6
  audit pass   25 lines, facts turn.dispatched ×2, turn.started ×1, turn.ended ×1, pr.dispatched ×1, ps -u runner empty

check 4, deploy mid-turn      runTurn trn-09t4gdc2rjlito53g00fdtatg  (a 3-minute foreground command)
  16:22:46.7  attempt 1 starts
  16:23:10    POST /workflowversions → wfv-dc2rjrjncjis73dq9uu0 (same commit)
  16:23:55    version ready; the run stays running on attempt 1
  16:26:04.8  run completed on attempt 1, retries 0, 2 min 9 s after the new version was ready
  audit pass   29 lines, one turn.ended, one pr.dispatched, ps -u runner empty
  (a shorter turn, trn-09t4gdc2rii21vrg000993qr0, ran through a deploy the same way: version ready 16:21:33, run completed 16:21:42.5)
```

**Respuestas.**
- (a) Un intento con `SIGKILL`: **Render lo reintenta.** El intento fallido se registró de 3 a 4,3 s después del kill, y el siguiente intento arrancó de inmediato, no tras el `waitDurationMs` configurado de 5 s. El proceso nuevo registró su primer paso 5,8 s después, así que el turno se reanudó unos 10 s después del kill, desde la cabeza del stream que el intento muerto había confirmado. Dos ejecuciones, ambas reintentadas.
- (b) Una ejecución cancelada: **cancelada en menos de un segundo, nunca reintentada.** El driver separado siguió escribiendo mientras no corría ninguna tarea. `reviveTurn` despachó la generación 2, que siguió desde la cabeza 8 y terminó el turno.
- (c) Un despliegue durante un intento en ejecución: **el intento sigue corriendo con su código antiguo hasta el final.** Sin kill, sin reintento, sin nuevo intento. Observado durante 2 min 9 s tras estar lista la nueva versión, en una ejecución. Si Render alguna vez drena o mata un intento de versión antigua (por ejemplo cerca de su timeout de 4 h) no está medido.
- (d) En las cuatro comprobaciones la auditoría pasó: cada línea del driver se almacenó exactamente una vez, con un `turn.ended`, un `pr.dispatched` y un movimiento de etapa por cada reporte.
- (e) `ps -u runner` estaba vacío en cada sandbox auditado. La auditoría corrió 1 a 2 minutos después de `driver.finished`, así que esto muestra que ningún proceso del agente sobrevivió al turno, no el estado en el instante en que se escribió `driver.finished`. Ningún turno de estas comprobaciones terminó por un stop o una caída del driver; los procesos matados y cancelados fueron tareas de Workflow, y sus drivers terminaron normalmente.

**Consecuencia de diseño.** La vitalidad tras una caída viene del reintento propio de Render, y la corrección nunca dependió de él. Una ejecución cancelada necesita `reviveTurn`, que llama el botón Resume de la página del trabajo en el paso 6. Un despliegue no interrumpe un turno, así que se queda un solo run largo por turno (la alternativa de hops no hace falta). Un turno que empezó antes de un despliegue termina con el código antiguo.

**Repeticiones en la build final.** Tras los arreglos de revisión, la comprobación 2 se ejecutó de nuevo en `27d4d91` (muerta tras el lote que contiene el seq 20, el intento 2 arrancó 16:47:06.7, auditoría pasada, 26 líneas) y la comprobación 1 en `875caa4` (auditoría pasada, 26 líneas).

**Costo.** 10 turnos en total: las cuatro comprobaciones, la segunda ejecución de la comprobación 4, la primera ronda de las comprobaciones 1 y 2 en `79a7688`, un turno cuyo cancel nunca llegó a Render por un bug del script (corrió hasta `done` y pasó su auditoría), y las dos repeticiones. 10 sandboxes de trabajo, 16,4 minutos de sandbox en total, incluyendo los minutos entre el fin de un turno y su auditoría. Anthropic: 10 turnos Haiku, $0,0313 según el adaptador. Cada sandbox fue terminado por su auditoría, y una lista de sandboxes no terminados después estaba vacía.

---

## Recursos y limpieza

Todos los recursos creados están en `resources.json`: 7 sandboxes (de los 8 permitidos; como máximo 3 vivos a la vez), 1 snapshot, 0 imágenes y 1 servicio de Workflow de la repetición de S4. Ese servicio (`wfl-dc2lgb68bjmc7382lrrg`) se borró justo después de la repetición (DELETE 204), y una lista posterior no devolvió workflows. La rama `spike/workflows` ya se puede borrar con `git push origin --delete spike/workflows`.

Verificación tras la limpieza (00:12:46 UTC), con `get` por id registrado más llamadas `list`:

```
sandbox sbx-18p4gdc2crku7bikc738990cg terminated terminatedAt 2026-11-24T00:12:46Z
sandbox sbx-18p4gdc2csobncjis73ciom9g terminated terminatedAt 2026-11-23T23:38:39Z
sandbox sbx-18p4gdc2ct6utlv9c73fnu030 terminated terminatedAt 2026-11-23T23:39:08Z
sandbox sbx-18p4gdc2ct7flk1mc739j450g terminated terminatedAt 2026-11-23T23:39:10Z
sandbox sbx-18p4gdc2ct7u8bjmc73f9nsvg terminated terminatedAt 2026-11-23T23:39:12Z
sandbox sbx-18p4gdc2ctacs728c73a749c0 terminated terminatedAt 2026-11-23T23:39:50Z
sandbox sbx-18p4gdc2ctbflk1mc739j4mp0 terminated terminatedAt 2026-11-23T23:48:57Z
non-terminated sandboxes in workspace: []
snapshots in group sbg-dc2crkm7bikc73899050: []
images in group: []
workflows: null
```

**Costo.** Tiempo de sandbox en `1c-2g`: unos 48 minutos de sandbox. El sandbox de S1 consume 37 (incluidos unos 6 suspendido), r5 consume 9,5, y la fuente, r1 a r3 y r4 menos de 2 juntos. Anthropic: 5 prompts con Haiku, unos $0,004 según el adaptador.
