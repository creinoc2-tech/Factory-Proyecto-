import type { Role } from "@factory/core";
import { LockIcon } from "lucide-react";
import type { ReactNode } from "react";
import { UserAvatar } from "@/components/user-avatar";

/** Una persona tal como la muestran Account y Members: avatar, el login en la tipografía sans y una línea tenue debajo. */
export function Person({ login, note }: { login: string; note: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <UserAvatar login={login} />
      <div className="min-w-0">
        <p className="truncate font-medium text-sm">{login}</p>
        <p className="truncate text-muted-foreground text-xs">{note}</p>
      </div>
    </div>
  );
}

/** El rol como texto simple; el del dueño lleva un candado, ya que nadie puede cambiarlo. */
export function RoleMark({ role }: { role: Role }) {
  return (
    <span className="flex h-8 items-center gap-1.5 px-0.5 text-sm sm:h-7">
      {role === "owner" ? "Owner" : "Member"}
      {role === "owner" ? <LockIcon aria-label="Fixed" className="size-3 text-muted-foreground" /> : null}
    </span>
  );
}
