import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { billShares, calculateBill, cashSuggestions } from "./billing";
import { parseMoney } from "./money";
import type { Database, Split } from "./types";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;
const get = (d: Database, number: number) => d.orders.find((o) => o.number === number)!;
const table = (d: Database, number: number) => d.tables.find((t) => t.number === number)!;
const adjust = (d: Database, change: act.BillChange, number = 39) => act.adjustBill(d, get(d, number).id, change);
const payShare = (d: Database, person: number, amount = billShares(get(d, 39))![person].amount) =>
  act.recordPayment(d, { orderId: get(d, 39).id, method: "upi", amount, person }, ctx);
const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0);

beforeEach(() => {
  db = createSample(now);
});

describe("adjusting a bill", () => {
  it("works out table 7 by hand", () => {
    // 220 + 460 + 310 + 6 x 60 + 2 x 150 = 1,650. Less 10% = 1,485. Tax 37.125 twice, rounded to 37.13. Tip 50.
    const bill = calculateBill(get(adjust(db, { discount: { kind: "percent", basisPoints: 1000 }, tip: 5000 }), 39));
    expect(bill).toMatchObject({ subtotal: 165_000, discount: 16_500, taxable: 148_500, cgst: 3713, sgst: 3713, total: 160_926 });
  });
  it("changes only what it is given", () => {
    let d = adjust(db, { tip: 5000 });
    d = adjust(d, { split: { kind: "equal", people: 3 } });
    d = adjust(d, { discount: { kind: "amount", amount: 10_000 } });
    expect(get(d, 39)).toMatchObject({ tip: 5000, split: { people: 3 }, discount: { amount: 10_000 } });
    expect(get(adjust(d, { split: null }), 39).split).toBeUndefined();
  });
  it("refuses impossible values", () => {
    expect(() => adjust(db, { discount: { kind: "percent", basisPoints: 10_001 } })).toThrow("more than the bill");
    expect(() => adjust(db, { discount: { kind: "amount", amount: 165_001 } })).toThrow("more than the bill");
    expect(() => adjust(db, { tip: -1 })).toThrow("zero or more");
    expect(() => adjust(db, { split: { kind: "equal", people: 1 } })).toThrow("between 2 and 20");
    expect(() => adjust(db, { split: { kind: "items", shares: [{}, {}] } })).toThrow("someone to pay");
  });
  it("locks once a payment is taken", () => {
    const d = payShare(adjust(db, { split: { kind: "equal", people: 2 } }), 0);
    expect(() => adjust(d, { tip: 100 })).toThrow("locked");
  });
  it("closes a bill discounted to nothing", () => {
    const d = adjust(db, { discount: { kind: "percent", basisPoints: 10_000 } });
    expect(() => act.closeFreeBill(db, get(db, 39).id, ctx)).toThrow("still an amount");
    expect(table(act.closeFreeBill(d, get(d, 39).id, ctx), 7).orderId).toBeNull();
  });
});

describe("paying a split bill", () => {
  it("frees the table only after the last share, and collects the exact total", () => {
    let d = adjust(db, { split: { kind: "equal", people: 7 }, tip: 1 });
    const { total } = calculateBill(get(d, 39));
    for (let person = 0; person < 7; person++) {
      expect(table(d, 7).orderId).not.toBeNull();
      d = payShare(d, person);
    }
    expect(table(d, 7).orderId).toBeNull();
    expect(sum(get(d, 39).payments.map((p) => p.amount))).toBe(total);
  });
  it("splits by item to the exact total", () => {
    const items = get(db, 39).items;
    const split: Split = {
      kind: "items",
      shares: [
        { [items[0].id]: 1, [items[3].id]: 2 },
        { [items[1].id]: 1, [items[3].id]: 3, [items[4].id]: 2 },
        { [items[2].id]: 1, [items[3].id]: 1 },
      ],
    };
    const d = adjust(db, { split, discount: { kind: "percent", basisPoints: 700 } });
    const shares = billShares(get(d, 39))!;
    expect(sum(shares.map((s) => s.amount))).toBe(calculateBill(get(d, 39)).total);
  });
  it("refuses the wrong amount, a missing person, and paying twice", () => {
    const d = adjust(db, { split: { kind: "equal", people: 2 } });
    expect(() => payShare(d, 0, 100)).toThrow("bill has changed");
    expect(() => act.recordPayment(d, { orderId: get(d, 39).id, method: "upi", amount: 100 }, ctx)).toThrow("whose share");
    expect(() => payShare(payShare(d, 0), 0)).toThrow("already paid");
  });
  it("forgets the split when more food is sent", () => {
    const orderId = get(db, 39).id;
    let d = adjust(db, { split: { kind: "equal", people: 2 } });
    d = act.addItem(d, { orderId, menuItemId: "gulab-jamun", quantity: 1 }, ctx);
    expect(get(act.sendToKitchen(d, orderId, ctx), 39).split).toBeUndefined();
  });
});

describe("typing amounts", () => {
  it("reads rupees as exact paise", () => {
    expect(["1,732.5", "0.07", "19.99", "500", " 5. "].map(parseMoney)).toEqual([173_250, 7, 1999, 50_000, 500]);
    expect(["", "abc", "1.234", "-5", "."].map(parseMoney)).toEqual([null, null, null, null, null]);
  });
  it("suggests likely cash amounts without repeats", () => {
    expect(cashSuggestions(173_250)).toEqual([173_250, 174_000, 180_000, 200_000]);
    expect(cashSuggestions(50_000)).toEqual([50_000]);
  });
});
