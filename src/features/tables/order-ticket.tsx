"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Icon, type IconName } from "@/components/icon";
import { freeTable, hasUnservedFood, removeItem, requestBill, sendToKitchen, setItemStatus } from "@/domain/actions";
import { formatMoney } from "@/domain/money";
import type { Database, Id, ItemStatus, MenuItem, Order, OrderItem } from "@/domain/types";
import { useApp } from "@/store/provider";
import type { DishChoice } from "./dish-dialog";
import { TablePicker } from "./table-picker";

const stages: Record<Exclude<ItemStatus, "draft">, [string, IconName]> = {
  new: ["In the queue", "bell"],
  cooking: ["Cooking", "flame"],
  ready: ["Ready to serve", "check"],
  served: ["Served", "plate"],
  cancelled: ["Cancelled", "close"],
};

export function OrderTicket({
  db,
  order,
  tableId,
  title,
  onEdit,
  onAddDishes,
}: {
  db: Database;
  order: Order;
  tableId: Id;
  title: string;
  onEdit: (choice: DishChoice) => void;
  onAddDishes: () => void;
}) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const [picking, setPicking] = useState<"move" | "join" | null>(null);

  const drafts = order.items.filter((i) => i.status === "draft");
  const sent = order.items.filter((i) => i.status !== "draft");
  const live = sent.filter((i) => i.status !== "cancelled");
  const ready = sent.filter((i) => i.status === "ready");
  const total = [...drafts, ...live].reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

  const serve = (items: OrderItem[], label: string) =>
    run(
      label,
      (d, ctx) => setItemStatus(d, { orderId: order.id, itemIds: items.map((i) => i.id), status: "served" }, ctx),
      { undoable: true },
    );
  const remove = (item: OrderItem) =>
    run(
      item.status === "draft" ? `${item.name} removed` : `${item.name} cancelled`,
      (d) => removeItem(d, order.id, item.id),
      { undoable: true },
    );

  return (
    <div className="-mt-1 bg-paper px-4 pt-6 pb-4 shadow-ticket">
      {drafts.length === 0 && live.length === 0 && (
        <div className="py-4 text-center">
          <p className="text-3xl font-bold">Nothing ordered yet</p>
          <Button look="primary" size="large" className="mt-4 w-full lg:hidden" onClick={onAddDishes}>Open the menu</Button>
          <p className="mt-2 hidden lg:block">Add dishes from the menu.</p>
        </div>
      )}

      {drafts.length > 0 && (
        <section className="mb-6">
          <h2 className="border-b-2 border-ink pb-2 text-2xl font-bold">Not sent yet</h2>
          <ul>
            {drafts.map((item) => (
              <Line key={item.id} item={item}>
                <ChangeButton item={item} dish={db.menu.find((m) => m.id === item.menuItemId)} onEdit={onEdit} />
                <RemoveButton label={`Remove ${item.name}`} onClick={() => remove(item)} />
              </Line>
            ))}
          </ul>
          <Button
            look="primary"
            size="large"
            className="mt-4 w-full"
            onClick={() => {
              const done = run(`${title}'s order is in the kitchen`, (d, ctx) => sendToKitchen(d, order.id, ctx), { undoable: true });
              if (done) router.push("/tables");
            }}
          >
            Send to kitchen
          </Button>
        </section>
      )}

      {sent.length > 0 && (
        <section>
          <div className="flex items-center justify-between gap-3 border-b-2 border-ink pb-2">
            <h2 className="text-2xl font-bold">Sent</h2>
            {ready.length > 1 && (
              <Button look="primary" onClick={() => serve(ready, `${title}: ready food served`)}>Serve all ready</Button>
            )}
          </div>
          <ul>
            {sent.map((item) => (
              <Line key={item.id} item={item}>
                {item.status === "ready" && (
                  <Button aria-label={`Serve ${item.name}`} onClick={() => serve([item], `${item.name} served`)}>Serve</Button>
                )}
                {(item.status === "new" || item.status === "cooking") && order.payments.length === 0 && (
                  <RemoveButton label={`Cancel ${item.name}`} onClick={() => remove(item)} />
                )}
              </Line>
            ))}
          </ul>
        </section>
      )}

      {total > 0 && (
        <p className="flex justify-between py-4 text-2xl font-bold">
          <span>Total before tax</span>
          <span>{formatMoney(total)}</span>
        </p>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-dashed border-perforation pt-4">
        {live.length > 0 && (
          <Button
            className="col-span-2"
            size="large"
            disabled={order.billRequestedAt !== null || hasUnservedFood(order)}
            onClick={() => run(`${title} needs the bill`, (d, ctx) => requestBill(d, order.id, ctx), { undoable: true })}
          >
            <Icon name="receipt" />
            {hasUnservedFood(order) ? "Bill, once all is served" : order.billRequestedAt === null ? "Ask for the bill" : "Bill requested"}
          </Button>
        )}
        <Button onClick={() => setPicking("move")}><Icon name="move" />Move table</Button>
        <Button onClick={() => setPicking("join")}><Icon name="join" />Join table</Button>
        {live.length === 0 && (
          <Button
            className="col-span-2"
            onClick={() => {
              if (run(`${title} is free`, (d, ctx) => freeTable(d, order.id, ctx), { undoable: true })) router.push("/tables");
            }}
          >
            Guests left, free the table
          </Button>
        )}
      </div>
      {picking && <TablePicker kind={picking} db={db} order={order} tableId={tableId} onClose={() => setPicking(null)} />}
    </div>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-control text-tomato hover:bg-steel-light">
      <Icon name="close" />
    </button>
  );
}

function Line({ item, children }: { item: OrderItem; children: React.ReactNode }) {
  const cancelled = item.status === "cancelled";
  return (
    <li className="flex min-h-15 items-center gap-2 border-b border-dashed border-perforation py-1.5">
      <span className="w-6 shrink-0 self-start pt-1.5 text-2xl font-bold text-tomato">{item.quantity}</span>
      <span className="min-w-0 flex-1 py-1.5">
        <span className={`block text-2xl leading-tight font-semibold ${cancelled ? "line-through" : ""}`}>{item.name}</span>
        {item.note && <span className="block font-bold text-tomato">{item.note}</span>}
        {item.status !== "draft" && (
          <span className={`flex items-center gap-1.5 ${item.status === "ready" ? "font-bold" : ""}`}>
            <Icon name={stages[item.status][1]} />
            {stages[item.status][0]}
          </span>
        )}
      </span>
      {children}
    </li>
  );
}

function ChangeButton({ item, dish, onEdit }: { item: OrderItem; dish?: MenuItem; onEdit: (choice: DishChoice) => void }) {
  if (!dish) return <strong className="text-tomato">Off the menu</strong>;
  return <Button aria-label={`Change ${item.name}`} onClick={() => onEdit({ dish, item })}>Change</Button>;
}
