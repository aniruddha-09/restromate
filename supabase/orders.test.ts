import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { AccessLostError, RefusedError, type Catchup, type Repository, type Save } from "@/data/repository";
import { createStarter } from "@/data/starter";
import {
  adjustBill, addItem, freeTable, joinTables, openTable, recordPayment, requestBill, sendToKitchen, setItemStatus, setSoldOut,
} from "@/domain/actions";
import { calculateBill } from "@/domain/billing";
import { progressOf } from "@/domain/cart";
import { acceptOnlineOrder } from "@/domain/online";
import { placeTable, removeTable, saveDish, saveTable } from "@/domain/setup";
import { cancelTakeaway, startTakeaway } from "@/domain/takeaway";
import type { Database, Order } from "@/domain/types";
import { createAppStore } from "@/store/create-store";
import { createTestDatabase } from "./test-database";

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let ids: Record<"manager" | "waiter" | "kitchen" | "cashier" | "rival", string>;

beforeAll(async () => {
  db = await createTestDatabase();
});

beforeEach(async () => {
  await db.pg.exec("truncate auth.users, restaurants cascade");
  const add = (name: string) => db.addUser(`${name}@example.com`);
  ids = {
    manager: await add("manager"), waiter: await add("waiter"), kitchen: await add("kitchen"),
    cashier: await add("cashier"), rival: await add("rival"),
  };
  await db.as(ids.manager, "select create_restaurant('Spice Route', 'Manager')");
  await db.as(ids.rival, "select create_restaurant('Rival', 'Rival')");
  const [{ m }] = await db.as<{ m: { joinCode: string } }>(ids.manager, "select my_membership() as m");
  for (const role of ["waiter", "kitchen", "cashier"] as const) {
    await db.as(ids[role], "select join_restaurant($1, $2)", [m.joinCode, role]);
    await db.as(ids.manager, "select set_staff_role($1, $2)", [ids[role], role]);
  }
});

/** The same calls the browser makes, straight into Postgres. */
function repositoryFor(user: string) {
  const link = { up: true, loseNextAnswer: false, saves: 0 };
  const call = async <T>(sql: string, values: unknown[]): Promise<T> => {
    if (!link.up) throw new Error("offline");
    try {
      return (await db.as<{ v: T }>(user, sql, values))[0].v;
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      if (code === "P0002") throw new AccessLostError(message);
      if (code === "P0001") throw new RefusedError(message);
      throw error;
    }
  };
  const repository: Repository = {
    load: (since) => call<Catchup>("select load_changes($1) as v", [since]),
    async save(save: Save) {
      link.saves += 1;
      const revision = await call<number | null>("select save_changes($1, $2::jsonb, $3, $4) as v", [
        save.id, JSON.stringify(save.changes), save.numberFrom, save.numberTo,
      ]);
      if (link.loseNextAnswer) {
        link.loseNextAnswer = false;
        throw new Error("the answer was lost");
      }
      return revision;
    },
    subscribe(onChange) {
      check = () => onChange();
      return () => {};
    },
  };
  let check = () => {};
  return { repository, link, check: () => check() };
}

async function device(role: keyof typeof ids) {
  const { repository, link, check } = repositoryFor(ids[role]);
  const lost = vi.fn();
  const store = createAppStore(repository, {
    starter: role === "manager" || role === "rival" ? createStarter : undefined, onAccessLost: lost, retryAfter: 10,
  });
  store.getState().connect();
  await store.getState().load();
  const settled = () => vi.waitFor(() => expect(store.getState().unsaved).toBe(0), { timeout: 3_000 });
  await settled();
  return {
    store, link, lost, settled, check,
    db: () => store.getState().db!,
    notice: () => store.getState().notice?.text,
    do: (label: string, action: Parameters<ReturnType<typeof store.getState>["run"]>[1]) =>
      store.getState().run(label, action, { undoable: true }),
    /** Hears about what others did. */
    async hear(expected: (db: Database) => boolean) {
      check();
      await vi.waitFor(() => expect(expected(store.getState().db!)).toBe(true));
    },
  };
}

const orderAt = (d: Database, table: string): Order =>
  d.orders.find((o) => o.id === d.tables.find((t) => t.id === table)?.orderId)!;
const dish = (d: Database, table: string, menuItemId: string, quantity = 1) => ({ orderId: orderAt(d, table).id, menuItemId, quantity });

/** Seats table 1 and sends one butter naan. */
async function sendOne(waiter: Awaited<ReturnType<typeof device>>, table = "table-1") {
  waiter.do("Seat", (d, c) => openTable(d, table, 2, c));
  waiter.do("Add", (d, c) => addItem(d, dish(d, table, "butter-naan"), c));
  waiter.do("Send", (d, c) => sendToKitchen(d, orderAt(d, table).id, c));
  await waiter.settled();
}
const move = (d: Awaited<ReturnType<typeof device>>, status: "cooking" | "ready" | "served", table = "table-1") =>
  d.do(status, (x, c) => {
    const order = orderAt(x, table);
    return setItemStatus(x, { orderId: order.id, itemIds: order.items.map((i) => i.id), status }, c);
  });

describe("sharing", () => {
  test("a new restaurant starts with a menu and tables, and no orders", async () => {
    const manager = await device("manager");
    expect([manager.db().tables.length, manager.db().menu.length, manager.db().orders.length]).toEqual([12, 30, 0]);
    const waiter = await device("waiter");
    expect(waiter.db()).toEqual(manager.db());
  });

  test("one order passes through every role and ends paid", async () => {
    const manager = await device("manager");
    const [waiter, kitchen, cashier] = [await device("waiter"), await device("kitchen"), await device("cashier")];
    await sendOne(waiter);
    await kitchen.hear((d) => d.orders.length === 1);
    move(kitchen, "cooking");
    move(kitchen, "ready");
    await kitchen.settled();
    await waiter.hear((d) => orderAt(d, "table-1").items[0].status === "ready");
    move(waiter, "served");
    waiter.do("Bill", (d, c) => requestBill(d, orderAt(d, "table-1").id, c));
    await waiter.settled();
    await cashier.hear((d) => typeof orderAt(d, "table-1")?.billRequestedAt === "number");
    cashier.do("Pay", (d, c) => recordPayment(d, { orderId: orderAt(d, "table-1").id, method: "upi", amount: 6_300 }, c));
    await cashier.settled();
    await manager.hear((d) => d.orders[0]?.closed?.reason === "paid" && d.tables[0].orderId === null);
    expect(cashier.store.getState().undo).toHaveLength(0);
  });

  test("two waiters changing the same order both keep their work", async () => {
    await device("manager");
    const [a, b] = [await device("waiter"), await device("waiter")];
    a.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await a.settled();
    await b.hear((d) => d.orders.length === 1);
    a.do("Add", (d, c) => addItem(d, dish(d, "table-1", "butter-naan"), c));
    b.do("Add", (d, c) => addItem(d, dish(d, "table-1", "masala-chai"), c));
    await Promise.all([a.settled(), b.settled()]);
    await a.hear((d) => orderAt(d, "table-1").items.length === 2);
    await b.hear((d) => orderAt(d, "table-1").items.length === 2);
    expect(a.db()).toEqual(b.db());
  });

  test("two tables opened at the same moment get different order numbers", async () => {
    await device("manager");
    const [a, b] = [await device("waiter"), await device("waiter")];
    a.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    b.do("Seat", (d, c) => openTable(d, "table-2", 2, c));
    await Promise.all([a.settled(), b.settled()]);
    await a.hear((d) => d.orders.length === 2);
    expect(a.db().orders.map((o) => o.number).sort()).toEqual([1, 2]);
  });

  test("only one of two waiters gets a table, and the other is told", async () => {
    await device("manager");
    const [a, b] = [await device("waiter"), await device("waiter")];
    a.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    b.do("Seat", (d, c) => openTable(d, "table-1", 4, c));
    await Promise.all([a.settled(), b.settled()]);
    await a.hear((d) => d.orders.length === 1);
    expect([a.notice(), b.notice()].filter((n) => n?.includes("already has an order"))).toHaveLength(1);
  });

  test("changes made without a connection are saved when it returns", async () => {
    await device("manager");
    const waiter = await device("waiter");
    waiter.link.up = false;
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    waiter.do("Add", (d, c) => addItem(d, dish(d, "table-1", "butter-naan"), c));
    await vi.waitFor(() => expect(waiter.store.getState().offline).toBe(true));
    expect(orderAt(waiter.db(), "table-1").items).toHaveLength(1);
    waiter.link.up = true;
    await waiter.settled();
    expect(waiter.store.getState().offline).toBe(false);
    expect(orderAt((await device("cashier")).db(), "table-1").items).toHaveLength(1);
  });

  test("a payment is taken once, even when the answer is lost", async () => {
    await device("manager");
    const waiter = await device("waiter");
    await sendOne(waiter);
    const manager = await device("manager");
    for (const status of ["cooking", "ready", "served"] as const) move(manager, status);
    manager.do("Split", (d) => adjustBill(d, orderAt(d, "table-1").id, { tip: 100 }));
    await manager.settled();
    manager.link.loseNextAnswer = true;
    const before = manager.link.saves;
    manager.do("Part", (d, c) => recordPayment(d, { orderId: d.orders[0].id, method: "cash", amount: 1_000, cashReceived: 1_000 }, c));
    await manager.settled();
    expect(manager.link.saves).toBe(before + 2);
    expect((await device("cashier")).db().orders[0].payments).toHaveLength(1);
  });

  test("undo works across devices, and stops once someone has built on the change", async () => {
    await device("manager");
    const [waiter, kitchen] = [await device("waiter"), await device("kitchen")];
    kitchen.do("Sold out", (d) => setSoldOut(d, "masala-chai", true));
    await kitchen.settled();
    kitchen.store.getState().undoLast();
    await kitchen.settled();
    await waiter.hear((d) => !d.menu.find((m) => m.id === "masala-chai")!.soldOut);
    await sendOne(waiter);
    await kitchen.hear((d) => d.orders.length === 1);
    move(kitchen, "cooking");
    await kitchen.settled();
    await waiter.hear((d) => d.orders[0].items[0].status === "cooking");
    waiter.store.getState().undoLast();
    expect(waiter.notice()).toContain("has changed since");
  });

  test("joining tables and undoing it reaches everyone", async () => {
    await device("manager");
    const waiter = await device("waiter");
    await sendOne(waiter, "table-1");
    await sendOne(waiter, "table-2");
    waiter.do("Join", (d) => joinTables(d, "table-1", "table-2"));
    await waiter.settled();
    const cashier = await device("cashier");
    expect(cashier.db().orders).toHaveLength(1);
    waiter.store.getState().undoLast();
    await waiter.settled();
    await cashier.hear((d) => d.orders.length === 2);
  });

  test("losing access is reported", async () => {
    await device("manager");
    const waiter = await device("waiter");
    await db.as(ids.manager, "select remove_staff($1)", [ids.waiter]);
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await vi.waitFor(() => expect(waiter.lost).toHaveBeenCalled());
  });
});

describe("who may change what", () => {
  const refused = async (who: Awaited<ReturnType<typeof device>>, action: Parameters<typeof who.do>[1]) => {
    who.do("Try", action);
    await who.settled();
    expect(who.notice()).toContain("Your role cannot do this");
  };

  test("each role is kept to its own work", async () => {
    const manager = await device("manager");
    const waiter = await device("waiter");
    await sendOne(waiter);
    const [kitchen, cashier] = [await device("kitchen"), await device("cashier")];
    const first = (d: Database) => d.orders[0];
    const edit = (change: (o: Order) => Partial<Order>) => (d: Database) =>
      ({ ...d, orders: d.orders.map((o) => ({ ...o, ...change(o) }) as Order) });

    await refused(kitchen, (d) => adjustBill(d, first(d).id, { tip: 100 }));
    await refused(kitchen, edit((o) => ({ items: o.items.map((i) => ({ ...i, unitPrice: 1 })) })));
    await refused(kitchen, edit((o) => ({ items: o.items.map((i) => ({ ...i, status: "served" })) })));
    await refused(kitchen, (d, c) => openTable(d, "table-2", 2, c));
    await refused(waiter, (d) => adjustBill(d, first(d).id, { discount: { kind: "percent", basisPoints: 1_000 } }));
    await refused(waiter, (d) => ({ ...d, menu: d.menu.map((m) => ({ ...m, price: 1 })) }));
    await refused(waiter, edit(() => ({ closed: { reason: "paid", at: 1 } })));
    await refused(cashier, (d, c) => setItemStatus(d, { orderId: first(d).id, itemIds: [first(d).items[0].id], status: "cooking" }, c));
    await refused(cashier, (d) => setSoldOut(d, "masala-chai", true));
    await refused(cashier, (d, c) => openTable(d, "table-2", 2, c));
    expect((await device("manager")).db()).toEqual({ ...manager.db(), ...waiter.db() });
  });

  test("nobody can change a paid order or take back a payment", async () => {
    const manager = await device("manager");
    await sendOne(await device("waiter"));
    await manager.hear((d) => d.orders.length === 1);
    for (const status of ["cooking", "ready", "served"] as const) move(manager, status);
    manager.do("Part", (d, c) => recordPayment(d, { orderId: d.orders[0].id, method: "upi", amount: 300 }, c));
    await manager.settled();
    await refused(manager, (d) => ({ ...d, orders: d.orders.map((o) => ({ ...o, payments: [] })) }));
    manager.do("Rest", (d, c) => recordPayment(d, { orderId: d.orders[0].id, method: "upi", amount: 6_000 }, c));
    await manager.settled();
    expect(manager.db().orders[0].closed?.reason).toBe("paid");
    await refused(manager, (d) => ({ ...d, orders: d.orders.map((o) => ({ ...o, tip: 5 })) }));
    await refused(manager, (d) => ({ ...d, orders: [] }));
  });

  test("a waiter can free a table nobody ordered at", async () => {
    await device("manager");
    const waiter = await device("waiter");
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    waiter.do("Free", (d, c) => freeTable(d, orderAt(d, "table-1").id, c));
    await waiter.settled();
    expect(waiter.notice()).toBe("Free");
  });

  test("restaurants never see each other, and strangers see nothing", async () => {
    const [manager, rival] = [await device("manager"), await device("rival")];
    await sendOne(await device("waiter"));
    await rival.hear((d) => d.tables.length === 12);
    expect(rival.db().orders).toHaveLength(0);
    expect(manager.db().tables).toHaveLength(12);
    const pulses = await db.as(ids.rival, "select * from pulses");
    expect(pulses).toHaveLength(1);
    const outsider = await db.addUser("outsider@example.com");
    expect(await db.as(outsider, "select * from pulses")).toHaveLength(0);
    await expect(db.as(outsider, "select load_changes(0)")).rejects.toThrow("no longer have access");
    await expect(db.as(null, "select load_changes(0)")).rejects.toThrow("permission denied");
    for (const table of ["records", "saves"]) {
      await expect(db.as(ids.manager, `select * from ${table}`)).rejects.toThrow("permission denied");
    }
    await expect(db.as(ids.manager, "update pulses set revision = 9")).rejects.toThrow("permission denied");
  });

  test("orders closed over a day ago are left out of a fresh start", async () => {
    await device("manager");
    const waiter = await device("waiter");
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    waiter.do("Free", (d, c) => freeTable(d, orderAt(d, "table-1").id, { ...c, now: c.now - 2 * 86_400_000 }));
    await waiter.settled();
    expect((await device("cashier")).db().orders).toHaveLength(0);
  });

  test("setup belongs to the manager, and reaches everyone", async () => {
    const manager = await device("manager");
    const waiter = await device("waiter");
    const chai = { name: "Cutting Chai", category: "drinks", price: 2_000, veg: true } as const;
    await refused(waiter, (d, c) => saveDish(d, chai, c));
    await refused(waiter, (d) => removeTable(d, "table-3"));
    await refused(waiter, (d) => placeTable(d, "table-3", { x: 0, y: 7 }));
    manager.do("Dish", (d, c) => saveDish(d, chai, c));
    manager.do("Swap", (d) => placeTable(d, "table-1", { x: 1, y: 0 }));
    manager.do("Remove", (d) => removeTable(d, "table-3"));
    await manager.settled();
    await waiter.hear((d) => d.tables.length === 11 && d.menu.some((m) => m.name === "Cutting Chai"));
    expect(waiter.db().tables.find((t) => t.id === "table-2")!.position).toEqual({ x: 0, y: 0 });
    manager.store.getState().undoLast();
    await manager.settled();
    await waiter.hear((d) => d.tables.length === 12);
  });

  test("a table cannot be removed while a waiter is seating guests at it", async () => {
    const manager = await device("manager");
    const waiter = await device("waiter");
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await waiter.settled();
    manager.do("Remove", (d) => removeTable(d, "table-1"));
    await manager.settled();
    expect(manager.notice()).toContain("Table 1 is in use");
  });

  test("two managers cannot give two tables one number or one place", async () => {
    const [a, b] = [await device("manager"), await device("manager")];
    const add = (x: number, number: number) => (d: Database, c: Parameters<typeof saveTable>[2]) =>
      saveTable(d, { number, seats: 2, shape: "square", position: { x, y: 6 } }, c);
    a.do("Add", add(0, 20));
    b.do("Add", add(1, 20));
    await Promise.all([a.settled(), b.settled()]);
    a.do("Add", add(2, 21));
    b.do("Add", add(2, 22));
    await Promise.all([a.settled(), b.settled()]);
    expect((await device("cashier")).db().tables).toHaveLength(14);
  });

  test("only a manager can rename the restaurant", async () => {
    await db.as(ids.manager, "select rename_restaurant('  Saffron ')");
    const [{ m }] = await db.as<{ m: { restaurantName: string } }>(ids.waiter, "select my_membership() as m");
    expect(m.restaurantName).toBe("Saffron");
    await expect(db.as(ids.waiter, "select rename_restaurant('Mine')")).rejects.toThrow("Only a manager");
    await expect(db.as(ids.manager, "select rename_restaurant(' ')")).rejects.toThrow("1 to 60");
  });

  test("a cashier can run a takeaway order, and still not touch a table's food", async () => {
    await device("manager");
    const waiter = await device("waiter");
    await sendOne(waiter);
    const [cashier, kitchen] = [await device("cashier"), await device("kitchen")];
    const details = { customer: "Meena", phone: "", pickupAt: null };
    const mine = (d: Database) => d.orders.find((o) => o.type === "takeaway")!;
    cashier.do("Start", (d, c) => startTakeaway(d, details, c));
    cashier.do("Add", (d, c) => addItem(d, { orderId: mine(d).id, menuItemId: "butter-naan", quantity: 1 }, c));
    cashier.do("Send", (d, c) => sendToKitchen(d, mine(d).id, c));
    cashier.do("Pay", (d, c) => recordPayment(d, { orderId: mine(d).id, method: "upi", amount: 6_300 }, c));
    await cashier.settled();
    expect(cashier.notice()).toBe("Pay");
    await kitchen.hear((d) => mine(d)?.payments.length === 1);
    for (const status of ["cooking", "ready"] as const) {
      kitchen.do(status, (d, c) => setItemStatus(d, { orderId: mine(d).id, itemIds: [mine(d).items[0].id], status }, c));
    }
    await kitchen.settled();
    await waiter.hear((d) => mine(d)?.items[0].status === "ready");
    waiter.do("Picked up", (d, c) => setItemStatus(d, { orderId: mine(d).id, itemIds: [mine(d).items[0].id], status: "served" }, c));
    await waiter.settled();
    await cashier.hear((d) => mine(d).closed?.reason === "paid");

    await refused(cashier, (d) => ({ ...d, orders: d.orders.map((o) => ({ ...o, payments: [] })) }));
    await refused(cashier, (d, c) => addItem(d, dish(d, "table-1", "butter-naan"), c));
    // Calling a table's order a takeaway must not open it up.
    await refused(cashier, (d) => ({
      ...d,
      orders: d.orders.map((o) => (o.type === "dine-in" ? ({ ...o, type: "takeaway", customer: "x", phone: "", pickupAt: null } as Order) : o)),
    }));
    await refused(kitchen, (d, c) => startTakeaway(d, details, c));
    cashier.do("Start", (d, c) => startTakeaway(d, details, c));
    cashier.do("Cancel", (d, c) => cancelTakeaway(d, d.orders[d.orders.length - 1].id, c));
    await cashier.settled();
    expect(cashier.notice()).toBe("Cancel");
  });
});

describe("online ordering", () => {
  const phone = "98765 43210";
  const chai = (quantity = 2, note = "") => [{ menuItemId: "masala-chai", quantity, note }];
  const orderId = () => crypto.randomUUID();
  let code: string;
  let price: number;
  /** As a stranger who never signed in. */
  const place = (change: Partial<{ code: string; id: string; name: string; phone: string; items: unknown; total: number }> = {}) =>
    db.as(null, "select place_order($1, $2, $3, $4, $5::jsonb, $6)", [
      change.code ?? code, change.id ?? orderId(), change.name ?? " Zoya  K ", change.phone ?? phone,
      JSON.stringify(change.items ?? chai()), change.total ?? price * 2,
    ]);
  const track = async (id: string, at = code) =>
    (await db.as<{ t: { name: string; order: Order } | null }>(null, "select track_order($1, $2) as t", [at, id]))[0].t;

  beforeEach(async () => {
    const manager = await device("manager");
    price = manager.db().menu.find((m) => m.id === "masala-chai")!.price;
    await db.as(ids.manager, "select set_online_ordering(true)");
    code = (await db.as<{ m: { orderCode: string } }>(ids.manager, "select my_membership() as m"))[0].m.orderCode;
  });

  test("a customer's order reaches staff, is accepted, paid and picked up, and they can follow it", async () => {
    const manager = await device("manager");
    const id = orderId();
    await place({ id });
    expect(progressOf((await track(id))!.order)).toEqual({ state: "waiting" });
    await manager.hear((d) => d.orders.length === 1);
    expect(manager.db().orders[0]).toMatchObject({
      id, number: 1, type: "online", customer: "Zoya K", phone, fulfilment: "pickup",
      items: [{ name: "Masala Chai", unitPrice: price, quantity: 2, status: "draft" }],
    });
    // The till can answer it, and see it through.
    const cashier = await device("cashier");
    cashier.do("Accept", (d, c) => acceptOnlineOrder(d, id, 20, c));
    await cashier.settled();
    expect(progressOf((await track(id))!.order)).toMatchObject({ state: "accepted" });
    const itemIds = cashier.db().orders[0].items.map((i) => i.id);
    for (const status of ["cooking", "ready"] as const) cashier.do(status, (d, c) => setItemStatus(d, { orderId: id, itemIds, status }, c));
    await cashier.settled();
    expect(progressOf((await track(id))!.order)).toEqual({ state: "ready" });
    cashier.do("Pay", (d, c) => recordPayment(d, { orderId: id, method: "upi", amount: calculateBill(d.orders[0]).due }, c));
    cashier.do("Give", (d, c) => setItemStatus(d, { orderId: id, itemIds, status: "served" }, c));
    await cashier.settled();
    expect(progressOf((await track(id))!.order)).toEqual({ state: "done" });
  });

  test("a waiter can answer an order too, and the kitchen cannot", async () => {
    const id = orderId();
    await place({ id });
    const kitchen = await device("kitchen");
    kitchen.do("Accept", (d, c) => acceptOnlineOrder(d, id, 20, c));
    await kitchen.settled();
    expect(progressOf((await track(id))!.order)).toEqual({ state: "waiting" });
    const waiter = await device("waiter");
    waiter.do("Accept", (d, c) => acceptOnlineOrder(d, id, 20, c));
    await waiter.settled();
    expect(progressOf((await track(id))!.order)).toMatchObject({ state: "accepted" });
  });

  test("sending the same order again changes nothing", async () => {
    const id = orderId();
    await place({ id });
    await place({ id });
    expect((await device("manager")).db().orders).toHaveLength(1);
  });

  test("a waiter saving at the same time keeps both orders and both numbers", async () => {
    const waiter = await device("waiter");
    await place();
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await waiter.settled();
    await waiter.hear((d) => d.orders.length === 2);
    expect(waiter.db().orders.map((o) => o.number).sort()).toEqual([1, 2]);
  });

  test("the database decides prices, and refuses anything unfair or impossible", async () => {
    await expect(place({ total: 1 })).rejects.toThrow("price has just changed");
    await expect(place({ items: [{ menuItemId: "nope", quantity: 1 }] })).rejects.toThrow("left the menu");
    for (const quantity of [0, 21, -1, 1.5]) await expect(place({ items: chai(quantity) })).rejects.toThrow("between 1 and 20");
    for (const items of [[], {}, Array(31).fill(chai()[0])]) await expect(place({ items })).rejects.toThrow("between 1 and 30");
    await expect(place({ name: " " })).rejects.toThrow("your name");
    for (const bad of ["", "123", "call me now"]) await expect(place({ phone: bad })).rejects.toThrow("phone number");
    await expect(place({ code: "wrong" })).rejects.toThrow("no longer exists");
    const kitchen = await device("kitchen");
    kitchen.do("Out", (d) => setSoldOut(d, "masala-chai", true));
    await kitchen.settled();
    await expect(place()).rejects.toThrow("Masala Chai has just sold out");
    expect((await device("manager")).db().orders).toHaveLength(0);
  });

  test("ordering can be turned off, by a manager only", async () => {
    await expect(db.as(ids.waiter, "select set_online_ordering(false)")).rejects.toThrow("Only a manager");
    await db.as(ids.manager, "select set_online_ordering(false)");
    await expect(place()).rejects.toThrow("not taking online orders");
  });

  test("nobody can bury the restaurant in orders", async () => {
    for (let i = 0; i < 3; i++) await place();
    await expect(place({ phone: "+98765-43210" })).rejects.toThrow("3 orders waiting");
    for (let i = 0; i < 17; i++) await place({ phone: `90000000${10 + i}` });
    await expect(place({ phone: "9111111111" })).rejects.toThrow("many orders to answer");
  });

  test("strangers see the menu and their own order, and nothing else", async () => {
    const [{ m }] = await db.as<{ m: Record<string, unknown> }>(null, "select public_menu($1) as m", [code]);
    expect(Object.keys(m).sort()).toEqual(["gst", "menu", "name", "open"]);
    expect((await db.as<{ m: unknown }>(null, "select public_menu('wrong') as m"))[0].m).toBeNull();
    const waiter = await device("waiter");
    await sendOne(waiter);
    expect(await track(waiter.db().orders[0].id)).toBeNull();
    expect(await track(orderId())).toBeNull();
    const id = orderId();
    await place({ id });
    await db.as(ids.rival, "select set_online_ordering(true)");
    const [{ r }] = await db.as<{ r: { orderCode: string } }>(ids.rival, "select my_membership() as r");
    expect(await track(id, r.orderCode)).toBeNull();
    const [{ w }] = await db.as<{ w: { orderCode: null } }>(ids.waiter, "select my_membership() as w");
    expect(w.orderCode).toBeNull();
    await expect(db.as(null, "select set_online_ordering(true)")).rejects.toThrow("permission denied");
  });
});

describe("settings", () => {
  const set = (gst: number, warning = 10, late = 20, who = ids.manager) =>
    db.as(who, "select save_settings($1, $2, $3)", [gst, warning, late]);

  test("a new GST rate reaches every device, and only new orders use it", async () => {
    await device("manager");
    const waiter = await device("waiter");
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await waiter.settled();
    await set(1800, 5, 8);
    await waiter.hear((d) => d.settings.gst === 1800);
    expect(waiter.db().settings).toEqual({ gst: 1800, warningMinutes: 5, lateMinutes: 8 });
    waiter.do("Seat", (d, c) => openTable(d, "table-2", 2, c));
    await waiter.settled();
    expect(waiter.db().orders.map((o) => o.gst)).toEqual([500, 1800]);
    // The older order still works, at its own rate.
    waiter.do("Add", (d, c) => addItem(d, { orderId: d.orders[0].id, menuItemId: "masala-chai", quantity: 1 }, c));
    await waiter.settled();
    expect((await device("manager")).db().orders[0]).toMatchObject({ gst: 500, items: [{ quantity: 1 }] });
  });

  test("a device that has not heard yet still starts the order at the new rate", async () => {
    await device("manager");
    const waiter = await device("waiter");
    await set(1200);
    waiter.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await waiter.settled();
    expect(waiter.db().orders).toMatchObject([{ gst: 1200 }]);
  });

  test("a page from before the update is told to refresh, not left trying", async () => {
    await device("manager");
    const waiter = await device("waiter");
    const { gst, ...old } = openTable(waiter.db(), "table-1", 2, { now: 1, newId: () => "old" }).orders[0];
    expect(gst).toBe(500);
    const save = () => db.as<{ v: number | null }>(ids.waiter, "select save_changes($1, $2::jsonb, 1, 2) as v", [
      crypto.randomUUID(), JSON.stringify([{ kind: "order", id: "old", version: 0, data: old }]),
    ]);
    await set(1200);
    await expect(save()).rejects.toThrow("Refresh this page");
    await set(500);
    expect((await save())[0].v).not.toBeNull();
  });

  test("nobody can change the rate of an order", async () => {
    const manager = await device("manager");
    manager.do("Seat", (d, c) => openTable(d, "table-1", 2, c));
    await manager.settled();
    manager.do("Cheat", (d) => ({ ...d, orders: d.orders.map((o) => ({ ...o, gst: 0 })) }));
    await manager.settled();
    expect((await device("waiter")).db().orders[0].gst).toBe(500);
  });

  test("customers see the rate and their order keeps it", async () => {
    await device("manager");
    await db.as(ids.manager, "select set_online_ordering(true)");
    await set(0);
    const [{ m }] = await db.as<{ m: { orderCode: string } }>(ids.manager, "select my_membership() as m");
    const [{ shop }] = await db.as<{ shop: { gst: number; menu: { id: string; price: number }[] } }>(null, "select public_menu($1) as shop", [m.orderCode]);
    expect(shop.gst).toBe(0);
    const id = crypto.randomUUID();
    await db.as(null, "select place_order($1, $2, 'Zoya', '98765 43210', $3::jsonb, $4)", [
      m.orderCode, id, JSON.stringify([{ menuItemId: shop.menu[0].id, quantity: 1, note: "" }]), shop.menu[0].price,
    ]);
    await set(500);
    const [{ t }] = await db.as<{ t: { order: Order } }>(null, "select track_order($1, $2) as t", [m.orderCode, id]);
    expect(t.order.gst).toBe(0);
  });

  test("only a manager can change them, within sensible limits", async () => {
    await expect(set(500, 10, 20, ids.cashier)).rejects.toThrow("Only a manager");
    await expect(db.as(null, "select save_settings(500, 10, 20)")).rejects.toThrow("permission denied");
    for (const gst of [-50, 4050, 525]) await expect(set(gst)).rejects.toThrow("between 0% and 40%");
    for (const [warning, late] of [[0, 20], [20, 20], [30, 20], [10, 181]]) await expect(set(500, warning, late)).rejects.toThrow("longer than the warning");
  });
});
