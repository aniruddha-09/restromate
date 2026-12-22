"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback } from "react";
import { Icon, type IconName } from "@/components/icon";
import { ScreenFallback, ScreenState } from "@/components/screen-state";
import { ordering } from "@/data/ordering";
import { orderTotal } from "@/domain/board";
import { progressOf, type Progress } from "@/domain/cart";
import { formatTime } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import type { Order } from "@/domain/types";
import { CustomerPage, Unreachable, useFresh } from "./customer-page";

const REFRESH = 5_000;

export function FollowOrder() {
  const { code, order: orderId } = useParams<{ code: string; order: string }>();
  const { data, failed, refresh } = useFresh(useCallback(() => ordering.track(code, orderId), [code, orderId]), REFRESH);
  if (data === undefined && !failed) return <ScreenFallback label="Loading your order" />;
  const menuLink = (
    <Link href={`/menu/${code}`} className="flex min-h-14 items-center justify-center rounded-control border-2 border-ink bg-paper px-5 text-2xl font-bold hover:bg-steel-light">
      Back to the menu
    </Link>
  );
  if (!data) {
    return (
      <CustomerPage title="Your order">
        {data === null ? (
          <ScreenState title="No such order" text="Check the link. If you just ordered, call the restaurant.">{menuLink}</ScreenState>
        ) : (
          <Unreachable onRetry={() => void refresh()} />
        )}
      </CustomerPage>
    );
  }
  return (
    <CustomerPage title={data.name}>
      <div className="mx-auto max-w-md">
        {failed && <p role="status" className="mb-4 bg-turmeric px-4 py-3 font-bold">No connection. This may be out of date.</p>}
        <Ticket order={data.order} />
        <div className="mt-5">{menuLink}</div>
      </div>
    </CustomerPage>
  );
}

function describe(progress: Progress): { icon: IconName; title: string; text: string } {
  switch (progress.state) {
    case "waiting":
      return { icon: "clock", title: "Waiting for the restaurant", text: "They have your order and will accept it soon. This page updates by itself." };
    case "rejected":
      return { icon: "close", title: "Your order was not accepted", text: `The restaurant said: ${progress.reason}. You have nothing to pay.` };
    case "cancelled":
      return { icon: "close", title: "Your order was cancelled", text: "Call the restaurant if you did not expect this." };
    case "ready":
      return { icon: "bell", title: "Ready to pick up", text: "Your food is waiting for you." };
    case "done":
      return { icon: "check", title: "Picked up", text: "Enjoy your food." };
    default:
      return {
        icon: progress.state === "cooking" ? "flame" : "check",
        title: progress.state === "cooking" ? "Being cooked" : "Order accepted",
        text: progress.readyAt ? `Ready at about ${formatTime(progress.readyAt)}.` : "The kitchen has your order.",
      };
  }
}

const tones: Partial<Record<Progress["state"], string>> = {
  waiting: "bg-turmeric", rejected: "bg-tomato text-paper", cancelled: "bg-tomato text-paper", ready: "bg-ink text-paper",
};

function Ticket({ order }: { order: Order }) {
  const progress = progressOf(order);
  const { icon, title, text } = describe(progress);
  const items = order.items.filter((i) => i.status !== "cancelled");
  const owes = progress.state !== "rejected" && progress.state !== "cancelled";
  return (
    <article className="bg-paper shadow-ticket">
      <div role="status" className={`border-b-2 border-ink px-5 pt-6 pb-5 ${tones[progress.state] ?? ""}`}>
        <h2 className="flex items-start gap-2.5 text-4xl leading-none font-bold"><Icon name={icon} />{title}</h2>
        <p className="mt-3 text-xl">{text}</p>
      </div>
      <div className="px-5 pt-4 pb-5">
        <p className="text-2xl font-bold">Order {order.number}{order.type !== "dine-in" && `, ${order.customer}`}</p>
        <ul className="mt-3 border-t border-dashed border-perforation">
          {items.map((item) => (
            <li key={item.id} className="flex gap-2 border-b border-dashed border-perforation py-2 text-xl">
              <span className="font-bold text-tomato">{item.quantity}</span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.name}{item.note && <span className="block text-lg">{item.note}</span>}</span>
              <span>{formatMoney(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
        </ul>
        {owes && (
          <p className="flex justify-between pt-3 text-2xl font-bold">
            <span>{order.closed || order.payments.length > 0 ? "Total" : "To pay at pickup"}{order.gst !== 0 && ", with tax"}</span>
            <span>{formatMoney(orderTotal(order))}</span>
          </p>
        )}
      </div>
    </article>
  );
}
