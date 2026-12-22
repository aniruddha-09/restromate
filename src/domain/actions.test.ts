import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { calculateBill } from "./billing";
import { canChangeStatus, orderStatus, tableState } from "./status";
import { defaultSettings } from "./settings";
import { minutesBetween, urgency, waitingSince } from "./timing";
import type { Database, ItemStatus } from "./types";
import { applyUndo, createUndo } from "./undo";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;

const get = (d: Database, number: number) => d.orders.find((o) => o.number === number)!;
const table = (d: Database, number: number) => d.tables.find((t) => t.number === number)!;
const stateOf = (d: Database, number: number) => {
  const t = table(d, number);
  return tableState(t, d.orders.find((o) => o.id === t.orderId));
};
const move = (d: Database, number: number, status: "cooking" | "ready" | "served") =>
  act.setItemStatus(d, { orderId: get(d, number).id, itemIds: get(d, number).items.map((i) => i.id), status }, ctx);

beforeEach(() => {
  id = 0;
  db = createSample(now);
});

describe("sample data", () => {
  it("has 12 tables, 30 dishes and 8 active orders", () => {
    expect(db.tables).toHaveLength(12);
    expect(db.menu).toHaveLength(30);
    expect(new Set(db.menu.map((m) => m.id)).size).toBe(30);
    const active = db.orders.filter((o) => !["draft", "paid"].includes(orderStatus(o)));
    expect(active).toHaveLength(8);
    expect(new Set(active.map(orderStatus))).toEqual(new Set(["new", "cooking", "ready", "served"]));
  });
  it("covers every table state", () => {
    const states = db.tables.map((t) => stateOf(db, t.number));
    expect(new Set(states)).toEqual(new Set(["free", "reserved", "ordering", "waiting", "eating", "bill"]));
  });
  it("has a paid order whose payment matches its bill", () => {
    expect(calculateBill(get(db, 40))).toMatchObject({ total: 27_300, due: 0 });
  });
});

describe("status changes", () => {
  it("allows only the planned steps", () => {
    const all: ItemStatus[] = ["draft", "new", "cooking", "ready", "served", "cancelled"];
    const allowed = all.flatMap((a) => all.filter((b) => canChangeStatus(a, b)).map((b) => `${a}>${b}`));
    expect(allowed).toEqual([
      "draft>new", "new>cooking", "new>cancelled", "cooking>ready", "cooking>cancelled", "ready>served",
    ]);
  });
  it("refuses to skip a step or cook unsent items", () => {
    expect(() => move(db, 46, "ready")).toThrow("cannot go from new to ready");
    expect(() => move(db, 47, "cooking")).toThrow(act.RuleError);
  });
  it("treats a mix of new and finished food as cooking", () => {
    const order = structuredClone(get(db, 44));
    order.items[0].status = "served";
    order.items[1].status = "new";
    expect(orderStatus(order)).toBe("cooking");
  });
});

describe("taking an order", () => {
  it("follows a table from free to waiting", () => {
    let d = act.openTable(db, "table-1", 2, ctx);
    expect(stateOf(d, 1)).toBe("ordering");
    d = act.addItem(d, { orderId: get(d, 49).id, menuItemId: "masala-chai", quantity: 2 }, ctx);
    d = act.sendToKitchen(d, get(d, 49).id, ctx);
    expect(stateOf(d, 1)).toBe("waiting");
    expect(orderStatus(get(d, 49))).toBe("new");
  });
  it("sends only new items in a later round", () => {
    const orderId = get(db, 44).id;
    let d = act.addItem(db, { orderId, menuItemId: "butter-naan", quantity: 1 }, ctx);
    d = act.sendToKitchen(d, orderId, ctx);
    const { rounds, items } = get(d, 44);
    expect(rounds.map((r) => r.number)).toEqual([1, 2]);
    expect(items.filter((i) => i.roundId === rounds[1].id)).toHaveLength(1);
    expect(items[0].status).toBe("cooking");
  });
  it("combines the same unsent dish only when the note matches", () => {
    const orderId = get(db, 47).id;
    let d = act.addItem(db, { orderId, menuItemId: "masala-chai", quantity: 1 }, ctx);
    expect(get(d, 47).items).toHaveLength(2);
    d = act.addItem(d, { orderId, menuItemId: "masala-chai", quantity: 1, note: "No sugar" }, ctx);
    expect(get(d, 47).items).toHaveLength(3);
  });
  it("refuses sold-out dishes when adding and when sending", () => {
    const orderId = get(db, 47).id;
    expect(() => act.addItem(db, { orderId, menuItemId: "amritsari-fish", quantity: 1 }, ctx)).toThrow("sold out");
    expect(() => act.sendToKitchen(act.setSoldOut(db, "masala-chai", true), orderId, ctx)).toThrow("just sold out");
  });
  it("clears a bill request when more food is sent", () => {
    const orderId = get(db, 39).id;
    const d = act.addItem(db, { orderId, menuItemId: "gulab-jamun", quantity: 2 }, ctx);
    expect(stateOf(act.sendToKitchen(d, orderId, ctx), 7)).toBe("waiting");
  });
  it("deletes unsent items but keeps cancelled ones on record", () => {
    const draft = get(db, 47);
    expect(get(act.removeItem(db, draft.id, draft.items[0].id), 47).items).toHaveLength(1);
    const sent = get(db, 44);
    expect(get(act.removeItem(db, sent.id, sent.items[0].id), 44).items[0].status).toBe("cancelled");
    const served = get(db, 38);
    expect(() => act.removeItem(db, served.id, served.items[0].id)).toThrow("already served");
  });
});

describe("payment", () => {
  const pay = (d: Database, number: number, amount: number) =>
    act.recordPayment(d, { orderId: get(d, number).id, method: "card", amount }, ctx);

  it("closes the order and frees the table once fully paid", () => {
    const { due } = calculateBill(get(db, 39));
    const part = pay(db, 39, 1000);
    expect(get(part, 39).closed).toBeNull();
    expect(stateOf(part, 7)).toBe("bill");
    const done = pay(part, 39, due - 1000);
    expect(orderStatus(get(done, 39))).toBe("paid");
    expect(stateOf(done, 7)).toBe("free");
    expect(() => act.addItem(done, { orderId: get(done, 39).id, menuItemId: "masala-chai", quantity: 1 }, ctx)).toThrow("closed");
  });
  it("keeps a prepaid takeaway in the kitchen until it is picked up", () => {
    let d = pay(db, 46, calculateBill(get(db, 46)).due);
    expect(orderStatus(get(d, 46))).toBe("new");
    d = move(move(move(d, 46, "cooking"), 46, "ready"), 46, "served");
    expect(orderStatus(get(d, 46))).toBe("paid");
  });
  it("refuses overpayment, short cash and unserved tables", () => {
    expect(() => pay(db, 39, calculateBill(get(db, 39)).due + 1)).toThrow("more than");
    expect(() => pay(db, 41, 100)).toThrow("not been served");
    expect(() => act.recordPayment(db, { orderId: get(db, 39).id, method: "cash", amount: 500, cashReceived: 400 }, ctx)).toThrow("less than");
  });
  it("locks the items once a payment is taken", () => {
    const d = pay(db, 39, 1000);
    expect(() => act.addItem(d, { orderId: get(d, 39).id, menuItemId: "masala-chai", quantity: 1 }, ctx)).toThrow("has a payment");
  });
});

describe("timing", () => {
  it("follows the restaurant's own late times", () => {
    expect([4, 5, 7, 8].map((m) => urgency(m, { ...defaultSettings, warningMinutes: 5, lateMinutes: 8 }))).toEqual(["on-time", "warning", "warning", "late"]);
  });
  it("turns to warning at 10 minutes and late at 20", () => {
    expect([9, 10, 19, 20].map((m) => urgency(m, defaultSettings))).toEqual(["on-time", "warning", "warning", "late"]);
  });
  it("counts from the oldest round with unfinished food", () => {
    expect(minutesBetween(waitingSince(get(db, 41))!, now)).toBe(22);
    expect(waitingSince(get(db, 42))).toBeNull();
  });
});

describe("undo", () => {
  it("reverses one change and keeps later work on other orders", () => {
    const cooked = move(db, 46, "cooking");
    const entry = createUndo("Started", db, cooked);
    const later = move(cooked, 42, "served");
    const undone = applyUndo(later, entry)!;
    expect(orderStatus(get(undone, 46))).toBe("new");
    expect(orderStatus(get(undone, 42))).toBe("served");
  });
  it("refuses when the same order has changed since", () => {
    const cooked = move(db, 46, "cooking");
    expect(applyUndo(move(cooked, 46, "ready"), createUndo("Started", db, cooked))).toBeNull();
  });
});
