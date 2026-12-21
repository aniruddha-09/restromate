"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { calculateBill } from "@/domain/billing";
import { countOf, orderTitle, typeNames } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { orderStatus } from "@/domain/status";
import type { Database, Id, Order } from "@/domain/types";
import { useApp } from "@/store/provider";
import { PaymentPanel } from "./payment-panel";
import { Receipt } from "./receipt";

const PAID_SHOWN = 8;

/** Bills that can be paid now come first, then those still being cooked. */
function openBills(db: Database): Order[] {
  const rank = (o: Order) => (o.billRequestedAt !== null ? 0 : orderStatus(o) === "served" ? 1 : 2);
  return db.orders
    .filter((o) => !o.closed && calculateBill(o).items.length > 0)
    .sort((a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt);
}

export function BillingScreen() {
  // Read in the browser: waiting for the server would blank the screen between bills.
  const orderId = useParams<{ order?: string[] }>().order?.[0];
  const db = useApp((s) => s.db);
  const requested = db?.orders.filter((o) => !o.closed && o.billRequestedAt !== null).length ?? 0;
  return (
    <Screen
      title="Billing"
      subtitle={db ? `${countOf(openBills(db).length, "open bill")}, ${requested} requested` : "Loading"}
    >
      {(ready) => <Billing db={ready} orderId={orderId} />}
    </Screen>
  );
}

function Billing({ db, orderId }: { db: Database; orderId?: Id }) {
  const open = openBills(db);
  const paid = db.orders
    .filter((o) => o.closed?.reason === "paid")
    .sort((a, b) => (b.closed?.at ?? 0) - (a.closed?.at ?? 0))
    .slice(0, PAID_SHOWN);
  // On a wide screen the most urgent bill is open from the start. A phone shows the list first.
  // That bill then stays open, so paying it never puts another table's bill under the cursor.
  const [firstId, setFirstId] = useState(open[0]?.id);
  const bills = [...open, ...paid];
  let order = bills.find((o) => o.id === (orderId ?? firstId));
  if (!order && !orderId && open[0]) {
    order = open[0];
    setFirstId(order.id);
  }

  return (
    <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)] print:block">
      <nav
        aria-label="Bills"
        className={`${orderId ? "hidden lg:block" : ""} bg-steel-deep px-4 pt-6 pb-28 lg:min-h-[calc(100dvh-7rem)] lg:pl-8 print:hidden`}
      >
        <BillList title="To pay" orders={open} current={order?.id} db={db} empty="Every bill is paid." />
        <BillList title="Paid" orders={paid} current={order?.id} db={db} empty="Nothing paid yet." />
      </nav>
      <div className={`${orderId ? "" : "hidden lg:block"} print:block`}>
        <Link href="/billing" className="flex min-h-12 items-center gap-2 px-4 pt-2 sm:px-8 font-bold lg:hidden print:hidden">
          <Icon name="back" />
          All bills
        </Link>
        {order ? (
          <div key={order.id} className="grid items-start gap-6 px-4 pt-4 pb-28 sm:px-8 lg:pt-8 xl:grid-cols-[23rem_minmax(0,34rem)] xl:justify-center xl:gap-10 print:block print:p-0">
            <Receipt db={db} order={order} />
            {order.closed ? <PaidPanel order={order} next={open[0]} db={db} /> : <PaymentPanel order={order} title={orderTitle(order, db.tables)} />}
          </div>
        ) : (
          <div className="p-8">
            <ScreenState
              title={orderId ? "Bill not found" : "Every bill is paid"}
              text={orderId ? "This order has no bill, or it was cancelled." : "New bills appear here once food has been ordered."}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function BillList({ title, orders, current, db, empty }: { title: string; orders: Order[]; current?: Id; db: Database; empty: string }) {
  return (
    <section className="mb-7">
      <h2 className="mb-2 text-2xl font-bold">{title}</h2>
      {orders.length === 0 && <p>{empty}</p>}
      <ul className="flex flex-col gap-2">
        {orders.map((order) => {
          const bill = calculateBill(order);
          const note = order.closed
            ? typeNames[order.type]
            : bill.paid > 0
              ? "Part paid"
              : order.billRequestedAt !== null
                ? "Bill requested"
                : { new: "Not cooked yet", cooking: "Still cooking", ready: "Food is ready", served: "Served" }[
                    orderStatus(order) as "new" | "cooking" | "ready" | "served"
                  ];
          return (
            <li key={order.id}>
              <Link
                href={`/billing/${order.id}`}
                aria-current={order.id === current ? "true" : undefined}
                className={`block rounded-control border-2 px-3.5 py-2 leading-snug aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:text-paper ${order.billRequestedAt !== null && !order.closed ? "border-turmeric bg-turmeric" : "border-transparent bg-paper"}`}
              >
                <span className="flex items-baseline justify-between gap-2 text-2xl font-bold">
                  <span>{orderTitle(order, db.tables)}</span>
                  <span>{formatMoney(order.closed ? bill.total : bill.due)}</span>
                </span>
                {note}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PaidPanel({ order, next, db }: { order: Order; next: Order | undefined; db: Database }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Recording the last payment removes the button that had focus.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, []);
  const change = order.payments.reduce((sum, p) => sum + (p.cashReceived === null ? 0 : p.cashReceived - p.amount), 0);
  return (
    <section aria-label="Payment" className="print:hidden">
      <h2 ref={heading} tabIndex={-1} className="flex w-fit items-center gap-3 text-4xl font-bold">
        <Icon name="check" />
        Paid
      </h2>
      {change > 0 && <p className="mt-2 text-2xl">Change given: <strong>{formatMoney(change)}</strong></p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button size="large" onClick={() => window.print()}>
          <Icon name="receipt" />
          Print receipt
        </Button>
        {next && (
          <Link href={`/billing/${next.id}`} className="flex min-h-14 items-center rounded-control bg-ink px-5 text-2xl font-bold text-paper hover:bg-ink-soft">
            Next bill, {orderTitle(next, db.tables).replace("Table", "table")}
          </Link>
        )}
      </div>
    </section>
  );
}
