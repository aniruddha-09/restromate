import { calculateBill } from "./billing";
import { formatMoney } from "./money";
import { tableState, type TableState } from "./status";
import { minutesBetween, urgency, waitingSince } from "./timing";
import type { Category, Database, Order, Table, Time } from "./types";

export const typeNames: Record<Order["type"], string> = {
  "dine-in": "Dine-in",
  takeaway: "Takeaway",
  online: "Online",
};

export const categoryNames: Record<Category, string> = {
  starters: "Starters",
  mains: "Mains",
  breads: "Breads",
  rice: "Rice",
  drinks: "Drinks and sides",
};

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
export const formatTime = (time: Time) => clock.format(time);
export const countOf = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "5", or "5 + 9" for joined tables, in the order they were joined. */
export function tableNumbers(tableIds: readonly string[], tables: readonly Table[]): string {
  return tableIds.map((id) => tables.find((t) => t.id === id)?.number ?? "?").join(" + ");
}

export function orderTitle(order: Order, tables: readonly Table[]): string {
  if (order.type !== "dine-in") return order.customer;
  return `Table ${order.closed?.tables ?? tableNumbers(order.tableIds, tables)}`;
}

/** What a waiter sees on the floor: the table state, plus the two that need them to act. */
export type TileState = TableState | "late" | "ready";

export function describeTable(
  table: Table,
  db: Database,
  now: Time,
): { name: string; state: TileState; detail: string; order: Order | undefined } {
  const order = db.orders.find((o) => o.id === table.orderId);
  const state = tableState(table, order);
  if (!order || order.type !== "dine-in" || state === "free" || state === "reserved") {
    const detail = table.reservation
      ? formatTime(table.reservation.at)
      : countOf(table.seats, "seat");
    return { name: String(table.number), state, detail, order: undefined };
  }
  const base = { name: tableNumbers(order.tableIds, db.tables), order };
  if (state === "waiting") {
    const ready = order.items.filter((i) => i.status === "ready");
    if (ready.length > 0) {
      const count = ready.reduce((sum, i) => sum + i.quantity, 0);
      return { ...base, state: "ready", detail: `${count} to serve` };
    }
    const minutes = minutesBetween(waitingSince(order) ?? now, now);
    return {
      ...base,
      state: urgency(minutes, db.settings) === "late" ? "late" : "waiting",
      detail: minutes === 0 ? "Just now" : `${minutes} min`,
    };
  }
  if (state === "bill") return { ...base, state, detail: formatMoney(calculateBill(order).due) };
  return { ...base, state, detail: countOf(order.guests, "guest") };
}
