import { useSyncExternalStore } from "react";

/**
 * The sound for new online orders. It is made here instead of played from a file, so there is
 * nothing to download. Browsers keep a page silent until someone taps it or presses a key.
 */
const KEY = "order-sound";
const LENGTH = 1.6;

let context: AudioContext | null = null;
let ringingUntil = 0;
let chosen: boolean | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function isOn(): boolean {
  if (chosen === undefined) {
    try {
      chosen = localStorage.getItem(KEY) !== "off";
    } catch {
      chosen = true;
    }
  }
  return chosen;
}

/** Remembered on this device only: the till can ring while a waiter's phone stays quiet. */
export function setSound(on: boolean) {
  chosen = on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private browsing can refuse this. The choice then lasts until the page is closed.
  }
  changed();
}

export const useSoundOn = () => useSyncExternalStore(subscribe, isOn, () => true);

const isAllowed = () => !context || context.state === "running";

/** False while the browser is keeping this page silent. */
export const useSoundAllowed = () => useSyncExternalStore(subscribe, isAllowed, () => true);

/** Asks the browser for sound now, and again on every tap or key until it agrees. */
export function prepareSound(): () => void {
  if (typeof AudioContext === "undefined") return () => {};
  if (!context) {
    context = new AudioContext();
    context.addEventListener("statechange", changed);
    changed();
  }
  const sound = context;
  const wake = () => {
    if (sound.state !== "running") void sound.resume().catch(() => {});
  };
  // On click, not on press: the reminder disappears once sound works, and must not move a
  // button away from under a finger.
  window.addEventListener("click", wake);
  window.addEventListener("keydown", wake);
  return () => {
    window.removeEventListener("click", wake);
    window.removeEventListener("keydown", wake);
  };
}

/** Two strikes of a counter bell. Does nothing if it is still ringing or not allowed. */
export function ring() {
  if (context?.state !== "running" || context.currentTime < ringingUntil) return;
  const start = context.currentTime + 0.02;
  ringingUntil = start + LENGTH;
  for (const strike of [0, 0.35]) {
    // A bell is a clear note with quieter, shorter ones above it.
    for (const [pitch, loudness, length] of [[1320, 0.4, 1.2], [2640, 0.16, 0.7], [3960, 0.07, 0.35]]) {
      const note = context.createOscillator();
      const volume = context.createGain();
      const at = start + strike;
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(loudness, at + 0.005);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
      note.connect(volume).connect(context.destination);
      note.start(at);
      note.stop(at + length);
    }
  }
}
