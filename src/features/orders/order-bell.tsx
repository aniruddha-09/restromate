"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { canAnswerOnline } from "@/domain/access";
import { isPending } from "@/domain/board";
import { useMember } from "@/features/account/account-provider";
import { useApp } from "@/store/provider";
import { prepareSound, ring, setSound, useSoundAllowed, useSoundOn } from "./bell";

const REPEAT = 20_000;

/** Rings on every screen when an online order arrives, and again until all are answered. */
export function OrderBell() {
  const canAnswer = canAnswerOnline(useMember().role);
  const waiting = useApp((s) => s.db?.orders.filter(isPending).map((o) => o.id).join(" ") ?? "");
  const on = useSoundOn() && canAnswer;
  const allowed = useSoundAllowed();
  const known = useRef(new Set<string>());

  useEffect(() => (on ? prepareSound() : undefined), [on]);

  useEffect(() => {
    const ids = waiting.split(" ").filter(Boolean);
    const isNew = ids.some((id) => !known.current.has(id));
    known.current = new Set(ids);
    if (isNew && on) ring();
  }, [waiting, on]);

  const anyWaiting = waiting !== "";
  useEffect(() => {
    if (!anyWaiting || !on || !allowed) return;
    ring();
    const timer = setInterval(ring, REPEAT);
    return () => clearInterval(timer);
  }, [anyWaiting, on, allowed]);

  return null;
}

/** Shown while the browser keeps the page silent, but only where online orders are in use. */
export function SoundReminder() {
  const { role, orderingOpen } = useMember();
  const inUse = useApp((s) => s.db?.orders.some((o) => o.type === "online") ?? false) || orderingOpen === true;
  const on = useSoundOn();
  const allowed = useSoundAllowed();
  if (!inUse || !on || allowed || !canAnswerOnline(role)) return null;
  return (
    <p className="flex items-center justify-center gap-2 border-b-2 border-ink bg-paper px-4 py-2.5 text-center font-bold">
      <Icon name="bell" />
      Tap anywhere to let this page ring for online orders.
    </p>
  );
}

export function SoundSetting() {
  const on = useSoundOn();
  if (!canAnswerOnline(useMember().role)) return null;
  return (
    <section className="mb-6 border-y border-dashed border-perforation py-4">
      <h3 className="text-2xl font-bold">Sound for online orders</h3>
      <p role="status" className="mt-1 mb-3">
        {on ? "On. This device rings until every new order is answered." : "Off on this device. Orders still appear on the screen."}
      </p>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => setSound(!on)}>{on ? "Turn off" : "Turn on"}</Button>
        {on && <Button className="flex-1" onClick={ring}>Hear it</Button>}
      </div>
    </section>
  );
}
