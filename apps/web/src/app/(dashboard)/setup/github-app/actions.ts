"use server";

import { type WebhookRunResult, webhookRunResult } from "@factory/db";
import { z } from "zod";
import { requireCan } from "../../../../principal";
import { db, tasks } from "../../../../services";

/**
 * `started`: la tarea corre para `requestId`, bajo el que registra cómo terminó; `rotate` indica que un secreto ya estaba
 * guardado. La página permanece donde está en cualquiera de los dos casos.
 */
export type WebhookState = { kind: "idle" } | { kind: "started"; rotate: boolean; requestId: string } | { kind: "error"; message: string };

export async function configureWebhook(_previous: WebhookState, form: FormData): Promise<WebhookState> {
  await requireCan("change_settings");
  const requestId = z.uuid().safeParse(form.get("requestId"));
  if (!requestId.success) return { kind: "error", message: "The webhook form is incomplete. Reload the page." };
  try {
    await (await tasks()).start("configureWebhook", [{ requestId: requestId.data }], `configureWebhook:${requestId.data}`);
    return { kind: "started", rotate: form.get("rotate") === "true", requestId: requestId.data };
  } catch (error) {
    console.error(JSON.stringify({ level: "warn", component: "web", msg: "configureWebhook did not start", error: String(error) }));
    return { kind: "error", message: "Render could not be reached, so nothing changed. Try again in a minute." };
  }
}

/** Cómo terminó la ejecución que inició una pulsación, leído por el id de petición de la propia pulsación; null mientras no ha terminado. */
export async function webhookRunOf(requestId: string): Promise<WebhookRunResult | null> {
  await requireCan("change_settings");
  const id = z.uuid().safeParse(requestId);
  return id.success ? webhookRunResult(db().db, id.data) : null;
}
