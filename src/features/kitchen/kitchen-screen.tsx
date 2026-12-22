"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { countOf, formatTime } from "@/domain/describe";
import { dishTotals, kitchenTickets, listTitles, type DishTotal, type KitchenTicket } from "@/domain/kitchen";
import type { Settings } from "@/domain/settings";
import { minutesBetween, urgency } from "@/domain/timing";
import type { Database } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";
import { RailTicket } from "./rail-ticket";
import { SoldOutList } from "./sold-out-list";

export function KitchenScreen() {
  const db = useApp((s) => s.db);
  const now = useNow();
  const [editingMenu, setEditingMenu] = useState(false);
  const soldOut = db?.menu.filter((m) => m.soldOut).length ?? 0;

  return (
    <Screen
      title="Kitchen"
      subtitle={db ? <span aria-live="polite" className="text-2xl font-semibold">{summary(kitchenTickets(db), now, db.settings)}</span> : "Loading"}
      actions={
        <>
          {now > 0 && <time className="mr-2 text-4xl leading-none font-bold">{formatTime(now)}</time>}
          <Button look="onDark" onClick={() => setEditingMenu(true)}>
            {soldOut > 0 ? `Sold out, ${soldOut}` : "Mark sold out"}
          </Button>
        </>
      }
    >
      {(ready) => (
        <>
          <Rail db={ready} now={now} />
          {editingMenu && (
            <Dialog wide title="Sold out today" onClose={() => setEditingMenu(false)}>
              <p className="mb-4">Waiters cannot order a dish while its switch is on.</p>
              <SoldOutList menu={ready.menu} />
            </Dialog>
          )}
        </>
      )}
    </Screen>
  );
}

function summary(tickets: KitchenTicket[], now: number, settings: Settings): string {
  if (tickets.length === 0) return "Nothing to cook";
  const fresh = tickets.filter((t) => t.status === "new").length;
  const late = tickets.filter((t) => urgency(minutesBetween(t.round.sentAt, now), settings) === "late").length;
  return [countOf(tickets.length, "ticket"), fresh && `${fresh} new`, late && `${late} late`]
    .filter(Boolean)
    .join(", ");
}

function Rail({ db, now }: { db: Database; now: number }) {
  const tickets = kitchenTickets(db);
  const batches = dishTotals(tickets).filter((t) => t.quantity > 1);
  return (
    <div className="flex min-h-[calc(100dvh-6.5rem)] flex-col">
      <section aria-label="Tickets" className="flex-1 overflow-x-clip px-4 pb-8 sm:px-8">
        <h2 className="sr-only">Tickets, oldest first</h2>
        {tickets.length === 0 && (
          <ScreenState title="All caught up" text="Every dish is ready. New orders will slide onto the rail here." />
        )}
        <ul className="-mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] items-start gap-x-4 gap-y-8">
          <AnimatePresence initial={false} mode="popLayout">
            {tickets.map((ticket) => (
              <motion.li
                key={ticket.id}
                layout="position"
                initial={{ x: "110vw" }}
                animate={{ x: 0 }}
                exit={{ y: 40, opacity: 0, transition: { duration: 0.2 } }}
                transition={{ type: "spring", stiffness: 210, damping: 27 }}
              >
                <RailTicket ticket={ticket} now={now} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      </section>
      {batches.length > 0 && <CookTogether batches={batches} />}
    </div>
  );
}

function CookTogether({ batches }: { batches: DishTotal[] }) {
  return (
    <section data-batches className="bg-steel-deep px-4 pt-3 pb-24 sm:px-8 lg:sticky lg:bottom-0 lg:z-20 lg:pb-5">
      <h2 className="mb-2 text-[1.75rem] font-bold">Cook together</h2>
      <ul className="flex flex-wrap gap-3">
        {batches.map((batch) => (
          <li key={batch.menuItemId} className="flex min-w-64 flex-1 items-center gap-4 rounded-control bg-paper px-4 py-2.5">
            <span className="text-[4.25rem] leading-[0.9] font-bold text-tomato">{batch.quantity}</span>
            <span>
              <strong className="block text-[2rem] leading-tight">{batch.name}</strong>
              <span className="block text-2xl leading-tight">{listTitles(batch.titles)}</span>
              {batch.notes.length > 0 && (
                <span className="block text-2xl leading-tight font-bold text-tomato">{batch.notes.join(", ")}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
