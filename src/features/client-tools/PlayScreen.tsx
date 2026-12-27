// Lobby screens laid out like the League client:
//  - PlayScreen (not in a lobby): category tabs (PvP / vs AI / Training), game
//    type cards with the client's own map art on the left, that type's queues
//    as a radio list on the right, and a centred Confirm button.
//  - PartyLobby (in a matchmade lobby): a row of tall member cards with icon,
//    level, crown and position picks, open slots with "+", and a bottom bar with
//    leave on the left and the big Find Match button in the middle.
// Queue grouping comes from each queue's gameSelectCategory / gameSelectModeGroup /
// gameSelectPriority (/lol-game-queues/v1/queues, patch 16.23). Position picks:
// PUT /lol-lobby/v2/lobby/members/localMember/position-preferences.
import { ArtBack } from "@/components/ArtBack";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { english } from "@/components/EnglishWords";
import { ArrowDownUp, Bookmark, Check, Crown, Dumbbell, Eye, GraduationCap, Lock, Play, Plus, Search, Terminal, UserMinus, UserPlus, Users, X } from "lucide-react";
import { CREST_ICON_SHARE, RankedCrest, SummonerIcon } from "@/components/league";
import { ConfirmDialog, GameImage, shownImages, Spinner, Toggle, useEscape } from "@/components/ui";
import { XButton } from "@/components/XButton";
import { useSummoners } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { centredOrder } from "@/lib/partyOrder";
import { challengeArtUrl, lcuAssetUrl, levelFrameUrl, profileIconUrl, rankEmblemUrl } from "@/lib/assets";
import { errorMessage, formatRank, isRanked } from "@/lib/format";
import { useChallengeTexts, useGameData, useQueueNames } from "@/lib/gameData";
import { pickLane } from "@/lib/lanePicks";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import type { GameQueue, Lobby, LobbyMember, RankedStats, SearchState } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useAutomation } from "@/stores/automation";
import { useLobbySetup } from "@/stores/lobbySetup";
import { useSavedLobbies, type SavedLobbyMember } from "@/stores/savedLobbies";
import { PenaltyDialog } from "./PenaltyDialog";
import { createPracticeTool, CustomGameForm, LOBBY_WAIT_MS, SavedLobbiesPanel, useCustomGame } from "./CustomGame";
import { QuickPicks, QuickPlayPicker } from "./QuickPlaySlots";
import { JoinCustomList, useJoinCustom } from "./JoinCustom";
import { autofillNote, canStartQueue, canWatch, isFull, lockReason, longestPenalty, hidesSecond, missingPositions, partyWarnings, penaltyClock, penaltyText, whyNotStart, type AutofillData } from "@/lib/lobbyRules";
import { HoverTip } from "@/components/HoverTip";
import { LobbyNotes, ModeRewards, useCountdown, useEligibility, useMemberHover, useMemberMenu, type LobbyNote, type MemberMenu } from "./lobbyParts";
import { LobbyChat } from "./LobbyChat";
import { VideoLayers } from "@/components/VideoLayers";
import { ArrowFooter } from "@/components/ArrowFooter";
import { t, tk, useLang } from "@/i18n";
import { useNav } from "@/stores/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { fold } from "@/lib/searchText";
import { EASE, FadeSwitch, Pop, useReduceMotion } from "@/components/motion";

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

interface QueueInfo extends GameQueue {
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

const modeLabel = (gameMode: string) => {
  const m = MODE_LABEL[gameMode];
  return m === undefined ? gameMode.charAt(0) + gameMode.slice(1).toLowerCase() : m && t(m);
};

/** "Summoner's Rift · Swiftplay": where a queue is played and in which mode. */
const queuePlace = (q: QueueInfo) => {
  const parts = [q.mapId !== undefined && MAP_LABEL[q.mapId] ? t(MAP_LABEL[q.mapId]!) : "", modeLabel(q.gameMode)].filter(Boolean);
  return [...new Set(parts)].join(" · ");
};

/** Short facts shown under a queue's name: how champions are picked, party size, level needed. */
function queueFacts(q: QueueInfo): string[] {
  const out: string[] = [];
  const pick = q.pickMode && PICK_LABEL[q.pickMode];
  if (pick) out.push(t(pick));
  const party = Math.max(0, ...(q.allowablePremadeSizes ?? []));
  if (party === 1) out.push(t("Solo only"));
  // Only a limit below a full team is worth a line (Arena lists every size up to 18).
  else if (party > 1 && party < 5) out.push(t("Party of up to {n}", { n: party }));
  if ((q.minLevel ?? 0) > 1) out.push(t("Level {n}+", { n: q.minLevel! }));
  return out;
}

interface MapInfo {
  id: number;
  gameMode: string;
  name: string;
  gameModeName?: string;
  gameModeDescription?: string;
  assets?: Record<string, string>;
}

/** Teamfight Tactics queues (gameMode TFT, group kTeamfightTactics). */
const isTft = (q: QueueInfo) => q.gameMode === "TFT" || q.gameSelectModeGroup === "kTeamfightTactics";

const asset = (raw?: string) => lcuAssetUrl(raw && !raw.startsWith("/") ? `/${raw}` : raw);

const LIGHT_POSITION_ICON = (p: string) =>
  `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/svg/position-${p.toLowerCase()}-light.svg`;
const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"] as const;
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


/* ------------------------------------------------------------------ */
/* Play screen                                                         */
/* ------------------------------------------------------------------ */

const CATEGORIES = [
  { id: "kPvP", label: tk("PvP") },
  { id: "kVersusAI", label: tk("Co-op vs. AI") },
  { id: "training", label: tk("Training") },
  { id: "custom", label: tk("Create Custom") },
  { id: "join", label: tk("Join Custom") },
  { id: "saved", label: tk("Saved lobbies") },
  { id: "advanced", label: tk("Advanced") },
] as const;
type Category = (typeof CATEGORIES)[number]["id"];

const GROUP_LABEL: Record<string, string> = {
  tutorial: tk("Tutorial"),
  practice: tk("Practice Tool"),
  kSummonersRift: tk("Summoner's Rift"),
  kARAM: "ARAM",
  kAlternativeLeagueGameModes: tk("Rotating modes"),
};

/**
 * `onClose`: opened from a party lobby's Back to pick another mode: X goes back to the lobby,
 * and so does a mode confirmed here (the party moves to it).
 */
export function PlayScreen({ onClose }: { onClose?: () => void } = {}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: queues } = useLcuQuery<QueueInfo[]>("/lol-game-queues/v1/queues");
  const { data: maps } = useLcuQuery<MapInfo[]>("/lol-maps/v2/maps");
  const names = useQueueNames();
  const savedCount = useSavedLobbies((s) => s.lobbies.length);
  // Kept in a store for this session so the screen comes back as you left it after a game.
  const { category: savedCategory, group, queueId, setPlay } = useLobbySetup();
  const category: Category = CATEGORIES.some((c) => c.id === savedCategory) ? (savedCategory as Category) : "kPvP";
  const setQueueId = (id: number | null) => setPlay({ queueId: id });
  const [busy, setBusy] = useState(false);
  const [savingLobby, setSavingLobby] = useState(false);
  const reduceMotion = useReduceMotion();

  const available = useMemo(
    () =>
      (queues ?? []).filter(
        (q) =>
          // What you can't play yet shows too, locked, as in the client.
          (q.queueAvailability === "Available" || q.queueAvailability === "DoesntMeetRequirements") &&
          !q.isCustom &&
          q.isVisible !== false &&
          q.gameSelectCategory === category &&
          !isTft(q) &&
          // The Classic (JADE) queues aren't offered anywhere in the app.
          q.gameMode !== "JADE" &&
          q.gameSelectModeGroup !== "kJade",
      ),
    [queues, category],
  );
  const groups = useMemo(() => {
    const m = new Map<string, QueueInfo[]>();
    for (const q of available) {
      const g = q.gameSelectModeGroup ?? `map${q.mapId}`;
      m.set(g, [...(m.get(g) ?? []), q]);
    }
    for (const list of m.values()) list.sort((a, b) => (b.gameSelectPriority ?? 0) - (a.gameSelectPriority ?? 0));
    return [...m.entries()].sort((a, b) => (b[1][0]?.gameSelectPriority ?? 0) - (a[1][0]?.gameSelectPriority ?? 0));
  }, [available]);

  // Training, as in the client: the tutorial (its three parts as the queues) and the Practice Tool
  // (a custom queue, created as a private custom game).
  const trainingGroups = useMemo(() => {
    const tutorials = (queues ?? [])
      .filter((q) => q.gameMode.startsWith("TUTORIAL_MODULE") && q.queueAvailability === "Available")
      .sort((a, b) => a.id - b.id);
    const practiceQueue = (queues ?? []).find((q) => q.gameMode === "PRACTICETOOL" && q.isCustom && q.queueAvailability === "Available");
    const out: [string, QueueInfo[]][] = [];
    if (tutorials.length) out.push(["tutorial", tutorials]);
    if (practiceQueue) out.push(["practice", [practiceQueue]]);
    return out;
  }, [queues]);
  const cardGroups = category === "training" ? trainingGroups : groups;

  // A queue chosen elsewhere (e.g. "Play Ranked" on the home page) picks its own group.
  const activeGroup =
    cardGroups.find(([g]) => g === group) ?? cardGroups.find(([, list]) => list.some((q) => q.id === queueId)) ?? cardGroups[0];
  const options = activeGroup?.[1] ?? [];
  const eligibility = useEligibility(!!onClose, category === "kPvP" || category === "kVersusAI");
  const myId = useLcuQuery<{ summonerId: number }>("/lol-summoner/v1/current-summoner", { keep: true }).data?.summonerId ?? 0;
  const lockNames = useSummoners([...eligibility.values()].flatMap((e) => (e.restrictions ?? []).flatMap((r) => r.summonerIds ?? [])));
  /** Why a queue can't be played, or "". */
  const lockOf = (q: QueueInfo): string =>
    lockReason(eligibility.get(q.id), (id) => lockNames.get(id)?.gameName, myId) || (q.queueAvailability === "DoesntMeetRequirements" ? t("You haven't unlocked this mode yet.") : "");
  const open = options.filter((q) => !lockOf(q));
  const selected = open.find((q) => q.id === queueId) ?? open[0] ?? options[0];
  const selectedLocked = !!selected && !!lockOf(selected);

  const label = (q: QueueInfo) => names?.get(q.id)?.description || names?.get(q.id)?.name || q.description || q.name;

  async function confirm() {
    if (!selected) return;
    setBusy(true);
    try {
      const body = { queueId: selected.id };
      await lcu.post("/lol-lobby/v2/lobby", body);
      useLobbySetup.getState().setLastLobby({ label: label(selected), body });
      // Stay busy until the lobby replaces this screen (the client takes a moment to report
      // it), so the screen doesn't come back to life in between; a fallback ends it.
      window.setTimeout(() => setBusy(false), LOBBY_WAIT_MS);
      onClose?.();
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
      setBusy(false);
    }
  }

  // Training: a tutorial part is a normal lobby on its own queue (TUTORIAL_MODULE_1..3, ids
  // 2000/2010/2020 on patch 16.23); the Practice Tool is a private custom game.
  async function startTraining() {
    if (!selected) return;
    setBusy(true);
    try {
      if (activeGroup?.[0] === "practice") await createPracticeTool(queues);
      else await lcu.post("/lol-lobby/v2/lobby", { queueId: selected.id });
      // Stay busy until the lobby replaces this screen (the client takes a moment to report
      // it), so the screen doesn't come back to life in between; a fallback ends it.
      window.setTimeout(() => setBusy(false), LOBBY_WAIT_MS);
      onClose?.();
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
      setBusy(false);
    }
  }
  // Create Custom keeps its form here, so the shared footer's Confirm and Save act on it.
  const custom = useCustomGame();
  const join = useJoinCustom(category === "join", onClose);

  const lang = useLang();
  const nav = useNav();
  const mapOf = (q: QueueInfo | undefined) =>
    q && ((maps ?? []).find((x) => x.id === q.mapId && x.gameMode === q.gameMode) ?? (maps ?? []).find((x) => x.id === q.mapId));
  // Training modes have entries of their own; another mode's art on the same map would be wrong.
  const mapOfMode = (q: QueueInfo | undefined) => q && (maps ?? []).find((x) => x.id === q.mapId && x.gameMode === q.gameMode);
  const isGameSelect = category === "kPvP" || category === "kVersusAI" || category === "training";
  // The footer (close, Confirm, save) on every screen that ends in creating a lobby.
  const hasFooter = isGameSelect || category === "custom" || category === "join";
  const footerBusy = category === "custom" ? custom.busy : category === "join" ? join.busy : busy;
  // A full game can only be watched, as in the client.
  const watchOnly = !!join.game && isFull(join.game) && canWatch(join.game);
  const canConfirm = category === "custom" ? !!custom.mode : category === "join" ? !!join.game && (!isFull(join.game) || watchOnly) : !!selected && !selectedLocked;
  const canSave = category === "custom" ? !!custom.mode : category !== "training" && !!selected;
  const onConfirm = () => void (category === "join" ? join.game && join.join(join.game, watchOnly) : category === "custom" ? custom.create() : category === "training" ? startTraining() : confirm());
  const onSave = () => (category === "custom" ? custom.setSaving(true) : setSavingLobby(true));

  return (
    <div className="relative flex h-full flex-col">
      {/* The client's game select tabs: PvP / Co-op vs. AI / Training | Hexcore's own. */}
      <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch pl-[29px] pr-[14px]">
        {CATEGORIES.map((c) => (
          <Fragment key={c.id}>
            {c.id === "custom" && <span className="my-auto ml-[4px] mr-[20px] h-[14px] border-l border-gold-5" />}
            <button
              type="button"
              onClick={() => {
                if (c.id !== category) setPlay({ category: c.id, group: null, queueId: null });
              }}
              className={`relative mr-[16px] flex items-center gap-1.5 whitespace-nowrap font-display text-[12px] font-bold uppercase tracking-[0.07em] transition-colors duration-150 ${
                category === c.id ? "text-gold-1" : "text-gold-soft hover:text-gold-1"
              }`}
            >
              {english(t(c.label))}
              {c.id === "saved" && savedCount > 0 && (
                <span className="border border-gold-5/60 bg-gold-6/30 px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none text-gold-1">{savedCount}</span>
              )}
              {category === c.id && (
                <motion.span
                  layoutId={`play-category-underline-${rail}`}
                  className="absolute inset-x-0 bottom-[6px] h-[2px] bg-gold-1/80"
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 480, damping: 38 }}
                />
              )}
            </button>
          </Fragment>
        ))}
        {/* Where the client has its tournament button: Hexcore's auto-accept. */}
        <div className="ml-auto flex shrink-0 items-center whitespace-nowrap">
          <AutoAcceptToggle />
        </div>
      </nav>

      <FadeSwitch id={category} className="relative min-h-0 flex-1">
        {isGameSelect ? (
          !queues ? (
            <div className="flex h-64 items-center justify-center">
              <Spinner size={24} />
            </div>
          ) : cardGroups.length === 0 ? (
            <div className="p-8 text-center text-[13px] text-grey-faint">{t("No queues are open in this category right now.")}</div>
          ) : (
            <GameTypeCards
              key={category}
              groups={cardGroups}
              activeGroup={activeGroup?.[0]}
              selected={selected}
              mapOf={category === "training" ? mapOfMode : mapOf}
              upper={lang === "en"}
              label={label}
              lockOf={category === "training" ? undefined : lockOf}
              extras={category === "training" ? TRAINING_EXTRAS : undefined}
              onGroup={(g) => setPlay({ group: g, queueId: null })}
              onQueue={(id) => setQueueId(id)}
            />
          )
        ) : category === "custom" ? (
          // Laid out like the client's Create Custom: no frame, the footer over its bottom edge.
          <div className="absolute inset-0 overflow-y-auto pb-[72px] [scrollbar-gutter:stable]">
            <CustomGameForm game={custom} upper={lang === "en"} />
          </div>
        ) : category === "join" ? (
          <JoinCustomList state={join} />
        ) : (
          <div className="absolute inset-0 overflow-y-auto px-[17px] pb-5 pt-3 [scrollbar-gutter:stable]">
            <div className="lol-panel overflow-hidden">
              {category === "saved" ? (
                <SavedLobbiesPanel />
              ) : (
                <AdvancedQueuePanel queues={queues} names={names} />
              )}
            </div>
          </div>
        )}
      </FadeSwitch>

      {/* The client's game select footer: the arrow footer (close and Confirm), with Hexcore's
          save just outside it on the right (kept, dimmed, where there's nothing to save). */}
      <Pop show={hasFooter} className="pointer-events-none absolute inset-x-0 bottom-[18px] z-10 flex h-[44px] items-center justify-center">
        <div className="pointer-events-auto">
          <ArrowFooter
            label={category !== "join" ? t("Confirm") : watchOnly ? t("Spectate") : t("Join")}
            disabled={!canConfirm}
            busy={footerBusy}
            onConfirm={onConfirm}
            onClose={() => (onClose ? onClose() : nav.back())}
            closeLabel={t("Close")}
            extra={category === "join" ? (
              <button
                type="button"
                className="flex h-[32px] w-[32px] items-center justify-center rounded-full border border-gold-5/70 bg-hex-black/60 text-gold-2 transition-colors hover:border-gold-3 hover:text-gold-1 disabled:opacity-40"
                disabled={!join.game || !canWatch(join.game) || join.busy}
                onClick={() => join.game && void join.join(join.game, true)}
                title={t("Join as a spectator")}
                aria-label={t("Join as a spectator")}
              >
                <Eye size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="flex h-[32px] w-[32px] items-center justify-center rounded-full border border-gold-5/70 bg-hex-black/60 text-gold-2 transition-colors hover:border-gold-3 hover:text-gold-1 disabled:opacity-40"
                disabled={!canSave}
                onClick={onSave}
                title={t("Save to Saved lobbies for one-click creation")}
              >
                <Bookmark size={14} />
              </button>
            )}
          />
        </div>
      </Pop>
      {selected && category !== "training" && (
        <SaveMatchmadeLobbyDialog
          open={savingLobby}
          initialName={label(selected)}
          queueId={selected.id}
          mapId={selected.mapId ?? 11}
          gameMode={selected.gameMode}
          modeLabel={label(selected)}
          teamSize={selected.maximumParticipantListSize ?? 5}
          onClose={() => setSavingLobby(false)}
        />
      )}
    </div>
  );
}

export const PARTIES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default";
const RADIO = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/btn_icon.png";

/** Team size shown over a game type's name ("5v5"); Arena has none, as in the client. */
const breakLabel = (q: QueueInfo | undefined) => {
  if (!q || q.gameMode === "CHERRY") return "";
  const n = q.numPlayersPerTeam ?? q.maximumParticipantListSize ?? 0;
  return n > 0 && n <= 5 ? `${n}v${n}` : "";
};

/** What a card shows where the client's data has nothing (Training cards). */
interface CardExtra {
  /** Shown when the map data has no icon for the mode. */
  icon?: ReactNode;
  /** Shown when the map data has no description. */
  description?: string;
  /** The queue list under the description (off for a mode with one way to play). */
  queues?: boolean;
}

const TRAINING_EXTRAS: Record<string, CardExtra> = {
  tutorial: { icon: <GraduationCap size={56} strokeWidth={1.4} />, description: tk("The game's own tutorial, in three parts.") },
  practice: { icon: <Dumbbell size={56} strokeWidth={1.4} />, description: tk("A private game on Summoner's Rift to practise freely."), queues: false },
};

/**
 * The client's game type cards (rcp-fe-lol-parties .game-type-card): a row of map icons with
 * the team size and name, a line under them, and under the chosen card its description and
 * queues. Five or more cards use the client's compact size, fewer are centred at full size.
 */
function GameTypeCards({
  groups,
  activeGroup,
  selected,
  mapOf,
  upper,
  label,
  lockOf,
  extras,
  onGroup,
  onQueue,
}: {
  groups: [string, QueueInfo[]][];
  activeGroup: string | undefined;
  selected: QueueInfo | undefined;
  mapOf: (q: QueueInfo | undefined) => MapInfo | undefined;
  upper: boolean;
  label: (q: QueueInfo) => string;
  lockOf?: (q: QueueInfo) => string;
  extras?: Record<string, CardExtra>;
  onGroup: (g: string) => void;
  onQueue: (id: number) => void;
}) {
  const compact = groups.length >= 5;
  return (
    // Each column is 239px for its description, its card (185px) on the left: 54px on the left
    // of the row puts the cards' middle, not the columns', in the middle of the page.
    <div className={`absolute inset-x-0 top-[4px] mx-auto flex ${compact ? "w-[97%] justify-between" : "justify-center pl-[54px]"}`}>
      <hr className="absolute left-[17px] right-[14px] top-[260px] m-0 border-0 border-t border-[hsla(40,50%,88%,.35)]" />
      {groups.map(([g, list]) => (
        <GameTypeCard
          key={g}
          list={list}
          active={g === activeGroup}
          selected={g === activeGroup ? selected : undefined}
          map={mapOf(g === activeGroup && selected ? selected : list[0])}
          icons={mapOf(list[0])}
          compact={compact}
          upper={upper}
          title={mapOf(list[0])?.gameModeName || (GROUP_LABEL[g] ? t(GROUP_LABEL[g]!) : (list[0]?.gameMode ?? g))}
          label={label}
          lockOf={lockOf}
          extra={extras?.[g]}
          onPick={() => onGroup(g)}
          onQueue={onQueue}
        />
      ))}
    </div>
  );
}

/**
 * One game type card. `lower={false}` leaves out the description and queues under it (Create
 * Custom's map cards, whose form sits below them instead).
 */
export function GameTypeCard({
  list,
  active,
  selected,
  map,
  icons,
  compact,
  upper,
  title,
  label,
  lockOf,
  extra,
  lower = true,
  onPick,
  onQueue,
}: {
  list: QueueInfo[];
  active: boolean;
  selected: QueueInfo | undefined;
  map: MapInfo | undefined;
  icons: MapInfo | undefined;
  compact: boolean;
  upper: boolean;
  title: string;
  label: (q: QueueInfo) => string;
  /** Why a queue can't be played, or "": it is locked, its reason on hover. */
  lockOf?: (q: QueueInfo) => string;
  extra?: CardExtra;
  lower?: boolean;
  onPick: () => void;
  onQueue: (id: number) => void;
}) {
  const reduceMotion = useReduceMotion();
  const [hover, setHover] = useState(false);
  // The client plays the icon's intro video when a card is chosen, then its lit loop. The
  // intro's last frame and the loop's first are the lit image, so each hand-over happens in one
  // paint with nothing faded: no blink between them.
  const [intro, setIntro] = useState(0);
  const [introDone, setIntroDone] = useState(0);
  const [loopShown, setLoopShown] = useState(false);
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && !reduceMotion) setIntro((n) => n + 1);
    if (active !== wasActive.current) setLoopShown(false);
    wasActive.current = active;
  }, [active, reduceMotion]);
  const a = icons?.assets ?? {};
  const introUrl = asset(a["game-select-icon-intro-video"]);
  const loopUrl = asset(a["game-select-icon-active-video"]);
  const playing = active && intro > introDone && !!introUrl;
  const frame = compact ? 81 : 105;
  const size = compact ? 73 : 95;
  // The videos are 106px with the 100px image's art 3px in: drawn at exactly that ratio, at
  // a whole-pixel offset like the image, the art sits on the image's pixels (no rounding, no
  // centring transform, either of which moved it a fraction of a pixel against the image).
  const videoSize = (size * 106) / 100;
  const videoBox = { position: "absolute" as const, left: (frame - size) / 2 - (size * 3) / 100, top: (frame - size) / 2 - (size * 3) / 100, width: videoSize, height: videoSize };
  const img = (key: string, on: boolean, fade: boolean) => {
    const url = asset(a[key]);
    return url ? (
      <img
        src={url}
        alt=""
        draggable={false}
        className={`absolute inset-0 m-auto object-contain ${fade ? "transition-opacity duration-100" : ""} ${on ? "opacity-100" : "opacity-0"}`}
        style={{ width: size, height: size }}
      />
    ) : null;
  };
  const video = (src: string, rest: React.VideoHTMLAttributes<HTMLVideoElement>) => (
    <video
      src={src}
      muted
      playsInline
      disablePictureInPicture
      style={videoBox}
      {...rest}
    />
  );
  const brk = breakLabel(list[0]);
  return (
    // Without its lower half the column is just the card, so the card's middle is the column's.
    <div className={`relative mt-[30px] flex shrink-0 flex-col items-stretch text-left ${compact ? "w-[180px]" : lower ? "mr-[10px] w-[239px] last:mr-0" : "w-[185px]"}`}>
      <button
        type="button"
        data-sound="none"
        onClick={() => {
          if (!active) playSound("mapClick");
          onPick();
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`group relative h-[230px] cursor-pointer ${compact ? "w-[170px]" : "w-[185px]"}`}
      >
        {/* The soft light under the chosen card. */}
        <span
          className={`pointer-events-none absolute bottom-0 h-[150px] transition-opacity duration-300 ${active ? "opacity-70" : "opacity-0"} ${compact ? "left-0 w-full" : "-left-[40px] w-[265px]"}`}
          style={{
            backgroundImage:
              "radial-gradient(50% 40% at bottom center, hsla(0,0%,100%,.4) 0, hsla(0,0%,100%,.3) 30%, hsla(0,0%,100%,.05) 80%, hsla(0,0%,100%,.01) 90%, hsla(0,0%,100%,0) 100%)",
          }}
        />
        <span
          className="relative flex h-[230px] flex-col items-center border-b pt-[15px] transition-[border-color] duration-300"
          style={{
            borderImage: active ? "linear-gradient(90deg, hsla(0,0%,100%,0) 0, hsla(0,0%,100%,.5) 20%, #fff 50%, hsla(0,0%,100%,.5) 80%, hsla(0,0%,100%,0)) 1" : undefined,
            borderBottomColor: active ? undefined : "transparent",
          }}
        >
          <span className="relative mb-[15px] shrink-0" style={{ width: frame, height: frame }}>
            {/* Under the intro the card keeps the icon it had until the intro's first frame covers it. */}
            {!asset(a["game-select-icon-default"]) && extra?.icon && (
              <span className={`absolute inset-0 flex items-center justify-center transition-colors duration-300 ${active || hover ? "text-gold-1" : "text-gold-soft"}`}>{extra.icon}</span>
            )}
            {img("game-select-icon-default", (!active || playing) && !hover, true)}
            {img("game-select-icon-hover", (!active || playing) && hover, true)}
            {/* The lit icon and its videos as one layer. Leaving the card mid-intro fades this layer
                out as it was (the video frame included) instead of dropping the video at once. */}
            <AnimatePresence>
              {active && (
                <motion.span key="lit" className="absolute inset-0" initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.15, ease: EASE }}>
                  {img("game-select-icon-active", !playing, false)}
                  {playing && introUrl && (
                    <Fragment key={intro}>
                      {video(introUrl, { autoPlay: true, onEnded: () => setIntroDone(intro), onError: () => setIntroDone(intro) })}
                    </Fragment>
                  )}
                  {!playing && !reduceMotion && loopUrl &&
                    video(loopUrl, {
                      autoPlay: true,
                      loop: true,
                      // Hidden until it draws, the image showing meanwhile.
                      onPlaying: () => setLoopShown(true),
                      style: { ...videoBox, opacity: loopShown ? 1 : 0 },
                    })}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
          <span className={`relative mb-[5px] h-[18px] font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] transition-colors duration-300 ${active ? "text-gold-1" : "text-gold-soft"}`}>
            {brk}
          </span>
          <span
            className={`relative mb-[5px] w-full text-center font-display font-bold tracking-[0.05em] transition-colors duration-300 ${compact ? "text-[22px]" : "text-[24px]"} leading-[28px] ${upper ? "uppercase" : ""} ${
              active ? "text-gold-1" : "text-gold-soft group-hover:text-gold-1"
            }`}
            style={{ textShadow: "0 1px 2px rgb(var(--hex-black)/.5)" }}
          >
            {title}
          </span>
        </span>
      </button>

      {/* The lower half: shown for the chosen card, and as a preview while another is hovered. */}
      {lower && (
      <div
        className={`flex h-[286px] flex-col transition-opacity duration-300 ${active || hover ? "opacity-100" : "opacity-0"} ${active ? "" : "pointer-events-none"}`}
      >
        <p
          className={`my-[15px] min-h-[80px] text-[14px] leading-[20px] tracking-[0.025em] transition-colors duration-300 ${active ? "text-gold-1" : "text-grey-1"}`}
        >
          {map?.gameModeDescription || (extra?.description ? t(extra.description) : null)}
        </p>
        {extra?.queues !== false && (
          <hr className={`m-0 border-0 border-t border-[hsla(40,50%,88%,.2)] transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`} />
        )}
        <div className={`mt-[14px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-[10px] [scrollbar-gutter:stable] transition-opacity duration-300 ${active ? "opacity-100" : "opacity-0"}`}>
          {extra?.queues !== false && list.map((q) => {
            const on = q.id === selected?.id;
            const facts = queueFacts(q);
            const lock = lockOf?.(q) ?? "";
            return (
              <HoverTip key={q.id} side="right" className="mb-[10px] block last:mb-0" tip={lock ? <div className="max-w-[280px] whitespace-pre-line px-[14px] py-[10px]">{lock}</div> : null}>
              <button
                type="button"
                disabled={!!lock}
                aria-label={lock ? `${label(q)}: ${lock}` : undefined}
                onClick={() => onQueue(q.id)}
                className={`group/q flex w-full min-w-0 items-center text-left ${lock ? "pointer-events-none opacity-60" : ""}`}
              >
                {lock ? (
                  <span className="mr-[6px] flex h-[20px] w-[20px] shrink-0 items-center justify-center text-[#a09b8c]">
                    <Lock size={14} />
                  </span>
                ) : (
                <span
                  className="mr-[6px] h-[20px] w-[20px] shrink-0 bg-no-repeat"
                  style={{ backgroundImage: `url(${RADIO})`, backgroundSize: "100%", backgroundPosition: on ? "0 -80px" : undefined }}
                />
                )}
                <span className="min-w-0 flex-1">
                  <span
                    className={`flex items-center justify-between gap-[8px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] transition-colors duration-300 ${upper ? "uppercase" : ""} ${
                      on ? "text-gold-1" : "text-gold-soft group-hover/q:text-gold-1"
                    }`}
                  >
                    <span className="min-w-0">{label(q)}</span>
                    {q.queueRewards && <ModeRewards queueId={q.id} rewards={q.queueRewards} />}
                  </span>
                  {facts.length > 0 && (
                    <span className="block text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
                      {facts.join(" · ")}
                    </span>
                  )}
                </span>
              </button>
              </HoverTip>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}

/** Availability badge colors for live LCU queues in the Advanced Queue ID panel. */
function availabilityTone(status: string | undefined): string {
  if (status === "Available") return "border-teal-4/60 bg-teal-5/30 text-teal-1";
  if (status === "DoesntMeetRequirements") return "border-gold-4/60 bg-gold-6/30 text-gold-2";
  return "border-hex-line bg-hex-black/60 text-grey-faint";
}

function availabilityLabel(status: string | undefined): string {
  if (status === "Available") return t("Available");
  if (status === "PlatformDisabled") return t("Disabled");
  if (status === "DoesntMeetRequirements") return t("Restricted");
  return status || t("Unknown");
}

/** Advanced tab: open any lobby by numeric Queue ID with portaled searchable autocomplete & quick-select list. */
function AdvancedQueuePanel({
  queues,
  names,
}: {
  queues: QueueInfo[] | undefined;
  names: Map<number, { name: string; description: string }> | null | undefined;
}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);

  const inputWrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const queueLabel = (q: QueueInfo) =>
    names?.get(q.id)?.description || names?.get(q.id)?.name || q.description || q.name || `${modeLabel(q.gameMode) || q.gameMode} #${q.id}`;

  const sortedQueues = useMemo(() => {
    const list = (queues ?? []).filter((q) => q.id > 0);
    return [...list].sort((a, b) => {
      const aAvail = a.queueAvailability === "Available" ? 0 : 1;
      const bAvail = b.queueAvailability === "Available" ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return a.id - b.id;
    });
  }, [queues]);

  const trimmed = query.trim();
  const numericId = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
  const exactMatch = numericId !== null ? sortedQueues.find((q) => q.id === numericId) : undefined;

  // One search for the box, the counts and the quick-select list: ID, name, description, mode code or readable mode.
  const matching = useMemo(() => {
    const term = fold(trimmed);
    if (!term) return sortedQueues;
    return sortedQueues.filter((q) =>
      [String(q.id), queueLabel(q), q.name, q.description, q.gameMode, queuePlace(q)].some((x) => fold(x ?? "").includes(term)),
    );
  }, [sortedQueues, trimmed, names]);

  const suggestions = useMemo(() => matching.slice(0, trimmed ? 16 : 12), [matching, trimmed]);
  const availableCount = useMemo(() => matching.filter((q) => q.queueAvailability === "Available").length, [matching]);
  const allCount = matching.length;
  const quickAll = useMemo(() => (onlyAvailable ? matching.filter((q) => q.queueAvailability === "Available") : matching), [matching, onlyAvailable]);
  // The list grows on the page (no scroll box inside it), a page at a time.
  const PAGE = 24;
  const [shown, setShown] = useState(PAGE);
  const [shownFor, setShownFor] = useState("");
  const listKey = `${trimmed}|${onlyAvailable}`;
  if (shownFor !== listKey) {
    setShownFor(listKey);
    setShown(PAGE);
  }
  const quickList = quickAll.slice(0, shown);
  const reduceMotion = useReduceMotion();

  useEscape(() => {
    setOpen(false);
    inputRef.current?.focus();
  }, open);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const anchor = inputWrapRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    setPos({
      left: rect.left,
      top: rect.bottom + 4,
      width: rect.width,
    });
  }, [open, query, suggestions.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inputWrapRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popRef.current && (target === popRef.current || popRef.current.contains(target))) return;
      setOpen(false);
    };
    const closeResize = () => setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", closeResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", closeResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  async function openByQueueId(id: number, labelText?: string) {
    if (!Number.isInteger(id) || id <= 0 || busyId !== null) return;
    setBusyId(id);
    setOpen(false);
    try {
      const body = { queueId: id };
      await lcu.post("/lol-lobby/v2/lobby", body);
      const q = sortedQueues.find((x) => x.id === id);
      const finalLabel = labelText || (q ? queueLabel(q) : t("Queue #{id}", { id }));
      useLobbySetup.getState().setLastLobby({ label: finalLabel, body });
      notify.success(t("Lobby created"), `${finalLabel} (#${id})`);
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  function handleSubmit() {
    if (numericId !== null && numericId > 0) {
      void openByQueueId(numericId, exactMatch ? queueLabel(exactMatch) : undefined);
      return;
    }
    const picked = suggestions[activeIndex] ?? suggestions[0];
    if (picked) {
      setQuery(String(picked.id));
      void openByQueueId(picked.id, queueLabel(picked));
    }
  }

  return (
    <div className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-3 border border-hex-line2 bg-hex-black/45 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-gold-5/70 bg-gold-6/20 text-gold-2">
            <Terminal size={16} />
          </span>
          <div className="min-w-0">
            <div className="font-display text-[13px] font-bold uppercase tracking-client text-gold-1">
              {t("Open lobby by Queue ID")}
            </div>
            <p className="mt-0.5 text-[12px] text-grey-muted">
              {t("Enter any numeric Queue ID (including hidden or rotating queues) or search live client queues by name, mode, or ID.")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div ref={inputWrapRef} className="relative min-w-[260px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input
              ref={inputRef}
              type="text"
              className="lol-input w-full pl-9 pr-8"
              placeholder={t("Queue ID, name, description, or gameMode (e.g. 420, ARAM, CHERRY)...")}
              value={query}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setOpen(true);
                  setActiveIndex((i) => (suggestions.length ? (i + 1) % suggestions.length : 0));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setOpen(true);
                  setActiveIndex((i) => (suggestions.length ? (i - 1 + suggestions.length) % suggestions.length : 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (open && suggestions[activeIndex] && numericId === null) {
                    const picked = suggestions[activeIndex]!;
                    setQuery(String(picked.id));
                    setOpen(false);
                  } else {
                    handleSubmit();
                  }
                }
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                aria-label={t("Clear")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-2 hover:text-gold-1"
              >
                <X size={13} />
              </button>
            )}

            {open &&
              pos &&
              suggestions.length > 0 &&
              createPortal(
                <div
                  ref={popRef}
                  style={{ left: pos.left, top: pos.top, width: pos.width }}
                  className="fixed z-[120] max-h-[300px] overflow-y-auto border border-gold-4/70 bg-hex-black/95 shadow-2xl shadow-black/90"
                >
                  {suggestions.map((q, idx) => {
                    const highlighted = idx === activeIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setQuery(String(q.id));
                          setOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 border-b border-hex-line px-3 py-2 text-left text-[12px] last:border-0 ${
                          highlighted ? "bg-gold-6/35 text-gold-1" : "text-grey-1 hover:bg-hex-raised/60"
                        }`}
                      >
                        <span className="shrink-0 border border-gold-5/60 bg-gold-6/25 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gold-1">
                          #{q.id}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{queueLabel(q)}</span>
                        <span className="shrink-0 border border-hex-line bg-hex-panel/80 px-1.5 py-0.5 text-[10px] text-grey-muted" title={q.gameMode}>
                          {queuePlace(q) || q.gameMode}
                        </span>
                        <span className={`shrink-0 border px-1.5 py-0.5 text-[10px] ${availabilityTone(q.queueAvailability)}`}>
                          {availabilityLabel(q.queueAvailability)}
                        </span>
                      </button>
                    );
                  })}
                </div>,
                document.body,
              )}
          </div>

          <button
            type="button"
            disabled={busyId !== null || (numericId === null && suggestions.length === 0)}
            onClick={handleSubmit}
            className="lol-btn-play h-9 min-w-[160px] text-[12px]"
          >
            {busyId !== null ? (
              <Spinner size={13} />
            ) : (
              <>
                <Play size={12} /> {t("Open lobby")}
              </>
            )}
          </button>
        </div>

        {numericId !== null && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-grey-muted">
            <span className="border border-gold-5/60 bg-gold-6/20 px-1.5 py-0.5 font-mono text-gold-1">#{numericId}</span>
            {exactMatch ? (
              <>
                <span className="text-gold-1">{queueLabel(exactMatch)}</span>
                <span className="border border-hex-line px-1.5 py-0.5 text-[10px]" title={exactMatch.gameMode}>{queuePlace(exactMatch) || exactMatch.gameMode}</span>
                <span className={`border px-1.5 py-0.5 text-[10px] ${availabilityTone(exactMatch.queueAvailability)}`}>
                  {availabilityLabel(exactMatch.queueAvailability)}
                </span>
              </>
            ) : (
              <span>{t("Custom or unlisted Queue ID — will send directly to LCU.")}</span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="lol-eyebrow">
            {t("Quick-select queues ({n})", { n: quickAll.length })}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyAvailable(true)}
              className={`relative border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                onlyAvailable ? "border-transparent text-gold-1" : "border-hex-line bg-hex-black/60 text-grey-1 hover:border-gold-4 hover:text-gold-1"
              }`}
            >
              {onlyAvailable && (
                <motion.span
                  layoutId={`advanced-queue-filter-${rail}`}
                  className="absolute -inset-px border border-gold-3 bg-gold-6"
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: EASE }}
                />
              )}
              <span className="relative">{t("Available")} ({availableCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setOnlyAvailable(false)}
              className={`relative border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                !onlyAvailable ? "border-transparent text-gold-1" : "border-hex-line bg-hex-black/60 text-grey-1 hover:border-gold-4 hover:text-gold-1"
              }`}
            >
              {!onlyAvailable && (
                <motion.span
                  layoutId={`advanced-queue-filter-${rail}`}
                  className="absolute -inset-px border border-gold-3 bg-gold-6"
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: EASE }}
                />
              )}
              <span className="relative">{t("All queues")} ({allCount})</span>
            </button>
          </div>
        </div>

        {!queues ? (
          <div className="flex h-36 items-center justify-center">
            <Spinner size={20} />
          </div>
        ) : quickList.length === 0 ? (
          <div className="border border-hex-line bg-hex-black/30 p-6 text-center text-[12px] text-grey-faint">
            {t("No matching queues found.")}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {quickList.map((q) => {
              const lbl = queueLabel(q);
              const isBusy = busyId === q.id;
              return (
                <div
                  key={q.id}
                  className="group flex items-center gap-2.5 border border-hex-line bg-hex-black/40 px-3 py-2 transition-colors hover:border-gold-4"
                >
                  <button
                    type="button"
                    onClick={() => setQuery(String(q.id))}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    title={`${lbl} (#${q.id} · ${q.gameMode})`}
                  >
                    <span className="shrink-0 border border-gold-5/60 bg-gold-6/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gold-1">
                      #{q.id}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium text-gold-1">{lbl}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-grey-faint">
                        <span title={q.gameMode}>{queuePlace(q) || q.gameMode}</span>
                        <span className={`border px-1 py-px ${availabilityTone(q.queueAvailability)}`}>
                          {availabilityLabel(q.queueAvailability)}
                        </span>
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void openByQueueId(q.id, lbl)}
                    className="lol-btn-ghost lol-btn-sm shrink-0"
                    title={t("Open lobby")}
                  >
                    {isBusy ? <Spinner size={11} /> : <Play size={11} />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {quickAll.length > quickList.length && (
          <button type="button" className="lol-btn-ghost lol-btn-sm self-center" onClick={() => setShown((n) => n + PAGE)}>
            {t("Show {n} more", { n: Math.min(PAGE, quickAll.length - quickList.length) })}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Party lobby                                                         */
/* ------------------------------------------------------------------ */

function PositionPicker({
  value,
  onPick,
  other,
  small = false,
  disabled = false,
  needed = false,
  scarce,
}: {
  value: string;
  onPick: (p: string) => void;
  /** Lanes few players choose: marked, as they protect from autofill. */
  scarce?: string[];
  /** The lane in the other slot: outlined, and picking it swaps the two. */
  other?: string;
  /** The party lobby's footer size (the client's 30px round buttons by Find Match). */
  small?: boolean;
  disabled?: boolean;
  /** Nothing chosen here, and the queue can't start without it: its ring glows. */
  needed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEscape(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, open);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const trigger = triggerRef.current;
    const pop = popRef.current;
    if (!trigger || !pop) return;
    const EDGE = 8;
    const GAP = 8;
    const rect = trigger.getBoundingClientRect();
    const popWidth = pop.offsetWidth;
    const popHeight = pop.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left + rect.width / 2 - popWidth / 2;
    left = Math.max(EDGE, Math.min(left, vw - EDGE - popWidth));
    const flipDown = rect.top - GAP - popHeight < EDGE && vh - rect.bottom - GAP >= popHeight;
    setPos(flipDown ? { left, top: rect.bottom + GAP } : { left, bottom: vh - rect.top + GAP });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (ref.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const closeAny = () => setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", closeAny);
    window.addEventListener("scroll", closeAny, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", closeAny);
      window.removeEventListener("scroll", closeAny, true);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        disabled={disabled}
        className={`relative flex items-center justify-center rounded-full border bg-hex-black/70 transition-colors hover:border-gold-2 disabled:opacity-50 ${needed ? "border-gold-2" : "border-gold-4"} ${small ? "h-[32px] w-[32px]" : "h-10 w-10"}`}
        onClick={() => setOpen((o) => !o)}
        title={POSITION_LABEL[value] ? t(POSITION_LABEL[value]!) : t("Choose a position")}
      >
        {needed && <span aria-hidden className="absolute inset-[-1px] animate-pulse rounded-full shadow-[0_0_8px_2px_rgb(var(--gold-2)/0.7)] motion-reduce:animate-none" />}
        <PositionIcon position={value} size={small ? 18 : 22} />
      </button>
      {open &&
        createPortal(
          <div
            ref={popRef}
            style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom } : { left: -9999, top: -9999, visibility: "hidden" }}
            className="fixed z-[110]"
          >
            <Pop show={open}>
              <div className="flex gap-1 border border-gold-5 bg-hex-black/95 p-1.5 shadow-xl shadow-black/80">
                {POSITIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`relative flex h-9 w-9 items-center justify-center rounded-full border ${p === value ? "border-gold-2 bg-gold-6/40" : p === other ? "border-gold-6 hover:border-gold-4" : "border-transparent hover:border-gold-4"}`}
                    onClick={() => {
                      onPick(p);
                      setOpen(false);
                    }}
                    title={scarce?.includes(p) ? t("{position}: priority position, few players choose it", { position: t(POSITION_LABEL[p]!) }) : t(POSITION_LABEL[p]!)}
                  >
                    <PositionIcon position={p} />
                    {scarce?.includes(p) && <PriorityMark />}
                  </button>
                ))}
              </div>
            </Pop>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The gold diamond on a priority position (one few players choose). */
export const PriorityMark = () => <span aria-hidden className="absolute right-[1px] top-[1px] h-[8px] w-[8px] rotate-45 border border-hex-black bg-gold-2" />;

function SaveMatchmadeLobbyDialog({
  open,
  initialName,
  queueId,
  mapId,
  gameMode,
  modeLabel,
  teamSize,
  partyType,
  localPosition,
  localSecondPosition,
  invitedMembers,
  onClose,
}: {
  open: boolean;
  initialName: string;
  queueId: number;
  mapId: number;
  gameMode: string;
  modeLabel?: string;
  teamSize: number;
  partyType?: "open" | "closed";
  localPosition?: string;
  localSecondPosition?: string;
  invitedMembers?: SavedLobbyMember[];
  onClose: () => void;
}) {
  const { lobbies, save } = useSavedLobbies();
  const [presetName, setPresetName] = useState(initialName);
  const [shown, setShown] = useState(false);

  if (open && !shown) {
    setShown(true);
    setPresetName(initialName);
  }
  if (!open && shown) setShown(false);

  const clean = presetName.trim();
  const replaces = lobbies.some((l) => l.presetName.toLowerCase() === clean.toLowerCase());

  const handleSave = () => {
    if (!clean) return;
    save({
      kind: "matchmade",
      presetName: clean,
      lobbyName: modeLabel || clean,
      password: "",
      mapId,
      gameMode,
      queueId,
      mutatorName: modeLabel,
      teamSize,
      spectatorPolicy: "AllAllowed",
      ...(partyType ? { partyType } : {}),
      ...(localPosition && localPosition !== "UNSELECTED" ? { localPosition } : {}),
      ...(localSecondPosition && localSecondPosition !== "UNSELECTED" ? { localSecondPosition } : {}),
      ...(invitedMembers && invitedMembers.length > 0 ? { invitedMembers } : {}),
      bots: [],
    });
    notify.success(t("Lobby saved"), clean);
    onClose();
  };

  return (
    <ConfirmDialog
      open={open}
      title={t("Save lobby")}
      confirmLabel={t("Save")}
      confirmDisabled={!clean}
      onCancel={onClose}
      onConfirm={handleSave}
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[11px] text-grey-muted">
          <span>{t("Preset name")}</span>
          <input
            className="lol-input"
            maxLength={40}
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={t("Preset name")}
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && clean && handleSave()}
          />
        </label>
        <div className="flex flex-wrap items-center gap-1.5 border border-hex-line bg-hex-black/50 p-2.5 text-[11px] text-grey-muted">
          <span className="border border-gold-5/50 bg-gold-6/20 px-2 py-0.5 text-gold-1">
            {modeLabel || gameMode}
          </span>
          {partyType && (
            <span className="border border-hex-line px-2 py-0.5">
              {partyType === "open" ? t("Open party") : t("Closed party")}
            </span>
          )}
          {localPosition && localPosition !== "UNSELECTED" && (
            <span className="inline-flex items-center gap-1 border border-hex-line px-2 py-0.5">
              <PositionIcon position={localPosition} size={12} />
              {POSITION_LABEL[localPosition] ? t(POSITION_LABEL[localPosition]!) : localPosition}
            </span>
          )}
          {invitedMembers && invitedMembers.length > 0 && (
            <span className="inline-flex items-center gap-1 border border-teal-4/50 bg-teal-5/20 px-2 py-0.5 text-teal-1">
              <Users size={11} />
              {t("{n} friends to invite", { n: invitedMembers.length })}
            </span>
          )}
        </div>
        <p className="text-[11px] text-grey-faint">
          {replaces
            ? t("A saved lobby with this name will be replaced.")
            : t("Saves queue, position preferences, and current party members so creating it invites them automatically.")}
        </p>
      </div>
    </ConfirmDialog>
  );
}

/** A party member's rank in the queue that matters for this lobby, read from the client. */
function MemberRank({ puuid, queueType, compact }: { puuid: string; queueType: string; compact: boolean }) {
  const { data } = useLcuQuery<RankedStats>(puuid ? `/lol-ranked/v1/ranked-stats/${puuid}` : null);
  const q = data?.queues?.find((x) => x.queueType === queueType);
  if (!data) return <div className={compact ? "h-4" : "h-6"} />;
  const ranked = !!q && isRanked(q.tier);
  return (
    <div className={`relative flex items-center justify-center gap-1.5 ${compact ? "mt-1 text-[10px]" : "mt-1.5 text-[11.5px]"}`}>
      {ranked && (
        <span className={`flex shrink-0 items-center justify-center overflow-hidden ${compact ? "h-4 w-4" : "h-6 w-6"}`}>
          <GameImage src={rankEmblemUrl(q!.tier)} alt="" className="h-[210%] w-[210%] max-w-none object-contain" />
        </span>
      )}
      <span className={ranked ? "font-semibold text-gold-2" : "text-grey-faint"}>
        {ranked ? formatRank(q!.tier, q!.division) : t("Unranked")}
      </span>
      {ranked && !compact && <span className="tabular-nums text-grey-muted">{q!.leaguePoints} LP</span>}
    </div>
  );
}

function MemberCard({
  member,
  name,
  local,
  canManage,
  showPositions,
  oneRole,
  rankQueue,
  compact = false,
  onMenu,
  scarce,
}: {
  member: LobbyMember;
  name?: string;
  local: boolean;
  canManage: boolean;
  showPositions: boolean;
  /** Only their first position counts (`hidesSecond`). */
  oneRole: boolean;
  /** RANKED_SOLO_5x5 or RANKED_FLEX_SR: whose rank to show under the name. */
  rankQueue: string;
  compact?: boolean;
  onMenu?: (e: React.MouseEvent) => void;
  scarce?: string[];
}) {
  const [first, second] = [member.firstPositionPreference, member.secondPositionPreference];
  const [busyAction, setBusyAction] = useState(false);

  async function setPositions(a: string, b: string) {
    try {
      await lcu.put("/lol-lobby/v2/lobby/members/localMember/position-preferences", { firstPreference: a, secondPreference: b });
    } catch (e) {
      notify.error(t("Could not change your positions"), errorMessage(e));
    }
  }

  async function promote() {
    setBusyAction(true);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${member.summonerId}/promote`);
    } catch (e) {
      notify.error(t("Could not transfer leadership"), errorMessage(e));
    } finally {
      setBusyAction(false);
    }
  }

  async function kick() {
    setBusyAction(true);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${member.summonerId}/kick`);
    } catch (e) {
      notify.error(t("Could not remove player"), errorMessage(e));
    } finally {
      setBusyAction(false);
    }
  }

  async function toggleInvitePerm() {
    setBusyAction(true);
    const action = member.allowedInviteOthers ? "revoke-invite" : "grant-invite";
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${member.summonerId}/${action}`);
    } catch (e) {
      notify.error(t("Could not update invite permission"), errorMessage(e));
    } finally {
      setBusyAction(false);
    }
  }

  const posLabel = (p: string) => (POSITION_LABEL[p] ? t(POSITION_LABEL[p]!) : p === "UNSELECTED" ? "—" : p);

  return (
    <div
      onContextMenu={onMenu}
      className={`relative flex flex-col items-center border ${
        compact ? "h-[156px] pt-4" : "h-[300px] pt-10"
      } ${
        local ? "border-gold-3 bg-gradient-to-b from-gold-6/40 via-hex-panel/80 to-hex-black" : "border-gold-5/60 bg-gradient-to-b from-hex-raised/70 via-hex-panel/80 to-hex-black"
      }`}
    >
      {/* Banner strip behind the icon, like the client's party banner. */}
      <div className={`absolute inset-x-4 top-0 ${compact ? "h-[92px]" : "inset-x-6 h-[170px]"} ${local ? "bg-gradient-to-b from-gold-4/30 to-transparent" : "bg-gradient-to-b from-teal-3/20 to-transparent"}`} />
      {member.isLeader && <Crown size={compact ? 13 : 16} className={`absolute ${compact ? "left-2 top-2" : "left-3 top-3"} text-gold-2`} aria-label={t("Party leader")} />}
      {!local && canManage && (
        <div className={`absolute ${compact ? "right-1.5 top-1.5" : "right-2.5 top-2.5"} flex items-center gap-1`}>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void toggleInvitePerm()}
            title={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-label={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-pressed={member.allowedInviteOthers}
            className={`flex h-6 w-6 items-center justify-center border transition-colors disabled:opacity-40 ${
              member.allowedInviteOthers
                ? "border-gold-3/80 bg-gold-6/40 text-gold-1 hover:border-gold-2"
                : "border-hex-line bg-hex-black/75 text-grey-2 hover:border-gold-3 hover:text-gold-1"
            }`}
          >
            <UserPlus size={11} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void promote()}
            title={t("Transfer leadership")}
            aria-label={t("Transfer leadership")}
            className="flex h-6 w-6 items-center justify-center border border-hex-line bg-hex-black/75 text-grey-2 transition-colors hover:border-gold-3 hover:text-gold-1 disabled:opacity-40"
          >
            <Crown size={11} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void kick()}
            title={t("Kick player")}
            aria-label={t("Kick player")}
            className="flex h-6 w-6 items-center justify-center border border-hex-line bg-hex-black/75 text-grey-2 transition-colors hover:border-loss hover:text-loss disabled:opacity-40"
          >
            {busyAction ? <Spinner size={10} /> : <UserMinus size={11} />}
          </button>
        </div>
      )}
      <div className="relative">
        <SummonerIcon id={member.summonerIconId} size={compact ? 52 : 88} level={member.summonerLevel} />
      </div>
      <div className={`relative max-w-full truncate px-2 font-semibold text-gold-1 ${compact ? "mt-3 text-[12px]" : "mt-6 text-[15px]"}`}>
        {member.isBot ? t("Bot player") : (name ?? "…")}
      </div>
      {!member.isBot && member.puuid && <MemberRank puuid={member.puuid} queueType={rankQueue} compact={compact} />}
      {showPositions && (
        <div className={`relative mt-auto ${compact ? "mb-2 flex gap-2" : "mb-4 flex gap-3"}`}>
          {local ? (
            <>
              <div className="flex flex-col items-center gap-1">
                <PositionPicker scarce={scarce} value={first || "UNSELECTED"} other={second} onPick={(p) => void setPositions(...pickLane("first", p, first, second))} />
                {!compact && <span className="text-[10px] text-grey-muted">{posLabel(first || "UNSELECTED")}</span>}
              </div>
              {!oneRole && (
                <div className="flex flex-col items-center gap-1">
                  <PositionPicker scarce={scarce} value={second || "UNSELECTED"} other={first} onPick={(p) => void setPositions(...pickLane("second", p, first, second))} />
                  {!compact && <span className="text-[10px] text-grey-muted">{posLabel(second || "UNSELECTED")}</span>}
                </div>
              )}
            </>
          ) : (
            (oneRole ? [first] : [first, second])
              .filter((p) => p && p !== "UNSELECTED")
              .map((p) => (
                <div key={p} className="flex flex-col items-center gap-1">
                  <span className={`flex items-center justify-center rounded-full border border-gold-5 bg-hex-black/70 ${compact ? "h-8 w-8" : "h-10 w-10"}`} title={t(POSITION_LABEL[p] ?? p)}>
                    <PositionIcon position={p} size={compact ? 18 : 22} />
                  </span>
                  {!compact && <span className="text-[10px] text-grey-muted">{posLabel(p)}</span>}
                </div>
              ))
          )}
        </div>
      )}
    </div>
  );
}

function EmptySlot({ onInvite, compact = false }: { onInvite: () => void; compact?: boolean }) {
  return (
    <button
      onClick={onInvite}
      className={`group flex w-full flex-col items-center justify-center border border-dashed border-grey-3/70 text-grey-2 transition-colors hover:border-gold-4 hover:text-gold-1 ${
        compact ? "h-[156px]" : "h-[300px]"
      }`}
      title={t("Invite friends")}
    >
      <span className={`flex items-center justify-center rounded-full border border-current ${compact ? "h-9 w-9" : "h-14 w-14"}`}>
        <Plus size={compact ? 16 : 24} />
      </span>
      <span className={`${compact ? "mt-2 text-[10px]" : "mt-3 text-[11px]"} uppercase tracking-wider`}>{t("Invite")}</span>
    </button>
  );
}

/** The lobby's heading as the client writes it: "SV · Ranked Solo/Duo · DRAFT", and an info mark. */
export interface LobbyHeading {
  /** The map's short name (SV, RAS, BH). */
  map?: string;
  /** How champions are picked (BLIND, DRAFT, RANDOM). */
  pick?: string;
  /** The mode's description, shown over the info mark. */
  info?: string;
  /** What the mode gives. */
  rewards?: { isXpEnabled?: boolean; isChampionPointsEnabled?: boolean };
}

const Dot = () => <span aria-hidden className="text-[12px] text-gold-3">·</span>;

const PARTIES_BACK = `${PARTIES}/button-back-arrow`;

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

/** The party whose lobby was on screen last. */
let lastParty = "";

/**
 * The client's party lobby (rcp-fe-lol-parties), measured at 1280x720 on the page area: the
 * hextech smoke behind (no map picture for now); top left Back (choose another mode, leader only), the map icon and
 * the queue's name; top right save and the open/closed party switch; the members' banners in a
 * row, the local player's in the middle, empty places a "+" (while searching, empty banners);
 * at the bottom the round X, Find Match and the position picks, and the invite panel bottom
 * right. Arena lays its teams out in boxes of three (ArenaTeams).
 */
export function PartyLobby({
  lobby,
  title,
  heading,
  mapArt,
  nameOf,
  search,
  busy,
  invitePanel,
  onLeave,
  onFind,
  onStop,
  onInvite,
  onChooseMode,
}: {
  lobby: Lobby;
  title: string;
  heading?: LobbyHeading;
  mapArt: string | null;
  nameOf: (m: LobbyMember) => string | undefined;
  search: SearchState | undefined;
  busy: boolean;
  /** Bottom right: the invite and invited lists. */
  invitePanel?: ReactNode;
  onLeave: () => void;
  onFind: () => void;
  onStop: () => void;
  onInvite: () => void;
  /** Back to the game select to pick another mode for this party. */
  onChooseMode: () => void;
}) {
  const [updatingParty, setUpdatingParty] = useState(false);
  const reduceMotion = useReduceMotion();
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  // Back to the party you were looking at: its banners are simply there, only new ones rise in.
  const returning = useRef(lastParty === lobby.partyId);
  useEffect(() => {
    lastParty = lobby.partyId;
    returning.current = false;
  }, [lobby.partyId]);

  const partySize = Math.max(lobby.gameConfig.maxLobbySize, lobby.members.length);
  const compact = partySize > 5;
  // Arena: teams of a few players (subteams), each in its own box.
  const arena = lobby.gameConfig.gameMode === "CHERRY" && lobby.members.some((m) => (m.subteamIndex ?? 0) > 0);
  // The client always lays out five banners for a party lobby, even for Solo/Duo's two.
  const size = compact || partySize < 2 ? partySize : 5;
  // The local player sits in the middle when <= 5, or first when > 5 (e.g. Arena 16/18 players).
  const others = lobby.members.filter((m) => m.summonerId !== lobby.localMember.summonerId);
  const ordered = compact ? [lobby.localMember, ...others, ...Array.from({ length: Math.max(0, size - lobby.members.length) }, () => null)] : centredOrder(lobby.localMember, others, size);
  const searching = search?.searchState === "Searching";
  // Who the search waits for, as the client names them (back from a game, still loading…).
  const nameById = (id: number) => {
    const m = lobby.members.find((x) => x.summonerId === id);
    return m && nameOf(m);
  };
  // The same object until the client says something new: the penalty's window opens on a change.
  const penalty = useMemo(() => longestPenalty(search?.errors, lobby.members), [search?.errors, lobby.members]);
  const penaltyLeft = useCountdown(penalty?.penaltyTimeRemaining);
  const lowPriority = useCountdown(searching ? search?.lowPriorityData?.penaltyTimeRemaining : 0);
  const why = searching ? [] : whyNotStart(lobby, nameById);
  const ready = canStartQueue(lobby);
  const canFind = ready && penaltyLeft <= 0;
  const missing = missingPositions(lobby);
  const lacks = (who: LobbyMember[]) => !searching && who.some((m) => m.summonerId === lobby.localMember.summonerId);
  const menu = useMemberMenu(lobby);
  const isQuickPlay = !!(lobby.gameConfig.showQuickPlaySlotSelection || lobby.gameConfig.queueId === 480 || lobby.gameConfig.queueId === 490);
  const [picker, setPicker] = useState<{ open: boolean; start: 0 | 1 }>({ open: false, start: 0 });
  const isLeader = lobby.localMember.isLeader;
  const isOpenParty = (lobby.partyType ?? "").toLowerCase() === "open";
  const showPositions = lobby.gameConfig.showPositionSelector && !isQuickPlay;
  const rankQueue = lobby.gameConfig.queueId === 440 ? "RANKED_FLEX_SR" : "RANKED_SOLO_5x5";
  // In ranked lobbies the banners show that queue's rank; elsewhere each player's chosen crest.
  const rankedLobby = lobby.gameConfig.queueId === 420 || lobby.gameConfig.queueId === 440;
  const { data: autofill } = useLcuQuery<AutofillData[]>(showPositions ? "/lol-summoner/v1/current-summoner/autofill" : null, { retry: false, keep: true, refetchOn: ["/lol-summoner/v1/current-summoner/autofill"] });
  const scarce = showPositions ? lobby.scarcePositions : undefined;
  // The client's notes over Find Match: what holds the queue back first, then what to know.
  const notes: LobbyNote[] = [];
  if (searching) {
    if (lowPriority > 0) notes.push({ key: "low", icon: "clock", title: `${t("Low priority queue")} · ${penaltyClock(lowPriority)}`, text: t("Someone in the party left too many games, so the search starts late. Leaving the queue or declining the match starts the wait again.") });
  } else {
    // A penalty with a clock is over when it runs out; one without lasts while the client says so.
    if (penalty && (penaltyLeft > 0 || penalty.penaltyTimeRemaining <= 0)) notes.push({ key: "penalty", icon: "clock", title: penaltyText(penalty, nameById, lobby.localMember.summonerId), text: penaltyLeft > 0 ? t("Time left: {time}", { time: penaltyClock(penaltyLeft) }) : undefined });
    // That only the owner can start is no news to the others: it stays on the button.
    if ((!lobby.canStartActivity || missing.first.length > 0 || missing.second.length > 0) && why.length) notes.push({ key: "why", icon: "warn", title: why[0]!, text: why.length > 1 ? why.slice(1).join("\n") : undefined });
    for (const w of partyWarnings(lobby, nameById)) notes.push({ key: w.key, icon: w.key === "voice" ? "voice" : "warn", title: w.title, text: w.text });
    const fill = showPositions ? autofillNote(lobby, Array.isArray(autofill) ? autofill.find((a) => a.queueId === lobby.gameConfig.queueId) : undefined, rankedLobby) : null;
    if (fill) notes.push({ key: "autofill", icon: fill.state === "protected" ? "shield" : "fill", title: fill.title, text: fill.text });
  }
  const invitedMembersToSave: SavedLobbyMember[] = others
    .filter((m) => !m.isBot && m.summonerId > 0)
    .map((m) => ({
      summonerId: m.summonerId,
      puuid: m.puuid,
      name: nameOf(m) ?? String(m.summonerId),
    }));

  async function togglePartyType() {
    setUpdatingParty(true);
    const nextType = isOpenParty ? "closed" : "open";
    const attempts = [
      () => lcu.put("/lol-lobby/v2/lobby/partyType", nextType),
      () => lcu.put("/lol-lobby/v2/lobby/partyType", { partyType: nextType }),
      () => lcu.post("/lol-lobby/v2/lobby/partyType", nextType),
    ];
    try {
      let lastErr: unknown = null;
      for (const fn of attempts) {
        try {
          await fn();
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (lastErr) throw lastErr;
    } catch (e) {
      notify.error(t("Could not update lobby settings"), errorMessage(e));
    } finally {
      setUpdatingParty(false);
    }
  }

  async function setPositions(a: string, b: string) {
    try {
      await lcu.put("/lol-lobby/v2/lobby/members/localMember/position-preferences", { firstPreference: a, secondPreference: b });
    } catch (e) {
      notify.error(t("Could not change your positions"), errorMessage(e));
    }
  }
  const first = lobby.localMember.firstPositionPreference || "UNSELECTED";
  const second = lobby.localMember.secondPositionPreference || "UNSELECTED";

  const saveDialog = (
    <SaveMatchmadeLobbyDialog
      open={saveDialogOpen}
      initialName={title}
      queueId={lobby.gameConfig.queueId}
      mapId={lobby.gameConfig.mapId}
      gameMode={lobby.gameConfig.gameMode}
      modeLabel={title}
      teamSize={lobby.gameConfig.maxTeamSize || lobby.gameConfig.maxLobbySize || 5}
      partyType={lobby.partyType !== undefined ? (isOpenParty ? "open" : "closed") : undefined}
      localPosition={lobby.localMember.firstPositionPreference}
      localSecondPosition={lobby.localMember.secondPositionPreference}
      invitedMembers={invitedMembersToSave}
      onClose={() => setSaveDialogOpen(false)}
    />
  );

  return (
    // Its own scroll box, for Swiftplay's picks under the stage; the stage itself fills the page.
    // What the stage's videos spill past its edge is clipped, so no scrollbar comes and goes.
    <div className="h-full [overflow-y:clip]">
      <div className="relative h-full min-h-[600px] shrink-0">
        {/* Top left: back to the game select, the map icon and the queue. */}
        <div className="absolute left-0 top-0 z-10 flex h-[50px] items-center">
          <button
            type="button"
            onClick={onChooseMode}
            disabled={!isLeader || searching || updatingParty || busy}
            title={t("Choose another mode")}
            aria-label={t("Choose another mode")}
            className="group relative flex h-[50px] w-[60px] items-center justify-center disabled:pointer-events-none disabled:opacity-35"
          >
            {/* The client's gold back arrow, its hover picture fading over it. */}
            <span aria-hidden className="absolute h-[32px] w-[32px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PARTIES_BACK}.png)` }} />
            <span
              aria-hidden
              className="absolute h-[32px] w-[32px] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-active:opacity-0"
              style={{ backgroundImage: `url(${PARTIES_BACK}-over.png)` }}
            />
            <span
              aria-hidden
              className="absolute h-[32px] w-[32px] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-75 group-active:opacity-100"
              style={{ backgroundImage: `url(${PARTIES_BACK}-down.png)` }}
            />
          </button>
          <span className="h-[30px] border-l border-gold-5/60" />
          {mapArt && <img src={mapArt} alt="" draggable={false} className="ml-[20px] h-[28px] w-[28px] object-contain" />}
          {/* "SV · Ranked Solo/Duo · DRAFT": the map and the pick type are short words in capitals. */}
          <span className="ml-[12px] flex items-center gap-[8px] whitespace-nowrap font-display text-[16px] font-bold tracking-[0.05em] text-gold-1">
            {heading?.map && <span className="uppercase">{heading.map}</span>}
            {heading?.map && <Dot />}
            <span>{title}</span>
            {heading?.pick && <Dot />}
            {heading?.pick && <span className="uppercase">{heading.pick}</span>}
          </span>
          {heading?.info && (
            <span className="ml-[12px] flex">
              <InfoMark text={heading.info} />
            </span>
          )}
          {heading?.rewards && (
            <span className="ml-[12px] flex">
              <ModeRewards queueId={lobby.gameConfig.queueId} rewards={heading.rewards} />
            </span>
          )}
        </div>
        {/* Top right: save, and the open/closed party switch (leader). */}
        <div className="absolute right-[22px] top-[10px] z-10 flex items-center gap-[12px]">
          <div className="mr-[4px] flex h-[32px] items-center">
            <AutoAcceptToggle />
          </div>
          <button
            type="button"
            disabled={updatingParty || busy || searching}
            onClick={() => setSaveDialogOpen(true)}
            title={t("Save this lobby (queue, positions, and party members) to recreate later")}
            aria-label={t("Save lobby")}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/80 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1 disabled:opacity-40"
          >
            <Bookmark size={14} />
          </button>
          {lobby.partyType !== undefined && (
            <button
              type="button"
              role="switch"
              aria-checked={isOpenParty}
              disabled={!isLeader || updatingParty || busy || searching}
              onClick={() => void togglePartyType()}
              title={isOpenParty ? t("Open party") : t("Closed party")}
              aria-label={t("Toggle open or invite-only party")}
              className="relative flex h-[32px] w-[60px] items-center rounded-full border-2 border-gold-4 bg-hex-black/80 transition-colors hover:border-gold-2 disabled:opacity-50"
            >
              <span className={`absolute inset-[2px] rounded-full transition-colors duration-200 ${isOpenParty ? "bg-[#1e5a2a]" : "bg-transparent"}`} />
              <Check size={13} strokeWidth={3} className={`absolute left-[8px] text-[#7fe39a] transition-opacity duration-200 ${isOpenParty ? "opacity-100" : "opacity-0"}`} />
              <motion.span
                className="absolute top-[-2px] flex h-[32px] w-[32px] items-center justify-center rounded-full border-2 border-gold-4 bg-[#1e2328] text-gold-1"
                initial={false}
                animate={{ left: isOpenParty ? 26 : -2 }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.2, ease: EASE }}
              >
                {isOpenParty ? <Users size={14} /> : <Lock size={13} />}
              </motion.span>
            </button>
          )}
        </div>

        {arena ? (
          <ArenaTeams lobby={lobby} nameOf={nameOf} searching={searching} onInvite={onInvite} menu={menu} />
        ) : compact ? (
          <div className="absolute inset-x-[20px] bottom-[110px] top-[56px] grid grid-cols-6 content-start gap-2.5 overflow-y-auto">
            {ordered.slice(0, size).map((m, i) => (
              <motion.div
                key={m ? `m${m.summonerId}` : `empty-${i}`}
                layout={reduceMotion ? false : "position"}
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASE, layout: { duration: 0.35, ease: EASE } }}
              >
                {m ? (
                  <MemberCard member={m} oneRole={hidesSecond(lobby, m.firstPositionPreference)} name={nameOf(m)} local={m.summonerId === lobby.localMember.summonerId} canManage={isLeader && !searching} showPositions={showPositions} rankQueue={rankQueue} compact onMenu={(e) => menu.open(e, m)} scarce={scarce} />
                ) : (
                  <EmptySlot onInvite={onInvite} compact />
                )}
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="absolute inset-x-0 top-0 flex justify-center">
            {ordered.slice(0, size).map((m, i) => (
              <motion.div
                key={m ? `m${m.summonerId}` : `empty-${i}`}
                className="relative w-[196px]"
                layout={reduceMotion ? false : "position"}
                initial={reduceMotion || returning.current ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASE, layout: { duration: 0.35, ease: EASE } }}
              >
                {m ? (
                  <LobbyBanner
                    member={m}
                    oneRole={hidesSecond(lobby, m.firstPositionPreference)}
                    name={nameOf(m)}
                    local={m.summonerId === lobby.localMember.summonerId}
                    canManage={isLeader && !searching}
                    showPositions={showPositions}
                    rankQueue={rankQueue}
                    rankedLobby={rankedLobby}
                    quickPlay={isQuickPlay}
                    arriving={!returning.current}
                    menu={menu}
                    onOpenPicks={(i) => setPicker({ open: true, start: i })}
                  />
                ) : (
                  <EmptyBanner searching={searching} canInvite={lobby.localMember.allowedInviteOthers} onInvite={onInvite} />
                )}
              </motion.div>
            ))}
          </div>
        )}

        {/* Bottom left: the lobby chat, as in the client. */}
        <LobbyChat lobby={lobby} nameOf={nameOf} />

        {/* Bottom middle: X (leave, or stop the search), Find Match, the position picks. */}
        {/* Its empty sides let clicks through to the chat box beneath. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[18px] flex flex-col items-center">
          {/* What holds the queue back and what to know; the queue timer is on the social panel's card. */}
          <div className="mb-[12px]">
            <LobbyNotes notes={notes} />
          </div>
          {/* As the client lays it out: two 150px sides round the 188px button, so it sits under the middle banner. */}
          <div className="flex items-center [&_button]:pointer-events-auto">
            <div className="flex w-[150px] justify-end pr-[15px]">
              <XButton
                label={searching ? t("Stop queue") : t("Leave lobby")}
                data-sound="none"
                onClick={() => {
                  playSound("quit");
                  (searching ? onStop : onLeave)();
                }}
                onMouseEnter={() => !busy && playSound("quitHover")}
                disabled={busy}
                className="z-[1]"
              />
            </div>
            <FindMatchButton
              enabled={!busy && !searching && canFind}
              label={searching ? t("In queue") : penaltyLeft > 0 ? penaltyClock(penaltyLeft) : t("Find match")}
              busy={busy}
              title={canFind || searching ? undefined : penalty && penaltyLeft > 0 ? penaltyText(penalty, nameById, lobby.localMember.summonerId) : why.join("\n") || undefined}
              onClick={onFind}
            />
            <div className="flex w-[150px] items-center gap-[8px] pl-[15px]">
              {showPositions && (
                <>
                  <PositionPicker small needed={lacks(missing.first)} scarce={scarce} value={first} other={second} disabled={searching} onPick={(p) => void setPositions(...pickLane("first", p, first, second))} />
                  {!hidesSecond(lobby, first) && <PositionPicker small needed={lacks(missing.second)} scarce={scarce} value={second} other={first} disabled={searching} onPick={(p) => void setPositions(...pickLane("second", p, first, second))} />}
                </>
              )}
            </div>
          </div>
        </div>

        {invitePanel && <div className="absolute bottom-[20px] right-[36px] w-[288px]">{invitePanel}</div>}
      </div>

      {isQuickPlay && <QuickPlayPicker lobby={lobby} open={picker.open} start={picker.start} onClose={() => setPicker((p) => ({ ...p, open: false }))} />}
      {saveDialog}
      <PenaltyDialog penalty={penalty} left={penaltyLeft} nameOf={nameById} me={lobby.localMember.summonerId} />
      {menu.node}
    </div>
  );
}

/** The banner of a player who chose none. */
const PLAIN_BANNER = lcuAssetUrl("/lol-game-data/assets/ASSETS/Regalia/BannerSkins/default.png")!;

/** The round slot behind a challenge token. */
const TOKEN_RING = challengeArtUrl("challenges-shared/icon_background.png");

/** The ring of a player with neither a rank nor a level frame to show. */
const PLAIN_RING = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/eog-solid-ring.png";

type CrestLook = { kind: "ranked"; tier: string; division?: string } | { kind: "prestige"; level: number } | null;

interface MemberLook {
  crest: CrestLook;
  /** Their challenge level's crystal, under the crest. */
  crystal: string | null;
  title: string;
  tokens: { name: string; icon: string | null }[];
  /** The banner skin's picture (the client's plain banner is one too). */
  banner: string;
}

interface RegaliaEntry {
  id: string;
  idSecondary: string;
  assetPath: string;
  regaliaType: string;
}

/**
 * How a member looks on their banner, as the client draws it: in a ranked lobby the crest is
 * that queue's rank, elsewhere the crest the player chose (their best rank or the level frame);
 * the title and three tokens they show; and their banner skin (challenge summary's bannerId:
 * 1 plain, 2 last season's rank, 3 and up an event's).
 */
function useMemberLook(member: LobbyMember, rankQueue: string | null): MemberLook {
  const human = !member.isBot && member.summonerId > 0;
  const { data: regalia } = useLcuQuery<{
    crestType?: string;
    highestRankedEntry?: { tier?: string; division?: string } | null;
    lastSeasonHighestRank?: string;
    summonerLevel?: number;
  }>(human ? `/lol-regalia/v2/summoners/${member.summonerId}/regalia` : null, { retry: false, keep: true });
  const { data: summary } = useLcuQuery<{
    bannerId?: string;
    prestigeCrestBorderLevel?: number;
    overallChallengeLevel?: string;
    title?: { itemId: number; name?: string };
    topChallenges?: { id?: number; name?: string; currentLevel?: string; levelToIconPath?: Record<string, string> }[];
  }>(human && member.puuid ? `/lol-challenges/v1/summary-player-data/player/${member.puuid}` : null, { retry: false, keep: true });
  const { data: ranked } = useLcuQuery<RankedStats>(human && rankQueue && member.puuid ? `/lol-ranked/v1/ranked-stats/${member.puuid}` : null, { retry: false, keep: true });
  const { data: entries } = useGameData<RegaliaEntry[]>("regalia.json");
  const texts = useChallengeTexts();

  let crest: CrestLook = null;
  if (rankQueue) {
    const q = ranked?.queues?.find((x) => x.queueType === rankQueue);
    if (q && isRanked(q.tier)) crest = { kind: "ranked", tier: q.tier, division: q.division };
  } else if (regalia?.crestType === "ranked" && isRanked(regalia.highestRankedEntry?.tier)) {
    crest = { kind: "ranked", tier: regalia.highestRankedEntry!.tier!, division: regalia.highestRankedEntry!.division };
  } else if (regalia?.crestType === "prestige") {
    crest = { kind: "prestige", level: summary?.prestigeCrestBorderLevel || regalia.summonerLevel || member.summonerLevel || 1 };
  }

  const bannerId = summary?.bannerId || "1";
  const skins = (entries ?? []).filter((r) => r.regaliaType === "kBanner" && r.id === bannerId);
  const last = regalia?.lastSeasonHighestRank;
  const skin = bannerId === "2" ? skins.find((r) => r.idSecondary === (last && last !== "NONE" ? last : "UNRANKED")) : skins[0];

  const titleId = summary?.title?.itemId;
  const level = summary?.overallChallengeLevel;
  return {
    crest,
    crystal: level && level !== "NONE" ? challengeArtUrl(`challenges-shared/crystal_${level.toLowerCase()}.png`) : null,
    title: titleId !== undefined && titleId !== -1 ? texts.title(titleId) || summary?.title?.name || "" : "",
    tokens: (summary?.topChallenges ?? []).slice(0, 3).map((c) => ({
      name: (c.id && texts.challenge(c.id)?.name) || c.name || "",
      icon: c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null,
    })),
    banner: (skin && lcuAssetUrl(skin.assetPath)) || PLAIN_BANNER,
  };
}

/**
 * The member's icon in their crest, the client's sizes (lol-regalia-parties-v2): a 100px box on
 * your own banner, 88px on the others; the icon fills 78 % of it, and a level frame is twice the
 * box, 49 % out to the left and 43 % above.
 */
function MemberCrest({ iconId, crest, box, still, unfold }: { iconId: number; crest: CrestLook; box: number; still?: boolean; unfold?: "wait" | "play" }) {
  const icon = <GameImage src={profileIconUrl(iconId)} alt={t("Summoner icon")} className="h-full w-full rounded-full bg-hex-black" />;
  if (crest?.kind === "ranked")
    return (
      <RankedCrest box={box} tier={crest.tier} division={crest.division} still={still} unfold={unfold}>
        {icon}
      </RankedCrest>
    );
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: box, height: box }}>
      <div style={{ width: box * CREST_ICON_SHARE, height: box * CREST_ICON_SHARE }}>{icon}</div>
      {/* Not on a banner that is only coming: what its player shows may not be known yet. */}
      {!crest && unfold !== "wait" && <img src={PLAIN_RING} alt="" draggable={false} className="pointer-events-none absolute left-[2.5%] top-[2.5%] h-[95%] w-[95%]" />}
      {crest?.kind === "prestige" && (
        <img
          src={levelFrameUrl(crest.level)}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ width: box * 2, height: box * 2, left: box * -0.49, top: box * -0.43 }}
        />
      )}
    </div>
  );
}

/**
 * The client's banner geometry (lol-regalia-parties-v2 and lol-parties' v2-banner), with its 592px
 * banner box starting 82px above this page. The art is 580x1480: drawn 148 % of the 196px column
 * on your own banner, 132 % on the others, its tip 1399px down the art.
 */
const BANNER_LAYOUT = {
  local: { height: 511, art: { width: 290, top: -189 }, crest: { box: 100, top: 158 }, name: 288, title: 312, tokens: { top: 346, ring: 46, icon: 40 }, positions: 442 },
  other: { height: 489, art: { width: 259, top: -135 }, crest: { box: 88, top: 162 }, name: 273, title: 297, tokens: { top: 331, ring: 38, icon: 32 }, positions: 405 },
} as const;

/** The banner behind a member: their banner skin, or the client's plain one. */
function BannerBack({ art, layout }: { art: string; layout: { width: number; top: number } }) {
  const [loaded, setLoaded] = useState(() => shownImages.has(art));
  return (
    <img
      src={art}
      alt=""
      draggable={false}
      onLoad={() => {
        shownImages.add(art);
        setLoaded(true);
      }}
      className={`pointer-events-none absolute left-1/2 max-w-none -translate-x-1/2 transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
      style={{ width: layout.width, height: (layout.width * 1480) / 580, top: layout.top }}
    />
  );
}

/**
 * The challenge crystal hanging from a crest, 58px under its middle: 70 % of the box on your own
 * banner; on the others 67 % and 11px higher (the client's medium crest).
 */
function CrestCrystal({ src, box, local }: { src: string; box: number; local: boolean }) {
  const size = box * (local ? 0.7 : 0.67);
  const edge = (box - size) / 2;
  return (
    <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ width: size, height: size, left: local ? edge + 1 : edge, top: edge + (local ? 58 : 47) }} />
  );
}

/** The client's light over a banner whose player joins, or comes back from the last game. */
const RETURN_VIDEO = "challenges/lobby-banner-intro.webm";
const RETURN_CREST_VIDEO = "lobby-crystal-intro-member.webm";

/**
 * True while the banner's light falls after its player came back to the lobby. A timer, not the
 * video's end: a video that can't load must not leave it on.
 */
function useReturned(away: boolean): boolean {
  const before = useRef(away);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const back = before.current && !away;
    before.current = away;
    setReturned(back);
    if (!back) return;
    const id = window.setTimeout(() => setReturned(false), LIGHT_MS);
    return () => window.clearTimeout(id);
  }, [away]);
  return returned;
}

/** How long the light falls, and when a crest's wings unfold: on the others the light on the crest is over first. */
const LIGHT_MS = 1300;
const WINGS_MS = { local: 400, other: 1300 };

/**
 * A member who has just joined, or a party just opened (`arriving` as the banner appears): the light
 * falls, then the wings unfold, as in the client. `unfold` is undefined for a banner that was there.
 */
function useArrival(arriving: boolean, local: boolean): { light: boolean; unfold?: "wait" | "play" } {
  const [arrival] = useState(arriving);
  const [light, setLight] = useState(arriving);
  const [unfold, setUnfold] = useState<"wait" | "play">("wait");
  useEffect(() => {
    if (!arrival) return;
    const ids = [window.setTimeout(() => setLight(false), LIGHT_MS), window.setTimeout(() => setUnfold("play"), local ? WINGS_MS.local : WINGS_MS.other)];
    return () => ids.forEach((id) => window.clearTimeout(id));
    // Whose banner it is doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival]);
  return { light, unfold: arrival ? unfold : undefined };
}

/** A party member's banner: crest (their rank or chosen crest), name with the leader's crown, title, tokens, positions. */
function LobbyBanner({
  member,
  name,
  local,
  canManage,
  showPositions,
  oneRole,
  rankQueue,
  rankedLobby,
  quickPlay,
  arriving,
  onOpenPicks,
  menu,
}: {
  member: LobbyMember;
  name?: string;
  local: boolean;
  canManage: boolean;
  showPositions: boolean;
  /** Only their first position counts (`hidesSecond`). */
  oneRole: boolean;
  rankQueue: string;
  rankedLobby: boolean;
  /** Swiftplay: the member's two picks go under the banner. */
  quickPlay: boolean;
  /** Read as the banner appears: the player has just joined, not merely come into view. */
  arriving: boolean;
  /** The local player's picks open the picker. */
  onOpenPicks?: (index: 0 | 1) => void;
  menu: MemberMenu;
}) {
  const box = useRef<HTMLDivElement>(null);
  const hover = useMemberHover(member, box);
  const look = useMemberLook(member, rankedLobby ? rankQueue : null);
  const [busyAction, setBusyAction] = useState(false);
  async function act(path: string, failTitle: string) {
    setBusyAction(true);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${member.summonerId}/${path}`);
    } catch (e) {
      notify.error(failTitle, errorMessage(e));
    } finally {
      setBusyAction(false);
    }
  }
  const positions = [member.firstPositionPreference, oneRole ? "" : member.secondPositionPreference].filter((p) => p && p !== "UNSELECTED");
  const at = BANNER_LAYOUT[local ? "local" : "other"];
  const reduceMotion = useReduceMotion();
  // Not back from the last game yet: as in the client no banner and a dim crest, until they return.
  const away = !!member.showGhostedBanner;
  const returned = useReturned(away) && !reduceMotion;
  const arrival = useArrival(arriving && !away && !reduceMotion, local);
  const light = returned || arrival.light;
  // Swiftplay lifts everything 25px to make room for the two picks.
  const up = quickPlay ? 25 : 0;
  return (
    <div
      className="group relative"
      style={{ height: at.height }}
      onContextMenu={(e) => {
        hover.close();
        menu.open(e, member);
      }}
    >
      {/* The banner itself comes 0.2 s into the light. */}
      <motion.div initial={arrival.light ? { opacity: 0 } : false} animate={{ opacity: away ? 0 : 1 }} transition={{ duration: 0.3, ease: EASE, delay: light ? 0.2 : 0 }} className="absolute inset-0">
        <BannerBack key={look.banner} art={look.banner} layout={at.art} />
      </motion.div>
      <AnimatePresence initial={false}>
        {light && (
          <motion.video
            key="light"
            src={`${STATIC_VIDEOS}/${RETURN_VIDEO}`}
            autoPlay
            muted
            playsInline
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute left-1/2 top-[-142px] z-[1] w-[316px] max-w-none"
            style={{ x: "-50%" }}
          />
        )}
      </AnimatePresence>
      {!local && canManage && (
        <div className="absolute inset-x-0 top-[62px] z-10 flex justify-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act(member.allowedInviteOthers ? "revoke-invite" : "grant-invite", t("Could not update invite permission"))}
            title={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-label={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-pressed={member.allowedInviteOthers}
            className={`flex h-[26px] w-[26px] items-center justify-center border transition-colors disabled:opacity-40 ${
              member.allowedInviteOthers ? "border-gold-3/80 bg-gold-6/40 text-gold-1 hover:border-gold-2" : "border-hex-line bg-hex-black/80 text-grey-2 hover:border-gold-3 hover:text-gold-1"
            }`}
          >
            <UserPlus size={12} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act("promote", t("Could not transfer leadership"))}
            title={t("Transfer leadership")}
            aria-label={t("Transfer leadership")}
            className="flex h-[26px] w-[26px] items-center justify-center border border-hex-line bg-hex-black/80 text-grey-2 transition-colors hover:border-gold-3 hover:text-gold-1 disabled:opacity-40"
          >
            <Crown size={12} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act("kick", t("Could not remove player"))}
            title={t("Kick player")}
            aria-label={t("Kick player")}
            className="flex h-[26px] w-[26px] items-center justify-center border border-hex-line bg-hex-black/80 text-grey-2 transition-colors hover:border-loss hover:text-loss disabled:opacity-40"
          >
            {busyAction ? <Spinner size={10} /> : <UserMinus size={12} />}
          </button>
        </div>
      )}
      {/* The player's card opens from their crest and name, not from the whole banner. */}
      <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: at.crest.top - up }}>
        <div ref={box} onMouseEnter={hover.onMouseEnter} onMouseLeave={hover.onMouseLeave} className="pointer-events-auto relative" style={{ width: at.crest.box, height: at.crest.box }}>
          <motion.div initial={false} animate={{ opacity: away ? 0.5 : 1 }} transition={{ duration: 0.3, ease: EASE }} className="absolute inset-0">
            <MemberCrest iconId={member.summonerIconId} crest={look.crest} box={at.crest.box} still={away || returned} unfold={arrival.unfold} />
            {look.crystal && <CrestCrystal src={look.crystal} box={at.crest.box} local={local} />}
          </motion.div>
          {(returned || (arrival.light && !local)) && (
            <video src={`${STATIC_VIDEOS}/${RETURN_CREST_VIDEO}`} autoPlay muted playsInline className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 mix-blend-screen" />
          )}
        </div>
      </div>
      <div onMouseEnter={hover.onMouseEnter} onMouseLeave={hover.onMouseLeave} className="absolute inset-x-[18px] flex h-[20px] items-center justify-center gap-[5px]" style={{ top: at.name - up }}>
        {member.isLeader && <Crown size={15} className="shrink-0 fill-current text-gold-2" aria-label={t("Party leader")} />}
        <span className="truncate font-display text-[16px] font-bold leading-[18px] tracking-[0.025em] text-gold-1">{member.isBot ? t("Bot player") : (name ?? "…")}</span>
      </div>
      {/* Under the name the player's title, then their three challenge tokens (empty rings when unset). */}
      <div className="absolute inset-x-[10px] truncate text-center text-[14px] leading-[24px] tracking-[0.025em] text-[#a09b8c]" style={{ top: at.title - up }}>
        {look.title}
      </div>
      {away && !local && (
        <div role="img" aria-label={t("Not back in the lobby yet")} title={t("Not back in the lobby yet")} className="absolute inset-x-0 flex justify-center gap-[5px]" style={{ top: 320 - up }}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="lobby-wait-dot h-[4px] w-[4px] rounded-[2px] bg-gold-1" style={{ animationDelay: `${(i - 2) * 0.1}s` }} />
          ))}
        </div>
      )}
      {!member.isBot && (
        <div className={`absolute inset-x-0 flex justify-center gap-[4px] transition-opacity duration-300 ${away ? "pointer-events-none opacity-0" : ""}`} style={{ top: at.tokens.top - up }}>
          {[0, 1, 2].map((i) => {
            const tok = look.tokens[i];
            return (
              <span
                key={i}
                title={tok?.name}
                className="relative isolate flex items-center justify-center"
                style={{ width: at.tokens.ring, height: at.tokens.ring }}
              >
                <ArtBack src={TOKEN_RING} className="bg-contain" />
                {tok?.icon && (
                  <span style={{ width: at.tokens.icon, height: at.tokens.icon }}>
                    <GameImage src={tok.icon} alt={tok.name} className="h-full w-full object-contain" />
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}
      {quickPlay && !member.isBot && (
        <div className="absolute inset-x-0 top-[398px] z-10">
          <QuickPicks member={member} onOpen={local ? onOpenPicks : undefined} />
        </div>
      )}
      {showPositions && positions.length > 0 && (
        <div className={`absolute inset-x-0 flex justify-center gap-[14px] transition-opacity duration-300 ${away ? "pointer-events-none opacity-0" : ""}`} style={{ top: at.positions }}>
          {positions.map((p) => (
            <span key={p} title={t(POSITION_LABEL[p] ?? p)} className="flex">
              <PositionIcon position={p} size={24} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Arena: players per team and teams per lobby (3x6 is 18 players in threes, the duo Arena 16 in twos). */
function arenaShape(lobby: Lobby) {
  const total = Math.max(lobby.gameConfig.maxLobbySize, lobby.members.length);
  const perTeam = total % 3 === 0 ? 3 : 2;
  return { perTeam, teams: Math.ceil(total / perTeam) };
}

/**
 * The client's Arena lobby: a box per team (three columns, scrolling past two rows), a row per
 * place. A filled place shows the player (icon, the leader's crown, name, title); an open one
 * the "+" to invite and, on the right, the swap that moves you there (subteamData).
 */
function ArenaTeams({ lobby, nameOf, searching, onInvite, menu }: { lobby: Lobby; nameOf: (m: LobbyMember) => string | undefined; searching: boolean; onInvite: () => void; menu: MemberMenu }) {
  const { perTeam, teams } = arenaShape(lobby);
  const [moving, setMoving] = useState<string | null>(null);
  const at = (team: number, place: number) => lobby.members.find((m) => m.subteamIndex === team && m.intraSubteamPosition === place);
  async function moveTo(team: number, place: number) {
    const key = `${team}:${place}`;
    setMoving(key);
    try {
      await lcu.put("/lol-lobby/v2/lobby/subteamData", { subteamIndex: team, intraSubteamPosition: place });
    } catch (e) {
      notify.error(t("Could not change your team"), errorMessage(e));
    } finally {
      setMoving(null);
    }
  }
  return (
    // Its own scroll box between the header and the footer; the boxes rise in one by one.
    <div className="absolute inset-x-0 bottom-[96px] top-[58px] overflow-y-auto px-[30px] [overflow-x:clip] [scrollbar-gutter:stable]">
      <div className="grid grid-cols-3 gap-[22px] pb-[8px]">
        {Array.from({ length: teams }, (_, i) => i + 1).map((team, i) => (
          <motion.div
            key={team}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, ease: EASE, delay: i * 0.04 }}
            className="border border-gold-4 bg-hex-black/70"
          >
            {Array.from({ length: perTeam }, (_, j) => j + 1).map((place) => {
              const m = at(team, place);
              const local = m?.summonerId === lobby.localMember.summonerId;
              return (
                <div key={place} className="relative flex h-[64px] items-center border-b border-[#1e2328] px-[14px] last:border-b-0">
                  {m ? (
                    <ArenaMember member={m} name={nameOf(m)} local={local} menu={menu} />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onInvite}
                        disabled={searching || !lobby.localMember.allowedInviteOthers}
                        title={t("Invite friends")}
                        aria-label={t("Invite friends")}
                        className="mx-auto flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/60 text-gold-1 transition-colors hover:border-gold-2 disabled:pointer-events-none disabled:opacity-40"
                      >
                        <Plus size={20} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void moveTo(team, place)}
                        disabled={searching || moving !== null}
                        title={t("Move here")}
                        aria-label={t("Move here")}
                        className="absolute right-[14px] flex h-[28px] w-[28px] items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/60 text-gold-1 transition-colors hover:border-gold-2 disabled:pointer-events-none disabled:opacity-40"
                      >
                        {moving === `${team}:${place}` ? <Spinner size={11} /> : <ArrowDownUp size={13} />}
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/** A filled Arena place: icon, the leader's crown, the name (gold for you), the title under it. */
function ArenaMember({ member, name, local, menu }: { member: LobbyMember; name?: string; local: boolean; menu: MemberMenu }) {
  const box = useRef<HTMLDivElement>(null);
  const hover = useMemberHover(member, box);
  const look = useMemberLook(member, null);
  const reduceMotion = useReduceMotion();
  return (
    // Moving to another place slides the row there.
    <motion.div
      ref={box}
      onMouseEnter={hover.onMouseEnter}
      onMouseLeave={hover.onMouseLeave}
      onContextMenu={(e) => {
        hover.close();
        menu.open(e, member);
      }}
      layoutId={reduceMotion ? undefined : `arena-member-${member.summonerId}`}
      transition={{ duration: 0.35, ease: EASE }}
      className={`-mx-[14px] flex h-full w-[calc(100%+28px)] items-center gap-[12px] px-[14px] transition-opacity duration-300 ${member.showGhostedBanner ? "opacity-50" : ""} ${local ? "bg-gradient-to-r from-teal-2/15 to-transparent" : ""}`}
    >
      <GameImage src={profileIconUrl(member.summonerIconId)} alt="" className="h-[40px] w-[40px] shrink-0 rounded-full border-2 border-gold-4 bg-hex-black" />
      <div className="min-w-0">
        <div className="flex items-center gap-[6px]">
          {member.isLeader && <Crown size={13} className="shrink-0 fill-current text-gold-2" aria-label={t("Party leader")} />}
          <span className={`truncate font-display text-[14px] font-bold tracking-[0.025em] ${local ? "text-gold-1" : "text-gold-1"}`}>{member.isBot ? t("Bot player") : (name ?? "…")}</span>
        </div>
        {look.title && <div className="truncate text-[12px] text-[#a09b8c]">{look.title}</div>}
      </div>
    </motion.div>
  );
}

/**
 * An open place, as the client's banner-placeholder draws it: its invite button, or while searching
 * an empty banner (a looping video; its still picture with Reduce motion). Someone invited gets no
 * banner: the client's code means to draw one too, but in its lobby none ever shows.
 */
function EmptyBanner({ searching, canInvite, onInvite }: { searching: boolean; canInvite: boolean; onInvite: () => void }) {
  const reduceMotion = useReduceMotion();
  return (
    <div className="relative" style={{ height: BANNER_LAYOUT.other.height }}>
      <AnimatePresence initial={false}>
        {searching ? (
          <motion.span key="banner" className="pointer-events-none absolute inset-x-0 top-[-82px] h-[592px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {reduceMotion ? (
              <span className="block h-full w-full bg-contain bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/invited-banner.png)`, backgroundPositionY: -1 }} />
            ) : (
              <video src={`${PARTIES}/parties-v2/invited-banner.webm`} autoPlay muted loop playsInline className="h-full w-full" />
            )}
          </motion.span>
        ) : (
          <motion.button
            key="plus"
            type="button"
            onClick={onInvite}
            disabled={!canInvite}
            title={t("Invite friends")}
            aria-label={t("Invite friends")}
            className="group absolute left-[58px] top-[174px] h-[80px] w-[80px] rounded-full disabled:pointer-events-none disabled:opacity-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            <img src={`${PARTIES}/banner-invite.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
            <img src={`${PARTIES}/banner-invite-hover.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-active:opacity-0" />
            <img src={`${PARTIES}/banner-invite-click.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full opacity-0 group-active:opacity-100" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The client's own button videos (rcp-fe-lol-static-assets): hextech light round Find Match. */
const STATIC_VIDEOS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/videos";
type FindMatchVideo = "intro" | "idle" | "hover" | "active";
const FIND_MATCH_VIDEOS: FindMatchVideo[] = ["intro", "idle", "hover", "active"];
const FIND_MATCH_PICTURES = ["button-find-match", "button-find-match-over", "button-find-match-down", "button-find-match-disabled"] as const;

/**
 * Find Match as the client draws it (find-match-button-wrapper, 188x48): the button picture
 * for its state, and over it the client's videos with transparency (230x100, 21px out to the
 * sides and 27px above): an intro when it becomes usable, an idle loop, a hover loop and a
 * flash on click. The footer wings run out from its top edge. With Reduce motion only the
 * pictures show (the hover picture on hover).
 */
export function FindMatchButton({ enabled, label, busy, title, onClick }: { enabled: boolean; label: string; busy: boolean; title?: string; onClick: () => void }) {
  const reduceMotion = useReduceMotion();
  const lang = useLang();
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  const [clicked, setClicked] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The intro plays again whenever the button becomes usable. A button disabled under the pointer
  // sends no mouse-leave, so the hover is read afresh.
  useEffect(() => {
    setHover(!!root.current?.matches(":hover"));
    if (!enabled) {
      setIntroDone(false);
      setClicked(false);
    }
  }, [enabled]);
  const playing: FindMatchVideo | null = reduceMotion ? null : clicked ? "active" : !enabled ? null : !introDone ? "intro" : hover ? "hover" : "idle";
  const picture = !enabled ? "button-find-match-disabled" : down ? "button-find-match-down" : hover && reduceMotion ? "button-find-match-over" : "button-find-match";
  return (
    <div ref={root} className="relative h-[48px] w-[188px] shrink-0">
      <span aria-hidden className="pointer-events-none absolute left-[-110px] top-0 h-[28px] w-[122px] bg-cover" style={{ backgroundImage: `url(${PARTIES}/footer-wing.png)` }} />
      <span aria-hidden className="pointer-events-none absolute right-[-110px] top-0 h-[28px] w-[122px] -scale-x-100 bg-cover" style={{ backgroundImage: `url(${PARTIES}/footer-wing.png)` }} />
      <button
        type="button"
        data-sound="none"
        disabled={!enabled}
        title={title}
        onClick={() => {
          setClicked(true);
          playSound("findMatch");
          onClick();
        }}
        onMouseEnter={() => {
          setHover(true);
          if (enabled) playSound("findMatchHover");
        }}
        onMouseLeave={() => (setHover(false), setDown(false))}
        onMouseDown={() => setDown(true)}
        onMouseUp={() => setDown(false)}
        className="absolute inset-0 disabled:cursor-default"
      >
        {/* The state pictures stacked, crossfading. */}
        {FIND_MATCH_PICTURES.map((name) => (
          <span
            key={name}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[length:188px_47px] bg-top bg-no-repeat transition-opacity duration-150"
            style={{ backgroundImage: `url(${PARTIES}/${name}.png)`, opacity: name === picture ? 1 : 0 }}
          />
        ))}
        {!reduceMotion && (
          <VideoLayers
            names={FIND_MATCH_VIDEOS}
            src={(name) => `${STATIC_VIDEOS}/find-match-button-${name}.webm`}
            current={playing}
            loop={(name) => name === "idle" || name === "hover"}
            onEnded={(name) => (name === "intro" ? setIntroDone(true) : name === "active" && setClicked(false))}
            className="pointer-events-none absolute left-[-21px] top-[-27px] h-[100px] w-[230px] max-w-none"
          />
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center pb-[2px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] transition-colors duration-150 ${lang === "en" ? "uppercase" : ""} ${
            !enabled ? "text-[#808080]" : down ? "text-teal-4" : "text-white"
          }`}
        >
          {busy ? <Spinner size={14} /> : label}
        </span>
      </button>
    </div>
  );
}

/** The same setting as in Champion Select, for queues with a match-found prompt. */
function AutoAcceptToggle() {
  const autoAccept = useAutomation((s) => s.autoAccept);
  const set = useAutomation((s) => s.set);
  // Short, so the row fits beside every tab and the saved lobbies' count; the whole of it on hover.
  return (
    <span title={t("Auto-accept matches")}>
      <Toggle compact checked={autoAccept} onChange={(v) => set({ autoAccept: v })} label={t("Auto-accept")} />
    </span>
  );
}
