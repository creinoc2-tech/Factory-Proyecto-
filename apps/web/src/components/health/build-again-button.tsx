"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

/** Mientras el inicio va en camino el botón lo indica y no admite una segunda pulsación, así un clic envía un solo inicio. */
export function BuildAgainButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" disabled={pending} aria-busy={pending || undefined}>
      {pending ? "Starting…" : "Build again"}
    </Button>
  );
}
