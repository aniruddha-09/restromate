"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { orderTotal } from "@/domain/board";
import { countOf } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { acceptOnlineOrder, rejectOnlineOrder, unavailableItems } from "@/domain/online";
import { minutesBetween } from "@/domain/timing";
import type { Database, Id, Order } from "@/domain/types";
import { useApp, useNow } from "@/store/provider";

export function OnlineTray({ db, orders }: { db: Database; orders: Order[] }) {
  const now = useNow();
  const [answering, setAnswering] = useState<{ id: Id; as: "accept" | "reject" } | null>(null);
  const chosen = orders.find((o) => o.id === answering?.id);

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {orders.length > 0 && `${countOf(orders.length, "online order")} waiting for an answer`}
      </p>
      {orders.length > 0 && (
        <section className="overflow-x-clip bg-turmeric px-4 pt-5 pb-5 sm:px-8">
          <h2 className="mb-3 flex items-center gap-2 text-3xl font-bold">
            <Icon name="bell" />
            Online orders to answer
          </h2>
          <ul className="flex flex-col gap-3">
            <AnimatePresence initial={false} mode="popLayout">
              {orders.map((order) => {
                const gone = unavailableItems(db, order);
                const waited = minutesBetween(order.createdAt, now);
                if (order.type !== "online") return null;
                return (
                  <motion.li
                    key={order.id}
                    layout="position"
                    initial={{ x: "110vw" }}
                    animate={{ x: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    transition={{ type: "spring", stiffness: 210, damping: 27 }}
                    className="grid gap-x-8 gap-y-3 bg-paper p-4 shadow-ticket lg:grid-cols-[19rem_minmax(0,1fr)_19rem] lg:items-center lg:py-3"
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-[2.125rem] leading-none font-bold">{order.customer}</h3>
                        <span className="font-semibold">{waited === 0 ? "Just now" : `Waiting ${waited} min`}</span>
                      </div>
                      <p className="mt-1">
                        {order.fulfilment === "pickup" ? "Pickup" : "Delivery"}, order {order.number},{" "}
                        {formatMoney(orderTotal(order))}
                        {order.phone && `, ${order.phone}`}
                      </p>
                    </div>
                    <ul className="border-t border-dashed border-perforation pt-2 text-[1.375rem] leading-snug font-semibold lg:flex lg:flex-wrap lg:gap-x-6 lg:border-0 lg:pt-0">
                      {order.items.map((item) => (
                        <li key={item.id}>
                          <span className="text-tomato">{item.quantity}</span> {item.name}
                          {item.note && <span className="font-bold text-tomato">, {item.note.toLowerCase()}</span>}
                          {gone.includes(item.name) && <strong className="text-tomato"> (not available)</strong>}
                        </li>
                      ))}
                    </ul>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        aria-label={`Reject ${order.customer}'s order`}
                        onClick={() => setAnswering({ id: order.id, as: "reject" })}
                      >
                        Reject
                      </Button>
                      <Button
                        look="primary"
                        aria-label={`Accept ${order.customer}'s order`}
                        disabled={gone.length > 0}
                        onClick={() => setAnswering({ id: order.id, as: "accept" })}
                      >
                        Accept
                      </Button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </section>
      )}
      {chosen?.type === "online" && answering?.as === "accept" && (
        <AcceptDialog id={chosen.id} customer={chosen.customer} onClose={() => setAnswering(null)} />
      )}
      {chosen?.type === "online" && answering?.as === "reject" && (
        <RejectDialog id={chosen.id} customer={chosen.customer} onClose={() => setAnswering(null)} />
      )}
    </>
  );
}

const option =
  "min-h-14 rounded-control border-2 border-line px-3 text-2xl font-bold aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper";
const prepTimes = [15, 20, 30, 45, 60];

function AcceptDialog({ id, customer, onClose }: { id: Id; customer: string; onClose: () => void }) {
  const run = useApp((s) => s.run);
  const [minutes, setMinutes] = useState(20);
  return (
    <Dialog title={`Accept ${customer}'s order`} onClose={onClose}>
      <p className="mb-3 text-2xl font-semibold">Ready in how many minutes?</p>
      <div role="group" aria-label="Prep time in minutes" className="mb-6 grid grid-cols-5 gap-2">
        {prepTimes.map((m) => (
          <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={option}>
            {m}
          </button>
        ))}
      </div>
      <Button
        look="primary"
        size="large"
        className="w-full"
        onClick={() => {
          run(`${customer}'s order accepted, ready in ${minutes} min`, (db, ctx) => acceptOnlineOrder(db, id, minutes, ctx), {
            undoable: true,
          });
          onClose();
        }}
      >
        Accept and send to kitchen
      </Button>
    </Dialog>
  );
}

const reasons = ["Too busy", "Dish sold out", "Closing soon", "Kitchen closed"];

function RejectDialog({ id, customer, onClose }: { id: Id; customer: string; onClose: () => void }) {
  const run = useApp((s) => s.run);
  const [reason, setReason] = useState("");
  const reasonId = useId();
  return (
    <Dialog title={`Reject ${customer}'s order`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run(`${customer}'s order rejected`, (db, ctx) => rejectOnlineOrder(db, id, reason, ctx), { undoable: true });
          onClose();
        }}
      >
        <div role="group" aria-label="Common reasons" className="mb-4 grid grid-cols-2 gap-2">
          {reasons.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={option}>
              {r}
            </button>
          ))}
        </div>
        <label htmlFor={reasonId} className="text-2xl font-semibold">
          Reason
        </label>
        <input
          id={reasonId}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={80}
          autoComplete="off"
          className="mt-2 mb-6 min-h-13 w-full rounded-control border-2 border-ink px-3 text-2xl"
        />
        <Button type="submit" look="danger" size="large" className="w-full" disabled={!reason.trim()}>
          {reason.trim() ? "Reject order" : "Choose a reason"}
        </Button>
      </form>
    </Dialog>
  );
}
