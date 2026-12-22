import { calculateBill, type Bill } from "./billing";
import { isPending, promisedAt } from "./board";
import { orderStatus } from "./status";
import type { Id, MenuItem, Order, Time } from "./types";

export interface CartLine {
  menuItemId: Id;
  /** Kept, so a dish that leaves the menu can still be named. */
  name: string;
  quantity: number;
  note: string;
}

export const MOST_OF_ONE_DISH = 20;

export function setQuantity(cart: CartLine[], dish: MenuItem, quantity: number): CartLine[] {
  const count = Math.min(MOST_OF_ONE_DISH, Math.max(0, quantity));
  const line = cart.find((l) => l.menuItemId === dish.id);
  if (count === 0) return cart.filter((l) => l !== line);
  if (line) return cart.map((l) => (l === line ? { ...l, quantity: count } : l));
  return [...cart, { menuItemId: dish.id, name: dish.name, quantity: count, note: "" }];
}

/** Splits off dishes that sold out or left the menu while the customer was choosing. */
export function checkCart(cart: CartLine[], menu: readonly MenuItem[]) {
  const canOrder = (l: CartLine) => menu.some((d) => d.id === l.menuItemId && !d.soldOut);
  return { lines: cart.filter(canOrder), gone: cart.filter((l) => !canOrder(l)) };
}

/** Worked out by the same rules as the restaurant's own bills. */
export function priceCart(lines: readonly CartLine[], menu: readonly MenuItem[], gst?: number): Bill {
  return calculateBill({
    items: lines.map((l) => ({
      ...l, id: l.menuItemId, unitPrice: menu.find((d) => d.id === l.menuItemId)?.price ?? 0, status: "new", roundId: null,
    })),
    discount: null,
    tip: 0,
    gst,
    payments: [],
  });
}

export type Progress =
  | { state: "waiting" | "ready" | "done" | "cancelled" }
  | { state: "rejected"; reason: string }
  | { state: "accepted" | "cooking"; readyAt: Time | null };

/** The order as its customer should see it. */
export function progressOf(order: Order): Progress {
  if (order.type === "online" && order.acceptance.state === "rejected") {
    return { state: "rejected", reason: order.acceptance.reason };
  }
  if (isPending(order)) return { state: "waiting" };
  const status = orderStatus(order);
  if (status === "cancelled") return { state: "cancelled" };
  if (status === "served" || status === "paid") return { state: "done" };
  if (status === "ready") return { state: "ready" };
  return { state: status === "cooking" ? "cooking" : "accepted", readyAt: promisedAt(order) };
}
