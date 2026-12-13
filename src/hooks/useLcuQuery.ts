import { useCallback, useEffect, useRef, useState } from "react";
import { lcu, LcuError } from "@/lib/lcu";
import { errorMessage } from "@/lib/format";
import { useConnection } from "@/stores/connection";

const RETRY_DELAYS = [1500, 3000, 6000];

// GETs in flight, by path. Many components ask for the same endpoint at once
// (a page and its panels mounting together, or all of them reacting to one
// WebSocket event), so they share one request instead of sending one each.
const inflight = new Map<string, { startedAt: number; promise: Promise<unknown> }>();

/** GET `path`, joining a request for it that started at or after `notBefore`. */
function sharedGet<T>(path: string, notBefore: number): Promise<T> {
  const cur = inflight.get(path);
  if (cur && cur.startedAt >= notBefore) return cur.promise as Promise<T>;
  const entry = { startedAt: performance.now(), promise: lcu.get<T>(path) };
  inflight.set(path, entry);
  const done = () => inflight.get(path) === entry && inflight.delete(path);
  entry.promise.then(done, done);
  return entry.promise;
}

export interface LcuQuery<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  refetch: () => Promise<void>;
}

interface Options {
  /** Refetch when a WebSocket event arrives whose URI starts with one of these. */
  refetchOn?: string[];
  enabled?: boolean;
  /** Retry 404/5xx a few times (default). Turn off where 404 means "nothing there". */
  retry?: boolean;
}

/**
 * GET an LCU endpoint while connected. Refetches on reconnect and on matching
 * WebSocket events (debounced), so pages stay live without polling.
 */
export function useLcuQuery<T>(path: string | null, opts: Options = {}): LcuQuery<T> {
  const { refetchOn, enabled = true, retry = true } = opts;
  const connected = useConnection((s) => s.status.state === "connected");
  const epoch = useConnection((s) => s.epoch);
  const addListener = useConnection((s) => s.addListener);
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);
  // When the last change we care about happened: a shared request that started
  // before it may hold old data, so it is not joined.
  const changedAt = useRef(0);

  const active = connected && enabled && path !== null;

  // `fresh`: only data asked for from now on counts (after a change made by
  // this app, or a click on Refresh). Otherwise a request already under way is joined.
  const load = useCallback(async (fresh: boolean) => {
    if (!active || !path) return;
    if (fresh) changedAt.current = performance.now();
    const id = ++reqId.current;
    setLoading(true);
    // Client plugins often fail for a few seconds after login or an account
    // switch ("could not find summoner info"); retry 404/5xx with backoff.
    // Queries where 404 is a real answer (no lobby, no game) pass retry: false.
    for (let attempt = 0; ; attempt++) {
      try {
        const body = await sharedGet<T>(path, attempt === 0 ? changedAt.current : performance.now());
        if (id === reqId.current) {
          setData(body);
          setError(null);
        }
        break;
      } catch (e) {
        if (id !== reqId.current) return;
        const status = e instanceof LcuError ? (e.status ?? 0) : 0;
        const transient = retry && (status >= 500 || status === 404);
        if (transient && attempt < RETRY_DELAYS.length) {
          await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt]));
          if (id !== reqId.current) return;
          continue;
        }
        // Drop stale data so a vanished resource (left lobby, ended game) isn't shown.
        setData(undefined);
        setError(errorMessage(e));
        break;
      }
    }
    if (id === reqId.current) setLoading(false);
  }, [active, path, retry]);
  const refetch = useCallback(() => load(true), [load]);

  useEffect(() => {
    if (active) void load(false);
    else if (!connected) {
      setData(undefined);
      setError(null);
    }
  }, [active, connected, epoch, load]);

  const key = refetchOn?.join("|") ?? "";
  useEffect(() => {
    if (!active || !key) return;
    const prefixes = key.split("|");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = addListener((e) => {
      if (!prefixes.some((p) => e.uri.startsWith(p))) return;
      changedAt.current = performance.now();
      clearTimeout(timer);
      timer = setTimeout(() => void load(false), 250);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [active, key, addListener, load]);

  return { data, error, loading, refetch };
}
