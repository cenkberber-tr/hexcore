import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/lcu";

/** A Discord application as Discord shows it: its name after "Playing" and its icon (null when it has none, shown as a "?"). */
export interface DiscordApp {
  name: string;
  icon: string | null;
}

const cache = new Map<string, DiscordApp | null>();

/** The Discord application for an ID (undefined while loading, null if Discord doesn't know the ID, "unreachable" if it can't be asked). */
export function useDiscordApp(clientId: string): DiscordApp | null | "unreachable" | undefined {
  const [app, setApp] = useState<DiscordApp | null | "unreachable" | undefined>(() => cache.get(clientId));
  useEffect(() => {
    if (!isTauri() || clientId.length < 15) {
      setApp(undefined);
      return;
    }
    if (cache.has(clientId)) {
      setApp(cache.get(clientId));
      return;
    }
    setApp(undefined);
    let alive = true;
    // Wait until the ID stops changing (typing or pasting).
    const id = setTimeout(() => {
      invoke<{ name?: string; icon?: string | null }>("discord_app_name", { clientId })
        .then((r) => {
          const found = r?.name ? { name: r.name, icon: r.icon ?? null } : null;
          cache.set(clientId, found);
          if (alive) setApp(found);
        })
        // Not kept: without a connection the ID may still be a good one.
        .catch((e) => alive && setApp(String((e as Error)?.message ?? e).includes("DISCORD_UNKNOWN_APP") ? null : "unreachable"));
    }, 500);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [clientId]);
  return app;
}
