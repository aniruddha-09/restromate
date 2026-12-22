import { expect, it, vi } from "vitest";
import type { Catchup, Repository } from "@/data/repository";
import { createSample } from "@/data/sample";
import { setSoldOut, RuleError } from "@/domain/actions";
import { createAppStore } from "./create-store";

// Saving, clashes and lost connections are tested against real database rules in supabase/orders.test.ts.
function sample(): Catchup {
  const { menu, tables, orders, nextOrderNumber } = createSample(Date.now());
  const rows = { menu, table: tables, order: orders };
  return {
    revision: 1,
    nextOrderNumber,
    records: (["menu", "table", "order"] as const).flatMap((kind) => rows[kind].map((data) => ({ kind, id: data.id, data, version: 1 }))),
  };
}
const repository = (changes: Partial<Repository> = {}): Repository => ({
  load: async () => sample(), save: async () => 2, subscribe: () => () => {}, ...changes,
});

it("explains a broken rule and changes nothing", async () => {
  const store = createAppStore(repository());
  await store.getState().load();
  const before = store.getState().db;
  expect(store.getState().run("x", () => { throw new RuleError("Not allowed"); })).toBe(false);
  expect(store.getState().db).toBe(before);
  expect(store.getState().notice).toMatchObject({ text: "Not allowed", tone: "problem" });
});

it("shows a change at once, before the server answers", async () => {
  let answer: (revision: number) => void = () => {};
  const store = createAppStore(repository({ save: () => new Promise((done) => (answer = done)) }));
  await store.getState().load();
  store.getState().run("Sold out", (db) => setSoldOut(db, "butter-naan", true));
  expect(store.getState().db!.menu.filter((m) => m.soldOut)).toHaveLength(2);
  expect(store.getState().unsaved).toBe(1);
  answer(2);
  await vi.waitFor(() => expect(store.getState().unsaved).toBe(0));
  expect(store.getState().db!.menu.filter((m) => m.soldOut)).toHaveLength(2);
});

it("reports a failed start, and recovers", async () => {
  let up = false;
  const store = createAppStore(repository({ load: async () => (up ? sample() : Promise.reject(new Error("down"))) }));
  await store.getState().load();
  expect(store.getState().status).toBe("error");
  up = true;
  await store.getState().load();
  expect(store.getState().status).toBe("ready");
});
