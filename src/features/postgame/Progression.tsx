// The end-of-game screen's Progression tab, in the client's sizes: the rank, the season pass, the
// summoner level and champion mastery as rings that fill with what the game gave, then the five
// challenges that moved most. The counter over the cards opens the window with all of them.
//
// Motion: the rings fill and the cards rise one after another.

import { ArtBack } from "@/components/ArtBack";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { animate, motion } from "framer-motion";
import { Modal } from "@/components/Modal";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl, lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import type { LpChange as Change } from "@/lib/lpChange";
import type { PostGame } from "@/lib/postGame";
import {
  challengeCards,
  challengeGain,
  challengeGroups,
  challengeIcon,
  gameChallenges,
  levelShare,
  masteryRing,
  milestoneGrades,
  passRing,
  showsTotal,
  upgraded,
  xpRing,
  type GameChallenge,
  type MasteryUpdate,
  type PassBanner,
  type Ring,
  type XpBlock,
} from "@/lib/progression";
import type { SampleProgress } from "@/stores/postGame";
import { t } from "@/i18n";
import { ChallengeTip, PointsCorner } from "./ChallengeTip";
import { LpChange } from "./LpChange";
import { PG } from "./art";

const CDRAGON = "https://raw.communitydragon.org/latest/plugins";
const SHARED = `${CDRAGON}/rcp-fe-lol-shared-components/global/default`;
const NEW_LEVEL_FILM = `${CDRAGON}/rcp-fe-lol-static-assets/global/default/videos/challenges/challenge-card-new-indicator.webm`;
const PASS_XP_ICON = `${PG}/bxp-flat-blue.png`;
const art = (name: string) => challengeArtUrl(`challenges-shared/${name}`);
const GLOW = "font-display font-bold text-[#b2d9db] [text-shadow:0_0_24px_#b2d9db]";

// ---------------------------------------------------------------------------
// Rings

/** Shows `el` only between two points of a 270° ring (0 to 1), from the lower left clockwise. */
function cutRing(el: HTMLElement | null, a: number, b: number) {
  if (!el) return;
  const mask = `conic-gradient(from 225deg, transparent ${a * 270}deg, #000 0 ${b * 270}deg, transparent 0)`;
  el.style.setProperty("mask-image", mask);
  el.style.setProperty("-webkit-mask-image", mask);
}

/** What was there in blue, what the game added lit up. */
function Arc({ ring }: { ring: Ring }) {
  const old = useRef<HTMLSpanElement>(null);
  const added = useRef<HTMLSpanElement>(null);
  const from = ring.from / 100;
  const to = ring.to / 100;
  useEffect(() => {
    cutRing(old.current, 0, from);
    cutRing(added.current, from, from);
    const run = animate(from, to, { duration: 1.2, delay: 0.5, ease: EASE, onUpdate: (v) => cutRing(added.current, from, v) });
    return () => run.stop();
  }, [from, to]);
  const layer = "absolute inset-0 bg-contain bg-no-repeat";
  return (
    <span aria-hidden className="pointer-events-none absolute inset-[-6%]">
      <span className={layer} style={{ backgroundImage: `url(${PG}/radial-background-lcm.svg)` }} />
      <span ref={old} className={layer} style={{ backgroundImage: `url(${PG}/radial-current-lcm.png)` }} />
      <span ref={added} className={layer} style={{ backgroundImage: `url(${PG}/radial-new-lcm.svg)` }} />
    </span>
  );
}

function Plate({ children }: { children: ReactNode }) {
  return (
    <span
      className="absolute bottom-[-5px] left-1/2 isolate flex h-[18px] w-[40px] -translate-x-1/2 items-center justify-center font-display text-[12px] font-bold tabular-nums tracking-[0.05em] text-gold-soft"
    >
      <ArtBack src={`${PG}/generic-progression-plate.png`} className="bg-[length:100%_100%]" />
      {children}
    </span>
  );
}

function TipLines({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-[120px] max-w-[230px] px-[16px] py-[12px]">
      <div className="mb-[3px] font-display text-[12px] font-bold tracking-[0.05em] text-gold-1">{title}</div>
      {children}
    </div>
  );
}

function Pass({ ring, reward, small }: { ring: NonNullable<ReturnType<typeof passRing>>; reward?: { name?: string; thumbIconPath?: string; state?: string }; small: boolean }) {
  const locked = reward?.state === "PREMIUM";
  const size = small ? 90 : 138;
  const inner = small ? 80 : 124;
  return (
    <div className={`flex shrink-0 flex-col items-center ${small ? "w-[110px]" : "w-[218px]"}`}>
      <HoverTip
        side="right"
        className={`relative flex items-center justify-center ${small ? "mt-[40px]" : ""}`}
        tip={
          <TipLines title={t("Battle Pass level {n}", { n: ring.level })}>
            {ring.xp}/{ring.next}
            {reward?.name && <div className="mt-[4px] text-gold-1">{t("Next reward: {name}", { name: reward.name })}</div>}
            {locked && <div>{t("The next reward needs the Battle Pass upgrade.")}</div>}
          </TipLines>
        }
      >
        <span className="block" style={{ width: size, height: size }}>
          <Arc ring={ring} />
        </span>
        <span className="absolute" style={{ width: inner, height: inner }}>
          <span className="absolute inset-0 overflow-hidden rounded-full bg-hex-black/60">
            <GameImage src={lcuAssetUrl(reward?.thumbIconPath)} alt="" className={`h-full w-full object-contain ${locked ? "opacity-40" : ""}`} />
          </span>
          <span aria-hidden className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${PG}/pass-reward-frame.svg)` }} />
          {locked && <img src={`${PG}/pass-locked-icon.svg`} alt="" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ width: small ? 50 : 60 }} />}
          <Plate>{ring.level}</Plate>
        </span>
      </HoverTip>
      <HoverTip side="bottom" className="flex flex-col items-center pt-[12px]" tip={<TipLines title={t("Battle Pass XP")}>{t("1.5 per minute in game, plus the objectives completed")}</TipLines>}>
        {ring.levelUp ? (
          <>
            <span className={`${GLOW} whitespace-nowrap text-center tracking-[0.05em] ${small ? "text-[16px] leading-[20px]" : "mt-[3px] text-[24px] leading-[26px]"}`}>{t("Level Up")}</span>
            <span className="mt-[2px] flex items-center gap-[3px] font-display text-[12px] font-bold tabular-nums tracking-[0.05em] text-grey-1">
              + <img src={PASS_XP_ICON} alt="" className="h-[16px] w-[16px]" /> {ring.gained}
            </span>
          </>
        ) : (
          <span className={`${GLOW} flex items-center gap-[4px] tabular-nums tracking-[0.05em] ${small ? "text-[18px]" : "text-[24px]"}`}>
            + <img src={PASS_XP_ICON} alt="" className={small ? "h-[20px] w-[20px]" : "h-[24px] w-[24px]"} /> {ring.gained}
          </span>
        )}
      </HoverTip>
    </div>
  );
}

function xpSources(b: XpBlock): [string, number][] {
  const extra = (b.boostXpEarned ?? 0) + (b.globalBoostXpEarned ?? 0) + (b.loyaltyBoostXpEarned ?? 0) + (b.xbgpBoostXpEarned ?? 0) + (b.missionsXpEarned ?? 0);
  const rows: [string, number][] = [
    [t("Base XP"), Math.max(0, (b.experienceEarned ?? 0) - extra)],
    [t("XP boost"), b.boostXpEarned ?? 0],
    [t("Event boost"), b.globalBoostXpEarned ?? 0],
    [t("Loyalty boost"), b.loyaltyBoostXpEarned ?? 0],
    [t("Game Pass boost"), b.xbgpBoostXpEarned ?? 0],
    [t("Missions XP"), b.missionsXpEarned ?? 0],
  ];
  return rows.filter(([, n]) => n > 0);
}

function Xp({ xp, ring, icon }: { xp: XpBlock; ring: Ring; icon?: number }) {
  return (
    <div className="flex w-[110px] shrink-0 flex-col items-center">
      <HoverTip
        side="right"
        className="relative mt-[40px] flex h-[90px] w-[90px] items-center justify-center"
        tip={
          <TipLines title={t("Summoner level {n}", { n: xp.currentLevel ?? 0 })}>
            <div>{t("{a} / {b} XP", { a: formatNumber(xp.experienceTotal ?? 0), b: formatNumber(xp.nextLevelXp ?? 0) })}</div>
            {xpSources(xp).map(([label, n]) => (
              <div key={label} className="flex justify-between gap-[24px]">
                <span>{label}</span>
                <span className="tabular-nums text-gold-1">+{formatNumber(n)}</span>
              </div>
            ))}
          </TipLines>
        }
      >
        <Arc ring={ring} />
        <span className="relative h-[80px] w-[80px]">
          <GameImage src={icon ? profileIconUrl(icon) : null} alt="" className="h-full w-full rounded-full bg-hex-black" />
          <span aria-hidden className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${PG}/pass-reward-frame.svg)` }} />
          <Plate>{xp.currentLevel}</Plate>
        </span>
      </HoverTip>
      {ring.levelUp && <span className={`${GLOW} mt-[12px] whitespace-nowrap text-[16px] leading-[20px] tracking-[0.05em]`}>{t("Level Up")}</span>}
      <span className={`whitespace-nowrap font-display font-bold tabular-nums tracking-[0.05em] ${ring.levelUp ? "mt-[2px] text-[12px] text-grey-1" : `${GLOW} mt-[12px] text-[18px]`}`}>
        {t("+{n} XP", { n: xp.experienceEarned ?? 0 })}
      </span>
    </div>
  );
}

/** The crest's width in the ring, by level, as the client scales it. */
const crestWidth = (level: number) => (level <= 3 ? 100 : level <= 5 ? 88 : level <= 7 ? 83 : 80);

function Mastery({ m, small }: { m: MasteryUpdate; small: boolean }) {
  const ring = masteryRing(m);
  const size = small ? 90 : 139;
  const marks = m.markRequiredForNextLevel ?? 0;
  return (
    <div className={`flex shrink-0 flex-col items-center ${small ? "w-[110px]" : "w-[160px]"}`}>
      <div className={`relative ${small ? "mt-[40px]" : ""}`} style={{ width: size, height: size }}>
        <Arc ring={ring} />
        <img
          src={`${SHARED}/mastery-${Math.max(1, Math.min(10, m.championLevel))}.png`}
          alt=""
          className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2"
          style={{ width: `${crestWidth(m.championLevel)}%` }}
        />
        {m.playerGrade && <span className={`${GLOW} absolute inset-x-0 text-center ${small ? "top-[5px] text-[16px] leading-[20px]" : "top-[11px] text-[30px] leading-[34px]"}`}>{m.playerGrade}</span>}
        {marks > 0 && (
          <span className={`absolute inset-x-0 flex justify-center ${small ? "top-[72px]" : "top-[114px]"}`}>
            {Array.from({ length: marks }, (_, i) => (
              <img key={i} src={challengeArtUrl(`champion-mastery/mastery-mark${i < (m.tokensEarned ?? 0) ? "" : "-empty"}.png`)} alt="" className={small ? "h-[20px] w-[20px]" : "h-[28px] w-[28px]"} />
            ))}
          </span>
        )}
      </div>
      <span className="mt-[3px] flex h-[14px] gap-[1px]">
        {milestoneGrades(m).map((g, i) => (
          <span key={i} className="relative block h-[14px] w-[14px] bg-contain" style={{ backgroundImage: `url(${SHARED}/grade-${"sab".includes(g.letter.toLowerCase()) ? g.letter.toLowerCase() : "c"}.svg)` }}>
            {g.done && <span className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${SHARED}/completed-grade-overlay.svg)` }} />}
          </span>
        ))}
      </span>
      {m.championLevelUp && <span className={`${GLOW} mt-[6px] whitespace-nowrap text-[16px] leading-[20px] tracking-[0.05em]`}>{t("Level Up")}</span>}
      <span className={`whitespace-nowrap tabular-nums tracking-[0.05em] ${m.championLevelUp ? "font-display text-[12px] font-bold leading-[18px] text-grey-1" : `${GLOW} mt-[11px] text-[18px] leading-[22px]`}`}>
        {t("+{n} MP", { n: m.championPointsGained })}
      </span>
      <span className="w-[86px] text-center font-display text-[12px] font-bold leading-[16px] tracking-[0.05em] text-grey-1">{t("Mastery Level {n}", { n: m.championLevel })}</span>
      {m.championSeasonMilestoneUp && (
        <span className="mt-[4px] flex items-center gap-[6px] whitespace-nowrap text-[12px] leading-[16px] text-grey-1">
          <img src={challengeArtUrl("champion-mastery/mastery-mark.png")} alt="" className="h-[20px] w-[20px]" /> {t("Mark Earned")}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Challenges

/** A token's own ring: how far it is to its next level. */
function CardRing({ c }: { c: GameChallenge }) {
  const fill = useRef<HTMLSpanElement>(null);
  const share = levelShare(c);
  const before = upgraded(c) ? 0 : levelShare(c, c.previousValue);
  useEffect(() => {
    cutRing(fill.current, 0, before);
    const run = animate(before, share, { duration: 0.9, delay: 0.7, ease: EASE, onUpdate: (v) => cutRing(fill.current, 0, v) });
    return () => run.stop();
  }, [before, share]);
  return (
    <>
      <span aria-hidden className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("radial-bg-outlined.png")})` }} />
      <span ref={fill} aria-hidden className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("radial-fill-outlined.png")})` }} />
    </>
  );
}

const CARD_CUT = "polygon(29% 0,100% 0,100% 100%,0 100%,0 21%)";

function Card({ c, index }: { c: GameChallenge | undefined; index: number }) {
  const rise = useTransition(DURATION.size, { delay: 0.15 + index * 0.07 });
  const still = useReduceMotion();
  const enter = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: rise };
  if (!c) {
    return (
      <motion.div {...enter} className="flex h-[216px] w-[185px] justify-center border border-grey-3 bg-hex-black/45">
        <img src={art("challenge-card-empty.png")} alt="" className="mt-[40px] h-[71px] w-[71px]" />
      </motion.div>
    );
  }
  const icon = challengeIcon(c);
  const up = upgraded(c);
  const layer = "pointer-events-none absolute inset-0 bg-[length:100%_100%]";
  return (
    <motion.div {...enter}>
      <HoverTip side="right" className="group relative block h-[216px] w-[185px] transition-[filter] duration-150 hover:brightness-125" tip={<ChallengeTip challenge={c} />}>
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,#1a1c21,#090c14)]" style={{ clipPath: CARD_CUT }} />
        <span aria-hidden className={layer} style={{ clipPath: CARD_CUT, backgroundImage: `url(${art(`challenge-card-background-${c.currentLevel.toLowerCase()}.png`)})` }} />
        <span aria-hidden className={layer} style={{ backgroundImage: `url(${art("challenge-card-border.png")})` }} />
        <span aria-hidden className={`${layer} opacity-0 transition-opacity duration-150 group-hover:opacity-100`} style={{ backgroundImage: `url(${art("challenge-card-border-hover.png")})` }} />
        {up && !still && <video src={NEW_LEVEL_FILM} autoPlay muted playsInline className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2" />}
        <PointsCorner c={c} />
        <span className="absolute inset-x-0 top-[12px] flex flex-col items-center">
          <span className="relative flex h-[96px] w-[96px] items-center justify-center">
            {!c.isApex && c.nextLevel && <CardRing c={c} />}
            <GameImage src={icon ? lcuAssetUrl(icon) : null} alt="" className={`relative h-[80px] w-[80px] object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.65)] ${c.currentLevel === "NONE" ? "opacity-30" : ""}`} />
          </span>
          <span className={`${GLOW} mb-[4px] text-[18px] leading-[24px] tracking-[0.05em]`}>{challengeGain(c)}</span>
          <span className="line-clamp-2 w-[165px] text-center text-[14px] font-medium leading-[17px] tracking-[0.025em] text-[#ccc4b3] transition-colors duration-150 group-hover:text-gold-1">{c.name}</span>
          {showsTotal(c) && <span className="text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{c.currentValue}</span>}
          {up && !c.isApex && <span className="mt-[2px] font-display text-[12px] font-bold leading-[18px] tracking-[0.05em] text-[#b2d9db]">{t("Upgraded")}</span>}
        </span>
      </HoverTip>
    </motion.div>
  );
}

function Pill({ icon, size, count, onClick, tip, label }: { icon: string; size: number; count: number; onClick: () => void; tip: ReactNode; label: string }) {
  const off = count === 0;
  const mask = `url(${PG}/${icon}.svg) center / contain no-repeat`;
  const face = (
    <button
      type="button"
      disabled={off}
      onClick={onClick}
      aria-label={`${label}: ${count}`}
      className={`flex h-[25px] items-center gap-[5px] rounded-full border px-[13px] text-[12px] font-bold tabular-nums tracking-[0.025em] transition-opacity duration-150 ${
        off ? "cursor-default border-grey-2 bg-grey-4 text-grey-2 opacity-80" : "border-transparent text-gold-1 opacity-90 hover:opacity-100"
      }`}
      style={off ? undefined : { background: "linear-gradient(#1e2328,#1e2328) padding-box, linear-gradient(180deg,rgb(var(--gold-1)),rgb(var(--gold-3))) border-box" }}
    >
      <span aria-hidden className={`block ${off ? "bg-grey-2" : "bg-grey-1"}`} style={{ width: size, height: size, mask, WebkitMask: mask }} />
      {count}
    </button>
  );
  return off ? face : <HoverTip tip={tip}>{face}</HoverTip>;
}

/** The counter's hover card: how many of each, and that it opens. */
function Counts({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <div className="w-[190px] p-[12px]">
      <div className="uppercase font-display text-[12px] font-bold tracking-[0.05em] text-gold-1">{title}</div>
      {rows
        .filter(([, n]) => n > 0)
        .map(([label, n]) => (
          <div key={label} className="mt-[4px] flex justify-between">
            <span>{label}</span>
            <span className="tabular-nums text-gold-1">{n}</span>
          </div>
        ))}
      <div className="mt-[8px] border-t border-grey-3 pt-[6px] italic text-grey-2">{t("Click for details")}</div>
    </div>
  );
}

const GroupTitle = ({ children }: { children: ReactNode }) => <h4 className="flex h-[41px] items-center font-display text-[14px] font-bold tracking-[0.05em] text-grey-1">{children}</h4>;

function Group({ title, list }: { title: string; list: GameChallenge[] }) {
  if (!list.length) return null;
  return (
    <section className="mb-[8px]">
      <GroupTitle>{title}</GroupTitle>
      <div className="flex flex-wrap">
        {list.map((c) => {
          const icon = challengeIcon(c);
          return (
            <HoverTip key={c.id} side="right" className="flex h-[92px] w-[72px] flex-col items-center transition-[filter] duration-150 hover:brightness-125" tip={<ChallengeTip challenge={c} />}>
              <GameImage src={icon ? lcuAssetUrl(icon) : null} alt={c.name} className="h-[64px] w-[64px] object-contain" />
              <span className="mt-[4px] text-[12px] tabular-nums leading-[16px] tracking-[0.025em] text-grey-1">{challengeGain(c, formatNumber)}</span>
            </HoverTip>
          );
        })}
      </div>
    </section>
  );
}

/** The client's window over this screen: title, rule, X, and a list that scrolls. */
function ListModal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal open={open} onClose={onClose} label={title} className="h-[404px] w-[554px]">
      <div className="flex h-full flex-col bg-hex-black px-[16px] pt-[16px]">
        <div className="flex h-[40px] shrink-0 items-start justify-between border-b border-grey-4">
          <h3 className="uppercase font-display text-[18px] font-bold leading-[24px] tracking-[0.05em] text-[#ccc4b3]">{title}</h3>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="group relative h-[20px] w-[20px]">
            <span className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${challengeArtUrl("x.png")})` }} />
            <span className="absolute inset-0 bg-contain opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ backgroundImage: `url(${challengeArtUrl("x_hover.png")})` }} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{children}</div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Eternals (/lol-statstones/v1/eog-notifications/{game})

interface EternalNote {
  statstoneId?: string;
  statstoneName?: string;
  name?: string;
  imageUrl?: string;
  level?: string | number;
  personalBest?: string;
}
interface EternalNotes {
  selfStatstoneProgress?: EternalNote[];
  selfPersonalBests?: EternalNote[];
  selfMilestoneProgress?: EternalNote[];
}

function EternalGroup({ title, list, value }: { title: string; list: EternalNote[]; value?: (e: EternalNote) => ReactNode }) {
  if (!list.length) return null;
  return (
    <section className="mb-[8px]">
      <GroupTitle>{title}</GroupTitle>
      <div className="flex flex-wrap gap-y-[8px]">
        {list.map((e, i) => (
          <span key={e.statstoneId ?? i} className="flex w-[126px] flex-col items-center text-center">
            <GameImage src={lcuAssetUrl(e.imageUrl)} alt="" className="h-[64px] w-[64px] object-contain" />
            <span className="mt-[4px] line-clamp-2 px-[4px] text-[12px] leading-[16px] text-grey-1">{e.statstoneName ?? e.name}</span>
            {value && <span className="text-[12px] font-bold text-gold-1">{value(e)}</span>}
          </span>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

interface HubEvent {
  eventId: string;
  eventInfo?: { eventType?: string; seasonPassSubType?: string };
}

/** The active season pass: its progress now, and its total when the game began. */
function usePass(game: PostGame, sample: SampleProgress | undefined) {
  const { data: events } = useLcuQuery<HubEvent[]>(sample ? null : "/lol-event-hub/v1/events", { refetchOn: ["/lol-event-hub/v1/events"], retry: false });
  const id = events?.find((e) => e.eventInfo?.eventType === "kSeasonPass" && e.eventInfo.seasonPassSubType === "Default")?.eventId;
  const base = id ? `/lol-event-hub/v1/events/${encodeURIComponent(id)}` : null;
  const { data: banner } = useLcuQuery<PassBanner>(base && `${base}/objectives-banner`, { refetchOn: base ? [`${base}/objectives-banner`] : undefined, retry: false });
  const started = Math.floor(game.endedAt / 1000) - game.seconds;
  const { data: before } = useLcuQuery<number>(base && `${base}/reward-track/counter?beforeEpoch=${started}`, { retry: false });
  if (sample) return sample.pass ?? null;
  return banner && typeof before === "number" ? { banner, before } : null;
}

export function Progression({ game, lp, mastery, xp, sample }: { game: PostGame; lp: Change | null; mastery?: MasteryUpdate; xp?: XpBlock; sample?: SampleProgress }) {
  const pass = usePass(game, sample);
  const passArc = pass ? passRing(pass.banner, pass.before) : null;
  const { data: raw, error } = useLcuQuery<Record<string, GameChallenge>>(sample ? null : `/lol-challenges/v1/my-updated-challenges/${game.gameId}`, { refetchOn: ["/lol-challenges/v1/my-updated-challenges"] });
  const notes = `/lol-statstones/v1/eog-notifications/${game.gameId}`;
  const { data: eternals } = useLcuQuery<EternalNotes>(sample ? null : notes, { refetchOn: [notes], retry: false });
  const { data: me } = useLcuQuery<{ profileIconId: number }>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const [open, setOpen] = useState<"challenges" | "eternals" | null>(null);
  const list = useMemo(() => sample?.challenges ?? gameChallenges(raw), [sample, raw]);
  const cards = useMemo(() => challengeCards(list), [list]);
  const groups = useMemo(() => challengeGroups(list), [list]);
  const bests = eternals?.selfPersonalBests ?? [];
  const milestones = eternals?.selfMilestoneProgress ?? [];
  const moved = eternals?.selfStatstoneProgress ?? [];
  // ARAM: Mayhem shows no summoner level here, as in the client.
  const level = xp && !game.gameMode.startsWith("KIWI") ? xpRing(xp) : null;
  // Nothing is drawn as missing until the client has answered.
  const known = !!sample || !!raw || !!error;

  return (
    <div className="absolute inset-0">
      <div className="absolute left-[56px] top-[62px] flex h-[208px] items-start">
        {lp && <LpChange change={lp} />}
        {passArc && pass && <Pass ring={passArc} reward={pass.banner.trackProgressNextReward?.nextReward} small={!!lp} />}
        {level && xp && <Xp xp={xp} ring={level} icon={me?.profileIconId} />}
        {mastery && <Mastery m={mastery} small={!!lp || !!passArc} />}
      </div>

      <div className="absolute right-[50px] top-[272px] flex items-center gap-[9px]">
        <span className="uppercase font-display text-[12px] font-bold tracking-[0.05em] text-gold-1">{t("Progressed:")}</span>
        <Pill
          icon="scoreboard-challenge-crystal-icon"
          size={16}
          label={t("Challenges")}
          count={list.length}
          onClick={() => setOpen("challenges")}
          tip={
            <Counts
              title={t("Challenges")}
              rows={[
                [t("Upgraded"), groups.upgraded.length],
                [t("Progressed"), groups.progressed.length],
              ]}
            />
          }
        />
        <Pill
          icon="eternals-icon"
          size={14}
          label={t("Eternals")}
          count={bests.length + milestones.length + moved.length}
          onClick={() => setOpen("eternals")}
          tip={
            <Counts
              title={t("Eternals")}
              rows={[
                [t("New milestone"), milestones.length],
                [t("New personal best"), bests.length],
                [t("Progressed"), moved.length],
              ]}
            />
          }
        />
      </div>

      <div className="absolute inset-x-[52px] top-[309px] flex justify-between">
        {!known ? null : !cards.length ? (
          <div className="flex h-[216px] w-full flex-col items-center justify-center border border-grey-3 bg-hex-black/45 text-center">
            <span className="uppercase font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{game.result.startsWith("remake") ? t("Remake") : t("No challenge moved")}</span>
            <span className="mt-[6px] text-[12px] text-grey-1">{game.result.startsWith("remake") ? t("The game was remade, so Challenges and Eternals made no progress.") : t("This game brought none of your challenges further.")}</span>
          </div>
        ) : (
          Array.from({ length: 5 }, (_, i) => <Card key={cards[i]?.id ?? `empty-${i}`} c={cards[i]} index={i} />)
        )}
      </div>

      <ListModal open={open === "challenges"} onClose={() => setOpen(null)} title={t("Challenges progression")}>
        <Group title={t("Upgraded")} list={groups.upgraded} />
        <Group title={t("Progressed")} list={groups.progressed} />
      </ListModal>
      <ListModal open={open === "eternals"} onClose={() => setOpen(null)} title={t("Eternals progression")}>
        <EternalGroup title={t("New milestone")} list={milestones} value={(e) => e.level} />
        <EternalGroup title={t("New personal best")} list={bests} value={(e) => e.personalBest} />
        <EternalGroup title={t("Progressed")} list={moved} />
      </ListModal>
    </div>
  );
}
