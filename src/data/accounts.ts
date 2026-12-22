import type { Role } from "@/domain/access";
import type { Settings } from "@/domain/settings";
import { readResetLink, type ResetLink } from "./reset-link";
import { supabase } from "./supabase";

export interface Membership {
  userId: string;
  name: string;
  /** Null while waiting for a manager. */
  role: Role | null;
  restaurantName: string;
  /** Managers only. */
  joinCode: string | null;
  /** Managers only: the address of the customer page, and whether it takes orders. */
  orderCode?: string | null;
  orderingOpen?: boolean | null;
}

export interface StaffMember {
  userId: string;
  name: string;
  email: string;
  role: Role | null;
}

export const MIN_PASSWORD = 8;

/** A message that can be shown to staff as it is. */
export class AccountError extends Error {}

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
  over_email_send_rate_limit: "Too many emails sent just now. Wait a while, then try again.",
  email_address_not_authorized: "Password emails are not set up yet. Tell the person who runs this site.",
  same_password: "That is your current password. Choose a different one.",
  session_not_found: "This link has expired. Ask for a new one.",
  signup_disabled: "New accounts are turned off.",
};

function accountError(error: { code?: string; status?: number }): AccountError {
  const known = signInProblems[error.code ?? ""];
  if (known) return new AccountError(known);
  return new AccountError(error.status && error.status >= 500 ? "The server could not do that. Try again in a few minutes." : OFFLINE);
}

// Who still has to choose a new password in this tab. Kept through a refresh.
const CHOOSING = "new-password-for";
let link: ResetLink | undefined;

function openLink(): ResetLink {
  if (link === undefined) {
    link = readResetLink(window.location.hash);
    if (link === "expired") window.history.replaceState(window.history.state, "", window.location.pathname);
  }
  return link;
}

/** Calls a database function whose messages are written for people to read. */
export async function call<T>(name: string, values?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, values);
  if (error?.code === "PGRST202") throw new AccountError("The database needs an update first. Run the newest file from supabase/migrations.");
  // P0001 marks the messages our own database rules write for people.
  if (error) throw new AccountError(error.code === "P0001" ? error.message : OFFLINE);
  return data as T;
}

/** Everything about people and access. Screens never talk to Supabase directly. */
export const accounts = {
  /** Reports the signed-in user's id, or null, now and after every change. */
  onUserChange(listener: (userId: string | null) => void): () => void {
    const opened = openLink();
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      // Only the account the link belongs to, never one that was already signed in here.
      if (session && opened && opened !== "expired" && session.access_token === opened.token) {
        sessionStorage.setItem(CHOOSING, session.user.id);
      }
      if (!session) sessionStorage.removeItem(CHOOSING);
      listener(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  },
  async signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    if (error) throw accountError(error);
  },
  /** Returns false if the person must confirm their email before signing in. */
  async signUp(email: string, password: string): Promise<boolean> {
    const { data, error } = await supabase().auth.signUp({ email, password });
    if (error) throw accountError(error);
    return data.session !== null;
  },
  /** Emails a link. It says nothing about whether the account exists, so nobody can fish for emails. */
  async sendResetLink(email: string): Promise<void> {
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (error) throw accountError(error);
  },
  /** True if this page was opened from a link that was too old or already used. */
  openedExpiredLink: () => openLink() === "expired",
  mustChoosePassword: (userId: string) => sessionStorage.getItem(CHOOSING) === userId,
  async chooseNewPassword(password: string): Promise<void> {
    const { error } = await supabase().auth.updateUser({ password });
    if (error) throw accountError(error);
    link = null;
    sessionStorage.removeItem(CHOOSING);
    // Someone who knew the old password must not stay signed in elsewhere.
    await supabase().auth.signOut({ scope: "others" });
  },
  async signOut(): Promise<void> {
    // Only this device. The kitchen screen should stay on when a manager leaves.
    await supabase().auth.signOut({ scope: "local" });
  },
  membership: () => call<Membership | null>("my_membership"),
  createRestaurant: (restaurant: string, person: string) =>
    call<void>("create_restaurant", { restaurant_name: restaurant, person_name: person }),
  renameRestaurant: (name: string) => call<void>("rename_restaurant", { new_name: name }),
  saveSettings: ({ gst, warningMinutes, lateMinutes }: Settings) =>
    call<void>("save_settings", { new_gst: gst, new_warning: warningMinutes, new_late: lateMinutes }),
  setOnlineOrdering: (open: boolean) => call<void>("set_online_ordering", { is_open: open }),
  joinRestaurant: (code: string, person: string) => call<void>("join_restaurant", { code, person_name: person }),
  cancelRequest: () => call<void>("cancel_request"),
  staff: () => call<StaffMember[]>("list_staff"),
  setRole: (memberId: string, role: Role) => call<void>("set_staff_role", { member_id: memberId, new_role: role }),
  remove: (memberId: string) => call<void>("remove_staff", { member_id: memberId }),
  replaceJoinCode: () => call<void>("replace_join_code"),
};
