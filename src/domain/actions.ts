import { calculateBill } from "./billing";
import { canChangeStatus } from "./status";
import type { Database, Id, ItemStatus, Order, OrderItem, Paise, Payment, Time } from "./types";

/** A rule was broken. The message is written for staff to read. */
export class RuleError extends Error {}

/** Passed in, so actions stay predictable in tests. */
export interface Context {
  now: Time;
  newId: () => Id;
}

function findOrder(db: Database, orderId: Id): Order {
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) throw new RuleError("This order no longer exists.");
  return order;
}

function openOrder(db: Database, orderId: Id): Order {
  const order = findOrder(db, orderId);
  if (order.closed) throw new RuleError(`Order ${order.number} is closed and cannot be changed.`);
  return order;
}

function editableOrder(db: Database, orderId: Id): Order {
  const order = openOrder(db, orderId);
  if (order.payments.length > 0) {
    throw new RuleError(`Order ${order.number} has a payment, so its items cannot be changed.`);
  }
  return order;
}

function replaceOrder(db: Database, order: Order): Database {
  return { ...db, orders: db.orders.map((o) => (o.id === order.id ? order : o)) };
}

function closeIfSettled(db: Database, order: Order, now: Time): Database {
  const live = order.items.filter((i) => i.status !== "cancelled");
  const settled =
    order.payments.length > 0 &&
    calculateBill(order).due === 0 &&
    live.every((i) => i.status === "served");
  if (!settled) return replaceOrder(db, order);
  const next = replaceOrder(db, { ...order, closed: { reason: "paid", at: now } });
  return {
    ...next,
    tables: next.tables.map((t) => (t.orderId === order.id ? { ...t, orderId: null } : t)),
  };
}

export function openTable(db: Database, tableId: Id, guests: number, ctx: Context): Database {
  const table = db.tables.find((t) => t.id === tableId);
  if (!table) throw new RuleError("This table no longer exists.");
  if (table.orderId) throw new RuleError(`Table ${table.number} already has an order.`);
  if (!Number.isInteger(guests) || guests < 1) throw new RuleError("Add at least 1 guest.");
  const order: Order = {
    id: ctx.newId(),
    number: db.nextOrderNumber,
    type: "dine-in",
    tableIds: [tableId],
    guests,
    items: [],
    rounds: [],
    discount: null,
    tip: 0,
    payments: [],
    createdAt: ctx.now,
    billRequestedAt: null,
    closed: null,
  };
  return {
    ...db,
    nextOrderNumber: db.nextOrderNumber + 1,
    orders: [...db.orders, order],
    tables: db.tables.map((t) =>
      t.id === tableId ? { ...t, orderId: order.id, reservation: null } : t,
    ),
  };
}

export function addItem(
  db: Database,
  input: { orderId: Id; menuItemId: Id; quantity: number; note?: string },
  ctx: Context,
): Database {
  const order = editableOrder(db, input.orderId);
  const dish = db.menu.find((m) => m.id === input.menuItemId);
  if (!dish) throw new RuleError("This dish is not on the menu.");
  if (dish.soldOut) throw new RuleError(`${dish.name} is sold out.`);
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new RuleError("Quantity must be at least 1.");
  }
  const note = input.note?.trim() ?? "";
  const same = order.items.find(
    (i) => i.status === "draft" && i.menuItemId === dish.id && i.note === note,
  );
  const items: OrderItem[] = same
    ? order.items.map((i) =>
        i === same ? { ...i, quantity: i.quantity + input.quantity } : i,
      )
    : [
        ...order.items,
        {
          id: ctx.newId(),
          menuItemId: dish.id,
          name: dish.name,
          unitPrice: dish.price,
          quantity: input.quantity,
          note,
          status: "draft",
          roundId: null,
        },
      ];
  return replaceOrder(db, { ...order, items });
}

/** Sends only the items the kitchen has not seen yet. */
export function sendToKitchen(db: Database, orderId: Id, ctx: Context): Database {
  const order = editableOrder(db, orderId);
  const drafts = order.items.filter((i) => i.status === "draft");
  if (drafts.length === 0) throw new RuleError("There is nothing new to send.");
  const gone = drafts.find((i) => db.menu.find((m) => m.id === i.menuItemId)?.soldOut);
  if (gone) throw new RuleError(`${gone.name} has just sold out. Remove it to send the order.`);
  const round = { id: ctx.newId(), number: order.rounds.length + 1, sentAt: ctx.now };
  return replaceOrder(db, {
    ...order,
    billRequestedAt: null,
    rounds: [...order.rounds, round],
    items: order.items.map((i) =>
      i.status === "draft" ? { ...i, status: "new", roundId: round.id } : i,
    ),
  });
}

export function setItemStatus(
  db: Database,
  input: { orderId: Id; itemIds: readonly Id[]; status: Exclude<ItemStatus, "draft" | "cancelled"> },
  ctx: Context,
): Database {
  const order = openOrder(db, input.orderId);
  const ids = new Set(input.itemIds);
  const items = order.items.map((item) => {
    if (!ids.has(item.id)) return item;
    // Drafts must go through sendToKitchen, which gives them a round and a start time.
    if (item.status === "draft" || !canChangeStatus(item.status, input.status)) {
      throw new RuleError(`${item.name} cannot go from ${item.status} to ${input.status}.`);
    }
    return { ...item, status: input.status };
  });
  return closeIfSettled(db, { ...order, items }, ctx.now);
}

/** Unsent items disappear. Sent items stay on record as cancelled. */
export function removeItem(db: Database, orderId: Id, itemId: Id): Database {
  const order = editableOrder(db, orderId);
  const item = order.items.find((i) => i.id === itemId);
  if (!item) throw new RuleError("This item is no longer on the order.");
  if (item.status === "draft") {
    return replaceOrder(db, { ...order, items: order.items.filter((i) => i !== item) });
  }
  if (!canChangeStatus(item.status, "cancelled")) {
    throw new RuleError(`${item.name} is already ${item.status} and cannot be removed.`);
  }
  return replaceOrder(db, {
    ...order,
    items: order.items.map((i) => (i === item ? { ...i, status: "cancelled" } : i)),
  });
}

export function setSoldOut(db: Database, menuItemId: Id, soldOut: boolean): Database {
  return { ...db, menu: db.menu.map((m) => (m.id === menuItemId ? { ...m, soldOut } : m)) };
}

export function requestBill(db: Database, orderId: Id, ctx: Context): Database {
  const order = openOrder(db, orderId);
  if (calculateBill(order).items.length === 0) throw new RuleError("There is nothing to bill yet.");
  return replaceOrder(db, { ...order, billRequestedAt: ctx.now });
}

export function recordPayment(
  db: Database,
  input: { orderId: Id; method: Payment["method"]; amount: Paise; cashReceived?: Paise },
  ctx: Context,
): Database {
  const order = openOrder(db, input.orderId);
  if (order.items.some((i) => i.status === "draft")) {
    throw new RuleError("Send or remove the unsent items before taking payment.");
  }
  if (order.type === "dine-in" && order.items.some((i) => !["served", "cancelled"].includes(i.status))) {
    throw new RuleError("Some food has not been served yet.");
  }
  const { due } = calculateBill(order);
  if (!Number.isSafeInteger(input.amount) || input.amount < 1) {
    throw new RuleError("Enter an amount to pay.");
  }
  if (input.amount > due) throw new RuleError("This is more than the amount due.");
  if (input.method === "cash" && (input.cashReceived ?? 0) < input.amount) {
    throw new RuleError("The cash received is less than the amount to pay.");
  }
  const payment: Payment = {
    id: ctx.newId(),
    method: input.method,
    amount: input.amount,
    cashReceived: input.method === "cash" ? (input.cashReceived ?? null) : null,
    paidAt: ctx.now,
  };
  return closeIfSettled(db, { ...order, payments: [...order.payments, payment] }, ctx.now);
}
