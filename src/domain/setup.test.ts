import { beforeEach, describe, expect, it } from "vitest";
import { createSample } from "@/data/sample";
import * as act from "./actions";
import { orderTitle } from "./describe";
import * as setup from "./setup";
import type { Database } from "./types";
import { applyUndo, createUndo } from "./undo";

const now = 1_800_000_000_000;
let id = 0;
const ctx: act.Context = { now, newId: () => `new-${++id}` };
let db: Database;
const table = (d: Database, number: number) => d.tables.find((t) => t.number === number)!;
const dish = (d: Database, name: string) => d.menu.find((m) => m.name === name)!;
const at = (d: Database, number: number) => Object.values(table(d, number).position).join();
const paneer = { name: "Paneer 65", category: "starters", price: 24_000, veg: true } as const;

beforeEach(() => {
  db = createSample(now);
});

describe("the menu", () => {
  it("adds a dish and keeps sold out when editing one", () => {
    const added = setup.saveDish(db, { ...paneer, name: "  Paneer   65 " }, ctx);
    expect(dish(added, "Paneer 65")).toMatchObject({ price: 24_000, soldOut: false });
    const fish = dish(db, "Amritsari Fish");
    const edited = setup.saveDish(db, { ...fish, price: 1_00 }, ctx);
    expect(dish(edited, "Amritsari Fish")).toEqual({ ...fish, price: 100, soldOut: true });
  });

  it("refuses bad names, repeated names and bad prices", () => {
    const save = (change: object) => () => setup.saveDish(db, { ...paneer, ...change }, ctx);
    expect(save({ name: "  " })).toThrow("1 to 60");
    expect(save({ name: "butter naan" })).toThrow("already on the menu");
    for (const price of [0, -5, 10.5, NaN, 10_000_001]) expect(save({ price })).toThrow("price");
    expect(save({ id: "gone" })).toThrow("no longer on the menu");
  });

  it("never changes food already ordered, and charges the new price for more of it", () => {
    let d = act.openTable(db, "table-1", 2, ctx);
    const orderId = table(d, 1).orderId!;
    const add = (x: Database) => act.addItem(x, { orderId, menuItemId: "butter-naan", quantity: 1 }, ctx);
    d = add(d);
    const old = dish(d, "Butter Naan").price;
    d = add(add(setup.saveDish(d, { ...dish(d, "Butter Naan"), price: old + 500 }, ctx)));
    expect(d.orders.find((o) => o.id === orderId)!.items.map((i) => [i.quantity, i.unitPrice])).toEqual([[1, old], [2, old + 500]]);
  });

  it("stops an unsent dish reaching the kitchen once it is removed", () => {
    let d = act.openTable(db, "table-1", 2, ctx);
    const orderId = table(d, 1).orderId!;
    d = act.addItem(d, { orderId, menuItemId: "butter-naan", quantity: 1 }, ctx);
    d = setup.removeDish(d, "butter-naan");
    expect(() => act.sendToKitchen(d, orderId, ctx)).toThrow("no longer on the menu");
  });
});

describe("tables", () => {
  const save = (change: object, d = db) =>
    setup.saveTable(d, { number: 13, seats: 4, shape: "square", position: { x: 0, y: 5 }, ...change }, ctx);

  it("adds a table, and lets a long one reach back from the last place", () => {
    expect(at(save({}), 13)).toBe("0,5");
    expect(at(save({ shape: "long", position: { x: 2, y: 5 } }), 13)).toBe("1,5");
  });

  it("refuses repeated numbers, taken places and bad values", () => {
    expect(() => save({ number: 5 })).toThrow("already a table 5");
    expect(() => save({ position: { x: 0, y: 0 } })).toThrow("already stands here");
    expect(() => save({ id: "table-1", number: 1, shape: "long" })).toThrow("side by side");
    for (const number of [0, 1.5, NaN, 1_000]) expect(() => save({ number })).toThrow("between 1 and 999");
    expect(() => save({ seats: 0 })).toThrow("1 to 30");
  });

  it("protects tables in use", () => {
    const busy = db.tables.find((t) => t.orderId)!;
    expect(() => setup.removeTable(db, busy.id)).toThrow("in use");
    expect(() => setup.saveTable(db, { ...busy, number: 40 }, ctx)).toThrow("in use");
    expect(table(setup.saveTable(db, { ...busy, seats: 9 }, ctx), busy.number)).toMatchObject({ seats: 9, orderId: busy.orderId });
  });

  it("swaps tables, and two small ones make way for a long one", () => {
    const swapped = setup.placeTable(db, "table-1", { x: 1, y: 0 });
    expect([at(swapped, 1), at(swapped, 2)]).toEqual(["1,0", "0,0"]);
    const long = setup.placeTable(db, "table-4", { x: 0, y: 0 });
    expect([at(long, 4), at(long, 1), at(long, 2)]).toEqual(["0,0", "0,1", "1,1"]);
  });

  it("never lets two tables overlap, wherever any table is put", () => {
    for (const t of db.tables) {
      for (let y = 0; y < 6; y++) for (let x = 0; x < 3; x++) {
        const d = setup.placeTable(db, t.id, { x, y });
        expect(() => setup.checkTables(d)).not.toThrow();
        expect(d.tables).toHaveLength(db.tables.length);
      }
    }
    expect(() => setup.placeTable(db, "table-1", { x: 0, y: 99 })).toThrow("no place");
  });

  it("keeps old bills on their old table number", () => {
    let d = act.openTable(db, "table-1", 2, ctx);
    const orderId = table(d, 1).orderId!;
    d = setup.removeTable(act.freeTable(d, orderId, ctx), "table-1");
    expect(orderTitle(d.orders.find((o) => o.id === orderId)!, d.tables)).toBe("Table 1");
  });

  it("notices when an undo would put a table on top of another", () => {
    const removed = setup.removeTable(db, "table-1");
    const undo = createUndo("x", db, removed);
    const later = setup.placeTable(removed, "table-2", { x: 0, y: 0 });
    expect(() => setup.checkTables(applyUndo(later, undo)!)).toThrow("same place");
  });
});
