/** Whole paise only: ₹249.50 is 24950. */
export type Paise = number;
export type Id = string;
/** Epoch milliseconds. */
export type Time = number;

export const categories = ["starters", "mains", "breads", "rice", "drinks"] as const;
export type Category = (typeof categories)[number];

export interface MenuItem {
  id: Id;
  name: string;
  category: Category;
  price: Paise;
  veg: boolean;
  soldOut: boolean;
}

export interface Table {
  id: Id;
  number: number;
  seats: number;
  shape: "round" | "square" | "long";
  position: { x: number; y: number };
  /** Merged tables share one order. */
  orderId: Id | null;
  reservation: { name: string; guests: number; at: Time } | null;
}

export type ItemStatus = "draft" | "new" | "cooking" | "ready" | "served" | "cancelled";

export interface OrderItem {
  id: Id;
  menuItemId: Id;
  /** Name and price are copied so menu edits never change an old bill. */
  name: string;
  unitPrice: Paise;
  quantity: number;
  note: string;
  status: ItemStatus;
  /** Null until the item is sent to the kitchen. */
  roundId: Id | null;
}

export interface Round {
  id: Id;
  number: number;
  sentAt: Time;
}

export type Discount =
  | { kind: "percent"; basisPoints: number }
  | { kind: "amount"; amount: Paise };

export interface Payment {
  id: Id;
  method: "cash" | "card" | "upi";
  amount: Paise;
  /** Change due is cashReceived minus amount. */
  cashReceived: Paise | null;
  paidAt: Time;
}

export type Acceptance =
  | { state: "pending" }
  | { state: "accepted"; prepMinutes: number }
  | { state: "rejected"; reason: string };

export type OrderSource =
  | { type: "dine-in"; tableIds: Id[]; guests: number }
  | { type: "takeaway"; customer: string }
  | {
      type: "online";
      customer: string;
      fulfilment: "pickup" | "delivery";
      acceptance: Acceptance;
    };

export interface OrderBase {
  id: Id;
  number: number;
  items: OrderItem[];
  rounds: Round[];
  discount: Discount | null;
  tip: Paise;
  payments: Payment[];
  createdAt: Time;
  billRequestedAt: Time | null;
  closed: { reason: "paid" | "cancelled"; at: Time } | null;
}

export type Order = OrderBase & OrderSource;

export interface Database {
  version: 1;
  menu: MenuItem[];
  tables: Table[];
  orders: Order[];
  nextOrderNumber: number;
}
