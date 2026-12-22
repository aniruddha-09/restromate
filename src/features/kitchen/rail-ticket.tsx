"use client";

import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { TicketFrame } from "@/components/ticket";
import { setItemStatus } from "@/domain/actions";
import { promisedAt } from "@/domain/board";
import { formatTime, typeNames } from "@/domain/describe";
import type { KitchenTicket } from "@/domain/kitchen";
import { defaultSettings } from "@/domain/settings";
import { minutesBetween, urgency } from "@/domain/timing";
import type { OrderItem } from "@/domain/types";
import { useApp } from "@/store/provider";

export function RailTicket({ ticket, now }: { ticket: KitchenTicket; now: number }) {
  const run = useApp((s) => s.run);
  const settings = useApp((s) => s.db?.settings) ?? defaultSettings;
  const { title, order, round, items, status } = ticket;
  const minutes = minutesBetween(round.sentAt, now);
  const starting = status === "new";
  const promised = promisedAt(order);

  const mark = (chosen: OrderItem[], next: "cooking" | "ready", label: string) =>
    run(
      label,
      (db, ctx) => setItemStatus(db, { orderId: order.id, itemIds: chosen.map((i) => i.id), status: next }, ctx),
      { undoable: true },
    );

  return (
    <TicketFrame
      size="large"
      title={title}
      detail={`${typeNames[order.type]}, order ${order.number}${round.number > 1 ? `, round ${round.number}` : ""}${promised ? `, due ${formatTime(promised)}` : ""}`}
      status={status}
      minutes={minutes}
      urgency={urgency(minutes, settings)}
    >
      <ul className="px-2 pt-1">
        {items.map((item) => (
          <li key={item.id} className="border-b border-dashed border-perforation">
            {item.status === "cooking" ? (
              <button
                type="button"
                onClick={() => mark([item], "ready", `${item.name} for ${title} is ready`)}
                className="flex min-h-16 w-full items-start gap-3 rounded-control px-2 py-2.5 text-left hover:bg-steel-light"
              >
                <Dish item={item} />
                <span className="sr-only">, mark ready</span>
                <span aria-hidden="true" className="mt-0.5 size-8 shrink-0 rounded-control border-3 border-ink" />
              </button>
            ) : (
              <div className="flex min-h-16 items-start gap-3 px-2 py-2.5">
                <Dish item={item} />
                {(item.status === "ready" || item.status === "served") && (
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-control bg-ink text-paper">
                    <Icon name="check" />
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="p-4">
        <Button
          look={starting ? "primary" : "outline"}
          className="min-h-18 w-full text-[2rem]"
          aria-label={`${starting ? "Start cooking" : "All ready"}, ${title}`}
          onClick={() =>
            starting
              ? mark(items.filter((i) => i.status === "new"), "cooking", `${title} is cooking`)
              : mark(items.filter((i) => i.status === "cooking"), "ready", `${title} is ready`)
          }
        >
          {starting ? "Start cooking" : "All ready"}
        </Button>
      </div>
    </TicketFrame>
  );
}

function Dish({ item }: { item: OrderItem }) {
  const done = item.status === "ready" || item.status === "served";
  const cancelled = item.status === "cancelled";
  return (
    <span className="grid min-w-0 flex-1 grid-cols-[2rem_minmax(0,1fr)] text-[2rem] leading-[1.1] font-semibold">
      <span className="font-bold text-tomato">{item.quantity}</span>
      <span>
        <span className={cancelled || done ? "line-through" : ""}>{item.name}</span>
        {item.note && !cancelled && <span className="block text-[1.75rem] font-bold text-tomato">{item.note}</span>}
        {done && <span className="block text-2xl">Ready</span>}
        {cancelled && <span className="block text-2xl font-bold text-tomato">Cancelled, do not cook</span>}
      </span>
    </span>
  );
}
