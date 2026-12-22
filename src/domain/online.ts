import { RuleError, type Context } from "./actions";
import type { Acceptance, Database, Id, Order, OrderBase } from "./types";

type OnlineOrder = OrderBase & Extract<Order, { type: "online" }>;

function pendingOrder(db: Database, orderId: Id): OnlineOrder {
  const order = db.orders.find((o) => o.id === orderId);
  if (order?.type !== "online") throw new RuleError("This online order no longer exists.");
  if (order.closed || order.acceptance.state !== "pending") {
    throw new RuleError(`Order ${order.number} has already been answered.`);
  }
  return order;
}

const replace = (db: Database, order: Order): Database => ({
  ...db,
  orders: db.orders.map((o) => (o.id === order.id ? order : o)),
});

/** Its items stay unsent, so the kitchen sees nothing until someone accepts. */
export function receiveOnlineOrder(
  db: Database,
  input: {
    customer: string;
    fulfilment: "pickup" | "delivery";
    items: { menuItemId: Id; quantity: number; note?: string }[];
  },
  ctx: Context,
): Database {
  if (input.items.length === 0) throw new RuleError("An online order needs at least one dish.");
  const order: Order = {
    id: ctx.newId(),
    number: db.nextOrderNumber,
    type: "online",
    customer: input.customer,
    fulfilment: input.fulfilment,
    acceptance: { state: "pending" },
    items: input.items.map(({ menuItemId, quantity, note = "" }) => {
      const dish = db.menu.find((m) => m.id === menuItemId);
      if (!dish) throw new RuleError("This dish is not on the menu.");
      return {
        id: ctx.newId(), menuItemId, name: dish.name, unitPrice: dish.price, quantity, note,
        status: "draft", roundId: null,
      };
    }),
    rounds: [],
    discount: null,
    tip: 0,
    payments: [],
    createdAt: ctx.now,
    billRequestedAt: null,
    closed: null,
  };
  return { ...db, nextOrderNumber: db.nextOrderNumber + 1, orders: [...db.orders, order] };
}

/** Dishes that sold out, or left the menu, after the customer ordered. */
export function unavailableItems(db: Database, order: Order): string[] {
  return order.items
    .filter((i) => i.status === "draft" && db.menu.find((m) => m.id === i.menuItemId)?.soldOut !== false)
    .map((i) => i.name);
}

/** Sends the order to the kitchen. Its timer starts now, not when the customer ordered. */
export function acceptOnlineOrder(db: Database, orderId: Id, prepMinutes: number, ctx: Context): Database {
  const order = pendingOrder(db, orderId);
  if (!Number.isInteger(prepMinutes) || prepMinutes < 1) throw new RuleError("Choose a prep time.");
  const gone = unavailableItems(db, order);
  if (gone.length > 0) throw new RuleError(`${gone.join(" and ")} sold out or left the menu, so this order cannot be accepted.`);
  const round = { id: ctx.newId(), number: 1, sentAt: ctx.now };
  const acceptance: Acceptance = { state: "accepted", prepMinutes };
  return replace(db, {
    ...order,
    acceptance,
    rounds: [round],
    items: order.items.map((i) => ({ ...i, status: "new", roundId: round.id })),
  });
}

export function rejectOnlineOrder(db: Database, orderId: Id, reason: string, ctx: Context): Database {
  const order = pendingOrder(db, orderId);
  const why = reason.trim();
  if (!why) throw new RuleError("Give a reason for rejecting this order.");
  return replace(db, {
    ...order,
    acceptance: { state: "rejected", reason: why },
    closed: { reason: "cancelled", at: ctx.now },
  });
}
