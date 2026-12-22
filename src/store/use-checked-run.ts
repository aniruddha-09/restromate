import type { Context } from "@/domain/actions";
import type { Database } from "@/domain/types";
import { useApp } from "./provider";

/** Runs an action, but throws a broken rule so that an open form can show it beside the fields. */
export function useCheckedRun() {
  const db = useApp((s) => s.db);
  const run = useApp((s) => s.run);
  return (label: string, action: (db: Database, ctx: Context) => Database, options: { quiet?: boolean; undoable?: boolean } = { undoable: true }) => {
    if (db) action(db, { now: 0, newId: () => "check" });
    run(label, action, options);
  };
}
