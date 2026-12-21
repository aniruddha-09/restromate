"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Quantity } from "@/components/quantity";
import { ScreenState, TicketSkeleton } from "@/components/screen-state";
import { Switch } from "@/components/switch";
import { TableTile, type TileState } from "@/components/table-tile";
import { Ticket } from "@/components/ticket";
import { VegMark } from "@/components/veg-mark";
import { setItemStatus, setSoldOut } from "@/domain/actions";
import { calculateBill } from "@/domain/billing";
import { formatMoney } from "@/domain/money";
import { orderStatus, tableState } from "@/domain/status";
import { minutesBetween, urgency, waitingSince } from "@/domain/timing";
import type { Database, Id, Order, Table } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";

/**
 * Temporary stage 2 page: every shared part, running on the real data.
 * The role screens replace it from stage 3.
 */
export function Workbench() {
  const status = useApp((s) => s.status);
  const db = useApp((s) => s.db);
  const reset = useApp((s) => s.reset);

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-7 gap-y-2 bg-ink px-4 py-3.5 text-paper sm:px-8">
        <h1 className="text-4xl font-bold">Pass</h1>
        <p className="text-2xl">Shared parts, on sample data</p>
        <Button look="onDark" className="ml-auto" onClick={reset}>
          Reset demo
        </Button>
      </header>
      <div className="rail relative z-10 h-8" />
      <main className="pb-24">
        {status === "loading" && (
          <div role="status" className="grid grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] gap-4 px-4 sm:px-8">
            <span className="sr-only">Loading orders</span>
            {[0, 1, 2, 3].map((n) => <TicketSkeleton key={n} />)}
          </div>
        )}
        {status === "error" && (
          <ScreenState title="Orders did not load" text="The data saved in this browser is damaged. Resetting replaces it with fresh sample data.">
            <Button look="danger" size="large" onClick={reset}>Reset demo</Button>
          </ScreenState>
        )}
        {status === "ready" && db && <Parts db={db} />}
      </main>
    </>
  );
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

function who(order: Order, db: Database): string {
  if (order.type !== "dine-in") return order.customer;
  const numbers = db.tables.filter((t) => order.tableIds.includes(t.id)).map((t) => t.number);
  return `Table ${numbers.join(" + ")}`;
}

const typeNames = { "dine-in": "Dine-in", takeaway: "Takeaway", online: "Online" };

function LiveTicket({ order, db }: { order: Order; db: Database }) {
  const now = useNow();
  const run = useApp((s) => s.run);
  const status = orderStatus(order);
  const since = waitingSince(order);
  const minutes = since === null ? null : minutesBetween(since, now);
  const title = who(order, db);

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

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const people = (count: number) => `${count} ${count === 1 ? "guest" : "guests"}`;

function describeTable(table: Table, order: Order | undefined, now: number) {
  const base = tableState(table, order);
  const since = order ? waitingSince(order) : null;
  const minutes = since === null ? null : minutesBetween(since, now);
  const state: TileState = base === "waiting" && minutes !== null && urgency(minutes) === "late" ? "late" : base;
  const guests = order?.type === "dine-in" ? order.guests : 0;
  const detail = {
    free: `${table.seats} seats`,
    reserved: table.reservation ? clock.format(table.reservation.at) : "",
    ordering: people(guests),
    waiting: minutes === null ? "Food is ready" : `${minutes} min`,
    late: `${minutes} min`,
    eating: people(guests),
    bill: order ? formatMoney(calculateBill(order).due) : "",
  }[state];
  return { state, detail };
}

function Tables({ db }: { db: Database }) {
  const now = useNow();
  const [selected, setSelected] = useState<Id | null>(null);
  const orderAt = (table: Table) => db.orders.find((o) => o.id === table.orderId);
  const table = db.tables.find((t) => t.id === selected);
  const order = table && orderAt(table);

  return (
    <section>
      <h2 className="mb-4 text-3xl font-bold">Tables</h2>
      <ul className="grid grid-cols-3 gap-3">
        {db.tables.map((t) => (
          <li key={t.id} className={t.shape === "long" ? "col-span-2" : ""}>
            <TableTile number={t.number} shape={t.shape} {...describeTable(t, orderAt(t), now)} onSelect={() => setSelected(t.id)} />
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
