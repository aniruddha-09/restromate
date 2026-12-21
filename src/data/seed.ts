import type {
  Category, Database, ItemStatus, MenuItem, Order, OrderBase, OrderSource, Table, Time,
} from "@/domain/types";

// name, price in rupees, veg
const dishes: Record<Category, [string, number, boolean][]> = {
  starters: [
    ["Paneer Tikka", 280, true], ["Hara Bhara Kebab", 220, true], ["Samosa Chaat", 140, true],
    ["Tandoori Chicken", 380, false], ["Chicken 65", 290, false], ["Amritsari Fish", 340, false],
  ],
  mains: [
    ["Paneer Tikka Masala", 320, true], ["Kadai Paneer", 310, true], ["Dal Makhani", 260, true],
    ["Chole Bhature", 210, true], ["Masala Dosa", 160, true], ["Butter Chicken", 380, false],
    ["Mutton Rogan Josh", 460, false], ["Goan Fish Curry", 420, false],
  ],
  breads: [
    ["Butter Naan", 60, true], ["Garlic Naan", 75, true], ["Tandoori Roti", 35, true],
    ["Lachha Paratha", 65, true], ["Aloo Kulcha", 90, true],
  ],
  rice: [
    ["Steamed Rice", 120, true], ["Jeera Rice", 150, true], ["Veg Pulao", 210, true],
    ["Chicken Biryani", 340, false], ["Mutton Biryani", 440, false],
  ],
  drinks: [
    ["Masala Chai", 50, true], ["Sweet Lassi", 110, true], ["Mango Lassi", 130, true],
    ["Fresh Lime Soda", 90, true], ["Boondi Raita", 90, true], ["Gulab Jamun", 120, true],
  ],
};

const slug = (name: string) => name.toLowerCase().replaceAll(" ", "-");

const MINUTE = 60_000;

export function createSeed(now: Time): Database {
  const menu: MenuItem[] = (Object.keys(dishes) as Category[]).flatMap((category) =>
    dishes[category].map(([name, rupees, veg]) => ({
      id: slug(name),
      name,
      category,
      price: rupees * 100,
      veg,
      soldOut: name === "Amritsari Fish",
    })),
  );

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
    order(40, 55, { type: "takeaway", customer: "Imran" }, [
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
    order(42, 18, { type: "takeaway", customer: "Farah" }, [
      ["Veg Pulao", 1, "ready"], ["Fresh Lime Soda", 2, "ready"],
    ]),
    order(43, 13, {
      type: "online", customer: "Meera", fulfilment: "delivery",
      acceptance: { state: "accepted", prepMinutes: 25 },
    }, [["Chicken Biryani", 1, "cooking"], ["Boondi Raita", 1, "cooking"]]),
    order(44, 8, at(2, 2), [
      ["Butter Naan", 2, "cooking"], ["Kadai Paneer", 1, "cooking", "No onion"],
    ]),
    order(45, 3, at(9, 2), [["Butter Naan", 2, "cooking"], ["Tandoori Chicken", 1, "cooking"]]),
    order(46, 0, { type: "takeaway", customer: "Arjun" }, [["Masala Dosa", 3, "new"]]),
    order(47, 1, at(3, 2), [["Samosa Chaat", 1, "draft"], ["Masala Chai", 2, "draft"]]),
    order(48, 2, {
      type: "online", customer: "Nisha", fulfilment: "pickup", acceptance: { state: "pending" },
    }, [["Chole Bhature", 2, "draft"], ["Sweet Lassi", 1, "draft", "Less sugar"]]),
  ];

  const HALF_HOUR = 30 * MINUTE;
  const nextHalfHour = Math.ceil((now + 10 * MINUTE) / HALF_HOUR) * HALF_HOUR;
  const layout: [seats: number, shape: Table["shape"], x: number, y: number][] = [
    [2, "round", 0, 0], [4, "square", 1, 0], [2, "round", 2, 0],
    [6, "long", 0, 1], [4, "square", 2, 1],
    [4, "square", 0, 2], [6, "long", 1, 2],
    [2, "round", 0, 3], [4, "square", 1, 3], [4, "round", 2, 3],
    [4, "square", 0, 4], [6, "long", 1, 4],
  ];
  const tables: Table[] = layout.map(([seats, shape, x, y], index) => {
    const number = index + 1;
    const id = `table-${number}`;
    return {
      id,
      number,
      seats,
      shape,
      position: { x, y },
      orderId:
        orders.find((o) => o.type === "dine-in" && !o.closed && o.tableIds.includes(id))?.id ?? null,
      reservation:
        number === 6
          ? { name: "Kavya", guests: 4, at: nextHalfHour }
          : number === 12
            ? { name: "Rohan", guests: 6, at: nextHalfHour + HALF_HOUR }
            : null,
    };
  });

  return { version: 1, menu, tables, orders, nextOrderNumber: 49 };
}
