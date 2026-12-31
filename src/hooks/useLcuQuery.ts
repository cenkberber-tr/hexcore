import { useCallback, useEffect, useRef, useState } from "react";
import { isTauri, lcu, LcuError, subscribe } from "@/lib/lcu";
import { echoGuard } from "@/lib/echoGuard";
import { readAnswer, writeAnswer } from "@/lib/answerStore";
import { errorMessage } from "@/lib/format";
import { NO_ANSWER } from "@/lib/noAnswer";
import { heldBack, onQuietOver } from "@/lib/quietTime";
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
type Pick = (body: unknown) => unknown;
const kept = new Map<string, { epoch: number; body: unknown; pick?: Pick }>();
let watching = false;

function keepAnswer(path: string, body: unknown, pick?: Pick) {
  kept.set(path, { epoch: useConnection.getState().epoch, body, pick });
  if (watching) return;
  watching = true;
  useConnection.getState().addListener((e) => {
    const had = kept.get(e.uri);
    if (!had) return;
    if (e.eventType === "Delete" || e.data == null) kept.delete(e.uri);
    else kept.set(e.uri, { epoch: useConnection.getState().epoch, body: had.pick ? had.pick(e.data) : e.data, pick: had.pick });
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
  /**
   * `keep`, and on this computer too (lib/answerStore): for big answers that take the client
   * seconds. The kept one shows until the client's comes.
   */
  disk?: boolean;
  /**
   * For what belongs to one game (its ballot, its session): switched off (path null) and on again, it
   * starts empty. Without this the last game's answer shows until the new one comes.
   */
  anew?: boolean;
  /** Only the part of the answer that is used, to hold and keep less. A function of the module, not a new one per render. */
  pick?: (body: never) => unknown;
}

/**
 * GET an LCU endpoint while connected. Refetches on reconnect and on matching
 * WebSocket events (debounced), so pages stay live without polling.
 */
export function useLcuQuery<T>(path: string | null, opts: Options = {}): LcuQuery<T> {
  const { refetchOn, enabled = true, retry = true, debounce = 250, disk = false, keep = disk, anew = false } = opts;
  const pick = opts.pick as Pick | undefined;
  const connected = useConnection((s) => s.status.state === "connected");
  const epoch = useConnection((s) => s.epoch);
  const addListener = useConnection((s) => s.addListener);
  const [data, setData] = useState<T | undefined>(() => (keep && enabled ? keptAnswer<T>(path) : undefined));
  const [error, setError] = useState<string | null>(null);
  // The path `data` and `error` are the answer for.
  const [answerOf, setAnswerOf] = useState(path);
  const answerRef = useRef(path);
  const belongsTo = useCallback((p: string) => {
    answerRef.current = p;
    setAnswerOf(p);
  }, []);
  const [loading, setLoading] = useState(false);
  // Emptied while rendering, not in an effect: the old answer isn't drawn even once.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    if (anew && lastPath === null) {
      setData(undefined);
      setError(null);
    }
  }
  const reqId = useRef(0);
  // When the last change we care about happened: a shared request that started
  // before it may hold old data, so it is not joined.
  const changedAt = useRef(0);
  const healTimer = useRef<number>();
  const [echo] = useState(() => echoGuard());
  useEffect(
    () => () => {
      // Gone from the screen: a load still trying must end too, or it sets the timer again and asks for ever.
      reqId.current++;
      window.clearTimeout(healTimer.current);
    },
    [],
  );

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
        echo.started();
        const raw = await sharedGet<T>(path, attempt === 0 ? changedAt.current : performance.now()).finally(echo.ended);
        const body = pick ? (pick(raw) as T) : raw;
        if (id === reqId.current) {
          setData(body);
          belongsTo(path);
          answered.current = path;
          if (keep) keepAnswer(path, body, pick);
          if (disk) {
            const json = JSON.stringify(body);
            const shown = fromDisk.current;
            fromDisk.current = null;
            // Unchanged since last time: what is on screen stays, with nothing to work out again.
            if (shown?.path === path && shown.json === json) setData((d) => (d === body ? (shown.body as T) : d));
            writeAnswer(path, useConnection.getState().epoch, json);
          }
          setError(null);
        }
        break;
      } catch (e) {
        if (id !== reqId.current) return;
        const status = e instanceof LcuError ? (e.status ?? 0) : 0;
        // A busy client (a game starting or ending) answers late or with errors for a while.
        // No answer at all is never "nothing there" either: what was shown stays, and it is asked again.
        const transient = e === NO_ANSWER || (retry && (status >= 500 || status === 404 || status === 0));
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
          if (answerRef.current !== path) setData(undefined);
          belongsTo(path);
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
        belongsTo(path);
        setError(errorMessage(e));
        break;
      }
    }
    if (id === reqId.current) setLoading(false);
  }, [active, path, retry, keep, disk, pick, echo, belongsTo]);
  // The path the client has answered: what was kept on disk no longer counts for it.
  const answered = useRef<string | null>(null);
  const fromDisk = useRef<{ path: string; json: string; body: unknown } | null>(null);
  useEffect(() => {
    if (!disk || !active || !path || keptAnswer(path) !== undefined) return;
    let alive = true;
    answered.current = null;
    void readAnswer(path, epoch)
      .then((hit) => {
        if (!alive || !hit || answered.current === path) return;
        const body = JSON.parse(hit.json) as T;
        fromDisk.current = { path, json: hit.json, body };
        setData(body);
        belongsTo(path);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [disk, active, path, epoch, belongsTo]);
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
    // The Rust side passes on only the events that were asked for.
    if (isTauri()) void subscribe(prefixes).catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missed = false;
    const off = addListener((e) => {
      if (!prefixes.some((p) => e.uri.startsWith(p)) || echo.isEcho(e)) return;
      changedAt.current = performance.now();
      if (heldBack(e.uri)) {
        missed = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void load(false), debounce);
    });
    const offQuiet = onQuietOver(() => {
      if (missed) void load(false);
      missed = false;
    });
    return () => {
      off();
      offQuiet();
      clearTimeout(timer);
    };
  }, [active, key, addListener, load, debounce, echo]);

  // Another path (another player, champion, tier): the last one's answer is never shown as this one's.
  // Switched off (null), the last answer stays, for what is on its way out.
  if (path !== null && answerOf !== path) return { data: keep && enabled ? keptAnswer<T>(path) : undefined, error: null, loading: loading || active, refetch };
  return { data, error, loading, refetch };
}
