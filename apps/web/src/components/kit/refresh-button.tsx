"use client";

import { RotateCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Pide al servidor la página otra vez en el lugar, conservando scroll y foco, para una lectura que falló en el servidor. */
export function RefreshButton({ children = "Try again" }: { children?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" size="sm" variant="outline" className="press" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? <Spinner /> : <RotateCwIcon />}
      {children}
    </Button>
  );
}
