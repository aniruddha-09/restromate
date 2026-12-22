import { AccessLostError, RefusedError, type Catchup, type Repository } from "./repository";
import { supabase } from "./supabase";

// Live updates are instant. Checking now and then covers any that are lost.
const CHECK_WHEN_LIVE = 30_000;
const CHECK_WHEN_NOT = 4_000;

async function call<T>(name: string, values: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(name, values);
  if (!error) return data as T;
  if (error.code === "P0002" || error.code === "42501") throw new AccessLostError(error.message);
  if (error.code === "P0001") throw new RefusedError(error.message);
  // Postgres refuses bad values with codes starting 22 and 23. Sending them again cannot help.
  if (/^2[23]/.test(error.code ?? "")) throw new RefusedError("The database did not accept this change.");
  throw new Error(error.message);
}

export const sharedRepository: Repository = {
  load: (since) => call<Catchup>("load_changes", { since }),
  save: ({ id, changes, numberFrom, numberTo }) =>
    call<number | null>("save_changes", { save_id: id, changes, number_from: numberFrom, number_to: numberTo }),
  subscribe(onChange) {
    let live = false;
    let checked = 0;
    const check = () => {
      checked = Date.now();
      onChange();
    };
    const channel = supabase()
      .channel(`orders-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pulses" }, (message) =>
        onChange((message.new as { revision?: number }).revision),
      )
      .subscribe((status) => {
        live = status === "SUBSCRIBED";
        // Something may have changed while the connection was being made.
        if (live) check();
      });
    const timer = setInterval(() => {
      if (Date.now() - checked >= (live ? CHECK_WHEN_LIVE : CHECK_WHEN_NOT)) check();
    }, 1_000);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      void supabase().removeChannel(channel);
    };
  },
};
