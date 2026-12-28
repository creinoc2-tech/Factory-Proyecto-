import type { WebhookRunResult } from "@factory/db";

/** El nombre del botón, que repite cada frase que indica al dueño que lo pulse. Un módulo simple, para que la página del servidor pueda llamarlo. */
export const webhookButton = (secretStored: boolean) => (secretStored ? "Rotate the webhook secret" : "Configure webhook");

/** Cuánto espera la tarjeta el resultado de una ejecución antes de decir que no llegó ninguno. */
export const WEBHOOK_WAIT_MS = 90_000;

/**
 * Lo que la tarjeta dice sobre una pulsación: el resultado registrado de su propia ejecución cuando existe, si no que está
 * en curso o, una vez pasado WEBHOOK_WAIT_MS (`late`), que no llegó ningún resultado.
 */
export function webhookRunNote(rotate: boolean, result: WebhookRunResult | null, late: boolean): { text: string; waiting: boolean; failed: boolean } {
  if (result?.outcome === "configured") {
    return { text: rotate ? "Secret rotated. GitHub signs every delivery with the new one." : "Webhook configured. GitHub signs every delivery with the stored secret.", waiting: false, failed: false };
  }
  if (result?.outcome === "no_hook") return { text: "Nothing changed: the App has no webhook yet. Follow the step below, then press the button again.", waiting: false, failed: true };
  // Una ejecución puede fallar después de sellar el nuevo secreto, así que el texto no promete qué secreto tiene GitHub.
  if (result?.outcome === "failed") return { text: `The webhook was not configured: ${result.detail.replace(/[.\s]+$/, "")}. Run it again; GitHub may still sign with the previous secret until it succeeds.`, waiting: false, failed: true };
  if (late) return { text: "No result from the webhook task yet. It may have stopped: read the workflow logs, then try again.", waiting: false, failed: true };
  return { text: rotate ? "Rotating the secret. This card updates when the task finishes." : "Configuring the webhook. This card updates when the task finishes.", waiting: true, failed: false };
}
