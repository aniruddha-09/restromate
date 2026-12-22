"use client";

import Link from "next/link";
import { Button } from "@/components/button";
import { TicketFrame } from "@/components/ticket";
import { awaitsPayment, nextStep, orderTotal, promisedAt } from "@/domain/board";
import { formatTime, orderTitle, typeNames } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { defaultSettings } from "@/domain/settings";
import { orderStatus } from "@/domain/status";
import { minutesBetween, urgency, waitingSince } from "@/domain/timing";
import type { Database, Order } from "@/domain/types";
import { useAdvance } from "./board";
import { useApp } from "@/store/provider";

export function BoardTicket({ db, order, now }: { db: Database; order: Order; now: number }) {
  const advance = useAdvance(db);
  const title = orderTitle(order, db.tables);
  const step = nextStep(order);
  const since = waitingSince(order);
  // While food is due, the clock follows the kitchen. After that it shows the whole visit.
  const settings = useApp((s) => s.db?.settings) ?? defaultSettings;
  const minutes = minutesBetween(since ?? order.createdAt, order.closed?.at ?? now);
  const promised = order.closed ? null : promisedAt(order);
  const items = order.items.filter((i) => i.status !== "draft");
  const unsent = order.items.length - items.length;

  const payLabel = order.billRequestedAt === null ? "Take payment" : "Bill requested, take payment";

  const button = step && {
    cooking: step.startsExtras ? "Start extra dishes" : "Start cooking",
    ready: "Mark ready",
    served: order.type === "dine-in" ? "Mark served" : "Picked up",
  }[step.to];

  return (
    <TicketFrame
      size="compact"
      title={title}
      detail={`${typeNames[order.type]}, order ${order.number}${promised ? `, due ${formatTime(promised)}` : ""}`}
      status={orderStatus(order)}
      minutes={minutes}
      urgency={since === null ? null : urgency(minutes, settings)}
    >
      <ul className="px-4 pt-2 leading-snug font-semibold">
        {items.map((item) => (
          <li key={item.id} className="grid grid-cols-[1.375rem_minmax(0,1fr)]">
            <span className="font-bold text-tomato">{item.quantity}</span>
            <span>
              <span className={item.status === "cancelled" ? "line-through" : ""}>{item.name}</span>
              {item.status === "cancelled" && ", cancelled"}
              {item.note && item.status !== "cancelled" && <span className="font-bold text-tomato">, {item.note.toLowerCase()}</span>}
            </span>
          </li>
        ))}
      </ul>
      {unsent > 0 && <p className="px-4 pt-1">More not sent yet</p>}
      <div className="mx-4 mt-2 flex min-h-11 items-center justify-between border-t border-dashed border-perforation">
        <strong className="text-2xl">{formatMoney(orderTotal(order))}</strong>
        {!order.closed && (
          <Link
            href={order.type === "dine-in" ? `/tables/${order.tableIds[0]}/order` : `/takeaway/${order.id}`}
            draggable={false}
            aria-label={`Open ${title}`}
            className="flex min-h-11 min-w-11 items-center justify-end font-semibold underline underline-offset-4"
          >
            Open
          </Link>
        )}
      </div>
      <div className="px-4 pb-4">
        {step && (
          <Button
            className="w-full"
            look={step.to === "cooking" ? "primary" : "outline"}
            aria-label={`${button}, ${title}`}
            onClick={() => advance(order, step.to)}
          >
            {button}
          </Button>
        )}
        {awaitsPayment(order) && (
          <Link
            href={`/billing/${order.id}`}
            draggable={false}
            aria-label={`${payLabel}, ${title}`}
            className="flex min-h-11 items-center justify-center rounded-control border-2 border-ink text-xl font-bold hover:bg-steel-light"
          >
            {payLabel}
          </Link>
        )}
      </div>
    </TicketFrame>
  );
}
