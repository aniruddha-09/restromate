import { beforeAll, beforeEach, expect, test } from "vitest";
import { createTestDatabase } from "./test-database";

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let owner: string;
let asha: string;

type Member = { userId: string; name: string; role: string | null; joinCode: string | null; restaurantName: string };
const membership = async (user: string) =>
  (await db.as<{ m: Member | null }>(user, "select my_membership() as m"))[0].m;
const staff = async (user: string) => (await db.as<{ s: Member[] }>(user, "select list_staff() as s"))[0].s;
const open = (user: string, name = "Spice Route") => db.as(user, "select create_restaurant($1, 'Owner')", [name]);
const join = async (user: string, manager = owner, name = "Asha") =>
  db.as(user, "select join_restaurant($1, $2)", [(await membership(manager))?.joinCode, name]);
const setRole = (user: string, member: string, role: string | null) =>
  db.as(user, "select set_staff_role($1, $2)", [member, role]);

beforeAll(async () => {
  db = await createTestDatabase();
});

beforeEach(async () => {
  await db.pg.exec("truncate auth.users, restaurants cascade");
  owner = await db.addUser("owner@example.com");
  asha = await db.addUser("asha@example.com");
  await open(owner);
});

test("whoever opens a restaurant manages it", async () => {
  expect(await membership(owner)).toMatchObject({ role: "manager", restaurantName: "Spice Route" });
  expect(await membership(asha)).toBeNull();
});

test("a new person has no role until a manager gives one", async () => {
  await join(asha);
  expect(await membership(asha)).toMatchObject({ role: null, joinCode: null });
  await setRole(owner, asha, "waiter");
  expect(await membership(asha)).toMatchObject({ role: "waiter", joinCode: null });
});

test("staff cannot approve themselves or see the staff list", async () => {
  await join(asha);
  await expect(setRole(asha, asha, "manager")).rejects.toThrow("Only a manager");
  await setRole(owner, asha, "waiter");
  await expect(setRole(asha, asha, "manager")).rejects.toThrow("Only a manager");
  await expect(staff(asha)).rejects.toThrow("Only a manager");
  await expect(db.as(asha, "select replace_join_code()")).rejects.toThrow("Only a manager");
  await expect(db.as(asha, "select remove_staff($1)", [owner])).rejects.toThrow("Only a manager");
});

test("a manager cannot reach another restaurant", async () => {
  const rival = await db.addUser("rival@example.com");
  await open(rival, "Rival");
  await join(asha);
  await expect(setRole(rival, asha, "manager")).rejects.toThrow("no longer on your staff list");
  await db.as(rival, "select remove_staff($1)", [asha]).catch(() => {});
  expect((await staff(owner)).map((m) => m.name)).toEqual(["Owner", "Asha"]);
  expect((await staff(rival)).map((m) => m.name)).toEqual(["Owner"]);
});

test("the last manager cannot be removed or changed", async () => {
  await expect(setRole(owner, owner, "waiter")).rejects.toThrow("at least one manager");
  await expect(db.as(owner, "select remove_staff($1)", [owner])).rejects.toThrow("at least one manager");
  await join(asha);
  await setRole(owner, asha, "manager");
  await setRole(asha, owner, "waiter");
  expect((await membership(owner))?.role).toBe("waiter");
});

test("removing someone ends their access", async () => {
  await join(asha);
  await setRole(owner, asha, "cashier");
  await db.as(owner, "select remove_staff($1)", [asha]);
  expect(await membership(asha)).toBeNull();
});

test("a request can be withdrawn, but a job cannot", async () => {
  await join(asha);
  await db.as(asha, "select cancel_request()");
  expect(await membership(asha)).toBeNull();
  await join(asha);
  await setRole(owner, asha, "waiter");
  await db.as(asha, "select cancel_request()");
  expect((await membership(asha))?.role).toBe("waiter");
});

test("codes ignore case and spaces, and a replaced code stops working", async () => {
  const code = (await membership(owner))!.joinCode!;
  await db.as(asha, "select join_restaurant($1, 'Asha')", [` ${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`]);
  await db.as(owner, "select replace_join_code()");
  const late = await db.addUser("late@example.com");
  await expect(db.as(late, "select join_restaurant($1, 'Late')", [code])).rejects.toThrow("No restaurant has that code");
});

test("one person has one restaurant, and names are checked", async () => {
  await expect(open(owner)).rejects.toThrow("already belong");
  await expect(open(asha, "   ")).rejects.toThrow("1 to 60 characters");
  expect(await membership(asha)).toBeNull();
});

test("tables, helpers and functions are closed to everyone else", async () => {
  for (const sql of ["select * from members", "select * from restaurants", "update members set role = 'manager'", "select private.new_join_code()"]) {
    await expect(db.as(owner, sql)).rejects.toThrow("permission denied");
  }
  for (const call of ["my_membership()", "list_staff()", "create_restaurant('A', 'B')", "join_restaurant('A', 'B')", "cancel_request()", "replace_join_code()"]) {
    await expect(db.as(null, `select ${call}`)).rejects.toThrow("permission denied");
  }
});
