import { beforeEach, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { matchesSearch, promisedAt } from "./board";
import { calculateBill } from "./billing";
import { kitchenTickets } from "./kitchen";
import * as take from "./takeaway";
import type { Database, Order } from "./types";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
const details = { customer: " Meena  Rao ", phone: "98765 43210", pickupAt: now + 20 * 60_000 };
let db: Database;
let orderId: string;
const get = (d: Database): Order => d.orders.find((o) => o.id === orderId)!;
const mark = (d: Database, status: "cooking" | "ready" | "served") =>
  act.setItemStatus(d, { orderId, itemIds: get(d).items.map((i) => i.id), status }, ctx);
const sent = () =>
  act.sendToKitchen(act.addItem(db, { orderId, menuItemId: "butter-naan", quantity: 2 }, ctx), orderId, ctx);
const pay = (d: Database) =>
  act.recordPayment(d, { orderId, method: "upi", amount: calculateBill(get(d)).due }, ctx);

beforeEach(() => {
  db = take.startTakeaway({ ...createSample(now), orders: [], tables: [] }, details, ctx);
  orderId = db.orders[0].id;
});

it("starts an order with tidy details and the next number", () => {
  expect(get(db)).toMatchObject({ customer: "Meena Rao", phone: "98765 43210", number: 49 });
  expect(db.nextOrderNumber).toBe(50);
  expect(promisedAt(get(db))).toBe(details.pickupAt);
});

it("needs a name, and a real phone number if one is given", () => {
  const start = (change: object) => () => take.startTakeaway(db, { ...details, ...change }, ctx);
  expect(start({ customer: "  " })).toThrow("1 to 40");
  for (const phone of ["123", "call me", "1234567890123456"]) expect(start({ phone })).toThrow("phone number");
  for (const phone of ["", "+91 98765-43210", "(022) 2345 6789"]) expect(start({ phone })).not.toThrow();
});

it("is found by phone number, with or without spaces", () => {
  expect(matchesSearch(get(db), [], "9876543210")).toBe(true);
  expect(matchesSearch(get(db), [], "43210")).toBe(true);
  expect(matchesSearch(get(db), [], "49")).toBe(true);
  expect(matchesSearch(get(db), [], "4321")).toBe(false);
});

it("can be paid first and picked up later", () => {
  let d = pay(sent());
  expect(get(d).closed).toBeNull();
  expect(kitchenTickets(d)).toHaveLength(1);
  d = mark(mark(d, "cooking"), "ready");
  expect(take.canBePickedUp(get(d))).toBe(true);
  expect(get(mark(d, "served")).closed?.reason).toBe("paid");
});

it("stays open after pickup until it is paid", () => {
  const d = mark(mark(mark(sent(), "cooking"), "ready"), "served");
  expect(take.openTakeaways(d)).toHaveLength(1);
  expect(get(pay(d)).closed?.reason).toBe("paid");
});

it("can be cancelled even when ready, but not once money is taken", () => {
  const ready = mark(mark(sent(), "cooking"), "ready");
  expect(get(take.cancelTakeaway(ready, orderId, ctx)).closed?.reason).toBe("cancelled");
  expect(kitchenTickets(take.cancelTakeaway(sent(), orderId, ctx))).toHaveLength(0);
  expect(() => take.cancelTakeaway(pay(ready), orderId, ctx)).toThrow("has a payment");
});

it("lists food waiting on the counter first, then whoever is due soonest", () => {
  let d = mark(mark(sent(), "cooking"), "ready");
  const add = (customer: string, minutes: number) =>
    (d = take.startTakeaway(d, { customer, phone: "", pickupAt: now + minutes * 60_000 }, ctx));
  add("Later", 45);
  add("Sooner", 15);
  expect(take.openTakeaways(d).map((o) => o.customer)).toEqual(["Meena Rao", "Sooner", "Later"]);
});

it("changes details without touching the food", () => {
  const d = take.changeTakeaway(sent(), orderId, { customer: "Meena", phone: "", pickupAt: null });
  expect(get(d)).toMatchObject({ customer: "Meena", phone: "", pickupAt: null, items: get(d).items });
  expect(get(d).items).toHaveLength(1);
});
