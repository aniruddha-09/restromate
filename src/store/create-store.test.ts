import { describe, expect, it, vi } from "vitest";
import type { Repository } from "@/data/repository";
import { setSoldOut, RuleError } from "@/domain/actions";
import type { Database } from "@/domain/types";
import { createAppStore } from "./create-store";

function memory(initial: Database | null = null) {
  const saved: Database[] = initial ? [initial] : [];
  const repository: Repository = {
    load: async () => saved.at(-1) ?? null,
    save: async (db) => void saved.push(db),
  };
  return { repository, saved };
}
const soldOut = (db: Database | null) => db!.menu.filter((m) => m.soldOut).length;

describe("store", () => {
  it("starts with sample data and keeps changes after a reload", async () => {
    const { repository, saved } = memory();
    const store = createAppStore(repository);
    await store.getState().load();
    store.getState().run("Sold out", (db) => setSoldOut(db, "butter-naan", true), { undoable: true });
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const reopened = createAppStore(repository);
    await reopened.getState().load();
    expect(soldOut(reopened.getState().db)).toBe(2);
    store.getState().undoLast();
    expect(soldOut(store.getState().db)).toBe(1);
  });

  it("explains a broken rule and changes nothing", async () => {
    const store = createAppStore(memory().repository);
    await store.getState().load();
    const before = store.getState().db;
    expect(store.getState().run("x", () => { throw new RuleError("Not allowed"); })).toBe(false);
    expect(store.getState().db).toBe(before);
    expect(store.getState().notice).toMatchObject({ text: "Not allowed", tone: "problem" });
  });

  it("shows an error when saved data is damaged, and recovers on reset", async () => {
    const store = createAppStore({ load: () => Promise.reject(new Error("bad")), save: async () => {} });
    await store.getState().load();
    expect(store.getState().status).toBe("error");
    store.getState().reset();
    expect(store.getState().status).toBe("ready");
  });

  it("warns when a change cannot be saved", async () => {
    const store = createAppStore({ load: async () => null, save: () => Promise.reject(new Error("full")) });
    await store.getState().load();
    await vi.waitFor(() => expect(store.getState().notice?.tone).toBe("problem"));
  });
});
