import type { Id, MenuItem, Order, Paise } from "@/domain/types";
import { call } from "./accounts";

export interface PublicMenu {
  name: string;
  open: boolean;
  gst?: number;
  menu: MenuItem[];
}

export interface NewOnlineOrder {
  /** Made once per order. Sending it again after a lost answer orders nothing twice. */
  id: Id;
  customer: string;
  phone: string;
  items: { menuItemId: Id; quantity: number; note: string }[];
  /** What the customer saw. The database refuses the order if prices have changed. */
  subtotal: Paise;
}

/** What a customer can do without signing in. */
export const ordering = {
  menu: (code: string) => call<PublicMenu | null>("public_menu", { code }),
  place: (code: string, order: NewOnlineOrder) =>
    call<void>("place_order", {
      code, order_id: order.id, customer: order.customer, phone: order.phone, items: order.items, expected_subtotal: order.subtotal,
    }),
  track: (code: string, orderId: Id) => call<{ name: string; order: Order } | null>("track_order", { code, order_id: orderId }),
};
