import type { Database } from "@/domain/types";
import type { Repository } from "./repository";

// The app was first called Pass. Changing this key would lose saved orders.
const KEY = "pass:database";

let channel: BroadcastChannel | undefined;
const getChannel = () => (channel ??= new BroadcastChannel(KEY));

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
    getChannel().postMessage("saved");
  },
  subscribe(onChange) {
    // The channel is instant, but a browser may show other tabs the new data a
    // moment later. The storage event fires once it is there, so listen to both.
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY) onChange();
    };
    // A phone can pause a background tab, which then misses both.
    const onVisible = () => {
      if (document.visibilityState === "visible") onChange();
    };
    const tabs = getChannel();
    tabs.addEventListener("message", onChange);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      tabs.removeEventListener("message", onChange);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  },
};
