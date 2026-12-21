import type { receiveOnlineOrder } from "@/domain/online";
import type { MenuItem } from "@/domain/types";

const customers = ["Zoya", "Kabir", "Ananya", "Dev", "Fatima", "Joseph", "Tara", "Vikram"];
const notes = ["", "", "", "Less spicy", "No onion"];

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** Makes up a believable online order. Only for the demo button. */
export function sampleOnlineOrder(menu: readonly MenuItem[]): Parameters<typeof receiveOnlineOrder>[1] {
  const available = menu.filter((d) => !d.soldOut);
  const dishes = new Map<string, MenuItem>();
  const count = Math.min(available.length, 1 + Math.floor(Math.random() * 3));
  while (dishes.size < count) {
    const dish = pick(available);
    dishes.set(dish.id, dish);
  }
  return {
    customer: pick(customers),
    fulfilment: pick(["pickup", "delivery"] as const),
    items: [...dishes.keys()].map((menuItemId) => ({
      menuItemId,
      quantity: 1 + Math.floor(Math.random() * 2),
      note: pick(notes),
    })),
  };
}
