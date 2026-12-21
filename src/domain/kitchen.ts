import { orderTitle } from "./describe";
import type { Database, Id, Order, OrderItem, Round } from "./types";

export interface KitchenTicket {
  /** The round's id: each round hangs on the rail as its own ticket. */
  id: Id;
  title: string;
  order: Order;
  round: Round;
  items: OrderItem[];
  status: "new" | "cooking";
}

const unfinished = (item: OrderItem) => item.status === "new" || item.status === "cooking";

/** Rounds with food still to make, oldest first. */
export function kitchenTickets(db: Database): KitchenTicket[] {
  return db.orders
    .filter((o) => !o.closed && (o.type !== "online" || o.acceptance.state === "accepted"))
    .flatMap((order) =>
      order.rounds.map((round): KitchenTicket => {
        const items = order.items.filter((i) => i.roundId === round.id);
        return {
          id: round.id,
          title: orderTitle(order, db.tables),
          order,
          round,
          items,
          status: items.some((i) => i.status === "new") ? "new" : "cooking",
        };
      }),
    )
    .filter((ticket) => ticket.items.some(unfinished))
    .sort((a, b) => a.round.sentAt - b.round.sentAt || a.order.number - b.order.number);
}

export interface DishTotal {
  menuItemId: Id;
  name: string;
  quantity: number;
  /** Who it is for, oldest ticket first. */
  titles: string[];
  /** Portions that need something different, such as "1 no onion". */
  notes: string[];
}

/** The same dish across every ticket, so it can be cooked in one go. Biggest batch first. */
export function dishTotals(tickets: readonly KitchenTicket[]): DishTotal[] {
  const totals = new Map<Id, DishTotal>();
  for (const { title, items } of tickets) {
    for (const item of items.filter(unfinished)) {
      const total = totals.get(item.menuItemId) ?? {
        menuItemId: item.menuItemId,
        name: item.name,
        quantity: 0,
        titles: [],
        notes: [],
      };
      total.quantity += item.quantity;
      if (!total.titles.includes(title)) total.titles.push(title);
      if (item.note) total.notes.push(`${item.quantity} ${item.note.toLowerCase()}`);
      totals.set(item.menuItemId, total);
    }
  }
  return [...totals.values()].sort((a, b) => b.quantity - a.quantity);
}

/** "Tables 5, 2, 9" when all are tables, otherwise the names as they are. */
export function listTitles(titles: readonly string[]): string {
  const tables = titles.filter((t) => t.startsWith("Table "));
  const others = titles.filter((t) => !t.startsWith("Table "));
  const numbers = tables.map((t) => t.slice("Table ".length)).join(", ");
  return [tables.length > 0 ? `${tables.length > 1 ? "Tables" : "Table"} ${numbers}` : "", ...others]
    .filter(Boolean)
    .join(", ");
}
