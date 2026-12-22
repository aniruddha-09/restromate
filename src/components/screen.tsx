"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useRef } from "react";
import { screensFor } from "@/domain/access";
import { isPending } from "@/domain/board";
import type { Database } from "@/domain/types";
import { useMember } from "@/features/account/account-provider";
import { AccountMenu } from "@/features/account/account-menu";
import { useApp } from "@/store/provider";
import { Button } from "./button";
import { Icon } from "./icon";
import { ScreenState, TicketSkeleton } from "./screen-state";

/** Screens where a new online order can be accepted or rejected. */
const answers = ["/orders", "/takeaway"];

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
  const load = useApp((s) => s.load);
  const offline = useApp((s) => s.offline);
  const pathname = usePathname();
  const links = screensFor(useMember().role);
  const pending = db?.orders.filter(isPending).length ?? 0;
  const main = useRef<HTMLElement>(null);
  const mainId = useId();

  return (
    <>
      <a
        href={`#${mainId}`}
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
        className="fixed top-3 left-3 z-50 -translate-y-24 rounded-control bg-paper px-5 py-3 font-bold focus:translate-y-0 print:hidden"
      >
        Skip to content
      </a>
      <header className="flex flex-wrap print:hidden items-center justify-between gap-x-6 gap-y-2 bg-ink px-4 pt-3 pb-3 text-paper sm:px-8">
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
            {links.length > 1 && (
              <nav aria-label="Screens" className="-ml-2 flex flex-wrap sm:ml-0">
                {links.map((screen) => (
                  <Link
                    key={screen.href}
                    href={screen.href}
                    aria-current={pathname.startsWith(screen.href) ? "page" : undefined}
                    className="flex min-h-11 items-center px-2 font-semibold sm:px-3 underline-offset-8 aria-[current=page]:underline aria-[current=page]:decoration-3"
                  >
                    <span>
                      {screen.name}
                      {pending > 0 && answers.includes(screen.href) && (
                        <span className="ml-1.5 inline-grid h-6 min-w-6 place-items-center rounded-full bg-turmeric px-1.5 text-lg leading-none font-bold text-ink">
                          {pending}
                          <span className="sr-only"> to answer</span>
                        </span>
                      )}
                    </span>
                  </Link>
                ))}
              </nav>
            )}
            <AccountMenu />
          </div>
        )}
      </header>
      <div className="rail relative z-10 h-4 print:hidden sm:h-6" />
      <div role="status" className="print:hidden">
        {offline && (
          <p className="flex items-center justify-center gap-2 bg-turmeric px-4 py-2.5 text-center font-bold">
            <Icon name="alert" />
            No connection. Keep this page open, and your changes will be saved when it returns.
          </p>
        )}
      </div>
      <main ref={main} id={mainId} tabIndex={-1} className="outline-none">
        {status === "loading" && (
          <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-4 px-4 sm:px-8">
            <span className="sr-only">Loading</span>
            {[0, 1, 2, 3].map((n) => <TicketSkeleton key={n} />)}
          </div>
        )}
        {status === "error" && (
          <ScreenState title="Orders did not load" text="The server did not answer. Check your connection.">
            <Button look="primary" size="large" onClick={() => void load()}>Try again</Button>
          </ScreenState>
        )}
        {status === "ready" && db && children(db)}
      </main>
    </>
  );
}
