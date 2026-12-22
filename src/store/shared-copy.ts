import type { Catchup, RecordKind, StoredRecord } from "@/data/repository";
import { defaultSettings } from "@/domain/settings";
import type { Database, Id } from "@/domain/types";

/** What the server is known to hold, before any change still on its way there. */
export interface SharedCopy {
  db: Database;
  revision: number;
  /** Kept for removed things too, so bringing one back is not mistaken for a clash. */
  versions: ReadonlyMap<string, number>;
}

const lists = { menu: "menu", table: "tables", order: "orders" } as const satisfies Record<RecordKind, keyof Database>;
const kinds = Object.keys(lists) as RecordKind[];
const keyOf = (kind: RecordKind, id: Id) => `${kind} ${id}`;

export const emptyCopy: SharedCopy = {
  db: { version: 1, menu: [], tables: [], orders: [], nextOrderNumber: 1, settings: defaultSettings },
  revision: 0,
  versions: new Map(),
};

type Row = { id: Id };

/** Adds what the server sent. Anything it did not mention keeps its identity. */
export function catchUp(copy: SharedCopy, news: Catchup): SharedCopy {
  // An older answer can arrive after a newer one.
  if (news.revision < copy.revision) return copy;
  const versions = new Map(copy.versions);
  const db: Database = { ...copy.db, nextOrderNumber: news.nextOrderNumber, settings: news.settings ?? copy.db.settings };
  for (const kind of kinds) {
    const fresh = news.records.filter((r) => r.kind === kind && r.version > (versions.get(keyOf(kind, r.id)) ?? 0));
    if (fresh.length === 0) continue;
    const rows = new Map((db[lists[kind]] as Row[]).map((row) => [row.id, row]));
    for (const record of fresh) {
      versions.set(keyOf(kind, record.id), record.version);
      if (record.data === null) rows.delete(record.id);
      else rows.set(record.id, record.data as Row);
    }
    Object.assign(db, { [lists[kind]]: [...rows.values()] });
  }
  return { db, revision: news.revision, versions };
}

/** What has to be sent to turn the server's copy into this one. */
export function changesTo(copy: SharedCopy, next: Database): StoredRecord[] {
  return kinds.flatMap((kind) => {
    const before = new Map((copy.db[lists[kind]] as Row[]).map((row) => [row.id, row]));
    const after = next[lists[kind]] as Row[];
    const record = (id: Id, data: Row | null): StoredRecord => ({
      kind, id, data, version: copy.versions.get(keyOf(kind, id)) ?? 0,
    });
    const kept = new Set(after.map((row) => row.id));
    return [
      ...after.filter((row) => before.get(row.id) !== row).map((row) => record(row.id, row)),
      ...[...before.keys()].filter((id) => !kept.has(id)).map((id) => record(id, null)),
    ];
  });
}

/** The server's copy after it accepted these changes as its very next revision. */
export function accepted(copy: SharedCopy, next: Database, changes: StoredRecord[], revision: number): SharedCopy {
  const versions = new Map(copy.versions);
  for (const { kind, id } of changes) versions.set(keyOf(kind, id), revision);
  return { db: next, revision, versions };
}
