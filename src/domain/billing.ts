import { allocate, percentOf } from "./money";
import { defaultSettings } from "./settings";
import type { Discount, ItemShare, Order, OrderItem, Paise, Payment } from "./types";

export interface Bill {
  /** The rate in hundredths of a percent, before it is split into CGST and SGST. */
  gst: number;
  items: OrderItem[];
  subtotal: Paise;
  discount: Paise;
  taxable: Paise;
  cgst: Paise;
  sgst: Paise;
  tip: Paise;
  total: Paise;
  paid: Paise;
  due: Paise;
}

export function discountAmount(subtotal: Paise, discount: Discount | null): Paise {
  if (!discount) return 0;
  const wanted =
    discount.kind === "percent" ? percentOf(subtotal, discount.basisPoints) : discount.amount;
  return Math.min(subtotal, Math.max(0, wanted));
}

/** Unsent and cancelled items are never billed. */
export function calculateBill(order: Pick<Order, "items" | "discount" | "tip" | "payments" | "gst">): Bill {
  const items = order.items.filter((i) => i.status !== "draft" && i.status !== "cancelled");
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const discount = discountAmount(subtotal, order.discount);
  const taxable = subtotal - discount;
  const gst = order.gst ?? defaultSettings.gst;
  const cgst = percentOf(taxable, gst / 2);
  const sgst = cgst;
  const total = taxable + cgst + sgst + order.tip;
  const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
  const due = Math.max(0, total - paid);
  return { gst, items, subtotal, discount, taxable, cgst, sgst, tip: order.tip, total, paid, due };
}

export function splitEqually(total: Paise, people: number): Paise[] {
  if (!Number.isInteger(people) || people < 1) throw new RangeError("Split needs at least 1 person");
  return allocate(total, Array<number>(people).fill(1));
}

/** Discount, tax and tip follow the value of each person's items. */
export function splitByItem(bill: Bill, people: readonly ItemShare[]): Paise[] {
  for (const item of bill.items) {
    const assigned = people.reduce((sum, share) => sum + (share[item.id] ?? 0), 0);
    if (assigned !== item.quantity) {
      throw new RangeError(`${item.name}: ${assigned} of ${item.quantity} assigned`);
    }
  }
  const weights = people.map((share) =>
    bill.items.reduce((sum, item) => sum + item.unitPrice * (share[item.id] ?? 0), 0),
  );
  return allocate(bill.total, weights);
}

export interface Share {
  amount: Paise;
  payment: Payment | undefined;
}

/** What each person owes on a split bill, or null if the bill is not split. */
export function billShares(order: Order): Share[] | null {
  if (!order.split) return null;
  const bill = calculateBill(order);
  const amounts =
    order.split.kind === "equal"
      ? splitEqually(bill.total, order.split.people)
      : splitByItem(bill, order.split.shares);
  return amounts.map((amount, person) => ({
    amount,
    payment: order.payments.find((p) => p.person === person),
  }));
}

/** Round amounts a guest is likely to hand over, starting with the exact amount. */
export function cashSuggestions(amount: Paise): Paise[] {
  const roundUp = (rupees: number) => Math.ceil(amount / (rupees * 100)) * rupees * 100;
  return [...new Set([amount, roundUp(10), roundUp(100), roundUp(500)])];
}
