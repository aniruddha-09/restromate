import { createStore } from "zustand/vanilla";
import { AccessLostError, RefusedError, type Repository } from "@/data/repository";
import { RuleError, type Context } from "@/domain/actions";
import { checkTables } from "@/domain/setup";
import type { Database } from "@/domain/types";
import { applyUndo, createUndo, type UndoEntry } from "@/domain/undo";
import { accepted, catchUp, changesTo, emptyCopy, type SharedCopy } from "./shared-copy";

export interface Notice {
  id: number;
  text: string;
  tone: "info" | "problem";
  canUndo: boolean;
}

type Action = (db: Database, ctx: Context) => Database;

export interface AppState {
  status: "loading" | "ready" | "error";
  /** What staff see: the server's copy with this device's unsent changes on top. */
  db: Database | null;
  /** The server cannot be reached. Changes wait on this device. */
  offline: boolean;
  /** Changes not saved on the server yet. */
  unsaved: number;
  undo: UndoEntry[];
  notice: Notice | null;
  load(): Promise<void>;
  /** Picks up changes from other devices until the returned function is called. */
  connect(): () => void;
  /**
   * Runs one domain action. Returns false, with a notice for staff, if a rule stops it.
   * Quiet actions show no notice when they succeed, for changes already visible on screen.
   */
  run(label: string, action: Action, options?: { undoable?: boolean; quiet?: boolean }): boolean;
  undoLast(): void;
  dismissNotice(): void;
}

interface Options {
  /** Fills an empty restaurant. Left out for staff who may not do that. */
  starter?: () => Pick<Database, "menu" | "tables">;
  onAccessLost?: () => void;
  retryAfter?: number;
}

/** An action already shown on screen and still to be saved. It can be run again on newer data. */
interface Job {
  saveId: string;
  label: string;
  apply: (db: Database) => Database;
}

const UNDO_LIMIT = 20;

// crypto.randomUUID is missing on plain http, such as a phone opening the laptop's address.
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function createJob(label: string, action: Action): Job {
  const now = Date.now();
  const ids: string[] = [];
  return {
    saveId: newId(),
    label,
    // The same time and ids on every run, so trying again gives the same order.
    apply(db) {
      let used = 0;
      return action(db, { now, newId: () => (ids[used++] ??= newId()) });
    },
  };
}

const justPaid = (before: Database, after: Database) =>
  after.orders.some((o) => o.closed?.reason === "paid" && !before.orders.find((b) => b.id === o.id)?.closed);

export function createAppStore(repository: Repository, { starter, onAccessLost, retryAfter = 3_000 }: Options = {}) {
  let noticeId = 0;
  let copy: SharedCopy = emptyCopy;
  let jobs: Job[] = [];
  let working = false;
  let wanted = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  return createStore<AppState>()((set, get) => {
    const notice = (text: string, tone: Notice["tone"], canUndo = false): Notice => ({
      id: ++noticeId,
      text,
      tone,
      canUndo,
    });

    const drop = (job: Job, why: string) => {
      jobs = jobs.filter((j) => j !== job);
      set({ notice: notice(`Not saved: ${job.label}. ${why}`, "problem") });
    };

    /** Shows the server's copy with every waiting change on top. */
    const show = () => {
      let db = copy.db;
      for (const job of jobs) {
        try {
          db = job.apply(db);
        } catch (error) {
          if (!(error instanceof RuleError)) throw error;
          // Someone else got there first, and this no longer makes sense.
          drop(job, error.message);
        }
      }
      set({ db, unsaved: jobs.length });
    };

    const sync = async () => {
      copy = catchUp(copy, await repository.load(copy.revision));
    };

    const saveFirst = async () => {
      const job = jobs[0];
      let next: Database;
      try {
        next = job.apply(copy.db);
      } catch (error) {
        if (!(error instanceof RuleError)) throw error;
        return drop(job, error.message);
      }
      const changes = changesTo(copy, next);
      if (changes.length > 0) {
        let revision: number | null;
        try {
          revision = await repository.save({
            id: job.saveId,
            changes,
            numberFrom: copy.db.nextOrderNumber,
            numberTo: next.nextOrderNumber,
          });
        } catch (error) {
          if (!(error instanceof RefusedError)) throw error;
          return drop(job, error.message);
        }
        if (revision === copy.revision + 1) copy = accepted(copy, next, changes, revision);
        else await sync();
        // Based on something old. It stays first in line, to run again on what we just loaded.
        if (revision === null) return;
      }
      jobs = jobs.filter((j) => j !== job);
    };

    /** The only thing that talks to the server, one step at a time. */
    const work = async () => {
      if (working || get().status !== "ready") return;
      working = true;
      clearTimeout(retry);
      try {
        while (jobs.length > 0 || wanted > copy.revision) {
          if (wanted > copy.revision) {
            wanted = 0;
            await sync();
          } else {
            await saveFirst();
          }
          show();
        }
        if (get().offline) set({ offline: false });
      } catch (error) {
        if (error instanceof AccessLostError) {
          jobs = [];
          show();
          onAccessLost?.();
        } else {
          wanted = Infinity;
          set({ offline: true });
          retry = setTimeout(() => void work(), retryAfter);
        }
      } finally {
        working = false;
      }
    };

    const add = (job: Job) => {
      jobs = [...jobs, job];
      set({ unsaved: jobs.length });
      void work();
    };

    return {
      status: "loading",
      db: null,
      offline: false,
      unsaved: 0,
      undo: [],
      notice: null,

      async load() {
        set({ status: "loading" });
        try {
          await sync();
          set({ status: "ready", offline: false });
          show();
          if (starter && copy.revision === 0) {
            const first = createJob("Starter menu and tables", (db) => (db.tables.length > 0 ? db : { ...db, ...starter() }));
            set({ db: first.apply(copy.db) });
            add(first);
          }
        } catch (error) {
          set({ status: "error" });
          if (error instanceof AccessLostError) onAccessLost?.();
        }
      },

      connect() {
        const stop = repository.subscribe((revision = Infinity) => {
          wanted = Math.max(wanted, revision);
          void work();
        });
        return () => {
          stop();
          clearTimeout(retry);
        };
      },

      run(label, action, { undoable = false, quiet = false } = {}) {
        const { db, undo } = get();
        if (!db) return false;
        const job = createJob(label, action);
        try {
          const next = job.apply(db);
          // Money that has been taken stays on record.
          const canUndo = undoable && !justPaid(db, next);
          set({
            db: next,
            undo: canUndo ? [...undo, createUndo(label, db, next)].slice(-UNDO_LIMIT) : undo,
            notice: quiet ? null : notice(label, "info", canUndo),
          });
        } catch (error) {
          if (!(error instanceof RuleError)) throw error;
          set({ notice: notice(error.message, "problem") });
          return false;
        }
        add(job);
        return true;
      },

      undoLast() {
        const entry = get().undo.at(-1);
        if (!entry) return;
        set({ undo: get().undo.slice(0, -1) });
        get().run(`Undone: ${entry.label}`, (db) => {
          const next = applyUndo(db, entry);
          if (!next) throw new RuleError("This has changed since, so it cannot be undone.");
          checkTables(next);
          return next;
        });
      },

      dismissNotice() {
        set({ notice: null });
      },
    };
  });
}
