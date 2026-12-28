# El contrato de turno: pasos 4 a 7 de la Fase 1 (síntesis)

En una línea: **el stream de turno en Postgres es el único cursor.** El driver numera cada línea de su log (`seq` 1, 2, 3, …). El ingestor guarda la línea `seq` en el stream `turn:<turnId>` en la versión de stream `seq`, así un duplicado choca con una clave de idempotencia y un hueco choca con una valla de versión. Una tarea reintentada o una segunda tarea pide a la base de datos la cabeza del stream y sigue desde ahí. La tarea es una máquina de pasos pura sobre hechos, y cada efecto secundario tiene su hecho en el stream de intento antes o después, como dice la tabla de §4.2.

Basado en `main` en `72d9bb5` más el paso 3 en `phase-1-sandbox` (`bbbff0b`): `packages/sandbox/src/{client,api,base-snapshot}.ts`, `packages/sandbox/provision/base.sh`, `packages/core/src/{ids,stages,turns,branch}.ts`, `packages/db/src/{store,read,streams,catalog,projections,schema,base-snapshots}.ts`, `packages/testing/src/sandbox.ts`, `apps/workflows/src/{index,base-snapshot}.ts`, declaraciones de tipos de `@renderinc/sdk` 1.10.0, `docs/architecture.md`, `docs/spikes/02-live-results.md`, y las mediciones S4 del 2026-11-24.

---

## Problema

El esqueleto funcional lleva una tarea desde un formulario del panel hasta una línea de tiempo en vivo y luego hasta un PR. En el camino cruza cuatro fronteras de proceso: navegador, web, tarea de Workflow y sandbox. Dos de ellas mueren por diseño. Una tarea de Workflow puede ser eliminada o cancelada en cualquier instante. Un sandbox se suspende y congela sus procesos. El requisito P0 (prd §6.1) es exacto: el sucesor de una tarea eliminada se vuelve a enganchar al driver que sigue corriendo, y el log de Postgres guarda cada evento del driver exactamente una vez.

Restricciones que la forma debe respetar:

- **El exec es un visor y el archivo es la verdad** (S1). Un exec sostenido mantiene despierto al sandbox, incluso uno huérfano. Un proceso separado no, pero sobrevive al exec y se reanuda intacto tras la suspensión. `abort` no detiene el comando remoto. La vitalidad viene de un registro de pid, nunca de `pgrep -f`.
- **Líneas escapadas en ASCII**, así que la longitud de un string JS equivale a su número de bytes y ninguna secuencia UTF-8 cruza un chunk de exec.
- **API real del paso 3** (`packages/sandbox/src/client.ts`):
  - `SandboxClient` se basa en ids: `create({ name, source, networkPolicy, env?, idleTimeoutSeconds?, timeoutSeconds? })`, `get(id)` (lanza error en 404), `listFirstPage({ status?, name? })`, `waitUntilRunning(id)`, `exec`, `execStream`, `execOrThrow` (cada uno con `timeoutMs`, por defecto **10 min**), `writeFile`, `readFile` (lanza error en 404), `snapshot`, `terminate` (ignora 404).
  - **No hay `findByName`, pero `listFirstPage({ name })` filtra por nombre exacto.** Eso resuelve la adopción segura ante caídas.
  - Los nombres son texto libre, de máximo 64 caracteres, no empiezan con `sbx-` y no son únicos.
  - El `exec` con búfer guarda solo los últimos 256 KiB de stdout. Cualquier cosa más grande debe ir por `readFile`.
  - `execStream` reintenta 429 y 503 solo al inicio de la llamada. Un `ECONNRESET` a mitad del stream lanza error al llamador.
- **La instantánea base** (`base.sh`) tiene Node ≥ 22, Bun 1.4.5, git, `claude-agent-acp` 0.110.1, `@agentclientprotocol/sdk` 2.9.1 bajo `/opt/factory/node_modules`, un usuario sin privilegios **`runner`**, `/workspace` propiedad de `runner`, y `/opt/factory` propiedad de root y no escribible por `runner`. El driver no está en ella. La instantánea actual es la fila `ready` más reciente de `base_snapshots` para `baseProvision().hash`. El `timeoutSeconds` de un sandbox es por defecto 24 h, y `idleTimeoutSeconds` por defecto 900.
- **El almacén de eventos ya pone vallas y deduplica.** `append()` toma `expectedVersion` e `idempotencyKey`. Cuando la clave se repite, devuelve silenciosamente la primera fila, aunque la versión ya no coincida. No dice si insertó la fila.
- **`jobs.stage` solo se mueve mediante `decideStage()`.** Su deduplicación es por el último id de movimiento aplicado más una comprobación `stale` contra `jobs.stage_at`, que pone el reloj de la base de datos.
- **Hechos ACP** (S3):
  - El costo acumulado por sesión en USD sobrevive a `session/load`.
  - Un prompt cancelado reporta 0 tokens en `usage`. Los conteos reales están en `_meta.quota.model_usage`.
  - `session/load` reproduce el historial antes de su respuesta.
  - Como root, `bypassPermissions` necesita `IS_SANDBOX=1`.
  - El agente encuentra las herramientas MCP mediante `ToolSearch`.
  - Un servidor MCP stdio funciona.
- **Hechos de Workflow** (S4 y tipos del SDK):
  - Las opciones son `{ name, plan, timeoutSeconds, retry: { maxRetries, waitDurationMs, backoffScaling } }`. Un intento puede correr hasta 24 h.
  - `startTask(slug, args, { idempotencyKey })` deduplica durante 24 h, acotado a una versión del workflow. `getTaskRun(id)` existe, y `ctx.metadata.taskRunId` identifica el run.
  - Una tarea trivial va y vuelve en 1 o 2 s aproximadamente. Un hijo lanzado con `startTask` es un run raíz independiente. `DELETE /task-runs/{id}` cancela en segundos, y un run cancelado no se reintenta.
  - **Si un proceso eliminado se reintenta no está medido**, y el diseño debe ser correcto en ambos casos.
- **El sandbox no es confiable** (§9). Una línea de log no puede falsificar eventos de factory, la rama, la base ni el repo.
- **El repo de demostración `ski043/marshal-factory-demo` es privado.** Un clon necesita token, y la factory no tiene ninguno hasta que exista la GitHub App del paso 7.
- **Render Postgres tiene `ipAllowList: []`.** Los scripts del portátil no pueden llegar a la base de datos, así que las comprobaciones en vivo que la necesitan corren como tareas en el servicio Workflow desplegado.

---

## Uso (vista del llamador)

### README para el siguiente contribuidor

> Un **turno** es un ciclo de prompt a parada del agente dentro del sandbox de un intento de trabajo. La web registra `turn.requested` y despacha la tarea de Workflow `runTurn` con el id del turno. `runTurn` repite: carga los hechos del turno, pregunta a `nextTurnStep` (puro, `packages/core`) qué hacer, hace esa única cosa y registra un hecho. El driver dentro del sandbox escribe cada evento como una línea ASCII numerada de su log, y `runTurn` sigue ese log a través de un exec sostenido. La línea `seq` se guarda en el stream `turn:<turnId>` en la versión `seq`. **Para retomar, pregunta a la base de datos por la cabeza del stream, nunca al sandbox.**
>
> - Solo `appendTurnLines` escribe en los streams de turno.
> - Solo `recordTurnFact` escribe los hechos del ciclo de vida del turno.
> - Solo `moveStage` llama a `decideStage`.
>
> Para añadir un evento de agente, añade una especificación en `packages/events/src/agent.ts`. El códec de líneas, el almacén, el feed y las sentencias `switch` exhaustivas lo incorporan, o la compilación falla.

### Lugar de llamada 1: el formulario del panel (paso 6, `apps/web/src/app/jobs/actions.ts`)

```ts
"use server";
export async function createJob(form: FormData): Promise<never> {
  const owner = await requireOwner();
  const draft = NewJobForm.parse(Object.fromEntries(form));      // { submissionId: uuid, task: string }
  const claimed = await claimJob(db().db, { source: "dashboard", externalId: draft.submissionId, task: draft.task, repo: config().demoRepo, by: owner.githubLogin });
  await dispatchTurn(db().db, tasks(), claimed.turn);              // startTask runTurn, key runTurn:<turn>:1, then turn.dispatched
  redirect(`/jobs/${encodeURIComponent(claimed.job)}`);
}
```

Los ids derivan de `submissionId`, así que un doble envío reclama una sola vez. Si `dispatchTurn` falla después de que la reclamación se confirma, el turno queda `pending` sin run, y `reviveTurn` lo repara.

### Lugar de llamada 2: la tarea de Workflow (paso 5, `apps/workflows/src/index.ts`)

```ts
task({ name: "runTurn", plan: "starter", timeoutSeconds: 4 * 3600, retry: { maxRetries: 6, waitDurationMs: 5_000, backoffScaling: 2 } },
  (ctx, turnId: string) => runTurn(turnDeps(), TurnId.parse(turnId), ctx.metadata.taskRunId ?? "local"));

task({ name: "reviveTurn", plan: "starter" }, (_ctx, turnId: string) => reviveTurn(turnDeps().db, turnDeps().tasks, TurnId.parse(turnId)));
task({ name: "openPr", plan: "starter", timeoutSeconds: 1800, retry: { maxRetries: 4, waitDurationMs: 10_000, backoffScaling: 2 } },
  (_ctx, input: unknown) => openPr(prDeps(), OpenPrInput.parse(input)));      // a stub returning { skipped } in step 5; real in step 7
```

```ts
// apps/workflows/src/turn/run-turn.ts
export async function runTurn(deps: TurnDeps, turnId: TurnId, runId: string): Promise<TurnResult> {
  for (;;) {
    const progress = await loadTurnProgress(deps.db, turnId);      // facts from attempt + turn streams
    const step = nextTurnStep(progress, deps.clock());               // pure, packages/core
    if (step.kind === "finished") return { turnId, outcome: step.outcome };
    await performTurnStep(deps, progress, step, runId);            // one fact, or one idempotent side effect + its fact
  }
}
```

Un reintento, un run reactivado y un zombi llaman a la misma función. Ven los mismos hechos y eligen el mismo paso. No hay un "modo de reanudación".

### Lugar de llamada 3: el driver visto desde la tarea (`@factory/driver/host`)

```ts
const host = driverHost(deps.sandboxes, sandboxId);
await host.install();                                     // content-addressed bundle upload, idempotent
await host.putInput(turnId, inputOf(progress));           // same bytes on every retry
const started = await host.start(turnId);                 // idempotent: one driver per turn, ever
const end = await host.follow(turnId, after, onLine);     // one bounded segment of complete lines after `after`
```

### Lugar de llamada 4: la página del trabajo (paso 6)

```tsx
// apps/web/src/app/jobs/[id]/page.tsx (server)
await requireOwner();
const feed = await readJobFeed(db().db, job);                       // FeedEvent[] parsed at the db boundary
return <Timeline job={job} initial={feed.events} after={feed.cursor} />;
// timeline.tsx (client): EventSource(`/api/jobs/${enc(job)}/stream?after=${after}`), foldTimeline, dedupe by cursor
```

### Lugar de llamada 5: los reportes del agente (dentro del sandbox)

```
report_stage({ stage: "implementing", summary: "Adding the price formatter" })
→ tool result "Recorded as event 41."
→ log line {"v":1,"seq":41,"at":"…","type":"stage.reported","p":{"stage":"implementing","summary":"Adding the price formatter"}}
```

---

## Forma

### Mapa de módulos

```
packages/core/src/
  ids.ts            + TurnId (moved from db/streams.ts; db imports it from core)
  stages.ts         export REPORTED_STAGES (today's private REPORTED); + cause "turn_failed" (working stages → failed)
  turns.ts          + StopReason, TurnOutcome, OUTCOMES, outcomeOf(), turnCost(), TurnProgress, TurnStep, nextTurnStep()
  dispatch.ts       NEW  TaskStarter port, RunStatus, decideRevive()
  prompts.ts        NEW  turnPrompt(kind, task): the factory preamble (report_stage, request_pr)
packages/events/    NEW. Pure: zod + @factory/core only (same lint boundary as core). Imported by driver, db, workflows, web.
  src/define.ts     StreamKind, EventSpec, defineEvent
  src/limits.ts     TEXT_MAX, PREVIEW_MAX, … and clip(): one list, used by zod .max() and the driver's truncation
  src/agent.ts      the turn-stream vocabulary (the driver's lines) + StageReport, PrRequest
  src/factory.ts    job, attempt and delivery events (the four from db/catalog.ts moved here, plus the new ones)
  src/registry.ts   EVENT_SPECS, LINE_SPECS, specFor(), AgentEvent, FactoryEvent, StoredEvent (all derived)
  src/line.ts       LINE_VERSION, MAX_LINE_BYTES, encodeLine(), parseLine(), LineProtocolError
packages/driver/    NEW. Two bundles for the sandbox plus one host module for the Workflow side.
  src/protocol.ts   PRIVATE to the package: paths, TurnInput, ControlMessage, StartResult, FOLLOW_EXIT, report wire, command builders
  src/host.ts       DriverHost: the only module outside this package may import (export "./host")
  src/bin/main.ts   argv router: start | run | follow | reap | changes      → bundled to driver.js
  src/bin/claim.ts  claimTurn(), ownerState()
  src/bin/follow.ts follow(): the viewer
  src/bin/log.ts    LogWriter: the single writer of events.jsonl
  src/bin/core.ts   driverStep(): pure reducer (ACP lifecycle, normalization, coalescing, control, permission policy)
  src/bin/shell.ts  runDriver(): wires ACP SDK, LogWriter, report socket, control dir and agent process to driverStep
  src/bin/acp.ts    the ACP SDK connection. ACP wire types never leave this file and core.ts's private parser
  src/bin/claude.ts HarnessProfile for Claude Code (the only Phase 1 harness)
  src/bin/report-socket.ts  UDS server: ReportRequest in, ReportReply out
  src/bin/changes.ts        step 7: bounded change set written to a file
  src/report-mcp/main.ts    stdio MCP server (report_stage, request_pr) → UDS   → bundled to report-mcp.js
  scripts/build.ts          bun build both entries (ACP and MCP SDKs bundled in, no externals)
  scripts/live-turn.ts      step 4 live check
packages/db/src/
  catalog.ts        DELETED (callers migrated to @factory/events)
  store.ts          insertEvents() (internal), append() → Appended[] with `inserted`; refuses turn streams; NOTIFY
  turn-log.ts       appendTurnLines(), turnHead(): the only writer of turn:<id>
  turns.ts          loadTurnProgress(), recordTurnFact(): the only writer of turn lifecycle facts
  stage.ts          moveStage(): the only caller of decideStage
  jobs.ts           claimJob(), turnIdOf(), jobKeyOf(), sandboxNameOf()
  dispatch.ts       dispatchTurn(), reviveTurn()
  feed.ts           readJobFeed(): LogEvent → FeedEvent at the storage boundary
  projections.ts    + attempts, turns
  schema.ts         + attempts, turns (migration 0005)
  pool.ts           + idle_in_transaction_session_timeout = 30 s
packages/testing/src/
  local-sandbox.ts  LocalSandboxApi: SandboxApi that runs commands as real child processes under a temp root
  fake-acp.ts       FakeAcpAgent: an ACP peer that replays a recorded fixture
  fixtures/acp/     raw ACP frames recorded by step 4's live check
apps/workflows/src/
  index.ts          runTurn, reviveTurn, openPr (step 7), ops tasks smokeTurn and auditTurn, buildBaseSnapshot, ping
  services.ts       env → TurnDeps (db, sandboxes, tasks, config, crash hook)
  turn/run-turn.ts  runTurn, performTurnStep
  turn/ensure-sandbox.ts    attachSandbox, prepareWorkspace
  turn/stream-turn.ts       streamTurn: start + follow segments + reattach + deadline
  turn/ingest.ts    TurnIngester, applyTurnEffect
  turn/crash.ts     CRASH_POINTS, crashHook (env FACTORY_CRASH_AT, test deploys only)
  ops/smoke.ts, ops/audit.ts  live-check tasks (step 5)
  pr/open-pr.ts     step 7
apps/web/src/
  app/jobs/new/page.tsx, app/jobs/actions.ts, app/jobs/[id]/page.tsx, app/jobs/[id]/timeline.tsx
  app/api/jobs/[id]/stream/route.ts   SSE
  live/hub.ts       one LISTEN client per process
  live/timeline.ts  foldTimeline() (pure; server render and client)
  services.ts       + tasks(), hub()
packages/github/    step 7: app.ts (JWT, installation tokens), manifest.ts, push.ts (Git Data API), pulls.ts
```

Cada pregunta común se responde en un solo archivo:

- "¿Por qué cayó una línea dos veces?" `turn-log.ts`.
- "¿Qué hace la tarea después?" `core/turns.ts`.
- "¿En qué se convirtió la actualización del agente?" `driver/src/bin/core.ts`.
- "¿Qué ve el navegador?" `db/feed.ts` y `web/live/timeline.ts`.

### 1. La unión de eventos (`packages/events`)

```ts
// define.ts
export type StreamKind = "job" | "attempt" | "turn" | "delivery";
export interface EventSpec<T extends string = string, S extends z.ZodType = z.ZodType> {
  readonly type: T; readonly version: number; readonly stream: StreamKind; readonly payload: S;
}
export function defineEvent<T extends string, S extends z.ZodType>(stream: StreamKind, type: T, version: number, payload: S): EventSpec<T, S>;
```

`stream` es el único campo detrás de dos garantías:

- `insertEvents` rechaza un evento en el tipo de stream equivocado.
- Solo las especificaciones con `stream: "turn"` pueden aparecer en una línea de log, así que una línea no puede falsificar `job.stage_changed`.

```ts
// limits.ts: one list. The zod .max() values and the driver's clip() read the same constants.
export const TEXT_MAX = 16_000, MESSAGE_PART_MAX = 4_000, PREVIEW_MAX = 8_000, TITLE_MAX = 500, SUMMARY_MAX = 2_000, ID_MAX = 200;
export const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);
```

```ts
// agent.ts: everything on turn:<id>. Every variant is one log line and one stored row. Payload fields are snake_case, like move_id.
const id = z.string().min(1).max(ID_MAX);
const count = z.number().int().nonnegative();

export const StageReport = z.discriminatedUnion("stage", [
  z.strictObject({ stage: z.literal("waiting"), summary: z.string().max(SUMMARY_MAX),
                   question: z.strictObject({ text: z.string().max(SUMMARY_MAX), options: z.array(z.string().max(TITLE_MAX)).min(2).max(3) }) }),
  ...REPORTED_STAGES.filter((s) => s !== "waiting").map((stage) => z.strictObject({ stage: z.literal(stage), summary: z.string().max(SUMMARY_MAX) })),
]);
export const PrRequest = z.strictObject({ title: z.string().min(1).max(200), body: z.string().max(TEXT_MAX) });

export const sessionReady   = defineEvent("turn", "session.ready", 1, z.strictObject({ harness: z.literal("claude"), harness_version: id, session_id: id, resumed: z.boolean(), mode: id }));
export const promptSent     = defineEvent("turn", "prompt.sent", 1, z.strictObject({ input_id: id, source: z.enum(["turn", "steer"]), text: z.string().max(TEXT_MAX) }));
/** Coalesced text: flushed on a role change, any non-chunk update, 1 s after the first buffered char, MESSAGE_PART_MAX chars, or the prompt's end. Parts concatenate by message_id. */
export const agentMessage   = defineEvent("turn", "agent.message", 1, z.strictObject({ message_id: id, part: count, role: z.enum(["assistant", "thought"]), text: z.string().max(MESSAGE_PART_MAX) }));
export const agentPlan      = defineEvent("turn", "agent.plan", 1, z.strictObject({ entries: z.array(z.strictObject({ content: z.string().max(TITLE_MAX), status: z.enum(["pending", "in_progress", "completed"]) })).max(50) }));
export const toolStarted    = defineEvent("turn", "tool.started", 1, z.strictObject({ call_id: id, title: z.string().max(TITLE_MAX), kind: id, input: z.string().max(PREVIEW_MAX) }));
export const toolFinished   = defineEvent("turn", "tool.finished", 1, z.strictObject({ call_id: id, status: z.enum(["completed", "failed"]), output: z.string().max(PREVIEW_MAX),
                                diffs: z.array(z.strictObject({ path: z.string().max(1000), added: count, removed: count })).max(50) }));
export const permissionDecided = defineEvent("turn", "permission.decided", 1, z.strictObject({ call_id: id, title: z.string().max(TITLE_MAX), decision: z.enum(["allow", "deny"]), reason: z.string().max(TITLE_MAX) }));
export const stageReported  = defineEvent("turn", "stage.reported", 1, StageReport);
export const prRequested    = defineEvent("turn", "pr.requested", 1, PrRequest);
/** The session's cumulative cost after a usage_update that carried one, written only when it changed. Raw fact; turnCost() derives the turn's number. */
export const agentUsage     = defineEvent("turn", "agent.usage", 1, z.strictObject({ session_cost_usd: z.number().nonnegative(), context_used: count, context_size: count }));
export const controlReceived = defineEvent("turn", "control.received", 1, z.strictObject({ control_id: id, control: z.enum(["stop", "cancel", "steer"]) }));
export const driverNotice   = defineEvent("turn", "driver.notice", 1, z.strictObject({ level: z.enum(["info", "warn", "error"]), code: id, message: z.string().max(SUMMARY_MAX) }));
/** The terminal line. Always last, exactly once in a complete log. stopped_by names the control that stopped it (e.g. "deadline"). */
export const driverFinished = defineEvent("turn", "driver.finished", 1, z.strictObject({
  stop: StopReason, stopped_by: id.nullable(),
  tokens: z.strictObject({ input: count, output: count, cache_read: count, cache_write: count }),
  error: z.string().max(SUMMARY_MAX).nullable(),
}));
/** Written by the ingester, never by the driver: a well-formed line whose type or payload this build does not accept. Keeps seq dense. */
export const lineRejected   = defineEvent("turn", "line.rejected", 1, z.strictObject({ type: z.string().max(64), reason: z.enum(["unknown_type", "bad_payload"]), detail: z.string().max(SUMMARY_MAX) }));
```

```ts
// factory.ts: written by web and workflows. The first four exist today (moved, versions unchanged); the rest are new.
export const jobClaimed      = defineEvent("job", "job.claimed", 1, /* unchanged */);
export const jobStageChanged = defineEvent("job", "job.stage_changed", 1, /* unchanged */);
export const jobStageRefused = defineEvent("job", "job.stage_refused", 1, z.strictObject({ from: Stage, to: Stage, cause: Cause, move_id: id, reason: z.string().max(TITLE_MAX) }));
export const attemptStarted  = defineEvent("attempt", "attempt.started", 1, z.strictObject({}));
export const deliveryRecorded = defineEvent("delivery", "delivery.recorded", 1, /* unchanged */);
// all on attempt:<job>#<n>
export const turnRequested   = defineEvent("attempt", "turn.requested", 1, z.strictObject({ turn_id: TurnId, n: z.number().int().positive(), kind: TurnKind, prompt: z.string().max(TEXT_MAX), model: id.nullable() }));
export const turnDispatched  = defineEvent("attempt", "turn.dispatched", 1, z.strictObject({ turn_id: TurnId, generation: z.number().int().positive(), run_id: id }));
export const sandboxReserved = defineEvent("attempt", "sandbox.reserved", 1, z.strictObject({ name: z.string().max(64) }));
export const sandboxAttached = defineEvent("attempt", "sandbox.attached", 1, z.strictObject({ name: z.string().max(64), sandbox_id: SandboxId, snapshot_id: SnapshotId }));
export const workspacePrepared = defineEvent("attempt", "workspace.prepared", 1, z.strictObject({ path: z.string().max(300), base_sha: z.string().regex(/^[0-9a-f]{40}$/), mode: z.enum(["scratch", "clone"]) }));
export const turnStarted     = defineEvent("attempt", "turn.started", 1, z.strictObject({ turn_id: TurnId, run_id: id, sandbox_id: SandboxId, deadline: z.iso.datetime({ offset: true }) }));
export const turnEnded       = defineEvent("attempt", "turn.ended", 1, z.strictObject({ turn_id: TurnId, outcome: TurnOutcome, last_seq: count, cost_usd: z.number().nonnegative().nullable() }));
export const prDispatched    = defineEvent("attempt", "pr.dispatched", 1, z.strictObject({ turn_id: TurnId, request_seq: z.number().int().positive().nullable(), run_id: id }));
export const prOpened        = defineEvent("attempt", "pr.opened", 1, z.strictObject({ turn_id: TurnId, number: z.number().int().positive(), url: z.url(), head_sha: z.string().regex(/^[0-9a-f]{40}$/) })); // step 7
```

```ts
// registry.ts: two source lists (one per file); everything else is derived from them.
export const LINE_SPECS = [sessionReady, promptSent, agentMessage, agentPlan, toolStarted, toolFinished, permissionDecided,
  stageReported, prRequested, agentUsage, controlReceived, driverNotice, driverFinished] as const;     // what a log line may carry
export const TURN_SPECS = [...LINE_SPECS, lineRejected] as const;                                        // everything on turn:<id>
export const FACTORY_SPECS = [jobClaimed, jobStageChanged, jobStageRefused, attemptStarted, deliveryRecorded, turnRequested,
  turnDispatched, sandboxReserved, sandboxAttached, workspacePrepared, turnStarted, turnEnded, prDispatched, prOpened] as const;
export const EVENT_SPECS = [...TURN_SPECS, ...FACTORY_SPECS] as const;
export function specFor(type: string): (typeof EVENT_SPECS)[number] | undefined;
type Of<S> = S extends EventSpec<infer T, infer P> ? { type: T; payload: z.infer<P> } : never;
export type AgentEvent = Of<(typeof LINE_SPECS)[number]>;
export type TurnEvent = Of<(typeof TURN_SPECS)[number]>;
export type FactoryEvent = Of<(typeof FACTORY_SPECS)[number]>;
export type StoredEvent = TurnEvent | FactoryEvent;
```

Una prueba de registry importa cada export de `agent.ts` y `factory.ts` y encuentra cada `EventSpec`. Falla en estos casos:

- falta una especificación en `EVENT_SPECS`;
- un tipo se repite;
- una entrada de `LINE_SPECS` o `TURN_SPECS` tiene un `stream` distinto de `"turn"`;
- una entrada de `FACTORY_SPECS` tiene `"turn"`.

Eso protege las dos listas escritas a mano.

`core/turns.ts` gana el vocabulario que necesitan tanto el paquete de eventos como la máquina de estados. `core` no puede importar `events`:

```ts
export const StopReason = z.enum(["end_turn", "cancelled", "max_tokens", "max_turn_requests", "refusal", "stopped", "agent_exited", "error"]);
export const TurnOutcome = z.enum(["done", "cancelled", "failed_agent", "failed_lost", "failed_start", "failed_protocol", "failed_sandbox", "stopped_deadline"]);
/** The one mapping from an outcome to TURN_TRANSITIONS' terminal state and its stage effect. A total Record: a new outcome fails the build. */
export const OUTCOMES = {
  done:             { state: "done",      failsJob: false },
  cancelled:        { state: "cancelled", failsJob: false },
  failed_agent:     { state: "failed",    failsJob: true },
  failed_lost:      { state: "failed",    failsJob: true },
  failed_start:     { state: "failed",    failsJob: true },
  failed_protocol:  { state: "failed",    failsJob: true },
  failed_sandbox:   { state: "failed",    failsJob: true },
  stopped_deadline: { state: "failed",    failsJob: true },
} as const satisfies { [O in TurnOutcome]: { state: "done" | "cancelled" | "failed"; failsJob: boolean } };
/** end_turn → done; cancelled → cancelled; stopped → stopped_by "deadline" ? stopped_deadline : cancelled; the rest → failed_agent. */
export function outcomeOf(finished: { stop: StopReason; stoppedBy: string | null }): TurnOutcome;
/** Null when no cost was ever reported. A session cost that went down counts as the whole final value. */
export function turnCost(prior: number | null, final: number | null): number | null;
```

### 2. El formato de línea de log y el protocolo de follow

**Encapsulado.** Un objeto JSON por línea, terminado en `\n`, escrito con una sola llamada `write(2)` sobre un descriptor `O_APPEND`:

```
{"v":1,"seq":7,"at":"2026-11-24T10:02:11.120Z","type":"tool.started","p":{"call_id":"toolu_01","title":"Write hello.txt","kind":"edit","input":"{\"path\":\"hello.txt\"}"}}
```

- `encodeLine(seq, at, event)` valida `p` con la especificación. Escapa cada unidad de código UTF-16 fuera de `0x20..0x7E` como `\uXXXX`: caracteres de control, DEL, texto no ASCII y cada mitad de un par sustituto. La línea es por tanto ASCII imprimible puro sin `\n` crudos, y `line.length === Buffer.byteLength(line)`.
- `MAX_LINE_BYTES = 200_000`, que está por debajo del límite de payload de 256 KiB del almacén. El driver recorta cada campo de texto a su máximo en `limits.ts` antes de codificar. Si una línea sigue siendo demasiado larga, escribe `driver.notice { code: "line_too_long" }` en su lugar.
- **Cada línea es durable.** No hay línea delta solo-en-vivo en la Fase 1. Así que `seq` es el número de línea: la línea `k` es la que sigue al `(k-1)`-ésimo salto de línea. `seq` empieza en 1 y aumenta exactamente en 1 por línea.
- La línea terminal es `driver.finished`. No sigue nada después.

**`parseLine(raw): ParsedLine`** funciona en tres niveles:

```ts
export type ParsedLine =
  | { kind: "event"; seq: number; event: AgentEvent }
  | { kind: "rejected"; seq: number; type: string; reason: "unknown_type" | "bad_payload"; detail: string };   // stored as line.rejected
export class LineProtocolError extends Error { constructor(readonly code: "non_ascii" | "oversize" | "bad_json" | "bad_envelope" | "version", detail: string) }
```

- Un encapsulado roto lanza `LineProtocolError`: no ASCII, demasiado grande, no JSON, falta o es inválido `v`, `seq`, `at`, `type` o `p`, o `v ≠ 1`. El turno termina en `failed_protocol`, porque los offsets y la numeración ya no son confiables.
- Un encapsulado bueno con un `type` desconocido o un payload que falla su especificación pasa a `rejected`. El ingestor guarda `line.rejected` en ese `seq`, así la numeración sigue densa y el turno continúa. Un driver más nuevo hablando con una compilación más vieja del workflow pierde detalle, no el turno.
- En otro caso devuelve `event`.

**Lo que hace idempotente la reingesta: la posición de la línea.**

- La línea `seq` del turno `t` se añade a `turn:<t>` con `expectedVersion: seq - 1` y clave de idempotencia `turn:<t>#<seq>`.
- Una segunda ingesta de la misma línea choca con la clave. Devuelve la primera fila con `inserted: false`, y no pasa nada más.
- Una línea saltada hace fallar el siguiente append con `VersionConflict`, de forma visible.

Así la clave de idempotencia da "sin duplicados" y la valla de versión da "sin huecos", y ambas viven en la base de datos. Si una segunda compilación guardara otro tipo en el mismo `seq`, por ejemplo `line.rejected` frente a un evento ya parseado, **la primera fila almacenada es la verdad**. `appendTurnLines` trata esa fila como `inserted: false` y no lanza error.

**El cursor es `turnHead(turnId)`**, que es `max(stream_version)` de `turn:<t>`. Ninguna columna lo guarda, y nada más lo escribe. Los offsets de bytes existen solo dentro del proceso follower.

**Rutas** (privadas de `packages/driver/src/protocol.ts`; `FACTORY_ROOT` es por defecto `/opt/factory`, y las pruebas lo sobrescriben):

```
/opt/factory/driver/<sha12>/driver.js, report-mcp.js     content-addressed bundles (root, 0755/0644)
/opt/factory/turns/<turnId>/                              root:root 0755. The agent (runner) can read but not write
  input.json      TurnInput, uploaded by the host
  owner.json      { pid, start_ticks, boot_id, protocol, started_at }: link(2) claim, never removed
  agent.pid       { pgid } of the agent's process group, written after spawn (for reap)
  events.jsonl    the log, root:root 0644
  report.sock     UDS, root:runner 0660
  control/        <controlId>.json files uploaded by the host
  driver.err      the driver's stderr
  out/            step 7 change sets
```

**Comandos** (construidos solo por `protocol.ts`, ejecutados solo mediante `DriverHost`):

| Comando | Comportamiento | Resultado |
|---|---|---|
| `node driver.js start <turn>` | falta `input.json` → `no_input`. `protocol` incorrecto → `protocol_mismatch`. `ownerState` vivo → `running`. Muerto con línea terminal → `finished`. Muerto sin ella → `lost` (nunca se reinicia). Ausente → lanza `driver.js run <turn>` separado (`setsid`, stdio a `driver.err`, `unref`), luego espera hasta 10 s por `owner.json` → `started`, si no `start_failed` con el final de `driver.err` | una línea JSON `StartResult` |
| `node driver.js run <turn>` | Reclama el turno: escribe `owner.json.<pid>`, luego le aplica `link()` para convertirlo en `owner.json`. En `EEXIST` sale con 0 sin lanzar nada. Después ejecuta el turno (ver §3) | (separado) |
| `node driver.js follow <turn> --after <seq> --max-ms <ms>` | **Un visor puro: nunca inicia nada.** Se salta `after` líneas completas (cuenta saltos de línea y comprueba que el `seq` de la siguiente línea sea `after + 1`). Cada 200 ms imprime líneas completas nuevas y guarda cualquier cola parcial. Sale con `finished` justo después de imprimir `driver.finished`. Si no llegan bytes nuevos y el owner está muerto: lee una vez más hasta EOF, imprime las líneas completas, descarta una cola rota y sale con `lost` (o `finished` si la última línea era terminal). Owner ausente → `not_started`. `--max-ms` agotado → `paused` | stdout = líneas; código de salida `FOLLOW_EXIT` |
| `node driver.js reap <turn>` | SIGTERM, luego SIGKILL a los 5 s, al grupo de procesos del agente según `agent.pid` y al grupo de procesos del propio driver si sigue vivo. Seguro en cualquier estado | JSON |
| `node driver.js changes --base <sha> --max-files N --max-bytes M` | Paso 7. Escribe `out/changes-<nonce>.json` e imprime su ruta y tamaño. El host lo descarga con `readFile`, porque el exec con búfer guarda solo 256 KiB | JSON |

```ts
export const FOLLOW_EXIT = { finished: 0, paused: 64, lost: 65, notStarted: 66, protocolMismatch: 67 } as const;   // off 1/2/126/127/137
export const FOLLOW_SEGMENT_MS = 10 * 60_000;
```

**Vitalidad sin `pgrep`.** El owner está vivo cuando `/proc/sys/kernel/random/boot_id` coincide con `boot_id` y `/proc/<pid>/stat` existe con los mismos ticks de inicio (campo 22). Esto sobrevive a la reutilización de pid y a un reinicio, y la suspensión no lo engaña, porque la suspensión conserva los procesos y el uptime (S1).

**Por qué segmentos acotados.**

- El follower remoto sale en `--max-ms`, y el host se vuelve a enganchar de inmediato. Reengancharse es por tanto el camino normal cada 10 minutos, no un camino solo para caídas.
- Un límite desconocido de Render para la longitud del exec solo añade un reenganche.
- Una tarea eliminada deja como máximo un follower huérfano. Ese follower mantiene despierto al sandbox como máximo 10 minutos más, más el timeout de inactividad de 15 minutos, que es mucho mayor que el backoff de reintentos de Render (5 + 10 + … ≤ 315 s).
- El `timeoutMs` del cliente es `FOLLOW_SEGMENT_MS + 60 s`.

### 3. El driver (en el sandbox)

**Modelo de procesos.**

```
exec (short, by host.start)  node driver.js start <t>
                                 └─ spawn(detached) node driver.js run <t>      ← claims owner.json via link(2); root
                                        ├─ spawn(uid/gid = runner, own pgid) claude-agent-acp    (ACP over stdio)
                                        │     └─ node /opt/factory/driver/<sha>/report-mcp.js     (stdio MCP; runner) ──► report.sock
                                        ├─ LogWriter → events.jsonl
                                        └─ polls control/ every 500 ms
exec (held, by host.follow)  node driver.js follow <t> --after <s> --max-ms 600000   ← a viewer; many may overlap harmlessly
```

- **Una encarnación del driver por turno, para siempre.** `owner.json` nunca se elimina. Dos llamadas `start` concurrentes, desde una tarea zombi y su reintento, pueden lanzar `run` ambas, pero exactamente una gana el link. Un driver perdido nunca se reinicia. Su turno termina `failed_lost`, y un turno posterior puede reanudar la sesión.
- **El agente corre como `runner`.** El driver lo lanza con las opciones `uid` y `gid` de `spawn` de Node y un entorno explícito: `HOME=/home/runner`, `PATH`, `IS_SANDBOX=1`, `ANTHROPIC_API_KEY` (desde el entorno del sandbox), y `ANTHROPIC_MODEL` (desde `input.model`, cuando está puesto). El driver, su log y `/opt/factory` pertenecen a root, así que el agente puede leer su log pero no puede falsificarlo ni truncarlo, y no puede señalar al driver (§9). El servidor MCP de reportes es hijo del agente, así que también corre como `runner`. Por eso se comunica con el driver por un socket en vez de escribir el log.
- **Node, no Bun.** S3 demostró el SDK ACP y el lanzamiento en Node 24, y la instantánea lo tiene. Ambos SDKs van incluidos en los bundles, así que nada queda acoplado a las versiones de `node_modules` de la instantánea. `claude-agent-acp` es el binario global de la instantánea (0.110.1).

**`TurnInput`** (`protocol.ts`; el host lo sube; se deriva solo de hechos, así que un reintento sube los mismos bytes):

```ts
export const TurnInput = z.strictObject({
  protocol: z.literal(DRIVER_PROTOCOL),          // 1
  turn_id: TurnId,
  input_id: z.string().max(ID_MAX),               // = turn_id for the first prompt; a steer's control id later
  prompt: z.string().min(1).max(TEXT_MAX),        // turnPrompt(kind, task): the preamble names report_stage and request_pr
  resume: z.strictObject({ session_id: z.string().max(ID_MAX) }).nullable(),  // from the DB (attempts.session_id), never the sandbox. null in Phase 1
  cwd: z.string().regex(/^\/workspace\/[\w.-]+$/),
  model: z.string().max(100).nullable(),
});
export const ControlMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("stop"), control_id: z.string().max(100), reason: z.enum(["deadline", "job_stopped"]) }),  // Phase 1
  z.strictObject({ type: z.literal("cancel"), control_id: z.string().max(100) }),                                             // Phase 3
  z.strictObject({ type: z.literal("steer"), control_id: z.string().max(100), message: z.string().min(1).max(TEXT_MAX) }),    // Phase 3
]);
```

**El reducer puro** (`bin/core.ts`). Mantiene la tabla de rarezas de S3 comprobable desde fixtures grabadas sin un proceso, un SDK ni un sandbox:

```ts
export type DriverState = {
  phase:
    | { kind: "initializing" }
    | { kind: "loading"; sessionId: string }            // session/load in flight: every session/update is replayed history, dropped
    | { kind: "creating" }
    | { kind: "setting_mode"; sessionId: string }
    | { kind: "prompting"; sessionId: string; inputId: string; request: RequestId }
    | { kind: "cancelling"; sessionId: string; reason: ControlMessage; killAt: number }
    | { kind: "ended" };
  open: { messageId: string; role: "assistant" | "thought"; text: string; part: number; since: number } | null;
  tools: ReadonlyMap<string, { title: string; kind: string }>;
  messages: number;                       // m1, m2, …
  lastCost: number | null;
  unknownKinds: ReadonlySet<string>;      // one driver.notice per unknown update kind
};
export type DriverInput =
  | { kind: "boot"; input: TurnInput; profile: HarnessProfile; now: number }
  | { kind: "acp.response"; request: RequestId; result: unknown }
  | { kind: "acp.error"; request: RequestId; message: string }
  | { kind: "acp.update"; update: unknown }                          // parsed inside by a private zod schema of the fields we read
  | { kind: "acp.permission"; request: RequestId; toolCall: unknown; options: unknown }
  | { kind: "report"; request: ReportRequest }                       // already parsed at the socket boundary
  | { kind: "control"; message: ControlMessage }
  | { kind: "agent.exit"; code: number | null; signal: string | null }
  | { kind: "tick"; now: number };
export type DriverOutput =
  | { kind: "emit"; event: AgentEvent; replyTo?: ReportConnectionId }   // the shell writes the line, then answers the report with its seq
  | { kind: "reportError"; replyTo: ReportConnectionId; error: string }
  | { kind: "acp.request"; request: RequestId; method: "initialize" | "session/new" | "session/load" | "session/set_mode" | "session/prompt"; params: unknown }
  | { kind: "acp.notify"; method: "session/cancel"; params: { sessionId: string } }
  | { kind: "acp.permissionReply"; request: RequestId; optionId: string }
  | { kind: "killAgent" }
  | { kind: "exit" };
export function driverStep(state: DriverState, input: DriverInput): { state: DriverState; out: readonly DriverOutput[] };
export const initialDriverState: DriverState;
```

El ciclo de vida ACP, tal como lo codifica `driverStep`:

1. `boot` → `initialize` (protocolo v1, `fs: false`, `terminal: false`).
2. Si `resume` está puesto y el agente anuncia `loadSession` → `session/load` (fase `loading`). Si no → `session/new` (fase `creating`). `mcpServers` siempre contiene `{ name: "factory", command: "node", args: [bundle/report-mcp.js], env: [{ name: "FACTORY_REPORT_SOCKET", value: paths.socket }] }`.
3. Una carga fallida vuelve a `session/new` y emite `driver.notice warn`. Una carga que tiene éxito pone `resumed: true`.
4. Cuando `session/new` se resuelve → `session/set_mode bypassPermissions`. **Un fallo es fatal para el turno:** el driver emite `driver.notice error`, luego `driver.finished { stop: "error" }`. Esto detecta una instantánea rota en vez de correr sin supervisión en `auto`.
5. Emitir `session.ready`, luego `prompt.sent`, luego enviar `session/prompt`.
6. Un `acp.update` que llega mientras está en `loading` se descarta, porque es historial reproducido (S3). Cualquier otra actualización se normaliza mediante la tabla de abajo.
7. Cuando el prompt se resuelve: vaciar el mensaje abierto, emitir `agent.usage` si el costo cambió, emitir `driver.finished { stop: stopReason, tokens }`, luego `exit`. Los tokens vienen de `_meta.quota.model_usage` sumados sobre los modelos cuando están presentes, si no de `usage` (esto corrige los prompts cancelados).
8. `control stop`: emitir `control.received`, enviar `session/cancel`, y entrar en la fase `cancelling` con `killAt = now + 30 s`. Cuando el prompt se resuelve como `cancelled`, el driver escribe `driver.finished { stop: "stopped", stopped_by: control_id }`. Un `tick` después de `killAt` emite `killAgent` y luego el mismo `driver.finished`.
9. `agent.exit` mientras la fase no es `ended`: vaciar el mensaje abierto, luego `driver.finished { stop: "agent_exited", error }` y `exit`.
10. Un error no capturado en el shell escribe un `driver.finished { stop: "error" }` en el mejor esfuerzo. Si incluso eso falla, el follower informa `lost`.

| `sessionUpdate` de ACP | Línea |
|---|---|
| `agent_message_chunk`, `agent_thought_chunk` | se acumulan en `open`. Se vacían como `agent.message` (parte n) al cambiar de rol, ante una actualización que no es chunk, ante un `tick` 1 s después de `since`, a los 4 000 caracteres o al final del prompt |
| `tool_call` | `tool.started` (`input` = `JSON.stringify(rawInput)` recortado) |
| `tool_call_update` con `completed` / `failed` | `tool.finished` (`diffs` de `content[].type === "diff"`, contados en líneas). Un `call_id` no visto recibe un `tool.started` antes. `in_progress` se descarta |
| `plan` | `agent.plan` (un plan idéntico consecutivo se descarta) |
| `usage_update` con `cost` | `agent.usage`, solo cuando `cost.amount ≠ lastCost` |
| `user_message_chunk`, `available_commands_update`, `config_option_update`, `session_info_update`, `current_mode_update`, `usage_update` sin costo | nada |
| cualquier otra cosa | un `driver.notice { code: "unknown_update" }` por tipo por turno |

Política de permisos: permitir la primera opción `allow_once` o `allow_always` y emitir `permission.decided`. Bajo `bypassPermissions` no llegan peticiones (S3). La política existe para el modo `default` y harnesses posteriores. Las reglas de denegación llegan con el playbook.

```ts
// bin/claude.ts
export type HarnessProfile = { harness: "claude"; command: readonly string[]; env: Readonly<Record<string, string>>; modeAfterNew: string | null; user: string | null };
export const CLAUDE: HarnessProfile = { harness: "claude", command: ["claude-agent-acp"], env: { IS_SANDBOX: "1" }, modeAfterNew: "bypassPermissions", user: "runner" };
// Tests and LocalSandbox override command and user through FACTORY_AGENT_COMMAND / FACTORY_AGENT_USER, read only in bin/main.ts.

// bin/log.ts
export class LogWriter {
  static open(path: string): LogWriter;                // refuses a non-empty file: one incarnation per turn
  event(event: AgentEvent, at: Date): number;          // assigns seq, encodeLine, one write(2); returns seq (synchronous)
  close(): void;                                       // fsync
}
// bin/claim.ts
export type Owner = { pid: number; start_ticks: number; boot_id: string; protocol: number; started_at: string };
export function claimTurn(paths: TurnPaths, self: Owner): "claimed" | "taken";
export function ownerState(paths: TurnPaths): { kind: "absent" } | { kind: "alive"; owner: Owner } | { kind: "dead"; owner: Owner };
```

**El socket de reportes.** El driver sirve `paths.socket`. Cada conexión lleva una línea JSON `ReportRequest` en cada sentido:

```ts
export const ReportRequest = z.discriminatedUnion("tool", [
  z.strictObject({ tool: z.literal("report_stage"), args: StageReport }),
  z.strictObject({ tool: z.literal("request_pr"), args: PrRequest }),
]);
export type ReportReply = { ok: true; seq: number } | { ok: false; error: string };
```

- El shell parsea la petición en la frontera y se la pasa a `driverStep`. Escribe el `emit` resultante, y solo entonces responde `{ ok: true, seq }`.
- `report-mcp` convierte la respuesta en el texto de herramienta `Recorded as event <seq>.` Una llamada inválida se convierte en un error de herramienta que nombra el problema de zod, para que el agente pueda corregirlo.
- Si el socket no está, la herramienta responde "The factory is not listening. End your turn."
- Las descripciones de las herramientas están escritas para `ToolSearch`:
  - `report_stage`: "Report the job's current stage. Call it at every stage change."
  - `request_pr`: "Ask the factory to open a pull request for the work in this checkout. Call it once, when the work is done and checks pass. Then end your turn."

**Steer e interrupción (solo la costura).** Ambos llegan igual que el `stop` de la Fase 1: un `ControlMessage` subido a `control/<controlId>.json`. El driver parsea cada archivo nuevo. Un archivo que aún no parsea se reintenta hasta 5 s y luego se ignora con un aviso. El driver registra `control.received` y procesa los ids en orden alfabético. Como el log registra cada id aplicado, un rescan nunca aplica un control dos veces. En la Fase 1, `cancel` y `steer` son ramas `driver.notice warn "not supported"` de un switch exhaustivo. En la Fase 3, steer es `cancelling` con un prompt de seguimiento en la misma sesión.

### 4. La tarea de Workflow

#### 4.1 La máquina de estados (`packages/core/src/turns.ts`)

```ts
export type SandboxSlot =
  | { state: "none"; name: string }
  | { state: "reserved"; name: string }
  | { state: "attached"; name: string; sandboxId: SandboxId };

/** Everything runTurn decides from, folded by loadTurnProgress from attempt:<job>#<n> and the head of turn:<id>. */
export type TurnProgress = {
  job: { id: JobId; key: string; repo: RepoFullName };
  attempt: AttemptNumber;
  attemptVersion: number;                       // the attempt stream's head: expectedVersion for the next fact
  sandbox: SandboxSlot;                         // name = sandboxNameOf(job, attempt), deterministic
  workspace: { path: string; baseSha: string } | null;
  turn: {
    id: TurnId; n: number; kind: TurnKind; prompt: string; model: string | null;
    state: TurnState;                           // turn.requested → pending, turn.started → running, turn.ended → OUTCOMES[o].state
    deadline: Date | null;                      // from turn.started; a retry never gets a fresh deadline
    ingestedSeq: number;                        // turnHead(turn)
    finished: { stop: StopReason; stoppedBy: string | null } | null;   // the ingested driver.finished
    sessionCostUsd: number | null;              // last agent.usage of this turn
    priorSessionCostUsd: number | null;         // last ended turn on the same session (null in Phase 1)
    outcome: TurnOutcome | null;
    prRequestSeq: number | null;                // last pr.requested of this turn (title and body for the PR; not a gate)
    prDispatched: boolean;
  };
};

export type TurnStep =
  | { kind: "reserve_sandbox"; name: string }
  | { kind: "attach_sandbox"; name: string }
  | { kind: "prepare_workspace"; sandboxId: SandboxId }
  | { kind: "start_turn"; sandboxId: SandboxId }
  | { kind: "follow"; sandboxId: SandboxId; after: number; deadline: Date }
  | { kind: "end_turn"; outcome: TurnOutcome }
  | { kind: "dispatch_pr"; requestSeq: number | null }
  | { kind: "finished"; outcome: TurnOutcome };

/** Pure and total. The same progress always yields the same step, which is what makes every retry converge. */
export function nextTurnStep(p: TurnProgress, now: Date): TurnStep;
```

Las filas se comprueban en orden, y gana la primera coincidencia:

| Progreso | Paso |
|---|---|
| `turn.state` terminal, resultado `done`, `prDispatched` falso | `dispatch_pr(prRequestSeq)` |
| `turn.state` terminal | `finished` |
| `finished` puesto | `end_turn(outcomeOf(finished))` |
| sandbox `none` | `reserve_sandbox` |
| sandbox `reserved` | `attach_sandbox` |
| `workspace` null | `prepare_workspace` |
| `turn.state` `pending` | `start_turn` |
| `turn.state` `running` | `follow(after: ingestedSeq, deadline)` |

`follow` puede devolver un resultado que viene del sandbox en vez del log: `lost`, `not_started`, `protocol_mismatch`, un error de protocolo, que el sandbox desapareció, o el plazo duro. Una recarga no vería ese resultado, así que `performTurnStep` lo convierte directamente en `end_turn`. `end_turn` es idempotente por su clave, así que una caída en medio converge.

#### 4.2 Hechos y efectos secundarios (`recordTurnFact` en `packages/db/src/turns.ts`)

```ts
export type TurnFact =
  | { kind: "sandbox_reserved"; name: string }
  | { kind: "sandbox_attached"; name: string; sandboxId: SandboxId; snapshotId: SnapshotId }
  | { kind: "workspace_prepared"; path: string; baseSha: string; mode: "scratch" | "clone" }
  | { kind: "turn_started"; runId: string; sandboxId: SandboxId; deadline: Date }
  | { kind: "turn_ended"; outcome: TurnOutcome; lastSeq: number; costUsd: number | null }
  | { kind: "pr_dispatched"; requestSeq: number | null; runId: string };

/**
 * The only writer of turn lifecycle facts. One transaction: append to attempt:<job>#<n> with
 * expectedVersion = progress.attemptVersion and the fact's derived key, then, only if inserted,
 * the fact's effect (turn_ended with OUTCOMES[o].failsJob → moveStage(failed, "turn_failed:<turn>")).
 * "conflict": someone else wrote first; the caller reloads. "already": the key existed.
 */
export async function recordTurnFact(db: Db, p: TurnProgress, fact: TurnFact): Promise<"recorded" | "already" | "conflict">;
export async function loadTurnProgress(db: Queryable, turn: TurnId): Promise<TurnProgress>;
```

| Paso | Hecho antes del efecto secundario | Efecto secundario | Hecho después | Por qué un reintento o un zombi es seguro |
|---|---|---|---|---|
| `reserve_sandbox` | `sandbox.reserved { name }`, clave `sandbox-reserved:<job>#<a>` | ninguno | | cercado, con clave |
| `attach_sandbox` | (reservado) | `listFirstPage({ name, status: [creating, running, suspending, suspended, resuming] })`. Adoptar el primero, o `create({ name, source: { kind: "snapshot", snapshotId }, networkPolicy: JOB_EGRESS, env })`. Luego `waitUntilRunning` | `sandbox.attached { sandbox_id, snapshot_id }`, clave `sandbox-attached:<job>#<a>` | Una caída después de create se encuentra por nombre. Si un zombi y un reintento crean ambos, la valla elige un ganador, y el perdedor recarga, ve el id del ganador y **termina el suyo propio** |
| `prepare_workspace` | (adjuntado) | `host.install()`, luego el workspace (scratch o clone, abajo) | `workspace.prepared { path, base_sha, mode }`, clave `workspace-prepared:<job>#<a>` | Un `.git` existente con un `HEAD` resoluble se reutiliza. El driver aún no ha empezado, así que `HEAD` sigue siendo la base |
| `start_turn` | (preparado) | `host.putInput(turn, inputOf(p))`, los mismos bytes cada vez | `turn.started { run_id, sandbox_id, deadline = now + TURN_DEADLINE }`, clave `turn-started:<turn>` | la subida converge, y el hecho está cercado |
| `follow` | `turn.started` | `host.start` (idempotente), luego segmentos de follow. El driver empieza aquí | por línea: filas de `turn:<t>` y efectos de etapa, en la misma transacción | la cabeza del stream es el cursor, y la reclamación es `link(2)` |
| `end_turn` | | `host.reap` primero cuando el resultado fue `lost` o el plazo duro | `turn.ended { outcome, last_seq, cost_usd }`, clave `turn-ended:<turn>`, más `moveStage(failed)` cuando `failsJob` | la clave devuelve la primera. Los efectos corren solo cuando la fila se insertó |
| `dispatch_pr` | ninguno | `tasks.start("openPr", [{ job, attempt, turn_id, request_seq }], "openPr:<turn>")` | `pr.dispatched { request_seq, run_id }`, clave `pr-dispatched:<turn>` | Render deduplica la clave y devuelve el primer run. El hecho evita que el paso se elija otra vez |

`dispatch_pr` es el único paso cuyo hecho viene *después* de su efecto secundario. Con el hecho primero, una caída dejaría el turno despachado sin run, y el paso nunca se volvería a elegir. La clave de idempotencia hace seguro repetir el efecto secundario, y el id de run que devuelve es el payload del hecho.

Los demás hechos vienen *antes* de sus efectos secundarios. Por ejemplo, el nombre del sandbox se guarda antes de create (prd §6.1: "su id se guarda en el trabajo antes de crearlo").

**Especificación del sandbox del trabajo.**

- `source`: la fila `ready` más reciente de `base_snapshots` para `baseProvision().hash`. Si no hay ninguna, el turno termina `failed_start` con el aviso "no base snapshot; run buildBaseSnapshot".
- `networkPolicy` es una allow-list: `api.anthropic.com`, `registry.npmjs.org`, `github.com`, `codeload.github.com`.
- `env`: `{ ANTHROPIC_API_KEY }`.
- `idleTimeoutSeconds` 900; `timeoutSeconds` se deja en el valor por defecto de la API de 24 h.
- `sandboxNameOf(job, attempt)` es `fx-` más 24 caracteres base32 de `sha256(job#attempt)`.

**Modos de workspace.**

- **`scratch`** (pasos 5 y 6, aún sin credencial de GitHub): `install -d -o runner -g runner /workspace/<name>`, luego `git init -b main` y un commit vacío `factory scratch`, ambos como `runner`. `base_sha` es `HEAD`.
- **`clone`** (paso 7): un token de instalación de solo lectura para el repo del trabajo. Clonar como `runner` con `-c http.extraheader`, así el token nunca se escribe. Luego comprobar que `.git/config` no contiene ningún token, y usar `base_sha = rev-parse HEAD`. El modo se elige según si `deps.fetchToken(repo)` devuelve un token.

**Plazo.** `TURN_DEADLINE` es 3 h. Se guarda en `turn.started`, así que un reintento no lo reinicia.

1. En cuanto `now > deadline`, `streamTurn` sube `control/deadline.json` (`{ type: "stop", control_id: "deadline", reason: "deadline" }`) antes de cada segmento y sigue siguiendo. El id fijo hace idempotente la subida entre reintentos.
2. El driver termina el turno con `stop: "stopped", stopped_by: "deadline"`, que se mapea a `stopped_deadline`.
3. Si no llega ningún `driver.finished` para `deadline + 2 min` (un driver colgado), `performTurnStep` hace reap y registra `stopped_deadline`.

El `timeoutSeconds` de la tarea es 4 h, que cubre el plazo más el setup.

#### 4.3 Streaming e ingesta

```ts
// apps/workflows/src/turn/stream-turn.ts
export type StreamEnd =
  | { kind: "finished" }                                       // driver.finished ingested; reload decides end_turn
  | { kind: "lost" } | { kind: "not_started" } | { kind: "protocol_mismatch" }
  | { kind: "protocol_error"; error: LineProtocolError | "gap" }
  | { kind: "sandbox_gone" } | { kind: "hard_deadline" };
/**
 * host.start, then loop follow segments from the ingester's committed head:
 *   paused → reattach now; dropped (ECONNRESET, abort, timeout, 5xx) → backoff 1, 2, 4 … 30 s and reattach;
 *   exit finished without an ingested driver.finished → treat as dropped (the replay converges);
 *   404/410 on the sandbox → sandbox_gone. Uploads the deadline stop as above.
 */
export async function streamTurn(deps: TurnDeps, p: TurnProgress, step: Extract<TurnStep, { kind: "follow" }>): Promise<StreamEnd>;

// apps/workflows/src/turn/ingest.ts
/**
 * The follower's per-line callback. parseLine; batches lines (≤ 50 lines or 250 ms); one batch
 * in flight; per batch, one transaction: appendTurnLines → applyTurnEffect for each inserted row.
 * A line with seq ≤ committed is skipped; seq > committed + 1 is a gap → protocol_error.
 * Pending > 5 000 lines aborts the exec until the backlog commits (DB outage backpressure).
 * VersionConflict on the job stream (from moveStage) retries the whole batch up to 3 times.
 */
export class TurnIngester {
  constructor(deps: { db: Db; ctx: IngestCtx; after: number; crash: CrashHook });
  push(raw: string): void;
  flush(): Promise<void>;
  get committed(): number;
  get finished(): boolean;
}
export interface IngestCtx { job: JobId; jobKey: string; attempt: AttemptNumber; turn: TurnId }

/** Effects of one newly inserted turn row, inside its append transaction. Exhaustive switch over AgentEvent["type"]. */
async function applyTurnEffect(tx: Tx, ctx: IngestCtx, row: { seq: number; createdAt: Date; event: AgentEvent }): Promise<void>;
//   stage.reported → moveStage(tx, ctx.job, { stage, at: row.createdAt, eventId: `report:${turn}:${seq}`, branch: attemptBranch(jobKey, attempt) })
//   every other type → nothing (the turns/attempts projections read session.ready and agent.usage)
```

```ts
// packages/db/src/turn-log.ts
/** The only writer of turn:<id>. Lines must be contiguous; line seq goes at version seq with key turn:<id>#<seq>. */
export async function appendTurnLines(tx: Tx, ctx: { job: JobId; turn: TurnId }, lines: readonly ParsedLine[]):
  Promise<{ seq: number; inserted: boolean; createdAt: Date; event: AgentEvent }[]>;
export async function turnHead(db: Queryable, turn: TurnId): Promise<number>;   // 0 when empty

// packages/db/src/store.ts
export type Appended = LogEvent & { inserted: boolean };
/** Unchanged contract plus: returns `inserted`; refuses a spec on the wrong StreamKind; refuses turn streams (use appendTurnLines);
 *  NOTIFY events, <job> once per distinct job among inserted rows, in the same transaction. */
export async function append(tx: Tx, stream: string, batch: readonly NewEvent[], opts?: AppendOptions): Promise<Appended[]>;

// packages/db/src/stage.ts
/** The only caller of decideStage. Locks the job row FOR UPDATE, decides, then appends job.stage_changed (apply) or
 *  job.stage_refused (refuse) on job:<id> with expectedVersion = its head, key stage:<move_id> / stage-refused:<move_id>. */
export async function moveStage(tx: Tx, job: JobId, move: StageMove): Promise<StageVerdict>;
```

Dos reglas mantienen seguros los efectos de etapa ante una caída:

- **Los efectos corren solo para filas insertadas por esta llamada.** Un `stage.reported` viejo reingerido por tanto nunca llega a `decideStage`. Sin esta regla, una repetición del `seq` 7 `implementing` después del `seq` 12 `verifying` sería un movimiento `report` legal hacia atrás.
- **El `at` de un movimiento es el `createdAt` de la fila, el reloj de la base de datos**, nunca el `at` del driver. `jobs.stage_at` viene del reloj de la base de datos (`job.claimed`). Con un reloj de sandbox atrasado, el primer reporte parecería `stale`.

#### 4.4 Despacho y reactivación (`packages/db/src/dispatch.ts`, `packages/core/src/dispatch.ts`)

```ts
// core
export type TaskName = "runTurn" | "openPr";
export type RunStatus = "pending" | "running" | "succeeded" | "failed" | "canceled" | "unknown";
export interface TaskStarter {
  start(task: TaskName, args: unknown[], idempotencyKey: string): Promise<{ runId: string }>;
  status(runId: string): Promise<RunStatus>;            // getTaskRun
}
/** terminal turn → done; dispatched and run pending/running → alive; otherwise → dispatch generation (last + 1, or 1). */
export function decideRevive(turn: { state: TurnState; lastDispatch: { generation: number; runId: string } | null }, run: RunStatus | null):
  { kind: "done" } | { kind: "alive" } | { kind: "dispatch"; generation: number };

// db
/** startTask("runTurn", [turn], `runTurn:<turn>:<generation>`), then turn.dispatched (key turn-dispatched:<turn>:<g>). */
export async function dispatchTurn(db: Db, tasks: TaskStarter, turn: TurnId, generation?: number): Promise<{ runId: string }>;
/** decideRevive over the facts and the last run's status; dispatches when the run is gone. Safe to call any time. */
export async function reviveTurn(db: Db, tasks: TaskStarter, turn: TurnId): Promise<"done" | "alive" | { dispatched: number }>;
```

El adaptador de Render (`renderTasks(apiKey)`: resuelve una vez el slug del workflow mediante la API de Render y mapea los estados de `getTaskRun`) vive en el `services.ts` de cada app. Son cinco líneas.

`reviveTurn` hace que el diseño sea correcto tanto si Render reintenta un proceso eliminado como si no. Una caída deja hechos, y el siguiente run converge desde ellos. La vitalidad viene entonces de uno de estos:

- un reintento de Render, si Render reintenta procesos eliminados (medido en el paso 5);
- `reviveTurn`, llamado por el botón **Resume** de la página del trabajo (paso 6, se muestra cuando el turno no es terminal y su run sí lo es) y por la tarea ops `reviveTurn`;
- más tarde, el cron de reconcile.

Un run cancelado (`DELETE /task-runs/{id}`) toma el mismo camino.

#### 4.5 Proyecciones añadidas (migración 0005, ambas reconstruidas por `db:rebuild`)

```ts
attempts: { job, n, sandbox_name, sandbox_id, snapshot_id, workspace_path, base_sha, session_id }       // pk (job, n)
turns:    { id, job, attempt, n, kind, prompt, model, state, run_id, generation, sandbox_id, deadline,
            session_id, session_cost_usd, outcome, last_seq, cost_usd, requested_at, started_at, ended_at }   // unique (job, attempt, n)
```

- `session_id` y `session_cost_usd` siguen las filas `session.ready` y `agent.usage` del stream de turno.
- `state` sigue a `turn.requested`, `turn.started` y `turn.ended`. La proyección lanza `ProjectionError` ante una transición que `canTurnTransition` rechaza, lo que aborta la transacción. Cada append de ciclo de vida está cercado, así que un rechazo significa un bug, no una carrera.
- No hay columna `log_offset`: el cursor es `turnHead`.

### 5. Entrega en vivo (paso 6)

**Contrato de NOTIFY.**

- El canal es `events`. El payload es el id del trabajo como texto plano, de máximo 210 bytes.
- `insertEvents` emite `select pg_notify('events', $job)` una vez por cada trabajo distinto entre las filas que insertó, dentro de la misma transacción.
- Postgres entrega las notificaciones al hacer commit y agrupa payloads idénticos dentro de una transacción, así que un lote de 50 líneas despierta a cada listener una vez. Un lote revertido no notifica a nadie.
- Un notify no lleva contenido de eventos. Solo despierta a los lectores (§7).

**Hub** (`apps/web/src/live/hub.ts`):

- Un `pg.Client` por proceso web, fuera del pool, guardado en `globalThis` para que las recargas de módulos de Next no abran un segundo.
- Ejecuta `LISTEN events` y se reconecta 5 s después de un error. Una reconexión despierta a todos los suscriptores, lo que es la puesta al día.

```ts
export interface JobHub { onJob(job: JobId, wake: () => void): () => void }
export function hub(): JobHub;
```

**Contrato SSE** (`GET /api/jobs/[id]/stream`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`):

| Aspecto | Regla |
|---|---|
| Autenticación | `requireOwner()` primero. El proxy ya protege la ruta; la ruta repite la comprobación, según la regla existente |
| Cursor | La cabecera `Last-Event-ID`, si no `?after=`, como `<tx>-<seq>`. La regex es `^\d{1,20}-\d{1,19}$`; un cursor inválido recibe 400. Sin ninguno, el cursor es `JOB_START` |
| Tramas | `retry: 2000` primero. Luego por evento: `id: <tx>-<seq>\ndata: <FeedEvent JSON>\n\n`, como evento `message` por defecto, con el tipo dentro de `data`. Cada 15 s: `: keepalive\n\n` |
| Bucle | `readJobFeed(cursor, 500)`. Escribe cada elemento y avanza. Una página llena vuelve a leer de inmediato. Si no, espera a `hub.onJob(job)` o a un sondeo de 5 s. **Cuando una lectura justo después de un aviso no devuelve nada, vuelve a leer a los 250, 500 y 1 000 ms**, porque `readJob` retiene filas por encima de `pg_snapshot_xmin` mientras hay una transacción más vieja abierta |
| Puesta al día | la primera iteración del bucle. No hay modo de repetición |
| Cierre | al abortar `req.signal`: unsubscribe y cerrar |

```ts
// packages/db/src/feed.ts
export type FeedEvent = { cursor: string; at: string; stream: "job" | "attempt" | "turn" | "delivery"; turn: TurnId | null; seq: number | null; event: StoredEvent };
/** readJob + specFor(type).payload.parse. LogEvent never leaves packages/db. */
export async function readJobFeed(db: Queryable, job: JobId, after?: JobCursor, limit?: number): Promise<{ events: FeedEvent[]; cursor: string }>;

// apps/web/src/live/timeline.ts (pure; server render and client share it)
export type TimelineItem =
  | { kind: "stage"; from: Stage; to: Stage; cause: Cause; at: string }
  | { kind: "stage_refused"; to: Stage; reason: string; at: string }
  | { kind: "message"; turn: TurnId; messageId: string; role: "assistant" | "thought"; text: string }
  | { kind: "tool"; turn: TurnId; callId: string; title: string; status: "running" | "completed" | "failed"; input: string; output: string | null }
  | { kind: "plan"; turn: TurnId; entries: readonly { content: string; status: string }[] }
  | { kind: "report"; turn: TurnId; report: StageReport }
  | { kind: "pr"; url: string | null; title: string }
  | { kind: "turn"; turn: TurnId; state: TurnState; outcome: TurnOutcome | null; costUsd: number | null }
  | { kind: "notice"; level: string; text: string };
/** Exhaustive switch over StoredEvent["type"], with explicit no-ops for internal facts (sandbox.*, turn.dispatched, …):
 *  a new event type fails the build until the timeline decides. Message parts concatenate by message_id in part order. */
export function foldTimeline(items: readonly TimelineItem[], event: FeedEvent): TimelineItem[];
```

**El cliente** renderiza `initial` desde el servidor, luego abre `EventSource(`/api/jobs/${enc(job)}/stream?after=${cursor}`)`. Al reconectar, `EventSource` envía `Last-Event-ID` por sí mismo, y el servidor lo prefiere sobre `?after`. El cliente descarta cualquier evento cuyo cursor no sea mayor que el último que tiene, comparando `(tx, seq)` como BigInts. Eso cubre una reconexión que compite con el render del servidor.

El ajuste del pool `idle_in_transaction_session_timeout = 30 s` protege la compuerta de xmin de una transacción olvidada. La transacción de ingesta no hace ninguna llamada de red.

### 6. La costura del paso 7

**Cuándo.** `openPr` se despacha después de cada `turn.ended` con resultado `done` (decisión del operador, 2026-11-24). No se requiere un `pr.requested`: solo aporta el título y el cuerpo. `openPr` recoge primero el conjunto de cambios. Un diff no vacío abre o actualiza el PR. Un diff vacío no abre nada y mueve el trabajo a `waiting` (`inferred:waiting:<turn>`), para que el dueño vea un turno que terminó sin trabajo. No se despacha en la propia línea `pr.requested`, porque el agente suele seguir trabajando después de pedirlo. Un árbol quieto al final del turno no necesita lock.

**Qué.** La entrada son solo ids. `openPr` lee todo lo demás de los hechos, así que nada de lo que escribió el agente decide el repo, la rama ni la base (§9).

```ts
// apps/workflows/src/pr/open-pr.ts
export const OpenPrInput = z.strictObject({ job: JobId, attempt: AttemptNumber, turn_id: TurnId, request_seq: z.number().int().positive().nullable() });

// packages/db/src/turns.ts
export interface PrHandoff {
  job: JobId; attempt: AttemptNumber; turn: TurnId;
  repo: RepoFullName;                          // jobs.repo
  base: { branch: string; sha: string };       // default branch (config, "main" in Phase 1); attempts.base_sha
  head: { branch: string };                    // attemptBranch(job.key, attempt), never the agent's
  sandboxId: SandboxId; workspace: string;     // attempts
  title: string; body: string;                 // the pr.requested row at request_seq, clipped; with no request, the job title and a body naming the turn
}
export async function loadPrHandoff(db: Queryable, input: OpenPrInput): Promise<PrHandoff>;

// packages/driver/src/host.ts
export interface ChangeLimits { maxFiles: number; maxBytes: number; maxFileBytes: number }
export interface ChangeSet { baseSha: string; files: readonly ({ path: string; mode: "100644" | "100755" | "120000"; contentBase64: string } | { path: string; deleted: true })[]; truncated: boolean }

// packages/github (step 7)
export interface PullRequests {
  /** Git Data API: blobs → tree(base_tree = base.sha) → commit(parent = base.sha) → create or fast-forward refs/heads/<head>
   *  (refuses when the ref's head is not a commit this factory recorded), then find the PR by head or open it. */
  openOrUpdate(handoff: PrHandoff, changes: ChangeSet): Promise<{ number: number; url: string; headSha: string }>;
}
```

`openPr` (paso 7) es idempotente sin una tabla:

1. Si existe `pr.opened` para el turno, return.
2. Si no, ejecutar `loadPrHandoff`, luego `host.changes(base.sha, limits)` (escrito a un archivo y descargado).
3. Si el conjunto de cambios está vacío, `moveStage(waiting)` con la causa `inferred` (`inferred:waiting:<turn>`) y return. Si no, ejecutar `openOrUpdate`. Encuentra el PR por la rama head determinista, así que una repetición tras un despliegue (donde la deduplicación de startTask no aplica) actualiza el PR en vez de abrir un segundo.
4. Añadir `pr.opened` (clave `pr-opened:<turn>`) y `moveStage(pr)` con la causa `inferred` existente (`inferred:pr:<turn>`).

El token de la GitHub App existe solo del lado de Workflow. El sandbox nunca guarda una credencial de escritura, y el driver no puede pedir una.

La GitHub App en sí:

- Se crea mediante el flujo manifest desde una página de configuración del panel. GitHub publica en `github.com/settings/apps/new` y llama de vuelta a `/setup/github-app/callback`, que intercambia `POST /app-manifests/{code}/conversions`.
- Su id y su clave privada se escriben en el env de ambos servicios mediante la API de Render, según la arquitectura §10.
- Se instala en `ski043/marshal-factory-demo`.
- Permisos: `contents: write`, `pull_requests: write`, `metadata: read`.

### 7. Matriz de kill

**Puntos de caída del lado de la tarea.** Están nombrados en `apps/workflows/src/turn/crash.ts`. La lista es la matriz. Producción usa un no-op. Las pruebas lanzan error en el k-ésimo impacto. Una comprobación en vivo pasa `crashAt: "<point>[@seq<N>]"` a `smokeTurn`, que lo entrega al único run de `runTurn` que despacha, y ese run se autoenvía `SIGKILL` en el punto. `parseSelfKill` acepta solo `ingest-after-commit@seq<N>`, que se dispara en el único lote que confirma el seq N, y los puntos que un run alcanza una vez; un reintento alcanza los demás de nuevo con los mismos argumentos y moriría otra vez. Ver la reconciliación del paso 5.

| Punto | Estado que deja | El siguiente run (reintento, revive o zombi) | Invariante |
|---|---|---|---|
| `after-reserve` | `sandbox.reserved` | `attach_sandbox`: la lista por nombre no encuentra nada, así que crea | 1 sandbox |
| `after-create` | existe un sandbox, sin `sandbox.attached` | la lista por nombre lo encuentra, así que lo adopta | 1 sandbox, ninguno filtrado |
| `after-attach` | adjuntado | `prepare_workspace` | |
| `after-prepare` | workspace en disco, sin hecho | reutiliza `.git`, registra `base_sha` | la base no cambió (el agente no ha empezado) |
| `after-input` | `input.json`, turno `pending` | sube los mismos bytes, luego `turn.started` | |
| `after-turn-started` | `running`, sin driver | `follow`: `host.start` lo lanza | 1 driver (reclamación) |
| `after-driver-start` | driver corriendo, nada ingerido | `start` → `running`, luego sigue desde 0 | cada línea una vez |
| `ingest-before-commit` | líneas leídas, transacción revertida | la cabeza no cambió, así que relee las mismas líneas | insertadas una vez |
| `ingest-after-commit` | la cabeza avanzó en la BD | sigue desde la nueva cabeza | sin duplicados; efectos solo en filas insertadas |
| `after-finished-ingested` | `driver.finished` guardado, sin `turn.ended` | `end_turn` | un `turn.ended` |
| `after-turn-ended` | terminal, sin despacho de PR | `dispatch_pr` | |
| `after-pr-start` | run de `openPr` iniciado, sin `pr.dispatched` | `startTask` con la misma clave devuelve el mismo run | 1 run de `openPr` |

**Concurrencia** (una tarea zombi más su reintento, o dos revives):

- Los hechos del ciclo de vida están cercados por la versión del stream de intento.
- Los sandboxes duplicados se resuelven por el `sandbox.attached` cercado; el perdedor termina el suyo.
- La reclamación del driver usa `link(2)`.
- Las líneas llevan clave por `seq`.
- Los efectos corren solo en filas insertadas.
- `turn.ended` y `pr.dispatched` llevan clave.

Un zombi solo desperdicia cómputo hasta que el turno termina.

**Todo lo demás:**

| Fallo | Qué pasa |
|---|---|
| El driver recibe `SIGKILL` o se queda sin memoria | El follower no ve bytes y ve un owner muerto. Imprime todas las líneas completas, descarta la cola rota y sale con `lost`. `end_turn` hace reap del grupo del agente y registra `failed_lost`. El trabajo pasa a `failed` (`turn_failed`) |
| El agente se cae | `agent.exit` → `driver.finished agent_exited` → `failed_agent` |
| El driver se cuelga pero sigue vivo | lo atrapa el plazo: se envía el stop, luego un reap en `deadline + 2 min` → `stopped_deadline` |
| Un exec se corta (`ECONNRESET`, 5xx, timeout) | `streamTurn` aplica backoff y se vuelve a enganchar desde la cabeza confirmada |
| Un follower es eliminado | igual que un exec cortado |
| Una tarea es eliminada y Render no reintenta | el follower huérfano mantiene despierto el sandbox ≤ 10 min, luego el sandbox se suspende tras 15 min de inactividad y congela al driver. `reviveTurn` despacha la generación + 1, cuyo primer exec reanuda el sandbox, y el driver continúa. Las llamadas a la API del agente que estaban en vuelo mientras estaba congelado pueden fallar; el agente lo maneja |
| Un run se cancela por la API | sin reintento; igual que arriba |
| El servicio de workflows se despliega a mitad de turno | no medido (experimento del paso 5). La corrección no se ve afectada, y la vitalidad viene de un reintento o revive |
| El sandbox se termina externamente | exec o get devuelve 404 o 410 → `sandbox_gone` → `failed_sandbox` |
| El sandbox se suspende a mitad de turno sin exec | el siguiente exec lo reanuda, y los procesos continúan intactos (S1) |
| Postgres está caído durante la ingesta | la transacción falla, y la tarea lanza error para que Render reintente. La contrapresión aborta el exec pasadas 5 000 líneas pendientes. El driver no se ve afectado |
| Una línea tiene el encapsulado roto | `failed_protocol`, de forma visible, nunca un reintento infinito |
| Una línea tiene un tipo desconocido o un payload malo | se guarda como `line.rejected`; el turno continúa |
| La conexión LISTEN de la web se cae | el sondeo de 5 s entrega. La reconexión despierta a todos |
| El navegador se desconecta o recarga | `EventSource` reenvía `Last-Event-ID`; el servidor reanuda después de él. El cliente deduplica por cursor |

---

## Decisión de síntesis

En esta pasada no corrió un juez cruzado separado. La puntuación de abajo es del propio juez de síntesis, criterio por criterio, contra la rúbrica del encargo.

| Criterio | A: un cursor | B: saltos acotados, API pull | C: el log es el cursor, una ingesta |
|---|---|---|---|
| Correcto ante kill, reintento e ingesta duplicada | **Lo más fuerte.** Versión = seq da sin huecos y sin duplicados en la BD. Los efectos corren solo en filas insertadas. El `at` de etapa viene del reloj de la BD. Un defecto: un error de parseo lanza y atasca el turno en cada reintento | La dirección de línea deduplica, y el cercado de épocas detiene zombis. **Defecto:** el id de movimiento de etapa es `report:<turn>@<host clock>`, así que un reporte reingerido obtiene un id nuevo y puede mover la etapa hacia atrás, salvo que los efectos se condicionen a la inserción, cosa que el esbozo no afirma | Las claves por `n` deduplican. **Defectos:** el `at` de etapa es del reloj del driver, comparado con un `stage_at` del reloj de la BD, así que la desviación hace que el primer reporte quede `stale`. Los efectos se reejecutan en duplicados y dependen de los saltos de `decideStage`. La finalización sintetizada añade un segundo escritor al stream de turno |
| Profundidad de interfaz | `streamTurn`, `appendTurnLines`, `driverStep` y `nextTurnStep` son profundos. Pero las rutas, los códigos de salida y el comando follow viven en el `packages/events` compartido (fuga) | **El host más profundo:** `DriverHost` oculta la CLI, el layout y los reintentos, y `recordTurnFact` oculta las claves, el cercado y los efectos. El andamiaje alrededor es grande (épocas de salto, anomalías, `exit.json`, heartbeat, `launch.json`) | `ingestLines` y `followToEnd` son profundos. `SandboxPort` duplica el cliente del paso 3 |
| Qué tan difícil es hacer lo incorrecto | `append` rechaza los streams de turno. Un cursor. Un comando para iniciar o seguir (que puede iniciar un driver cuando solo querías mirar) | Escritores únicos forzados por lint. `KIND_POLICY` como Record total | `origin` rechaza tipos falsificados. `moveStage` es el único llamador. `start` y `follow` separados |
| Código existente cambiado | catálogo movido, tipo de retorno de `append`, `TurnId` movido | el catálogo crece en db, `jobs.version` | catálogo movido, NOTIFY, `TurnId` movido |
| Encaje con el paso 3 y los hechos de hoy | asumía `findByName` (es `listFirstPage({ name })`), un usuario `agent` (es `runner`), nombres de opción de tarea incorrectos | el presupuesto de saltos se apoyaba en la latencia de inicio de tarea (medida 1 a 2 s, así que viable). Congela al agente siempre que el bombeo está caído. Unos 5 400 execs cortos por turno de 3 h | la ruta MCP HTTP no está verificada (stdio sí está demostrado). Corrió con el timeout de exec por defecto de 10 minutos sin darse cuenta |

**Base: Runner A.** Un futuro mantenedor puede extenderlo con mayor facilidad sin romper invariantes. Las dos invariantes más difíciles son estructurales ahí: sin huecos ni duplicados (versión = seq más clave), y sin efectos reproducidos (solo insertadas). No son convenciones que alguien deba recordar. Su modelo de reintento es el correcto más simple: una función de paso pura sobre hechos. Los saltos de B resuelven un problema (fijar un run largo a través de despliegues) que revive ya acota. B lo paga con un protocolo de épocas y un sandbox que se congela siempre que ningún bombeo lee. C está cerca de A, pero su proyección de cursor y su reloj de driver son versiones más débiles de las ideas de A.

**Injertos.**

- **De B:**
  - `DriverHost` como único import de `@factory/driver/host`. El layout del sandbox, los flags de CLI y los códigos de salida son privados de `packages/driver`, lo que corrige la fuga de A.
  - `recordTurnFact` como escritor único de los hechos de ciclo de vida, con efectos en la misma transacción.
  - Ids deterministas a partir del `submissionId` del formulario (`claimJob`, `turnIdOf`).
  - Las relecturas vacío-después-de-notify a 250/500/1 000 ms para la compuerta de xmin.
  - `workspace.prepared { base_sha }` para el paso 7.
  - `reap` para el grupo de agente de un driver perdido.
  - `host.changes` para el paso 7.
  - "Reengancharse es el camino normal", hecho realidad como segmentos de follow de 10 minutos en vez de saltos.
  - **De C:**
  - Comandos `start` y `follow` separados. Un follower es un visor puro, así que un futuro `stopJob` que solo mira no puede iniciar un driver.
  - El sobre `{v, seq, at, type, p}`, así el `(type, p)` de una línea *es* el `(type, payload)` almacenado.
  - Parseo por niveles: un sobre roto termina el turno `failed_protocol`; un tipo o payload desconocido se guarda como `line.rejected` para mantener `seq` denso. Esto corrige el atasco de A.
  - **Sin canal delta en vivo.** Los mensajes se agrupan en partes almacenadas, así cada línea es durable y `seq` es el número de línea. Eso elimina `LiveDelta`, el segundo canal, `LiveCache` y la deduplicación por parte.
  - `moveStage` como único llamador de `decideStage`, más `job.stage_refused`.
  - Los puntos de caída nombrados que forman la matriz de kill.
  - `LocalSandbox`, que ejecuta comandos reales para las pruebas.
  - `idle_in_transaction_session_timeout`.

**Conflictos resueltos.**

1. **Cursor.** A usa la cabeza del stream. B usa un offset de bytes de una proyección. C usa `logN`/`logEnd` de la proyección con una pista de offset. **Decisión: la cabeza del stream.** Con cada línea durable, el follower busca contando saltos de línea (milisegundos para megabytes) y comprueba el siguiente `seq`. No hay ningún offset almacenado en ningún lado.
2. **Exec sostenido o sondeo.** A y C sostienen un exec; B sondea cada 2 s. **Decisión: sostenido, en segmentos de 10 minutos.** S1 muestra que un exec huérfano mantiene vivos al sandbox y al agente después de que muere una tarea. El sondeo de B congela al agente justo cuando la factory está enferma.
3. **Una tarea larga o saltos.** **Decisión: una tarea larga (4 h), más `reviveTurn`** para runs que mueren sin reintento. El mismo despacho con clave por generación sirve al formulario, al revive y a un cron futuro. Los saltos quedan como alternativa acotada (ver Alternativas).
4. **El transporte del MCP de reportes.** A y B usan MCP stdio más un UDS; C usa HTTP en proceso. **Decisión: stdio más UDS**, porque S3 demostró stdio. Es una segunda entrada de bundle dentro de `packages/driver` (B), así que el protocolo del socket sigue siendo privado.
5. **Dónde vive el ciclo de vida del turno.** A lo pone en el stream de intento; C lo pone en el stream de turno. **Decisión: el stream de intento**, así el stream de turno guarda solo líneas del driver y versión = seq se sostiene. Esto también coincide con la arquitectura §4: la propiedad de un intento está cercada por su stream.
6. **Fin del turno.** A usa una línea terminal; B y C usan `exit.json`. **Decisión: la línea terminal `driver.finished`** (renombrada del `turn.ended` de A para eliminar la colisión de nombre). La tarea nunca escribe el stream de turno; un driver perdido es un hecho de ciclo de vida (`turn.ended failed_lost`).
7. **Reloj de etapa.** **Decisión: el `createdAt` en la BD de la fila insertada** (A).
8. **Efectos de etapa en duplicados.** **Decisión: solo para filas insertadas.** `append` devuelve `Appended = LogEvent & { inserted }`, así los llamadores existentes siguen compilando.
9. **Causa de fallo.** A propuso `turn_failed`; B reutilizó `watchdog`. **Decisión: añadir `turn_failed`** (etapas en trabajo → `failed`). `watchdog` queda para el cron de reconcile, así la línea de tiempo dice por qué falló un trabajo.
10. **Catálogo.** **Decisión: moverlo a `packages/events`** (A y C) y migrar los llamadores. `db/catalog.ts` se elimina, sin reexportación (una única ruta de import).
11. **Usuario del agente.** **Decisión: `runner`**, el usuario que creó el paso 3, lanzado con `uid`/`gid`.
12. **Empaquetado.** **Decisión: subida direccionada por contenido al preparar** (`/opt/factory/driver/<sha12>/`), con ambos SDKs incluidos. No hay reconstrucción de la instantánea por cada cambio del driver ni acoplamiento de versiones con las `node_modules` de la instantánea. El "rechazar mientras corre un daemon" de B no hace falta, porque las rutas nunca colisionan.

**Rechazado.**

- De B: las épocas de salto, los envoltorios `turn.output`/`turn.anomaly`, `launch.json`/`heartbeat`/`exit.json`, la API `read` de tipo pull, y que la web nunca escriba control (irrelevante en la Fase 1).
- De C: el MCP HTTP en proceso, las líneas heartbeat del driver, el `turn.finished` sintetizado en el stream de turno, la proyección de cursor actualizada por línea, y `SandboxPort` (el `SandboxClient` del paso 3 es el puerto, y `LocalSandboxApi` implementa su `SandboxApi`).
- De A: las líneas delta, las rutas del protocolo en `packages/events`, y un follower que inicia el driver.

**Preguntas abiertas resueltas por el código del paso 3 o los hechos de hoy.**

- Encontrar por nombre: `listFirstPage({ name })`.
- El usuario del agente: `runner`.
- Los nombres de opción de tarea y `taskRunId` vienen de los tipos del SDK.
- `getTaskRun` existe, lo que hace posible revive.
- Un sandbox vive 24 h por defecto.
- El timeout por defecto del exec es 10 min, cosa que tiene en cuenta la longitud del segmento.
- El stdout con búfer está limitado a 256 KiB, así que los conjuntos de cambios van por un archivo.
- El inicio de tarea tarda 1 a 2 s, lo que hace viable a B pero no necesario.
- El repo de demostración es privado: workspace scratch hasta el paso 7.
- Node, no Bun.
- Los scripts del portátil no pueden llegar a la BD, así que las comprobaciones en vivo del paso 5 corren como tareas ops.

---

## Compromisos aceptados

- Aceptamos que la versión del stream de turno deba ser igual al `seq` del driver, forzado por ser `appendTurnLines` su único escritor, a cambio de detectar huecos con `VersionConflict` y un cursor que nadie puede dejar desviarse.
- Aceptamos un escaneo de saltos de línea de `events.jsonl` en cada reenganche, cada 10 minutos, a cambio de no almacenar ningún offset de bytes en ningún lado.
- Aceptamos partes de mensaje agrupadas (≤ 1 s o 4 000 caracteres) en vez de deltas de tokens, a cambio de un tipo de línea, un canal NOTIFY y ningún caché delta del lado del cliente. La línea de tiempo avanza en pasos de 1 s aproximadamente. El presupuesto de ≤ 1 s desde el almacenamiento hasta el navegador sigue cumpliéndose. El canal `live` de §7 se puede añadir más tarde como un tipo de línea extra sin cambiar `v`.
- Aceptamos una encarnación del driver por turno, para siempre. Un driver muerto falla su turno en vez de reiniciarse, así un log nunca contiene dos secuencias de `seq`.
- Aceptamos un run largo de tarea por turno, con timeout de 4 h, que puede fijar código viejo a través de un despliegue. A cambio no hay protocolo de épocas. `reviveTurn` acota el daño de un run que muere.
- Aceptamos que si una tarea muere y nada la reactiva, el agente se congela unos 25 minutos después. El trabajo queda pausado, no perdido.
- Aceptamos un socket Unix entre `report-mcp` y el driver, a cambio de un único escritor del log y una respuesta de herramienta sincrónica y veraz ("Recorded as event 41.").
- Aceptamos que un reporte de etapa rechazado solo sea visible en la línea de tiempo (`job.stage_refused`), no en la respuesta de la herramienta del agente. Comprobarlo en el sandbox copiaría `STAGE_TRANSITIONS` allí.
- Aceptamos que un driver colgado pero vivo solo lo atrape el plazo en la Fase 1, a cambio de no construir un heartbeat ni un watchdog ahora.
- Aceptamos que los pasos 5 y 6 corran en un workspace git scratch, a cambio de no introducir una credencial de GitHub provisional antes de la App del paso 7.
- Cosas que parecen descuidos y no lo son:
  - `turn.started` se añade *antes* de que el driver pueda empezar. El orden es "registrar, luego actuar".
  - `pr.dispatched` viene *después* de `startTask`, porque la clave de idempotencia hace repetible el acto y el hecho guarda el id del run.
  - `append` sigue aceptando un `expectedVersion` viejo cuando la clave ya existe. Es la rareza existente que hace la reingesta un no-op.
  - El reducer puro `driverStep` no es estructura prematura. Es lo que permite probar las rarezas de S3 desde tramas grabadas.

## Alternativas consideradas

- **Saltos acotados con una API pull (la forma de B).**
  - Oculta el estado del stream al host, y un despliegue alcanza a los turnos en ejecución en 15 minutos.
  - Expone un protocolo de épocas a cada escritor, unos 5 400 execs por turno de 3 h, y un agente que se congela siempre que ningún bombeo lee.
  - Perdió en robustez cuando la factory está enferma. Está contenido, eso sí: reemplazaría `streamTurn` y añadiría un hecho `turn.hop`, y el formato de línea, `appendTurnLines` y la máquina de pasos se mantendrían.
  - Revisitarlo si el paso 5 muestra que los despliegues matan runs largos sin reintento.
- **Un cursor de offset de bytes en una columna `turns.log_offset`** (la arquitectura §5.2 tal como está escrita, o la proyección derivada de C). Es O(1) para buscar, pero añade un segundo cursor que debe coincidir con las filas almacenadas: o dos escrituras, o una actualización de proyección por línea. Perdió porque, una vez que cada línea es durable y numerada, la cabeza del stream ya *es* el cursor.
- **El driver en primer plano del exec sostenido, con stdout como stream** (el `tee -p` de la plantilla). Es lo más pequeño el día uno. Tiene dos rutas para un solo stream (primer run frente a reenganche), stdout debe sobrevivir a un lector que desaparece, y el bug de `pgrep` de la propia plantilla vivía en la segunda ruta. Perdió por "dos maneras de hacer una tarea".
- **Reportes de etapa leídos de actualizaciones `tool_call` de ACP en vez de un socket.** No necesita IPC. Depende de que cada harness reporte `rawInput` fielmente, lo que es desconocido para Codex, Cursor y Grok, y el agente no recibiría respuesta de validación. Perdió por acoplamiento al harness.

---

## Unidades y comprobaciones en vivo

Cada unidad es un PR. Cada una termina en una comprobación contra la plataforma real, no contra un proxy. El contrato que una unidad debe respetar es la sección correspondiente de arriba. Una desviación va a Reconciliación de implementación antes de que la unidad cierre.

### Paso 4: driver, MCP de reportes, unión de eventos

**Archivos.**

- `packages/core`: `ids.ts` (`TurnId` movido), `turns.ts` (`StopReason`, `TurnOutcome`, `OUTCOMES`, `outcomeOf`, `turnCost`), `stages.ts` (`REPORTED_STAGES` exportado, `turn_failed` añadido), y `prompts.ts`.
- `packages/events/*`, todo nuevo: `define`, `limits`, `agent`, `factory` (solo las cuatro especificaciones movidas), `registry`, `line`, `index`, más pruebas.
- `packages/db`: eliminar `catalog.ts`; migrar `store.ts`, `projections.ts` y sus pruebas a `@factory/events`; `streams.ts` importa `TurnId` desde core.
- `packages/driver/*`, todo nuevo: `protocol.ts`, `host.ts`, `bin/{main,claim,follow,log,core,shell,acp,claude,report-socket}.ts`, `report-mcp/main.ts`, `scripts/{build,live-turn}.ts`, más pruebas.
- `packages/testing`: `local-sandbox.ts`, `fake-acp.ts`, `fixtures/acp/`.
- Configuración de build y lint:
  - `eslint.config.js`: `packages/events` recibe la frontera de core; `packages/driver/src/bin/**` y `report-mcp/**` no pueden importar `@factory/db` ni `@factory/sandbox`; `host.ts` no puede importar `./bin/**`.
  - `tests/lint-boundary.test.ts`.
  - El `package.json` raíz recibe `build:driver`.
  - `render.yaml`: el `buildCommand` de workflows añade `&& bun run build:driver`.

**Contrato.**

- §1 para las especificaciones del agente.
- §2 completo: formato de línea, comandos, códigos de salida y vitalidad.
- §3 completo.
- `DriverHost`: `install`, `putInput`, `start`, `follow`, `control`, `reap`. `changes` es un stub hasta el paso 7.

**Comprobación en vivo.** Ejecutar `bun packages/driver/scripts/live-turn.ts --snapshot snp-… [--record]` desde un portátil con `RENDER_API_KEY` y `ANTHROPIC_API_KEY`. El id de la instantánea viene de la salida del run de `buildBaseSnapshot`. El script:

1. Crea un sandbox desde la instantánea base bajo la allow-list `api.anthropic.com`, con `env { ANTHROPIC_API_KEY }`. Luego ejecuta `host.install()` y `putInput()` con el prompt "create hello.txt containing hi, report stage implementing, then call request_pr", en un `/workspace/demo` scratch preparado por el script.
2. Ejecuta `host.start` dos veces concurrentemente: exactamente uno informa `started` y el otro `running` (esto demuestra `link(2)` en el sistema de archivos del sandbox). Un tercer `start` después del final informa `finished`.
3. Ejecuta `host.follow` desde 0, aborta el cliente después de la 3.ª línea, y se reengancha desde el último seq impreso. Comprueba:
   - las líneas son `seq` 1..N, densas, una vez cada una;
   - los tipos incluyen `session.ready`, `prompt.sent`, `tool.started`/`tool.finished` para `ToolSearch` y `factory: report_stage`, `stage.reported { implementing }`, `pr.requested` y `agent.usage` con un costo mayor que 0;
   - la última línea es `driver.finished { stop: end_turn }`;
   - cada línea pasa `parseLine` como `event`;
   - `hello.txt` existe, propiedad de `runner`;
   - `events.jsonl` es propiedad de root y no escribible por `runner`.
4. Inicia un segundo turno con un prompt largo, luego ejecuta `kill -9 <owner pid>` a mitad de turno. `follow` sale con `lost` e imprime todas las líneas completas. `reap`, luego `ps`, no muestra ningún `claude-agent-acp` restante.
5. Con `--record`, guarda las tramas ACP crudas en `packages/testing/fixtures/acp/claude-0.110.1-*.jsonl`, que se convierten en los fixtures del reducer.
6. Termina el sandbox en `finally`.

### Paso 5: tarea de Workflow del turno, ingesta, kill y reintento

**Archivos.**

- `packages/core`: `turns.ts` (`TurnProgress`, `TurnStep`, `nextTurnStep`) y `dispatch.ts`.
- `packages/events/src/factory.ts`: las nuevas especificaciones de intento y de trabajo.
- `packages/db`:
  - `store.ts` (`insertEvents`, `Appended`, rechazo de streams de turno, NOTIFY);
  - archivos nuevos `turn-log.ts`, `turns.ts`, `stage.ts`, `jobs.ts`, `dispatch.ts`;
  - `projections.ts` (`attempts` y `turns`), `schema.ts` y `drizzle/0005_turns.sql`, y `pool.ts` (el timeout de inactividad).
- `apps/workflows/src`: `index.ts`, `services.ts`, `turn/*` y `ops/{smoke,audit}.ts`.
- `render.yaml`: el env de workflows recibe `ANTHROPIC_API_KEY` (`sync: false`), `FACTORY_DEMO_REPO`, y `FACTORY_CRASH_AT` (sin definir por defecto).

**Contrato.** §4 completo, la matriz de kill de §7, y la emisión de NOTIFY de §5. El NOTIFY se entrega aquí, porque el almacén lo posee.

**Comprobación en vivo** en el servicio Workflow desplegado. Todo lo que necesita la BD corre como una tarea, iniciada mediante la API de Render desde el portátil.

1. (Construido así: sin env del servicio. La especificación de caída es un argumento del único run, abajo.)
2. Iniciar `smokeTurn({ prompt, model: "haiku", crashAt: "ingest-after-commit@seq20" })`. Devuelve `{ job, attempt, turn, runId }`.
3. Observar `getTaskRun` de `runTurn`. El primer intento muere por `SIGKILL` justo después del commit que mueve la cabeza más allá del seq 20. **Registrar si Render inicia otro intento.** Si no lo hace, iniciar `reviveTurn(turn)` y comprobar que corre la generación 2.
4. Cuando el turno termina, iniciar `auditTurn(turn)`. Descarga `events.jsonl` y lo compara con el stream. Esperar:
   - secuencias del archivo `1..N` iguales a las versiones del stream `1..N`;
   - sin secuencias faltantes ni extra;
   - cada clave de idempotencia exactamente una vez;
   - un `turn.ended { done }`;
   - un `job.stage_changed` por cada `stage.reported` insertado;
   - exactamente un `pr.dispatched`. El paso 5 registra `openPr` como tarea stub que devuelve `{ skipped: "step 7" }`, así que `dispatch_pr` sigue su ruta real y no necesita compuerta de configuración. Una compuerta en `nextTurnStep` elegiría `dispatch_pr` para siempre.
5. Repetir una vez con `DELETE /task-runs/{id}` a mitad de turno, luego `reviveTurn`. La auditoría debe ser igual.
6. Opcional: desplegar a mitad de turno y registrar qué pasa con el intento en ejecución.
7. Escribir las respuestas en `docs/spikes/` (reintento tras kill, despliegue a mitad de turno) y actualizar la arquitectura §1 y §5.2.

### Paso 6: formulario del panel y línea de tiempo en vivo

**Archivos.**

- `apps/web/src/app/jobs/new/page.tsx` (área de texto de la tarea; `submissionId` oculto renderizado por petición), `app/jobs/actions.ts` (`createJob`, `resumeTurn`), `app/jobs/[id]/page.tsx`, `app/jobs/[id]/timeline.tsx`, y `app/api/jobs/[id]/stream/route.ts`.
- `apps/web/src/live/{hub,timeline}.ts` y `services.ts` (`tasks()`, `hub()`).
- `packages/db/src/feed.ts`.
- Un enlace desde `app/page.tsx`.
- `render.yaml`: el env de web recibe `RENDER_API_KEY` y `FACTORY_DEMO_REPO`.
- `eslint.config.js`: `apps/web` no puede importar `append`.

**Contrato.** §5 completo, `createJob` como en Uso, y el botón Resume (`reviveTurn`), mostrado cuando el turno no es terminal y el estado de su run sí lo es.

**Comprobación en vivo** en un navegador contra el servicio web desplegado:

1. Iniciar sesión, enviar una tarea y llegar a `/jobs/<id>`.
2. El primer evento del agente aparece en 30 s del envío.
3. Mensajes, herramientas y el chip de etapa fluyen en vivo.
4. Una línea de consola solo de desarrollo reporta `receive − createdAt` por evento. Durante un turno, el p95 debería ser ≤ 1 s.
5. Recargar la página dos veces a mitad de turno y apagar y encender la red. El conteo final de eventos de la línea de tiempo iguala el conteo del stream de `auditTurn`, sin duplicados.
6. Repetir con el env de caída del paso 5 puesto. O el reintento continúa sin verse, o aparece el botón Resume y reanuda el turno. En cualquier caso la línea de tiempo no tiene filas duplicadas.

### Paso 7: GitHub App, push y PR

**Archivos.**

- `packages/github/*`: el JWT de la App, tokens de instalación, la conversión del manifest, el push con la API de Git Data y los pulls.
- `apps/web/src/app/setup/github-app/{page,callback/route}.ts`.
- `apps/workflows/src/pr/open-pr.ts` y la tarea `openPr`.
- `packages/driver/src/bin/changes.ts` y `host.changes`.
- `apps/workflows/src/turn/ensure-sandbox.ts`: modo clone mediante `fetchToken`.
- `packages/db/src/turns.ts`: `loadPrHandoff`.
- `packages/events`: `pr.opened`.
- La tarea stub `openPr` del paso 5 se reemplaza por la real.

**Contrato.** §6 completo. La rama, la base y el repo vienen solo de filas. El sandbox nunca ve un token de escritura. El token del clone se elimina y se verifica que desapareció antes de que empiece el agente.

**Comprobación en vivo.**

1. Crear la App desde la página de configuración, instalarla en `ski043/marshal-factory-demo`, y ejecutar una tarea del panel que edite un archivo y llame a `request_pr`.
2. Se abre un PR desde `factory/<key>` contra `main`, con el título del agente, y su diff coincide con el cambio del sandbox.
3. La etapa del trabajo pasa a `pr`.
4. Iniciar `openPr` otra vez con la misma entrada: no hay segundo commit ni segundo PR.
5. Comprobar el env del sandbox y `.git/config` por algún token de GitHub: no hay ninguno.

---

## Plan de pruebas

Cada prueba nombra el defecto que atrapa. Las pruebas de Postgres usan la base de datos desechable de `packages/testing`. "Sandbox local" significa `LocalSandboxApi` ejecutando el bundle **real** del driver con `FakeAcpAgent` reproduciendo tramas grabadas.

### Paso 4

| Unidad | Prueba | Defecto atrapado |
|---|---|---|
| `events/line` | `encodeLine` de un payload con `grüße ✓`, NUL, DEL, U+2028 y un surrogate solitario produce solo bytes 0x20..0x7E más el `\n` final, con `length === byteLength`. `parseLine(encodeLine(x))` es igual en profundidad a `x` | no-ASCII rompiendo la contabilidad de bytes (S1) |
| | Cada prefijo de una línea válida, un byte crudo ≥ 0x80, `v: 2`, `seq: 0` y un `p` faltante lanzan `LineProtocolError` con el código correcto | una línea parcial o corrupta ingerida como evento |
| | Un `type` desconocido, y un `stage.reported` con etapa `waiting` sin pregunta, devuelven ambos `rejected` (no lanzan) | un desfase de versiones atascando el turno |
| `events/registry` | cada especificación exportada está en `EVENT_SPECS`; los tipos son únicos; `LINE_SPECS` excluye `line.rejected` y toda especificación que no sea de turno | un evento nuevo faltante en el almacenamiento; un `job.stage_changed` falsificado en una línea |
| | el mayor payload legal de cada especificación codifica por debajo de `MAX_LINE_BYTES` | el almacén rechazando una línea legal |
| `core/turns` | `outcomeOf` es total sobre `StopReason`, y cada `OUTCOMES[o].state` es alcanzable desde `running` mediante `canTurnTransition` | un resultado que la proyección rechazaría |
| | `turnCost(null, 0.0012) = 0.0012`, `(0.000918, 0.001216) = 0.000298`, `(0.002, 0.001) = 0.001` | el costo acumulado contado como el costo del turno |
| `driver/follow` (procesos reales, dir temporal) | Un escritor añade 540 líneas. `follow(after = s)` para s ∈ {0, 1, 59, 539}, cortado en un byte aleatorio y reanudado desde el último seq impreso, concatena a seq 1..540, cada una una vez | un seek con off-by-one; duplicados en el corte |
| | El escritor escribe 10 líneas y la mitad de una 11.ª, luego recibe `SIGKILL`: el follower imprime exactamente 10 y sale con `lost` | imprimir una cola rota; colgarse con un escritor muerto |
| | El escritor muere después de la línea 5 sin línea terminal: `lost` en 3 sondeos | el cuelgue de `pgrep` de S1 |
| | `owner.json` nombra un pid vivo con ticks de inicio diferentes: se trata como muerto | un pid reciclado manteniendo vivo un turno perdido |
| | Línea terminal escrita, el escritor sigue vivo 10 s más: `finished` al instante | esperar la salida del proceso en vez de la línea |
| | Owner ausente: `not_started`. `--max-ms 500`: `paused`, y un reenganche desde el seq impreso continúa exactamente | un follower que inicia cosas; un segmento que pierde líneas |
| `driver/claim` | 20 `claimTurn` concurrentes: exactamente uno `claimed`. Dos `start` concurrentes contra un binario de agente falso: un solo agente lanzado (contado por un archivo marcador) | dos drivers en un turno |
| `driver/log` | `seq` denso en 10 000 escrituras; `open` rechaza un archivo no vacío | una segunda encarnación renumerando un log |
| `driver/core` (fixtures grabadas) | la grabación del paso 4 se reproduce a `session.ready`, `prompt.sent`, pares de herramientas, `stage.reported`, `pr.requested`, partes de `agent.message` cuya concatenación iguala los chunks, un `agent.usage`, y `driver.finished end_turn` | salida del agente perdida o reordenada |
| | una repetición de `session/load` no emite nada hasta la respuesta de carga | historial re-registrado como eventos nuevos |
| | los tokens de un prompt cancelado vienen de `_meta.quota.model_usage`, no de ceros | turnos cancelados con cero tokens |
| | `stop` → `session/cancel`; un `tick` pasado `killAt` → `killAgent` luego `driver.finished stopped`, sin `prompt.sent` después | una parada que nunca termina un agente colgado |
| | un error de `set_mode` → `driver.notice error`, `driver.finished error`, y ningún `session/prompt` | correr sin supervisión en `auto` con una instantánea rota |
| | un tipo de actualización desconocido dos veces → un `driver.notice` | deriva silenciosa de ACP |
| `driver/report-socket` | un `report_stage` inválido recibe `{ ok: false }` y no escribe ninguna línea. Uno válido recibe `{ ok: true, seq }`, y la línea `seq` es ese `stage.reported`, escrito antes de la respuesta | al agente se le dice "recorded" por un reporte perdido |
| `driver/host` (sandbox local) | instalar dos veces sube una vez; `putInput` dos veces da los mismos bytes; `follow` mapea cada código de salida; un exec cortado se manifiesta como `dropped`, no como throw | el host filtrando la semántica del exec a los llamadores |

### Paso 5

| Unidad | Prueba | Defecto atrapado |
|---|---|---|
| `core/nextTurnStep` | un caso por fila de la tabla, más pares adyacentes (`reserved` con `pending`, `attached` con `running` pasado el plazo, terminal `done` sin `pr.requested` (sigue siendo `dispatch_pr`), terminal `done` y despachado) | un reintento eligiendo un paso que repite un efecto secundario |
| `core/decideRevive` | terminal → done; run `running` → alive; run `failed` o `canceled` → generación + 1; sin despacho → generación 1 | un revive iniciando un run vivo duplicado, o nunca reanudando |
| `db/store` | `append` devuelve `inserted: false` para una clave repetida y `true` si no. `append` en `turn:` lanza y nombra `appendTurnLines`. Una especificación en el tipo de stream equivocado lanza | efectos ejecutándose dos veces; un segundo escritor del stream de turno |
| | un listener recibe un notify de `events` (el id del trabajo) por un lote confirmado de 50 filas y ninguno por uno revertido | paneles despertando por eventos que no existen |
| `db/turn-log` | seq 1..10, luego 5..15: versiones 1..15, cada clave una vez, `inserted: false` para 5..10 | filas duplicadas en reingesta |
| | 1..3, luego 5: `VersionConflict`, la cabeza sigue en 3 | un hueco silencioso |
| | dos transacciones ingieren 1..50 concurrentemente con commits intercalados: el stream guarda 1..50 una vez, y la unión de sus conjuntos `inserted: true` es exactamente 1..50 sin solapamiento | efectos tanto en un zombi como en su reintento |
| | `line.rejected` guardado en seq k, luego un evento parseado en seq k: `inserted: false`, sin throw | dos compilaciones atascándose mutuamente |
| `db/stage` | aplicar, saltar (ya aplicado, stale, intento anterior) y rechazar producen cada uno el evento correcto o ninguno. Un reporte viejo reproducido después de uno más nuevo no mueve nada | la etapa moviéndose hacia atrás |
| `db/turns` | cada `recordTurnFact` dos veces → `already`, una fila. Un `attemptVersion` viejo → `conflict`. `turn_ended failed_lost` mueve el trabajo a `failed` una vez | hechos de ciclo de vida dobles; movimientos de fallo dobles |
| `db/jobs` | `claimJob` dos veces, y concurrentemente, da un trabajo, un intento y un turno con los mismos ids | un doble envío creando dos trabajos |
| `db/projections` | los hechos y líneas de un turno completo, luego `rebuild()`: las filas de `turns` y `attempts` son iguales antes y después | lógica de proyección que depende del camino en vivo |
| `workflows/ingest` (PG) | el mismo lote dos veces: ninguna fila nueva. Una línea que nombra `job.stage_changed` se guarda como `line.rejected`. Una transacción forzada a fallar después del append no deja filas y deja la misma cabeza | duplicados; eventos de factory falsificados |
| `workflows/runTurn` matriz de kill (PG + sandbox local + driver real) | Ejecutar limpio y registrar la lista de eventos. Luego, para cada `CRASH_POINT` y k ∈ {1, 2}, lanzar en el k-ésimo impacto y llamar a `runTurn` otra vez hasta que devuelva. Comprobar: la misma lista de eventos (tipos y seqs), sin clave duplicada, `turns.state` terminal, exactamente 1 sandbox creado (contado por el falso), exactamente 1 agente lanzado | **el requisito central del encargo** |
| | Zombi: dos llamadas a `runTurn` concurrentes hasta el final → las mismas comprobaciones | una tarea matada-pero-viva y su reintento aplicando efectos dos veces |
| | Create duplicado: ambos runs crean antes de adjuntar → un `sandbox.attached`, el otro sandbox terminado | un sandbox filtrado |
| | Muerte silenciosa: `SIGKILL` al driver a mitad de turno → `failed_lost`, trabajo `failed` (`turn_failed`), el grupo del agente reaped | una tarea esperando a un driver muerto |
| | Plazo en el pasado → `control/deadline.json` subido una vez incluso a través de una caída, resultado `stopped_deadline` | un plazo nuevo por reintento |
| | Exec cortado en cada frontera de chunk (`FakeSandboxApi.failNext` más el sandbox local) → el stream iguala el log | eventos perdidos en el reenganche |

### Paso 6

| Unidad | Prueba | Defecto atrapado |
|---|---|---|
| `db/feed` | cada tipo almacenado parsea a `StoredEvent`; las filas internas siguen incluidas y tipadas | una línea de tiempo rompiéndose con un tipo nuevo |
| `web/live/timeline` | partes `m1#0`, `m1#1` y un `m1#1` reproducido (mismo cursor, descartado por el cliente) → un mensaje con el texto concatenado. Un inicio de herramienta y luego su fin → un elemento de herramienta `completed` | texto duplicado; filas de herramienta divididas |
| | quitar un `case` rompe `tsc` (una prueba de tipos) | un evento nuevo que el panel ignora en silencio |
| `web/stream route` (PG + hub) | 30 eventos: conectar, leer 10, desconectar, reconectar con `Last-Event-ID` del 10.º, leer hasta el final → 30 cursores una vez cada uno, en orden | duplicados o huecos al reconectar |
| | un notify despierta en 100 ms; con LISTEN deshabilitado, el sondeo de 5 s entrega; un evento confirmado mientras una transacción vieja sigue abierta aparece en 1 s de terminar esa transacción (el calendario de relectura) | depender de la entrega del notify; la compuerta de xmin atascando el feed |
| | sin sesión → redirigir a iniciar sesión; un no-owner → rechazado; un cursor inválido → 400 | un feed en vivo que evita `requireOwner` |
| `web/actions` | `createJob` con el mismo `submissionId` dos veces → un trabajo, una clave de despacho | un doble envío |

### Paso 7

| Unidad | Prueba | Defecto atrapado |
|---|---|---|
| `driver/changes` (sandbox local) | un alta, una modificación, un borrado, un cambio de bit de ejecución y un symlink contra una base → los modos y contenidos correctos. Pasado `maxFiles` o `maxBytes`: `truncated: true` | un árbol incorrecto empujado |
| `github/push` (GitHub falso) | una rama nueva crea la ref. Una repetición con el mismo árbol → ningún commit nuevo. Una ref cuyo head es desconocido → rechazada | sobrescribir commits humanos; commits duplicados |
| `openPr` | existe `pr.opened` → ninguna llamada a GitHub. Una caída después de `openOrUpdate` y antes de `pr.opened` → una repetición encuentra el PR por head, con un solo PR | un segundo PR tras un reintento o despliegue |
| `loadPrHandoff` | el cuerpo de un `pr.requested` que nombra otro repo o rama no cambia nada en el handoff | el agente eligiendo el destino del push (§9) |
| `ensure-sandbox` clone | después de preparar, `.git/config` y el env del sandbox no guardan ningún token | una credencial dejada para el agente |

---

## Reconciliación de implementación

*Registrar cada desviación aceptada de las firmas de arriba, su fuente de aceptación y por qué el contrato compartido sigue sosteniéndose, antes de cerrar la unidad que la hizo.*

### Paso 4 (driver, MCP de reportes, unión de eventos)

Fuente de aceptación de cada fila: el dueño del paso 4, comprobado por las pruebas de la unidad y por la comprobación en vivo del 2026-11-24 (`packages/driver/scripts/live-turn.ts`). Cada fila mantiene intacto el contrato de líneas de §2 y el modelo de procesos de §3.

| Contrato | Construido | Por qué |
|---|---|---|
| `driver.js`, `report-mcp.js`, env `FACTORY_ROOT` | `driver.mjs`, `report-mcp.mjs`. El driver deriva la raíz de su propia ruta (`<root>/driver/<sha12>/driver.mjs`), así que no hay variable de entorno de raíz | ESM sin depender de un `package.json` encima del bundle. El host decide la raíz una vez, al subir |
| `acp.ts` es "la conexión del SDK de ACP"; ambos SDK se empaquetan | `acp.ts` es JSON-RPC delimitado por saltos de línea sobre stdio del agente (`AcpConnection`, `classify`). `report-mcp` es un servidor MCP de stdio escrito a mano (`initialize`, `ping`, `tools/list`, `tools/call`). Los bundles solo llevan zod | El reductor ya posee los ids de petición y los métodos, así que el constructor tipado del SDK sería una segunda capa de ids entre él y el cable, y los cuadros crudos son exactamente lo que graban los fixtures. La API del modelo rechaza un `oneOf` de nivel superior en el esquema de entrada de una herramienta, así que los esquemas de las herramientas son JSON Schema planos y `StageReport` comprueba la regla de que waiting necesita pregunta después de la llamada; el registro por formas zod del SDK MCP no encaja con eso. Verificado en vivo: Claude Code encontró ambas herramientas vía `ToolSearch` y las llamó |
| `report.sock` en `turns/<t>/report.sock` | Misma ruta, pero ambos extremos hacen `chdir` al directorio del turno y usan el nombre relativo `report.sock` | `sun_path` admite de 104 (macOS) a 108 (Linux) bytes, y un id de turno de 200 caracteres lo desborda |
| `tool_call` → `tool.started` | `tool.started` espera la primera actualización con `rawInput` no vacío, o el fin de la herramienta. Los diffs de actualizaciones de progreso pasan a `tool.finished`, con rutas relativas al checkout | Medido: Claude anuncia cada herramienta con `rawInput: {}` y un título de relleno (`Terminal`, `Preparing file…`), transmite la entrada en actualizaciones posteriores y envía el diff en una actualización de progreso, no en la terminal. Sin esto la línea de tiempo mostraría `Terminal {}` para cada comando y ningún diff |
| `tool.finished.diffs[].path` máx. 1000 | `PATH_MAX = 300` | El mayor `tool.finished` legal (50 diffs, cada unidad escapada a 6 bytes) debe quedar bajo `MAX_LINE_BYTES`; con 1000 llegaba a 300 KB. La prueba de registry demuestra que el payload mayor de cada especificación cabe |
| Códigos de `LineProtocolError` | Añade `bad_event`, lanzado solo por `encodeLine` cuando el driver construye un evento que rompe su especificación | `LogWriter` lo convierte en un `driver.notice` en el mismo seq (o en un `driver.finished error` mínimo), así el log sigue denso |
| `DriverInput` | `now` en `acp.update` y `control`; `boot` lleva `mcp` (la especificación del servidor de reportes); `report` lleva `replyTo`; nuevo `control.rejected`; fase `booting`; `acp.permissionReply.optionId` es nullable (cancelado) | El temporizador de fusión y el plazo de kill necesitan el tiempo de la entrada; el reductor no puede conocer la ruta del bundle ni la conexión del socket; un archivo de control que nunca parsea debe llegar al log como aviso |
| "el grupo de procesos del agente" para reap y `killAgent` | `agent.pid` es `{ pgid, uid }`. Una sola función, `killAgentProcesses` en `bin/processes.ts`, es dueña de "todo lo que arrancó el agente": el grupo del agente, todos sus descendientes y todos los procesos del uid del agente. Los detiene con SIGSTOP hasta que no aparece ninguno nuevo, luego los mata con SIGKILL. `killAgent` la ejecuta de forma síncrona, así que todos los procesos del agente están muertos antes de escribir `driver.finished`. `reap` congela los procesos de otros grupos, da su gracia de 5 s con SIGTERM al grupo del agente y al del driver, y luego la ejecuta (`ReapResult.strays`). Un ESRCH de cualquier señal significa que el grupo ya no existe y nunca se salta el barrido | Medido: Claude corre cada comando de la herramienta Bash en su propio grupo de procesos (`bash` pgid 901, `sleep` pgid 902 bajo el agente pgid 827), así que una matanza por grupo los pierde. El usuario del agente no corre nada más que este único turno del sandbox. Sin usuario de agente (pruebas locales) solo se encuentran los descendientes, así que una herramienta que quedó huérfana por la salida del agente antes de un reap se pierde |
| `agent.exit` → `agent_exited` (§3 regla 9) | Durante `cancelling`, `agent.exit` termina `stopped` con `stopped_by` puesto al id del control del stop | Un stop o plazo que termina al agente es una cancelación, no una caída: `outcomeOf` lee `stopped_deadline` o `cancelled` |
| `DriverOutput` `exit`; `driver.finished` como un `emit` (§3 reglas 7 a 9) | `exit` es `end { event }`, y `end` es la única salida que lleva `driver.finished`: `emit` acepta todos los eventos menos ese. Al recibir `end`, el shell barre al agente primero y luego escribe la línea. Un agente que sigue vivo recibe `stopAgent` con su gracia de 2 s de SIGTERM. Uno que ya salió, o al que mató `killAgent`, recibe `killAgentProcesses` para sus sobrantes. Todo final barre, también `end_turn` | El barrido va por uid, así que en cuanto el host ve la línea terminal puede arrancar el siguiente turno, y un barrido posterior a la línea mataría al agente de ese turno. Sin esto, una caída o una salida durante `cancelling` dejaba corriendo las herramientas del agente, y también un servidor en segundo plano tras `end_turn` |
| El socket de reportes (§3) | Una conexión que no ha enviado su línea de petición completa en 5 s se cierra. Una petición por encima de `REPORT_REQUEST_MAX_BYTES` se rechaza aunque su salto de línea llegue en el mismo chunk. Al apagar se responden las peticiones pendientes, luego se cierra el servidor y se destruye toda conexión abierta | Si no, un proceso `runner` podría mantener abierta una conexión muda y mantener vivo al driver después de terminar su turno |
| Vivencia: boot id + start ticks | También muerto cuando `/proc/<pid>/stat` muestra estado `Z` o `X` | Un driver con SIGKILL cuyo padre nunca lo recoge queda zombi con los mismos start ticks |
| `StartResult` | `started` y `running` llevan el `pid` del dueño | La comprobación en vivo compara los pids de los dos arranques concurrentes, y quien llama puede nombrar al driver al que se enganchó |
| Resultado de `DriverHost.follow` | `FollowEnd` añade `gone` (404/410) y `dropped` (cualquier otro fallo de exec, nunca lanzado) | §4.3 necesita ambos; el host es donde terminan las semánticas de exec |
| `ControlMessage.control_id` máx. 100 | Un id seguro para nombre de archivo (`[A-Za-z0-9][A-Za-z0-9_.-]{0,99}`) | Nombra `control/<id>.json` |
| — | `TurnInput.cwd` mantiene su regla `/workspace/<name>`. Las pruebas mueven `/workspace` con `FACTORY_WORKSPACE_ROOT`, cambian el agente con `FACTORY_AGENT_COMMAND`, quitan el cambio de usuario con `FACTORY_AGENT_USER=` y acortan la gracia de cancelación de 30 s con `FACTORY_CANCEL_GRACE_MS`; las cuatro solo se leen en `bin/main.ts`. `FACTORY_ACP_RECORD=1` (puesto por `DriverHostOptions.record`) graba cuadros en `turns/<t>/acp.jsonl` | Producción no define ninguna |
| — | `DEADLINE_CONTROL_ID = "deadline"` vive en `core/turns.ts` | `outcomeOf` y la subida del plazo del paso 5 deben coincidir en él |
| Fixtures `claude-0.110.1-*.jsonl` | `claude-0.110.1-turn.acp.jsonl` (cuadros crudos más registros `report`), `claude-0.110.1-turn.events.jsonl` (el log en vivo de ese turno), `claude-0.110.1-lost.events.jsonl` (el turno matado) | La prueba del reductor repite los cuadros y debe reproducir el log en vivo; `FakeAcpAgent` los repite para las pruebas del host |
| Pregunta abierta: ¿`link(2)` se porta mal en el sistema de archivos del sandbox? | Resuelto: dos `start` concurrentes en Render dieron exactamente un `started` y un `running` con el mismo pid, y un solo proceso driver | Comprobación en vivo, 2026-11-24 |

### Paso 5 (tarea de Workflow del turno, ingesta, kill y reintento)

Fuente de aceptación de cada fila: el dueño del paso 5, comprobado por las pruebas de la unidad (`packages/core/src/turn-step.test.ts`, `packages/db/src/{store,turns}.test.ts`, `apps/workflows/src/turn/{ingest,run-turn}.test.ts`) y por las comprobaciones en vivo del 2026-11-24 ([spike 02, S6](archive/spikes/02-live-results.md)). Cada fila mantiene las invariantes de §4: la cabeza del stream es el único cursor, un escritor por stream o hecho, y efectos solo para filas insertadas.

| Contrato | Construido | Por qué |
|---|---|---|
| `nextTurnStep(p, now)`; `turn.state`, `deadline` y `outcome` como campos separados | `nextTurnStep(p)`. `turn.life` es `{ phase: "pending" } \| { phase: "running"; deadline } \| { phase: "ended"; outcome }`, y `turnStateOf(life)` deriva `TurnState` | Ninguna fila de la tabla lee el reloj: el deadline decide dentro de `streamTurn`. La unión hace que "running sin deadline" y "ended sin outcome" sean irrepresentables |
| `FACTORY_CRASH_AT` env del servicio, auto-kill "una vez" | Un segundo argumento de `runTurn` `{ crashAt }`, pasado solo por `smokeTurn` mediante `dispatchTurn(…, { ops })`. `parseSelfKill` acepta solo `ingest-after-commit@seq<N>` y los puntos que un run alcanza una vez, y `selfKillAt` dispara en el punto de ingesta solo para el lote cuyo rango de seq contiene N | Un env de servicio mataría cada run del servicio hasta otro despliegue, y "una vez" necesitaría memoria entre un `SIGKILL`. El lote que contiene el seq N se confirma una vez, así que un reintento o un revive pasan el punto vivos. Un reintento alcanza `after-prepare`, `after-input`, `ingest-before-commit` (revertido), `after-finished-ingested` y `after-pr-start` (el arranque deduplicado devuelve el mismo run) de nuevo, así que esos se rechazan |
| `dispatchTurn(db, tasks, turn, generation?)`; `reviveTurn` devuelve `{ dispatched }` | `dispatchTurn(db, tasks, turn, { generation, ops })`; `reviveTurn` devuelve `{ dispatched, runId }` | `ops` lleva el argumento de arriba; el run id permite a quien llama observar el run revivido |
| Migración `0005_turns` | `0007_turns` | El paso 3 tomó 0005 y 0006 |
| `insertEvents` deduplica por clave mediante `on conflict do nothing` | Una inserción con clave corre en un savepoint. Una inserción con clave que pierde su carrera contra el índice `(stream, stream_version)`, en vez de contra la clave, devuelve la fila del ganador | Medido: dos `claimJob` concurrentes fallaron con `VersionConflict`, porque Postgres comprueba el índice árbitro antes del insert y el otro índice único después. La misma carrera existe entre un zombi y su reintento ingiriendo una línea |
| `append` rechaza streams de turno | `append` también rechaza los hechos de ciclo de vida (`sandbox.*`, `workspace.prepared`, `turn.started`, `turn.ended`, `pr.dispatched`: "written only by recordTurnFact") y `job.stage_changed` / `job.stage_refused` ("written only by moveStage") | Los escritores únicos se hacen cumplir en runtime, no por convención; `insertEvents` queda interno a `packages/db` |
| Claves de etapa `stage:<move_id>`, `stage-refused:<move_id>` | `stage:<job>:<move_id>`, `stage-refused:<job>:<move_id>` | Las claves de idempotencia son globales y un move id es único solo dentro de su trabajo |
| La ingesta reintenta un lote 3 veces ante un `VersionConflict` de stream de trabajo | Sin reintento: cualquier commit fallido detiene el ingester, `streamTurn` lanza error, y el run reintenta desde la cabeza del stream | `moveStage` mantiene la fila del trabajo `FOR UPDATE` mientras lee la cabeza del stream del trabajo, así que ese conflicto no puede pasar |
| Un error de protocolo termina el turno `failed_protocol` | Las líneas buenas antes de la mala se confirman igual antes de que termine el turno, así que `last_seq` cubre cada línea buena | Las líneas buenas son parte del turno |
| `prepare_workspace`: reutilizar un `.git` existente | El script de preparación también toma un directorio de lock (obsoleto tras un minuto) | Medido en la prueba de zombi: dos runs preparando un checkout a la vez fallaron `git init` ("File exists"), y dos primeros commits darían dos base shas |
| Adoptar, luego `waitUntilRunning` | `waitUntilRunning` solo cuando el sandbox está `creating` | Sondear nunca reanuda un sandbox suspendido; el siguiente exec lo hace |
| `DriverHost` con `install`, `putInput`, `start`, `follow`, `control`, `reap` | Añade `readLog(turn)` | `auditTurn` necesita todo el archivo, y el exec bufferizado guarda solo 256 KiB |
| Workspace `/workspace/<name>` | `/workspace/<job key>`. `TurnDeps.workspace` nombra la raíz del sandbox y el usuario del agente; las pruebas mueven ambos | El driver ya remapea `/workspace` con `FACTORY_WORKSPACE_ROOT` en las pruebas |
| `turn.requested.prompt` guarda el prompt | Guarda el texto de la tarea del dueño; `turnPrompt(kind, task)` se aplica cuando se construye `input.json` | El preámbulo de la factory es código, no un hecho; un reintento antes de `turn.started` sube el preámbulo de la build actual, que es lo que correrá el driver |
| `render.yaml`: `FACTORY_DEMO_REPO` en el servicio de workflows | No añadido; `smokeTurn` por defecto usa el repo demo y acepta `repo`. El slug de workflow viene de `FACTORY_WORKFLOW_SLUG` o de una búsqueda del servicio llamado `factory-workflows` | El paso 5 no tiene otro lector. El servicio desplegado tampoco tenía `&& bun run build:driver` en su build command (no estaba sincronizado con `render.yaml`); el paso 5 lo puso mediante la API |
| `auditTurn` compara el log y el stream | También comprueba un movimiento de etapa por reporte, un `turn.ended`, un `pr.dispatched`, las proyecciones `jobs` y `turns`, y que `ps -u runner` esté vacío una vez terminado el turno | La auditoría es la prueba de las comprobaciones en vivo |
| `pr.opened` | No añadido | Paso 7 |
| `end_turn` hace reap cuando el resultado fue `lost` o el plazo duro | Hace reap en cada final del lado del sandbox excepto `sandbox_gone` | Un error de protocolo o un arranque rechazado pueden dejar un driver y un agente vivos gastando dinero después de `turn.ended` (encontrado en revisión) |
| `host.start`, luego follow | `streamTurn` reintenta un `start_failed` hasta 5 veces con la espera de reenganche antes de terminar el turno `failed_start` | `host.start` reporta un exec caído como `start_failed`, así que un fallo pasajero en un revive haría fallar un turno cuyo driver está corriendo (encontrado en revisión) |
| Un commit fallido detiene el ingester | Un commit fallido reemplaza a una parada de protocolo anterior | Si no, un commit que falló tras un error de protocolo terminaba el turno `failed_protocol` antes de las líneas buenas (encontrado en revisión) |

Rupturas de guardas ejecutadas una vez para esta unidad (cada una revertida al momento):

- Sin la clave por línea, la prueba de re-ingesta falla: la línea 5 otra vez es un `VersionConflict`, así que un reenganche atascaría el turno.
- Sin la cerca de versión, la prueba de hueco falla: una línea saltada se resuelve en vez de rechazar.
- Sin "efectos solo para filas insertadas", ninguna prueba falla, porque la clave por movimiento de `moveStage` convierte un movimiento reproducido en un no-op. Quitando también esa clave, la prueba de re-ingesta falla con dos filas `job.stage_changed` extra. Las dos guardas se respaldan mutuamente.
- Sin la comprobación de escritor único en `append`, la prueba del almacén falla: `append(turn.ended)` llega a la proyección en vez de ser rechazado.

Desviaciones de `docs/architecture.md` a reconciliar allí en la unidad que las construya. El paso 4 reconcilió §3 (paquetes), §5.2 (la mitad del driver del paso 4 y el párrafo siguiente), §6.1, §6.2 y §7 (sin canal en vivo). El paso 5 reconcilió §1, §4 (`turns` no tiene offset de log), §5.1 (`claimJob`, `attachSandbox` y `prepareWorkspace` son funciones; se añaden `reviveTurn` y las tareas ops) y §5.2 (el bucle de pasos). La lista tal como estaba:

- §1 y §5.2: el driver está separado, y el exec sostenido es un visor puro en segmentos de 10 minutos (`start` y `follow` reemplazan a `turn --from`).
- §4: no hay `turns.log_offset`. El cursor es la cabeza del stream de turno.
- §5.1: `claimJob` y `ensureSandbox` son funciones, no tareas. Se añaden `reviveTurn` y las tareas ops.
- §6.1: los directorios de turno llevan clave por id de turno bajo `/opt/factory/turns`.
- §6.2: los comandos son `start`, `run`, `follow`, `reap` y `changes`.
- §3: `report-mcp` se convierte en una entrada de bundle dentro de `packages/driver`.
- §7: no hay canal delta `live` en la Fase 1.

## Preguntas abiertas y riesgos

- **Resuelto (comprobación en vivo del paso 5, 2026-11-24):** Render reintenta un intento de tarea cuyo proceso recibió `SIGKILL`. El siguiente intento arranca 3 a 4 s después del kill y reanuda el turno desde la cabeza del stream unos 10 s después. La corrección nunca dependió de ello; `reviveTurn` cubre un run que falta por cualquier otra razón. ([spike 02, S6](archive/spikes/02-live-results.md))
- **Resuelto (comprobación en vivo del paso 5):** un run cancelado con `DELETE /task-runs/{id}` no se reintenta. `reviveTurn` lo reanuda como la siguiente generación desde la cabeza del stream.
- **Resuelto (comprobación en vivo del paso 5), con una observación:** un despliegue deja un intento en ejecución con su código antiguo hasta el final (2 min 9 s tras estar lista la nueva versión, sin kill, sin reintento). Se queda un solo run largo por turno; los saltos no hacen falta. No medido: si Render drena los intentos de versión antigua cerca de su timeout.
- **Resuelto (operador, 2026-11-24):** un turno `done` con diff no vacío abre un PR aunque no haya llamado a `request_pr`. Un diff vacío mueve el trabajo a `waiting`.
- **Resuelto (operador, 2026-11-24):** un driver muerto, y cualquier otro resultado fallido, mueve el trabajo con la nueva causa `turn_failed` (etapas en trabajo → `failed`). `watchdog` queda para el cron de reconcile.
- **Resuelto (comprobación en vivo del paso 4):** `link(2)` funciona para reclamar en el sistema de archivos del sandbox: dos `start` concurrentes dieron un `started` y un `running` con el mismo pid.
- **Resuelto (operador, 2026-11-24):** un diff vacío en `openPr` mueve el trabajo a `waiting`.
- Fallos de API con el agente suspendido: si un sandbox se congela a mitad de una petición (sin tarea y sin revive por más de 25 minutos), la petición de Claude Code puede fallar después de reanudar. ¿Es aceptable para la Fase 1 que "el turno puede terminar `failed_agent` después de una caída larga"?
- **Resuelto (operador, 2026-11-24):** la línea de tiempo usa partes de mensaje agrupadas de aproximadamente 1 s. No hay canal de tokens en vivo en la Fase 1. Sigue siendo aditivo más adelante: un nuevo tipo de línea que no se almacena, más un canal NOTIFY.

## Siguiente paso de implementación

Escribir `packages/events` (`define`, `limits`, `agent`, `registry`, `line`) con su códec y sus pruebas de registry, y mover el catálogo existente allí. Cada unidad posterior, desde el driver hasta la línea de tiempo, se construye contra ese archivo.



