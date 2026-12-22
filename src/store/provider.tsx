"use client";

import { createContext, use, useEffect, useState, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { sharedRepository } from "@/data/shared-repository";
import { createStarter } from "@/data/starter";
import { useAccount, useMember } from "@/features/account/account-provider";
import { createAppStore, type AppState } from "./create-store";

const StoreContext = createContext<ReturnType<typeof createAppStore> | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { role } = useMember();
  const { refresh } = useAccount();
  const [store] = useState(() =>
    createAppStore(sharedRepository, {
      starter: role === "manager" ? createStarter : undefined,
      onAccessLost: () => void refresh(),
    }),
  );
  useEffect(() => {
    void store.getState().load();
    return store.getState().connect();
  }, [store]);
  // Closing the page now would lose changes the server has not seen.
  const unsaved = useStore(store, (s) => s.unsaved > 0);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useApp<T>(select: (state: AppState) => T): T {
  const store = use(StoreContext);
  if (!store) throw new Error("useApp must be used inside StoreProvider");
  return useStore(store, select);
}

// One shared clock, so every timer on a screen changes together.
const TICK = 5_000;
let now = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, TICK);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) clearInterval(timer);
  };
}

/** Zero until the page is running in the browser. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now, () => 0);
}
