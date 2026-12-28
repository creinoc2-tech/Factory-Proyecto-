"use client";

import { usePathname } from "next/navigation";
import { useMe } from "@/components/me";
import { NOT_FOUND_TITLE, notFoundParent, ownerOnlyArea, ownerOnlyTitle } from "@/components/not-found-copy";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { documentTitle } from "@/lib/page-title";

/**
 * Dentro del layout del dashboard, así que la barra lateral, la banda de cabecera y el pie permanecen. Un miembro que sigue
 * un enlace a una página de dueño se entera de por qué está cerrada; cualquier otro recibe la respuesta simple. El dueño
 * puede abrir todas las páginas, así que para él un 404 solo significa que la página no existe. El estado sigue siendo 404
 * en ambos casos.
 */
export default function DashboardNotFound() {
  const me = useMe();
  const pathname = usePathname();
  const area = me.role === "member" ? ownerOnlyArea(pathname) : null;
  const title = area ? ownerOnlyTitle(area) : NOT_FOUND_TITLE;
  return (
    <Page title={title} parent={notFoundParent(pathname) ?? undefined} width="2xl" center>
      <title>{documentTitle(title)}</title>
      <div className="flex flex-col items-center gap-4 text-center">
        <p className="text-pretty text-muted-foreground text-sm">
          {area ? `${area.why} Your own sign-in lives under Account.` : me.role === "owner" ? "This page does not exist." : "This page does not exist, or your role cannot open it."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {area ? (
            <Button className="press" render={<a href="/settings/account" />}>
              Open Account
            </Button>
          ) : null}
          {/* A plain link, as on the root 404: next/link would add a link runtime chunk to every dashboard page. */}
          <Button variant={area ? "outline" : "default"} className="press" render={<a href="/" />}>
            Back to Home
          </Button>
        </div>
      </div>
    </Page>
  );
}
