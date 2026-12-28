import type { Stage } from "@factory/core";
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, CircleDotDashedIcon, CircleDotIcon, CircleXIcon, GitPullRequestArrowIcon, type LucideIcon } from "lucide-react";

/** `dot` fills a small swatch; `icon` with `tone` is the stage's status icon in list rows and board headers. */
export const STAGE_META: Record<Stage, { label: string; dot: string; icon: LucideIcon; tone: string }> = {
  queued: { label: "Queued", dot: "bg-stage-queued", icon: CircleDashedIcon, tone: "text-muted-foreground/72" },
  triage: { label: "Triage", dot: "bg-stage-triage", icon: CircleDotDashedIcon, tone: "text-stage-triage" },
  investigating: { label: "Investigating", dot: "bg-stage-investigating", icon: CircleDotDashedIcon, tone: "text-stage-investigating" },
  implementing: { label: "Implementing", dot: "bg-stage-implementing", icon: CircleDotIcon, tone: "text-stage-implementing" },
  verifying: { label: "Verifying", dot: "bg-stage-verifying", icon: CircleDotIcon, tone: "text-stage-verifying" },
  pr: { label: "PR · CI", dot: "bg-stage-pr", icon: GitPullRequestArrowIcon, tone: "text-stage-pr" },
  waiting: { label: "Needs you", dot: "bg-stage-waiting", icon: CircleAlertIcon, tone: "text-stage-waiting" },
  merged: { label: "Merged", dot: "bg-stage-merged", icon: CircleCheckIcon, tone: "text-stage-merged" },
  failed: { label: "Failed", dot: "bg-stage-failed", icon: CircleXIcon, tone: "text-stage-failed" },
};

/**
 * El tono del icono del grupo y de la columna Failed. La detención de una persona no es un error, así que uno que
 * solo contiene trabajos detenidos, todos mostrados, quita el rojo. `stopped` tiene una marca por trabajo mostrado;
 * `total` cuenta los trabajos del grupo.
 */
export function failedToneOf(stopped: readonly boolean[], total: number = stopped.length): string {
  return stopped.length > 0 && stopped.length === total && stopped.every(Boolean) ? "text-muted-foreground" : STAGE_META.failed.tone;
}
