import type { Settings } from "@/domain/settings";
import type { Id } from "@/domain/types";

export type RecordKind = "menu" | "table" | "order";

/** One dish, table or order. Null data means it was removed. */
export interface StoredRecord {
  kind: RecordKind;
  id: Id;
  data: unknown;
  version: number;
}

export interface Catchup {
  revision: number;
  nextOrderNumber: number;
  /** Missing until the database has them. */
  settings?: Settings;
  records: StoredRecord[];
}

export interface Save {
  /** Sent again unchanged on a retry, so nothing is ever saved twice. */
  id: string;
  /** Version is the one this change was based on, or 0 for something new. */
  changes: StoredRecord[];
  numberFrom: number;
  numberTo: number;
}

/** The person was removed from the restaurant, or signed out. */
export class AccessLostError extends Error {}
/** The database will never accept this change. The message can be shown to staff. */
export class RefusedError extends Error {}
// Anything else thrown means the server could not be reached, and is worth trying again.

/** The only way the app reads or saves orders, tables and the menu. */
export interface Repository {
  /** Everything saved after this revision. Zero loads the restaurant from the start. */
  load(since: number): Promise<Catchup>;
  /** Returns the new revision, or null if someone else changed the same thing first. */
  save(save: Save): Promise<number | null>;
  /** Calls back when there may be something new, with its revision if known. */
  subscribe(onChange: (revision?: number) => void): () => void;
}
