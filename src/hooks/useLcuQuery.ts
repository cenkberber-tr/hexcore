import { useCallback, useEffect, useRef, useState } from "react";
import { lcu, LcuError } from "@/lib/lcu";
import { errorMessage } from "@/lib/format";
import { useConnection } from "@/stores/connection";
import { useWaiting } from "@/components/ready";

const RETRY_DELAYS = [1500, 3000, 6000];
/** After the retries, a path that still fails transiently is asked again this often. */
const HEAL_DELAY = 5000;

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

// Last answers of `keep` queries, by path, so a screen you come back to shows at once. They
// belong to one connection, and the client's own events keep them current while nobody asks.
const kept = new Map<string, { epoch: number; body: unknown }>();
let watching = false;

function keepAnswer(path: string, body: unknown) {
  kept.set(path, { epoch: useConnection.getState().epoch, body });
  if (watching) return;
  watching = true;
  useConnection.getState().addListener((e) => {
    if (!kept.has(e.uri)) return;
    if (e.eventType === "Delete" || e.data == null) kept.delete(e.uri);
    else kept.set(e.uri, { epoch: useConnection.getState().epoch, body: e.data });
  });
}

export function keptAnswer<T>(path: string | null): T | undefined {
  const { status, epoch } = useConnection.getState();
  const k = path === null ? undefined : kept.get(path);
  return k && status.state === "connected" && k.epoch === epoch ? (k.body as T) : undefined;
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
  /** How long a burst of events is gathered before one refetch (ms, 250 by default). */
  debounce?: number;
  /** Start from the last answer for this path on the next mount (it is still asked again). */
  keep?: boolean;
}

/**
 * GET an LCU endpoint while connected. Refetches on reconnect and on matching
 * WebSocket events (debounced), so pages stay live without polling.
 */
export function useLcuQuery<T>(path: string | null, opts: Options = {}): LcuQuery<T> {
  const { refetchOn, enabled = true, retry = true, debounce = 250, keep = false } = opts;
  const connected = useConnection((s) => s.status.state === "connected");
  const epoch = useConnection((s) => s.epoch);
  const addListener = useConnection((s) => s.addListener);
  const [data, setData] = useState<T | undefined>(() => (keep && enabled ? keptAnswer<T>(path) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);
  // When the last change we care about happened: a shared request that started
  // before it may hold old data, so it is not joined.
  const changedAt = useRef(0);
  const healTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(healTimer.current), []);

  const active = connected && enabled && path !== null;
  // What it is in stays unseen until the first answer; one that has to be asked for again isn't
  // waited for.
  const [failing, setFailing] = useState(false);
  useWaiting(active && data === undefined && error === null && !failing);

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
          if (keep) keepAnswer(path, body);
          setError(null);
        }
        break;
      } catch (e) {
        if (id !== reqId.current) return;
        const status = e instanceof LcuError ? (e.status ?? 0) : 0;
        // A busy client (a game starting or ending) answers late or with errors for a while.
        const transient = retry && (status >= 500 || status === 404 || status === 0);
        if (transient && attempt < RETRY_DELAYS.length) {
          setFailing(true);
          await new Promise((r) => setTimeout(r, RETRY_DELAYS[attempt]));
          if (id !== reqId.current) return;
          continue;
        }
        if (transient) {
          // Still failing: keep what was shown and try again now and then. Dropping it, as
          // before, left the player card on "The client is closed" after a game until the
          // next event for that path, which may never come.
          setError(errorMessage(e));
          window.clearTimeout(healTimer.current);
          healTimer.current = window.setTimeout(() => {
            if (id === reqId.current) void loadRef.current(false);
          }, HEAL_DELAY);
          break;
        }
        // Drop stale data so a vanished resource (left lobby, ended game) isn't shown.
        if (keep) kept.delete(path);
        setData(undefined);
        setError(errorMessage(e));
        break;
      }
    }
    if (id === reqId.current) setLoading(false);
  }, [active, path, retry, keep]);
  const loadRef = useRef(load);
  loadRef.current = load;
  const refetch = useCallback(() => load(true), [load]);

  useEffect(() => {
    if (active) void load(false);
    else if (!connected) {
      setData(undefined);
      setError(null);
    }
    // A pending quiet retry belongs to the path and connection it was made for.
    return () => window.clearTimeout(healTimer.current);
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
      timer = setTimeout(() => void load(false), debounce);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [active, key, addListener, load, debounce]);

  return { data, error, loading, refetch };
}
