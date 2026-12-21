import { createStore } from "zustand/vanilla";
import type { Repository } from "@/data/repository";
import { createSeed } from "@/data/seed";
import { RuleError, type Context } from "@/domain/actions";
import type { Database } from "@/domain/types";
import { applyUndo, createUndo, type UndoEntry } from "@/domain/undo";

export interface Notice {
  id: number;
  text: string;
  tone: "info" | "problem";
  canUndo: boolean;
}

export interface AppState {
  status: "loading" | "ready" | "error";
  db: Database | null;
  undo: UndoEntry[];
  notice: Notice | null;
  load(): Promise<void>;
  /**
   * Runs one domain action. Returns false, with a notice for staff, if a rule stops it.
   * Quiet actions show no notice when they succeed, for changes already visible on screen.
   */
  run(label: string, action: (db: Database, ctx: Context) => Database, options?: { undoable?: boolean; quiet?: boolean }): boolean;
  undoLast(): void;
  reset(): void;
  dismissNotice(): void;
}

const UNDO_LIMIT = 20;

// crypto.randomUUID is missing on plain http, such as a phone opening the laptop's address.
function newId(): string {
  const part = () => Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${part()}${part()}`;
}

export function createAppStore(repository: Repository) {
  let noticeId = 0;
  let saving = Promise.resolve();

  return createStore<AppState>()((set, get) => {
    const notice = (text: string, tone: Notice["tone"], canUndo = false): Notice => ({
      id: ++noticeId,
      text,
      tone,
      canUndo,
    });
    // Saves run one after another so an older one can never overwrite a newer one.
    const save = (db: Database) => {
      saving = saving
        .then(() => repository.save(db))
        .catch(() => {
          set({
            notice: notice("This change is not saved. Your browser storage may be full or blocked.", "problem"),
          });
        });
    };

    return {
      status: "loading",
      db: null,
      undo: [],
      notice: null,

      async load() {
        try {
          const saved = await repository.load();
          const db = saved ?? createSeed(Date.now());
          set({ db, status: "ready" });
          if (!saved) save(db);
        } catch {
          set({ status: "error" });
        }
      },

      run(label, action, { undoable = false, quiet = false } = {}) {
        const { db, undo } = get();
        if (!db) return false;
        try {
          const next = action(db, { now: Date.now(), newId });
          set({
            db: next,
            undo: undoable ? [...undo, createUndo(label, db, next)].slice(-UNDO_LIMIT) : undo,
            notice: quiet ? null : notice(label, "info", undoable),
          });
          save(next);
          return true;
        } catch (error) {
          if (!(error instanceof RuleError)) throw error;
          set({ notice: notice(error.message, "problem") });
          return false;
        }
      },

      undoLast() {
        const { db, undo } = get();
        const entry = undo.at(-1);
        if (!db || !entry) return;
        const next = applyUndo(db, entry);
        const rest = undo.slice(0, -1);
        if (!next) {
          set({ undo: rest, notice: notice("This has changed since, so it cannot be undone.", "problem") });
          return;
        }
        set({ db: next, undo: rest, notice: notice(`Undone: ${entry.label}`, "info") });
        save(next);
      },

      reset() {
        const db = createSeed(Date.now());
        set({ db, status: "ready", undo: [], notice: notice("Demo reset", "info") });
        save(db);
      },

      dismissNotice() {
        set({ notice: null });
      },
    };
  });
}
