"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { ScreenState, TicketSkeleton } from "@/components/screen-state";
import { Switch } from "@/components/switch";
import { TableTile } from "@/components/table-tile";
import { Ticket } from "@/components/ticket";
import { VegMark } from "@/components/veg-mark";
import { setItemStatus, setSoldOut } from "@/domain/actions";
import { describeTable, orderTitle, typeNames } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { orderStatus } from "@/domain/status";
import { minutesBetween, urgency, waitingSince } from "@/domain/timing";
import type { Database, Id, Order, Table } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";

/**
 * Temporary stage 2 page: every shared part, running on the real data.
 * It goes once every role has its own screen.
 */
export function Workbench() {
  return <Screen title="Shared parts" subtitle="Every part, on sample data">{(db) => <Parts db={db} />}</Screen>;
}

function Parts({ db }: { db: Database }) {
  const active = db.orders.filter((o) => {
    const s = orderStatus(o);
    return s === "new" || s === "cooking" || s === "ready";
  });
  return (
    <>
      <section aria-label="Tickets" className="-mt-3 overflow-x-auto px-4 pb-8 sm:px-8">
        <h2 className="sr-only">Tickets</h2>
        {active.length === 0 ? (
          <ScreenState title="All caught up" text="Every order has been served. New ones will hang here." />
        ) : (
          <ul className="flex items-start gap-4">
            {active.map((order) => (
              <li key={order.id} className="min-w-58 flex-1 basis-58">
                <LiveTicket order={order} db={db} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-10 bg-steel-deep px-4 py-8 sm:px-8 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <Tables db={db} />
        <Menu db={db} />
      </div>
      <Controls />
    </>
  );
}

function LiveTicket({ order, db }: { order: Order; db: Database }) {
  const now = useNow();
  const run = useApp((s) => s.run);
  const status = orderStatus(order);
  const since = waitingSince(order);
  const minutes = since === null ? null : minutesBetween(since, now);
  const title = orderTitle(order, db.tables);

  const step = ({
    new: { from: "new", to: "cooking", button: "Start cooking", done: "cooking" },
    cooking: { from: "cooking", to: "ready", button: "Ready", done: "ready" },
    ready: {
      from: "ready",
      to: "served",
      button: order.type === "dine-in" ? "Served" : "Picked up",
      done: order.type === "dine-in" ? "served" : "picked up",
    },
  } as const)[status as "new" | "cooking" | "ready"];

  return (
    <Ticket
      title={title}
      detail={`${typeNames[order.type]}, order ${order.number}`}
      status={status}
      minutes={minutes}
      urgency={minutes === null ? null : urgency(minutes)}
      items={order.items.filter((i) => i.status !== "draft")}
    >
      <Button
        size="large"
        look={status === "new" ? "primary" : "outline"}
        aria-label={`${step.button}, ${title}`}
        onClick={() =>
          run(
            `${title} is ${step.done}`,
            (current, ctx) =>
              setItemStatus(
                current,
                {
                  orderId: order.id,
                  itemIds: order.items.filter((i) => i.status === step.from).map((i) => i.id),
                  status: step.to,
                },
                ctx,
              ),
            { undoable: true },
          )
        }
      >
        {step.button}
      </Button>
    </Ticket>
  );
}

function Tables({ db }: { db: Database }) {
  const now = useNow();
  const [selected, setSelected] = useState<Id | null>(null);
  const tile = (t: Table) => {
    const { name, state, detail } = describeTable(t, db, now);
    return { name, state, detail };
  };
  const table = db.tables.find((t) => t.id === selected);
  const order = table && describeTable(table, db, now).order;

  return (
    <section>
      <h2 className="mb-4 text-3xl font-bold">Tables</h2>
      <ul className="grid grid-cols-3 gap-3">
        {db.tables.map((t) => (
          <li key={t.id} className={t.shape === "long" ? "col-span-2" : ""}>
            <TableTile shape={t.shape} {...tile(t)} onSelect={() => setSelected(t.id)} />
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-4 min-h-14">
        {table
          ? order
            ? `Table ${table.number}: order ${order.number}, ${order.items.map((i) => `${i.quantity} ${i.name}`).join(", ")}`
            : `Table ${table.number} has no order.`
          : "Tap a table to see what is on it."}
      </p>
    </section>
  );
}

function Menu({ db }: { db: Database }) {
  const run = useApp((s) => s.run);
  return (
    <section>
      <h2 className="mb-4 text-3xl font-bold">Menu, with the sold-out switch</h2>
      <ul className="grid gap-x-8 bg-paper px-5 py-2 sm:grid-cols-2 xl:grid-cols-3">
        {db.menu.map((dish) => (
          <li key={dish.id} className="flex items-center gap-2.5 border-b border-dashed border-perforation">
            <VegMark veg={dish.veg} />
            <span className="flex-1 leading-tight font-semibold">
              {dish.name}
              {dish.soldOut && <span className="block text-base font-bold text-tomato">Sold out</span>}
            </span>
            <span>{formatMoney(dish.price)}</span>
            <Switch
              label={`${dish.name} sold out`}
              checked={dish.soldOut}
              onChange={(soldOut) =>
                run(
                  soldOut ? `${dish.name} is sold out` : `${dish.name} is back on the menu`,
                  (current) => setSoldOut(current, dish.id, soldOut),
                  { undoable: true },
                )
              }
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Controls() {
  const [count, setCount] = useState(2);
  return (
    <section className="px-4 py-8 sm:px-8">
      <h2 className="mb-4 text-3xl font-bold">Buttons and messages</h2>
      <div className="flex flex-wrap items-center gap-3">
        <Button look="primary">Send to kitchen</Button>
        <Button>Split bill</Button>
        <Button look="danger">Cancel order</Button>
        <Button disabled>Nothing to send</Button>
        <Quantity label="Butter Naan" value={count} onChange={setCount} />
      </div>
      <div className="mt-8 grid items-start gap-6 md:grid-cols-3">
        <ScreenState title="No online orders" text="New ones will appear here as they come in." />
        <ScreenState title="Orders did not load" text="Check the connection, then try again.">
          <Button look="danger" size="large">Try again</Button>
        </ScreenState>
        <TicketSkeleton />
      </div>
    </section>
  );
}
