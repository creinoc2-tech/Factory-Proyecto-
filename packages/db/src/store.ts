// Adapted from render-examples/software-factory (MIT, © 2026 Render Services, Inc.), app/db/store.ts@21ce196
import type { JobId } from "@factory/core";
import {
  answerRecorded,
  attemptRetryRefused,
  attemptRetryRequested,
  attemptStarted,
  attentionDismissed,
  commandEnded,
  commandOutput,
  commandRequested,
  commandStarted,
  checksFinished,
  checksStarted,
  controlDelivered,
  controlRequested,
  controlSettled,
  driverChanged,
  type EventSpec,
  jobArchived,
  jobStageChanged,
  jobStageRefused,
  memberInvited,
  memberJoined,
  memberRemoved,
  settingsChanged,
  repoPolicyChanged,
  repoAdded,
  repoEnabledChanged,
  repoSecretSaved,
  identityLinked,
  identityUnlinked,
  sourceSaved,
  repoSecretRemoved,
  mergeApproved,
  prDispatched,
  prFailed,
  prOpened,
  prPushing,
  prRetryRequested,
  revertRetryRequested,
  watchEnded,
  sandboxAttached,
  sandboxReleased,
  sandboxReserved,
  turnEnded,
  turnRequested,
  turnStarted,
  workspacePrepared,
  workspaceSetUp,
} from "@factory/events";
import { eq, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "./pool";
import { project } from "./projections";
import { EVENT_COLUMNS, type LogEvent } from "./read";
import { events } from "./schema";
import { jobOfStream, parseStream } from "./streams";

export const MAX_PAYLOAD_BYTES = 256 * 1024;

export class PayloadTooLarge extends Error {
  override readonly name = "PayloadTooLarge";
}

export interface NewEvent<S extends z.ZodType = z.ZodType> {
  type: EventSpec<string, S>;
  /** Quién lo escribió, como `workflows` o `web`. */
  source: string;
  payload: z.input<NoInfer<S>>;
  /** El trabajo al que se agrupa un evento de turno o entrega; los streams de job y attempt nombran el suyo. */
  job?: JobId;
  /** Un segundo append con la misma clave no inserta nada y devuelve el primer evento. */
  idempotencyKey?: string;
}

export interface AppendOptions {
  /** La versión del stream que leyó quien llama; el append falla con VersionConflict si alguien escribió desde entonces. */
  expectedVersion?: number | undefined;
}

export class VersionConflict extends Error {
  override readonly name = "VersionConflict";
  constructor(readonly stream: string) {
    super(`stream ${stream} is not at the expected version`);
  }
}

export type Appended = LogEvent & { inserted: boolean };

// Un insert crudo devuelve valores del driver; decodifícalos como haría un select con EVENT_COLUMNS.
type Row = Omit<LogEvent, "seq" | "createdAt"> & { seq: string; createdAt: string };
const decode = (row: Row): LogEvent => ({ ...row, seq: Number(row.seq), createdAt: new Date(row.createdAt) });

const insert = (stream: string, job: JobId | null, event: NewEvent, payload: string, expectedVersion: number | undefined) => sql`
  insert into events (stream, stream_version, job, type, version, source, idempotency_key, payload)
  select ${stream}::text, coalesce(max(stream_version), 0) + 1, ${job}::text, ${event.type.type}::text, ${event.type.version}::int,
         ${event.source}::text, ${event.idempotencyKey ?? null}::text, ${payload}::jsonb
  from events where stream = ${stream}::text
  having ${expectedVersion ?? null}::int is null or coalesce(max(stream_version), 0) = ${expectedVersion ?? null}::int
  on conflict (idempotency_key) do nothing
  returning seq, tx::text as tx, stream, stream_version as "streamVersion", job, type, version, source,
            idempotency_key as "idempotencyKey", payload, created_at as "createdAt"`;

export const OWNERS: ReadonlyMap<string, string> = new Map([
  ...[sandboxReserved, sandboxAttached, workspacePrepared, workspaceSetUp, turnStarted, turnEnded, prDispatched].map((spec) => [spec.type, "recordTurnFact"] as const),
  ...[jobStageChanged, jobStageRefused].map((spec) => [spec.type, "moveStage"] as const),
  ...[prOpened, prFailed].map((spec) => [spec.type, "recordPrResult"] as const),
  [prPushing.type, "recordPrHead"],
  ...[prRetryRequested, answerRecorded, controlRequested, revertRetryRequested, mergeApproved, attemptRetryRequested, driverChanged, attentionDismissed, commandRequested].map(
    (spec) => [spec.type, "recordIntent"] as const,
  ),
  ...[sandboxReleased, controlDelivered, controlSettled, watchEnded, attemptRetryRefused].map((spec) => [spec.type, "recordJobFact"] as const),
  ...[commandStarted, commandEnded].map((spec) => [spec.type, "recordCommandFact"] as const),
  ...[checksStarted, checksFinished].map((spec) => [spec.type, "recordChecksFact"] as const),
  [commandOutput.type, "appendCommandOutput"],
  [attemptStarted.type, "openAttempt"],
  [turnRequested.type, "requestTurn"],
  [memberInvited.type, "inviteMember"],
  [memberJoined.type, "joinMember"],
  [memberRemoved.type, "removeMember"],
  [settingsChanged.type, "changeSettings"],
  [repoPolicyChanged.type, "setRepoPolicy"],
  [repoAdded.type, "addRepo"],
  [repoEnabledChanged.type, "setRepoEnabled"],
  [repoSecretSaved.type, "saveRepoSecret"],
  [identityLinked.type, "linkIdentity"],
  [identityUnlinked.type, "unlinkIdentity"],
  [sourceSaved.type, "recordSourceSaved"],
  [repoSecretRemoved.type, "deleteRepoSecret"],
  [jobArchived.type, "retainJob"],
]);

/**
 * Añade eventos a un stream en orden, cada uno en la siguiente versión del stream, y aplica las
 * proyecciones en la misma transacción. Con expectedVersion, el primer evento debe caer justo
 * después de esa versión. Dos appends que compiten por la misma versión la ven libre; el índice
 * único (stream, stream_version) hace que el segundo espere al primero y luego falle, así que
 * exactamente uno hace commit.
 */
export async function append(tx: Tx, stream: string, batch: readonly NewEvent[], opts: AppendOptions = {}): Promise<Appended[]> {
  const kind = parseStream(stream).kind;
  if (kind === "turn") throw new Error(`${stream} is a turn stream: only appendTurnLines writes it`);
  if (kind === "command") throw new Error(`${stream} is a command stream: only appendCommandOutput writes it`);
  for (const event of batch) {
    const owner = OWNERS.get(event.type.type);
    if (owner) throw new Error(`${event.type.type} is written only by ${owner}`);
  }
  return insertEvents(tx, stream, batch, opts);
}

export async function insertEvents(tx: Tx, stream: string, batch: readonly NewEvent[], { expectedVersion }: AppendOptions = {}): Promise<Appended[]> {
  const key = parseStream(stream);
  const streamJob = jobOfStream(key);
  const appended: Appended[] = [];
  const woken = new Set<string>();
  let expected = expectedVersion;
  for (const event of batch) {
    if (event.type.stream !== key.kind) throw new Error(`${event.type.type} belongs on a ${event.type.stream} stream, not ${stream}`);
    if (event.job && streamJob && event.job !== streamJob) throw new Error(`${event.type.type} names job ${event.job} on ${stream}`);
    const payload = JSON.stringify(event.type.payload.parse(event.payload));
    if (Buffer.byteLength(payload) > MAX_PAYLOAD_BYTES) throw new PayloadTooLarge(`${event.type.type} payload is larger than ${MAX_PAYLOAD_BYTES / 1024} KB`);

    const statement = insert(stream, streamJob ?? event.job ?? null, event, payload, expected);
    let rows: Row[];
    try {
      // Un insert con clave que compite con otro escritor concurrente de la misma clave puede perder en el índice de versión en vez de en la clave.
      // El savepoint mantiene usable la transacción, así la búsqueda por clave de abajo puede devolver la fila del ganador.
      ({ rows } = event.idempotencyKey ? await tx.transaction((sp) => sp.execute<Row>(statement)) : await tx.execute<Row>(statement));
    } catch (error) {
      if (!isUniqueViolation(error, "events_stream_version")) throw error;
      if (!event.idempotencyKey) throw new VersionConflict(stream);
      rows = [];
    }
    const [row] = rows;
    const logged = row ? decode(row) : await existingOrConflict(tx, stream, event, key.kind === "turn");
    if (row) {
      await project(tx, logged);
      if (logged.job) woken.add(logged.job);
    }
    appended.push({ ...logged, inserted: row !== undefined });
    expected = logged.streamVersion;
  }
  for (const job of woken) await tx.execute(sql`select pg_notify('events', ${job}::text)`);
  return appended;
}

async function existingOrConflict(tx: Tx, stream: string, event: NewEvent, firstRowWins: boolean): Promise<LogEvent> {
  if (!event.idempotencyKey) throw new VersionConflict(stream);
  const [found] = await tx.select(EVENT_COLUMNS).from(events).where(eq(events.idempotencyKey, event.idempotencyKey));
  if (!found) throw new VersionConflict(stream);
  if (found.stream !== stream || (!firstRowWins && found.type !== event.type.type)) {
    throw new Error(`idempotency key ${event.idempotencyKey} already names a ${found.type} event on ${found.stream}`);
  }
  return found;
}

type PgError = { code?: string; constraint?: string };

function anyCause(error: unknown, test: (pg: PgError) => boolean): boolean {
  for (let cause = error; cause instanceof Error; cause = cause.cause) if (test(cause as PgError)) return true;
  return false;
}

const isUniqueViolation = (error: unknown, constraint: string) => anyCause(error, (pg) => pg.code === "23505" && pg.constraint === constraint);

export const isDeadlock = (error: unknown): boolean => anyCause(error, (pg) => pg.code === "40P01");

const MAX_TRIES = 3;

/** Runs `attempt` again when it lost a race on a stream version or a deadlock, up to three tries in all. */
export async function withRetries<T>(attempt: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof VersionConflict || isDeadlock(error)) || tries >= MAX_TRIES) throw error;
    }
  }
}
