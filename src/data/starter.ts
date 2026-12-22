import type { Category, Database, MenuItem, Table } from "@/domain/types";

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

const layout: [seats: number, shape: Table["shape"], x: number, y: number][] = [
  [2, "round", 0, 0], [4, "square", 1, 0], [2, "round", 2, 0],
  [6, "long", 0, 1], [4, "square", 2, 1],
  [4, "square", 0, 2], [6, "long", 1, 2],
  [2, "round", 0, 3], [4, "square", 1, 3], [4, "round", 2, 3],
  [4, "square", 0, 4], [6, "long", 1, 4],
];

/** What a new restaurant begins with, so its first order can be taken straight away. */
export function createStarter(): Pick<Database, "menu" | "tables"> {
  const menu: MenuItem[] = (Object.keys(dishes) as Category[]).flatMap((category) =>
    dishes[category].map(([name, rupees, veg]) => ({ id: slug(name), name, category, price: rupees * 100, veg, soldOut: false })),
  );
  const tables: Table[] = layout.map(([seats, shape, x, y], index) => ({
    id: `table-${index + 1}`,
    number: index + 1,
    seats,
    shape,
    position: { x, y },
    orderId: null,
    reservation: null,
  }));
  return { menu, tables };
}
