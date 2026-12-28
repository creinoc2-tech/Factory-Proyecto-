import type { PlannedCheck } from "./evidence";
import { matchesAny } from "./globs";
import { CHECKS, RECIPE_PATH } from "./recipe";

const WORKFLOWS = [".github/workflows/**"];
const PACKAGE_JSON = "package.json";

export type Scripts = Readonly<Record<string, string>>;

/** Los `scripts` con valor de texto de un package.json; null cuando falta o no es JSON. */
export function scriptsOf(packageJson: string | null): Scripts | null {
  if (packageJson === null) return null;
  try {
    const scripts = (JSON.parse(packageJson) as { scripts?: Record<string, unknown> } | null)?.scripts ?? {};
    return Object.fromEntries(Object.entries(scripts).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  } catch {
    return null;
  }
}

const RUNS_SCRIPT = /\b(?:bun|npm|pnpm|yarn)\s+(?:run\s+)?([\w][\w:.-]*)/g;

/**
 * Los scripts que ejecutan los comandos en cualquiera de estas versiones, siguiendo cuando un script
 * llama a otro. Un script que solo está en el head también cuenta, así que agregar uno se nota igual
 * que cambiar uno.
 */
export function usedScripts(commands: readonly string[], ...versions: readonly Scripts[]): string[] {
  const used = new Set<string>();
  const queue = [...commands];
  for (let command = queue.pop(); command !== undefined; command = queue.pop()) {
    for (const [, name] of command.matchAll(RUNS_SCRIPT)) {
      if (!name || used.has(name)) continue;
      const bodies = versions.flatMap((scripts) => (name in scripts ? [scripts[name]!] : []));
      if (bodies.length === 0) continue;
      used.add(name);
      queue.push(...bodies);
    }
  }
  return [...used].sort();
}

/**
 * Por qué este PR edita aquello en lo que confía la fábrica, un motivo cada uno; vacío cuando no lo
 * hace. `required` son los checks de la receta registrada, null para un repo cuyos checks son los
 * scripts de su package.json. `base` y `head` son las dos versiones de los scripts de package.json;
 * null cuando no se pudo leer una.
 */
export function trustedEdits({ files, required, base, head }: { files: readonly string[]; required: readonly PlannedCheck[] | null; base: Scripts | null; head: Scripts | null }): string[] {
  const reasons: string[] = [];
  if (files.includes(RECIPE_PATH)) reasons.push(`The pull request edits the recipe the factory trusts: ${RECIPE_PATH}.`);
  const workflows = files.filter((file) => matchesAny(file, WORKFLOWS));
  if (workflows.length > 0) reasons.push(`The pull request edits CI workflows (${workflows.slice(0, 3).join(", ")}${workflows.length > 3 ? ` and ${workflows.length - 3} more` : ""}).`);
  if (files.includes(PACKAGE_JSON)) {
    if (!base || !head) reasons.push("The pull request edits package.json, and its scripts couldn't be compared with the base branch's.");
    else {
      const commands = required ? required.map((c) => c.command) : CHECKS.map((name) => `bun run ${name}`);
      const changed = usedScripts(commands, base, head).filter((name) => base[name] !== head[name]);
      if (changed.length > 0) reasons.push(`The pull request edits the check scripts the factory trusts: ${changed.map((name) => `package.json scripts.${name}`).join(", ")}.`);
    }
  }
  return reasons;
}
