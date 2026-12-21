"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Database } from "@/domain/types";
import { useApp } from "@/store/provider";
import { Button } from "./button";
import { Icon } from "./icon";
import { ScreenState, TicketSkeleton } from "./screen-state";

// Each role joins this list when its screen is built.
const roles = [
  { href: "/orders", name: "Manager" },
  { href: "/tables", name: "Waiter" },
  { href: "/kitchen", name: "Kitchen" },
  { href: "/parts", name: "Parts" },
];

/** The frame around every screen: header, steel rail, and the loading and error states. */
export function Screen({
  title,
  subtitle,
  back,
  actions,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  back?: { href: string; label: string };
  /** Buttons that belong to this screen, shown in the header. */
  actions?: React.ReactNode;
  children: (db: Database) => React.ReactNode;
}) {
  const status = useApp((s) => s.status);
  const db = useApp((s) => s.db);
  const reset = useApp((s) => s.reset);
  const pathname = usePathname();

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-ink px-4 pt-3 pb-3 text-paper sm:px-8">
        <div className="flex min-w-0 items-center gap-2">
          {back && (
            <Link href={back.href} aria-label={back.label} className="-ml-2 grid size-12 shrink-0 place-items-center text-3xl">
              <Icon name="back" />
            </Link>
          )}
          <div>
            <h1 className="text-4xl leading-none font-bold">{title}</h1>
            {subtitle && <p className="mt-1">{subtitle}</p>}
          </div>
        </div>
        {!back && (
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            <nav aria-label="Role" className="-ml-2 flex sm:ml-0">
              {roles.map((role) => (
                <Link
                  key={role.href}
                  href={role.href}
                  aria-current={pathname === role.href ? "page" : undefined}
                  className="flex min-h-11 items-center px-2 font-semibold sm:px-3 underline-offset-8 aria-[current=page]:underline aria-[current=page]:decoration-3"
                >
                  {role.name}
                </Link>
              ))}
            </nav>
            <Button look="onDark" className="max-sm:px-3" onClick={reset}>
              <span>Reset<span className="max-sm:sr-only"> demo</span></span>
            </Button>
          </div>
        )}
      </header>
      <div className="rail relative z-10 h-4 sm:h-6" />
      <main>
        {status === "loading" && (
          <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-4 px-4 sm:px-8">
            <span className="sr-only">Loading</span>
            {[0, 1, 2, 3].map((n) => <TicketSkeleton key={n} />)}
          </div>
        )}
        {status === "error" && (
          <ScreenState title="Orders did not load" text="The data saved in this browser is damaged. Resetting replaces it with fresh sample data.">
            <Button look="danger" size="large" onClick={reset}>Reset demo</Button>
          </ScreenState>
        )}
        {status === "ready" && db && children(db)}
      </main>
    </>
  );
}
