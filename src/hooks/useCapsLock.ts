// Whether Caps Lock is on. Windows says so only with a key press or a mouse event, so both are
// listened to; until the first of them it counts as off.
import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();

function read(e: Event) {
  if (!(e instanceof KeyboardEvent || e instanceof MouseEvent)) return;
  const now = e.getModifierState("CapsLock");
  if (now === on) return;
  on = now;
  listeners.forEach((l) => l());
}

const EVENTS = ["keydown", "keyup", "mousedown", "mousemove"] as const;

function subscribe(listener: () => void) {
  if (listeners.size === 0) EVENTS.forEach((n) => window.addEventListener(n, read, true));
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) EVENTS.forEach((n) => window.removeEventListener(n, read, true));
  };
}

export const useCapsLock = () => useSyncExternalStore(subscribe, () => on);
