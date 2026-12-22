import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { ScreenState } from "@/components/screen-state";

/** The frame around every page a customer sees. */
export function CustomerPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="bg-ink px-4 py-4 text-paper sm:px-8">
        <h1 className="mx-auto max-w-4xl text-4xl leading-none font-bold [overflow-wrap:anywhere]">{title}</h1>
      </header>
      <div className="rail relative z-10 h-4 sm:h-6" />
      <main className="mx-auto max-w-4xl px-4 pt-5 pb-36 sm:px-8">{children}</main>
    </>
  );
}

export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <ScreenState title="Could not load this page" text="Check your connection, then try again.">
      <Button look="primary" size="large" onClick={onRetry}>Try again</Button>
    </ScreenState>
  );
}

/** Loads something now, every so often, and whenever the page is looked at again. */
export function useFresh<T>(load: () => Promise<T>, every: number) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++request.current;
    try {
      const next = await load();
      if (mine !== request.current) return;
      setData(next);
      setFailed(false);
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, [load]);

  useEffect(() => {
    const first = setTimeout(refresh);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    const timer = setInterval(onVisible, every);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, every]);
  return { data, failed, refresh };
}
