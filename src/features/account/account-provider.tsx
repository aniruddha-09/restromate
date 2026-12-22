"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { accounts, type Membership } from "@/data/accounts";
import { isConnected } from "@/data/supabase";
import type { Role } from "@/domain/access";

type Account =
  | { status: "loading" | "unconnected" | "signed-out" | "new-password" | "error" }
  /** Signed in. Membership is null until this person opens or joins a restaurant. */
  | { status: "signed-in"; membership: Membership | null };

const AccountContext = createContext<{ account: Account; refresh: () => Promise<void> } | null>(null);

const WHILE_WAITING = 5_000;
const WHILE_WORKING = 60_000;

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account>({ status: isConnected ? "loading" : "unconnected" });
  const userId = useRef<string | null>(null);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++request.current;
    if (!userId.current) return;
    try {
      const membership = await accounts.membership();
      if (mine === request.current) setAccount({ status: "signed-in", membership });
    } catch {
      // A short network drop must not close a screen someone is working on.
      if (mine === request.current) setAccount((now) => (now.status === "signed-in" ? now : { status: "error" }));
    }
  }, []);

  useEffect(() => {
    if (!isConnected) return;
    return accounts.onUserChange((id) => {
      if (id !== null && id === userId.current) return;
      userId.current = id;
      if (id && accounts.mustChoosePassword(id)) return setAccount({ status: "new-password" });
      setAccount({ status: id ? "loading" : "signed-out" });
      // Supabase must finish this callback before it can answer anything else.
      setTimeout(() => void refresh());
    });
  }, [refresh]);

  // Approval, a new role and removal all happen on someone else's device.
  const waiting = account.status === "signed-in" && !account.membership?.role;
  const signedIn = account.status === "signed-in";
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(refresh, waiting ? WHILE_WAITING : WHILE_WORKING);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signedIn, waiting, refresh]);

  const value = useMemo(() => ({ account, refresh }), [account, refresh]);
  return <AccountContext value={value}>{children}</AccountContext>;
}

export function useAccount() {
  const value = use(AccountContext);
  if (!value) throw new Error("useAccount must be used inside AccountProvider");
  return value;
}

/** The person using this screen. Only for screens inside the gate, where a role is certain. */
export function useMember(): Membership & { role: Role } {
  const { account } = useAccount();
  if (account.status !== "signed-in" || !account.membership?.role) throw new Error("No approved member");
  return account.membership as Membership & { role: Role };
}
