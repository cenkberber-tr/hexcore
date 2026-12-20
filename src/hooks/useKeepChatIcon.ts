// Re-applies an unowned icon to the chat presence after logins and client resets.
// Mounted once at the app root.
import { useEffect } from "react";
import { lcu, type LcuEvent } from "@/lib/lcu";
import type { ChatMe } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useProfileKeep } from "@/stores/profileKeep";

export function useKeepChatIcon() {
  const epoch = useConnection((s) => s.epoch);
  const connected = useConnection((s) => s.status.state === "connected");
  const addListener = useConnection((s) => s.addListener);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Debounced so a burst of presence updates triggers one check.
    const check = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const { keepChatIcon, chatIconId } = useProfileKeep.getState();
        if (!keepChatIcon || chatIconId === null) return;
        try {
          const me = await lcu.get<ChatMe>("/lol-chat/v1/me");
          if (me.icon !== chatIconId) await lcu.put("/lol-chat/v1/me", { icon: chatIconId });
        } catch {
          // Chat may not be ready right after login; the next event retries.
        }
      }, delay);
    };

    if (connected) check(4000); // give chat time to come up after (re)connecting
    const off = addListener((e: LcuEvent) => {
      if (e.uri === "/lol-chat/v1/me" && e.eventType !== "Delete") {
        const icon = (e.data as ChatMe | null)?.icon;
        const { keepChatIcon, chatIconId } = useProfileKeep.getState();
        if (keepChatIcon && chatIconId !== null && icon !== chatIconId) check(1500);
      }
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [epoch, connected, addListener]);
}
