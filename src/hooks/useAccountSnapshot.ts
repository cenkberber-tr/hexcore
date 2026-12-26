// Keeps the saved account's snapshot fresh while it's signed in: on connect,
// then at most every 10 minutes outside of games. Unsaved accounts are skipped
// by the backend, so nothing is stored for them.
import { useEffect, useRef } from "react";
import { accounts, mergeSnapshot, snapshotComplete, takeSnapshot } from "@/lib/accounts";
import { invoke } from "@tauri-apps/api/core";
import { isTauri, lcu } from "@/lib/lcu";
import type { CurrentSummoner, RegionLocale } from "@/lib/types";
import { useLcuQuery } from "./useLcuQuery";
import { useGameflow } from "./useGameflow";
import { useConnection } from "@/stores/connection";

const EVERY_MS = 10 * 60 * 1000;
/** The last one was finished a little after its beat: without this every other beat came too early. */
const SLACK_MS = 60_000;

/**
 * A hand-added account that hasn't been linked yet (no PUUID) gets linked when
 * the Riot Client is signed in with its sign-in name, even if the user signed
 * in some other way.
 */
async function linkHandAdded(me: CurrentSummoner) {
  const list = await accounts.list();
  if (list.some((a) => a.puuid === me.puuid)) return;
  const username = await invoke<string | null>("riot_signed_in_username").catch(() => null);
  const match = username && list.find((a) => !a.puuid && a.username.toLowerCase() === username.toLowerCase());
  if (!match) return;
  const region = await lcu.get<RegionLocale>("/riotclient/region-locale").catch(() => null);
  await accounts.link(match.id, { puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, region: region?.region ?? "" });
}

export function useAccountSnapshot() {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });
  const { phase } = useGameflow();
  const last = useRef<{ puuid: string; at: number } | null>(null);
  const quiet = !phase || phase === "None" || phase === "Lobby" || phase === "EndOfGame";
  // When this League session (connection + account) began: the account's "last sign-in".
  const epoch = useConnection((s) => s.epoch);
  const session = useRef<{ epoch: number; puuid: string; at: number } | null>(null);
  if (me?.puuid && (session.current?.epoch !== epoch || session.current.puuid !== me.puuid)) {
    session.current = { epoch, puuid: me.puuid, at: Date.now() };
  }

  useEffect(() => {
    if (!isTauri() || !me?.puuid || !quiet) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const run = async () => {
      if (last.current?.puuid === me.puuid && Date.now() - last.current.at < EVERY_MS - SLACK_MS) return;
      try {
        await linkHandAdded(me);
        const prev = (await accounts.list()).find((a) => a.puuid === me.puuid)?.snapshot;
        const next = await takeSnapshot(me, session.current?.at);
        const stored = await accounts.setSnapshot(me.puuid, mergeSnapshot(prev, next));
        if (stored) window.dispatchEvent(new Event("accounts-changed"));
        if (snapshotComplete(next) || ++tries >= 20) {
          last.current = { puuid: me.puuid, at: Date.now() };
          tries = 0;
        } else {
          // The client loads champions, skins and the shop a while after sign-in: try again soon.
          retry = setTimeout(() => void run(), 15_000);
        }
      } catch {
        /* client busy or closing; the interval tries again */
      }
    };
    const first = setTimeout(() => void run(), 5000);
    const id = setInterval(() => void run(), EVERY_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(retry);
      clearInterval(id);
    };
  }, [me, quiet]);
}
