import type { Database } from "./types";

/** Ignores the order of keys and missing values, both of which the database may change. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) => same(x[key], y[key]));
}

type Row = { id: string };
interface Change<T extends Row> {
  before: T | undefined;
  after: T | undefined;
}

/** Only what one action touched, so undoing it leaves everyone else's work alone. */
export interface UndoEntry {
  label: string;
  menu: Change<Database["menu"][number]>[];
  tables: Change<Database["tables"][number]>[];
  orders: Change<Database["orders"][number]>[];
}

function changes<T extends Row>(before: T[], after: T[]): Change<T>[] {
  const old = new Map(before.map((r) => [r.id, r]));
  const now = new Map(after.map((r) => [r.id, r]));
  return [...new Set([...old.keys(), ...now.keys()])]
    .map((id) => ({ before: old.get(id), after: now.get(id) }))
    .filter((c) => c.before !== c.after);
}

export function createUndo(label: string, before: Database, after: Database): UndoEntry {
  return {
    label,
    menu: changes(before.menu, after.menu),
    tables: changes(before.tables, after.tables),
    orders: changes(before.orders, after.orders),
  };
}

function revert<T extends Row>(rows: T[], list: Change<T>[]): T[] | null {
  let next = rows;
  for (const { before, after } of list) {
    const id = (before ?? after)!.id;
    const current = next.find((r) => r.id === id);
    if (!same(current, after)) return null;
    if (!before) next = next.filter((r) => r.id !== id);
    else if (!current) next = [...next, before];
    else next = next.map((r) => (r.id === id ? before : r));
  }
  return next;
}

/** Returns null when something has changed since, and undoing would lose that change. */
export function applyUndo(db: Database, entry: UndoEntry): Database | null {
  const menu = revert(db.menu, entry.menu);
  const tables = revert(db.tables, entry.tables);
  const orders = revert(db.orders, entry.orders);
  return menu && tables && orders ? { ...db, menu, tables, orders } : null;
}
