import type { Settings } from "./settings";
import type { Order, Time } from "./types";

export type Urgency = "on-time" | "warning" | "late";

/** When the oldest round with unfinished food was sent, or null if none is outstanding. */
export function waitingSince(order: Order): Time | null {
  if (order.closed) return null;
  const unfinished = new Set(
    order.items
      .filter((i) => i.status === "new" || i.status === "cooking")
      .map((i) => i.roundId),
  );
  const times = order.rounds.filter((r) => unfinished.has(r.id)).map((r) => r.sentAt);
  return times.length > 0 ? Math.min(...times) : null;
}

export function minutesBetween(from: Time, to: Time): number {
  return Math.max(0, Math.floor((to - from) / 60_000));
}

export function urgency(minutes: number, { warningMinutes, lateMinutes }: Settings): Urgency {
  if (minutes >= lateMinutes) return "late";
  if (minutes >= warningMinutes) return "warning";
  return "on-time";
}
