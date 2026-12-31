import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { NO_ANSWER, noAnswerLog, wentUnanswered } from "@/lib/noAnswer";
import { readPace } from "@/lib/readPace";

const paced = readPace();

/**
 * Thin typed wrapper over the Rust LCU service. The frontend never talks to the
 * League client directly: every request goes through Tauri IPC, and the Rust
 * side owns the credentials from the lockfile.
 */

export type ConnectionState = "disconnected" | "connecting" | "connected";

export interface ConnectionStatus {
  state: ConnectionState;
  port: number | null;
  pid: number | null;
  websocket: boolean;
  message: string | null;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface LcuResponse<T = unknown> {
  status: number;
  body: T;
  elapsedMs: number;
}

export interface LcuEvent<T = unknown> {
  uri: string;
  eventType: "Create" | "Update" | "Delete";
  data: T;
}

export class LcuError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "LcuError";
  }
}

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function getStatus(): Promise<ConnectionStatus> {
  return invoke<ConnectionStatus>("lcu_status");
}

export async function reconnect(): Promise<void> {
  await invoke("lcu_reconnect");
}

export async function subscribe(prefixes: string[]): Promise<void> {
  await invoke("lcu_subscribe", { prefixes });
}

/** Raw request: never throws on HTTP error codes, only when no answer came. Used by the API console. */
export async function rawRequest<T = unknown>(
  method: HttpMethod,
  path: string,
  body?: unknown,
): Promise<LcuResponse<T>> {
  let asked = 0;
  const send = () => {
    asked = performance.now();
    return invoke<LcuResponse<T>>("lcu_request", { method, path, body: body ?? null });
  };
  try {
    return await paced(method === "GET", send, wentUnanswered);
  } catch (e) {
    if (!wentUnanswered(e)) throw e;
    // Not logInfo (lib/log): it needs this file.
    noAnswerLog(method, path, performance.now() - asked, (message) => void invoke("plugin:log|log", { level: 3, message }).catch(() => undefined));
    throw NO_ANSWER;
  }
}

/** Request that throws an LcuError for non-2xx responses. */
export async function request<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const res = await rawRequest<T>(method, path, body);
  if (res.status < 200 || res.status >= 300) {
    const msg =
      (res.body && typeof res.body === "object" && "message" in res.body
        ? String((res.body as { message: unknown }).message)
        : null) ?? `HTTP ${res.status}`;
    throw new LcuError(`${method} ${path}: ${msg}`, res.status, res.body);
  }
  return res.body;
}

export const lcu = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  del: <T>(path: string) => request<T>("DELETE", path),
};

export function onStatus(cb: (s: ConnectionStatus) => void): Promise<UnlistenFn> {
  return listen<ConnectionStatus>("lcu://status", (e) => cb(e.payload));
}

export function onEvent(cb: (e: LcuEvent) => void): Promise<UnlistenFn> {
  return listen<LcuEvent>("lcu://event", (e) => cb(e.payload));
}
