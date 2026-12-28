"use client";

import { NEW_SECRET_NAME_MAX } from "@factory/core";
import { CheckIcon } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { refusalProps, useFocusRefused } from "@/components/kit/field-refusal";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { type DeleteSecretState, deleteSecret, saveSecret, type SecretState } from "../../app/(dashboard)/repos/actions";

const IDLE = { kind: "idle" } as const;

function Done({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="status" className="flex items-start gap-1.5 text-pretty text-success-foreground text-xs">
      <CheckIcon aria-hidden className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * La fila de un secreto borrado deja la lista, y su botón Delete con ella, así que la sección cuenta qué pasó y toma el
 * foco en su lugar. `count` distingue dos notas con el mismo texto.
 */
const Notes = createContext<{ note: { text: string; count: number } | null; show: (text: string) => void }>({ note: null, show: () => {} });

export function SecretNotes({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<{ text: string; count: number } | null>(null);
  return <Notes value={{ note, show: (text) => setNote((current) => ({ text, count: (current?.count ?? 0) + 1 })) }}>{children}</Notes>;
}

export function SecretNote() {
  const { note } = use(Notes);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (note) ref.current?.focus();
  }, [note]);
  return note ? (
    <div ref={ref} tabIndex={-1} className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Done>{note.text}</Done>
    </div>
  ) : null;
}

/**
 * Guarda un secreto, o uno nuevo cuando `name` es null. El resultado se muestra bajo los inputs y la página permanece
 * donde está. Un rechazo marca el campo que nombra y conserva lo escrito; un guardado vacía los inputs, que son de solo
 * lectura mientras corre, en vez de perder lo escrito entonces. Escribir de nuevo limpia cualquiera de los dos resultados.
 */
/** `save` es la server action; una prueba pasa una falsa. */
export function SecretForm({ repo, name, save = saveSecret }: { repo: string; name: string | null; save?: typeof saveSecret }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [cleared, setCleared] = useState<SecretState | null>(null);
  const { state: sent, pending, form } = useFormAction<SecretState>(
    async (previous, data) => {
      const result = await save(previous, data);
      setRequestId(crypto.randomUUID());
      if (result.kind === "saved") formRef.current?.reset();
      return result;
    },
    IDLE,
    kindError,
  );
  const state: SecretState = sent === cleared ? IDLE : sent;
  useFocusRefused(formRef, state);
  const label = name ?? "a new secret";
  const errorId = `${id}-error`;
  return (
    <form
      ref={formRef}
      {...form}
      onSubmit={(event) => {
        if (pending) event.preventDefault();
        else form.onSubmit(event);
      }}
      onInput={() => setCleared(sent)}
      className="flex flex-col gap-1.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="repo" value={repo} />
        <input type="hidden" name="requestId" value={requestId} />
        {name ? (
          <input type="hidden" name="name" value={name} />
        ) : (
          <Input
            name="name"
            required
            pattern="[A-Za-z_][A-Za-z0-9_]*"
            maxLength={NEW_SECRET_NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            placeholder="NAME"
            aria-label={`Name of a new secret of ${repo}`}
            className="h-8 w-48 font-mono text-xs"
            readOnly={pending}
            {...refusalProps(state, "name", errorId)}
          />
        )}
        <Input
          name="value"
          type="password"
          required
          autoComplete="new-password"
          spellCheck={false}
          placeholder="Value"
          aria-label={`Value of ${label} of ${repo}`}
          className="h-8 w-56 font-mono text-xs"
          readOnly={pending}
          {...refusalProps(state, "value", errorId)}
        />
        {/* aria-busy, not disabled: a disabled button drops focus to the page, and focus stays on Save through a save. */}
        <Button type="submit" variant="outline" size="sm" className="press aria-busy:opacity-64" aria-busy={pending || undefined} aria-label={`Save ${label} of ${repo}`}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
      {state.kind === "error" ? (
        <p id={errorId} role="alert" className="text-pretty text-destructive-foreground text-xs">
          {state.message}
        </p>
      ) : state.kind === "saved" ? (
        <Done>{state.message}</Done>
      ) : null}
    </form>
  );
}

/** Pregunta antes de borrar. La nota de la sección dice qué pasó, ya que la fila puede dejar la lista. */
export function DeleteSecretButton({ repo, name }: { repo: string; name: string }) {
  const { show } = use(Notes);
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const { state, pending, form } = useFormAction<DeleteSecretState>(
    async (previous, data) => {
      const result = await deleteSecret(previous, data);
      setRequestId(crypto.randomUUID());
      if (result.kind === "deleted") show(result.message);
      return result;
    },
    IDLE,
    kindError,
    { typed: false },
  );
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="press" disabled={pending} onClick={() => setOpen(true)} aria-label={`Delete ${name} of ${repo}`}>
        {pending ? <Spinner /> : null}
        Delete
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>Jobs in {repo} that start from now on run without it. Its value is never shown again, so you would need it at hand to save it back.</AlertDialogDescription>
          </AlertDialogHeader>
          <form
            {...form}
            onSubmit={(event) => {
              form.onSubmit(event);
              setOpen(false);
            }}
          >
            <input type="hidden" name="repo" value={repo} />
            <input type="hidden" name="name" value={name} />
            <input type="hidden" name="requestId" value={requestId} />
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="ghost" />}>Keep</AlertDialogClose>
              <Button type="submit" variant="destructive">
                Delete
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogPopup>
      </AlertDialog>
      {state.kind === "error" ? <FormError className="basis-full text-xs">{state.message}</FormError> : null}
    </>
  );
}
