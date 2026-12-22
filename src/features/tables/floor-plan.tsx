"use client";

import {
  DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { TableTile } from "@/components/table-tile";
import { joinTables, moveTable, openTable } from "@/domain/actions";
import { countOf, describeTable, formatTime, orderTitle } from "@/domain/describe";
import { inFloorOrder } from "@/domain/setup";
import type { Database, Id, Table } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";

export function FloorPlan() {
  const db = useApp((s) => s.db);
  const now = useNow();
  return (
    <Screen title="Tables" subtitle={db ? summary(db, now) : "Loading"}>
      {(ready) => <Floor db={ready} now={now} />}
    </Screen>
  );
}

function summary(db: Database, now: number): string {
  const tiles = db.tables.map((t) => describeTable(t, db, now));
  // Joined tables share an order, so they count once.
  const orders = (state: string) =>
    new Set(tiles.filter((t) => t.state === state).map((t) => t.order?.id)).size;
  const parts = [`${tiles.filter((t) => t.state === "free").length} free`];
  if (orders("ready")) parts.push(`${orders("ready")} with food ready`);
  if (orders("late")) parts.push(`${orders("late")} running late`);
  if (orders("bill")) parts.push(`${orders("bill")} ${orders("bill") === 1 ? "needs" : "need"} the bill`);
  return parts.join(", ");
}

function Floor({ db, now }: { db: Database; now: number }) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const [seating, setSeating] = useState<Id | null>(null);
  const [joining, setJoining] = useState<{ from: Id; to: Id } | null>(null);
  const dndId = useId();
  // A short hold on touch, so scrolling the page never picks up a table.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const find = (id: Id) => db.tables.find((t) => t.id === id);

  function drop({ active, over }: DragEndEvent) {
    const from = find(String(active.id));
    const to = over && find(String(over.id));
    if (!from || !to || from.orderId === to.orderId) return;
    if (to.orderId) setJoining({ from: from.id, to: to.id });
    else {
      run(`Table ${from.number} moved to table ${to.number}`, (d) => moveTable(d, from.id, to.id), { undoable: true });
    }
  }

  const table = seating ? find(seating) : undefined;
  if (db.tables.length === 0) {
    return <ScreenState title="No tables yet" text="A manager can add tables in Setup." />;
  }
  return (
    <div className="mx-auto max-w-2xl px-5 pt-5 pb-28">
      <DndContext id={dndId} sensors={sensors} onDragEnd={drop}>
        <ul className="grid grid-cols-3 gap-3 sm:gap-5">
          {inFloorOrder(db.tables).map((t) => (
            <li
              key={t.id}
              className={t.shape === "long" ? "col-span-2" : ""}
              style={{ gridRow: t.position.y + 1, gridColumnStart: t.position.x + 1 }}
            >
              <FloorTable
                table={t}
                db={db}
                now={now}
                onSelect={() => (t.orderId ? router.push(`/tables/${t.id}/order`) : setSeating(t.id))}
              />
            </li>
          ))}
        </ul>
      </DndContext>
      <p className="mt-5 text-ink-soft">
        Tap a table to open it. Hold and drag one to move its guests, or drop it on a busy table to join them.
      </p>
      {table && !table.orderId && <SeatGuests table={table} onClose={() => setSeating(null)} />}
      {joining && <ConfirmJoin db={db} {...joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

function FloorTable({ table, db, now, onSelect }: { table: Table; db: Database; now: number; onSelect: () => void }) {
  const { name, state, detail, order } = describeTable(table, db, now);
  const drag = useDraggable({ id: table.id, disabled: !order });
  const drop = useDroppable({ id: table.id });
  const { transform, isDragging } = drag;
  const isTarget = drop.isOver && !isDragging;
  // Dragging is an extra. The same actions are buttons on the order screen, so
  // the tile stays a plain button for keyboards and screen readers.
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      {...drag.listeners}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={`relative ${isDragging ? "z-20 opacity-90" : ""} ${isTarget ? "rounded-table outline-4 outline-offset-4 outline-ink" : ""}`}
    >
      <TableTile name={name} state={state} detail={detail} shape={table.shape} onSelect={onSelect} />
    </div>
  );
}

function SeatGuests({ table, onClose }: { table: Table; onClose: () => void }) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const { reservation } = table;
  const [guests, setGuests] = useState(reservation?.guests ?? Math.min(2, table.seats));

  return (
    <Dialog title={`Seat table ${table.number}`} onClose={onClose}>
      {reservation && (
        <p className="mb-4 bg-steel-light p-3">
          Reserved for <strong>{reservation.name}</strong>, {countOf(reservation.guests, "guest")} at{" "}
          {formatTime(reservation.at)}. Seating anyone here ends the reservation.
        </p>
      )}
      <div className="mb-5 flex items-center justify-between gap-4">
        <span className="text-2xl font-semibold">Guests</span>
        <Quantity label="Guests" value={guests} onChange={setGuests} max={20} />
      </div>
      {guests > table.seats && (
        <p className="mb-4">This table has {table.seats} seats. You can join another table after seating them.</p>
      )}
      <Button
        look="primary"
        size="large"
        className="w-full"
        onClick={() => {
          const seated = run(`Seat table ${table.number}`, (d, ctx) => openTable(d, table.id, guests, ctx), { quiet: true });
          onClose();
          if (seated) router.push(`/tables/${table.id}/order`);
        }}
      >
        {reservation ? `Seat ${reservation.name}'s table` : "Take order"}
      </Button>
    </Dialog>
  );
}

function ConfirmJoin({ db, from, to, onClose }: { db: Database; from: Id; to: Id; onClose: () => void }) {
  const run = useApp((s) => s.run);
  const titleOf = (id: Id) => {
    const table = db.tables.find((t) => t.id === id);
    const order = db.orders.find((o) => o.id === table?.orderId);
    return order ? orderTitle(order, db.tables) : "";
  };
  const names = `${titleOf(from)} and ${titleOf(to).replace("Table", "table")}`;
  return (
    <Dialog title={`Join ${names.replace("Table", "table")}?`} onClose={onClose}>
      <p className="mb-5">Their orders become one order with one bill.</p>
      <Button
        look="primary"
        size="large"
        className="w-full"
        onClick={() => {
          run(`${names} joined`, (d) => joinTables(d, to, from), { undoable: true });
          onClose();
        }}
      >
        Join tables
      </Button>
    </Dialog>
  );
}
