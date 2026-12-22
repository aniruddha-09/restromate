import { expect, it } from "vitest";
import { createSample } from "@/data/sample";
import { checkCart, priceCart, setQuantity, type CartLine } from "./cart";

const { menu } = createSample(1_800_000_000_000);
const naan = menu.find((d) => d.name === "Butter Naan")!;
const fish = menu.find((d) => d.soldOut)!;

it("adds, changes and removes dishes, and stops at 20 of one", () => {
  let cart = setQuantity([], naan, 1);
  cart = setQuantity(cart.map((l) => ({ ...l, note: "Crisp" })), naan, 3);
  expect(cart).toEqual([{ menuItemId: naan.id, name: naan.name, quantity: 3, note: "Crisp" }]);
  expect(setQuantity(cart, naan, 99)[0].quantity).toBe(20);
  expect(setQuantity(cart, naan, 0)).toEqual([]);
});

it("sets aside dishes that sold out or left the menu", () => {
  const cart: CartLine[] = [naan, fish, { ...naan, id: "gone", name: "Old dish" }].flatMap((d) => setQuantity([], d, 1));
  const { lines, gone } = checkCart(cart, menu);
  expect(lines.map((l) => l.name)).toEqual(["Butter Naan"]);
  expect(gone.map((l) => l.name)).toEqual([fish.name, "Old dish"]);
});

it("prices the cart with tax, like the bill it will become", () => {
  const bill = priceCart(setQuantity([], naan, 2), menu);
  expect(bill.subtotal).toBe(naan.price * 2);
  expect(bill.total).toBe(Math.round(naan.price * 2 * 1.05));
});
