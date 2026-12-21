import type { Database } from "@/domain/types";

/** The only way the app reads or saves data. Supabase can replace the local version later. */
export interface Repository {
  /** Null means nothing has been saved yet. Rejects if saved data cannot be read. */
  load(): Promise<Database | null>;
  save(db: Database): Promise<void>;
  /** Calls back when another tab or device has saved. Load again to see what changed. */
  subscribe(onChange: () => void): () => void;
}
