"use client";

import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable,
  useSensor, useSensors,
} from "@dnd-kit/core";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { advanceOrder, awaitsPayment, columnOf, columns, nextStep, type Column } from "@/domain/board";
import { orderTitle } from "@/domain/describe";
import type { Database, Id, Order } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";
import { BoardTicket } from "./board-ticket";

const names: Record<Column, string> = {
  new: "New",
  cooking: "Cooking",
  ready: "Ready",
  served: "Served or picked up",
  paid: "Paid",
};
const PAID_SHOWN = 10;

export function useAdvance(db: Database) {
  const run = useApp((s) => s.run);
  return (order: Order, to: Column) => {
    const title = orderTitle(order, db.tables);
    const done = order.type !== "dine-in" && to === "served" ? "picked up" : to;
    const label = nextStep(order)?.startsExtras ? `${title}: extra dishes are cooking` : `${title} is ${done}`;
    run(label, (d, ctx) => advanceOrder(d, order.id, to, ctx), { undoable: true });
  };
}

export function Board({ db, orders }: { db: Database; orders: Order[] }) {
  const router = useRouter();
  const now = useNow();
  const advance = useAdvance(db);
  const [dragging, setDragging] = useState<Id | null>(null);
  // A dropped ticket is already where the hand put it, so it must not fly there again.
  const [dropped, setDropped] = useState<Id | null>(null);
  // A ticket is rebuilt in its new column, so keyboard focus has to be carried over.
  const focusedRef = useRef<Id | null>(null);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const held = orders.find((o) => o.id === dragging);
  const target = held && (awaitsPayment(held) ? "paid" : nextStep(held)?.to);

  const inColumn = (column: Column) => {
    const list = orders.filter((o) => columnOf(o) === column);
    return column === "paid"
      ? list.sort((a, b) => (b.closed?.at ?? 0) - (a.closed?.at ?? 0))
      : list.sort((a, b) => a.createdAt - b.createdAt);
  };

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={({ active }) => {
        setDragging(String(active.id));
        setDropped(String(active.id));
      }}
      onDragCancel={() => setDragging(null)}
      onDragEnd={({ active, over }) => {
        setDragging(null);
        const order = orders.find((o) => o.id === active.id);
        if (!order || !over || over.id === columnOf(order)) return;
        // Only a payment can move an order to Paid, so the cashier screen takes over.
        if (over.id === "paid" && awaitsPayment(order)) router.push(`/billing/${order.id}`);
        else advance(order, over.id as Column);
      }}
    >
      <motion.div layoutScroll className={`overflow-x-auto scroll-px-4 px-4 pb-8 sm:px-8 ${dragging ? "" : "max-sm:snap-x"}`}>
        <div className="grid min-w-[78rem] grid-cols-5 gap-3">
          {columns.map((column) => {
            const list = inColumn(column);
            const shown = column === "paid" ? list.slice(0, PAID_SHOWN) : list;
            return (
              <BoardColumn key={column} column={column} count={list.length} isTarget={target === column}>
                {shown.map((order, index) => (
                  <DraggableTicket
                    key={order.id}
                    db={db}
                    order={order}
                    now={now}
                    place={`${column} ${index}`}
                    instant={dropped === order.id}
                    focusedRef={focusedRef}
                    onPress={() => setDropped(null)}
                  />
                ))}
                {list.length > shown.length && <li className="px-1">Showing the latest {PAID_SHOWN}</li>}
              </BoardColumn>
            );
          })}
        </div>
      </motion.div>
      <DragOverlay dropAnimation={null}>
        {held && (
          <div className="rotate-2">
            <BoardTicket db={db} order={held} now={now} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function BoardColumn({ column, count, isTarget, children }: { column: Column; count: number; isTarget: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={`column-${column}`}
      className={`min-h-80 snap-start rounded-table p-2 outline-3 -outline-offset-3 ${isTarget ? (isOver ? "bg-steel-light outline-ink" : "bg-steel-deep outline-ink outline-dashed") : "bg-steel-deep outline-transparent"}`}
    >
      <h2 id={`column-${column}`} className="flex justify-between gap-2 px-1 pt-1 pb-2.5 text-2xl leading-tight font-bold">
        {names[column]}
        <span>{count}</span>
      </h2>
      <ul className="flex flex-col gap-3">
        {children}
        {count === 0 && <li className="px-1 text-ink-soft">None right now</li>}
      </ul>
    </section>
  );
}

function DraggableTicket({
  db,
  order,
  now,
  place,
  instant,
  focusedRef,
  onPress,
}: {
  db: Database;
  order: Order;
  now: number;
  /** Column and position. The ticket glides only when this changes. */
  place: string;
  instant: boolean;
  focusedRef: React.RefObject<Id | null>;
  onPress: () => void;
}) {
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focusedRef.current === order.id && document.activeElement === document.body) element.current?.focus();
  }, [focusedRef, order.id]);

  // The button on each ticket does the same job, so dragging can stay mouse and touch only.
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: order.id, disabled: nextStep(order) === null && !awaitsPayment(order) });
  return (
    <motion.li
      ref={(node) => {
        element.current = node;
        setNodeRef(node);
      }}
      tabIndex={-1}
      onFocus={() => (focusedRef.current = order.id)}
      onClickCapture={onPress}
      layout="position"
      layoutId={order.id}
      layoutDependency={place}
      transition={instant ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 32 }}
      {...listeners}
      className={`select-none [-webkit-touch-callout:none] ${isDragging ? "opacity-30" : ""} ${listeners ? "cursor-grab" : ""}`}
    >
      <BoardTicket db={db} order={order} now={now} />
    </motion.li>
  );
}
