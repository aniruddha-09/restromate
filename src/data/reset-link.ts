/**
 * What a password link in an email brings with it. Supabase adds it to the end of the address
 * and then clears it, so it has to be read before the Supabase client starts.
 */
export type ResetLink = { token: string } | "expired" | null;

export function readResetLink(hash: string): ResetLink {
  const values = new URLSearchParams(hash.replace(/^#/, ""));
  if (values.has("error_code") || values.has("error")) return "expired";
  const token = values.get("access_token");
  return token && values.get("type") === "recovery" ? { token } : null;
}
