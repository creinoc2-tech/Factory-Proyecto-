import { z } from "zod";
import { RepoFullName } from "./ids";
import { CHECKS, logExcerpt, type Recipe, redactSecrets } from "./recipe";
import { scriptsOf } from "./trusted-checks";

export const EVIDENCE_CHECKS = [...CHECKS, "custom"] as const;
export type EvidenceCheckName = (typeof EVIDENCE_CHECKS)[number];
export const PRODUCERS = ["agent", "runner"] as const;
export type Producer = (typeof PRODUCERS)[number];
export const CHECK_SOURCES = ["recipe", "package", "none"] as const;
export type CheckSource = (typeof CHECK_SOURCES)[number];

export const OUTPUT_TAIL_LINES = 40;
export const OUTPUT_TAIL_CHARS = 4000;
/** Lo máximo de salida que un check guarda en memoria antes de recortar la cola. */
export const OUTPUT_KEEP_CHARS = 64_000;
export const MAX_EVIDENCE_CHECKS = 20;
export const CHECK_TIMEOUT_MS = 20 * 60_000;

export const SHA = /^[0-9a-f]{40}$/;
export const shortSha = (sha: string) => sha.slice(0, 7);

export const evidenceCheckSchema = z.object({
  name: z.enum(EVIDENCE_CHECKS),
  command: z.string().max(2000),
  /** Null cuando el comando fue matado, se agotó el tiempo o nunca arrancó. */
  exitCode: z.number().int().nullable(),
  startedAt: z.string(),
  durationMs: z.number().int().nonnegative(),
  /** El final de la salida combinada, redactada y recortada a OUTPUT_TAIL_CHARS. */
  outputTail: z.string().max(OUTPUT_TAIL_CHARS),
  passed: z.boolean(),
});
export type EvidenceCheck = z.infer<typeof evidenceCheckSchema>;

/** Lo que lleva un evento de evidencia además del id, la sesión y la hora del evento. */
export const evidenceShape = {
  jobKey: z.string().min(1),
  attempt: z.number().int().positive(),
  repo: RepoFullName,
  sha: z.string().regex(SHA),
  /** Falso cuando el árbol tenía cambios sin commitear o el HEAD se movió mientras corrían los checks: entonces no prueba nada sobre sha. */
  clean: z.boolean(),
  producer: z.enum(PRODUCERS),
  source: z.enum(CHECK_SOURCES),
  checks: z.array(evidenceCheckSchema).max(MAX_EVIDENCE_CHECKS),
};
export const evidencePayloadSchema = z.object(evidenceShape);

export const CHECKS_ERROR_MAX = 2_000;
/** Why the runner recorded no check results at all: the commit could not be fetched, or its run ended without one. */
export const checksError = z.string().max(CHECKS_ERROR_MAX).nullable();
export type EvidencePayload = z.infer<typeof evidencePayloadSchema>;

const checkSummarySchema = evidenceCheckSchema.pick({ name: true, passed: true, exitCode: true, durationMs: true });

/** La última evidencia del trabajo para su intento actual, guardada en la fila del trabajo para tarjetas y bandeja. */
export const evidenceSummarySchema = z.object({
  sha: z.string(),
  attempt: z.number().int(),
  clean: z.boolean(),
  producer: z.enum(PRODUCERS),
  source: z.enum(CHECK_SOURCES),
  at: z.string(),
  checks: z.array(checkSummarySchema),
  error: checksError.optional(),
});
export type EvidenceSummary = z.infer<typeof evidenceSummarySchema>;

export const summarize = (e: Pick<EvidencePayload, "sha" | "attempt" | "clean" | "producer" | "source" | "checks"> & { error?: string | null }, at: Date): EvidenceSummary => ({
  ...(e.error ? { error: e.error } : {}),
  sha: e.sha,
  attempt: e.attempt,
  clean: e.clean,
  producer: e.producer,
  source: e.source,
  at: at.toISOString(),
  checks: e.checks.map(({ name, passed, exitCode, durationMs }) => ({ name, passed, exitCode, durationMs })),
});

export const parseSummary = (value: unknown): EvidenceSummary | null => evidenceSummarySchema.safeParse(value).data ?? null;

export type PlannedCheck = { name: EvidenceCheckName; command: string };
export type CheckPlan = {
  source: CheckSource;
  /** Lo que un checkout limpio ejecuta antes de los checks; el worktree propio del agente ya lo tiene hecho. */
  setup: string[];
  checks: PlannedCheck[];
  /** Nombres de variables de entorno cuyos valores las colas de salida no deben mostrar. */
  envNames: string[];
};

const PACKAGE_MANAGERS = [
  { lock: ["bun.lock", "bun.lockb"], run: "bun run", install: "bun install --frozen-lockfile" },
  { lock: ["pnpm-lock.yaml"], run: "pnpm run", install: "pnpm install --frozen-lockfile" },
  { lock: ["yarn.lock"], run: "yarn run", install: "yarn install --frozen-lockfile" },
  { lock: ["package-lock.json"], run: "npm run", install: "npm ci" },
] as const;
const NO_LOCKFILE = { run: "npm run", install: "npm install" } as const;

/**
 * Los checks que define un repo: los de su receta cuando tiene receta; si no, los scripts de
 * package.json con el mismo nombre que los checks de la receta, ejecutados con el gestor de
 * paquetes que indique su lockfile.
 */
export function planChecks({ recipe, packageJson, files }: { recipe: Recipe | null; packageJson: string | null; files: readonly string[] }): CheckPlan {
  if (recipe) {
    return {
      source: "recipe",
      setup: recipe.setup,
      checks: CHECKS.flatMap((name) => {
        const command = recipe.checks[name];
        return command ? [{ name, command }] : [];
      }),
      envNames: (recipe.env ?? []).map((e) => e.name),
    };
  }
  const scripts = scriptsOf(packageJson) ?? {};
  const names = CHECKS.filter((name) => name in scripts);
  if (names.length === 0) return { source: "none", setup: [], checks: [], envNames: [] };
  const pm = PACKAGE_MANAGERS.find((m) => m.lock.some((lock) => files.includes(lock))) ?? NO_LOCKFILE;
  return { source: "package", setup: [pm.install], checks: names.map((name) => ({ name, command: `${pm.run} ${name}` })), envNames: [] };
}

/** Names whose values never belong in an output tail, whatever the recipe lists. */
export const SECRET_ENV = ["DEEPSEEK_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CODEX_API_KEY", "OPENAI_API_KEY", "CURSOR_API_KEY", "XAI_API_KEY", "GITHUB_TOKEN", "GH_TOKEN", "FACTORY_INGEST_SECRET", "DATABASE_URL", "DATABASE_URL_UNPOOLED"];

/**
 * The end of a check's output worth keeping: credentials redacted by name and by shape
 * (./recipe `logExcerpt`), any known secret value replaced wherever it appears, cut to
 * OUTPUT_TAIL_LINES lines and OUTPUT_TAIL_CHARS characters.
 */
export function outputTail(output: string, { envNames = [], secrets = [] }: { envNames?: readonly string[]; secrets?: readonly string[] } = {}) {
  return logExcerpt(redactSecrets(output.slice(-OUTPUT_KEEP_CHARS), secrets), [...envNames, ...SECRET_ENV], OUTPUT_TAIL_LINES).slice(-OUTPUT_TAIL_CHARS);
}

/**
 * Ejecuta un comando; exitCode es null cuando fue matado o nunca arrancó. La salida combina stdout y
 * stderr. Solo lanza error cuando la máquina misma no está accesible, lo que no es un resultado del check.
 */
export type CheckRunner = (command: string, timeoutMs: number) => Promise<{ exitCode: number | null; output: string }>;

/** Un comando tal como lo ejecuta bash, con stderr hacia stdout para que la cola se lea en orden. */
export const combined = (command: string) => `exec 2>&1\n${command}`;

/**
 * Ejecuta los checks planificados uno después de otro, todos aunque falle alguno, para que la evidencia
 * diga cuáles pasan y cuáles fallan. Un setup que falla se registra como un check custom fallido antes de ellos.
 */
export async function runChecks(
  plan: Pick<CheckPlan, "checks" | "envNames"> & { setup?: readonly string[] },
  run: CheckRunner,
  { secrets = [], timeoutMs = CHECK_TIMEOUT_MS, now = Date.now }: { secrets?: readonly string[]; timeoutMs?: number; now?: () => number } = {},
): Promise<EvidenceCheck[]> {
  const steps: PlannedCheck[] = [...(plan.setup?.length ? [{ name: "custom" as const, command: plan.setup.join(" && ") }] : []), ...plan.checks];
  const results: EvidenceCheck[] = [];
  for (const step of steps.slice(0, MAX_EVIDENCE_CHECKS)) {
    const started = now();
    const { exitCode, output } = await run(step.command, timeoutMs);
    results.push({
      name: step.name,
      command: step.command.slice(0, 2000),
      exitCode,
      startedAt: new Date(started).toISOString(),
      durationMs: Math.max(0, Math.round(now() - started)),
      outputTail: outputTail(output, { envNames: plan.envNames, secrets }),
      passed: exitCode === 0,
    });
  }
  return results;
}

export const headEvidenceSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("no_checks") }),
  z.object({ state: z.literal("missing") }),
  /** La última evidencia es de otro commit. */
  z.object({ state: z.literal("stale"), sha: z.string() }),
  z.object({ state: z.literal("dirty"), sha: z.string() }),
  /** Checks obligatorios que la evidencia en el head no ejecutó. */
  z.object({ state: z.literal("incomplete"), sha: z.string(), missing: z.array(z.string()) }),
  /** Checks que ejecutaron otro comando que el que nombra la receta registrada del repo, así que no prueban nada sobre ella. */
  z.object({ state: z.literal("untrusted"), sha: z.string(), mismatched: z.array(z.string()) }),
  z.object({ state: z.literal("failed"), sha: z.string(), failed: z.array(z.string()), passed: z.number().int(), total: z.number().int() }),
  z.object({ state: z.literal("verified"), sha: z.string(), passed: z.number().int(), total: z.number().int(), producer: z.enum(PRODUCERS) }),
]);
export type HeadEvidence = z.infer<typeof headEvidenceSchema>;

export type EvidenceRow = { sha: string; clean: boolean; producer: Producer; source: CheckSource; checks: readonly Pick<EvidenceCheck, "name" | "passed" | "command">[]; recordedAt: Date };

/**
 * Qué dice la evidencia de este intento sobre `headSha`. `required` son los checks de la receta
 * registrada del repo, nombres y comandos, cuando la fábrica conoce su receta; sin ella, cuentan
 * los checks que la propia evidencia encontró. Un agente planifica sus checks desde su propio
 * worktree, así que un check cuyo comando difiere del registrado no prueba nada.
 */
export function headEvidence(rows: readonly EvidenceRow[], headSha: string, required: readonly PlannedCheck[] | null): HeadEvidence {
  if (required?.length === 0) return { state: "no_checks" };
  const newestFirst = [...rows].sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
  const atHead = newestFirst.find((r) => r.sha === headSha);
  if (!atHead) {
    const latest = newestFirst[0];
    return latest ? { state: "stale", sha: latest.sha } : { state: "missing" };
  }
  const named = atHead.checks.filter((c) => c.name !== "custom").map((c) => c.name);
  if (!required && named.length === 0) return { state: "no_checks" };
  if (!atHead.clean) return { state: "dirty", sha: headSha };
  const missing = (required ?? []).filter(({ name }) => !named.includes(name)).map(({ name }) => name);
  if (missing.length > 0) return { state: "incomplete", sha: headSha, missing };
  const mismatched = atHead.checks.filter((c) => required?.some((r) => r.name === c.name && r.command.trim() !== c.command.trim())).map((c) => c.name);
  if (mismatched.length > 0) return { state: "untrusted", sha: headSha, mismatched };
  const failed = atHead.checks.filter((c) => !c.passed).map((c) => (c.name === "custom" ? "setup" : c.name));
  const passed = atHead.checks.length - failed.length;
  if (failed.length > 0) return { state: "failed", sha: headSha, failed: [...new Set(failed)], passed, total: atHead.checks.length };
  return { state: "verified", sha: headSha, passed, total: atHead.checks.length, producer: atHead.producer };
}

/** Evidencia que deja el head sin probar, pero que una nueva ejecución de los checks podría resolver. */
export const unproven = (e: HeadEvidence): e is Extract<HeadEvidence, { state: "missing" | "stale" | "dirty" | "incomplete" | "untrusted" }> =>
  e.state === "missing" || e.state === "stale" || e.state === "dirty" || e.state === "incomplete" || e.state === "untrusted";

/** Por qué un head no está probado, como una cláusula. */
export function notVerifiedWhy(e: Extract<HeadEvidence, { state: "missing" | "stale" | "dirty" | "incomplete" | "untrusted" }>) {
  switch (e.state) {
    case "missing":
      return "no checks were reported for it";
    case "stale":
      return `the latest checks ran at ${shortSha(e.sha)}`;
    case "dirty":
      return "the checks ran with uncommitted changes";
    case "incomplete":
      return `the checks didn't include ${e.missing.join(", ")}`;
    case "untrusted":
      return `the checks ran other commands than the recipe records for ${e.mismatched.join(", ")}`;
    default: {
      const never: never = e;
      throw new Error(`unknown evidence state ${String(never)}`);
    }
  }
}

export type EvidenceLine = { text: string; tone: "success" | "destructive" | "warning" | "muted" };

/**
 * La línea que muestra una tarjeta aparte de su etapa: la última evidencia, contrastada con el head
 * del PR cuando el runner lo conoce. Null cuando no se verificó nada y nada está esperando por ello.
 */
export function evidenceLine(summary: EvidenceSummary | null, headSha: string | null, { expected }: { expected: boolean }): EvidenceLine | null {
  if (!summary) return expected ? { text: "Not verified at head", tone: "warning" } : null;
  if (headSha && summary.sha !== headSha) return { text: "Not verified at head", tone: "warning" };
  const passed = summary.checks.filter((c) => c.passed).length;
  const count = `${passed}/${summary.checks.length} check${summary.checks.length === 1 ? "" : "s"}`;
  const at = shortSha(summary.sha);
  if (summary.error) return { text: `Checks did not run at ${at}`, tone: "warning" };
  if (summary.checks.length === 0) return { text: `No checks defined · ${at}`, tone: "warning" };
  if (!summary.clean) return { text: `Not verified at ${at} · uncommitted changes`, tone: "warning" };
  if (passed < summary.checks.length) return { text: `Checks failed at ${at} · ${count}`, tone: "destructive" };
  return { text: `Verified at ${at} · ${count}`, tone: "success" };
}

export const CHECK_NAME_LABELS: Record<EvidenceCheckName, string> = { test: "Tests", lint: "Lint", typecheck: "Typecheck", build: "Build", custom: "Setup" };

export const PRODUCER_LABELS: Record<Producer, string> = { agent: "the agent", runner: "the factory" };

export function formatDuration(ms: number) {
  if (ms < 1000) return `${ms} ms`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/**
 * Whether a checks result is for a head the PR has moved past: another head's checks started after its own. A run records
 * its own start before any work, so every result follows its start in the log.
 */
export function supersededHead(started: readonly string[], sha: string): boolean {
  const last = started.lastIndexOf(sha);
  return last >= 0 && started.slice(last + 1).some((other) => other !== sha);
}
