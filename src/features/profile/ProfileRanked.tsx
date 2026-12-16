// Profile › Ranked, laid out like the client's "Dereceli" tab (measured at
// 1280×720 on 2026-12-12):
// - left: the queue's top players ("Top Flex 5v5 players"), the season and the
//   time left in it, your days until decay and the next ladder update, the
//   Master / Grandmaster / Challenger tabs and the ladder (#, players, W/L, LP);
// - right: a tall banner with the selected player's emblem, position, tier and LP.
// A row selects the player; a double click (or the banner's button) opens their
// profile in Overview. Everything comes from the client (its own server).

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, HelpCircle } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { PageBackdrop } from "@/components/PageBackdrop";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { InlineError, PageHeader, Select, Spinner } from "@/components/ui";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, rankEmblemUrl } from "@/lib/assets";
import { errorMessage, tierName } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { fetchApexLadder, resolveLadderNames, type ApexTier, type LadderEntry, type LadderQueue } from "@/lib/leaderboards";
import { useNav } from "@/stores/navigation";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";

const QUEUES: { value: LadderQueue; label: string }[] = [
  { value: "RANKED_SOLO_5x5", label: tk("Top Solo / Duo players") },
  { value: "RANKED_FLEX_SR", label: tk("Top Flex 5v5 players") },
];
const TIERS: ApexTier[] = ["MASTER", "GRANDMASTER", "CHALLENGER"];
/** Rows drawn at first; more are added while scrolling (Master can hold thousands). */
const STEP = 100;

interface RankedStats {
  highestRankedEntry?: { queueType?: string } | null;
  queueMap?: Record<string, { tier: string; warnings?: { daysUntilDecay?: number } | null }>;
  seasons?: Record<string, { currentSeasonEnd: number }>;
}
interface Season {
  seasonStart: number;
  seasonEnd: number;
  metadata?: { currentSplit?: number; totalSplit?: number };
}

/** Re-renders every second, for the countdowns. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");

function timeLeft(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60000));
  return t("{d}d {h}h {m}m left", { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 });
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function Help({ text }: { text: string }) {
  return (
    <span title={text} className="inline-flex shrink-0 cursor-help text-[#c8aa6e] transition-colors hover:text-gold-1">
      <HelpCircle size={16} fill="#c8aa6e" className="text-[#010a13]" />
    </span>
  );
}

function openProfile(riotId: string, puuid: string) {
  useNav.getState().go("profile");
  useNav.getState().setView("player", { puuid, riotId } satisfies SearchedPlayer);
}

/* ---------------------------------------------------------------- */

/** The tier's ranked banner skin from the client's regalia list (kBanner 2, by tier). */
function useTierBanner(tier: ApexTier): string | null {
  const { data } = useGameData<{ id: string; idSecondary: string; assetPath: string; regaliaType: string }[]>("regalia.json");
  const entry = data?.find((r) => r.regaliaType === "kBanner" && r.id === "2" && r.idSecondary === tier);
  return entry ? lcuAssetUrl(entry.assetPath) : null;
}

/** Banner geometry in window pixels, as the client's (measured on the client:
 *  204 wide, its tip 609 below the window's top, reaching up behind the top bar). The art is
 *  580 x 1480 with the banner itself 393 wide from x 93 and its tip at 1399. */
const BANNER_X = 753;
const BANNER_W = 204;
const BANNER_TIP = 609;
const ART = BANNER_W / 393;

function Banner({ tier, row, name }: { tier: ApexTier; row?: LadderEntry; name?: string | null }) {
  const unroll = useTransition(0.45);
  const art = useTierBanner(tier);
  const fade = useTransition(DURATION.fade);
  // The fading-out copy keeps its old props: the button opens whoever is selected now.
  const current = useRef({ row, name });
  current.current = { row, name };
  return (
    <motion.div
      initial={{ clipPath: "inset(0 0 100% 0)" }}
      animate={{ clipPath: "inset(0 0 0% 0)" }}
      transition={unroll}
      className="absolute right-[99px] top-0 h-[520px] w-[200px]"
    >
      {/* The client's banner here is the tier's own ranked banner skin, drawn behind the page
          (window coordinates) so it reaches up to the top bar as the client's does. */}
      <PageBackdrop>
        <motion.div
          initial={{ clipPath: "inset(0 0 100% 0)" }}
          animate={{ clipPath: "inset(0 0 0% 0)" }}
          transition={unroll}
          className="pointer-events-none absolute top-0 z-10"
          style={{ left: BANNER_X - 93 * ART, width: 580 * ART, height: BANNER_TIP + (1480 - 1399) * ART }}
        >
          <AnimatePresence initial={false}>
            {art ? (
              <motion.img
                key={art}
                src={art}
                alt=""
                draggable={false}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
                className="absolute left-0 max-w-none"
                style={{ top: BANNER_TIP - 1399 * ART, width: 580 * ART, height: 1480 * ART }}
              />
            ) : (
              <motion.div key="plain" exit={{ opacity: 0 }} transition={fade} className="profile-banner absolute top-0" style={{ left: 93 * ART, width: BANNER_W, height: BANNER_TIP }} />
            )}
          </AnimatePresence>
        </motion.div>
      </PageBackdrop>
      {/* The emblem image is 1280×720 with a 308px crest: drawn so the crest is ~158px, as the client's. */}
      <AnimatePresence initial={false}>
        <motion.img
          key={tier}
          src={rankEmblemUrl(tier)}
          alt=""
          draggable={false}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="pointer-events-none absolute left-1/2 top-[171px] h-[369px] w-[657px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain"
        />
      </AnimatePresence>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={`${tier}-${row?.puuid ?? ""}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="absolute inset-0 flex flex-col items-center"
        >
          {row && (
            <>
              {/* The client's banner text: rank and LP 14px on 18px lines, the tier 18px on 22px. */}
              <span className="mt-[269px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#a09b8c]">{t("Position: {n}", { n: row.position })}</span>
              <span className="mt-[5px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-[#f0e6d2]">{tierName(tier)}</span>
              <span className="mt-[3px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#a09b8c]">{row.leaguePoints} LP</span>
              {name && (
                <button
                  type="button"
                  onClick={() => {
                    const c = current.current;
                    if (c.row && c.name) openProfile(c.name, c.row.puuid);
                  }}
                  className="mt-[18px] max-w-[170px] truncate border border-[#785a28] bg-[#1e2328] px-[12px] py-[5px] font-display text-[11px] font-bold uppercase tracking-[0.06em] text-[#cdbe91] transition-colors hover:border-gold-3 hover:text-gold-1"
                >
                  {t("View profile")}
                </button>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}

function Ranked() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: stats } = useLcuQuery<RankedStats>("/lol-ranked/v1/current-ranked-stats", { refetchOn: ["/lol-ranked/v1/current-ranked-stats"] });
  const { data: season } = useLcuQuery<Season>("/lol-seasons/v1/season/product/LOL", { retry: false });
  const [queue, setQueue] = useSessionState<LadderQueue | null>("profile.ranked.queue", null);
  const [tier, setTier] = useSessionState<ApexTier>("profile.ranked.tier", "CHALLENGER");
  const q: LadderQueue = queue ?? (stats?.highestRankedEntry?.queueType === "RANKED_FLEX_SR" ? "RANKED_FLEX_SR" : "RANKED_SOLO_5x5");
  const { data: apex } = useLcuQuery<{ nextApexUpdateMillis?: number }>(`/lol-ranked/v1/apex-leagues/${q}/${tier}`, { retry: false });

  const [rows, setRows] = useState<LadderEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [shown, setShown] = useState(STEP);
  const [picked, setPicked] = useState<string | null>(null);
  const now = useNow();
  const fade = useTransition(DURATION.fade);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError(null);
    setShown(STEP);
    setPicked(null);
    list.current?.scrollTo({ top: 0 });
    fetchApexLadder(q, tier)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [q, tier]);

  const visible = useMemo(() => rows?.slice(0, shown) ?? [], [rows, shown]);
  // Names for the rows drawn so far (the ladder carries only PUUIDs).
  useEffect(() => {
    let alive = true;
    const missing = visible.filter((r) => !r.riotId && !names.has(r.puuid));
    if (missing.length) void resolveLadderNames(missing).then((m) => alive && m.size > 0 && setNames((cur) => new Map([...cur, ...m])));
    return () => {
      alive = false;
    };
    // `names` is left out: it only grows from this effect.
  }, [visible]);

  const nameOf = (r: LadderEntry) => r.riotId ?? names.get(r.puuid) ?? null;
  const selected = rows?.find((r) => r.puuid === picked) ?? rows?.[0];
  const decay = stats?.queueMap?.[q]?.warnings?.daysUntilDecay;
  const end = stats?.seasons?.[q]?.currentSeasonEnd ?? season?.seasonEnd;
  const year = season ? new Date(season.seasonStart).getFullYear() : null;
  const split = season?.metadata?.currentSplit;

  return (
    <div className="relative -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[560px] overflow-hidden">
      <div className="absolute bottom-0 left-[37px] top-0 flex w-[583px] flex-col">
        <div className="flex justify-between pt-[12px]">
          <div className="min-w-0">
            <Select
              value={q}
              onChange={(v) => setQueue(v as LadderQueue)}
              options={QUEUES.map((o) => ({ value: o.value, label: t(o.label) }))}
              variant="ghost"
              size="sm"
              className="-ml-[10px] w-fit"
              buttonClassName="!font-display !text-[14px] !font-bold uppercase tracking-[0.04em] !text-[#f0e6d2]"
              aria-label={t("Queue")}
            />
            <div className="mt-[2px] flex items-center gap-[8px]">
              <span className="whitespace-nowrap font-display text-[22px] font-bold leading-[28px] text-[#f0e6d2]">
                {year && split ? t("Ranked {year} - Split {n}", { year, n: split }) : t("Ranked")}
              </span>
              {end && <Help text={t("The season ends on {date}.", { date: new Date(end).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) })} />}
            </div>
            {end && (
              <div className="mt-[4px] flex items-center gap-[6px] text-[12px] text-[#a09b8c]">
                <Clock size={14} className="text-[#c8aa6e]" />
                {timeLeft(end - now)}
              </div>
            )}
          </div>
          {/* Tidier than the client's block (which wraps its labels and drifts the values): two lines,
              labels on the left, values lined up on the right. */}
          <div className="grid shrink-0 grid-cols-[auto_auto_18px] items-center gap-x-[12px] gap-y-[9px] self-center pt-[10px] text-[13px]">
            {decay !== undefined && decay >= 0 && (
              <>
                <span className="font-bold text-[#f0e6d2]">{t("You decay in:")}</span>
                <span className="text-right font-bold text-[#c8aa6e]">{t("{n} days", { n: decay })}</span>
                <Help text={t("Play a ranked game in this queue before then, or you start losing LP.")} />
              </>
            )}
            {apex?.nextApexUpdateMillis && (
              <>
                <span className="font-bold text-[#f0e6d2]">{t("Next ladder update:")}</span>
                <span className="text-right font-bold tabular-nums text-[#c8aa6e]">{clock(apex.nextApexUpdateMillis - now)}</span>
                <span />
              </>
            )}
          </div>
        </div>

        <div className="mt-[22px] grid grid-cols-3 border-b border-[#3c3c41]">
          {TIERS.map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => setTier(tr)}
              className={`relative h-[32px] text-[13px] font-bold transition-colors ${tier === tr ? "text-[#f0e6d2]" : "text-[#a09b8c] hover:text-[#f0e6d2]"}`}
            >
              {tierName(tr)}
              {tier === tr && (
                <motion.span layoutId={`ranked-tier-rail-${rail}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-[#c8aa6e]" transition={{ duration: DURATION.size, ease: EASE }} />
              )}
            </button>
          ))}
        </div>

        <div className="grid h-[38px] shrink-0 grid-cols-[94px_minmax(0,1fr)_110px_90px] items-center px-[5px] font-display text-[12px] font-bold uppercase tracking-[0.06em] text-[#f0e6d2]">
          <span>#</span>
          <span>{t("Players")}</span>
          <span className="text-center">{t("W/L")}</span>
          <span className="text-center">{t("Points")}</span>
        </div>

        <div
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (rows && shown < rows.length && el.scrollTop + el.clientHeight > el.scrollHeight - 200) setShown((n) => n + STEP);
          }}
          className="-ml-[37px] min-h-0 flex-1 overflow-y-auto pb-[12px] pl-[37px]"
        >
          {/* Only a fade in, no exit: with mode="wait" two quick key changes (loading, then rows)
              could leave the list stuck on the empty exit and never draw the new rows. */}
          <motion.div key={`${q}-${tier}-${rows ? "rows" : error ? "error" : "loading"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
              {error ? (
                <div className="py-6">
                  <InlineError message={error} />
                </div>
              ) : !rows ? (
                <div className="flex justify-center py-16">
                  <Spinner />
                </div>
              ) : rows.length === 0 ? (
                <p className="py-16 text-center text-[13px] text-grey-2">{t("Nobody is in this tier yet.")}</p>
              ) : (
                visible.map((r) => {
                  const name = nameOf(r);
                  const on = r.puuid === selected?.puuid;
                  return (
                    <button
                      key={r.puuid}
                      type="button"
                      onClick={() => setPicked(r.puuid)}
                      onDoubleClick={() => name && openProfile(name, r.puuid)}
                      title={name ?? undefined}
                      className={`relative grid h-[32px] w-full grid-cols-[94px_minmax(0,1fr)_110px_90px] items-center px-[5px] text-left text-[12.5px] tabular-nums transition-colors ${on ? "text-[#f0e6d2]" : "text-[#a09b8c] hover:bg-[#1e2328]/60 hover:text-[#f0e6d2]"}`}
                    >
                      {on && (
                        <motion.span
                          layoutId="ranked-row"
                          className="absolute inset-0 -left-[37px] border-l-[3px] border-[#c8aa6e] bg-gradient-to-r from-[#1e3a55] to-[#1e3a55]/60"
                          transition={{ duration: DURATION.size, ease: EASE }}
                        />
                      )}
                      <span className="relative">{r.position}</span>
                      <span className="relative truncate font-bold">{name ? name.split("#")[0] : <span className="inline-block h-3 w-28 animate-pulse bg-[#1e2328] align-middle" />}</span>
                      <span className="relative text-center">
                        {r.wins}/{r.losses}
                      </span>
                      <span className="relative text-center">{r.leaguePoints}</span>
                    </button>
                  );
                })
              )}
          </motion.div>
        </div>
      </div>
      <Banner tier={tier} row={selected} name={selected ? nameOf(selected) : null} />
    </div>
  );
}

export default function ProfileRanked() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Ranked")} subtitle={t("The client's ladders for your server.")} />}>
      <Ranked />
    </RequiresClient>
  );
}
