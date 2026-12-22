"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { isPending, promisedAt } from "@/domain/board";
import { formatTime } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { orderStatus } from "@/domain/status";
import { amountToPay, canBePickedUp, openTakeaways, type PickupOrder } from "@/domain/takeaway";
import { useApp, useNow } from "@/store/provider";
import { OnlineTray } from "@/features/orders/online-tray";
import { DetailsDialog } from "./details-dialog";

export function TakeawayScreen() {
  const router = useRouter();
  const db = useApp((s) => s.db);
  const now = useNow();
  const [adding, setAdding] = useState(false);
  const orders = db ? openTakeaways(db) : [];
  const waiting = orders.filter(canBePickedUp).length;
  return (
    <Screen title="Takeaway" subtitle={db ? `${orders.length} open${waiting ? `, ${waiting} ready` : ""}` : "Loading"}>
      {(ready) => (
        <>
        <OnlineTray db={ready} orders={ready.orders.filter(isPending)} />
        <div className="mx-auto max-w-6xl px-4 pt-5 pb-28 sm:px-8">
          <Button look="primary" size="large" className="mb-5 max-sm:w-full" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            New takeaway
          </Button>
          {orders.length === 0 && (
            <ScreenState title="No takeaway orders" text="Start one for a customer at the counter or on the phone." />
          )}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {orders.map((order) => <li key={order.id}><Card order={order} now={now} /></li>)}
          </ul>
          {adding && <DetailsDialog onClose={() => setAdding(false)} onStarted={(id) => router.push(`/takeaway/${id}`)} />}
        </div>
        </>
      )}
    </Screen>
  );
}

function Card({ order, now }: { order: PickupOrder; now: number }) {
  const ready = canBePickedUp(order);
  const status = orderStatus(order);
  const promised = promisedAt(order);
  const late = !ready && status !== "served" && promised !== null && promised < now;
  const [icon, label] = ready
    ? (["bell", "Ready to pick up"] as const)
    : status === "served"
      ? (["plate", "Picked up, not paid"] as const)
      : order.items.some((i) => i.status === "draft") || status === "draft"
        ? (["pencil", "Not all sent yet"] as const)
        : status === "new"
          ? (["clock", "In the queue"] as const)
          : (["flame", "Cooking"] as const);
  const due = amountToPay(order);
  return (
    <Link href={`/takeaway/${order.id}`} className={`block h-full p-4 shadow-ticket ${ready ? "bg-turmeric" : "bg-paper"}`}>
      <h2 className="text-[2.125rem] leading-none font-bold [overflow-wrap:anywhere]">{order.customer}</h2>
      <p className="mt-1">{order.type === "online" ? "Online order" : "Order"} {order.number}{order.phone && `, ${order.phone}`}</p>
      <p className="mt-3 flex items-center gap-2 text-2xl font-bold"><Icon name={icon} />{label}</p>
      <p className={`mt-3 flex justify-between gap-3 border-t border-dashed pt-2 font-semibold ${ready ? "border-ink" : "border-perforation"}`}>
        <span className={late ? "flex items-center gap-1.5 font-bold text-tomato" : ""}>
          {late && <Icon name="alert" />}
          {promised === null ? "No set time" : `${late ? "Late, due" : "Due"} ${formatTime(promised)}`}
        </span>
        {due !== null && <span>{due === 0 ? "Paid" : `${formatMoney(due)} to pay`}</span>}
      </p>
    </Link>
  );
}
