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
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { english } from "@/components/EnglishWords";
import { ArrowDownUp, Bookmark, Crown, Eye, Plus, UserMinus, UserPlus, Users } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { ConfirmDialog, GameImage, Spinner, useEscape } from "@/components/ui";
import { XButton } from "@/components/XButton";
import { useSummoners } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { centredOrder } from "@/lib/partyOrder";
import { profileIconUrl, rankEmblemUrl } from "@/lib/assets";
import { errorMessage, formatRank, isRanked } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { pickLane } from "@/lib/lanePicks";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import type { Lobby, LobbyMember, RankedStats, SearchState } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useLobbySetup } from "@/stores/lobbySetup";
import { useSavedLobbies, type SavedLobbyMember } from "@/stores/savedLobbies";
import { PenaltyDialog } from "./PenaltyDialog";
import { createPracticeTool, CustomGameForm, LOBBY_WAIT_MS, SavedLobbiesPanel, useCustomGame } from "./CustomGame";
import { QuickPlayPicker } from "./SwiftplayPicker";
import { TournamentButton, JoinCustomList, useJoinCustom } from "./JoinCustom";
import { autofillNote, canStartQueue, canWatch, isFull, lockReason, longestPenalty, hidesSecond, missingPositions, partyWarnings, penaltyClock, penaltyText, whyNotStart, type AutofillData } from "@/lib/lobbyRules";
import { LobbyNotes, ModeRewards, useCountdown, useEligibility, useMemberHover, useMemberMenu, type LobbyNote, type MemberMenu } from "./lobbyParts";
import { LobbyChat } from "./LobbyChat";
import { ModeTutorial, type Tutorial } from "./ModeTutorial";
import { ArrowFooter } from "@/components/ArrowFooter";
import { t, tk, useLang } from "@/i18n";
import { useNav } from "@/stores/navigation";
import { motion } from "framer-motion";
import { fivesOpenAt } from "@/lib/fivesQueue";
import { EASE, FadeSwitch, Pop, useReduceMotion } from "@/components/motion";
import { FIVES_QUEUE, InfoMark, queueOrder, type MapInfo, PARTIES, PriorityMark, POSITIONS, POSITION_LABEL, PositionIcon, type QueueInfo, isTft } from "@/features/client-tools/play/queueInfo";
import { GameTypeCards, TRAINING_EXTRAS } from "@/features/client-tools/play/GameTypeCards";
import { AdvancedQueuePanel } from "@/features/client-tools/play/AdvancedQueues";
import { EmptyBanner, LobbyBanner, useMemberLook } from "@/features/client-tools/play/LobbyBanner";
import { CopyLinkButton, FriendRanksButton, PartySwitch } from "@/features/client-tools/play/PartyButtons";
import { AutoAcceptToggle, FindMatchButton } from "@/features/client-tools/play/FindMatchButton";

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
/** "2 d 4 h", "5 h 12 m". */
const span = (ms: number) => {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(min / 60);
  return h >= 24 ? t("{d}d {h}h", { d: Math.floor(h / 24), h: h % 24 }) : t("{h}h {m}m", { h, m: min % 60 });
};
/**
 * `onClose`: opened from a party lobby's Back to pick another mode: X goes back to the lobby,
 * and so does a mode confirmed here (the party moves to it).
 */
export function PlayScreen({ onClose }: { onClose?: () => void } = {}) {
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

  // The client's own order of the queues under a card, a list of their ids.
  const { data: order } = useLcuQuery<string>("/lol-client-config/v3/client-config/operational.queues.order", { retry: false, keep: true });
  const available = useMemo(
    () =>
      (queues ?? []).filter(
        (q) =>
          // What you can't play yet shows too, locked, as in the client.
          (q.queueAvailability === "Available" || q.queueAvailability === "DoesntMeetRequirements" || q.id === FIVES_QUEUE) &&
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
    for (const list of m.values()) list.sort((a, b) => queueOrder(a.id, b.id, order) || (b.gameSelectPriority ?? 0) - (a.gameSelectPriority ?? 0));
    return [...m.entries()].sort((a, b) => (b[1][0]?.gameSelectPriority ?? 0) - (a[1][0]?.gameSelectPriority ?? 0));
  }, [available, order]);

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
  const { data: chat } = useLcuQuery<{ platformId?: string }>("/lol-chat/v1/me", { keep: true });
  const lockOf = (q: QueueInfo): string =>
    (q.id === FIVES_QUEUE && q.queueAvailability === "PlatformDisabled" && t("Available in {time}", { time: span(fivesOpenAt(Date.now(), chat?.platformId ?? "") - Date.now()) })) ||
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
      {/* The client's game select tabs, at its places (measured in the client): PvP / Co-op vs. AI /
          Training | custom games, then Hexcore's own two. */}
      <nav className="relative z-10 flex h-[36px] shrink-0 items-center pb-[2px] pl-[17px]">
        {CATEGORIES.map((c) => (
          <Fragment key={c.id}>
            {c.id === "custom" && <span className="ml-[11px] mr-[34px] h-[14px] shrink-0 border-l border-gold-4" />}
            <button
              type="button"
              data-sound="textClick"
              aria-current={category === c.id ? "page" : undefined}
              onClick={() => {
                if (c.id !== category) setPlay({ category: c.id, group: null, queueId: null });
              }}
              className="sub-tab h-[20px] shrink-0"
            >
              {english(t(c.label))}
              {c.id === "saved" && savedCount > 0 && (
                <span className="ml-[6px] border border-gold-5/60 bg-gold-6/30 px-[4px] py-[1px] font-sans text-[10px] font-semibold leading-none tracking-normal text-gold-1">{savedCount}</span>
              )}
            </button>
          </Fragment>
        ))}
        <span className="absolute left-[1002px] top-[7px]">
          <TournamentButton state={join} />
        </span>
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
          <div className="absolute inset-0 overflow-hidden">
            <CustomGameForm game={custom} upper={lang === "en"} />
          </div>
        ) : category === "join" ? (
          <JoinCustomList state={join} />
        ) : (
          // Laid out as Join Custom is: a heading, then rows on the page itself.
          <div className="absolute inset-0 overflow-y-auto pb-[24px] pl-[34px] pr-[20px] pt-[24px] [scrollbar-gutter:stable]">
            {category === "saved" ? <SavedLobbiesPanel /> : <AdvancedQueuePanel queues={queues} names={names} />}
          </div>
        )}
      </FadeSwitch>

      {/* The client's game select footer: the arrow footer (close and Confirm), with Hexcore's
          save just outside it on the right (kept, dimmed, where there's nothing to save). */}
      <Pop show={hasFooter} className="pointer-events-none absolute inset-x-0 bottom-[13px] z-10 flex h-[44px] items-center justify-center">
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
        {/* Hexcore's own, in the row's free corner: the tabs above take all of theirs. */}
        <div className="pointer-events-auto absolute bottom-[12px] right-[17px] whitespace-nowrap">
          <AutoAcceptToggle />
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
/* ------------------------------------------------------------------ */
/* Party lobby                                                         */
/* ------------------------------------------------------------------ */

function PositionPicker({
  value,
  onPick,
  other,
  slot,
  small = false,
  disabled = false,
  needed = false,
  scarce,
}: {
  /** Which of the two picks this is. */
  slot: "first" | "second";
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
        data-sound={open ? "none" : "rolesOpen"}
        className={`relative flex items-center justify-center rounded-full ${small ? "group h-[32px] w-[32px] disabled:brightness-[.8] disabled:grayscale" : `h-10 w-10 border bg-hex-black/70 transition-colors hover:border-gold-2 disabled:opacity-50 ${needed ? "border-gold-2" : "border-gold-4"}`}`}
        onClick={() => setOpen((o) => !o)}
        title={POSITION_LABEL[value] ? t(POSITION_LABEL[value]!) : t("Choose a position")}
      >
        {needed && <span aria-hidden className="absolute inset-[-1px] animate-pulse rounded-full shadow-[0_0_8px_2px_rgb(var(--gold-2)/0.7)] motion-reduce:animate-none" />}
        {small ? (
          <>
            {["", "-over", "-down"].map((state) => (
              <span
                key={state}
                aria-hidden
                className={`absolute inset-0 bg-cover transition-opacity duration-150 ${state && "opacity-0"} ${state === "-over" ? "group-enabled:group-hover:opacity-100" : state ? "group-enabled:group-active:opacity-100" : ""}`}
                style={{ backgroundImage: `url(${PARTIES}/button-role-selector${state}.png)` }}
              />
            ))}
            <img src={`${PARTIES}/icon-position-button-${(POSITION_LABEL[value] ? value : "UNSELECTED").toLowerCase()}.png`} alt="" draggable={false} className="relative h-[18px] w-[18px] saturate-[.2]" />
          </>
        ) : (
          <PositionIcon position={value} size={22} />
        )}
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
                    data-sound="roleSelect"
                    className={`relative flex h-9 w-9 items-center justify-center rounded-full border ${p === value ? "border-gold-2 bg-gold-6/40" : p === other ? "border-gold-6 hover:border-gold-4" : "border-transparent hover:border-gold-4"}`}
                    onClick={() => {
                      playSound(slot === "first" ? "rolePrimary" : "roleSecondary");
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
                <PositionPicker slot="first" scarce={scarce} value={first || "UNSELECTED"} other={second} onPick={(p) => void setPositions(...pickLane("first", p, first, second))} />
                {!compact && <span className="text-[10px] text-grey-muted">{posLabel(first || "UNSELECTED")}</span>}
              </div>
              {!oneRole && (
                <div className="flex flex-col items-center gap-1">
                  <PositionPicker slot="second" scarce={scarce} value={second || "UNSELECTED"} other={first} onPick={(p) => void setPositions(...pickLane("second", p, first, second))} />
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
  /** The queue's short name ("Normal"). */
  name?: string;
  /** The mode's description, shown over the info mark. */
  info?: string;
  /** The client's guide to the mode, for the modes that have one. */
  tutorial?: Tutorial;
  /** What the mode gives. */
  rewards?: { isXpEnabled?: boolean; isChampionPointsEnabled?: boolean };
}
/** The client's small gold diamond between the words. */
const Dot = () => <span aria-hidden className="mx-px h-[3px] w-[3px] shrink-0 rotate-45 border border-hex-black/50 bg-gold-1" />;
const PARTIES_BACK = `${PARTIES}/button-back-arrow`;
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
  const [guide, setGuide] = useState(false);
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
    if (fill) notes.push({ key: "autofill", icon: fill.state === "protected" ? "shield" : "fill", emblem: rankedLobby && fill.state === "protected", title: fill.title, text: fill.text });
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
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-[2px] h-[64px] bg-[linear-gradient(rgb(var(--hex-black)/.8)_29%,transparent)] opacity-80" />
        <div className="absolute left-0 top-0 z-10 flex h-[52px] items-center">
          <button
            type="button"
            onClick={onChooseMode}
            disabled={!isLeader || searching || updatingParty || busy}
            title={t("Choose another mode")}
            aria-label={t("Choose another mode")}
            className="group relative h-[52px] w-[70px] disabled:pointer-events-none disabled:opacity-35"
          >
            {/* The client's gold back arrow, its hover picture fading over it. */}
            <span aria-hidden className="absolute left-[19px] top-[8px] h-[36px] w-[36px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PARTIES_BACK}.png)` }} />
            <span
              aria-hidden
              className="absolute left-[19px] top-[8px] h-[36px] w-[36px] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-active:opacity-0"
              style={{ backgroundImage: `url(${PARTIES_BACK}-over.png)` }}
            />
            <span
              aria-hidden
              className="absolute left-[19px] top-[8px] h-[36px] w-[36px] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-75 group-active:opacity-100"
              style={{ backgroundImage: `url(${PARTIES_BACK}-down.png)` }}
            />
          </button>
          <span className="h-[32px] w-px bg-white/25" />
          {mapArt && <img src={mapArt} alt="" draggable={false} className="ml-[18px] h-[30px] w-[30px] object-cover" />}
          {/* "SV · Ranked Solo/Duo · DRAFT": the map and the pick type are short words in capitals. */}
          <span className="ml-[10px] flex items-center gap-[6px] whitespace-nowrap font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">
            {heading?.map && <span className="uppercase">{heading.map}</span>}
            {heading?.map && <Dot />}
            <span>{heading?.name || title}</span>
            {heading?.pick && <Dot />}
            {heading?.pick && <span className="uppercase">{heading.pick}</span>}
          </span>
          {heading?.info && (
            <span className="ml-[10px] flex">
              <InfoMark text={heading.info} />
            </span>
          )}
          {heading?.tutorial && (
            <button type="button" onClick={() => setGuide(true)} title={heading.tutorial.title} aria-label={heading.tutorial.title} className="ml-[15px] flex h-[18px] w-[18px] items-center justify-center rounded-full bg-gold-2 font-display text-[13px] font-bold leading-none text-hex-black transition-colors hover:bg-gold-1">
              ?
            </button>
          )}
          {heading?.rewards && (
            <span className="ml-[12px] flex">
              <ModeRewards queueId={lobby.gameConfig.queueId} rewards={heading.rewards} />
            </span>
          )}
        </div>
        {/* Top right: save, and the open/closed party switch (leader). */}
        <div className="absolute right-[15px] top-[9px] z-10 flex h-[35px] items-center gap-[7px]">
          <div className="mr-[8px] flex h-[32px] items-center">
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
          <CopyLinkButton leader={isLeader} />
          {rankedLobby && <FriendRanksButton queue={rankQueue} />}
          {lobby.partyType !== undefined && <PartySwitch open={isOpenParty} leader={isLeader} disabled={updatingParty || busy || searching} onToggle={() => void togglePartyType()} />}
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
          <div className="absolute inset-x-0 top-[2px] flex justify-center">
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
        <div className="pointer-events-none absolute inset-x-0 bottom-[14.5px] flex flex-col items-center">
          {/* What holds the queue back and what to know; the queue timer is on the social panel's card. */}
          <div className="mb-[17.5px]">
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
            <div className="flex w-[150px] items-center gap-[6px] pl-[17px]">
              {showPositions && (
                <>
                  <PositionPicker slot="first" small needed={lacks(missing.first)} scarce={scarce} value={first} other={second} disabled={searching} onPick={(p) => void setPositions(...pickLane("first", p, first, second))} />
                  {!hidesSecond(lobby, first) && <PositionPicker slot="second" small needed={lacks(missing.second)} scarce={scarce} value={second} other={first} disabled={searching} onPick={(p) => void setPositions(...pickLane("second", p, first, second))} />}
                </>
              )}
            </div>
          </div>
        </div>

        {invitePanel && <div className="absolute bottom-[20px] right-[36px] w-[288px]">{invitePanel}</div>}
      </div>

      {isQuickPlay && <QuickPlayPicker lobby={lobby} open={picker.open} start={picker.start} onClose={() => setPicker((p) => ({ ...p, open: false }))} />}
      {saveDialog}
      {heading?.tutorial && <ModeTutorial guide={heading.tutorial} open={guide} onClose={() => setGuide(false)} />}
      <PenaltyDialog penalty={penalty} left={penaltyLeft} nameOf={nameById} me={lobby.localMember.summonerId} />
      {menu.node}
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
                <div key={place} className="relative flex h-[64px] items-center border-b border-grey-4 px-[14px] last:border-b-0">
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
        {look.title && <div className="truncate text-[12px] text-grey-1">{look.title}</div>}
      </div>
    </motion.div>
  );
}
