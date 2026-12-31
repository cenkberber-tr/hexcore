// Profile › Overview, laid out like the client's (measured on the client at
// 1280×720; positions are from the top of the page, under the sub-tabs): the
// profile background fills the page, the banner hangs on the left (level, the
// crest with the icon, name, three token slots) and the client's row along the
// bottom: highest rank, Honor, Mastery Score, Trophy, Banner.
//
// The banner, icon, title and tokens open the identity window (identity/IdentityDialog) on their
// own tab, as in the client where the banner opens it. A player found with the search
// in the sub-tab row (ProfileSearch) is shown in the same layout, read-only.
//
// Motion: the banner unrolls from the top, the bottom row rises in one by one,
// the background fades in when it changes.

import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { HoverPopup } from "./HoverPopup";
import { RankedInfoDialog } from "./RankedInfoDialog";
import { RankPopup } from "./RankPopup";
import { SlotTip } from "./SlotTip";
import { CrestArt, useBannerCatalog } from "./identity/art";
import { IdentityDialog, type IdentityTab } from "./identity/IdentityDialog";
import { bannerLevel, tournamentName, trophyTier } from "@/lib/clashArt";
import { HONOR_LOCK, honorEmblem, honorLines, honorShowsLock, type HonorProfile } from "@/lib/honorTexts";
import { usePageActive } from "@/components/PageActive";
import { CopyGlyph } from "@/components/CopyGlyph";
import { PageBackdrop } from "@/components/PageBackdrop";
import { Pip } from "@/components/Pip";
import { copyRiotId } from "./copyRiotId";
import { useIdentityNews } from "./identityNews";
import { PageShownContext } from "@/components/ready";
import { useProfileBackground } from "@/hooks/useProfileBackground";
import { AnimatePresence, motion } from "framer-motion";
import { Pencil, UserSearch } from "lucide-react";
import { RequiresClient } from "@/components/RequiresClient";
import { RoundChampionIcon } from "@/components/league";
import { RiotIdDialog } from "@/components/RiotIdDialog";
import { ClientImg, GameImage, PageHeader } from "@/components/ui";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import {
  championIconUrl,
  lcuAssetUrl,
  rankEmblemUrl,
  skinSplashUrl,
} from "@/lib/assets";
import { openInAnalysis } from "@/lib/links";
import { formatNumber, formatRank, isRanked } from "@/lib/format";
import { useAnimatedSkins } from "@/lib/animatedSkins";
import { useChallengeTexts, useGameData } from "@/lib/gameData";
import { useChampions } from "@/hooks/useGameData";
import { effectiveCrest, parseProfileRegalia } from "@/lib/regalia";
import type { ChallengeSummary, ChatMe, CurrentSummoner, Regalia, SummonerProfile } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { openHonorPanel } from "@/stores/honorPanel";
import { useNav, usePageView } from "@/stores/navigation";
import { localeTag, t, tk } from "@/i18n";

const PROFILES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-profiles/global/default";

const QUEUE_LABEL: Record<string, string> = {
  RANKED_SOLO_5x5: tk("Solo / Duo"),
  RANKED_FLEX_SR: tk("Flex 5v5"),
};

const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
/** The client's mastery crest (levels 1–10, 10 for anything above) and the banner under it, by the level, too. */
const masteryCrestUrl = (level: number) => `${SHARED}/mastery-${Math.max(1, Math.min(10, level))}.png`;
/** The client's mastery level mark, used as a mask. */
const MASTERY_LEVEL_MASK =
  "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/champion-mastery/icon-mastery.svg) center / contain no-repeat";
/** Bronze up to level 4, blue from 5, purple from 10 (getMasteryBannerAsset in rcp-fe-lol-shared-components). */
const masteryBannerUrl = (level: number) => (level < 1 ? `${SHARED}/mastery-banner-0.png` : `${SHARED}/mastery-banner-${level >= 10 ? 3 : level >= 5 ? 2 : 1}.svg`);

/** Opens the identity window on one of its tabs. */
type Customize = (tab: IdentityTab) => void;

interface Mastery {
  championId: number;
  championLevel: number;
  championPoints: number;
  championSeasonMilestone?: number;
  highestGrade?: string;
}

/** One of the player's top eternals, as the client's profile lists them. */
interface EternalSummary {
  championId: number;
  imageUrl: string;
  name: string;
  value: string;
}

/**
 * The client's mastery portrait (legendary-champion-mastery-icon): a 100px box (75 for the
 * two beside it) on its dark default frame, the season banner in a box 54 % down, the
 * portrait masked to a circle at 80 %, the gold ring over it and the level crest from the
 * middle down.
 */
function MasteryIcon({ m, primary }: { m: Mastery; primary?: boolean }) {
  const box = primary ? 100 : 75;
  const level = Math.max(1, Math.min(10, m.championLevel));
  return (
    <span className="relative block shrink-0" style={{ width: box, height: box }}>
      <img src={`${PROFILES}/mastery_default_frame.png`} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
      <img
        src={masteryBannerUrl(m.championLevel)}
        alt=""
        draggable={false}
        className="pointer-events-none absolute left-1/2 top-[54%] h-full w-full -translate-x-1/2"
      />
      <span className="absolute inset-0 [mask:url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-profiles/global/default/mastery_maskcomplete.png)_50%_50%/100%_100%_no-repeat]">
        <ClientImg src={championIconUrl(m.championId)} alt="" draggable={false} className="absolute left-1/2 top-1/2 h-[80%] w-[80%] -translate-x-1/2 -translate-y-1/2" />
      </span>
      <img src={`${PROFILES}/mastery_framecomplete.png`} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
      <span className="pointer-events-none absolute left-1/2 flex -translate-x-1/2 justify-center" style={{ width: primary ? 80 : 60, top: primary ? "50%" : "55%" }}>
        <img
          src={masteryCrestUrl(level)}
          alt=""
          draggable={false}
          className="w-full"
          style={{ marginTop: level <= 4 ? "4%" : level === 10 ? "5%" : 0 }}
        />
      </span>
    </span>
  );
}

/**
 * The client's Mastery Score popup: "Highest Champion Mastery" (the top three, the best in
 * the middle, each with its level and highest grade) and, past a gold divider, "Top Eternals"
 * (the three highest, the best in the middle).
 */
function MasteryPopup({ masteries, puuid }: { masteries: Mastery[]; puuid: string }) {
  const champs = useChampions();
  const eternals = useLcuQuery<EternalSummary[]>(`/lol-statstones/v1/profile-summary/${encodeURIComponent(puuid)}`, { retry: false });
  const top = [...masteries].sort((a, b) => b.championPoints - a.championPoints).slice(0, 3);
  // The client's order: second, best, third.
  const order = [1, 0, 2];
  const name = (id: number) => champs?.get(id)?.name ?? "";
  return (
    <HoverPopup left="calc(50% - 394px)" pointer={394}>
      <div className="flex h-[279px] w-[392px] flex-col items-center px-[6px] pt-[9px]">
        <span className="pb-[3px] pt-[12px] text-center font-display text-[14px] client-caps font-bold leading-[18px] tracking-[0.075em] text-gold-1">
          {t("Highest Champion Mastery")}
        </span>
        {/* Three alike: the level is one line in every language (the client's 110 px beside the middle broke the Turkish one). */}
        <div className="flex h-[240px] w-[380px] justify-center">
          {order.map((i) => {
            const m = top[i];
            if (!m) return <span key={i} className="w-[126px]" />;
            return (
              <div key={m.championId} className="flex h-[250px] w-[126px] flex-col items-center">
                <span className="mb-[30px] mt-[14px] flex h-[120px] items-center">
                  <MasteryIcon m={m} primary={i === 0} />
                </span>
                <span className="client-caps max-w-full truncate font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-gold-1">{name(m.championId)}</span>
                <span className="my-[2px] w-[80%] border-t border-grey-1" />
                <span className="mt-[2px] flex items-center whitespace-nowrap font-body text-[12px] leading-4 tracking-[0.025em] text-grey-1">
                  <span aria-hidden className="-mt-[2px] mr-[3px] h-[12px] w-[12px] shrink-0 bg-grey-1" style={{ mask: MASTERY_LEVEL_MASK, WebkitMask: MASTERY_LEVEL_MASK }} />
                  {t("Mastery Level {n}", { n: m.championLevel })}
                </span>
                {m.highestGrade && (
                  <span className="mt-[1px] whitespace-nowrap font-body text-[12px] leading-4 tracking-[0.025em] text-grey-1">{t("Highest grade: {g}", { g: m.highestGrade })}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <span aria-hidden className="w-[2px] self-stretch bg-[linear-gradient(180deg,rgb(var(--gold-5)/0),20%,rgb(var(--gold-5)),80%,rgb(var(--gold-5)/0))]" />
      <div className="flex h-[279px] w-[392px] flex-col items-center justify-around px-[6px] pt-[6px]">
        <span className="pb-[10px] pt-[8px] text-center font-display text-[14px] client-caps font-bold leading-[18px] tracking-[0.075em] text-gold-1">
          {t("Top Eternals")}
        </span>
        <div className="flex items-center">
          {order.map((i) => {
            const e = eternals.data?.[i];
            if (!e) return <span key={i} className="w-[120px]" />;
            const primary = i === 0;
            return (
              <div key={`${e.championId}-${e.name}`} className="flex w-[120px] flex-col items-center justify-center pb-[10px]">
                <span
                  className="h-[108px] w-[100px] shrink-0 bg-no-repeat"
                  style={{
                    backgroundImage: `url(${lcuAssetUrl(e.imageUrl)})`,
                    backgroundSize: primary ? "contain" : "80px 80px",
                    backgroundPosition: primary ? "50%" : "50% 18px",
                  }}
                />
                <span className="text-center font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{formatNumber(Number(e.value) || 0)}</span>
                <span className="min-h-[50px] px-1 text-center font-body text-[12px] leading-4 tracking-[0.025em] text-grey-1">{e.name}</span>
                <span className="relative h-[30px]">
                  <span className="block h-[6px] w-[88px] bg-[length:contain] bg-no-repeat" style={{ backgroundImage: `url(${PROFILES}/hextech-framing.png)` }} />
                  <RoundChampionIcon id={e.championId} size={30} className="absolute left-[27px] top-[-5px]" />
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </HoverPopup>
  );
}

type RankEntry = { queueType: string; tier: string; division: string };

/** Everything the page shows, for you or for a player found with the search. */
export interface PlayerData {
  mine: boolean;
  summoner: CurrentSummoner;
  iconId: number;
  profile?: SummonerProfile;
  summary?: ChallengeSummary;
  /** Whether they have a title is known (or can't be). */
  titleKnown: boolean;
  crest?: string;
  rank?: RankEntry | null;
  honor?: HonorProfile;
  masteries?: Mastery[];
  bannerId: string;
  /** For the banner that shows it. */
  lastTier?: string;
  trophy?: Trophy;
}

/** The longest a player is waited for before what is there shows. */
const WHOLE_MS = 700;
/** The connection your own profile was shown whole in. */
let ownSeen = -1;
/** Whether `key` has been on for `ms`. */
function useLate(key: string, ms: number): boolean {
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setLate(key), ms);
    return () => window.clearTimeout(id);
  }, [key, ms]);
  return late === key;
}

const CREST_NAME: Record<number, string> = { 0: "none", 1: "prestige", 2: "ranked" };

/** Your own data (puuid null) or another player's, from the client. */
function usePlayer(puuid: string | null): PlayerData | null {
  const mine = puuid === null;
  // Yours are kept: the profile is there at once when it is opened again.
  const own = { keep: mine };
  const me = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const enc = puuid ? encodeURIComponent(puuid) : "";
  const other = useLcuQuery<CurrentSummoner>(mine ? null : `/lol-summoner/v2/summoners/puuid/${enc}`, { retry: false });
  const profile = useLcuQuery<SummonerProfile>(
    mine ? "/lol-summoner/v1/current-summoner/summoner-profile" : `/lol-summoner/v1/summoner-profile?puuid=${enc}`,
    { ...own, refetchOn: ["/lol-summoner/v1/current-summoner"], retry: false },
  );
  const summary = useLcuQuery<ChallengeSummary>(
    mine ? "/lol-challenges/v1/summary-player-data/local-player" : `/lol-challenges/v1/summary-player-data/player/${enc}`,
    { ...own, retry: false, refetchOn: mine ? ["/lol-challenges/v1/summary-player-data/local-player"] : undefined },
  );
  // Followed live: right after sign-in the client reports the default crest for a moment.
  const regalia = useLcuQuery<Regalia>(mine ? "/lol-regalia/v2/current-summoner/regalia" : null, {
    ...own,
    refetchOn: ["/lol-regalia/v2/current-summoner/regalia"],
  });
  const ranked = useLcuQuery<{ highestRankedEntry?: RankEntry | null; highestPreviousSeasonEndTier?: string }>(mine ? null : `/lol-ranked/v1/ranked-stats/${enc}`, { retry: false });
  const honor = useLcuQuery<HonorProfile>(mine ? "/lol-honor-v2/v1/profile" : null, { ...own, retry: false });
  const masteries = useLcuQuery<Mastery[]>(
    mine ? "/lol-champion-mastery/v1/local-player/champion-mastery" : `/lol-champion-mastery/v1/${enc}/champion-mastery`,
    { ...own, retry: false },
  );
  const chat = useLcuQuery<ChatMe & { icon?: number }>(mine ? "/lol-chat/v1/me" : null, { ...own, refetchOn: ["/lol-chat/v1/me"] });
  const summoner = mine ? me.data : other.data;
  const trophy = useLcuQuery<Trophy>(mine ? "/lol-trophies/v1/current-summoner/trophies/profile" : `/lol-trophies/v1/players/${enc}/trophies/profile`, { ...own, retry: false });
  const bannerId = (summary.data as { bannerId?: string } | undefined)?.bannerId || String(parseProfileRegalia(profile.data)?.bannerType ?? 1);
  const mineRanked = useLcuQuery<{ highestPreviousSeasonEndTier?: string }>(mine && bannerId === "2" ? "/lol-ranked/v1/current-ranked-stats" : null, { ...own, retry: false });
  const late = useLate(puuid ?? "", WHOLE_MS);
  const epoch = useConnection((s) => s.epoch);
  if (!summoner) return null;
  // A player comes in whole, not part by part: shown at once, the plain banner and an empty trophy
  // stood there until the real ones came. One answer that takes long holds back no more than that.
  const asked = [profile, summary, masteries, trophy, ...(mine ? [regalia, honor, ...(bannerId === "2" ? [mineRanked] : [])] : [ranked])];
  const whole = !asked.some((q) => q.data === undefined && q.error === null);
  // Yours, once seen, is kept but for what it hasn't got (no trophy): that is no reason to wait again.
  if (!whole && !late && !(mine && ownSeen === epoch)) return null;
  if (mine && whole) ownSeen = epoch;
  return {
    mine,
    summoner,
    iconId: (mine && chat.data?.icon) || summoner.profileIconId,
    profile: profile.data,
    summary: summary.data,
    titleKnown: !!summary.data || !!summary.error,
    crest: mine ? effectiveCrest(regalia.data, profile.data) : CREST_NAME[parseProfileRegalia(profile.data)?.crestType ?? 2],
    rank: mine ? regalia.data?.highestRankedEntry : ranked.data?.highestRankedEntry,
    // Queries switched off keep their last data: only your own honor is known.
    honor: mine ? honor.data : undefined,
    masteries: masteries.data,
    bannerId,
    lastTier: (mine ? mineRanked : ranked).data?.highestPreviousSeasonEndTier,
    trophy: trophy.data,
  };
}

/** The player's match history: your own, or the searched player's in Match History. */
function openMatches(p: PlayerData) {
  useNav.getState().go("profile-matches");
  if (!p.mine) useNav.getState().setView("player", { puuid: p.summoner.puuid, riotId: `${p.summoner.gameName}#${p.summoner.tagLine}` } satisfies SearchedPlayer, false);
}

/** The wings begin this long after the crest is there (the client's rank-crest-intro). */
const WINGS_MS = 400;

/**
 * Every time a profile is opened its ranked crest unfolds anew, as in the client: `visit` counts the
 * openings (a page kept by the caching mode is not mounted again), `unfold` is for the crest of this one.
 */
function useCrestEntrance(): { visit: number; unfold: "wait" | "play" } {
  const active = usePageActive();
  const shown = useContext(PageShownContext);
  const [visit, setVisit] = useState(0);
  const [played, setPlayed] = useState(-1);
  const here = useRef(active);
  useEffect(() => {
    if (here.current && !active) setVisit((v) => v + 1);
    here.current = active;
  }, [active]);
  useEffect(() => {
    if (!active || !shown) return;
    const id = window.setTimeout(() => setPlayed(visit), WINGS_MS);
    return () => window.clearTimeout(id);
  }, [active, shown, visit]);
  return { visit, unfold: played === visit ? "play" : "wait" };
}

/** The icon inside its crest: the client's ranked crest, the level frame, or a plain gold ring. */
function Crest({ iconId, level, borderLevel, crest, tier, division, crystal, mine, onOpen }: { iconId: number; level: number; borderLevel: number; crest?: string; tier?: string; division?: string; crystal?: string; mine: boolean; onOpen: () => void }) {
  const { visit, unfold } = useCrestEntrance();
  return (
    <button
      type="button"
      disabled={!mine}
      data-sound="crest"
      onClick={onOpen}
      title={mine ? t("Change icon") : undefined}
      className="group relative mx-auto flex items-center justify-center"
      style={{ width: 100, height: 100 }}
    >
      <CrestArt key={visit} unfold={unfold} iconId={iconId} level={borderLevel > 0 ? borderLevel : level} crest={crest} tier={tier} division={division} crystal={crystal} />
    </button>
  );
}

/**
 * The client's status icons under the banner (style-profile-summoner-status-icons, 628px
 * below the window's top): the boost mark, which opens the frame and banner settings, and
 * on hover the Boosts box (active XP boosts, or "No active boosts").
 */
function StatusIcons({ mine, onOpen }: { mine: boolean; onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  const { data } = useLcuQuery<{ xpBoostEndDate?: string; xpBoostPerWinCount?: number }>(mine ? "/lol-active-boosts/v1/active-boosts" : null, { keep: true, retry: false });
  const until = data?.xpBoostEndDate ? Date.parse(data.xpBoostEndDate) : 0;
  const days = Math.ceil((until - Date.now()) / 86_400_000);
  const wins = data?.xpBoostPerWinCount ?? 0;
  const lines = [
    ...(days > 0 ? [days === 1 ? t("1 day left.") : t("{n} days left.", { n: days })] : []),
    ...(wins > 0 ? [wins === 1 ? t("1 win left.") : t("{n} wins left.", { n: wins })] : []),
  ];
  if (!mine) return null;
  return (
    <div
      className="absolute flex justify-center"
      style={{ left: BANNER_X, width: BANNER_W, top: 628 - PAGE_TOP }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {/* The client's own boost mark: lit while a boost runs. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={t("Change frame and banner")}
        className="h-[41px] w-[32px] bg-[length:24px] bg-top bg-no-repeat transition-[filter] hover:brightness-150"
        style={{ backgroundImage: `url(${PROFILES}/${lines.length ? "perks_boost" : "perks_boost_disabled"}.png)` }}
      />
      <AnimatePresence>
        {open && (
          <HoverPopup key="boosts" left={(BANNER_W - 170) / 2} pointer={85} gap={14}>
            <span className="flex min-h-[76px] w-[168px] flex-col items-center px-[12px] pb-[15px] pt-[14px] text-center">
              <span className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{t("Boosts")}</span>
              {/* The client's box: what is boosted, then what is left of it. */}
              {lines.length > 0 && <span className="mt-[9px] font-body text-[12px] font-bold leading-4 tracking-[0.025em] text-gold-1">{t("XP Boost")}</span>}
              {(lines.length ? lines : [t("No active boosts")]).map((l) => (
                <span key={l} className={`${lines.length ? "mt-[3px]" : "mt-[11px]"} font-body text-[12px] leading-4 tracking-[0.025em] text-grey-1`}>
                  {l}
                </span>
              ))}
            </span>
          </HoverPopup>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The client's banner column (style-profile-summoner-info): x and size in window pixels. */
const BANNER_X = 35;
const BANNER_W = 196;
const BANNER_H = 592;
/** Where this page starts below the window's top (top bar and sub-tabs). */
const PAGE_TOP = 118;

/**
 * The client's level plate (summoner-xp-radial): its own 20px plate picture, a 13px ring
 * showing the way to the next level, and the level; hovering shows the XP below it.
 */
function LevelPlate({ level, percent, xp, total }: { level: number; percent: number; xp: number; total: number }) {
  const r = 5;
  const c = 2 * Math.PI * r;
  return (
    <div className="group/xp absolute inset-x-0 flex flex-col items-center" style={{ top: 165 - PAGE_TOP }}>
      <div
        className="relative flex h-[20px] min-w-[48px] items-center"
      >
        <span aria-hidden className="absolute inset-0 bg-[length:100%_100%] bg-center bg-no-repeat" style={{ backgroundImage: `url(${PROFILES}/xp-radial-bg.png)` }} />
        <svg width="13" height="13" className="relative ml-[7px] rotate-90" aria-hidden>
          <circle r={r} cx={6.5} cy={6.5} fill="transparent" stroke="#1e2328" strokeWidth="2" />
          <circle
            r={r}
            cx={6.5}
            cy={6.5}
            fill="transparent"
            stroke="rgb(var(--teal-3))"
            strokeWidth="2"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - percent / 100)}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <span className="relative ml-[2px] mr-[5px] flex min-w-[20px] justify-center font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-grey-1">{level}</span>
      </div>
      <span className="pointer-events-none absolute top-[25px] hidden w-full justify-center whitespace-nowrap font-body text-[12px] leading-4 tracking-[0.025em] text-grey-1 group-hover/xp:flex">
        {t("{a} / {b} XP", { a: formatNumber(xp), b: formatNumber(total) })}
      </span>
    </div>
  );
}

/**
 * The client's banner skin (580×1480 art, the banner itself 393px wide from x 93): the challenge
 * summary's `bannerId` picks it, 1 the plain one, 2 the last season's rank, 3 and up an event's.
 */
function BannerArt({ p }: { p: PlayerData }) {
  const { picture } = useBannerCatalog();
  const url = picture(p.bannerId, p.lastTier);
  const unroll = useTransition(0.45);
  const shown = useContext(PageShownContext);
  // The backdrop's slot is given up while another page is open: back here, the banner hangs as it
  // was. It unrolled anew each time, beside a page that was simply there.
  const active = usePageActive();
  const unrolled = useRef(false);
  useEffect(() => {
    if (!active && shown) unrolled.current = true;
  }, [active, shown]);
  // The client's banner (lol-regalia-banner-v2): 196 x 592 from the window's top edge, so it
  // reaches up behind the top bar and the Play button. The art is 580 x 1480 with the banner
  // itself 393 wide from x 93, its tip 1399 down.
  const scale = BANNER_W / 393;
  return (
    <PageBackdrop>
      <motion.div
        initial={unrolled.current ? false : { clipPath: "inset(0 0 100% 0)" }}
        animate={{ clipPath: shown ? "inset(0 0 0% 0)" : "inset(0 0 100% 0)" }}
        transition={unroll}
        // Above the backdrop picture: both are portaled into the same slot and the banner's
        // portal mounts first (a child's effect runs before its parent's), so without a layer
        // of its own the picture, at 80 %, lay over it and the banner looked see-through.
        className="pointer-events-none absolute top-0 z-10"
        // The whole 580 x 1480 art, not just the banner's body: many skins hang ornaments
        // below the tip (down to 1463) and out to the sides (37 to 543).
        style={{ left: BANNER_X - 93 * scale, width: 580 * scale, height: BANNER_H + (1480 - 1399) * scale }}
      >
        {url ? (
          <img
            src={url}
            alt=""
            draggable={false}
            decoding="sync"
            className="absolute left-0 max-w-none"
            style={{ width: 580 * scale, height: 1480 * scale, top: BANNER_H - 1399 * scale }}
          />
        ) : (
          <div className="profile-banner absolute" style={{ left: 93 * scale, width: BANNER_W, top: PAGE_TOP, height: BANNER_H - PAGE_TOP }} />
        )}
      </motion.div>
    </PageBackdrop>
  );
}

function Banner({ p, onCustomize }: { p: PlayerData; onCustomize: Customize }) {
  const { summoner: me, iconId, summary, crest, rank, mine } = p;
  const [renaming, setRenaming] = useState(false);
  const news = useIdentityNews();
  const texts = useChallengeTexts();
  const unroll = useTransition(0.45);
  const appear = useTransition(DURATION.size);
  const shown = useContext(PageShownContext);
  const borderLevel = (summary as (ChallengeSummary & { prestigeCrestBorderLevel?: number }) | undefined)?.prestigeCrestBorderLevel ?? 0;
  const tokens = (summary?.topChallenges ?? []).slice(0, 3).map((c) => ({
    id: c.id ?? 0,
    name: (c.id && texts.challenge(c.id)?.name) || c.name || "",
    icon: c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null,
  }));
  const title = summary?.title && summary.title.itemId !== -1 ? texts.title(summary.title.itemId) || summary.title.name : "";
  const xp = me.xpSinceLastLevel + me.xpUntilNextLevel;
  const copyId = () => copyRiotId(me);
  return (
    // The outer layer unrolls (an animated clip); the banner keeps its own pointed shape inside.
    <motion.div
      initial={{ clipPath: "inset(0 0 100% 0)" }}
      animate={{ clipPath: shown ? "inset(0 0 0% 0)" : "inset(0 0 100% 0)" }}
      transition={unroll}
      className="absolute top-0"
      style={{ left: BANNER_X, width: BANNER_W, height: BANNER_H - PAGE_TOP }}
    >
      <BannerArt p={p} />
      {/* The client opens its customizer from anywhere on the banner; ours on the part pressed. */}
      {mine && <button type="button" onClick={() => onCustomize("banners")} title={t("Change banner")} aria-label={t("Change banner")} className="absolute inset-0" />}
      <LevelPlate level={me.summonerLevel} percent={me.percentCompleteForNextLevel} xp={me.xpSinceLastLevel} total={xp} />
      {/* The client's crest box (100px) sits 235px below the window's top. */}
      <div className="absolute inset-x-0" style={{ top: 235 - PAGE_TOP }}>
        <Crest iconId={iconId} level={me.summonerLevel} borderLevel={borderLevel} crest={crest} tier={rank?.tier} division={rank?.division} crystal={summary?.overallChallengeLevel} mine={mine} onOpen={() => onCustomize("icons")} />
      </div>
      {/* The client's light beside the crest: something new in Customize Your Identity. */}
      {mine && news && <Pip className="left-[125px]" style={{ top: 254 - PAGE_TOP }} />}
      {/* The client's name block (style-profile-summoner-namings): 357 + 10px below the window's
          top; the name in the display font at 16px on a 28px line, the title below it. */}
      <div className="group/name absolute inset-x-0 flex flex-col items-center" style={{ top: 367 - PAGE_TOP }}>
        <div className="relative mb-[4px] flex max-w-[180px] items-center gap-[5px]">
          {/* The name copies the Riot ID, with a copy button next to it as well. */}
          <button
            type="button"
            onClick={copyId}
            title={t("Click to copy")}
            className="truncate font-display text-[16px] font-bold leading-[28px] tracking-[0.025em] text-gold-1 transition-colors hover:text-gold-1"
          >
            {me.gameName}
          </button>
          <button type="button" onClick={copyId} title={t("Copy Riot ID")} aria-label={t("Copy Riot ID")} className="shrink-0 text-grey-1 transition-colors hover:text-gold-1">
            <CopyGlyph />
          </button>
          {mine ? (
            // Not in the client: shown on hover only, so the banner looks the same.
            <button
              type="button"
              onClick={() => setRenaming(true)}
              title={t("Change Riot ID")}
              aria-label={t("Change Riot ID")}
              className="absolute -right-[16px] text-grey-2 opacity-0 transition-[opacity,color] hover:text-gold-1 group-hover/name:opacity-100"
            >
              <Pencil size={11} />
            </button>
          ) : (
            <span className="shrink-0 font-body text-[12px] text-grey-1">#{me.tagLine}</span>
          )}
        </div>
        {title && (
          <button type="button" disabled={!mine} onClick={() => onCustomize("titles")} className="relative top-[2px] max-w-[180px] truncate font-body text-[14px] leading-5 text-grey-1 transition-colors hover:text-gold-1">
            {title}
          </button>
        )}
        {/* Not in the client. It waits until a title is known to be there or not, so it doesn't move. */}
        {p.titleKnown && (
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={appear}
            onClick={() => openInAnalysis(me)}
            title={t("Open in Profile Analysis")}
            className="lol-btn-ghost relative mt-[8px] !h-[20px] min-w-[124px] whitespace-nowrap !gap-[5px] !px-[7px] !text-[10px]"
          >
            <UserSearch size={11} className="shrink-0" />
            {t("Profile Analysis")}
          </motion.button>
        )}
      </div>
      {/* 26px lower than the client's, for the button above. */}
      <button type="button" disabled={!mine} onClick={() => onCustomize("tokens")} title={mine ? t("Change challenge tokens") : undefined} className="absolute left-1/2 top-[340px] flex -translate-x-1/2 gap-[4px]">
        {[0, 1, 2].map((i) => {
          const tok = tokens[i];
          return (
            <span key={i} className="flex h-[46px] w-[46px] items-center justify-center rounded-full border border-grey-3 bg-white/[0.02] transition-colors hover:border-gold-4" title={tok?.name}>
              {tok?.icon && <GameImage src={tok.icon} alt={tok.name} className="h-[34px] w-[34px] object-contain" />}
            </span>
          );
        })}
      </button>
      {mine && <RiotIdDialog open={renaming} current={{ gameName: me.gameName, tagLine: me.tagLine }} onClose={() => setRenaming(false)} onChanged={() => undefined} />}
    </motion.div>
  );
}

function Stat({ index, label, detail, help, children, onClick, popup }: { index: number; label: string; detail?: ReactNode; help?: { title: string; open: () => void }; children: ReactNode; onClick?: () => void; popup?: ReactNode }) {
  const rise = useTransition(DURATION.size, { delay: 0.15 + index * 0.06 });
  const Tag = onClick ? "button" : "div";
  // A popup over the stat (the rank's), opened after a short hover as in the client.
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hover = popup
    ? {
        onMouseEnter: () => {
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setOpen(true), 250);
        },
        onMouseLeave: () => {
          window.clearTimeout(timer.current);
          setOpen(false);
        },
      }
    : {};
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={rise} className="group/stat relative w-[144px]" {...hover}>
      {/* The client's light rising from the bottom of the page under the hovered slot (144×240). */}
      <img
        src={`${PROFILES}/profile_emblem_hover.png`}
        alt=""
        draggable={false}
        className="pointer-events-none absolute -bottom-[34px] left-0 h-[240px] w-[144px] opacity-0 transition-[opacity,clip-path] duration-300 ease-out [clip-path:inset(100%_0_0_0)] group-hover/stat:opacity-100 group-hover/stat:[clip-path:inset(0_0_0_0)]"
      />
      <AnimatePresence>{open && popup}</AnimatePresence>
      <Tag type={onClick ? "button" : undefined} onClick={onClick} className="group flex w-full flex-col items-center text-center">
        <span className="client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-gold-soft transition-colors group-hover:text-gold-1">{label}</span>
        <span className="h-[20px] client-caps font-display text-[10px] font-bold leading-[20px] tracking-[0.075em] text-gold-1">{detail}</span>
        {/* The client's yellow "?" between the label and the art; its text shows on hover. */}
        <span className="mt-[3px] flex h-[24px] items-center justify-center">
          {help && (
            <span
              role="button"
              tabIndex={0}
              title={help.title}
              onClick={(e) => {
                e.stopPropagation();
                help.open();
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                e.stopPropagation();
                help.open();
              }}
              className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-gold-3 font-display text-[13px] font-bold leading-none text-grey-4 transition-colors hover:bg-gold-1"
            >
              ?
            </span>
          )}
        </span>
        <span className="-mt-[5px] flex h-[140px] w-full items-center justify-center">{children}</span>
      </Tag>
    </motion.div>
  );
}

interface EquippedFlag {
  theme?: string;
  level?: number;
  earnedDateIso8601?: string;
}

/** The banner flag the player hangs in the lobby ("equippedBannerFlag": theme and level), as its profile art. */
function useBannerFlag(raw: string | undefined): { flag: string; frame: string | null; name: string; level: string; earned: string | null } | null {
  const { data } = useGameData<{ BannerFlags: { level: number; theme: string; inventoryIcon: string }[]; BannerFrames: { level: number; inventoryIcon: string }[] }>(raw ? "summoner-banners.json" : null);
  let eq: EquippedFlag | null = null;
  try {
    eq = raw ? (JSON.parse(raw) as EquippedFlag) : null;
  } catch {
    eq = null;
  }
  if (!eq?.theme) return null;
  const f = data?.BannerFlags.find((b) => b.theme === eq!.theme && b.level === eq!.level) ?? data?.BannerFlags.find((b) => b.theme === eq!.theme);
  const flag = lcuAssetUrl(f?.inventoryIcon);
  // Every banner hangs from the first frame on the profile.
  const earned = Date.parse(eq.earnedDateIso8601 ?? "");
  return flag
    ? {
        flag,
        frame: lcuAssetUrl(data?.BannerFrames.find((b) => b.level === 1)?.inventoryIcon),
        name: tournamentName(eq.theme),
        level: bannerLevel(eq.theme, eq.level ?? 0),
        earned: Number.isNaN(earned) ? null : new Date(earned).toLocaleDateString(localeTag()),
      }
    : null;
}

interface Trophy {
  theme: string;
  tier: number;
  bracket: number;
}

/** The Clash trophy on the player's profile, as the client draws it: the cup on its tier's pedestal. */
function useTrophy(p: PlayerData): { cup: string | null; pedestal: string | null; name: string; detail: string[] } | null {
  const won = p.trophy?.theme ? p.trophy : null;
  const { data: art } = useGameData<{ Trophies: { theme: string; bracket: number; profileIcon: string }[]; TrophyPedestals: { tier: number; profileIcon: string }[] }>(won ? "summoner-trophies.json" : null);
  if (!won || !art) return null;
  const cups = art.Trophies.filter((x) => x.theme.toLowerCase() === won.theme.toLowerCase());
  return {
    cup: lcuAssetUrl((cups.find((x) => x.bracket === won.bracket) ?? cups[0] ?? art.Trophies.find((x) => x.theme === "Base"))?.profileIcon),
    pedestal: lcuAssetUrl(art.TrophyPedestals.find((x) => x.tier === won.tier)?.profileIcon),
    name: tournamentName(won.theme),
    detail: [trophyTier(won.tier), t("{n}-team bracket", { n: won.bracket })],
  };
}

function BottomRow({ p, onCustomize }: { p: PlayerData; onCustomize: Customize }) {
  const { honor, masteries, rank, mine } = p;
  // The client's Mastery Score is the sum of all champion mastery levels.
  const score = masteries?.reduce((n, m) => n + m.championLevel, 0);
  const top = masteries?.reduce<Mastery | null>((a, m) => (!a || m.championPoints > a.championPoints ? m : a), null);
  const ranked = isRanked(rank?.tier);
  const flag = useBannerFlag(p.profile?.equippedBannerFlag);
  const trophy = useTrophy(p);
  const [about, setAbout] = useState(false);
  return (
    <div className="absolute left-[301px] top-[371px] flex">
      <Stat
        index={0}
        label={ranked ? t(QUEUE_LABEL[rank!.queueType] ?? "Ranked") : t("Solo/Duo")}
        detail={ranked ? formatRank(rank!.tier, rank!.division) : t("Unranked")}
        // The client's "?" too shows once Ranked opens to you.
        help={mine && p.summoner.summonerLevel >= 30 ? { title: t("What is Ranked?"), open: () => setAbout(true) } : undefined}
        onClick={() => openMatches(p)}
        popup={<RankPopup key="rank" puuid={mine ? null : p.summoner.puuid} />}
      >
        {ranked ? (
          // The emblem is a 1280×720 image with the crest (308px wide) in the middle: drawn at 43 %
          // so the crest is the client's 132px.
          <img src={rankEmblemUrl(rank!.tier)} alt="" draggable={false} className="pointer-events-none relative top-[3px] h-[312px] w-[554px] max-w-none shrink-0 object-contain" />
        ) : (
          <img src="https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/unranked.png" alt="" draggable={false} className="relative -top-[3px] h-[136px] w-[136px] max-w-none" />
        )}
      </Stat>
      <Stat
        index={1}
        label={t("Honor")}
        detail={honor ? t("Level {n}", { n: honor.honorLevel }) : undefined}
        help={honor ? { title: t("What is Honor?"), open: openHonorPanel } : undefined}
        onClick={honor ? openHonorPanel : undefined}
        popup={honor || !mine ? <SlotTip key="honor" title={t("Honor")} lines={honor ? honorLines(honor) : [t("Other players' Honor levels are not shown.")]} /> : undefined}
      >
        {honor && honorShowsLock(honor) && <img src={HONOR_LOCK} alt="" draggable={false} className="pointer-events-none absolute left-[54px] top-[2px] z-10 h-[36px] w-[36px]" />}
        <img src={honor ? honorEmblem(honor) : `${PROFILES}/honor_empty.png`} alt="" draggable={false} className={honor ? "relative -left-[2px] -top-[4px] h-[138px] w-[138px] max-w-none" : "relative -top-[10px] h-[144px] w-[144px] max-w-none"} />
      </Stat>
      <Stat
        index={2}
        label={t("Mastery Score")}
        detail={<span className="relative top-[3px] font-display text-[24px] font-bold leading-none tracking-[0.05em] text-gold-1">{score ?? "—"}</span>}
        onClick={mine ? () => useNav.getState().go("collection") : undefined}
        popup={masteries?.length ? <MasteryPopup key="mastery" masteries={masteries} puuid={p.summoner.puuid} /> : undefined}
      >
        {top && <span className="relative -top-[28px]"><MasteryIcon m={top} primary /></span>}
      </Stat>
      <Stat
        index={3}
        label={t("Trophy")}
        detail={trophy?.name}
        popup={<SlotTip key="trophy" title={trophy?.name ?? t("Trophy")} lines={trophy?.detail ?? [t("Trophies go to players who win one or more brackets in Clash.")]} />}
      >
        {trophy ? (
          // The client's sizes: the cup 126px high, its 70px pedestal 99px down.
          <span className="relative h-full w-full">
            {trophy.pedestal && <img src={trophy.pedestal} alt="" draggable={false} className="absolute left-1/2 top-[99px] w-[70px] -translate-x-1/2" />}
            {trophy.cup && <img src={trophy.cup} alt="" draggable={false} className="absolute left-1/2 top-[5px] h-[126px] max-w-none -translate-x-1/2" />}
          </span>
        ) : (
          <img src={`${PROFILES}/trophy_empty.png`} alt="" draggable={false} className="relative -top-[3px] h-[144px] w-[144px] max-w-none" />
        )}
      </Stat>
      <Stat
        index={4}
        label={t("Banner")}
        detail={flag?.name}
        onClick={mine ? () => onCustomize("banners") : undefined}
        popup={
          <SlotTip
            key="banner"
            shift={-30}
            title={flag?.name ?? t("Clash Banner")}
            lines={
              flag
                ? [[flag.level, flag.earned].filter(Boolean).join(" · "), ...(mine ? [t("Click to change your Clash banner.")] : [])].filter(Boolean)
                : [t("Banners are earned by playing in Clash.")]
            }
          />
        }
      >
        {flag ? (
          // The client's sizes: the flag 60px wide, 30px down, under a 90px frame 13px down.
          <span className="relative h-full w-full">
            <img src={flag.flag} alt="" draggable={false} className="absolute left-1/2 top-[30px] w-[60px] -translate-x-1/2" />
            {flag.frame && <img src={flag.frame} alt="" draggable={false} className="absolute left-1/2 top-[13px] w-[90px] -translate-x-1/2" />}
          </span>
        ) : (
          <img src={`${PROFILES}/banner_empty.png`} alt="" draggable={false} className="relative -top-[5px] h-[144px] w-[144px] max-w-none" />
        )}
      </Stat>
      <RankedInfoDialog open={about} onClose={() => setAbout(false)} />
    </div>
  );
}

function Overview() {
  const searched = usePageView<SearchedPlayer>("player");
  const p = usePlayer(searched?.puuid ?? null);
  const fade = useTransition(DURATION.size);
  // No background chosen: the client shows the highest-mastery champion.
  const bgSkin = useProfileBackground(searched?.puuid ?? null, p?.profile?.backgroundSkinId, !!p?.profile);
  // Skins with an animated splash play it over the still, as the client does; with Reduce
  // motion the still stays. The still shows until the video draws, then gives way to it.
  const reduceMotion = useReduceMotion();
  const moving = useAnimatedSkins(!!bgSkin).get(bgSkin ?? 0);
  const bg = bgSkin ? (moving?.splash ?? skinSplashUrl(bgSkin)) : null;
  const bgVideo = (!reduceMotion && moving?.video) || null;
  const [customizing, setCustomizing] = useState<IdentityTab | null>(null);
  const closeIdentity = useCallback(() => setCustomizing(null), []);
  const [videoDrawn, setVideoDrawn] = useState<string | null>(null);
  // Left and come back to, the video starts over: the still stands in until it draws again, or the
  // backdrop was black for that long.
  const active = usePageActive();
  if (!active && videoDrawn) setVideoDrawn(null);
  const shown = useContext(PageShownContext);
  const backdropClass =
    "absolute left-0 top-0 h-auto min-h-full w-auto min-w-full max-w-none object-cover [mask:url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-profiles/global/default/profile-backdrop-mask.png)_50%_50%/100%_100%_no-repeat]";

  return (
    // Full bleed: undo the page padding and fill the area under the sub-tabs.
    <div className="relative -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[560px] overflow-hidden">
      {/* Drawn behind the sub-tabs too, as in the client. */}
      <PageBackdrop>
      {/* The client draws the backdrop on plain black (measured), which is what darkens its edges:
          the shell's smoke must not show through the picture's 20 % and the mask's fade. */}
      <div className="absolute inset-0 bg-black" />
      <AnimatePresence initial={false}>
        {bg && (
          <motion.img
            key={bg}
            src={bg}
            alt=""
            draggable={false}
            decoding="sync"
            initial={{ opacity: 0 }}
            // 80 % as in the client (here, not as a class: the animated opacity would override it).
            animate={{ opacity: !shown || (bgVideo && videoDrawn === bgVideo) ? 0 : 0.8 }}
            exit={{ opacity: 0 }}
            transition={{ ...fade, ease: EASE }}
            // The client's profile backdrop (measured against it): the centred splash at its
            // natural 1280x720 from the window's top-left corner, behind the top bar, at 80 %,
            // faded by its mask (1056x720, the page column). Larger windows grow it to cover.
            className={backdropClass}
          />
        )}
        {/* Behind the top bar the client's see-through picture has its own blurred copy on it, and the two
            add up: some 1.8 times as light as under it (measured). So its strip is drawn twice here. */}
        {bg && (
          <motion.img
            key={`${bg}|bar`}
            src={bg}
            alt=""
            draggable={false}
            decoding="sync"
            initial={{ opacity: 0 }}
            animate={{ opacity: !shown || (bgVideo && videoDrawn === bgVideo) ? 0 : 0.8 }}
            exit={{ opacity: 0 }}
            transition={{ ...fade, ease: EASE }}
            className={`${backdropClass} blur-[10px] [clip-path:inset(0_0_calc(100%-80px)_0)]`}
          />
        )}
        {bgVideo && (
          <motion.video
            key={bgVideo}
            src={bgVideo}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            onPlaying={() => setVideoDrawn(bgVideo)}
            initial={{ opacity: 0 }}
            animate={{ opacity: shown && videoDrawn === bgVideo ? 0.8 : 0 }}
            exit={{ opacity: 0 }}
            transition={{ ...fade, ease: EASE }}
            className={backdropClass}
          />
        )}
      </AnimatePresence>
      </PageBackdrop>
      {p && (
        // Keyed by player: switching to another player plays the entrance again.
        <div key={p.summoner.puuid} className="absolute inset-0">
          <Banner p={p} onCustomize={setCustomizing} />
          <StatusIcons mine={p.mine} onOpen={() => setCustomizing("borders")} />
          <BottomRow p={p} onCustomize={setCustomizing} />
          {p.mine && <IdentityDialog tab={customizing} onClose={closeIdentity} />}
        </div>
      )}
    </div>
  );
}

/** The player the search opened, kept in the page's view (Back returns to the previous one). */
export interface SearchedPlayer {
  puuid: string;
  riotId: string;
}

export default function ProfileOverview() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Overview")} subtitle={t("Your profile, as the client shows it.")} />}>
      <Overview />
    </RequiresClient>
  );
}
