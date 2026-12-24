import { invoke } from "@tauri-apps/api/core";
import { CLIENT_HOST } from "@/host/clientHost";

/**
 * What Hexcore uses, in MB: the app and its webview, and inside the client also the pages' own
 * memory there, which belongs to the client's process and which the app can't see.
 */
export async function appMemoryMb(): Promise<number> {
  const app = await invoke<number>("app_memory_mb");
  const heap = CLIENT_HOST ? (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize : 0;
  return app + Math.round((heap ?? 0) / (1024 * 1024));
}
