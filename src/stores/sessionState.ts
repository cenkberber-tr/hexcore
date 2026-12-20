// Page state that should survive leaving and coming back to a page (filters,
// search, sort, open tab). Pages unmount on every navigation, so plain
// useState starts over each time. Memory only: a fresh app start uses the
// defaults again. Keys are "page.field" and must be unique app-wide.
import { useCallback, useRef, type SetStateAction } from "react";
import { create } from "zustand";

const useSessionStore = create<{ values: Record<string, unknown> }>(() => ({ values: {} }));

/** Like useState, but the value is kept for this app session under `key`. */
export function useSessionState<T>(key: string, initial: T): [T, (v: SetStateAction<T>) => void] {
  const raw = useSessionStore((s) => s.values[key]);
  const value = (raw === undefined ? initial : raw) as T;
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const set = useCallback(
    (v: SetStateAction<T>) =>
      useSessionStore.setState((s) => {
        const prev = (key in s.values ? s.values[key] : initialRef.current) as T;
        const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
        return Object.is(prev, next) ? s : { values: { ...s.values, [key]: next } };
      }),
    [key],
  );
  return [value, set];
}

/** Set a session value from outside a component (e.g. before opening another page). */
export function setSessionValue(key: string, value: unknown) {
  useSessionStore.setState((s) => ({ values: { ...s.values, [key]: value } }));
}

export function getSessionValue<T>(key: string): T | undefined {
  return useSessionStore.getState().values[key] as T | undefined;
}
