// Profile › Match History, laid out like the client's (measured on the client at
// 1280×720): "Recent games (last 20)" on the left, one row per game (champion
// with its level, result and queue, spells, items, K/D/A, minions and gold, the
// map and when it was played); on the right the three most played champions of
// those games and the "Recent activity" meters (share of games per champion
// class). Everything comes from the client's own match history. A row opens the
// game in Player Lookup, where the detailed history lives.
//
// Motion: rows rise in one after another, the meters fill, the row hover border fades.

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { RequiresClient, RoundChampionIcon } from "@/components/league";
import { Slot, useLookup } from "@/components/Loadout";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import type { MatchGame, MatchHistory, MatchParticipantStats } from "@/lib/types";
import type { ReplayConfiguration } from "@/lib/replays";
import { useNav } from "@/stores/navigation";
import { t, tk } from "@/i18n";
import { ReplayRound } from "../postgame/RoundButton";
import type { SearchedPlayer } from "./ProfileOverview";

const MH = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-match-history/global/default";
const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
const masteryCrestUrl = (level: number) => `${SHARED}/mastery-${Math.max(1, Math.min(10, level))}.png`;

/** The client's six champion classes, in its order, with its icons. */
const ROLES = [
  { id: "fighter", label: tk("Fighter") },
  { id: "tank", label: tk("Tank") },
  { id: "mage", label: tk("Mage") },
  { id: "assassin", label: tk("Assassin") },
  { id: "support", label: tk("Support") },
  { id: "marksman", label: tk("Marksman") },
] as const;

/** Map names without a map skin (skins such as Koeshin Pass come from the client's map list). */
const MAP_NAME: Record<number, string> = { 11: tk("Summoner's Rift"), 12: tk("Howling Abyss"), 30: tk("Arena") };

interface MapEntry {
  id: number;
  gameMutator: string;
  name: string;
}

type Stats = MatchParticipantStats & { gameEndedInEarlySurrender?: boolean; roleBoundItem?: number };
type Game = MatchGame & { gameModeMutators?: string[] };

function useMapName() {
  const { data: maps } = useLcuQuery<MapEntry[]>("/lol-maps/v2/maps", { retry: false });
  return (g: Game) => {
    const mutators = (g.gameModeMutators ?? []).map((m) => m.toLowerCase());
    const skin = mutators.length ? maps?.find((m) => m.id === g.mapId && m.gameMutator && mutators.includes(m.gameMutator.toLowerCase())) : undefined;
    return skin?.name ?? (MAP_NAME[g.mapId] ? t(MAP_NAME[g.mapId]!) : "");
  };
}

const duration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const date = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

function Row({ g, index, onOpen, replays }: { g: Game; index: number; onOpen: () => void; replays?: ReplayConfiguration }) {
  const queues = useQueueNames();
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const mapName = useMapName();
  const rise = useTransition(DURATION.size, { delay: Math.min(index, 10) * 0.035 });
  const p = g.participants[0]!;
  const s = p.stats as Stats;
  const remake = !!s.gameEndedInEarlySurrender;
  const queue = queues?.get(g.queueId);
  const slots = [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6];
  const [seen, setSeen] = useState(false);
  return (
    // A div, not a button: the replay button sits inside the row as in the client.
    <motion.div
      role="button"
      tabIndex={0}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={rise}
      onViewportEnter={() => setSeen(true)}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      title={t("Show this match in Match History")}
      className="relative grid h-[88px] w-full cursor-pointer grid-cols-[60px_136px_auto_minmax(0,1fr)_34px] items-center gap-x-[21px] border border-transparent border-b-hex-line/60 text-left outline-none transition-colors duration-200 hover:border-[#785a28] hover:bg-[#1e2328]/30 focus-visible:border-[#785a28]"
    >
      <span className="relative h-[60px] w-[60px]">
        <RoundChampionIcon id={p.championId} size={60} />
        <span className="absolute -bottom-[2px] -right-[2px] flex h-[20px] w-[20px] items-center justify-center rounded-full border border-[#785a28] bg-[#010a13] text-[11px] font-bold text-[#f0e6d2]">
          {s.champLevel}
        </span>
      </span>
      <span className="min-w-0">
        <span className={`block font-display text-[14px] font-bold uppercase tracking-[0.06em] ${remake ? "text-grey-1" : s.win ? "text-[#0acbe6]" : "text-[#e84057]"}`}>
          {remake ? t("Remake") : s.win ? t("Victory") : t("Defeat")}
        </span>
        <span className="block truncate text-[12px] text-[#a09b8c]">{g.gameType === "CUSTOM_GAME" ? t("Custom") : queue?.description || queue?.name || g.gameMode}</span>
        <span className="mt-[4px] flex gap-[2px]">
          <Slot entry={spells?.get(p.spell1Id)} size={19} />
          <Slot entry={spells?.get(p.spell2Id)} size={19} />
        </span>
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-[10px]">
          <span className="flex border border-[#3c3c41] bg-[#010a13]/60">
            {slots.map((id, i) => (
              <span key={i} className="h-[32px] w-[32px] border-r border-[#1e2328] last:border-r-0">
                {id ? <Slot entry={items?.get(id)} size={32} /> : null}
              </span>
            ))}
          </span>
          {/* The boots a role quest gives in Summoner's Rift, beside the bag as in the client. */}
          {s.roleBoundItem ? (
            <span className="h-[34px] w-[34px] border border-[#3c3c41]">
              <Slot entry={items?.get(s.roleBoundItem)} size={32} />
            </span>
          ) : null}
        </span>
        <span className="mt-[7px] flex items-center justify-between pl-[25px] pr-[6px] font-display text-[15px] font-bold tabular-nums text-[#a09b8c]">
          <span>
            {s.kills} / {s.deaths} / {s.assists}
          </span>
          <span className="flex items-center gap-[3px]">
            {s.totalMinionsKilled + s.neutralMinionsKilled}
            <img src={`${MH}/icon_minions.png`} alt={t("Minions")} className="relative top-[1px] h-[14px] w-[13px] opacity-60" />
          </span>
          <span className="flex items-center gap-[3px]">
            {formatNumber(s.goldEarned)}
            <img src={`${MH}/icon_gold.png`} alt={t("Gold")} className="h-[13px] w-[16px] opacity-60" />
          </span>
        </span>
      </span>
      {/* The client keeps the map close to the role item's box, further from a plain item bar. */}
      <span className={`min-w-0 whitespace-nowrap text-[12px] text-[#a09b8c] ${s.roleBoundItem ? "" : "ml-[19px]"}`}>
        <span className="block truncate">{mapName(g)}</span>
        <span className="mt-[10px] block tabular-nums">
          {duration(g.gameDuration)} <span className="px-[3px]">•</span> {date(g.gameCreation)}
        </span>
      </span>
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="flex justify-center">
        {replays?.isReplaysEnabled && <ReplayRound game={g} config={replays} active={seen} />}
      </span>
    </motion.div>
  );
}

function Summary({ games, puuid }: { games: Game[]; puuid: string | null }) {
  const champs = useChampions();
  const fill = useTransition(DURATION.morph, { delay: 0.2 });
  const { data: masteries } = useLcuQuery<{ championId: number; championLevel: number }[]>(
    puuid ? `/lol-champion-mastery/v1/${encodeURIComponent(puuid)}/champion-mastery` : "/lol-champion-mastery/v1/local-player/champion-mastery",
    { retry: false },
  );
  const top = useMemo(() => {
    const n = new Map<number, number>();
    for (const g of games) n.set(g.participants[0]!.championId, (n.get(g.participants[0]!.championId) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  }, [games]);
  const roles = useMemo(() => {
    const n = new Map<string, number>();
    for (const g of games) {
      const role = champs?.get(g.participants[0]!.championId)?.roles?.[0];
      if (role) n.set(role, (n.get(role) ?? 0) + 1);
    }
    return n;
  }, [games, champs]);
  const levelOf = (id: number) => masteries?.find((m) => m.championId === id)?.championLevel ?? 0;
  return (
    <aside className="flex w-[262px] shrink-0 flex-col items-center pt-[67px]">
      <h3 className="font-display text-[13px] font-bold uppercase tracking-[0.06em] text-[#f0e6d2]">{t("Recently played champions")}</h3>
      <div className="mt-[16px] flex gap-[16px]">
        {top.map(([id, n]) => {
          const level = levelOf(id);
          return (
            // As the client: a 67px portrait, the mastery crest over its lower edge, the share at the bottom of a 137px column.
            <div key={id} className="relative h-[137px] w-[67px]" title={champs?.get(id)?.name}>
              <GameImage src={championIconUrl(id)} alt={champs?.get(id)?.name ?? ""} className="absolute left-0 top-0 h-[67px] w-[67px] border border-[#785a28] object-cover" />
              {level > 0 && (
                <img
                  src={masteryCrestUrl(level)}
                  alt=""
                  draggable={false}
                  className="absolute"
                  style={{ top: level >= 5 && level <= 9 ? 36 : 40, width: level >= 10 ? 62 : 67, left: level >= 10 ? 2 : 0 }}
                />
              )}
              <span className="absolute inset-x-0 bottom-0 text-center font-display text-[17px] font-bold italic text-[#a09b8c]">{Math.round((n / games.length) * 100)}%</span>
            </div>
          );
        })}
      </div>
      <p className="mt-[8px] text-[12px] text-[#a09b8c]">{t("% of games played")}</p>
      <div className="my-[22px] h-px w-[240px] bg-gradient-to-r from-transparent via-hex-line to-transparent" />
      <h3 className="font-display text-[13px] font-bold uppercase tracking-[0.06em] text-[#f0e6d2]">{t("Recent activity")}</h3>
      <div className="mt-[18px] flex gap-[26px]">
        {ROLES.map((r) => {
          const share = games.length ? (roles.get(r.id) ?? 0) / games.length : 0;
          return (
            <div key={r.id} className="flex flex-col items-center gap-[10px]" title={`${t(r.label)}: ${Math.round(share * 100)}%`}>
              {/* The client's vertical meter: a dark tube that fills teal from the bottom. */}
              <span className="relative block h-[90px] w-[8px] border border-[#3c3c41] bg-[#010a13]">
                <motion.span
                  className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#005a82] to-[#0acbe6]"
                  initial={{ height: 0 }}
                  animate={{ height: `${share * 100}%` }}
                  transition={{ ...fill, ease: EASE }}
                />
              </span>
              <img src={`${MH}/roleicon-${r.id}.png`} alt={t(r.label)} className="h-[18px] w-[18px] object-contain opacity-80" />
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function Matches() {
  const searched = useNav((s) => s.view.player as SearchedPlayer | undefined);
  const puuid = searched?.puuid ?? null;
  const { data, error, loading } = useLcuQuery<MatchHistory>(
    puuid
      ? `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=19`
      : "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19",
    { retry: false, refetchOn: ["/lol-end-of-game/v1/eog-stats-block"] },
  );
  const { data: replays } = useLcuQuery<ReplayConfiguration>("/lol-replays/v1/configuration", { refetchOn: ["/lol-replays/v1/configuration"] });
  const games = useMemo(() => ((data?.games.games ?? []) as Game[]).filter((g) => g.participants.length).slice(0, 20), [data]);
  const open = (g: Game) =>
    useNav.getState().go("player-lookup", searched ? { focusGameId: g.gameId, lookupRiotId: searched.riotId, lookupPuuid: searched.puuid } : { focusGameId: g.gameId });
  return (
    // Full bleed: the list scrolls inside, the summary on the right stays.
    <div className="relative -mx-6 -my-5 flex h-[calc(100vh-118px)] min-h-[560px] gap-[20px] pl-[35px] pr-[33px]">
      <section className="flex min-w-0 flex-1 flex-col pt-[25px]">
        <h2 className="font-display text-[16px] font-bold uppercase tracking-[0.05em] text-[#f0e6d2]">{t("Recent games (last 20)")}</h2>
        <div className="mt-[12px] flex border-b border-hex-line/60">
          <span className="relative pb-[6px] pl-[14px] pr-[14px] text-[13px] font-bold text-[#f0e6d2]">
            {t("General")}
            <span className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-[#c8aa6e]" />
          </span>
        </div>
        <div className="-mr-[12px] min-h-0 flex-1 overflow-y-auto pr-[12px] pt-[6px]">
          {loading && !data ? (
            <div className="flex h-40 items-center justify-center">
              <Spinner size={24} />
            </div>
          ) : error && !data ? (
            <p className="pt-6 text-center text-[13px] text-grey-1">{t("Could not load the match history.")}</p>
          ) : games.length === 0 ? (
            <p className="pt-6 text-center text-[13px] text-grey-1">{t("We didn't find any matches for this player.")}</p>
          ) : (
            games.map((g, i) => <Row key={g.gameId} g={g} index={i} onOpen={() => open(g)} replays={replays} />)
          )}
        </div>
      </section>
      {games.length > 0 && <Summary games={games} puuid={puuid} />}
    </div>
  );
}

export default function ProfileMatches() {
  return (
    <RequiresClient>
      <Matches />
    </RequiresClient>
  );
}
