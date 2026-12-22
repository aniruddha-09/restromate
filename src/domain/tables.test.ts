import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { calculateBill } from "./billing";
import { describeTable } from "./describe";
import type { Database } from "./types";
import { applyUndo, createUndo } from "./undo";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;
const get = (d: Database, number: number) => d.orders.find((o) => o.number === number)!;
const table = (d: Database, number: number) => d.tables.find((t) => t.number === number)!;

beforeEach(() => {
  db = createSample(now);
});

describe("moving a table", () => {
  it("takes the order along and frees the old table", () => {
    const d = act.moveTable(db, "table-5", "table-11");
    expect(table(d, 5).orderId).toBeNull();
    expect(table(d, 11).orderId).toBe(get(d, 41).id);
    expect(get(d, 41)).toMatchObject({ tableIds: ["table-11"] });
  });
  it("refuses taken, reserved and empty tables", () => {
    expect(() => act.moveTable(db, "table-5", "table-9")).toThrow("taken");
    expect(() => act.moveTable(db, "table-5", "table-6")).toThrow("reserved for Kavya");
    expect(() => act.moveTable(db, "table-1", "table-4")).toThrow("no order");
  });
});

describe("joining tables", () => {
  it("adds a free table to the party", () => {
    const d = act.joinTables(db, "table-5", "table-4");
    expect(get(d, 41)).toMatchObject({ tableIds: ["table-5", "table-4"], guests: 3 });
    expect(table(d, 4).orderId).toBe(get(d, 41).id);
  });
  it("combines two orders without losing an item or a paisa", () => {
    const d = act.joinTables(db, "table-5", "table-9");
    const joined = get(d, 41);
    expect(joined).toMatchObject({ tableIds: ["table-5", "table-9"], guests: 5 });
    expect(joined.rounds.map((r) => r.number)).toEqual([1, 2]);
    expect(get(d, 45)).toBeUndefined();
    expect(calculateBill(joined).subtotal).toBe(
      calculateBill(get(db, 41)).subtotal + calculateBill(get(db, 45)).subtotal,
    );
    expect(describeTable(table(d, 9), d, now)).toMatchObject({ name: "5 + 9", state: "late" });
  });
  it("can be undone completely", () => {
    const joined = act.joinTables(db, "table-5", "table-9");
    const undone = applyUndo(joined, createUndo("Joined", db, joined))!;
    expect(undone.tables).toEqual(db.tables);
    expect([...undone.orders].sort((a, b) => a.number - b.number)).toEqual(db.orders);
  });
  it("refuses paid, discounted, reserved and already joined tables", () => {
    const paid = act.recordPayment(db, { orderId: get(db, 39).id, method: "upi", amount: 100 }, ctx);
    expect(() => act.joinTables(paid, "table-5", "table-7")).toThrow("has a payment");
    const discounted = {
      ...db,
      orders: db.orders.map((o) => (o.number === 45 ? { ...o, discount: { kind: "amount" as const, amount: 100 } } : o)),
    };
    expect(() => act.joinTables(discounted, "table-5", "table-9")).toThrow("Remove the discount");
    expect(() => act.joinTables(db, "table-5", "table-12")).toThrow("reserved");
    expect(() => act.joinTables(act.joinTables(db, "table-5", "table-9"), "table-5", "table-9")).toThrow("already joined");
  });
  it("frees every joined table when the bill is paid", () => {
    let d = act.joinTables(db, "table-7", "table-4");
    d = act.recordPayment(d, { orderId: get(d, 39).id, method: "upi", amount: calculateBill(get(d, 39)).due }, ctx);
    expect([table(d, 7).orderId, table(d, 4).orderId]).toEqual([null, null]);
  });
});

describe("changing and freeing", () => {
  it("combines unsent items that become identical", () => {
    const orderId = get(db, 47).id;
    let d = act.addItem(db, { orderId, menuItemId: "masala-chai", quantity: 1, note: "No sugar" }, ctx);
    d = act.updateDraft(d, { orderId, itemId: get(d, 47).items[2].id, quantity: 1, note: "" });
    expect(get(d, 47).items.map((i) => i.quantity)).toEqual([1, 3]);
  });
  it("will not edit food already in the kitchen", () => {
    const order = get(db, 44);
    expect(() => act.updateDraft(db, { orderId: order.id, itemId: order.items[0].id, quantity: 1, note: "" })).toThrow("already gone");
  });
  it("frees a table only if nothing was sent", () => {
    expect(table(act.freeTable(db, get(db, 47).id, ctx), 3).orderId).toBeNull();
    expect(() => act.freeTable(db, get(db, 44).id, ctx)).toThrow("needs a bill");
  });
});

describe("asking for the bill", () => {
  it("waits until all food is served, so a late table is never hidden", () => {
    expect(() => act.requestBill(db, get(db, 41).id, ctx)).toThrow("remaining food");
    const d = act.requestBill(db, get(db, 38).id, ctx);
    expect(describeTable(table(d, 10), d, now).state).toBe("bill");
  });
});

describe("describeTable", () => {
  it("tells the waiter about ready food before anything else", () => {
    const order = get(db, 41);
    const d = act.setItemStatus(db, { orderId: order.id, itemIds: [order.items[0].id], status: "ready" }, ctx);
    expect(describeTable(table(d, 5), d, now)).toMatchObject({ state: "ready", detail: "2 to serve" });
  });
});
