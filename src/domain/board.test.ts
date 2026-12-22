import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { advanceOrder, columnOf, isPending, matchesSearch, nextStep, orderTotal, promisedAt, type Column } from "./board";
import { kitchenTickets } from "./kitchen";
import { acceptOnlineOrder, receiveOnlineOrder, rejectOnlineOrder } from "./online";
import type { Database } from "./types";
import { applyUndo, createUndo } from "./undo";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;
const get = (d: Database, number: number) => d.orders.find((o) => o.number === number)!;
const advance = (d: Database, number: number, to: Column) => advanceOrder(d, get(d, number).id, to, ctx);

beforeEach(() => {
  db = createSample(now);
});

describe("moving orders along the board", () => {
  it("goes one column at a time", () => {
    let d = advance(db, 46, "cooking");
    d = advance(d, 46, "ready");
    d = advance(d, 46, "served");
    expect(columnOf(get(d, 46))).toBe("served");
    expect(nextStep(get(d, 46))).toBeNull();
  });
  it("refuses to skip, go back, or pay without a bill", () => {
    expect(() => advance(db, 46, "ready")).toThrow("cannot go from New to Ready");
    expect(() => advance(db, 44, "new")).toThrow("cannot go from Cooking to New");
    expect(() => advance(db, 38, "paid")).toThrow("bill is settled");
    expect(() => advance(db, 40, "served")).toThrow("cannot go from Paid");
  });
  it("asks for extra dishes to be started before the order is ready", () => {
    const orderId = get(db, 44).id;
    let d = act.addItem(db, { orderId, menuItemId: "masala-chai", quantity: 1 }, ctx);
    d = act.sendToKitchen(d, orderId, ctx);
    expect(nextStep(get(d, 44))).toEqual({ to: "cooking", startsExtras: true });
    expect(() => advance(d, 44, "ready")).toThrow("Start the extra dishes");
    expect(nextStep(get(advance(d, 44, "cooking"), 44))?.to).toBe("ready");
  });
  it("leaves unsent and unanswered orders off the board", () => {
    expect(columnOf(get(db, 47))).toBeNull();
    expect(columnOf(get(db, 48))).toBeNull();
  });
});

describe("online orders", () => {
  it("stay out of the kitchen until accepted, then start a fresh timer", () => {
    expect(isPending(get(db, 48))).toBe(true);
    expect(kitchenTickets(db).some((t) => t.order.number === 48)).toBe(false);
    const d = acceptOnlineOrder(db, get(db, 48).id, 30, ctx);
    const ticket = kitchenTickets(d).find((t) => t.order.number === 48)!;
    expect(ticket.round.sentAt).toBe(now);
    expect(promisedAt(ticket.order)).toBe(now + 30 * 60_000);
    expect(columnOf(ticket.order)).toBe("new");
  });
  it("keep the same total before and after accepting", () => {
    const total = orderTotal(get(db, 48));
    expect(total).toBeGreaterThan(0);
    expect(orderTotal(get(acceptOnlineOrder(db, get(db, 48).id, 30, ctx), 48))).toBe(total);
  });
  it("cannot be accepted with a sold-out dish", () => {
    const d = act.setSoldOut(db, get(db, 48).items[0].menuItemId, true);
    expect(() => acceptOnlineOrder(d, get(d, 48).id, 30, ctx)).toThrow("sold out");
  });
  it("need a reason to be rejected, which can be undone", () => {
    const { id: orderId } = get(db, 48);
    expect(() => rejectOnlineOrder(db, orderId, "  ", ctx)).toThrow("reason");
    const d = rejectOnlineOrder(db, orderId, "Too busy", ctx);
    expect(get(d, 48)).toMatchObject({ acceptance: { reason: "Too busy" }, closed: { reason: "cancelled" } });
    expect(isPending(get(applyUndo(d, createUndo("Rejected", db, d))!, 48))).toBe(true);
  });
  it("can be answered only once", () => {
    const { id: orderId } = get(db, 48);
    const d = acceptOnlineOrder(db, orderId, 20, ctx);
    expect(() => rejectOnlineOrder(d, orderId, "Too busy", ctx)).toThrow("already been answered");
  });
  it("arrive with the next order number", () => {
    const d = receiveOnlineOrder(db, { customer: "Zoya", fulfilment: "pickup", items: [{ menuItemId: "masala-dosa", quantity: 2 }] }, ctx);
    expect(get(d, 49)).toMatchObject({ customer: "Zoya", acceptance: { state: "pending" } });
    expect(d.nextOrderNumber).toBe(50);
  });
});

describe("search", () => {
  it("finds orders by number, table, customer, dish and note", () => {
    const found = (search: string) => db.orders.filter((o) => matchesSearch(o, db.tables, search)).map((o) => o.number);
    expect(found("41")).toEqual([41]);
    expect(found("table 9")).toEqual([45]);
    expect(found("meera")).toEqual([43]);
    expect(found("naan onion")).toEqual([44]);
    expect(found("")).toHaveLength(db.orders.length);
  });
});
