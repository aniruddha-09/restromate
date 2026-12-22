import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Role } from "@/domain/access";

export interface Membership {
  userId: string;
  name: string;
  /** Null while waiting for a manager. */
  role: Role | null;
  restaurantName: string;
  /** Managers only. */
  joinCode: string | null;
}

export interface StaffMember {
  userId: string;
  name: string;
  email: string;
  role: Role | null;
}

/** A message that can be shown to staff as it is. */
export class AccountError extends Error {}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const isConnected = Boolean(url && key);

let client: SupabaseClient | undefined;
function supabase(): SupabaseClient {
  if (!url || !key) throw new AccountError("The database is not connected yet.");
  return (client ??= createClient(url, key));
}

const OFFLINE = "Could not reach the server. Check your connection and try again.";

const signInProblems: Record<string, string> = {
  invalid_credentials: "That email and password do not match.",
  user_already_exists: "This email already has an account. Sign in instead.",
  email_exists: "This email already has an account. Sign in instead.",
  weak_password: "Choose a longer password that is harder to guess.",
  email_address_invalid: "Check the email address.",
  validation_failed: "Check the email address.",
  email_not_confirmed: "Open the link in the email we sent you, then sign in.",
  over_request_rate_limit: "Too many tries. Wait a few minutes, then try again.",
  over_email_send_rate_limit: "Too many new accounts just now. Try again in an hour.",
  signup_disabled: "New accounts are turned off.",
};

async function call<T>(name: string, values?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, values);
  // P0001 marks the messages our own database rules write for people.
  if (error) throw new AccountError(error.code === "P0001" ? error.message : OFFLINE);
  return data as T;
}

/** Everything about people and access. Screens never talk to Supabase directly. */
export const accounts = {
  /** Reports the signed-in user's id, or null, now and after every change. */
  onUserChange(listener: (userId: string | null) => void): () => void {
    const { data } = supabase().auth.onAuthStateChange((_event, session) => listener(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  },
  async signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    if (error) throw new AccountError(signInProblems[error.code ?? ""] ?? OFFLINE);
  },
  /** Returns false if the person must confirm their email before signing in. */
  async signUp(email: string, password: string): Promise<boolean> {
    const { data, error } = await supabase().auth.signUp({ email, password });
    if (error) throw new AccountError(signInProblems[error.code ?? ""] ?? OFFLINE);
    return data.session !== null;
  },
  async signOut(): Promise<void> {
    // Only this device. The kitchen screen should stay on when a manager leaves.
    await supabase().auth.signOut({ scope: "local" });
  },
  membership: () => call<Membership | null>("my_membership"),
  createRestaurant: (restaurant: string, person: string) =>
    call<void>("create_restaurant", { restaurant_name: restaurant, person_name: person }),
  joinRestaurant: (code: string, person: string) => call<void>("join_restaurant", { code, person_name: person }),
  cancelRequest: () => call<void>("cancel_request"),
  staff: () => call<StaffMember[]>("list_staff"),
  setRole: (memberId: string, role: Role) => call<void>("set_staff_role", { member_id: memberId, new_role: role }),
  remove: (memberId: string) => call<void>("remove_staff", { member_id: memberId }),
  replaceJoinCode: () => call<void>("replace_join_code"),
};
