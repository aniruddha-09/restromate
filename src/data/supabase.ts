import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const isConnected = Boolean(url && key);

let client: SupabaseClient | undefined;

/** One client for the whole app, so sign-in and live updates share a session. */
export function supabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase is not connected");
  return (client ??= createClient(url, key));
}
