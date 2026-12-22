import { closeOrder, editableOrder, openOrder, replaceOrder, RuleError, type Context } from "./actions";
import { calculateBill } from "./billing";
import { isPending, promisedAt } from "./board";
import { orderStatus } from "./status";
import type { Database, Id, Order, OrderBase, Time } from "./types";

export type TakeawayOrder = OrderBase & Extract<Order, { type: "takeaway" }>;
/** Anything a customer collects: takeaway orders, and online orders that were accepted. */
export type PickupOrder = OrderBase & Extract<Order, { type: "takeaway" | "online" }>;

export const isPickup = (order: Order): order is PickupOrder => order.type !== "dine-in" && !isPending(order);

export interface TakeawayDetails {
  customer: string;
  phone: string;
  pickupAt: Time | null;
}

function clean({ customer, phone, pickupAt }: TakeawayDetails) {
  const name = customer.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 40) throw new RuleError("The name must be 1 to 40 characters.");
  const number = phone.trim().replace(/\s+/g, " ");
  const digits = number.replace(/\D/g, "").length;
  if (number && (!/^\+?[\d ()-]+$/.test(number) || digits < 7 || digits > 15)) {
    throw new RuleError("Check the phone number, or leave it empty.");
  }
  return { customer: name, phone: number, pickupAt };
}

/** Someone at the counter or on the phone. The dishes are added next. */
export function startTakeaway(db: Database, details: TakeawayDetails, ctx: Context): Database {
  const order: Order = {
    id: ctx.newId(),
    number: db.nextOrderNumber,
    type: "takeaway",
    ...clean(details),
    items: [],
    rounds: [],
    discount: null,
    tip: 0,
    gst: db.settings.gst,
    payments: [],
    createdAt: ctx.now,
    billRequestedAt: null,
    closed: null,
  };
  return { ...db, nextOrderNumber: db.nextOrderNumber + 1, orders: [...db.orders, order] };
}

export function changeTakeaway(db: Database, orderId: Id, details: TakeawayDetails): Database {
  const order = openOrder(db, orderId);
  if (order.type !== "takeaway") throw new RuleError("This is not a takeaway order.");
  return replaceOrder(db, { ...order, ...clean(details) });
}

/** Allowed even once the food is made, for a customer who never comes. */
export function cancelTakeaway(db: Database, orderId: Id, ctx: Context): Database {
  const order = editableOrder(db, orderId);
  if (!isPickup(order)) throw new RuleError("Only takeaway orders can be cancelled here.");
  return closeOrder(db, order, ctx.now, "cancelled");
}

/** Nothing unsent, and everything ordered is waiting on the counter. */
export function canBePickedUp(order: Order): boolean {
  return orderStatus(order) === "ready" && !order.items.some((i) => i.status === "draft");
}

/** Open orders: food waiting on the counter first, then whoever is due soonest. */
export function openTakeaways(db: Database): PickupOrder[] {
  const due = (o: PickupOrder) => promisedAt(o) ?? o.createdAt;
  return db.orders
    .filter(isPickup)
    .filter((o) => !o.closed)
    .sort((a, b) => Number(canBePickedUp(b)) - Number(canBePickedUp(a)) || due(a) - due(b) || a.number - b.number);
}

/** Null until something has been sent to the kitchen. */
export function amountToPay(order: Order): number | null {
  const bill = calculateBill(order);
  return bill.items.length > 0 ? bill.due : null;
}
