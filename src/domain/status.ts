import type { ItemStatus, Order, Table } from "./types";

const allowed: Record<ItemStatus, readonly ItemStatus[]> = {
  draft: ["new"],
  new: ["cooking", "cancelled"],
  cooking: ["ready", "cancelled"],
  ready: ["served"],
  served: [],
  cancelled: [],
};

export function canChangeStatus(from: ItemStatus, to: ItemStatus): boolean {
  return allowed[from].includes(to);
}

export type OrderStatus =
  | "draft"
  | "new"
  | "cooking"
  | "ready"
  | "served"
  | "paid"
  | "cancelled";

/** An order's status always comes from its items, so the two cannot disagree. */
export function orderStatus(order: Order): OrderStatus {
  if (order.closed) return order.closed.reason;
  const sent = order.items.filter((i) => i.status !== "draft" && i.status !== "cancelled");
  if (sent.length === 0) return "draft";
  if (sent.every((i) => i.status === "new")) return "new";
  if (sent.every((i) => i.status === "served")) return "served";
  if (sent.every((i) => i.status === "ready" || i.status === "served")) return "ready";
  return "cooking";
}

export type TableState = "free" | "reserved" | "ordering" | "waiting" | "eating" | "bill";

export function tableState(table: Table, order: Order | undefined): TableState {
  if (!order || order.closed) return table.reservation ? "reserved" : "free";
  if (order.billRequestedAt !== null) return "bill";
  switch (orderStatus(order)) {
    case "draft":
      return "ordering";
    case "served":
      return "eating";
    default:
      return "waiting";
  }
}
