import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { dishTotals, kitchenTickets, listTitles } from "./kitchen";
import type { Database } from "./types";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;
const get = (d: Database, number: number) => d.orders.find((o) => o.number === number)!;

beforeEach(() => {
  db = createSample(now);
});

describe("kitchenTickets", () => {
  it("shows unfinished food only, oldest first", () => {
    expect(kitchenTickets(db).map((t) => t.title)).toEqual(["Table 5", "Meera", "Table 2", "Table 9", "Arjun"]);
  });
  it("gives a later round its own ticket with only the new items", () => {
    const orderId = get(db, 38).id;
    let d = act.addItem(db, { orderId, menuItemId: "gulab-jamun", quantity: 4 }, ctx);
    expect(kitchenTickets(d)).toHaveLength(5);
    d = act.sendToKitchen(d, orderId, ctx);
    const ticket = kitchenTickets(d).find((t) => t.title === "Table 10")!;
    expect(ticket).toMatchObject({ status: "new", round: { number: 2 } });
    expect(ticket.items.map((i) => i.name)).toEqual(["Gulab Jamun"]);
  });
  it("keeps a ticket until its last item is ready", () => {
    const { id: orderId, items } = get(db, 45);
    const ready = (d: Database, itemId: string) => act.setItemStatus(d, { orderId, itemIds: [itemId], status: "ready" }, ctx);
    const half = ready(db, items[0].id);
    expect(kitchenTickets(half).some((t) => t.title === "Table 9")).toBe(true);
    expect(kitchenTickets(ready(half, items[1].id)).some((t) => t.title === "Table 9")).toBe(false);
  });
  it("hides online orders nobody has accepted", () => {
    const d = {
      ...db,
      orders: db.orders.map((o) => (o.type === "online" ? { ...o, acceptance: { state: "pending" as const } } : o)),
    };
    expect(kitchenTickets(d).some((t) => t.title === "Meera")).toBe(false);
  });
});

describe("dishTotals", () => {
  it("adds the same dish across tables, biggest batch first", () => {
    const [naan, dosa] = dishTotals(kitchenTickets(db));
    expect(naan).toMatchObject({ name: "Butter Naan", quantity: 6, titles: ["Table 5", "Table 2", "Table 9"] });
    expect(dosa).toMatchObject({ name: "Masala Dosa", quantity: 3 });
  });
  it("keeps notes visible and drops finished portions", () => {
    const kadai = (d: Database) => dishTotals(kitchenTickets(d)).find((t) => t.name === "Kadai Paneer");
    expect(kadai(db)?.notes).toEqual(["1 no onion"]);
    const { id: orderId, items } = get(db, 44);
    const d = act.setItemStatus(db, { orderId, itemIds: [items[1].id], status: "ready" }, ctx);
    expect(kadai(d)).toBeUndefined();
  });
  it("lists who it is for", () => {
    expect(listTitles(["Table 5", "Meera", "Table 2 + 4"])).toBe("Tables 5, 2 + 4, Meera");
    expect(listTitles(["Arjun"])).toBe("Arjun");
  });
});
