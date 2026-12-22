import type { CartLine } from "@/domain/cart";
import type { Id } from "@/domain/types";

const LAST_ORDER_LASTS = 6 * 60 * 60_000;

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing can refuse this. Ordering still works, it just forgets on refresh.
  }
}

/** So a refresh does not empty the order someone is putting together. */
export const loadCart = (code: string): CartLine[] => read<CartLine[]>(() => sessionStorage, `cart:${code}`) ?? [];
export const saveCart = (code: string, cart: CartLine[]) => write(() => sessionStorage, `cart:${code}`, cart);

/** So someone who closed the page can find their order again. */
export function loadLastOrder(code: string): Id | null {
  const last = read<{ id: Id; at: number }>(() => localStorage, `order:${code}`);
  return last && Date.now() - last.at < LAST_ORDER_LASTS ? last.id : null;
}
export const saveLastOrder = (code: string, id: Id) => write(() => localStorage, `order:${code}`, { id, at: Date.now() });
