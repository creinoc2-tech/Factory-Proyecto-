"use client";

import { FormError } from "@/components/form-error";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/**
 * La línea de la fila de guardado para un rechazo. Cuando los campos muestran sus propios mensajes, la fila solo los
 * cuenta, con las mismas palabras para un campo que para varios; si no, muestra el propio mensaje.
 */
export function rowError(state: { kind: string; message?: string; fields?: Partial<Record<string, string>> }): string | null {
  if (state.kind !== "error") return null;
  const count = Object.keys(state.fields ?? {}).length;
  if (count === 0) return state.message ?? null;
  return `Nothing was saved: ${count} ${count === 1 ? "field needs" : "fields need"} a fix.`;
}

/**
 * El único patrón de guardado de las tarjetas de setup: estado a la izquierda, botón a la derecha, en el pie teñido de la
 * tarjeta. `quiet` deja el botón en outline, para un segundo formulario en una página que ya tiene su acción primaria.
 */
export function SaveRow({ pending, error, errorId, status, label, quiet = false }: { pending: boolean; error: string | null; errorId: string; status: string | null; label: string; quiet?: boolean }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-end gap-3 border-t bg-muted/40 px-4 py-2">
      {error ? (
        <FormError id={errorId} className="me-auto min-w-0 flex-1 basis-60 text-pretty">
          {error}
        </FormError>
      ) : status && !pending ? (
        <p role="status" className="me-auto min-w-0 flex-1 basis-60 text-pretty text-muted-foreground text-sm">
          {status}
        </p>
      ) : null}
      <Button type="submit" variant={quiet ? "outline" : "default"} className="press" disabled={pending}>
        {pending ? <Spinner /> : null}
        {label}
      </Button>
    </div>
  );
}
