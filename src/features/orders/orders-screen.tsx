"use client";

import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { columnOf, isPending, matchesSearch } from "@/domain/board";
import { countOf, orderTitle, typeNames } from "@/domain/describe";
import { receiveOnlineOrder } from "@/domain/online";
import type { Database, Order } from "@/domain/types";
import { useApp } from "@/store/provider";
import { Board } from "./board";
import { OnlineTray } from "./online-tray";
import { sampleOnlineOrder } from "./sample-order";

export function OrdersScreen() {
  const db = useApp((s) => s.db);
  const run = useApp((s) => s.run);
  return (
    <Screen
      title="Orders"
      subtitle={db ? summary(db) : "Loading"}
      actions={
        <Button
          look="onDark"
          onClick={() =>
            run("Sample online order added", (d, ctx) => receiveOnlineOrder(d, sampleOnlineOrder(d.menu), ctx))
          }
        >
          Demo: simulate online order
        </Button>
      }
    >
      {(ready) => <Orders db={ready} />}
    </Screen>
  );
}

function summary(db: Database): string {
  const active = db.orders.filter((o) => {
    const column = columnOf(o);
    return column !== null && column !== "paid";
  }).length;
  const pending = db.orders.filter(isPending).length;
  return pending > 0 ? `${active} active, ${pending} online to answer` : `${active} active`;
}

type Filter = "all" | Order["type"];
const filters: Filter[] = ["all", "dine-in", "takeaway", "online"];

function Orders({ db }: { db: Database }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const searchId = useId();

  const onBoard = db.orders.filter((o) => columnOf(o) !== null);
  const words = search.trim();
  const found = onBoard.filter(
    (o) => (filter === "all" || o.type === filter) && (!words || matchesSearch(o, db.tables, words)),
  );

  return (
    <>
      {/* Not filtered: an unanswered order must never be hidden. */}
      <OnlineTray db={db} orders={db.orders.filter(isPending)} />
      <div className="flex flex-wrap items-center gap-3 px-4 pt-5 pb-4 sm:px-8">
        <div className="relative w-full sm:w-80">
          <label htmlFor={searchId} className="sr-only">Search orders</label>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Number, table, name or dish"
            autoComplete="off"
            className="min-h-12 w-full rounded-control border-2 border-ink bg-paper pr-3 pl-11 placeholder:text-ink-soft"
          />
        </div>
        <div role="group" aria-label="Order type" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className="min-h-12 rounded-control border-2 border-ink px-3.5 font-bold aria-pressed:bg-ink aria-pressed:text-paper"
            >
              {f === "all" ? "All" : typeNames[f]}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="font-semibold">
          {(words || filter !== "all") && `${countOf(found.length, "order")} found`}
        </p>
      </div>
      {found.length === 0 ? (
        <div className="py-6">
          <ScreenState
            title={onBoard.length === 0 ? "No orders yet" : "No orders found"}
            text={onBoard.length === 0 ? "Orders appear here once a waiter sends them to the kitchen." : "Try another word, or show every order again."}
          >
            {onBoard.length > 0 && (
              <Button look="primary" size="large" onClick={() => { setFilter("all"); setSearch(""); }}>Show all orders</Button>
            )}
          </ScreenState>
        </div>
      ) : (
        <Board db={db} orders={found} />
      )}
      <Cancelled db={db} />
    </>
  );
}

function Cancelled({ db }: { db: Database }) {
  // Tables freed before anything was ordered are not worth listing.
  const orders = db.orders.filter((o) => o.closed?.reason === "cancelled" && o.items.length > 0);
  if (orders.length === 0) return null;
  return (
    <details className="mx-4 mb-28 bg-paper px-5 sm:mx-8">
      <summary className="min-h-12 cursor-pointer py-3 font-bold">Cancelled and rejected, {orders.length}</summary>
      <ul className="pb-3">
        {orders.map((o) => (
          <li key={o.id} className="border-t border-dashed border-perforation py-2.5">
            <strong>{orderTitle(o, db.tables)}</strong>, order {o.number},{" "}
            {o.type === "online" && o.acceptance.state === "rejected"
              ? `rejected: ${o.acceptance.reason}`
              : "cancelled"}
          </li>
        ))}
      </ul>
    </details>
  );
}
