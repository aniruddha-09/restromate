import { describe, expect, it, vi } from "vitest";
import type { Repository } from "@/data/repository";
import { setSoldOut, RuleError } from "@/domain/actions";
import type { Database } from "@/domain/types";
import { createAppStore } from "./create-store";

function memory(initial: Database | null = null) {
  const saved: Database[] = initial ? [initial] : [];
  const listeners = new Set<() => void>();
  const repository: Repository = {
    load: async () => saved.at(-1) ?? null,
    save: async (db) => {
      // Copied, as real storage does, so tabs never share objects.
      saved.push(structuredClone(db));
      listeners.forEach((l) => l());
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
  return { repository, saved };
}
const never = () => () => {};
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
    const store = createAppStore({ load: () => Promise.reject(new Error("bad")), save: async () => {}, subscribe: never });
    await store.getState().load();
    expect(store.getState().status).toBe("error");
    store.getState().reset();
    expect(store.getState().status).toBe("ready");
  });

  it("warns when a change cannot be saved", async () => {
    const store = createAppStore({ load: async () => null, save: () => Promise.reject(new Error("full")), subscribe: never });
    await store.getState().load();
    await vi.waitFor(() => expect(store.getState().notice?.tone).toBe("problem"));
  });

  it("shows another tab's change, and keeps this tab's own", async () => {
    const { repository } = memory();
    const [a, b] = [createAppStore(repository), createAppStore(repository)];
    await a.getState().load();
    await b.getState().load();
    a.getState().connect();
    const stop = b.getState().connect();
    const mark = (store: typeof a, dish: string) =>
      store.getState().run(dish, (db) => setSoldOut(db, dish, true), { undoable: true });

    mark(a, "butter-naan");
    await vi.waitFor(() => expect(soldOut(b.getState().db)).toBe(2));
    mark(b, "masala-chai");
    await vi.waitFor(() => expect(soldOut(a.getState().db)).toBe(3));
    // Undo in one tab leaves the other tab's later change alone.
    a.getState().undoLast();
    await vi.waitFor(() => expect(soldOut(b.getState().db)).toBe(2));
    expect(b.getState().db!.menu.find((m) => m.id === "masala-chai")!.soldOut).toBe(true);

    stop();
    mark(a, "jeera-rice");
    await new Promise((done) => setTimeout(done, 20));
    expect(soldOut(b.getState().db)).toBe(2);
  });
});
