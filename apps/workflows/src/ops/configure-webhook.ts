import { type Db, gitHubAppCredentials, recordWebhookRun, rotateWebhookSecret, type SealingKeys, storedGitHubApp } from "@factory/db";
import { type Fetch, gitHubApp, type HookConfig, HookMissing, noHookStep, webhookUrl } from "@factory/github";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Refused } from "../failure";

/** `requestId` nombra la pulsación del dashboard, así que su resultado se registra donde lo lee la página de setup. Una ejecución iniciada a mano no tiene ninguno. */
export const ConfigureWebhookInput = z.strictObject({ requestId: z.uuid().optional() });
export type ConfigureWebhookInput = z.infer<typeof ConfigureWebhookInput>;

export interface ConfigureWebhookDeps {
  db: Db;
  keys: SealingKeys;
  publicUrl: string;
  fetch?: Fetch;
}

export type ConfigureWebhookResult = { kind: "configured"; hook: HookConfig } | { kind: "no_hook"; step: string };

/** Configura el webhook y registra cómo terminó la pulsación: configurado, sin hook que apuntar o fallido con el motivo. */
export async function configureWebhook(deps: ConfigureWebhookDeps, input: ConfigureWebhookInput = {}): Promise<ConfigureWebhookResult> {
  const record = async (result: Parameters<typeof recordWebhookRun>[2]) => {
    if (input.requestId) await recordWebhookRun(deps.db, input.requestId, result);
  };
  try {
    const result = await rotate(deps);
    await record(result.kind === "configured" ? { outcome: "configured" } : { outcome: "no_hook", detail: result.step });
    return result;
  } catch (error) {
    // configureWebhook corre una vez, sin reintentos, así que una excepción es cómo terminó esta pulsación.
    await record({ outcome: "failed", detail: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

async function rotate(deps: ConfigureWebhookDeps): Promise<ConfigureWebhookResult> {
  const [credentials, stored] = await Promise.all([gitHubAppCredentials(deps.db, deps.keys), storedGitHubApp(deps.db)]);
  if (!credentials || !stored) throw new Refused("no GitHub App is set up");
  const secret = randomBytes(32).toString("hex");
  const app = gitHubApp(credentials, deps.fetch ? { fetch: deps.fetch } : {});
  try {
    const hook = await rotateWebhookSecret(deps.db, deps.keys, secret, () => app.setHook({ url: webhookUrl(deps.publicUrl), secret }));
    return { kind: "configured", hook };
  } catch (error) {
    if (error instanceof HookMissing) return { kind: "no_hook", step: noHookStep(stored.slug, deps.publicUrl) };
    throw error;
  }
}
