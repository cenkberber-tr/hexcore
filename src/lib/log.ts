// A line in Hexcore's log file (Settings › Client and data › Data folders), for what can only
// be seen in a real game. Never names, ids of players or anything else personal.
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/lcu";

const INFO = 3;
const ERROR = 5;

export function logInfo(message: string) {
  if (isTauri()) void invoke("plugin:log|log", { level: INFO, message }).catch(() => undefined);
}

/** A page that crashed. Its text can say anything: a problem report cleans it (redact.rs). */
export function logError(message: string) {
  if (isTauri()) void invoke("plugin:log|log", { level: ERROR, message: message.replace(/\s*\n\s*/g, " | ").slice(0, 1500) }).catch(() => undefined);
}
