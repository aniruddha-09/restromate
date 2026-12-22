import { defaultSettings } from "@/domain/settings";
import type { Database, ItemStatus, Order, OrderBase, OrderSource, Time } from "@/domain/types";
import { createStarter } from "./starter";

const MINUTE = 60_000;

/** A busy evening, for tests only. */
export function createSample(now: Time): Database {
  const starter = createStarter();
  const menu = starter.menu.map((m) => ({ ...m, soldOut: m.name === "Amritsari Fish" }));

  type Line = [name: string, quantity: number, status: ItemStatus, note?: string];
  const order = (
    number: number,
    minutesAgo: number,
    source: OrderSource,
    lines: Line[],
    extra: Partial<OrderBase> = {},
  ): Order => {
    const id = `order-${number}`;
    const sentAt = now - minutesAgo * MINUTE;
    const sent = lines.some(([, , status]) => status !== "draft");
    return {
      id,
      number,
      ...source,
      items: lines.map(([name, quantity, status, note = ""], index) => {
        const dish = menu.find((m) => m.name === name);
        if (!dish) throw new Error(`Sample order uses an unknown dish: ${name}`);
        return {
          id: `${id}-item-${index + 1}`,
          menuItemId: dish.id,
          name,
          unitPrice: dish.price,
          quantity,
          note,
          status,
          roundId: status === "draft" ? null : `${id}-round-1`,
        };
      }),
      rounds: sent ? [{ id: `${id}-round-1`, number: 1, sentAt }] : [],
      discount: null,
      tip: 0,
      payments: [],
      createdAt: sentAt - MINUTE,
      billRequestedAt: null,
      closed: null,
      ...extra,
    };
  };
  const at = (table: number, guests: number): OrderSource => ({
    type: "dine-in",
    tableIds: [`table-${table}`],
    guests,
  });

  const orders: Order[] = [
    order(38, 48, at(10, 4), [
      ["Butter Chicken", 1, "served"], ["Dal Makhani", 1, "served"], ["Garlic Naan", 4, "served"],
      ["Sweet Lassi", 2, "served"],
    ]),
    order(39, 65, at(7, 5), [
      ["Hara Bhara Kebab", 1, "served"], ["Mutton Rogan Josh", 1, "served"],
      ["Kadai Paneer", 1, "served"], ["Butter Naan", 6, "served"], ["Jeera Rice", 2, "served"],
    ], { billRequestedAt: now - 2 * MINUTE }),
    // ₹210 + ₹50 = ₹260, plus ₹6.50 CGST and ₹6.50 SGST.
    order(40, 55, { type: "takeaway", customer: "Imran", phone: "", pickupAt: null }, [
      ["Chole Bhature", 1, "served"], ["Masala Chai", 1, "served"],
    ], {
      payments: [{
        id: "payment-1", method: "upi", amount: 27_300, cashReceived: null, paidAt: now - 30 * MINUTE,
      }],
      closed: { reason: "paid", at: now - 30 * MINUTE },
    }),
    order(41, 22, at(5, 3), [
      ["Butter Naan", 2, "cooking"], ["Paneer Tikka Masala", 1, "cooking", "Less spicy"],
      ["Dal Makhani", 1, "cooking"],
    ]),
    order(42, 18, { type: "takeaway", customer: "Farah", phone: "", pickupAt: null }, [
      ["Veg Pulao", 1, "ready"], ["Fresh Lime Soda", 2, "ready"],
    ]),
    order(43, 13, {
      type: "online", customer: "Meera", phone: "", fulfilment: "delivery",
      acceptance: { state: "accepted", prepMinutes: 25 },
    }, [["Chicken Biryani", 1, "cooking"], ["Boondi Raita", 1, "cooking"]]),
    order(44, 8, at(2, 2), [
      ["Butter Naan", 2, "cooking"], ["Kadai Paneer", 1, "cooking", "No onion"],
    ]),
    order(45, 3, at(9, 2), [["Butter Naan", 2, "cooking"], ["Tandoori Chicken", 1, "cooking"]]),
    order(46, 0, { type: "takeaway", customer: "Arjun", phone: "", pickupAt: null }, [["Masala Dosa", 3, "new"]]),
    order(47, 1, at(3, 2), [["Samosa Chaat", 1, "draft"], ["Masala Chai", 2, "draft"]]),
    order(48, 2, {
      type: "online", customer: "Nisha", phone: "98200 12345", fulfilment: "pickup", acceptance: { state: "pending" },
    }, [["Chole Bhature", 2, "draft"], ["Sweet Lassi", 1, "draft", "Less sugar"]]),
  ];

  const HALF_HOUR = 30 * MINUTE;
  const nextHalfHour = Math.ceil((now + 10 * MINUTE) / HALF_HOUR) * HALF_HOUR;
  const tables = starter.tables.map((table) => ({
    ...table,
    orderId:
      orders.find((o) => o.type === "dine-in" && !o.closed && o.tableIds.includes(table.id))?.id ?? null,
    reservation:
      table.number === 6
        ? { name: "Kavya", guests: 4, at: nextHalfHour }
        : table.number === 12
          ? { name: "Rohan", guests: 6, at: nextHalfHour + HALF_HOUR }
          : null,
  }));

  return { version: 1, menu, tables, orders, nextOrderNumber: 49, settings: defaultSettings };
}
