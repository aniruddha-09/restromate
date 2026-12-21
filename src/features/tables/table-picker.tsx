"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { joinTables, moveTable } from "@/domain/actions";
import { countOf, orderTitle, tableNumbers } from "@/domain/describe";
import type { Database, Id, Order } from "@/domain/types";
import { useApp } from "@/store/provider";

/** The tap and keyboard way to do what dragging does on the floor plan. */
export function TablePicker({
  kind,
  db,
  order,
  tableId,
  onClose,
}: {
  kind: "move" | "join";
  db: Database;
  order: Order;
  tableId: Id;
  onClose: () => void;
}) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const [chosen, setChosen] = useState<Id | null>(null);

  const from = db.tables.find((t) => t.id === tableId);
  const free = db.tables
    .filter((t) => !t.orderId && !t.reservation)
    .map((t) => ({ id: t.id, name: String(t.number), detail: `Free, ${countOf(t.seats, "seat")}` }));
  const busy = db.orders
    .filter((o) => !o.closed && o.id !== order.id)
    .flatMap((o) =>
      o.type === "dine-in"
        ? [{ id: o.tableIds[0], name: tableNumbers(o.tableIds, db.tables), detail: `Order ${o.number}, ${countOf(o.guests, "guest")}` }]
        : [],
    );
  const options = kind === "move" ? free : [...free, ...busy];
  const target = options.find((o) => o.id === chosen);
  const mergesOrders = kind === "join" && busy.some((o) => o.id === chosen);

  function confirm() {
    if (!from || !target) return;
    if (kind === "move") {
      const moved = run(`Table ${from.number} moved to table ${target.name}`, (d) => moveTable(d, from.id, target.id), { undoable: true });
      if (moved) router.replace(`/tables/${target.id}/order`);
    } else {
      run(`${orderTitle(order, db.tables)} joined with table ${target.name}`, (d) => joinTables(d, from.id, target.id), { undoable: true });
    }
    onClose();
  }

  return (
    <Dialog title={kind === "move" ? `Move table ${from?.number} to` : `Join ${orderTitle(order, db.tables).replace("Table", "table")} with`} onClose={onClose}>
      {options.length === 0 ? (
        <p className="pb-2">Every table is taken or reserved.</p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2">
            {options.map((option) => (
              <li key={option.id}>
                <button
                  type="button"
                  aria-pressed={chosen === option.id}
                  onClick={() => setChosen(option.id)}
                  className="flex min-h-18 w-full flex-col justify-center rounded-control border-2 border-line px-3 py-2 text-left leading-tight aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
                >
                  <strong className="text-2xl leading-tight">Table {option.name}</strong>
                  {option.detail}
                </button>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="min-h-6 py-3">{mergesOrders && "Both orders become one, with one bill."}</p>
          <Button look="primary" size="large" className="w-full" disabled={!target} onClick={confirm}>
            {!target ? "Choose a table" : kind === "move" ? `Move to table ${target.name}` : `Join with table ${target.name}`}
          </Button>
        </>
      )}
    </Dialog>
  );
}
