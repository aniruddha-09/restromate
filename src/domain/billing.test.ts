import { describe, expect, it } from "vitest";
import { calculateBill, discountAmount, splitByItem, splitEqually } from "./billing";
import { allocate, formatMoney } from "./money";
import type { ItemStatus, Order, OrderBase } from "./types";

const sum = (parts: number[]) => parts.reduce((a, b) => a + b, 0);

function order(lines: [price: number, quantity: number, status?: ItemStatus][], extra: Partial<OrderBase> = {}): Order {
  return {
    id: "o", number: 1, type: "takeaway", customer: "Test", phone: "", pickupAt: null,
    items: lines.map(([unitPrice, quantity, status = "served"], i) => ({
      id: `i${i}`, menuItemId: `m${i}`, name: `Dish ${i}`, unitPrice, quantity, note: "", status, roundId: "r",
    })),
    rounds: [], discount: null, tip: 0, payments: [], createdAt: 0, billRequestedAt: null, closed: null, ...extra,
  };
}

describe("calculateBill", () => {
  it("adds 2.5% CGST and 2.5% SGST", () => {
    expect(calculateBill(order([[10_000, 2]]))).toMatchObject({
      subtotal: 20_000, cgst: 500, sgst: 500, total: 21_000, due: 21_000,
    });
  });

  it("uses the rate the order was started with, and 5% for older orders", () => {
    expect(calculateBill(order([[10_000, 1]], { gst: 1800 }))).toMatchObject({ cgst: 900, sgst: 900, total: 11_800 });
    expect(calculateBill(order([[10_000, 1]], { gst: 50 }))).toMatchObject({ cgst: 25, sgst: 25 });
    expect(calculateBill(order([[10_000, 1]], { gst: 0 }))).toMatchObject({ cgst: 0, sgst: 0, total: 10_000 });
    expect(calculateBill(order([[10_000, 1]])).total).toBe(10_500);
  });
  it("takes the discount off before tax and leaves the tip untaxed", () => {
    const bill = calculateBill(order([[20_000, 1]], { discount: { kind: "percent", basisPoints: 1000 }, tip: 1000 }));
    expect(bill).toMatchObject({ discount: 2000, taxable: 18_000, cgst: 450, sgst: 450, total: 19_900 });
  });

  it("ignores unsent and cancelled items", () => {
    expect(calculateBill(order([[10_000, 1], [5000, 1, "draft"], [7000, 1, "cancelled"]])).subtotal).toBe(10_000);
  });

  it("rounds each tax to a whole paisa", () => {
    // 2.5% of 24,950 is 623.75
    expect(calculateBill(order([[24_950, 1]]))).toMatchObject({ cgst: 624, sgst: 624, total: 26_198 });
  });

  it("subtracts payments from the amount due", () => {
    const payments = [{ id: "p", method: "card" as const, amount: 5000, cashReceived: null, paidAt: 0 }];
    expect(calculateBill(order([[10_000, 1]], { payments }))).toMatchObject({ paid: 5000, due: 5500 });
  });
});

describe("discountAmount", () => {
  it("never takes off more than the subtotal", () => {
    expect(discountAmount(5000, { kind: "amount", amount: 9000 })).toBe(5000);
    expect(discountAmount(5000, { kind: "percent", basisPoints: 20_000 })).toBe(5000);
  });
  it("never adds to the bill", () => {
    expect(discountAmount(5000, { kind: "amount", amount: -100 })).toBe(0);
  });
});

describe("splitting", () => {
  it("gives leftover paise to the first payers", () => {
    expect(splitEqually(10_000, 3)).toEqual([3334, 3333, 3333]);
  });

  it("adds up exactly for any total and group size", () => {
    for (let total = 0; total <= 3000; total += 7) {
      for (let people = 1; people <= 12; people++) {
        const parts = splitEqually(total, people);
        expect(sum(parts)).toBe(total);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
      }
    }
  });

  it("splits by item, sharing discount, tax and tip in proportion", () => {
    const bill = calculateBill(
      order([[33_333, 1], [6000, 3]], { discount: { kind: "amount", amount: 1001 }, tip: 777 }),
    );
    const parts = splitByItem(bill, [{ i0: 1 }, { i1: 1 }, { i1: 2 }]);
    expect(sum(parts)).toBe(bill.total);
    expect(parts[0]).toBeGreaterThan(parts[2]);
    expect(parts[2]).toBeGreaterThan(parts[1]);
  });

  it("refuses a split that leaves items out", () => {
    const bill = calculateBill(order([[6000, 3]]));
    expect(() => splitByItem(bill, [{ i0: 2 }])).toThrow("2 of 3 assigned");
  });

  it("refuses impossible splits", () => {
    expect(() => splitEqually(100, 0)).toThrow(RangeError);
    expect(() => allocate(100, [0, 0])).toThrow(RangeError);
  });
});

describe("formatMoney", () => {
  it("uses Indian grouping and shows paise only when needed", () => {
    expect(formatMoney(12_345_600)).toBe("₹1,23,456");
    expect(formatMoney(24_950)).toBe("₹249.50");
  });
});
