// Parts of the identity window that are ours: what friends see in chat and on your hover card, the Clash
// banner's flag, and the redraw of the client's own window.
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Check, Flag, Info, RefreshCw, RotateCcw } from "lucide-react";
import { ConfirmDialog, InlineError, Section, Select, Spinner } from "@/components/ui";
import { isPlaying } from "@/lib/gamePhase";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage, formatRank, tierName } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { BannerFlag, ChallengeSummary, ChatMe, RankedStats } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";

async function run(fn: () => Promise<unknown>, ok: string, fail: string, setBusy: (b: boolean) => void, after?: () => Promise<void>) {
  setBusy(true);
  try {
    await fn();
    notify.success(ok);
    await after?.();
  } catch (e) {
    notify.error(fail, errorMessage(e));
  } finally {
    setBusy(false);
  }
}

/** The client only redraws your own frame and banner after its window reloads. */
export function ReloadNotice() {
  const [open, setOpen] = useState(false);
  const playing = isPlaying(useGameflow().phase);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border border-hex-line bg-hex-black/50 px-3.5 py-2">
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[12px] text-grey-muted">
        <Info size={13} className="shrink-0 text-teal-2" />
        <span className="min-w-0 leading-snug">
          {t("The client doesn't redraw your own frame and banner until its window reloads. Other players see the change right away.")}
        </span>
      </div>
      <button type="button" className="lol-btn-ghost lol-btn-sm shrink-0" disabled={playing} title={playing ? t("Not during champion select or a game.") : undefined} onClick={() => setOpen(true)}>
        <RefreshCw size={12} /> {t("Reload client window")}
      </button>
      <ConfirmDialog
        open={open && !playing}
        title={t("Reload the client window?")}
        confirmLabel={t("Reload")}
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={() =>
          void run(() => lcu.post("/riotclient/kill-and-restart-ux"), t("Client window reloading"), t("Could not reload the client window"), setBusy).then(() => setOpen(false))
        }
      >
        {t("The client window closes and opens again in a few seconds. You stay signed in; don't do this during champion select or a game.")}
      </ConfirmDialog>
    </div>
  );
}

export function BannerFlagPanel() {
  const flags = useLcuQuery<BannerFlag[]>("/lol-banners/v1/current-summoner/flags");
  // 404 "no valid banner flags" just means nothing is equipped.
  const equipped = useLcuQuery<BannerFlag>("/lol-banners/v1/current-summoner/flags/equipped", { retry: false });
  const [busy, setBusy] = useState(false);
  if (flags.error && !flags.data) return <InlineError message={flags.error} />;

  const list = [...(flags.data ?? [])].sort((a, b) => b.seasonId - a.seasonId || b.level - a.level);

  if (!list.length) return null;
  return (
    <Section title={t("Lobby banner flag ({n})", { n: list.length })} actions={busy ? <Spinner size={13} /> : undefined}>
      {list.length > 0 && (
        <div className="grid max-h-[220px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {list.map((f) => {
            const selected = equipped.data?.itemId === f.itemId;
            return (
              <button
                key={`${f.itemId}-${f.level}`}
                type="button"
                className="lol-card flex items-center justify-between gap-3 px-3 py-2.5 text-left"
                data-selected={selected}
                disabled={busy}
                onClick={() =>
                  !selected &&
                  void run(() => lcu.put("/lol-banners/v1/current-summoner/flags/equipped", f), t("Banner flag equipped"), t("Could not equip flag"), setBusy, equipped.refetch)
                }
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Flag size={14} className="shrink-0 text-gold-3" />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] text-gold-1">{f.theme.replace(/_/g, " ")}</div>
                    <div className="truncate text-[11px] text-grey-faint">
                      {t("Level {level} · season {season} · earned {date}", {
                        level: f.level,
                        season: f.seasonId,
                        date: new Date(f.earnedDateIso8601).toLocaleDateString(localeTag()),
                      })}
                    </div>
                  </div>
                </div>
                {selected && <Check size={13} className="shrink-0 text-gold-2" />}
              </button>
            );
          })}
        </div>
      )}
    </Section>
  );
}

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
const DIVISIONS = ["I", "II", "III", "IV"];
const QUEUES = [
  { id: "RANKED_SOLO_5x5", label: tk("Solo/Duo") },
  { id: "RANKED_FLEX_SR", label: tk("Flex") },
  { id: "RANKED_TFT", label: tk("TFT") },
];
const apex = (tier: string) => tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER";

export function ChatRankPanel() {
  const { data: ranked } = useLcuQuery<RankedStats>("/lol-ranked/v1/current-ranked-stats");
  const chatQ = useLcuQuery<ChatMe>("/lol-chat/v1/me");
  const [queue, setQueue] = useState(QUEUES[0]!.id);
  const [tier, setTier] = useState("GOLD");
  const [division, setDivision] = useState("I");
  const [busy, setBusy] = useState(false);
  const hydratedRef = useRef(false);

  const real = ranked?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5");
  const realText = real ? formatRank(real.tier, real.division) : "—";

  useEffect(() => {
    if (hydratedRef.current) return;
    if (!chatQ.data && !chatQ.error) return;
    hydratedRef.current = true;
    const lol = chatQ.data?.lol;
    if (lol?.rankedLeagueQueue && QUEUES.some((q) => q.id === lol.rankedLeagueQueue)) {
      setQueue(lol.rankedLeagueQueue);
    }
    const initTier = lol?.rankedLeagueTier || real?.tier;
    if (initTier && TIERS.includes(initTier)) setTier(initTier);
    const initDiv = lol?.rankedLeagueDivision || real?.division;
    if (initDiv && DIVISIONS.includes(initDiv)) setDivision(initDiv);
  }, [chatQ.data, chatQ.error, real]);

  const send = (lol: Record<string, string>) => lcu.put("/lol-chat/v1/me", { lol });
  const applyRank = (nextQueue: string, nextTier: string, nextDivision: string) => {
    void run(
      () =>
        send({
          rankedLeagueQueue: nextQueue,
          rankedLeagueTier: nextTier,
          rankedLeagueDivision: apex(nextTier) ? "NA" : nextDivision,
        }),
      t("Chat rank display updated"),
      t("Could not update chat rank"),
      setBusy,
    );
  };

  return (
    <Section
      title={t("Chat rank display")}
      actions={
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm"
          disabled={busy || !real}
          title={t("Show your real rank again ({rank})", { rank: realText })}
          onClick={() =>
            real &&
            void run(
              () => send({ rankedLeagueQueue: "RANKED_SOLO_5x5", rankedLeagueTier: real.tier, rankedLeagueDivision: real.division }),
              t("Chat rank reset to your real rank"),
              t("Could not reset chat rank"),
              setBusy,
              async () => {
                setQueue("RANKED_SOLO_5x5");
                if (TIERS.includes(real.tier)) setTier(real.tier);
                if (DIVISIONS.includes(real.division)) setDivision(real.division);
              },
            )
          }
        >
          <RotateCcw size={12} /> {t("Reset")}
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_104px]">
        <div className="min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Queue")}</span>
          <Select
            size="md"
            className="w-full"
            aria-label={t("Queue")}
            value={queue}
            disabled={busy}
            onChange={(v) => {
              setQueue(v);
              applyRank(v, tier, division);
            }}
            options={QUEUES.map((q) => ({ value: q.id, label: t(q.label) }))}
          />
        </div>
        <div className="min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Tier")}</span>
          <Select
            size="md"
            className="w-full"
            aria-label={t("Tier")}
            value={tier}
            disabled={busy}
            onChange={(v) => {
              setTier(v);
              applyRank(queue, v, division);
            }}
            options={TIERS.map((x) => ({ value: x, label: formatRank(x, "NA") }))}
          />
        </div>
        <div className="min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Division")}</span>
          <Select
            size="md"
            className="w-full"
            aria-label={t("Division")}
            value={division}
            disabled={busy || apex(tier)}
            onChange={(v) => {
              setDivision(v);
              applyRank(queue, tier, v);
            }}
            options={DIVISIONS.map((d) => ({ value: d, label: d }))}
          />
        </div>
      </div>
    </Section>
  );
}

const CRYSTALS = ["NONE", "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];

/**
 * Mastery score and challenge points on your chat card / hover card (KBotExt
 * method). Tested on patch 16.23: PUT /lol-chat/v1/me { lol: {...} } is
 * accepted and keeps the other fields. The hover card's mastery score is
 * legendaryMasteryScore (it matched the real champion-mastery-score).
 */
export function HoverScoresPanel() {
  const masteryQ = useLcuQuery<number>("/lol-champion-mastery/v1/local-player/champion-mastery-score");
  const summaryQ = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  const [mastery, setMastery] = useState("");
  const [points, setPoints] = useState("");
  const [crystal, setCrystal] = useState("");
  const [busy, setBusy] = useState(false);

  const masteryTimerRef = useRef<number | undefined>(undefined);
  const pointsTimerRef = useRef<number | undefined>(undefined);
  const appliedMasteryRef = useRef<string | null>(null);
  const appliedPointsRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      window.clearTimeout(masteryTimerRef.current);
      window.clearTimeout(pointsTimerRef.current);
    },
    [],
  );

  const realMastery = masteryQ.data;
  const realPoints = (summaryQ.data as (ChallengeSummary & { totalChallengeScore?: number }) | undefined)?.totalChallengeScore;
  const realCrystal = (summaryQ.data as (ChallengeSummary & { overallChallengeLevel?: string }) | undefined)?.overallChallengeLevel;
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 9);
  const send = (lol: Record<string, string>) => lcu.put("/lol-chat/v1/me", { lol });

  /** One that failed can be sent again as it is. */
  const sendTyped = (lol: Record<string, string>, applied: MutableRefObject<string | null>) =>
    send(lol).catch((e) => {
      applied.current = null;
      throw e;
    });

  const commitMastery = (val: string) => {
    window.clearTimeout(masteryTimerRef.current);
    if (!val || val === appliedMasteryRef.current) return;
    appliedMasteryRef.current = val;
    void run(() => sendTyped({ legendaryMasteryScore: val, masteryScore: val }, appliedMasteryRef), t("Hover card scores updated"), t("Could not update the scores"), setBusy);
  };

  const commitPoints = (val: string) => {
    window.clearTimeout(pointsTimerRef.current);
    if (!val || val === appliedPointsRef.current) return;
    appliedPointsRef.current = val;
    void run(() => sendTyped({ challengePoints: val }, appliedPointsRef), t("Hover card scores updated"), t("Could not update the scores"), setBusy);
  };

  return (
    <Section
      title={t("Hover card scores")}
      actions={
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm"
          disabled={busy || realMastery === undefined || realPoints === undefined}
          onClick={() => {
            window.clearTimeout(masteryTimerRef.current);
            window.clearTimeout(pointsTimerRef.current);
            void run(
              () =>
                send({
                  legendaryMasteryScore: String(realMastery),
                  masteryScore: String(realMastery),
                  challengePoints: String(realPoints),
                  ...(realCrystal ? { challengeCrystalLevel: realCrystal } : {}),
                }),
              t("Scores reset to your real values"),
              t("Could not reset the scores"),
              setBusy,
              async () => {
                setMastery("");
                setPoints("");
                setCrystal("");
                appliedMasteryRef.current = null;
                appliedPointsRef.current = null;
              },
            );
          }}
        >
          <RotateCcw size={12} /> {t("Reset")}
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Mastery score")}</span>
          <input
            className="lol-input w-full tabular-nums"
            inputMode="numeric"
            placeholder={realMastery !== undefined ? String(realMastery) : "—"}
            value={mastery}
            onChange={(e) => {
              const next = digits(e.target.value);
              setMastery(next);
              window.clearTimeout(masteryTimerRef.current);
              if (next) {
                masteryTimerRef.current = window.setTimeout(() => commitMastery(next), 550);
              }
            }}
            onBlur={() => commitMastery(mastery)}
            onKeyDown={(e) => e.key === "Enter" && commitMastery(mastery)}
          />
        </label>
        <label className="block min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Challenge points")}</span>
          <input
            className="lol-input w-full tabular-nums"
            inputMode="numeric"
            placeholder={realPoints !== undefined ? String(realPoints) : "—"}
            value={points}
            onChange={(e) => {
              const next = digits(e.target.value);
              setPoints(next);
              window.clearTimeout(pointsTimerRef.current);
              if (next) {
                pointsTimerRef.current = window.setTimeout(() => commitPoints(next), 550);
              }
            }}
            onBlur={() => commitPoints(points)}
            onKeyDown={(e) => e.key === "Enter" && commitPoints(points)}
          />
        </label>
        <div className="block min-w-0">
          <span className="lol-eyebrow mb-1.5 block">{t("Challenge level")}</span>
          <Select
            size="md"
            className="w-full"
            aria-label={t("Challenge level")}
            value={crystal}
            disabled={busy}
            onChange={(v) => {
              setCrystal(v);
              const target = v || realCrystal;
              if (target) {
                void run(() => send({ challengeCrystalLevel: target }), t("Hover card scores updated"), t("Could not update the scores"), setBusy);
              }
            }}
            options={[
              { value: "", label: realCrystal ? tierName(realCrystal) : "—" },
              ...CRYSTALS.filter((c) => c !== realCrystal).map((c) => ({
                value: c,
                label: c === "NONE" ? t("None") : tierName(c),
              })),
            ]}
          />
        </div>
      </div>
    </Section>
  );
}
