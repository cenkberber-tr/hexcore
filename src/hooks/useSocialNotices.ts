// A Windows notification when a friend writes or invites you while neither Hexcore nor the client is in
// front. Not during champion select or a game, and not for muted chats. Run by the Engine, in the app's own
// window, which is there also while the UI is in the client.
import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { freshChats, type ChatState } from "@/lib/chatNews";
import { isPlaying } from "@/lib/gamePhase";
import { lcu } from "@/lib/lcu";
import { useAutomation } from "@/stores/automation";
import { useConnection } from "@/stores/connection";
import { useSettings } from "@/stores/settings";
import { desktopNotify } from "./useFriendAlertWatcher";
import { t } from "@/i18n";

const CONVERSATIONS = "/lol-chat/v1/conversations";
const INVITES = "/lol-lobby/v2/received-invitations";
interface Invite { invitationId: string; state: string; fromSummonerId?: number; fromSummonerName?: string }

/** Unknown counts as in front: no notice is better than one over what is being looked at. */
const inFront = () => invoke<boolean>("app_in_front").catch(() => true);

export function useSocialNotices() {
  const on = useSettings((s) => s.notifyOnSocial);
  const { phase } = useGameflow();
  const quiet = useRef(false);
  quiet.current = isPlaying(phase);
  const epoch = useConnection((s) => s.epoch);
  const { data: chats } = useLcuQuery<(ChatState & { type: string })[]>(on ? CONVERSATIONS : null, { retry: false, refetchOn: [CONVERSATIONS] });
  const { data: me } = useLcuQuery<{ id: string }>(on ? "/lol-chat/v1/me" : null, { retry: false });
  const { data: invites } = useLcuQuery<Invite[]>(on ? INVITES : null, { retry: false, refetchOn: [INVITES] });

  const seen = useRef<Map<string, string> | null>(null);
  const told = useRef<Set<string> | null>(null);
  // Another account, or the client again: what is there then is no news.
  useEffect(() => {
    seen.current = null;
    told.current = null;
  }, [epoch, on]);

  useEffect(() => {
    if (!chats || !me) return;
    const first = !seen.current;
    seen.current ??= new Map();
    const fresh = freshChats(seen.current, chats.filter((c) => c.type === "chat"), me.id, first);
    if (!fresh.length || quiet.current) return;
    void inFront().then((front) => {
      if (front) return;
      // Hidden account info is for streams: who wrote, not what.
      const hide = useSettings.getState().hideAccountInfo;
      for (const c of fresh) desktopNotify(c.gameName || c.name || t("New message"), hide ? t("New message") : c.lastMessage!.body.slice(0, 160));
    });
  }, [chats, me]);

  useEffect(() => {
    if (!invites) return;
    const first = !told.current;
    const known = (told.current ??= new Set());
    const fresh = invites.filter((i) => i.state === "Pending" && !known.has(i.invitationId));
    for (const i of fresh) known.add(i.invitationId);
    // Automation answers them by itself.
    if (first || !fresh.length || quiet.current || useAutomation.getState().inviteAction !== "off") return;
    void inFront().then(async (front) => {
      if (front) return;
      for (const i of fresh) {
        const who = i.fromSummonerId ? await lcu.get<{ gameName?: string }>(`/lol-summoner/v1/summoners/${i.fromSummonerId}`).catch(() => null) : null;
        desktopNotify(t("Game invite"), t("{name} invites you to a game.", { name: who?.gameName || i.fromSummonerName || t("A friend") }));
      }
    });
  }, [invites]);
}
