// Profile › Ranked, laid out like the client's "Dereceli" tab (measured at
// 1280×720 on 2026-12-12):
// - left: the queue's top players ("Top Flex 5v5 players"), the season and the
//   time left in it, your days until decay and the next ladder update, the
//   Master / Grandmaster / Challenger tabs and the ladder (#, players, W/L, LP);
// - right: a tall banner with the selected player's emblem, position, tier and LP.
// - your own league ("My leagues" in the same menu) when you are below Master: its division tabs,
//   yours marked, opened on your row. Riot sends only the players of your own division and only
//   their wins.
// - ours: "Friends", you and your friends by rank, with the LP each won or lost in a week.
// Ours besides the client's, too: finding a player (or yourself) in the ladder. A right click on a row
// opens its menu. A row selects the player; a double click (or the banner's button) opens their
// profile in Overview. Everything comes from the client (its own server).

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock, HelpCircle, Search, Swords, UserPlus, UserRound } from "lucide-react";
import { analyseItem } from "@/components/PlayerMenu";
import { ContextMenu, type MenuAt } from "@/components/ContextMenu";
import { useQuickActions } from "@/features/postgame/PlayerActions";
import { findAccount } from "@/lib/accountLookup";
import { lcu, LcuError } from "@/lib/lcu";
import { openProfile } from "@/lib/openProfile";
import { notify } from "@/stores/notifications";
import { RequiresClient } from "@/components/RequiresClient";
import { PageBackdrop } from "@/components/PageBackdrop";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { InlineError, PageHeader, Select, Spinner } from "@/components/ui";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { usePageActive } from "@/components/PageActive";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, rankEmblemUrl, rankMiniCrestUrl } from "@/lib/assets";
import { errorMessage, formatRank, tierName } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { friendEntries, friendLadderPath, weekChange, type FriendEntry, type FriendLadder } from "@/lib/friendRanks";
import { cutoffs, fetchApexLadder, leagueRows, resolveLadderNames, type ApexTier, type LadderEntry, type LadderQueue, type OwnLeague } from "@/lib/leaderboards";
import { useFriendRanks } from "@/stores/friendRanks";
import { useNav } from "@/stores/navigation";
import { useSessionState } from "@/stores/sessionState";
import { fold } from "@/lib/searchText";
import { localeTag, t, tk } from "@/i18n";

const QUEUES: { value: LadderQueue; label: string; own: string }[] = [
  { value: "RANKED_SOLO_5x5", label: tk("Top Solo / Duo players"), own: tk("Solo / Duo") },
  { value: "RANKED_FLEX_SR", label: tk("Top Flex 5v5 players"), own: tk("Flex 5v5") },
];
const DIVISIONS = ["IV", "III", "II", "I"];
const ROW = 32;
const TIERS: ApexTier[] = ["MASTER", "GRANDMASTER", "CHALLENGER"];
/** Rows drawn at first; more are added while scrolling (Master can hold thousands). */
const STEP = 100;

interface RankedStats {
  highestRankedEntry?: { queueType?: string } | null;
  queueMap?: Record<string, { tier: string; division?: string; warnings?: { daysUntilDecay?: number } | null }>;
  seasons?: Record<string, { currentSeasonEnd: number }>;
}
interface Season {
  seasonStart: number;
  seasonEnd: number;
  metadata?: { currentSplit?: number; totalSplit?: number };
}

interface ApexDivision {
  apexUnlockTimeMillis?: number;
  minLpForApexTier?: number;
  topNumberOfPlayers?: number;
  maxLeagueSize?: number;
}

/** Re-renders every second, for the countdowns. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  const active = usePageActive();
  useEffect(() => {
    // Not behind another page.
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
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
    <span title={text} className="inline-flex shrink-0 cursor-help text-gold-2 transition-colors hover:text-gold-1">
      <HelpCircle size={16} fill="rgb(var(--gold-2))" className="text-hex-black" />
    </span>
  );
}

const isApexTier = (tier: string | undefined): tier is ApexTier => TIERS.includes(tier as ApexTier);

/** What the client says about a tier nobody is in: when it opens, or what it takes. */
function emptyTier(tier: ApexTier, d: ApexDivision | undefined, now: number): string {
  const days = Math.ceil(((d?.apexUnlockTimeMillis ?? 0) - now) / 86_400_000);
  if (days > 1) return t("{tier} opens in {n} days", { tier: tierName(tier), n: days });
  if (days === 1) return t("{tier} opens tomorrow", { tier: tierName(tier) });
  const top = d?.topNumberOfPlayers ?? 0;
  if (top > 0 && (d?.minLpForApexTier ?? 0) > 0) return t("Players need to be in the top {n} and have at least {lp} LP.", { n: top, lp: d!.minLpForApexTier! });
  if (top > 0) return t("Players need to be in the top {n}.", { n: top });
  return t("Players are still fighting to be the first in this tier! Check back later.");
}

/** The client's line between those who go up (or down) at the next update and the rest. */
function Cutoff({ label }: { label: string }) {
  return (
    <div className="flex h-[24px] items-center gap-[10px] text-[11px] font-bold uppercase tracking-[0.06em] text-gold-2">
      <span className="h-px flex-1 bg-gold-4" />
      {label}
      <span className="h-px flex-1 bg-gold-4" />
    </div>
  );
}

function openHistory(player: SearchedPlayer) {
  useNav.getState().go("profile-matches");
  useNav.getState().setView("player", player, false);
}

/* ---------------------------------------------------------------- */

/** The tier's ranked banner skin from the client's regalia list (kBanner 2, by tier). */
function useTierBanner(tier: string): string | null {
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

function Banner({ tier, division, row, name }: { tier: string; division?: string; row?: LadderEntry; name?: string | null }) {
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
              {/* The client numbers only the top tiers here: a place in one of many leagues says little. */}
              <span className="mt-[269px] h-[18px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-grey-1">{!division && t("Position: {n}", { n: row.position })}</span>
              <span className="mt-[5px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{division ? `${tierName(tier)} ${division}` : tierName(tier)}</span>
              <span className="mt-[3px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-grey-1">{row.leaguePoints} LP</span>
              {name && (
                <button
                  type="button"
                  onClick={() => {
                    const c = current.current;
                    if (c.row && c.name) void openProfile({ puuid: c.row.puuid, riotId: c.name });
                  }}
                  className="mt-[18px] max-w-[170px] truncate border border-gold-4 bg-grey-4 px-[12px] py-[5px] font-display text-[11px] font-bold uppercase tracking-[0.06em] text-gold-soft transition-colors hover:border-gold-3 hover:text-gold-1"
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
  // "own": your league, "top": the server's best, "friends": you and yours. Your league first, as the client opens.
  const [asked, setAsked] = useSessionState<"own" | "top" | "friends" | null>("profile.ranked.view", null);
  const mine = stats?.queueMap?.[q];
  const hasOwn = (x: LadderQueue) => {
    const m = stats?.queueMap?.[x];
    return !!m?.tier && m.tier !== "NONE" && !isApexTier(m.tier) && DIVISIONS.includes(m.division ?? "");
  };
  const friends = asked === "friends";
  const own = !friends && hasOwn(q) && asked !== "top";
  const [tab, setTab] = useState<string | null>(null);
  const division = tab ?? mine?.division ?? "IV";
  const { data: apex, refetch: refetchApex } = useLcuQuery<{ nextApexUpdateMillis?: number; divisions?: ApexDivision[] }>(`/lol-ranked/v1/apex-leagues/${q}/${tier}`, { retry: false });

  const [rows, setRows] = useState<LadderEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [shown, setShown] = useState(STEP);
  const [picked, setPicked] = useState<string | null>(null);
  const now = useNow();
  const fade = useTransition(DURATION.fade);
  const list = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [typed, setTyped] = useState("");
  const [finding, setFinding] = useState(false);
  // A player asked for: shown once the ladder they are in has loaded.
  const wanted = useRef<{ puuid: string; name: string } | null>(null);
  const quick = useQuickActions();
  const { data: me } = useLcuQuery<{ puuid: string; gameName: string }>("/lol-summoner/v1/current-summoner");

  const leagues = useLcuQuery<OwnLeague[]>(own && me ? `/lol-ranked/v1/league-ladders/${encodeURIComponent(me.puuid)}` : null, { retry: false });
  const league = leagues.data?.find((l) => l.queueType === q);
  const ladder = useLcuQuery<FriendLadder>(friends ? friendLadderPath(q) : null, { retry: false, anew: true });
  const friendList = useMemo(() => (friends && ladder.data ? friendEntries(ladder.data) : null), [friends, ladder.data]);
  const history = useFriendRanks((s) => s.history);

  // Which list is asked for; null until your rank says which one comes first.
  const what = !stats ? null : friends ? `friends ${q}` : own ? `own ${q} ${division}` : `top ${q} ${tier}`;
  useEffect(() => {
    let alive = true;
    if (!what) return;
    if (friends) {
      setError(ladder.error);
      setRows(friendList);
      setShown(Math.max(STEP, friendList?.length ?? 0));
      setPicked(friendList?.some((r) => r.puuid === me?.puuid) ? me!.puuid : null);
      return;
    }
    if (own) {
      setError(leagues.error && !league ? leagues.error : null);
      const list = leagues.data ? leagueRows(league, division) : null;
      setRows(list);
      setShown(Math.max(STEP, list?.length ?? 0));
      setPicked(list?.some((r) => r.puuid === me?.puuid) ? me!.puuid : null);
      return;
    }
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
  }, [what, round, friendList, friends ? ladder.error : null, own ? leagues.data : null, own ? leagues.error : null]);
  // Your league opens with your row in the middle.
  useLayoutEffect(() => {
    const i = own && rows ? rows.findIndex((r) => r.puuid === me?.puuid) : -1;
    if (i >= 0 && !wanted.current) list.current?.scrollTo({ top: Math.max(0, i * ROW - list.current.clientHeight / 2 + ROW / 2) });
  }, [own, rows]);

  function show(puuid: string, name: string) {
    const i = rows?.findIndex((r) => r.puuid === puuid) ?? -1;
    if (i < 0) return notify.info(t("{name} isn't in this ladder", { name }));
    setPicked(puuid);
    setShown((n) => Math.max(n, Math.ceil((i + 20) / STEP) * STEP));
    // Every row is 32px high; the found one stands in the middle, once its rows are drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => list.current?.scrollTo({ top: Math.max(0, i * ROW - list.current.clientHeight / 2 + ROW / 2) })));
  }
  useEffect(() => {
    const w = wanted.current;
    if (!w || !rows) return;
    wanted.current = null;
    show(w.puuid, w.name);
    // `show` reads the rows of this very render.
  }, [rows]);

  /** Goes to the tier the player is in, then to their row. */
  async function goTo(puuid: string, name: string) {
    if (rows?.some((r) => r.puuid === puuid)) return show(puuid, name);
    const stats = await lcu.get<RankedStats>(`/lol-ranked/v1/ranked-stats/${encodeURIComponent(puuid)}`);
    const theirs = stats.queueMap?.[q]?.tier;
    if (!isApexTier(theirs) || (!own && theirs === tier)) return void notify.info(t("{name} isn't in this ladder", { name }));
    wanted.current = { puuid, name };
    setAsked("top");
    setTier(theirs);
    // Coming from your league, the list may be this very one again: asked for anew.
    setRound((n) => n + 1);
  }
  async function find(ask: () => Promise<void>) {
    if (finding) return;
    setFinding(true);
    try {
      await ask();
    } catch (e) {
      if (e instanceof LcuError && e.status === 404) notify.error(t("Player not found"));
      else notify.error(t("Search failed"), errorMessage(e));
    } finally {
      setFinding(false);
    }
  }
  const search = () =>
    find(async () => {
      const [name = "", tag = ""] = typed.trim().split("#").map((x) => x.trim());
      if (!name) return;
      if (!tag) {
        // Without a tag only the names on screen so far can be searched.
        const low = fold(name);
        const row = rows?.find((r) => fold(nameOf(r) ?? "").startsWith(low));
        return row ? show(row.puuid, name) : void notify.info(t("No such name in the rows loaded so far"), t("Write it with the tag to search the whole ladder: Name#TAG"));
      }
      const found = await findAccount(name, tag);
      if (!found) return void notify.info(t("Player not found"), `${name}#${tag}`);
      await goTo(found.puuid, name);
    });
  function openMenu(e: React.MouseEvent, r: LadderEntry, riotId: string) {
    e.preventDefault();
    setPicked(r.puuid);
    const [name = "", tag = ""] = riotId.split("#");
    const p = { puuid: r.puuid, summonerId: 0, name, tag, local: r.puuid === me?.puuid };
    const player = p.local ? undefined : { puuid: r.puuid, riotId };
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        ...(p.local ? [] : [{ key: "add", label: t("Add Friend"), icon: <UserPlus size={15} />, disabled: !quick.canAdd(p), onPick: () => quick.add(p) }]),
        { key: "profile", label: t("View Profile"), icon: <UserRound size={15} />, onPick: () => void openProfile(player) },
        analyseItem({ gameName: name, tagLine: tag, puuid: r.puuid }),
        { key: "matches", label: t("View Match History"), icon: <Swords size={15} />, onPick: () => (player ? openHistory(player) : useNav.getState().go("profile-matches")) },
      ],
    });
  }

  const visible = useMemo(() => rows?.slice(0, shown) ?? [], [rows, shown]);
  // Names for the rows drawn so far (the ladder carries only PUUIDs).
  useEffect(() => {
    const missing = visible.filter((r) => !r.riotId && !names.has(r.puuid));
    // Kept even when more rows were drawn meanwhile: names only add up.
    if (missing.length) void resolveLadderNames(missing).then((m) => m.size > 0 && setNames((cur) => new Map([...cur, ...m])));
    // `names` is left out: it only grows from this effect.
  }, [visible]);

  const lines = useMemo(() => cutoffs(rows ?? []), [rows]);
  const closeMenu = useCallback(() => setMenu(null), []);
  const nameOf = (r: LadderEntry) => r.riotId ?? names.get(r.puuid) ?? null;
  const selected = rows?.find((r) => r.puuid === picked) ?? rows?.[0];
  // The rank of a friend's row; null while the rows are still another list's.
  const rankOf = (r: LadderEntry | undefined) => (friends && r && "tier" in r ? (r as FriendEntry) : null);
  const columns = friends ? "grid-cols-[52px_minmax(0,1fr)_190px_72px]" : "grid-cols-[94px_minmax(0,1fr)_110px_90px]";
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
              value={`${friends ? "friends" : own ? "own" : "top"} ${q}`}
              onChange={(v) => {
                const [view, queue] = v.split(" ");
                setAsked(view as "own" | "top" | "friends");
                setQueue(queue as LadderQueue);
                setTab(null);
              }}
              options={[
                ...QUEUES.filter((o) => hasOwn(o.value)).map((o) => ({ value: `own ${o.value}`, label: t(o.own), group: t("My leagues") })),
                ...QUEUES.map((o) => ({ value: `top ${o.value}`, label: t(o.label), group: t("Top players") })),
                ...QUEUES.map((o) => ({ value: `friends ${o.value}`, label: t(o.own), group: t("Friends") })),
              ]}
              variant="ghost"
              size="sm"
              className="-ml-[10px] w-fit"
              buttonClassName="!font-display !text-[14px] !font-bold uppercase tracking-[0.04em] !text-gold-1"
              aria-label={t("Queue")}
            />
            <div className="mt-[2px] flex items-center gap-[8px]">
              <span className="whitespace-nowrap font-display text-[22px] font-bold leading-[28px] text-gold-1">
                {year && split ? t("Ranked {year} - Split {n}", { year, n: split }) : t("Ranked")}
              </span>
              {end && <Help text={t("The season ends on {date}.", { date: new Date(end).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) })} />}
            </div>
            {end && (
              <div className="mt-[4px] flex items-center gap-[6px] text-[12px] text-grey-1">
                <Clock size={14} className="text-gold-2" />
                {timeLeft(end - now)}
              </div>
            )}
          </div>
          {/* Tidier than the client's block (which wraps its labels and drifts the values): two lines,
              labels on the left, values lined up on the right. */}
          <div className="grid shrink-0 grid-cols-[auto_auto_18px] items-center gap-x-[12px] gap-y-[9px] self-center pt-[10px] text-[13px]">
            {decay !== undefined && decay >= 0 && (
              <>
                <span className="font-bold text-gold-1">{t("You decay in:")}</span>
                <span className="text-right font-bold text-gold-2">{decay === 0 ? t("Next update") : t("{n} days", { n: decay })}</span>
                <Help text={t("Play a ranked game in this queue before then, or you start losing LP.")} />
              </>
            )}
            {!friends && apex?.nextApexUpdateMillis && (
              <>
                <span className="font-bold text-gold-1">{t("Next ladder update:")}</span>
                {apex.nextApexUpdateMillis > now ? (
                  <span className="text-right font-bold tabular-nums text-gold-2">{clock(apex.nextApexUpdateMillis - now)}</span>
                ) : (
                  // The time ran out: the client's "Refresh" stands in its place.
                  <button
                    type="button"
                    onClick={() => {
                      void refetchApex();
                      setRound((n) => n + 1);
                    }}
                    className="text-right font-bold text-gold-2 underline underline-offset-2 transition-colors hover:text-gold-1"
                  >
                    {t("Refresh")}
                  </button>
                )}
                <span />
              </>
            )}
          </div>
        </div>

        <div className={`mt-[22px] grid border-b border-grey-3 ${own ? "grid-cols-[1.6fr_1fr_1fr_1fr_1fr]" : friends ? "grid-cols-1" : "grid-cols-3"}`}>
          {friends && <span className="flex h-[32px] items-center pl-[5px] text-[13px] text-grey-1">{t("You and your friends by rank")}</span>}
          {/* The client writes the tier before its divisions. */}
          {own && <span className="flex h-[32px] items-center pl-[5px] font-display text-[14px] font-bold uppercase tracking-[0.06em] text-gold-2">{tierName(mine!.tier)}</span>}
          {(friends ? [] : own ? DIVISIONS : TIERS).map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => (own ? setTab(tr) : setTier(tr as ApexTier))}
              className={`relative flex h-[32px] items-center justify-center gap-[6px] text-[13px] font-bold transition-colors ${(own ? division : tier) === tr ? "text-gold-1" : "text-grey-1 hover:text-gold-1"}`}
            >
              {own ? tr : tierName(tr)}
              {/* Yours, whichever one is open. */}
              {own && tr === mine?.division && <span title={t("Your division")} className="h-[6px] w-[6px] rotate-45 bg-gold-2" />}
              {(own ? division : tier) === tr && (
                <motion.span layoutDependency={0} layoutId={`ranked-tier-rail-${rail}`} className="absolute inset-x-0 -bottom-px h-[2px] bg-gold-2" transition={{ duration: DURATION.size, ease: EASE }} />
              )}
            </button>
          ))}
        </div>

        <div className={`grid h-[38px] shrink-0 ${columns} items-center px-[5px] font-display text-[12px] font-bold uppercase tracking-[0.06em] text-gold-1`}>
          <span>#</span>
          <span className="flex items-center gap-[9px]">
            {t("Players")}
            {/* Ours: finds a player in the whole ladder (with the tag), or among the names on screen. */}
            {!friends && <span className="flex h-[24px] w-[136px] shrink-0 items-center border border-grey-3 bg-hex-black/80 pl-[6px] transition-colors focus-within:border-gold-4">
              {finding ? <Spinner size={11} /> : <Search size={11} className="shrink-0 text-grey-1" />}
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void search()}
                placeholder={t("Name#TAG")}
                aria-label={t("Find a player in the ladder")}
                spellCheck={false}
                className="h-full min-w-0 flex-1 bg-transparent px-[6px] font-body text-[12px] font-normal normal-case tracking-normal text-gold-1 outline-none placeholder:text-grey-2"
              />
            </span>}
            {me && !friends && (own || isApexTier(mine?.tier)) && (
              <button type="button" onClick={() => {
                  if (!own) return void find(() => goTo(me.puuid, me.gameName));
                  if (division === mine?.division) return show(me.puuid, me.gameName);
                  setTab(null);
                }} className="whitespace-nowrap font-body text-[12px] font-bold normal-case tracking-normal text-gold-2 transition-colors hover:text-gold-1">
                {t("Find me")}
              </button>
            )}
          </span>
          <span className={friends ? "" : "text-center"}>{friends ? t("Rank") : own ? t("Victories") : t("W/L")}</span>
          <span className="text-center" title={friends ? t("LP won or lost in the last 7 days. Hexcore notes the ranks once a day, so the first change shows a day later.") : undefined}>{friends ? t("7 days") : t("Points")}</span>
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
          <motion.div key={`${what}-${rows ? "rows" : error ? "error" : "loading"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
              {error ? (
                <div className="py-6">
                  <InlineError message={error} />
                </div>
              ) : !rows ? (
                <div className="flex justify-center py-16">
                  <Spinner />
                </div>
              ) : rows.length === 0 ? (
                <p className="py-16 text-center text-[13px] text-grey-2">{friends ? t("Neither you nor your friends have a rank in this queue yet.") : own ? t("Riot only shows the players of your own division: {tier} {division}.", { tier: tierName(mine!.tier), division: mine!.division! }) : emptyTier(tier, apex?.divisions?.[0], now)}</p>
              ) : (
                visible.map((r, i) => {
                  const name = nameOf(r);
                  const on = r.puuid === selected?.puuid;
                  const rank = rankOf(r);
                  const change = rank && weekChange(history, q, rank, now);
                  return (
                    <Fragment key={r.puuid}>
                    {i === lines.down && <Cutoff label={t("Demotion cutoff")} />}
                    <button
                      type="button"
                      onClick={() => setPicked(r.puuid)}
                      onDoubleClick={() => name && void openProfile({ puuid: r.puuid, riotId: name })}
                      onContextMenu={(e) => (name ? openMenu(e, r, name) : e.preventDefault())}
                      title={name ?? undefined}
                      className={`relative grid h-[32px] w-full ${columns} items-center px-[5px] text-left text-[12.5px] tabular-nums transition-colors ${on ? "text-gold-1" : "text-grey-1 hover:bg-grey-4/60 hover:text-gold-1"}`}
                    >
                      {on && (
                        <motion.span
                          layoutDependency={0} layoutId="ranked-row"
                          className="absolute inset-0 -left-[37px] border-l-[3px] border-gold-2 bg-gradient-to-r from-[#1e3a55] to-[#1e3a55]/60"
                          transition={{ duration: DURATION.size, ease: EASE }}
                        />
                      )}
                      <span className="relative flex items-center gap-[6px]">
                        {r.position}
                        {/* Far jumps are a change of league, not places gained in this one. */}
                        {r.moved !== undefined && Math.abs(r.moved) <= 100 && (
                          <span className={`text-[10px] ${r.moved > 0 ? "text-win" : "text-[#be1e37]"}`}>
                            {r.moved > 0 ? "▲" : "▼"} {Math.abs(r.moved)}
                          </span>
                        )}
                      </span>
                      <span className="relative truncate font-bold">{name ? name.split("#")[0] : <span className="inline-block h-3 w-28 animate-pulse bg-grey-4 align-middle" />}</span>
                      {rank ? (
                        <>
                          <span className="relative flex min-w-0 items-center gap-[6px]">
                            <img src={rankMiniCrestUrl(rank.tier)} alt="" className="h-[18px] w-[18px] shrink-0 object-contain" />
                            <span className="truncate">{`${formatRank(rank.tier, rank.division ?? "")} · ${r.leaguePoints} LP`}</span>
                          </span>
                          <span className={`relative text-center ${!change?.points ? "text-grey-2" : change.points > 0 ? "text-win" : "text-loss"}`} title={change ? t("Since {date}", { date: new Date(change.since).toLocaleDateString(localeTag(), { day: "numeric", month: "long" }) }) : undefined}>
                            {!change ? "–" : change.points > 0 ? `+${change.points}` : change.points}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="relative text-center">{own ? r.wins : `${r.wins}/${r.losses}`}</span>
                          <span className="relative text-center">{r.leaguePoints}</span>
                        </>
                      )}
                    </button>
                    {i === lines.up && <Cutoff label={t("Promotion cutoff")} />}
                    </Fragment>
                  );
                })
              )}
          </motion.div>
        </div>
      </div>
      <ContextMenu at={menu} onClose={closeMenu} />
      <Banner tier={friends ? (rankOf(selected)?.tier ?? (mine?.tier || "IRON")) : own ? mine!.tier : tier} division={friends ? rankOf(selected)?.division : own ? division : undefined} row={selected} name={selected ? nameOf(selected) : null} />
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
