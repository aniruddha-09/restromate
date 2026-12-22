import { billShares, calculateBill, splitByItem } from "./billing";
import { tableNumbers } from "./describe";
import { canChangeStatus } from "./status";
import type { Database, Discount, Id, ItemStatus, Order, OrderItem, Paise, Payment, Split, Time } from "./types";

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

export function openOrder(db: Database, orderId: Id): Order {
  const order = findOrder(db, orderId);
  if (order.closed) throw new RuleError(`Order ${order.number} is closed and cannot be changed.`);
  return order;
}

export function editableOrder(db: Database, orderId: Id): Order {
  const order = openOrder(db, orderId);
  if (order.payments.length > 0) {
    throw new RuleError(`Order ${order.number} has a payment, so its items cannot be changed.`);
  }
  return order;
}

export function replaceOrder(db: Database, order: Order): Database {
  return { ...db, orders: db.orders.map((o) => (o.id === order.id ? order : o)) };
}

function closeIfSettled(db: Database, order: Order, now: Time): Database {
  const live = order.items.filter((i) => i.status !== "cancelled");
  const settled =
    order.payments.length > 0 &&
    calculateBill(order).due === 0 &&
    live.every((i) => i.status === "served");
  return settled ? closeOrder(db, order, now) : replaceOrder(db, order);
}

export function closeOrder(db: Database, order: Order, now: Time, reason: "paid" | "cancelled" = "paid"): Database {
  // The table may be renumbered or removed later, and an old receipt must not change.
  const tables = order.type === "dine-in" ? { tables: tableNumbers(order.tableIds, db.tables) } : {};
  const next = replaceOrder(db, { ...order, closed: { reason, at: now, ...tables } });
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
    gst: db.settings.gst,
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
    (i) =>
      i.status === "draft" && i.menuItemId === dish.id && i.note === note &&
      // After a menu change, more of the same dish is a line of its own at the new price.
      i.name === dish.name && i.unitPrice === dish.price,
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
  const removed = drafts.find((i) => !db.menu.some((m) => m.id === i.menuItemId));
  if (removed) throw new RuleError(`${removed.name} is no longer on the menu. Remove it to send the order.`);
  const gone = drafts.find((i) => db.menu.find((m) => m.id === i.menuItemId)?.soldOut);
  if (gone) throw new RuleError(`${gone.name} has just sold out. Remove it to send the order.`);
  const round = { id: ctx.newId(), number: order.rounds.length + 1, sentAt: ctx.now };
  return replaceOrder(db, {
    ...order,
    billRequestedAt: null,
    // Who pays for what has to be decided again once the food changes.
    split: undefined,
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
    split: undefined,
    items: order.items.map((i) => (i === item ? { ...i, status: "cancelled" } : i)),
  });
}

export function setSoldOut(db: Database, menuItemId: Id, soldOut: boolean): Database {
  return { ...db, menu: db.menu.map((m) => (m.id === menuItemId ? { ...m, soldOut } : m)) };
}

/** Includes items not sent yet. */
export function hasUnservedFood(order: Order): boolean {
  return order.items.some((i) => i.status !== "served" && i.status !== "cancelled");
}

export function requestBill(db: Database, orderId: Id, ctx: Context): Database {
  const order = openOrder(db, orderId);
  if (calculateBill(order).items.length === 0) throw new RuleError("There is nothing to bill yet.");
  if (hasUnservedFood(order)) throw new RuleError("Serve or remove the remaining food first.");
  return replaceOrder(db, { ...order, billRequestedAt: ctx.now });
}

export interface BillChange {
  discount?: Discount | null;
  tip?: Paise;
  /** Null goes back to one person paying everything. */
  split?: Split | null;
}

/** Discount, tip and split can change only until the first payment is taken. */
export function adjustBill(db: Database, orderId: Id, change: BillChange): Database {
  const order = openOrder(db, orderId);
  if (order.payments.length > 0) {
    throw new RuleError("A payment has been taken, so this bill is locked.");
  }
  const { discount, tip, split } = change;
  if (discount) {
    const value = discount.kind === "percent" ? discount.basisPoints : discount.amount;
    const most = discount.kind === "percent" ? 10_000 : calculateBill(order).subtotal;
    if (!Number.isSafeInteger(value) || value < 0) throw new RuleError("Enter a discount of zero or more.");
    if (value > most) throw new RuleError("The discount is more than the bill.");
  }
  if (tip !== undefined && (!Number.isSafeInteger(tip) || tip < 0)) {
    throw new RuleError("Enter a tip of zero or more.");
  }
  if (split?.kind === "equal" && !(Number.isInteger(split.people) && split.people >= 2 && split.people <= 20)) {
    throw new RuleError("Split between 2 and 20 people.");
  }
  if (split?.kind === "items") {
    try {
      splitByItem(calculateBill(order), split.shares);
    } catch {
      throw new RuleError("Every item needs someone to pay for it.");
    }
  }
  return replaceOrder(db, {
    ...order,
    discount: discount === undefined ? order.discount : discount,
    tip: tip ?? order.tip,
    split: split === undefined ? order.split : (split ?? undefined),
  });
}

/** Closes a bill that a discount has brought down to nothing. */
export function closeFreeBill(db: Database, orderId: Id, ctx: Context): Database {
  const order = openOrder(db, orderId);
  const bill = calculateBill(order);
  if (bill.items.length === 0) throw new RuleError("There is nothing to bill yet.");
  if (bill.due > 0) throw new RuleError("There is still an amount to pay.");
  if (hasUnservedFood(order)) throw new RuleError("Some food has not been served yet.");
  return closeOrder(db, order, ctx.now);
}

export function recordPayment(
  db: Database,
  input: { orderId: Id; method: Payment["method"]; amount: Paise; cashReceived?: Paise; person?: number },
  ctx: Context,
): Database {
  const order = openOrder(db, input.orderId);
  if (order.items.some((i) => i.status === "draft")) {
    throw new RuleError("Send or remove the unsent items before taking payment.");
  }
  if (order.type === "dine-in" && hasUnservedFood(order)) {
    throw new RuleError("Some food has not been served yet.");
  }
  const { due } = calculateBill(order);
  if (!Number.isSafeInteger(input.amount) || input.amount < 1) {
    throw new RuleError("Enter an amount to pay.");
  }
  if (input.amount > due) throw new RuleError("This is more than the amount due.");
  const shares = billShares(order);
  if (shares) {
    const share = shares[input.person ?? -1];
    if (!share) throw new RuleError("Choose whose share this is.");
    if (share.payment) throw new RuleError("This share is already paid.");
    if (share.amount !== input.amount) throw new RuleError("The bill has changed. Check this share again.");
  }
  if (input.method === "cash" && (input.cashReceived ?? 0) < input.amount) {
    throw new RuleError("The cash received is less than the amount to pay.");
  }
  const payment: Payment = {
    id: ctx.newId(),
    method: input.method,
    amount: input.amount,
    cashReceived: input.method === "cash" ? (input.cashReceived ?? null) : null,
    paidAt: ctx.now,
    ...(shares ? { person: input.person } : {}),
  };
  return closeIfSettled(db, { ...order, payments: [...order.payments, payment] }, ctx.now);
}

/** Changes an unsent item. If it now matches another unsent item, the two are combined. */
export function updateDraft(
  db: Database,
  input: { orderId: Id; itemId: Id; quantity: number; note: string },
): Database {
  const order = editableOrder(db, input.orderId);
  const item = order.items.find((i) => i.id === input.itemId);
  if (!item || item.status !== "draft") {
    throw new RuleError("This item has already gone to the kitchen.");
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new RuleError("Quantity must be at least 1.");
  }
  const note = input.note.trim();
  const twin = order.items.find(
    (i) =>
      i !== item && i.status === "draft" && i.menuItemId === item.menuItemId && i.note === note &&
      i.name === item.name && i.unitPrice === item.unitPrice,
  );
  const quantity = input.quantity + (twin?.quantity ?? 0);
  return replaceOrder(db, {
    ...order,
    items: order.items
      .filter((i) => i !== twin)
      .map((i) => (i === item ? { ...i, quantity, note } : i)),
  });
}

function dineInAt(db: Database, tableId: Id) {
  const table = db.tables.find((t) => t.id === tableId);
  if (!table) throw new RuleError("This table no longer exists.");
  if (!table.orderId) throw new RuleError(`Table ${table.number} has no order.`);
  const order = openOrder(db, table.orderId);
  if (order.type !== "dine-in") throw new RuleError("Only dine-in orders have tables.");
  return { table, order };
}

/** Moves guests and their order to a free table. */
export function moveTable(db: Database, fromId: Id, toId: Id): Database {
  const { order } = dineInAt(db, fromId);
  const to = db.tables.find((t) => t.id === toId);
  if (!to) throw new RuleError("This table no longer exists.");
  if (to.orderId) throw new RuleError(`Table ${to.number} is taken.`);
  if (to.reservation) throw new RuleError(`Table ${to.number} is reserved for ${to.reservation.name}.`);
  const next = replaceOrder(db, {
    ...order,
    tableIds: order.tableIds.map((id) => (id === fromId ? toId : id)),
  });
  return {
    ...next,
    tables: next.tables.map((t) => {
      if (t.id === fromId) return { ...t, orderId: null };
      if (t.id === toId) return { ...t, orderId: order.id };
      return t;
    }),
  };
}

/** Adds a table to a party. If that table has its own order, the two become one. */
export function joinTables(db: Database, tableId: Id, otherId: Id): Database {
  const { order } = dineInAt(db, tableId);
  const other = db.tables.find((t) => t.id === otherId);
  if (!other) throw new RuleError("This table no longer exists.");
  if (other.orderId === order.id) throw new RuleError("These tables are already joined.");
  if (!other.orderId) {
    if (other.reservation) {
      throw new RuleError(`Table ${other.number} is reserved for ${other.reservation.name}.`);
    }
    return {
      ...replaceOrder(db, { ...order, tableIds: [...order.tableIds, otherId] }),
      tables: db.tables.map((t) => (t.id === otherId ? { ...t, orderId: order.id } : t)),
    };
  }
  const { order: second } = dineInAt(db, otherId);
  for (const o of [order, second]) {
    if (o.payments.length > 0) {
      throw new RuleError(`Order ${o.number} has a payment, so it cannot be combined.`);
    }
    // A percentage for one party must not silently apply to the other's food.
    if (o.discount) throw new RuleError(`Remove the discount on order ${o.number} first.`);
  }
  const combined: Order = {
    ...order,
    tableIds: [...order.tableIds, ...second.tableIds],
    guests: order.guests + second.guests,
    items: [...order.items, ...second.items],
    rounds: [...order.rounds, ...second.rounds]
      .sort((a, b) => a.sentAt - b.sentAt)
      .map((r, index) => ({ ...r, number: index + 1 })),
    tip: order.tip + second.tip,
    split: undefined,
    createdAt: Math.min(order.createdAt, second.createdAt),
    billRequestedAt:
      order.billRequestedAt !== null && second.billRequestedAt !== null
        ? Math.min(order.billRequestedAt, second.billRequestedAt)
        : null,
  };
  const next = replaceOrder(db, combined);
  return {
    ...next,
    orders: next.orders.filter((o) => o.id !== second.id),
    tables: next.tables.map((t) => (t.orderId === second.id ? { ...t, orderId: order.id } : t)),
  };
}

/** For guests who leave before anything is sent, or whose whole order was cancelled. */
export function freeTable(db: Database, orderId: Id, ctx: Context): Database {
  const order = editableOrder(db, orderId);
  if (order.items.some((i) => i.status !== "draft" && i.status !== "cancelled")) {
    throw new RuleError("Food has been sent for this table, so it needs a bill.");
  }
  return closeOrder(db, order, ctx.now, "cancelled");
}
