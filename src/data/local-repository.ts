import type { Database } from "@/domain/types";
import type { Repository } from "./repository";

const KEY = "pass:database";

function isDatabase(value: unknown): value is Database {
  if (typeof value !== "object" || value === null) return false;
  const db = value as Partial<Database>;
  return (
    db.version === 1 &&
    Array.isArray(db.menu) &&
    Array.isArray(db.tables) &&
    Array.isArray(db.orders) &&
    typeof db.nextOrderNumber === "number"
  );
}

export const localRepository: Repository = {
  async load() {
    const text = localStorage.getItem(KEY);
    if (text === null) return null;
    const value: unknown = JSON.parse(text);
    if (!isDatabase(value)) throw new Error("Saved data has an unknown format");
    return value;
  },
  async save(db) {
    localStorage.setItem(KEY, JSON.stringify(db));
  },
};
