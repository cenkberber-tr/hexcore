import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Ban,
  BarChart3,
  ChevronDown,
  Dices,
  DoorOpen,
  Info,
  LayoutGrid,
  LayoutList,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Swords,
  Trash2,
  UserRoundCheck,
  X,
} from "lucide-react";
import { BuildLinks } from "@/components/ProfileLinks";
import { ChampionIcon, useQueueName } from "@/components/league";
import { AnimatePresence, motion } from "framer-motion";
import { Collapse, EASE, FadeSwitch, useReduceMotion, AutoHeight } from "@/components/motion";
import { POSITION_LABEL, PositionIcon } from "./PlayScreen";
import { GameImage, InlineError, Panel, Spinner } from "@/components/ui";
import { AUTOMATION_RISK_TEXT, AutomationPanel } from "./AutomationPanel";
import { REVEAL_RISK_TEXT, TeamReveal } from "./TeamReveal";
import { MatchupTips } from "./MatchupTips";
import { laneLabel, PickAdvisor, TopPicks, wrColorClass } from "./PickAdvisor";
import { usePickAdvice } from "./usePickAdvice";
import { ItemAdvicePanel } from "./ItemAdvicePanel";
import { normalizeLane, type Lane } from "@/lib/laneMeta";
import { DodgeDialog } from "./DodgeDialog";
import { ChampSelectLoadout } from "./ChampSelectLoadout";
import { SubsetChampionPicker } from "./SubsetChampionPicker";
import { useChampions, useSummoners } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { allActions, allyChampions, myIntent, sessionHasBans, takenChampions } from "@/lib/champSelectLogic";
import { banThreats } from "@/lib/banSuggest";
import { loadPlayerSeasonDetails, peekSeasonDetails, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import { formatPercent } from "@/lib/statNames";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type {
  ChampSelectAction,
  ChampSelectPlayer,
  ChampSelectSession,
  ChampionSummary,
  CurrentSummoner,
  GameflowPhase,
  GameflowSession,
  RegionLocale,
} from "@/lib/types";
import { useAutomation } from "@/stores/automation";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { useSettings } from "@/stores/settings";
import { t, tk } from "@/i18n";

interface SpellInfo {
  id: number;
  name: string;
  iconPath?: string;
}

const POSITIONS: Record<string, string> = {
  top: tk("Top"),
  jungle: tk("Jungle"),
  middle: tk("Mid"),
  bottom: tk("Bot"),
  utility: tk("Support"),
};

const TIMER_PHASES: Record<string, string> = {
  PLANNING: tk("Declare intent"),
  BAN_PICK: tk("Ban & pick"),
  FINALIZATION: tk("Finalization"),
  GAME_STARTING: tk("Game starting"),
};

/**
 * Seconds left in the current phase + phase total duration for the timer bar.
 * The client sets `adjustedTimeLeftInPhase` once, relative to `internalNowInEpochMs`,
 * and resends the same pair on every session update (patch 16.23), so end time
 * stays anchored to epoch ms.
 */
function useCountdown(
  timer: ChampSelectSession["timer"],
  barRef: RefObject<HTMLDivElement | null>,
  reduceMotion: boolean,
): { left: number | null; hasBar: boolean } {
  const [left, setLeft] = useState<number | null>(null);
  const end =
    timer?.adjustedTimeLeftInPhase !== undefined && timer.internalNowInEpochMs !== undefined
      ? timer.internalNowInEpochMs + timer.adjustedTimeLeftInPhase
      : undefined;
  const fallbackTotalRef = useRef<{ phaseKey: string; total: number }>({ phaseKey: "", total: 0 });
  const phaseKey = `${timer?.phase ?? ""}:${end ?? 0}`;
  if (fallbackTotalRef.current.phaseKey !== phaseKey) {
    fallbackTotalRef.current = {
      phaseKey,
      total: timer?.totalTimeInPhase && timer.totalTimeInPhase > 0
        ? timer.totalTimeInPhase
        : (timer?.adjustedTimeLeftInPhase ?? 0),
    };
  }
  const totalMs =
    timer?.totalTimeInPhase && timer.totalTimeInPhase > 0
      ? timer.totalTimeInPhase
      : fallbackTotalRef.current.total;
  const hasBar = end !== undefined && totalMs > 0;

  useEffect(() => {
    if (end === undefined) {
      setLeft(null);
      return;
    }

    let rafId = 0;
    let lastSec = -1;

    const applyBar = (msLeft: number) => {
      if (barRef.current && totalMs > 0) {
        const ratio = Math.min(1, Math.max(0, msLeft / totalMs));
        barRef.current.style.transform = `scaleX(${ratio})`;
      }
    };

    const tick = () => {
      const msLeft = Math.max(0, end - Date.now());
      const sec = Math.max(0, Math.floor(msLeft / 1000));
      if (sec !== lastSec) {
        lastSec = sec;
        setLeft(sec);
        if (reduceMotion) applyBar(msLeft);
      }
      if (!reduceMotion) applyBar(msLeft);
      if (msLeft > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    tick();
    return () => cancelAnimationFrame(rafId);
  }, [end, totalMs, barRef, reduceMotion]);

  return { left, hasBar };
}

function PlayerRow({
  p,
  local,
  champ,
  name,
  tagLine,
  ally,
  actingType,
  spellMap,
  onOpenProfile,
  vsYou,
  laneGuess,
}: {
  /** Enemy rows: your record against this champion. */
  vsYou?: { games: number; wins: number; winRate: number };
  /** Enemy rows: the lane it is most likely played in (the client hides it). */
  laneGuess?: Lane | null;
  p: ChampSelectPlayer;
  local: boolean;
  champ: ChampionSummary | undefined;
  name: string | undefined;
  tagLine: string | undefined;
  ally: boolean;
  actingType: "ban" | "pick" | "intent" | null;
  spellMap: Map<number, SpellInfo>;
  onOpenProfile?: () => void;
}) {
  const locked = p.championId > 0;
  const hoverId = !locked && p.championPickIntent ? p.championPickIntent : 0;
  const shownId = locked ? p.championId : hoverId;
  const s1 = p.spell1Id ? spellMap.get(p.spell1Id) : undefined;
  const s2 = p.spell2Id ? spellMap.get(p.spell2Id) : undefined;
  const hasSpells = Boolean(s1?.iconPath || s2?.iconPath);

  return (
    <div
      className={`flex items-center gap-3 border-b border-hex-line px-4 py-2.5 last:border-0 transition-colors ${
        local
          ? "bg-gradient-to-r from-gold-5/40 to-transparent"
          : actingType
            ? ally
              ? "border-l-2 border-l-gold-2 bg-gold-6/20"
              : "border-r-2 border-r-loss bg-loss/10"
            : ""
      } ${ally ? "" : "flex-row-reverse text-right"}`}
    >
      <ChampionSlot shownId={shownId} hovering={hoverId > 0} locked={locked} position={p.assignedPosition} />

      {hasSpells && (
        <div className="flex shrink-0 flex-col gap-0.5">
          {[s1, s2].map((sp, i) => (
            <div key={i} className="h-[18px] w-[18px] overflow-hidden border border-hex-line bg-hex-black" title={sp?.name}>
              {sp?.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)} alt={sp.name} className="h-full w-full" />}
            </div>
          ))}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className={`flex items-center gap-1.5 truncate text-[13px] ${ally ? "" : "flex-row-reverse"} ${local ? "text-gold-1 font-semibold" : "text-grey-1"}`}>
          <span className="truncate">
            {champ?.name ??
              (shownId
                ? `#${shownId}`
                : actingType === "ban"
                  ? t("Banning…")
                  : actingType === "intent"
                    ? t("Declaring…")
                    : actingType || ally
                      ? t("Picking…")
                      : "—")}
          </span>
          {hoverId > 0 && <span className="shrink-0 text-[11px] font-normal text-grey-faint">({t("hovering")})</span>}
          {actingType && (
            <span
              className={`shrink-0 border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
                ally ? "border-gold-3/70 bg-gold-6/40 text-gold-1" : "border-loss/60 bg-loss/15 text-[#ffb4b4]"
              }`}
            >
              {actingType === "ban" ? t("Banning") : actingType === "intent" ? t("Declaring") : t("Picking")}
            </span>
          )}
        </div>

        <div className={`mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-grey-faint ${ally ? "" : "flex-row-reverse"}`}>
          {ally && name && onOpenProfile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              title={t("Open in Player Lookup")}
              className="truncate text-grey-muted transition-colors hover:text-gold-1 hover:underline"
            >
              {name}
              {tagLine ? `#${tagLine}` : ""}
            </button>
          ) : (
            <span className="truncate">
              {ally ? (
                (name ?? t("Teammate"))
              ) : vsYou && vsYou.games > 0 ? (
                <span title={t("Your win rate in your games against this champion")}>
                  {t("Against it")}{" "}
                  <strong className={`tabular-nums ${wrColorClass(vsYou.winRate, vsYou.games)}`}>%{vsYou.winRate}</strong>{" "}
                  <span className="tabular-nums">{t("{w}W {l}L", { w: vsYou.wins, l: vsYou.games - vsYou.wins })}</span>
                </span>
              ) : (
                t("Enemy")
              )}
            </span>
          )}
          {!ally && !p.assignedPosition && laneGuess && (
            <span className="shrink-0" title={t("The client hides enemy lanes; this is where the champion is usually played")}>
              · {t("likely {lane}", { lane: laneLabel(laneGuess) })}
            </span>
          )}
          {p.assignedPosition && (
            <span className="shrink-0">
              · {POSITIONS[p.assignedPosition.toLowerCase()] ? t(POSITIONS[p.assignedPosition.toLowerCase()]!) : p.assignedPosition}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Compact vertical tile for horizontal team strips (champion + spells + player name). */
function CompactPlayerTile({
  p,
  local,
  champ,
  name,
  tagLine,
  ally,
  actingType,
  spellMap,
  onOpenProfile,
}: {
  p: ChampSelectPlayer;
  local: boolean;
  champ: ChampionSummary | undefined;
  name: string | undefined;
  tagLine: string | undefined;
  ally: boolean;
  actingType: "ban" | "pick" | "intent" | null;
  spellMap: Map<number, SpellInfo>;
  onOpenProfile?: () => void;
}) {
  const locked = p.championId > 0;
  const hoverId = !locked && p.championPickIntent ? p.championPickIntent : 0;
  const shownId = locked ? p.championId : hoverId;
  const s1 = p.spell1Id ? spellMap.get(p.spell1Id) : undefined;
  const s2 = p.spell2Id ? spellMap.get(p.spell2Id) : undefined;
  const hasSpells = ally && Boolean(s1?.iconPath || s2?.iconPath);
  const posKey = p.assignedPosition?.toLowerCase() ?? "";
  const posLabel = posKey ? (POSITIONS[posKey] ? t(POSITIONS[posKey]!) : p.assignedPosition) : undefined;
  const champLabel =
    champ?.name ??
    (shownId
      ? `#${shownId}`
      : actingType === "ban"
        ? t("Banning")
        : actingType === "intent"
          ? t("Declaring")
          : actingType
            ? t("Picking")
            : "—");
  const titleParts = [
    champ?.name,
    name ? `${name}${tagLine ? `#${tagLine}` : ""}` : ally ? t("Teammate") : t("Enemy"),
    posLabel,
  ].filter(Boolean);

  return (
    <div
      title={titleParts.join(" · ")}
      className={`flex min-w-0 flex-col items-center gap-1 border px-1.5 py-2 text-center transition-colors ${
        local
          ? "border-gold-3/80 bg-gold-6/25"
          : actingType
            ? ally
              ? "border-gold-2/70 bg-gold-6/15"
              : "border-loss/70 bg-loss/10"
            : "border-hex-line/70 bg-hex-black/45"
      }`}
    >
      <div className="flex items-center justify-center gap-1">
        <ChampionSlot shownId={shownId} hovering={hoverId > 0} locked={locked} position={p.assignedPosition} size={36} />
        {hasSpells && (
          <div className="flex shrink-0 flex-col gap-0.5">
            {[s1, s2].map((sp, i) => (
              <div key={i} className="h-[15px] w-[15px] overflow-hidden border border-hex-line bg-hex-black" title={sp?.name}>
                {sp?.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)} alt={sp.name} className="h-full w-full" />}
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        className={`w-full truncate text-[10.5px] font-medium leading-tight ${
          local ? "font-semibold text-gold-1" : "text-grey-1"
        }`}
      >
        {champLabel}
      </div>

      <div className="w-full truncate text-[9.5px] leading-tight text-grey-faint">
        {ally && name && onOpenProfile ? (
          <button
            type="button"
            onClick={onOpenProfile}
            title={t("Open in Player Lookup")}
            className="max-w-full truncate text-grey-muted transition-colors hover:text-gold-1 hover:underline"
          >
            {name}
          </button>
        ) : ally ? (
          name ?? posLabel ?? t("Teammate")
        ) : actingType ? (
          <span className="font-semibold text-[#ffb4b4]">
            {actingType === "ban" ? t("Banning") : t("Picking")}
          </span>
        ) : shownId > 0 ? (
          posLabel ?? "\u00A0"
        ) : (
          t("Enemy")
        )}
      </div>
    </div>
  );
}

/**
 * A player's champion square: the hovered or locked champion swapping in with a soft scale, a
 * short gold flash when it locks in, and the assigned lane while nothing is chosen yet.
 */
function ChampionSlot({
  shownId,
  hovering,
  locked,
  position,
  size = 44,
}: {
  shownId: number;
  hovering: boolean;
  locked: boolean;
  position?: string;
  size?: number;
}) {
  const reduceMotion = useReduceMotion();
  const wasLocked = useRef(locked);
  const [flashKey, setFlashKey] = useState(0);
  useEffect(() => {
    if (locked && !wasLocked.current) setFlashKey((k) => k + 1);
    wasLocked.current = locked;
  }, [locked]);
  const pos = position?.toUpperCase();
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <AnimatePresence initial={false} mode="popLayout">
        {shownId > 0 ? (
          <motion.div
            key={`c${shownId}`}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.82 }}
            animate={{ opacity: hovering ? 0.55 : 1, scale: 1 }}
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
            transition={{ duration: 0.25, ease: EASE }}
          >
            <ChampionIcon id={shownId} size={size} />
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.12 } }}
            style={{ width: size, height: size }}
            className="flex items-center justify-center border border-dashed border-hex-line bg-hex-black/40"
          >
            {pos && POSITION_LABEL[pos] ? <span className="opacity-60"><PositionIcon light position={pos} size={Math.round(size * 0.5)} /></span> : null}
          </motion.div>
        )}
      </AnimatePresence>
      {flashKey > 0 && !reduceMotion && (
        <motion.span
          key={flashKey}
          className="pointer-events-none absolute inset-0 border-2 border-gold-1"
          initial={{ opacity: 0.95, scale: 1 }}
          animate={{ opacity: 0, scale: 1.35 }}
          transition={{ duration: 0.6, ease: EASE }}
        />
      )}
    </div>
  );
}

function BanRow({ ids, champs, label }: { ids: number[]; champs: Map<number, ChampionSummary> | null; label: string }) {
  const reduceMotion = useReduceMotion();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="lol-eyebrow mr-1">{label}</span>
      {ids.length === 0 ? (
        <span className="text-[11px] text-grey-faint">{t("None yet")}</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id, i) => (
            <motion.div
              key={`${id}-${i}`}
              className="relative"
              title={champs?.get(id)?.name}
              initial={reduceMotion ? false : { opacity: 0, scale: 1.25 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              <ChampionIcon id={id} size={30} className="grayscale" />
              {/* The slash: framer owns the transform, so the centring and the angle are given to it too. */}
              <motion.span
                className="pointer-events-none absolute left-1/2 top-1/2 h-px w-10 bg-loss"
                style={{ x: "-50%", y: "-50%", rotate: -45 }}
                initial={reduceMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.25, delay: reduceMotion ? 0 : 0.15, ease: EASE }}
              />
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact red info (i) icon button that opens a portaled Hextech risk-warning popover. */
function RiskInfoPopover({
  message,
  tabKey,
}: {
  message: string;
  tabKey: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [tabKey]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = 300;
    const left = Math.min(window.innerWidth - width - 10, Math.max(10, rect.right - width));
    const top = Math.min(window.innerHeight - 150, rect.bottom + 6);
    setPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={t("Risk warning")}
        aria-label={t("Risk warning")}
        aria-expanded={open}
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center border transition-colors ${
          open
            ? "border-loss bg-loss/30 text-white"
            : "border-loss/60 bg-loss/15 text-[#ffb4b4] hover:border-loss hover:bg-loss/25 hover:text-white"
        }`}
      >
        <Info size={12} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            style={{ left: pos.left, top: pos.top, width: 300 }}
            role="dialog"
            aria-label={t("At your own risk")}
            className="fixed z-[125] border border-loss/70 bg-hex-black/95 p-3.5 text-[12px] leading-relaxed text-[#f2c4c4] shadow-2xl shadow-black/90"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-[#ffb4b4]">
                <AlertTriangle size={13} className="shrink-0 text-loss" />
                {t("At your own risk")}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("Close")}
                className="text-grey-2 transition-colors hover:text-white"
              >
                <X size={12} />
              </button>
            </div>
            <p className="text-[11.5px] leading-relaxed text-[#f2c4c4]">{message}</p>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Portaled searchable Hextech champion picker. */
function ChampionPickerButton({
  value,
  placeholder,
  excludedIds,
  champs,
  onSelect,
  onClear,
  compact = false,
  fullWidth = false,
  highlight = false,
  badge,
}: {
  value: number;
  placeholder: string;
  excludedIds?: Set<number>;
  champs: Map<number, ChampionSummary> | null;
  onSelect: (id: number) => void;
  onClear?: () => void;
  compact?: boolean;
  fullWidth?: boolean;
  highlight?: boolean;
  badge?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);

  const sortedChamps = useMemo(
    () =>
      [...(champs?.values() ?? [])]
        .filter((c) => c.id > 0 && c.name)
        .sort((a, b) => a.name.localeCompare(b.name, "tr")),
    [champs],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    return sortedChamps.filter((c) => {
      if (excludedIds?.has(c.id) && c.id !== value) return false;
      if (!q) return true;
      return c.name.toLocaleLowerCase("tr").includes(q) || c.alias.toLocaleLowerCase("tr").includes(q);
    });
  }, [sortedChamps, excludedIds, value, query]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const width = Math.max(240, rect.width);
    const maxH = 300;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top = spaceBelow >= 200 || spaceBelow >= rect.top - 12 ? rect.bottom + 4 : Math.max(8, rect.top - maxH - 4);
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
    setPos({ left, top, width });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = setTimeout(() => inputRef.current?.focus(), 10);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const picked = value > 0 ? champs?.get(value) : undefined;

  return (
    <div className={`relative flex items-center gap-1 ${fullWidth ? "w-full" : ""}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex min-w-0 items-center gap-2 border text-left transition-colors ${
          fullWidth ? "flex-1" : ""
        } ${compact ? "h-9 px-2" : "h-10 px-2.5"} ${
          picked
            ? highlight
              ? "border-gold-3/80 bg-gold-6/25 text-gold-1 hover:border-gold-2"
              : "border-gold-4/70 bg-hex-black/80 text-gold-1 hover:border-gold-2"
            : highlight
              ? "border-dashed border-gold-4/70 bg-gold-6/15 text-gold-2 hover:border-gold-2 hover:text-gold-1"
              : "border-dashed border-hex-line2 bg-hex-black/45 text-grey-faint hover:border-gold-4 hover:text-grey-1"
        }`}
      >
        {picked ? (
          <>
            <ChampionIcon id={picked.id} size={compact ? 24 : 28} />
            <span className={`min-w-0 flex-1 truncate font-medium ${compact ? "text-[12px]" : "text-[12.5px]"}`}>
              {picked.name}
            </span>
          </>
        ) : (
          <>
            <Plus size={13} className="shrink-0 text-gold-3" />
            <span className={`min-w-0 flex-1 truncate ${compact ? "text-[11.5px]" : "text-[12px]"}`}>{placeholder}</span>
          </>
        )}
        {badge && (
          <span className="shrink-0 border border-gold-4/60 bg-gold-6/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-gold-1">
            {badge}
          </span>
        )}
      </button>

      {picked && onClear && (
        <button
          type="button"
          onClick={onClear}
          title={t("Clear")}
          aria-label={t("Clear")}
          className={`inline-flex shrink-0 items-center justify-center border border-hex-line bg-hex-black/70 text-grey-2 transition-colors hover:border-loss hover:text-loss ${
            compact ? "h-9 w-7" : "h-10 w-8"
          }`}
        >
          <X size={11} />
        </button>
      )}

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            style={{ left: pos.left, top: pos.top, width: pos.width }}
            className="fixed z-[120] border border-gold-4 bg-hex-black shadow-2xl shadow-black/90"
          >
            <div className="flex items-center gap-2 border-b border-hex-line px-2.5 py-2">
              <Search size={13} className="shrink-0 text-gold-3" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  // Enter takes the first match, so typing a name and Enter is enough.
                  if (e.key === "Enter" && filtered[0]) {
                    e.preventDefault();
                    onSelect(filtered[0].id);
                    setOpen(false);
                  }
                }}
                placeholder={t("Search champion…")}
                className="w-full bg-transparent text-[12px] text-gold-1 placeholder:text-grey-faint focus:outline-none"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} className="text-grey-2 hover:text-gold-1">
                  <X size={12} />
                </button>
              )}
            </div>
            <div className="max-h-60 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className="px-3 py-4 text-center text-[11px] text-grey-faint">{t("No matching champions")}</div>
              ) : (
                filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelect(c.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                      c.id === value
                        ? "bg-gold-6/70 font-semibold text-gold-1"
                        : "text-grey-1 hover:bg-hex-raised hover:text-gold-1"
                    }`}
                  >
                    <ChampionIcon id={c.id} size={22} />
                    <span className="truncate">{c.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/**
 * Your ban turn: champions you lose to most this season, your automation ban list and a search
 * for anything else. Choosing one shows it as your ban in the client; "Ban" locks it in. Champions
 * that are taken, that a teammate wants or that the client won't let you ban are left out.
 */
function BanPanel({
  session,
  action,
  champs,
}: {
  session: ChampSelectSession;
  action: ChampSelectAction;
  champs: Map<number, ChampionSummary> | null;
}) {
  const reduceMotion = useReduceMotion();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: bannableRaw } = useLcuQuery<number[]>("/lol-champ-select/v1/bannable-champion-ids");
  const banList = useAutomation((s) => s.banChampions);
  const [snap, setSnap] = useState<SeasonDetailsSnapshot | undefined>(() => (me?.puuid ? peekSeasonDetails(me.puuid) : undefined));
  const [busy, setBusy] = useState<"hover" | "lock" | null>(null);

  useEffect(() => {
    if (!me?.puuid) return;
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails(
      { puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, platformId: region?.region || "TR1" },
      { signal: ctrl.signal, onUpdate: (s) => setSnap(s) },
    );
    return () => ctrl.abort();
  }, [me?.puuid, me?.gameName, me?.tagLine, region?.region]);

  const blocked = useMemo(() => {
    const set = new Set<number>([...takenChampions(allActions(session)), ...allyChampions(session)]);
    const mine = myIntent(session);
    if (mine) set.add(mine);
    return set;
  }, [session]);
  const bannable = useMemo(() => new Set((bannableRaw ?? []).filter((id) => id > 0)), [bannableRaw]);
  const canBan = (id: number) => id > 0 && !blocked.has(id) && (bannable.size === 0 || bannable.has(id));

  const threats = useMemo(
    () => banThreats(snap?.details ?? [], [me?.puuid, snap?.opggPuuid], 3).filter((x) => canBan(x.championId)).slice(0, 8),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snap?.details, snap?.opggPuuid, me?.puuid, blocked, bannable],
  );
  const listed = banList.filter(canBan).slice(0, 6);
  const selected = action.championId > 0 ? action.championId : 0;

  async function hover(id: number) {
    if (busy) return;
    setBusy("hover");
    try {
      await lcu.patch(`/lol-champ-select/v1/session/actions/${action.id}`, { championId: id });
    } catch (e) {
      notify.error(t("Could not select the ban"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function lockBan() {
    if (busy || !selected) return;
    setBusy("lock");
    try {
      try {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${action.id}`, { championId: selected, completed: true });
      } catch {
        await lcu.post(`/lol-champ-select/v1/session/actions/${action.id}/complete`);
      }
    } catch (e) {
      notify.error(t("Could not ban the champion"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const Card = ({ id, note, tone }: { id: number; note?: string; tone?: "bad" | "list" }) => {
    const active = selected === id;
    return (
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void hover(id)}
        title={champs?.get(id)?.name}
        className={`group relative flex min-w-0 items-center gap-2 border px-2 py-1.5 text-left transition-colors disabled:cursor-wait ${
          active ? "border-loss bg-loss/15" : "border-hex-line bg-hex-black/40 hover:border-loss/60 hover:bg-loss/5"
        }`}
      >
        <span className="relative shrink-0">
          <ChampionIcon id={id} size={30} className={active ? "" : "grayscale-[35%] group-hover:grayscale-0"} />
          {active && <span className="pointer-events-none absolute left-1/2 top-1/2 h-px w-9 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-loss" />}
        </span>
        <span className="min-w-0">
          <span className={`block truncate text-[12px] font-semibold ${active ? "text-[#ffb4b4]" : "text-gold-1"}`}>{champs?.get(id)?.name ?? `#${id}`}</span>
          {note && <span className={`block truncate text-[10.5px] ${tone === "bad" ? "text-loss" : "text-grey-faint"}`}>{note}</span>}
        </span>
      </button>
    );
  };

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      className="lol-panel border-loss/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-loss/30 bg-loss/10 px-4 py-2.5">
        <span className="flex items-center gap-2 font-display text-[12px] font-bold uppercase tracking-client text-[#ffb4b4]">
          <Ban size={14} /> {t("Your ban")}
        </span>
        <div className="flex items-center gap-2">
          <div className="w-56">
            <ChampionPickerButton
              value={selected}
              compact
              fullWidth
              placeholder={t("Search any champion…")}
              excludedIds={new Set([...blocked, ...(bannable.size ? [...(champs?.keys() ?? [])].filter((id) => !bannable.has(id)) : [])])}
              champs={champs}
              onSelect={(id) => void hover(id)}
            />
          </div>
          <button type="button" className="lol-btn-danger lol-btn-sm min-w-[96px]" disabled={!selected || busy !== null} onClick={() => void lockBan()}>
            {busy === "lock" ? <Spinner size={12} /> : <Ban size={12} />} {t("Ban")}
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-3.5">
        <div>
          <div className="mb-1.5 text-[10px] uppercase tracking-client text-grey-faint">{t("Champions you struggle against")}</div>
          {threats.length > 0 ? (
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
              {threats.map((x) => (
                <Card
                  key={x.championId}
                  id={x.championId}
                  tone="bad"
                  note={t("Against it {wr} · {w}W {l}L", { wr: formatPercent(Math.round(x.winRate)), w: x.wins, l: x.games - x.wins })}
                />
              ))}
            </div>
          ) : (
            <div className="border border-dashed border-hex-line px-3 py-2.5 text-[11.5px] text-grey-faint">
              {snap?.loading || !snap ? t("Reading your season matches…") : t("No champion has beaten you often enough this season to suggest.")}
            </div>
          )}
        </div>
        {listed.length > 0 && (
          <div>
            <div className="mb-1.5 text-[10px] uppercase tracking-client text-grey-faint">{t("Your ban list")}</div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 xl:grid-cols-4">
              {listed.map((id) => (
                <Card key={id} id={id} tone="list" />
              ))}
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}

/** Interactive Draft Prep workspace shown between games so users can benchmark matchups early. */
function DraftPrepView({ champs }: { champs: Map<number, ChampionSummary> | null }) {
  // Kept for the session, so going to another page and back doesn't clear the draft you set up.
  const [enemySlots, setEnemySlots] = useSessionState<number[]>("draftprep.enemies", [0, 0, 0, 0, 0]);
  const [allySlots, setAllySlots] = useSessionState<number[]>("draftprep.allies", [0, 0, 0, 0]);
  const [myChamp, setMyChamp] = useSessionState<number>("draftprep.mine", 0);

  const enemies = useMemo(() => enemySlots.filter((x) => x > 0), [enemySlots]);
  const allies = useMemo(() => allySlots.filter((x) => x > 0), [allySlots]);
  const takenSet = useMemo(() => new Set([...enemies, ...allies, myChamp].filter((x) => x > 0)), [enemies, allies, myChamp]);
  const allyFilledCount = (myChamp > 0 ? 1 : 0) + allies.length;
  const hasAnySelection = enemies.length > 0 || allies.length > 0 || myChamp > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="lol-panel flex items-center justify-between gap-3 border-teal-4/50 bg-teal-5/20 px-4 py-2.5">
        <div className="flex items-center gap-2.5 text-[12px] text-teal-1">
          <span className="inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-gold-2" />
          <span>{t("Waiting for champion select — switches automatically when draft starts.")}</span>
        </div>
        <Swords size={15} className="shrink-0 text-gold-3" />
      </div>

      <Panel
        title={t("Draft Prep & Enemy Comparison")}
        actions={
          hasAnySelection ? (
            <button
              type="button"
              onClick={() => {
                setEnemySlots([0, 0, 0, 0, 0]);
                setAllySlots([0, 0, 0, 0]);
                setMyChamp(0);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-grey-muted transition-colors hover:text-loss"
            >
              <Trash2 size={11} /> {t("Clear all")}
            </button>
          ) : undefined
        }
        bodyClassName="flex flex-col gap-3 p-3.5"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Left column: Your team — prominent You slot + 4 compact teammate slots */}
          <div className="flex flex-col gap-2 border border-hex-line border-t-2 border-t-teal-3/70 bg-hex-black/35 p-3">
            <div className="flex items-center justify-between">
              <span className="lol-eyebrow flex items-center gap-1.5 text-teal-2">
                <UserRoundCheck size={12} /> {t("Your team")}
              </span>
              <span className="text-[10.5px] tabular-nums text-grey-faint">{allyFilledCount}/5</span>
            </div>

            <ChampionPickerButton
              value={myChamp}
              fullWidth
              highlight
              badge={t("You")}
              placeholder={t("Select your pick")}
              excludedIds={takenSet}
              champs={champs}
              onSelect={setMyChamp}
              onClear={myChamp > 0 ? () => setMyChamp(0) : undefined}
            />

            <div className="grid grid-cols-1 gap-1.5 border-t border-hex-line/60 pt-2">
              {allySlots.map((id, idx) => (
                <ChampionPickerButton
                  key={`ally-slot-${idx}`}
                  value={id}
                  compact
                  fullWidth
                  placeholder={t("Teammate {n}", { n: idx + 1 })}
                  excludedIds={takenSet}
                  champs={champs}
                  onSelect={(nextId) =>
                    setAllySlots((cur) => cur.map((x, i) => (i === idx ? nextId : x)))
                  }
                  onClear={
                    id > 0 ? () => setAllySlots((cur) => cur.map((x, i) => (i === idx ? 0 : x))) : undefined
                  }
                />
              ))}
            </div>
          </div>

          {/* Right column: Enemy team — clean 5-slot layout */}
          <div className="flex flex-col gap-2 border border-hex-line border-t-2 border-t-loss/70 bg-hex-black/35 p-3">
            <div className="flex items-center justify-between">
              <span className="lol-eyebrow flex items-center gap-1.5 text-loss">
                <Swords size={12} /> {t("Enemy team")}
              </span>
              <span className="text-[10.5px] tabular-nums text-grey-faint">{enemies.length}/5</span>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {enemySlots.map((id, idx) => (
                <ChampionPickerButton
                  key={`enemy-slot-${idx}`}
                  value={id}
                  compact
                  fullWidth
                  placeholder={t("Enemy {n}", { n: idx + 1 })}
                  excludedIds={takenSet}
                  champs={champs}
                  onSelect={(nextId) =>
                    setEnemySlots((cur) => cur.map((x, i) => (i === idx ? nextId : x)))
                  }
                  onClear={
                    id > 0 ? () => setEnemySlots((cur) => cur.map((x, i) => (i === idx ? 0 : x))) : undefined
                  }
                />
              ))}
            </div>
          </div>
        </div>

        {!hasAnySelection && (
          <p className="text-center text-[11.5px] text-grey-faint">
            {t("Pick enemy or ally champions above to preview matchup stats, counter picks, and team balance.")}
          </p>
        )}
      </Panel>

      <PickAdvisor
        draftPrep={{
          enemyIds: enemies,
          allyIds: allies,
          myChampionId: myChamp,
          lane: null,
          onPickChampion: setMyChamp,
        }}
      />

      {(myChamp > 0 || enemies.length > 0) && <MatchupTips myChampionId={myChamp} enemyIds={enemies} />}
    </div>
  );
}

/** Live champion select + Draft Prep (left) and collapsible unified Automation / Hidden Team sidebar (right). */
export function ChampSelectTab() {
  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", {
    refetchOn: ["/lol-gameflow/v1/gameflow-phase"],
  });
  const inChampSelect = phase === "ChampSelect";
  const { data: flowSession } = useLcuQuery<GameflowSession>(inChampSelect ? "/lol-gameflow/v1/session" : null, {
    retry: false,
    refetchOn: ["/lol-gameflow/v1/session"],
  });
  const { data: session, error } = useLcuQuery<ChampSelectSession>("/lol-champ-select/v1/session", {
    retry: false,
    refetchOn: ["/lol-champ-select/v1/session"],
    enabled: inChampSelect,
  });
  const champs = useChampions();

  const a = useAutomation();
  const revealTeamNames = useSettings((s) => s.revealTeamNames);
  const anyAutoOn = a.autoAccept || a.autoBan || a.autoPick || a.autoSpells || a.autoRunes || a.autoChat;
  const [rightTab, setRightTab] = useSessionState<"automation" | "reveal">("champselect.rightTab", "automation");
  const [sidebarCollapsed, setSidebarCollapsed] = useSessionState<boolean>("champselect.sidebarCollapsed", false);

  const activeRiskText = rightTab === "automation" ? t(AUTOMATION_RISK_TEXT) : t(REVEAL_RISK_TEXT);

  return (
    <div className="flex flex-col gap-3">
      {sidebarCollapsed && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title={t("Show sidebar")}
            className="lol-panel inline-flex items-center gap-2 border-hex-line2 px-3 py-1.5 text-[11.5px] font-medium text-gold-1 transition-colors hover:border-gold-4 hover:text-gold-2"
          >
            <PanelRightOpen size={13} className="text-gold-2" />
            <span>{t("Automation & Teammates")}</span>
            {anyAutoOn && (
              <span className="border border-loss/50 bg-loss/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#ffb4b4]">
                {t("Auto")}
              </span>
            )}
            {revealTeamNames && (
              <span className="border border-gold-4/60 bg-gold-6/40 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-gold-2">
                {t("Reveal")}
              </span>
            )}
          </button>
        </div>
      )}

      <div
        className={`grid grid-cols-1 items-start gap-5 ${
          sidebarCollapsed ? "" : "xl:grid-cols-[1fr_410px]"
        }`}
      >
        <FadeSwitch id={inChampSelect ? "live" : "prep"} className="min-w-0">
        {inChampSelect ? (
          error ? (
            <InlineError message={error} />
          ) : session ? (
            <LiveChampSelect
              session={session}
              queueId={flowSession?.gameData?.queue?.id}
              gameMode={flowSession?.gameData?.queue?.gameMode ?? flowSession?.map?.gameMode}
              mapId={flowSession?.map?.id}
              champs={champs}
            />
          ) : null
        ) : (
          <DraftPrepView champs={champs} />
        )}
        </FadeSwitch>

        {!sidebarCollapsed && (
          <section className="lol-panel flex flex-col overflow-hidden xl:sticky xl:top-4 xl:max-h-[calc(100vh-100px)]">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hex-line/70 bg-hex-black/35 px-3 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {anyAutoOn && (
                  <span className="border border-loss/50 bg-loss/15 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#ffb4b4]">
                    {t("Auto")}
                  </span>
                )}
                {revealTeamNames && (
                  <span className="border border-gold-4/60 bg-gold-6/40 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-gold-2">
                    {t("Reveal")}
                  </span>
                )}
                {!anyAutoOn && !revealTeamNames && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-grey-faint">
                    {t("Tools")}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <RiskInfoPopover message={activeRiskText} tabKey={rightTab} />
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  title={t("Hide sidebar")}
                  aria-label={t("Hide sidebar")}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-hex-line bg-hex-black/70 text-grey-2 transition-colors hover:border-gold-4 hover:text-gold-1"
                >
                  <PanelRightClose size={12} />
                </button>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 border-b border-hex-line bg-hex-black/50" role="tablist">
              {(
                [
                  { id: "automation", label: t("Automation") },
                  { id: "reveal", label: t("Hidden teammates") },
                ] as const
              ).map((tabItem) => {
                const active = rightTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setRightTab(tabItem.id)}
                    className={`flex h-10 items-center justify-center whitespace-nowrap border-b-2 px-2 font-display text-[11.5px] font-semibold uppercase tracking-client transition-colors ${
                      active
                        ? "border-gold-2 bg-gold-6/20 text-gold-1"
                        : "border-transparent text-grey-1 hover:bg-hex-raised/30 hover:text-gold-1"
                    }`}
                  >
                    {tabItem.label}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {rightTab === "automation" ? (
                <AutomationPanel />
              ) : (
                <TeamReveal inChampSelect={inChampSelect} session={session} />
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

const ADVISOR_OPEN_KEY = "st:champSelect:showAdvisor";
const TEAMS_VIEW_KEY = "st:champSelect:teamsView";
type TeamsView = "list" | "compact";

function readAdvisorOpen(): boolean {
  try {
    return window.localStorage.getItem(ADVISOR_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeAdvisorOpen(open: boolean): void {
  try {
    window.localStorage.setItem(ADVISOR_OPEN_KEY, open ? "1" : "0");
  } catch {
    /* ignore storage errors */
  }
}

function readTeamsView(): TeamsView {
  try {
    return window.localStorage.getItem(TEAMS_VIEW_KEY) === "compact" ? "compact" : "list";
  } catch {
    return "list";
  }
}

function writeTeamsView(view: TeamsView): void {
  try {
    window.localStorage.setItem(TEAMS_VIEW_KEY, view);
  } catch {
    /* ignore storage errors */
  }
}

function LiveChampSelect({
  session,
  queueId,
  gameMode,
  mapId,
  champs,
}: {
  session: ChampSelectSession;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
  champs: Map<number, ChampionSummary> | null;
}) {
  const [confirmDodge, setConfirmDodge] = useState(false);
  const [benchBusyId, setBenchBusyId] = useState<number | null>(null);
  const [locking, setLocking] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState<boolean>(() => readAdvisorOpen());
  const toggleAdvisor = () =>
    setShowAdvisor((cur) => {
      const next = !cur;
      writeAdvisorOpen(next);
      return next;
    });
  const [teamsView, setTeamsView] = useState<TeamsView>(() => readTeamsView());
  const changeTeamsView = (view: TeamsView) => {
    setTeamsView(view);
    writeTeamsView(view);
  };
  const names = useSummoners(session.myTeam.map((p) => p.summonerId ?? 0));
  const { data: spellList } = useGameData<SpellInfo[]>("summoner-spells.json");
  const spellMap = useMemo(() => new Map((spellList ?? []).map((s) => [s.id, s])), [spellList]);
  const barRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReduceMotion();
  const { left, hasBar } = useCountdown(session.timer, barRef, reduceMotion);
  const formatQueue = useQueueName();
  const queueName =
    queueId || gameMode || session.isCustomGame
      ? formatQueue(queueId ?? 0, gameMode ?? (session.isCustomGame ? "CLASSIC" : ""), session.isCustomGame ? "CUSTOM_GAME" : undefined)
      : undefined;

  const actions = useMemo(() => allActions(session), [session]);
  // In planning the client already marks the first ban as in progress, but nobody bans or picks
  // yet: everyone is declaring their intent, so only BAN_PICK turns count as acting.
  const phase = session.timer?.phase;
  const declaring = phase === "PLANNING";
  const actingByCell = useMemo(() => {
    const m = new Map<number, "ban" | "pick">();
    if (declaring) return m;
    for (const act of actions) {
      if (act.isInProgress && !act.completed && (act.type === "ban" || act.type === "pick")) {
        m.set(act.actorCellId, act.type);
      }
    }
    return m;
  }, [actions, declaring]);

  const myActiveTurn: "ban" | "pick" | "intent" | null = declaring ? "intent" : (actingByCell.get(session.localPlayerCellId) ?? null);
  const myBanAction =
    myActiveTurn === "ban"
      ? actions.find((a) => a.actorCellId === session.localPlayerCellId && a.type === "ban" && a.isInProgress && !a.completed)
      : undefined;
  const myPickAction = useMemo(
    () =>
      actions.find(
        (a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && !a.completed,
      ),
    [actions, session.localPlayerCellId],
  );
  const me = session.myTeam.find((p) => p.cellId === session.localPlayerCellId);
  // The pick advisor's numbers, shared by the top picks, the enemy team and the full list.
  const advice = usePickAdvice({ session, queueId, gameMode, mapId });
  // The enemy most likely in your lane (the client hides enemy lanes): runes, items and tips use it.
  const myLane = normalizeLane(me?.assignedPosition);
  const laneOpponentId = myLane ? advice.enemyIds.find((id) => advice.enemyLanes.get(id) === myLane) : undefined;
  // Items and builds: Summoner's Rift or ARAM data (Arena has no item builds to suggest).
  const buildMode: "ranked" | "aram" | null = advice.isRift ? "ranked" : advice.modeFilter === "aram" || advice.modeFilter === "mayhem" ? "aram" : null;
  const vsYou = (enemyId: number) => {
    const eb = advice.analysis?.enemyBreakdowns.find((e) => e.enemyId === enemyId);
    return eb ? (advice.period === "30d" ? eb.last30 : eb.season) : undefined;
  };
  const subsetMode = !!session.allowSubsetChampionPicks;
  const { data: subsetLcu } = useLcuQuery<number[]>(
    subsetMode ? "/lol-lobby-team-builder/champ-select/v1/subset-champion-list" : null,
    { enabled: subsetMode, refetchOn: ["/lol-lobby-team-builder/champ-select/v1/subset-champion-list", "/lol-champ-select/v1/session"] },
  );
  const offered = useMemo(() => (subsetLcu ?? []).filter((id) => id > 0), [subsetLcu]);
  const hasBans = useMemo(() => sessionHasBans(session), [session]);
  const subsetTakenIds = useMemo(() => new Set([...takenChampions(actions), ...allyChampions(session)]), [actions, session]);
  const showSubsetPicker =
    subsetMode &&
    offered.length > 0 &&
    !!myPickAction &&
    myPickAction.isInProgress &&
    !myPickAction.completed &&
    !(me?.championId && me.championId > 0);

  const myChamp = me && (me.championId || me.championPickIntent) ? champs?.get(me.championId || me.championPickIntent || 0) : undefined;
  const hoveredPickId = myPickAction?.isInProgress
    ? myPickAction.championId || me?.championId || me?.championPickIntent || 0
    : 0;

  // Bans: prefer the bans summary; fall back to completed ban actions.
  const banActions: ChampSelectAction[] = actions.filter((a) => a.type === "ban" && a.completed && a.championId > 0);
  const myCells = new Set(session.myTeam.map((p) => p.cellId));
  const allyBans = session.bans?.myTeamBans?.length
    ? session.bans.myTeamBans
    : banActions.filter((a) => myCells.has(a.actorCellId)).map((a) => a.championId);
  const enemyBans = session.bans?.theirTeamBans?.length
    ? session.bans.theirTeamBans
    : banActions.filter((a) => !myCells.has(a.actorCellId)).map((a) => a.championId);

  const identityOf = (p: ChampSelectPlayer) => {
    const s = p.summonerId ? names.get(p.summonerId) : undefined;
    return {
      gameName: p.gameName || s?.gameName,
      tagLine: p.tagLine || s?.tagLine,
    };
  };

  async function swapBench(championId: number) {
    if (benchBusyId !== null) return;
    setBenchBusyId(championId);
    try {
      await lcu.post(`/lol-champ-select/v1/session/bench/swap/${championId}`);
    } catch (e) {
      notify.error(t("Could not swap bench champion"), errorMessage(e));
    } finally {
      setBenchBusyId(null);
    }
  }

  const [rerolling, setRerolling] = useState(false);
  async function reroll() {
    if (rerolling) return;
    setRerolling(true);
    try {
      await lcu.post("/lol-champ-select/v1/session/my-selection/reroll");
    } catch (e) {
      notify.error(t("Could not reroll"), errorMessage(e));
    } finally {
      setRerolling(false);
    }
  }

  async function lockInHoveredChampion() {
    if (!myPickAction || !hoveredPickId || locking) return;
    setLocking(true);
    try {
      if (myPickAction.championId !== hoveredPickId) {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, { championId: hoveredPickId });
      }
      try {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, {
          championId: hoveredPickId,
          completed: true,
        });
      } catch {
        await lcu.post(`/lol-champ-select/v1/session/actions/${myPickAction.id}/complete`);
      }
    } catch (e) {
      notify.error(t("Could not lock in champion"), errorMessage(e));
    } finally {
      setLocking(false);
    }
  }

  const timerColor =
    left !== null && left <= 6 ? "text-loss" : left !== null && left <= 14 ? "text-[#f0b232]" : "text-gold-1";

  const teamsViewToggle = (
    <div className="inline-flex items-center border border-hex-line bg-hex-black/70 p-0.5">
      <button
        type="button"
        onClick={() => changeTeamsView("list")}
        title={t("List view")}
        aria-label={t("List view")}
        aria-pressed={teamsView === "list"}
        className={`inline-flex h-5 w-6 items-center justify-center transition-colors ${
          teamsView === "list" ? "bg-gold-6/80 text-gold-1" : "text-grey-2 hover:text-gold-1"
        }`}
      >
        <LayoutList size={12} />
      </button>
      <button
        type="button"
        onClick={() => changeTeamsView("compact")}
        title={t("Compact view")}
        aria-label={t("Compact view")}
        aria-pressed={teamsView === "compact"}
        className={`inline-flex h-5 w-6 items-center justify-center transition-colors ${
          teamsView === "compact" ? "bg-gold-6/80 text-gold-1" : "text-grey-2 hover:text-gold-1"
        }`}
      >
        <LayoutGrid size={12} />
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <div
        className={`lol-panel-gold relative overflow-hidden px-6 py-4 ${
          myActiveTurn ? "ring-1 ring-gold-2/60" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="lol-eyebrow">
                {session.timer?.phase === "BAN_PICK" && !hasBans
                  ? showSubsetPicker
                    ? t("Choose your champion")
                    : t("Champion Select")
                  : TIMER_PHASES[session.timer?.phase ?? ""]
                    ? t(TIMER_PHASES[session.timer?.phase ?? ""]!)
                    : (session.timer?.phase ?? t("Champion Select"))}
              </span>
              {queueName && (
                <span className="border border-hex-line bg-hex-black/70 px-1.5 py-0.5 text-[10px] text-grey-muted">
                  {queueName}
                </span>
              )}
              {myActiveTurn && (
                <span className="animate-pulse border border-gold-2 bg-gold-6/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold-1">
                  {myActiveTurn === "ban"
                    ? t("Your turn: Ban")
                    : myActiveTurn === "pick"
                      ? t("Your turn: Pick")
                      : t("Declare your pick")}
                </span>
              )}
            </div>
            <div className="mt-1.5 text-[13px] text-grey-muted">
              {myChamp ? (
                <>
                  {t("You:")} <span className="font-semibold text-gold-1">{myChamp.name}</span>
                  {me?.championId ? ` (${t("locked")})` : ` (${t("hovering")})`}
                </>
              ) : (
                t("You haven't picked yet.")
              )}
            </div>
          </div>

          <div className={`font-display text-[36px] font-bold leading-none tabular-nums ${timerColor}`}>{left ?? "—"}</div>

          <div className="flex flex-wrap justify-end gap-2">
            {myChamp && <BuildLinks champion={myChamp} compact className="max-w-[260px] justify-end" />}
            {hoveredPickId > 0 && (
              <button
                type="button"
                disabled={locking}
                onClick={() => void lockInHoveredChampion()}
                className="lol-btn lol-btn-sm"
              >
                {locking ? <Spinner size={12} /> : <Lock size={12} />} {t("Lock in")}
              </button>
            )}
            <button className="lol-btn-danger lol-btn-sm" onClick={() => setConfirmDodge(true)}>
              <DoorOpen size={12} /> {t("Dodge")}
            </button>
          </div>
        </div>

        {hasBar && (
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-hex-black/80">
            <div
              ref={barRef}
              className={`h-full w-full origin-left will-change-transform ${
                left !== null && left <= 6 ? "bg-loss" : "bg-gradient-to-r from-gold-4 via-gold-2 to-gold-1"
              }`}
            />
          </div>
        )}
      </div>

      <DodgeDialog open={confirmDodge} onClose={() => setConfirmDodge(false)} isCustomGame={!!session.isCustomGame} />

      <Collapse open={!!myBanAction}>{myBanAction && <BanPanel session={session} action={myBanAction} champs={champs} />}</Collapse>

      <Collapse open={showSubsetPicker}>
        {showSubsetPicker && myPickAction && (
          <SubsetChampionPicker offered={offered} action={myPickAction} champs={champs} takenIds={subsetTakenIds} />
        )}
      </Collapse>

      {/* Until you lock in: the three picks worth a look first, a click from Select. */}
      <Collapse open={!!myPickAction && !me?.championId && !myBanAction && !showSubsetPicker}>
        <TopPicks advice={advice} />
      </Collapse>

      {session.benchEnabled && (
        <div className="lol-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="lol-eyebrow">{t("Bench")}</span>
            {session.benchChampions && session.benchChampions.length > 0 ? (
              session.benchChampions.map((b) => {
                const name = champs?.get(b.championId)?.name ?? `#${b.championId}`;
                return (
                  <button
                    key={b.championId}
                    type="button"
                    disabled={benchBusyId !== null}
                    onClick={() => void swapBench(b.championId)}
                    title={`${name} — ${t("Swap from bench")}`}
                    className="group relative border border-hex-line bg-hex-black/70 p-0.5 transition-colors hover:border-gold-2 disabled:opacity-50"
                  >
                    <ChampionIcon id={b.championId} size={32} />
                    {benchBusyId === b.championId && (
                      <span className="absolute inset-0 flex items-center justify-center bg-hex-black/75">
                        <Spinner size={12} />
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <span className="text-[11px] text-grey-faint">{t("No champions on bench")}</span>
            )}
          </div>
          {session.allowRerolling !== false && !(session.allowSubsetChampionPicks && !session.rerollsRemaining) && (
            <button
              type="button"
              disabled={!session.rerollsRemaining || rerolling}
              onClick={() => void reroll()}
              title={t("Get a new random champion")}
              className="lol-btn-ghost lol-btn-sm"
            >
              {rerolling ? <Spinner size={12} /> : <Dices size={13} className="text-gold-2" />}
              {t("Reroll ({n} left)", { n: session.rerollsRemaining ?? 0 })}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <AutoHeight>
          <FadeSwitch id={teamsView}>
            {teamsView === "list" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Panel title={t("Your team")} bodyClassName="p-0">
                  {session.myTeam.map((p) => {
                    const id = identityOf(p);
                    return (
                      <PlayerRow
                        key={p.cellId}
                        p={p}
                        ally
                        local={p.cellId === session.localPlayerCellId}
                        champ={champs?.get(p.championId || p.championPickIntent || 0)}
                        name={id.gameName}
                        tagLine={id.tagLine}
                        actingType={declaring && p.cellId === session.localPlayerCellId ? "intent" : (actingByCell.get(p.cellId) ?? null)}
                        spellMap={spellMap}
                        onOpenProfile={
                          id.gameName && id.tagLine
                            ? () =>
                                useNav.getState().go("player-lookup", {
                                  lookupRiotId: `${id.gameName}#${id.tagLine}`,
                                  lookupPuuid: p.puuid,
                                })
                            : undefined
                        }
                      />
                    );
                  })}
                </Panel>

                <Panel title={t("Enemy team")} actions={teamsViewToggle} bodyClassName="p-0">
                  {session.theirTeam.length === 0 && (
                    <div className="p-4 text-[12px] text-grey-faint">{t("Hidden until picks are revealed.")}</div>
                  )}
                  {session.theirTeam.map((p) => (
                    <PlayerRow
                      key={p.cellId}
                      p={p}
                      ally={false}
                      local={false}
                      champ={champs?.get(p.championId)}
                      name={undefined}
                      tagLine={undefined}
                      actingType={actingByCell.get(p.cellId) ?? null}
                      spellMap={spellMap}
                      vsYou={p.championId > 0 ? vsYou(p.championId) : undefined}
                      laneGuess={p.championId > 0 ? advice.enemyLanes.get(p.championId) : undefined}
                    />
                  ))}
                </Panel>
              </div>
            ) : (
              <div className="lol-panel grid grid-cols-1 divide-y divide-hex-line md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="min-w-0 p-3">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="lol-eyebrow">{t("Your team")}</span>
                  </div>
                  <div className={session.myTeam.length >= 4 ? "grid grid-cols-5 gap-1.5" : "flex flex-wrap gap-2"}>
                    {session.myTeam.map((p) => {
                      const id = identityOf(p);
                      return (
                        <div key={p.cellId} className={session.myTeam.length >= 4 ? "min-w-0" : "w-[76px]"}>
                          <CompactPlayerTile
                            p={p}
                            ally
                            local={p.cellId === session.localPlayerCellId}
                            champ={champs?.get(p.championId || p.championPickIntent || 0)}
                            name={id.gameName}
                            tagLine={id.tagLine}
                            actingType={declaring && p.cellId === session.localPlayerCellId ? "intent" : (actingByCell.get(p.cellId) ?? null)}
                            spellMap={spellMap}
                            onOpenProfile={
                              id.gameName && id.tagLine
                                ? () =>
                                    useNav.getState().go("player-lookup", {
                                      lookupRiotId: `${id.gameName}#${id.tagLine}`,
                                      lookupPuuid: p.puuid,
                                    })
                                : undefined
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="min-w-0 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="lol-eyebrow">{t("Enemy team")}</span>
                    {teamsViewToggle}
                  </div>
                  {session.theirTeam.length === 0 ? (
                    <div className="py-3 text-[12px] text-grey-faint">{t("Hidden until picks are revealed.")}</div>
                  ) : (
                    <div className={session.theirTeam.length >= 4 ? "grid grid-cols-5 gap-1.5" : "flex flex-wrap gap-2"}>
                      {session.theirTeam.map((p) => (
                        <div key={p.cellId} className={session.theirTeam.length >= 4 ? "min-w-0" : "w-[76px]"}>
                          <CompactPlayerTile
                            p={p}
                            ally={false}
                            local={false}
                            champ={champs?.get(p.championId)}
                            name={undefined}
                            tagLine={undefined}
                            actingType={actingByCell.get(p.cellId) ?? null}
                            spellMap={spellMap}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </FadeSwitch>
        </AutoHeight>

        {hasBans && (allyBans.length > 0 || enemyBans.length > 0 || session.timer?.phase === "BAN_PICK") && (
          <div className="lol-panel grid grid-cols-1 gap-3 px-4 py-2.5 md:grid-cols-2">
            <BanRow ids={allyBans} champs={champs} label={t("Your team bans")} />
            <BanRow ids={enemyBans} champs={champs} label={t("Enemy bans")} />
          </div>
        )}
      </div>

      {me ? (
        <ChampSelectLoadout
          me={me}
          championId={me.championId || me.championPickIntent || 0}
          locked={me.championId > 0}
          queueId={queueId ?? session.queueId}
          gameMode={gameMode}
          mapId={mapId}
          laneOpponentId={laneOpponentId}
        />
      ) : null}

      {/* Once you lock in: items for your champion against your lane opponent and this enemy team. */}
      <Collapse open={!!me?.championId && !!buildMode}>
        {me?.championId && buildMode ? (
          <ItemAdvicePanel
            championId={me.championId}
            lane={buildMode === "ranked" ? myLane : null}
            opponentId={buildMode === "ranked" ? laneOpponentId : undefined}
            mode={buildMode}
            mapId={mapId ?? (buildMode === "aram" ? 12 : 11)}
            enemyIds={advice.enemyIds}
            ddById={advice.ddById}
          />
        ) : null}
      </Collapse>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={toggleAdvisor}
          aria-expanded={showAdvisor}
          className="lol-panel flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:border-gold-4/70 hover:bg-hex-raised/30"
        >
          <span className="flex items-center gap-2">
            <ChevronDown
              size={14}
              className={`text-gold-3 transition-transform duration-300 ${showAdvisor ? "" : "-rotate-90"}`}
            />
            <BarChart3 size={13} className="text-gold-3" />
            <span className="lol-eyebrow">{t("Pick advisor & stats")}</span>
          </span>
          <span className="text-[11px] font-medium text-grey-muted">
            {showAdvisor ? t("Hide") : t("Show")}
          </span>
        </button>

        <Collapse open={showAdvisor}>
          <div className="flex flex-col gap-5">
            <PickAdvisor advice={advice} />
            <MatchupTips
              myChampionId={me?.championId || me?.championPickIntent || 0}
              enemyIds={session.theirTeam.map((p) => p.championId)}
              laneOpponentId={advice.isRift ? laneOpponentId : undefined}
              lane={advice.isRift ? myLane : null}
            />
          </div>
        </Collapse>
      </div>
    </div>
  );
}
