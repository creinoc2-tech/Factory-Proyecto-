"use client";

import { useRouter } from "next/navigation";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { WebhookRunResult } from "@factory/db";
import { configureWebhook, type WebhookState, webhookRunOf } from "./actions";
import { WEBHOOK_WAIT_MS, webhookButton, webhookRunNote } from "./webhook-copy";

type Run = ReturnType<typeof useRun>;

function useRun() {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const run = useFormAction<WebhookState>(
    async (previous, data) => {
      const result = await configureWebhook(previous, data);
      setRequestId(crypto.randomUUID());
      return result;
    },
    { kind: "idle" },
    kindError,
    { typed: false },
  );
  return { ...run, requestId };
}

/** El botón está en la cabecera de la tarjeta y su resultado en el cuerpo de la tarjeta, así que ambos leen una misma ejecución. */
const RunContext = createContext<Run | null>(null);

export function WebhookRun({ children }: { children: ReactNode }) {
  return <RunContext value={useRun()}>{children}</RunContext>;
}

const useRunContext = () => {
  const run = use(RunContext);
  if (!run) throw new Error("the webhook button needs WebhookRun");
  return run;
};

/**
 * La primera pulsación configura enseguida. Una rotación rompe las entregas firmadas de GitHub hasta que GitHub tenga el
 * nuevo secreto, así que pregunta antes.
 */
export function WebhookButton({ secretStored }: { secretStored: boolean }) {
  const { form, pending, requestId } = useRunContext();
  const [confirming, setConfirming] = useState(false);
  const verb = webhookButton(secretStored);
  const fields = (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="rotate" value={String(secretStored)} />
    </>
  );
  if (!secretStored) {
    return (
      <form {...form}>
        {fields}
        <Button type="submit" className="press" disabled={pending}>
          {pending ? <Spinner /> : null}
          {verb}
        </Button>
      </form>
    );
  }
  return (
    <>
      <Button type="button" variant="outline" className="press" disabled={pending} onClick={() => setConfirming(true)}>
        {pending ? <Spinner /> : null}
        {verb}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate the webhook secret?</AlertDialogTitle>
            <AlertDialogDescription>The factory seals a new secret and hands it to GitHub. Until GitHub holds it, deliveries fail their signature check. The factory polls GitHub either way, so no work is lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <form
            {...form}
            onSubmit={(event) => {
              form.onSubmit(event);
              setConfirming(false);
            }}
          >
            {fields}
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="ghost" />}>Keep the secret</AlertDialogClose>
              <Button type="submit">Rotate</Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

const POLL_MS = 2_000;

/**
 * El resultado de la última pulsación, dentro de la tarjeta Webhook. Pide el resultado que registró su ejecución bajo el
 * id de petición de la pulsación hasta que hay uno o pasó WEBHOOK_WAIT_MS, luego vuelve a leer la página para que la
 * tarjeta muestre el estado guardado.
 */
export function WebhookResult({ read = webhookRunOf }: { read?: (requestId: string) => Promise<WebhookRunResult | null> }) {
  const { state } = useRunContext();
  if (state.kind === "error") return <FormError className="text-xs">{state.message}</FormError>;
  if (state.kind !== "started") return null;
  return <RunNote key={state.requestId} requestId={state.requestId} rotate={state.rotate} read={read} />;
}

function RunNote({ requestId, rotate, read }: { requestId: string; rotate: boolean; read: (requestId: string) => Promise<WebhookRunResult | null> }) {
  const router = useRouter();
  const [answer, setAnswer] = useState<{ result: WebhookRunResult | null; late: boolean }>({ result: null, late: false });
  useEffect(() => {
    const since = Date.now();
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const result = await read(requestId).catch(() => null);
      if (stopped) return;
      const late = result === null && Date.now() - since >= WEBHOOK_WAIT_MS;
      setAnswer({ result, late });
      if (result !== null) router.refresh();
      else if (!late) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [requestId, read, router]);
  const note = webhookRunNote(rotate, answer.result, answer.late);
  return (
    <p role="status" className={note.failed ? "text-pretty text-destructive-foreground text-xs" : "text-pretty text-muted-foreground text-xs"} data-webhook-run={note.waiting ? "waiting" : note.failed ? "failed" : "done"}>
      {note.text}
    </p>
  );
}
