// Discord Rich Presence: shows what you're doing in League on your Discord
// profile. Talks to the Discord desktop app through its local pipe
// (src-tauri/src/discord.rs). Off by default; uses the app's own Discord application
// unless another ID is entered on the Discord page. Ideas from league-rpc (github.com/Its-Haze/league-rpc):
// skin art, KDA/CS and the match clock in game, the rank of the queue you're
// in, lobby size, away status and the TFT companion.
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { useChampions } from "@/hooks/useGameData";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl, lcuAssetUrl, profileIconUrl, rankEmblemUrl } from "@/lib/assets";
import { useGameData, useSkinNames } from "@/lib/gameData";
import { formatPhase, formatRank, isRanked } from "@/lib/format";
import { discordClientId } from "@/lib/discord";
import { isTauri } from "@/lib/lcu";
import type { ChampSelectSession, ChatMe, CurrentSummoner, RankedStats } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

/** What the presence shows (the fields the Discord page previews). */
export interface PresenceActivity {
  details?: string;
  state?: string;
  timestamps?: { start?: number };
  assets?: { large_image?: string; large_text?: string; small_image?: string; small_text?: string };
}

/** Last result of talking to Discord and what is being shown, for the Discord page. */
export const useDiscordStatus = create<{ state: "off" | "ok" | "error"; error: string | null; activity: PresenceActivity | null }>(() => ({
  state: "off",
  error: null,
  activity: null,
}));


/** src-tauri/src/commands.rs → live_game */
interface LiveGame {
  gameMode: string;
  gameTime: number;
  kills: number;
  deaths: number;
  assists: number;
  creepScore: number;
  level: number;
  skinNum: number;
}

interface Lobby {
  members?: unknown[];
  gameConfig?: { maxLobbySize?: number };
}

interface SkinFile {
  id: number;
  tilePath?: string;
  chromas?: { id: number }[];
}

/** TFT companion icon: the path may or may not carry the /lol-game-data/assets/ prefix ("…ASSETS/Loadouts/…"). */
function companionUrl(path: string | undefined): string | null {
  const rest = path?.split("ASSETS/")[1];
  return rest ? `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/${rest.toLowerCase()}` : null;
}

/** Discord allows about 5 updates per 20 seconds; changes are batched. */
const DEBOUNCE_MS = 2_000;
/** KDA and CS refresh this often during a game. */
const LIVE_POLL_MS = 10_000;

/** Ranked queue ids → the ranked-stats queue whose emblem to show. Anything else shows Solo/Duo. */
const RANKED_QUEUE: Record<number, string> = {
  420: "RANKED_SOLO_5x5",
  440: "RANKED_FLEX_SR",
  1100: "RANKED_TFT",
  1160: "RANKED_TFT_DOUBLE_UP",
  1130: "RANKED_TFT_TURBO",
};
const TFT_RANKED = ["RANKED_TFT", "RANKED_TFT_DOUBLE_UP", "RANKED_TFT_TURBO"];
const QUEUE_SHORT: Record<string, string> = {
  RANKED_SOLO_5x5: "Solo/Duo",
  RANKED_FLEX_SR: "Flex",
  RANKED_TFT: "TFT",
  RANKED_TFT_DOUBLE_UP: "TFT Double Up",
  RANKED_TFT_TURBO: "TFT Hyper Roll",
};

export function useDiscordPresence() {
  const enabled = useSettings((s) => s.discordRpc);
  const clientId = discordClientId(useSettings((s) => s.discordClientId));
  const showRank = useSettings((s) => s.discordShowRank);
  const connected = useConnection((s) => s.status.state === "connected");
  const active = isTauri() && enabled && !!clientId;

  const { phase, queue } = useGameflow();
  const champs = useChampions();
  const skinNames = useSkinNames();
  const { data: skinFile } = useGameData<Record<string, SkinFile>>(active ? "skins.json" : null);
  const inLobby = phase === "Lobby" || phase === "Matchmaking";
  const inGame = phase === "GameStart" || phase === "InProgress" || phase === "Reconnect";
  const isTft = queue?.gameMode === "TFT";

  const { data: me } = useLcuQuery<CurrentSummoner>(active ? "/lol-summoner/v1/current-summoner" : null, { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: ranked } = useLcuQuery<RankedStats>(active && showRank ? "/lol-ranked/v1/current-ranked-stats" : null, { refetchOn: ["/lol-ranked/v1/current-ranked-stats"] });
  const { data: chat } = useLcuQuery<ChatMe>(active && phase === "None" ? "/lol-chat/v1/me" : null, { refetchOn: ["/lol-chat/v1/me"] });
  const { data: lobby } = useLcuQuery<Lobby>(active && inLobby ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { data: companion } = useLcuQuery<{ selectedLoadoutItem?: { loadoutsIcon?: string; name?: string } }>(
    active && isTft ? "/lol-cosmetics/v1/inventories/tft/companions" : null,
    { retry: false },
  );
  const { data: cs } = useLcuQuery<ChampSelectSession>(active && phase === "ChampSelect" ? "/lol-champ-select/v1/session" : null, {
    retry: false,
    anew: true,
    refetchOn: ["/lol-champ-select/v1/session"],
  });
  const { data: game } = useLcuQuery<{ gameData?: { playerChampionSelections?: { championId: number; puuid?: string }[] } }>(
    active && inGame ? "/lol-gameflow/v1/session" : null,
    // Who plays what can come a moment after the game starts.
    { retry: false, anew: true, refetchOn: ["/lol-gameflow/v1/session"] },
  );

  // The game's own match data (KDA, CS, clock), polled while a game runs.
  const [live, setLive] = useState<LiveGame | null>(null);
  useEffect(() => {
    if (!active || !inGame) {
      setLive(null);
      return;
    }
    let alive = true;
    const poll = () =>
      void invoke<LiveGame | null>("live_game")
        .then((g) => alive && setLive(g))
        .catch(() => undefined);
    poll();
    const id = setInterval(poll, LIVE_POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [active, inGame]);

  // When the current phase began, for Discord's "elapsed" timer.
  const phaseStart = useRef<{ phase: string | undefined; at: number }>({ phase: undefined, at: Date.now() });
  if (phaseStart.current.phase !== phase) phaseStart.current = { phase, at: Date.now() };
  // In game the timer follows the match clock; only move it when it's off by a few seconds, so it doesn't jitter.
  const gameStart = useRef<number | null>(null);
  if (!inGame) gameStart.current = null;
  else if (live && live.gameTime > 0) {
    const start = Date.now() - live.gameTime * 1000;
    if (gameStart.current === null || Math.abs(gameStart.current - start) > 3000) gameStart.current = start;
  }

  // The champion and the skin picked in champion select (kept for the game, which only reports the skin number).
  let championId = 0;
  const pickedSkin = useRef<number>(0);
  if (phase === "ChampSelect" && cs) {
    const mine = cs.myTeam.find((p) => p.cellId === cs.localPlayerCellId);
    championId = mine?.championId || mine?.championPickIntent || 0;
    if (mine?.championId && mine.selectedSkinId) pickedSkin.current = mine.selectedSkinId;
  } else if (inGame && game?.gameData?.playerChampionSelections && me) {
    championId = game.gameData.playerChampionSelections.find((p) => p.puuid === me.puuid)?.championId ?? 0;
  } else if (!inGame) {
    pickedSkin.current = 0;
  }

  // Chroma id → its skin, so a chroma still finds the skin's artwork.
  const skinIndex = useMemo(() => {
    const byId = new Map<number, SkinFile>();
    const parent = new Map<number, number>();
    for (const s of Object.values(skinFile ?? {})) {
      byId.set(s.id, s);
      for (const c of s.chromas ?? []) parent.set(c.id, s.id);
    }
    return { byId, parent };
  }, [skinFile]);

  let skinId = 0;
  if (championId) {
    const fromSelect = pickedSkin.current && Math.floor(pickedSkin.current / 1000) === championId ? pickedSkin.current : 0;
    skinId = fromSelect || (live ? championId * 1000 + live.skinNum : phase === "ChampSelect" ? pickedSkin.current : 0);
  }
  const baseSkin = skinIndex.parent.get(skinId) ?? skinId;
  const skinArt = baseSkin && baseSkin % 1000 !== 0 ? lcuAssetUrl(skinIndex.byId.get(baseSkin)?.tilePath) : null;
  const championName = championId ? champs?.get(championId)?.name : undefined;
  const skinName = baseSkin % 1000 !== 0 ? skinNames?.get(skinId) ?? skinNames?.get(baseSkin) : undefined;

  // The emblem of the queue you're in (Flex in Flex, TFT in TFT), else Solo/Duo.
  const rankQueue = RANKED_QUEUE[queue?.id ?? 0] ?? (isTft ? "RANKED_TFT" : "RANKED_SOLO_5x5");
  const rank = ranked?.queues.find((q) => q.queueType === rankQueue);

  let activity: Record<string, unknown> | null = null;
  if (active && connected && phase) {
    const queueName = queue?.description;
    let details: string;
    let state: string | undefined = queueName;
    if (inGame && isTft) {
      details = t("Playing Teamfight Tactics");
      if (live?.level) state = [queueName, t("Level {n}", { n: live.level })].filter(Boolean).join(" · ");
    } else if (inGame && championName) {
      details = t("Playing {champion}", { champion: championName });
      if (live && live.gameTime > 0) state = [queueName, `${live.kills}/${live.deaths}/${live.assists} · ${live.creepScore} CS`].filter(Boolean).join(" · ");
    } else if (phase === "ChampSelect" && championName) {
      details = t("Picking {champion}", { champion: championName });
    } else if (phase === "None" && chat?.availability === "away") {
      details = t("Away");
      state = undefined;
    } else {
      details = formatPhase(phase);
      // Main menu: the client's status message when there is one (no queue to name).
      if (phase === "None") state = chat?.statusMessage?.trim() || undefined;
    }
    if (inLobby && lobby?.members?.length) {
      const size = `(${lobby.members.length}/${lobby.gameConfig?.maxLobbySize ?? 5})`;
      state = state ? `${state} ${size}` : size;
    }

    const assets: Record<string, string> = {};
    const companionArt = isTft ? companionUrl(companion?.selectedLoadoutItem?.loadoutsIcon) : null;
    if (companionArt) {
      assets.large_image = companionArt;
      assets.large_text = companion?.selectedLoadoutItem?.name ?? "Teamfight Tactics";
    } else if (championId) {
      assets.large_image = skinArt ?? championIconUrl(championId);
      assets.large_text = skinName ?? championName ?? "";
    } else if (me) {
      assets.large_image = profileIconUrl(me.profileIconId);
      assets.large_text = t("Level {n}", { n: me.summonerLevel });
    }
    if (showRank && rank && isRanked(rank.tier) && (isTft ? TFT_RANKED.includes(rankQueue) : !TFT_RANKED.includes(rankQueue))) {
      assets.small_image = rankEmblemUrl(rank.tier);
      assets.small_text = `${t(QUEUE_SHORT[rankQueue] ?? "Solo/Duo")}: ${formatRank(rank.tier, rank.division)} · ${rank.leaguePoints} LP`;
    }
    activity = {
      type: 0,
      details: details.slice(0, 128),
      ...(state ? { state: state.slice(0, 128) } : {}),
      timestamps: { start: Math.floor((gameStart.current ?? phaseStart.current.at) / 1000) },
      ...(Object.keys(assets).length ? { assets } : {}),
    };
  }

  const json = activity ? JSON.stringify(activity) : null;
  const sent = useRef<string | null | undefined>(undefined);

  // The Discord page previews what is (about to be) shown.
  useEffect(() => {
    useDiscordStatus.setState({ activity: json ? (JSON.parse(json) as PresenceActivity) : null });
  }, [json]);

  useEffect(() => {
    if (!isTauri()) return;
    if (!active) {
      // Turned off: clear what was shown, once.
      if (sent.current) void invoke("discord_set_activity", { clientId: clientId || "0", activity: null }).catch(() => undefined);
      sent.current = undefined;
      useDiscordStatus.setState({ state: "off", error: null });
      return;
    }
    const id = setTimeout(() => {
      if (json === sent.current) return;
      invoke("discord_set_activity", { clientId, activity: json ? JSON.parse(json) : null })
        .then(() => {
          sent.current = json;
          useDiscordStatus.setState({ state: "ok", error: null });
        })
        .catch((e) => {
          sent.current = undefined; // try again on the next change
          useDiscordStatus.setState({ state: "error", error: String(e instanceof Error ? e.message : e) });
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [active, clientId, json]);

  // Discord started after the app, or was restarted: retry every 30 seconds while failing.
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      if (useDiscordStatus.getState().state !== "error" || !json) return;
      invoke("discord_set_activity", { clientId, activity: JSON.parse(json) })
        .then(() => {
          sent.current = json;
          useDiscordStatus.setState({ state: "ok", error: null });
        })
        .catch(() => undefined);
    }, 30_000);
    return () => clearInterval(id);
  }, [active, clientId, json]);
}
