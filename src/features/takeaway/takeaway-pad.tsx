"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { redirectFor } from "@/domain/access";
import { setItemStatus } from "@/domain/actions";
import { promisedAt } from "@/domain/board";
import { formatTime } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { orderStatus } from "@/domain/status";
import { amountToPay, canBePickedUp, cancelTakeaway, isPickup, type PickupOrder } from "@/domain/takeaway";
import { useMember } from "@/features/account/account-provider";
import { OrderPad } from "@/features/ordering/order-pad";
import { useApp } from "@/store/provider";
import { DetailsDialog } from "./details-dialog";

export function TakeawayPad() {
  const { id } = useParams<{ id: string }>();
  const order = useApp((s) => s.db?.orders.find((o) => o.id === id));
  const open = order && isPickup(order) && !order.closed ? order : null;
  const promised = open && promisedAt(open);
  return (
    <Screen
      title={open?.customer ?? "Takeaway"}
      subtitle={open && `Order ${open.number}${promised ? `, due ${formatTime(promised)}` : ""}${open.phone ? `, ${open.phone}` : ""}`}
      back={{ href: "/takeaway", label: "Back to takeaway" }}
    >
      {(db) =>
        open ? (
          <OrderPad key={open.id} db={db} order={open} title={open.customer} home="/takeaway">
            <TakeawayActions order={open} />
          </OrderPad>
        ) : (
          <div className="pt-6">
            <ScreenState
              title={order?.closed ? "This order is finished" : "No such order"}
              text={order?.closed ? (order.closed.reason === "paid" ? "It was paid for and picked up." : "It was cancelled.") : "This address does not match any takeaway order."}
            >
              <Link href="/takeaway" className="flex min-h-14 items-center justify-center rounded-control bg-ink text-2xl font-bold text-paper">
                See all takeaway
              </Link>
            </ScreenState>
          </div>
        )
      }
    </Screen>
  );
}

function TakeawayActions({ order }: { order: PickupOrder }) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const canTakePayment = redirectFor(useMember().role, "/billing") === null;
  const [open, setOpen] = useState<"details" | "cancel" | null>(null);
  const due = amountToPay(order);
  const unsent = order.items.some((i) => i.status === "draft");
  const sent = order.rounds.length > 0;

  function cancel() {
    if (run(`${order.customer}'s order cancelled`, (db, ctx) => cancelTakeaway(db, order.id, ctx), { undoable: true })) {
      router.push("/takeaway");
    }
  }

  function handOver() {
    const itemIds = order.items.filter((i) => i.status === "ready").map((i) => i.id);
    const done = run(
      `${order.customer} picked up their order`,
      (db, ctx) => setItemStatus(db, { orderId: order.id, itemIds, status: "served" }, ctx),
      { undoable: true },
    );
    // Unpaid orders stay open, so the money is not forgotten.
    if (done && due === 0) router.push("/takeaway");
  }

  return (
    <>
      {due !== null && (
        <p className="col-span-2 mb-1 flex items-center justify-between text-2xl font-bold">
          {due === 0 ? <span className="flex items-center gap-2"><Icon name="check" />Paid</span> : <><span>To pay{order.gst !== 0 && ", with tax"}</span><span>{formatMoney(due)}</span></>}
        </p>
      )}
      {due !== null && due > 0 && canTakePayment && !unsent && (
        <Link href={`/billing/${order.id}`} className="col-span-2 flex min-h-14 items-center justify-center gap-2 rounded-control border-2 border-ink text-2xl font-bold hover:bg-steel-light">
          <Icon name="receipt" />
          Take payment
        </Link>
      )}
      {sent && orderStatus(order) !== "served" && orderStatus(order) !== "draft" && (
        <Button className="col-span-2" look={canBePickedUp(order) ? "primary" : "outline"} size="large" disabled={!canBePickedUp(order)} onClick={handOver}>
          {canBePickedUp(order) ? "Picked up" : "Pickup, once all is ready"}
        </Button>
      )}
      {order.type === "takeaway" && <Button onClick={() => setOpen("details")}><Icon name="pencil" />Details</Button>}
      <Button className={order.type === "takeaway" ? "" : "col-span-2"} disabled={order.payments.length > 0} onClick={() => (sent ? setOpen("cancel") : cancel())}>Cancel order</Button>
      {open === "details" && order.type === "takeaway" && <DetailsDialog order={order} onClose={() => setOpen(null)} />}
      {open === "cancel" && (
        <Dialog title={`Cancel ${order.customer}'s order?`} onClose={() => setOpen(null)}>
          <p className="mb-5">The kitchen stops seeing it, and nothing is charged. Tell the kitchen if food is already being made.{order.type === "online" && " The customer sees that it was cancelled."}</p>
          <div className="grid grid-cols-2 gap-3">
            <Button size="large" onClick={() => setOpen(null)}>Keep order</Button>
            <Button look="danger" size="large" onClick={cancel}>Cancel order</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
