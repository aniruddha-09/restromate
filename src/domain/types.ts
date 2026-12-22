import type { Settings } from "./settings";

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

/** For each person, how many of each item (by item id) they are paying for. */
export type ItemShare = Record<Id, number>;

export type Split = { kind: "equal"; people: number } | { kind: "items"; shares: ItemShare[] };

export interface Payment {
  id: Id;
  method: "cash" | "card" | "upi";
  amount: Paise;
  /** Change due is cashReceived minus amount. */
  cashReceived: Paise | null;
  paidAt: Time;
  /** On a split bill, whose share this was, counting from 0. */
  person?: number;
}

export type Acceptance =
  | { state: "pending" }
  | { state: "accepted"; prepMinutes: number }
  | { state: "rejected"; reason: string };

export type OrderSource =
  | { type: "dine-in"; tableIds: Id[]; guests: number }
  | { type: "takeaway"; customer: string; phone: string; pickupAt: Time | null }
  | {
      type: "online";
      customer: string;
      phone: string;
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
  /** The rate when it was started, so a later change never alters its bill. Missing means 5%. */
  gst?: number;
  /** Missing means one person pays the whole bill. */
  split?: Split;
  payments: Payment[];
  createdAt: Time;
  billRequestedAt: Time | null;
  /** Tables is their numbers at the time, such as "5 + 9". */
  closed: { reason: "paid" | "cancelled"; at: Time; tables?: string } | null;
}

export type Order = OrderBase & OrderSource;

export interface Database {
  version: 1;
  menu: MenuItem[];
  tables: Table[];
  orders: Order[];
  nextOrderNumber: number;
  settings: Settings;
}
