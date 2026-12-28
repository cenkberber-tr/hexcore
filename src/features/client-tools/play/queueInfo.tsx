// Queues, maps and positions: their names, pictures and facts.
import { lcuAssetUrl } from "@/lib/assets";
import type { GameQueue } from "@/lib/types";
import { t, tk } from "@/i18n";

/** The client's own pictures of Play and the lobby. */
export const PARTIES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default";

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

export interface QueueInfo extends GameQueue {
  gameSelectCategory?: string;
  gameSelectModeGroup?: string;
  gameSelectPriority?: number;
  isVisible?: boolean;
  maximumParticipantListSize?: number;
  isRanked?: boolean;
  pickMode?: string;
  minLevel?: number;
  allowablePremadeSizes?: number[];
  numPlayersPerTeam?: number;
  queueRewards?: { isXpEnabled?: boolean; isChampionPointsEnabled?: boolean };
}
const PICK_LABEL: Record<string, string> = {
  TeamBuilderDraftPickStrategy: tk("Lanes, picks and bans"),
  AllRandomPickStrategy: tk("Random champions"),
  SimulPickStrategy: tk("Blind pick"),
  TournamentPickStrategy: tk("Tournament draft"),
};
/** The client's full pick type names (a custom game's, by its code). */
export const PICK_NAME: Record<string, string> = {
  SimulPickStrategy: tk("Blind Pick"),
  BlindPickStrategy: tk("Blind Pick"),
  TeamBuilderDraftPickStrategy: tk("Draft Pick"),
  DraftModeSinglePickStrategy: tk("Draft Pick"),
  TournamentPickStrategy: tk("Tournament Draft"),
  AllRandomPickStrategy: tk("All Random"),
};
const MAP_LABEL: Record<number, string> = {
  11: tk("Summoner's Rift"),
  12: tk("Howling Abyss"),
  30: tk("Arena"),
};
/** Readable names for the client's gameMode codes; CLASSIC is just the map. */
const MODE_LABEL: Record<string, string> = {
  CLASSIC: "",
  ARAM: "ARAM",
  URF: "URF",
  ARURF: "URF",
  SWIFTPLAY: tk("Swiftplay"),
  KIWI: tk("ARAM: Mayhem"),
  CHERRY: tk("Arena"),
  PRACTICETOOL: tk("Practice Tool"),
  TUTORIAL_MODULE_1: tk("Tutorial"),
  TUTORIAL_MODULE_2: tk("Tutorial"),
  TUTORIAL_MODULE_3: tk("Tutorial"),
  TFT: "TFT",
  JADE: "Classic",
};
export const modeLabel = (gameMode: string) => {
  const m = MODE_LABEL[gameMode];
  return m === undefined ? gameMode.charAt(0) + gameMode.slice(1).toLowerCase() : m && t(m);
};
/** "Summoner's Rift · Swiftplay": where a queue is played and in which mode. */
export const queuePlace = (q: QueueInfo) => {
  const parts = [q.mapId !== undefined && MAP_LABEL[q.mapId] ? t(MAP_LABEL[q.mapId]!) : "", modeLabel(q.gameMode)].filter(Boolean);
  return [...new Set(parts)].join(" · ");
};
/**
 * What is worth knowing under a queue's name, on one line: a party limit, or else how champions are
 * picked. The level it needs is told by the lock of who doesn't have it.
 */
export function queueFact(q: QueueInfo): string {
  const party = Math.max(0, ...(q.allowablePremadeSizes ?? []));
  if (party === 1) return t("Solo only");
  // Only a limit below a full team is worth a line (Arena lists every size up to 18).
  if (party > 1 && party < 5) return t("Party of up to {n}", { n: party });
  const pick = q.pickMode && PICK_LABEL[q.pickMode];
  return pick ? t(pick) : "";
}
export interface MapInfo {
  id: number;
  gameMode: string;
  name: string;
  gameModeName?: string;
  gameModeDescription?: string;
  assets?: Record<string, string>;
}
/** Teamfight Tactics queues (gameMode TFT, group kTeamfightTactics). */
export const isTft = (q: QueueInfo) => q.gameMode === "TFT" || q.gameSelectModeGroup === "kTeamfightTactics";
export const asset = (raw?: string) => lcuAssetUrl(raw && !raw.startsWith("/") ? `/${raw}` : raw);
const LIGHT_POSITION_ICON = (p: string) =>
  `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/svg/position-${p.toLowerCase()}-light.svg`;
export const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"] as const;
export const POSITION_LABEL: Record<string, string> = {
  TOP: tk("Top"),
  JUNGLE: tk("Jungle"),
  MIDDLE: tk("Mid"),
  BOTTOM: tk("Bot"),
  UTILITY: tk("Support"),
  FILL: tk("Fill"),
};
/** The lobby's gold position icons; `light` is the white set used outside it (there is no white Fill). */
export function PositionIcon({ position, size = 22, light = false }: { position: string; size?: number; light?: boolean }) {
  if (!POSITION_LABEL[position]) return <span className="block h-2 w-2 rotate-45 border border-grey-2" />;
  const src = light && position !== "FILL" ? LIGHT_POSITION_ICON(position) : `${PARTIES}/icon-position-${position.toLowerCase()}.png`;
  return <img src={src} alt="" width={size} height={size} />;
}

/** The groups of a tab's queues. */
export const GROUP_LABEL: Record<string, string> = {
  tutorial: tk("Tutorial"),
  practice: tk("Practice Tool"),
  kSummonersRift: tk("Summoner's Rift"),
  kARAM: "ARAM",
  kAlternativeLeagueGameModes: tk("Rotating modes"),
};

/** The gold diamond on a priority position (one few players choose). */
export const PriorityMark = () => <span aria-hidden className="absolute right-[1px] top-[1px] h-[8px] w-[8px] rotate-45 border border-hex-black bg-gold-2" />;

/** The client's gold diamond with an "i": hovering it shows the mode's description. */
export function InfoMark({ text }: { text: string }) {
  return (
    <span title={text} className="inline-flex h-[20px] w-[20px] shrink-0 cursor-help items-center justify-center text-gold-2 transition-colors hover:text-gold-1">
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden>
        <path d="M10 1 19 10 10 19 1 10Z" fill="currentColor" />
        <circle cx="10" cy="6.4" r="1.35" fill="rgb(var(--hex-black))" />
        <rect x="8.8" y="8.6" width="2.4" height="6.2" rx=".6" fill="rgb(var(--hex-black))" />
      </svg>
    </span>
  );
}
