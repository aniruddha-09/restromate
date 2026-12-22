"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { countOf } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import type { Database, Order } from "@/domain/types";
import { DishDialog, type DishChoice } from "./dish-dialog";
import { MenuPicker } from "./menu-picker";
import { OrderTicket } from "./order-ticket";

type View = "menu" | "order";

/** The menu beside the order, or as two tabs on a phone. */
export function OrderPad({
  db,
  order,
  title,
  home,
  children,
}: {
  db: Database;
  order: Order;
  title: string;
  /** Where to go once the order is sent. */
  home: string;
  /** What else can be done with this order, below its dishes. */
  children: React.ReactNode;
}) {
  // Waiters open a busy table to serve or check it, and a new one to add dishes.
  const [view, setView] = useState<View>(order.rounds.length > 0 ? "order" : "menu");
  const [choice, setChoice] = useState<DishChoice | null>(null);

  const drafts = order.items.filter((i) => i.status === "draft");
  const count = drafts.reduce((sum, i) => sum + i.quantity, 0);
  const value = drafts.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const tab = (name: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === name}
      onClick={() => setView(name)}
      className="min-h-12 flex-1 border-b-4 border-transparent text-2xl font-bold aria-pressed:border-ink"
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="sticky top-0 z-10 flex bg-steel-deep px-4 lg:hidden">
        {tab("menu", "Menu")}
        {tab("order", count > 0 ? `Order, ${count} new` : "Order")}
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-8 lg:px-8">
        <section aria-label="Menu" className={`${view === "menu" ? "" : "hidden"} pb-32 lg:block`}>
          <MenuPicker menu={db.menu} order={order} onChoose={setChoice} />
        </section>
        <section aria-label="Order" className={`${view === "order" ? "" : "hidden"} px-4 pb-32 lg:sticky lg:top-0 lg:block lg:max-h-dvh lg:overflow-y-auto lg:px-1`}>
          <OrderTicket db={db} order={order} title={title} home={home} onEdit={setChoice} onAddDishes={() => setView("menu")}>
            {children}
          </OrderTicket>
        </section>
      </div>
      {view === "menu" && count > 0 && (
        <div data-bottom-bar className="fixed inset-x-0 bottom-0 z-20 bg-steel-deep p-4 lg:hidden">
          <Button look="primary" size="large" className="w-full justify-between!" onClick={() => setView("order")}>
            <span aria-live="polite">{countOf(count, "new item")}, {formatMoney(value)}</span>
            <span>Check order</span>
          </Button>
        </div>
      )}
      {choice && <DishDialog key={choice.dish.id} choice={choice} orderId={order.id} onClose={() => setChoice(null)} />}
    </>
  );
}
