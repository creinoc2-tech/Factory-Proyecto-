import { activeHref, NAV } from "./shell/nav";

export const NOT_FOUND_TITLE = "Nothing here";

/** Un área solo para el dueño, con la frase que le explica a un miembro por qué está cerrada, escrita completa para el número de cada nombre. */
export type OwnerArea = { label: string; why: string };

const OWNER_AREAS: readonly (OwnerArea & { prefix: string })[] = [
  { prefix: "/settings", label: "Settings", why: "Settings change how the factory works for everyone, so only the owner can open them." },
  { prefix: "/repos", label: "Repositories", why: "Repositories decide where the factory works for everyone, so only the owner can open them." },
  { prefix: "/setup", label: "Setup", why: "Setup changes how the factory works for everyone, so only the owner can open it." },
];

/** The owner-only area a path lies in, named for a member who reached it; null for every other path, Account included. */
export function ownerOnlyArea(pathname: string): OwnerArea | null {
  if (pathname === "/settings/account" || pathname.startsWith("/settings/account/")) return null;
  const area = OWNER_AREAS.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return area ? { label: area.label, why: area.why } : null;
}

/** El título de la banda, que repite la pestaña del navegador. */
export const ownerOnlyTitle = (area: OwnerArea) => `Only the owner can open ${area.label}`;

/** The section a missing page sits under, for the band's crumb: Jobs for `/jobs/bogus`, nothing for `/nope`. */
export function notFoundParent(pathname: string): { href: string; label: string } | null {
  const href = activeHref(NAV, pathname);
  if (href === null || href === pathname) return null;
  const item = NAV.flatMap((group) => group.items).find((i) => i.href === href);
  return item ? { href: item.href, label: item.label } : null;
}
