import { RuleError, setItemStatus, type Context } from "./actions";
import { calculateBill } from "./billing";
import { orderTitle } from "./describe";
import { orderStatus } from "./status";
import type { Database, Id, Order, Paise, Table, Time } from "./types";

export const columns = ["new", "cooking", "ready", "served", "paid"] as const;
export type Column = (typeof columns)[number];

/** Online orders still waiting for someone to accept or reject them. */
export function isPending(order: Order): boolean {
  return order.type === "online" && !order.closed && order.acceptance.state === "pending";
}

/** Null for orders that do not belong on the board: unsent, waiting for an answer, or cancelled. */
export function columnOf(order: Order): Column | null {
  const status = orderStatus(order);
  return status === "draft" || status === "cancelled" ? null : status;
}

export interface Step {
  to: "cooking" | "ready" | "served";
  /** Set when food was added to an order that is already being cooked. */
  startsExtras: boolean;
}

/** The one move an order can make next, or null if it is waiting for payment or finished. */
export function nextStep(order: Order): Step | null {
  switch (columnOf(order)) {
    case "new":
      return { to: "cooking", startsExtras: false };
    case "cooking":
      return order.items.some((i) => i.status === "new")
        ? { to: "cooking", startsExtras: true }
        : { to: "ready", startsExtras: false };
    case "ready":
      return { to: "served", startsExtras: false };
    default:
      return null;
  }
}

/** Served and unpaid: the cashier is next. */
export function awaitsPayment(order: Order): boolean {
  return columnOf(order) === "served";
}

const before = { cooking: "new", ready: "cooking", served: "ready" } as const;
const names: Record<Column, string> = {
  new: "New", cooking: "Cooking", ready: "Ready", served: "Served", paid: "Paid",
};

/** Moves an order one column along. Skipping and going back are refused. */
export function advanceOrder(db: Database, orderId: Id, to: Column, ctx: Context): Database {
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) throw new RuleError("This order no longer exists.");
  if (to === "paid") throw new RuleError("An order moves to Paid once its bill is settled.");
  const step = nextStep(order);
  if (step?.startsExtras && to === "ready") {
    throw new RuleError(`Start the extra dishes on order ${order.number} first.`);
  }
  if (to === "new" || step?.to !== to) {
    const from = columnOf(order);
    throw new RuleError(
      `Order ${order.number} cannot go from ${from ? names[from] : "here"} to ${names[to]}.`,
    );
  }
  const itemIds = order.items.filter((i) => i.status === before[to]).map((i) => i.id);
  return setItemStatus(db, { orderId, itemIds, status: to }, ctx);
}

/** What the order will cost, counting items an online order is still waiting on. */
export function orderTotal(order: Order): Paise {
  if (!isPending(order)) return calculateBill(order).total;
  return calculateBill({
    ...order,
    items: order.items.map((i) => (i.status === "draft" ? { ...i, status: "new" } : i)),
  }).total;
}

/** When the customer was told it would be ready, or null if no time was given. */
export function promisedAt(order: Order): Time | null {
  if (order.type === "takeaway") return order.pickupAt;
  if (order.type !== "online" || order.acceptance.state !== "accepted" || !order.rounds[0]) return null;
  return order.rounds[0].sentAt + order.acceptance.prepMinutes * 60_000;
}

/** Without its spaces, so typing the number either way finds it. */
const phoneOf = (order: Order) => (order.type === "takeaway" ? order.phone.replace(/\D/g, "") : "");

/**
 * Every word must match something: number, table, customer, dish or note.
 * Short numbers match whole, so "table 9" does not also find order 39.
 */
export function matchesSearch(order: Order, tables: readonly Table[], search: string): boolean {
  const text = [order.number, orderTitle(order, tables), phoneOf(order), ...order.items.flatMap((i) => [i.name, i.note])]
    .join(" ")
    .toLowerCase();
  const whole = new Set(text.split(/\s+/));
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => (/^\d{1,4}$/.test(word) ? whole.has(word) : text.includes(word)));
}
