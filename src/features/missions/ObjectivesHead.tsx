// The head over a category's missions, as in the client: the season pass with its level and next
// reward, ARAM: Mayhem's fame, a Hall of Legends pass, a new player's summoner level, or only the
// category's name over its picture. Where the pass can be opened (features/pass) a button leads there.
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { LootClip } from "@/features/loot/clips";
import { openPass } from "@/features/pass/passView";
import { CLIENT_HOST } from "@/host/clientHost";
import { usePasses } from "@/lib/passes";
import { useObjectives } from "@/stores/objectives";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { formatNumber, timeLeft } from "@/lib/format";
import { headKind, type Category, type HubBanner } from "@/lib/objectives";
import type { CurrentSummoner } from "@/lib/types";
import { t, tk } from "@/i18n";
import { OBJ, OBJ_IMG } from "./art";

/** ARAM: Mayhem's fame, by the level of its track. */
const FAME = [tk("Newbie"), tk("Recognized"), tk("Lowkey famous"), tk("Icon"), tk("Legend"), tk("Superstar")];

function Level({ n }: { n: number }) {
  return (
    <span className="relative flex h-[18px] w-[36px] shrink-0 items-center justify-center z-[1] font-display text-[12px] font-bold tabular-nums tracking-[0.075em] text-grey-1">
      <span aria-hidden className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${OBJ_IMG}/objectives-seasonpass-level.svg)` }} />
      <span className="relative">{n}</span>
    </span>
  );
}

function XpBar({ level, xp, next, unit }: { level: number; xp: number; next: number; unit: string }) {
  const reduce = useReduceMotion();
  const share = next > 0 ? Math.min(100, (xp / next) * 100) : 0;
  return (
    <div className="flex items-center">
      <Level n={level} />
      <div className="relative -mx-[10px] flex h-[17px] flex-1 items-center justify-center border border-grey-3 bg-hex-line">
        <motion.div
          className="absolute inset-y-0 left-0 overflow-hidden bg-gradient-to-r from-teal-4 via-teal-3 to-[#b2d9db]"
          initial={reduce ? false : { width: 0 }}
          animate={{ width: `${share}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.6, ease: EASE }}
        >
          <LootClip src={`${OBJ}/videos/progress-bar-animation.webm`} loop className="absolute right-0 top-0 h-[14px] w-[640px] max-w-none object-cover" />
        </motion.div>
        <span className="relative text-[12px] font-semibold leading-[16px] tracking-[0.05em] text-gold-1 [text-shadow:0_1px_1px_#000]">
          {formatNumber(xp)} / {formatNumber(next)} {unit}
        </span>
      </div>
      <Level n={level + 1} />
    </div>
  );
}

function Frame({ picture, dim = true, centred = false, eventId, children }: { picture: string | null; dim?: boolean; /** Words alone stand in the middle of its height. */ centred?: boolean; /** Its pass, for the button that opens it. */ eventId?: string; children: ReactNode }) {
  const openable = usePasses().some((p) => p.activeEventId === eventId) && CLIENT_HOST;
  const go = () => {
    useObjectives.getState().hide();
    openPass(eventId!);
  };
  // As in the client the whole head opens the pass: its picture lights up, and the line under the name says so (Line).
  return (
    <div
      role={openable ? "button" : undefined}
      tabIndex={openable ? 0 : undefined}
      aria-label={openable ? t("View Pass") : undefined}
      onClick={openable ? go : undefined}
      onKeyDown={(e) => openable && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go())}
      className={`relative h-[124px] w-full overflow-hidden ${openable ? "group/head cursor-pointer" : ""}`}
    >
      {picture && <GameImage src={picture} alt="" className="absolute inset-0 h-full w-full object-cover transition-[filter] duration-200 group-hover/head:brightness-125 group-active/head:brightness-50 group-active/head:contrast-75" />}
      {dim && <span aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,transparent_50%,#000),linear-gradient(90deg,#000_42%,rgba(0,0,0,.4)_80%)] opacity-60" />}
      <div className={`relative h-full pl-[17px] pr-[30px] ${centred ? "flex flex-col justify-center" : "pt-[17px]"}`}>{children}</div>
    </div>
  );
}

/** The line under the name: with the pointer on the head it slides away for "View Pass". */
function Line({ big = false, children }: { /** ARAM: Mayhem's, for its rank. */ big?: boolean; children?: ReactNode }) {
  const slide = `${big ? "h-[22px] -translate-y-[22px]" : "h-[16px] -translate-y-[16px]"} transition-transform duration-200 ease-in-out group-hover/head:translate-y-0`;
  return (
    <div className={`shrink-0 overflow-hidden tracking-[0.05em] text-[#fabe0a] ${big ? "mt-[8px] h-[22px] font-display text-[18px] font-bold uppercase leading-[22px]" : "mt-[3px] h-[16px] text-[12px] leading-[16px]"}`}>
      <div aria-hidden className={`flex ${slide}`}>
        {t("View Pass")}
        <span className="ml-[4px] h-[16px] w-[16px] self-center bg-cover bg-center" style={{ backgroundImage: `url(${OBJ_IMG}/view-arrow.svg)` }} />
      </div>
      <div className={`truncate ${slide}`}>{children}</div>
    </div>
  );
}

const NAME = "truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1";

function NextReward({ reward }: { reward: NonNullable<NonNullable<HubBanner["trackProgress"]>["nextReward"]> }) {
  const locked = reward.state === "PREMIUM";
  return (
    <span title={[reward.name, locked ? t("The next reward needs the Battle Pass upgrade.") : ""].filter(Boolean).join(". ") || undefined} className="relative block h-[44px] w-[44px] shrink-0 border-2 bg-black/60 [border-image:linear-gradient(rgb(var(--gold-2)),rgb(var(--gold-3))_18%,rgb(var(--gold-4)))_1]">
      <GameImage src={lcuAssetUrl(reward.thumbIconPath)} alt="" className="h-full w-full object-contain" />
      {locked && <img src={`${OBJ_IMG}/lockclosed.svg`} alt="" className="absolute bottom-[2px] right-px h-[16px] w-[10px]" />}
    </span>
  );
}

function Newcomer({ picture, name }: { picture: string | null; name: string }) {
  const { data: me } = useLcuQuery<CurrentSummoner & { xpSinceLastLevel?: number; xpUntilNextLevel?: number }>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  return (
    <Frame picture={picture}>
      <div className={NAME}>{name}</div>
      {me && (
        <div className="mt-[44px]">
          <XpBar level={me.summonerLevel} xp={me.xpSinceLastLevel ?? 0} next={me.xpUntilNextLevel ?? 0} unit={t("XP")} />
        </div>
      )}
    </Frame>
  );
}

export function ObjectivesHead({ category, name }: { category: Category; name: string }) {
  const hub = category.type === "kEventHubConfiguration" ? `/lol-event-hub/v1/events/${encodeURIComponent(category.id)}/objectives-banner` : null;
  const { data: events } = useLcuQuery<{ eventId: string; eventInfo?: { seasonPassSubType?: string } }[]>(hub && "/lol-event-hub/v1/events", { keep: true, retry: false, refetchOn: ["/lol-event-hub/v1/events"] });
  const { data: banner } = useLcuQuery<HubBanner>(hub, { keep: true, retry: false, refetchOn: hub ? [hub, "/lol-event-hub/v1/events"] : undefined });
  const kind = headKind(category, events?.find((e) => e.eventId === category.id)?.eventInfo?.seasonPassSubType, banner);
  const picture = lcuAssetUrl(banner?.currentChapter?.objectiveBannerImage || banner?.objectiveBannerImage || category.background);
  if (kind === "newcomer") return <Newcomer picture={picture} name={name} />;
  const title = banner?.eventName || name;
  const ends = banner?.eventEndDate ? timeLeft(Date.parse(banner.eventEndDate)) : null;
  const left = ends && <span className="absolute right-[40px] top-[9px] text-[11px] tabular-nums text-grey-1 [text-shadow:0_1px_2px_#000]">{ends}</span>;

  if (kind === "mayhem") {
    const level = banner?.trackProgress?.currentLevel ?? 0;
    return (
      <Frame picture={picture} dim={false} centred eventId={category.id}>
        <div className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{t("ARAM: Mayhem")}</div>
        <Line big>{t(FAME[level] ?? FAME[0]!)}</Line>
        {left}
      </Frame>
    );
  }
  if (kind === "legends") {
    const { level = 0, totalLevels = 0 } = banner?.rewardTrackProgress ?? {};
    return (
      <Frame picture={picture} eventId={category.id}>
        <div className={NAME}>{title}</div>
        <Line>{level === 0 ? t("Not started") : level >= totalLevels ? t("Pass complete!") : t("Level {level} of {total}", { level, total: totalLevels })}</Line>
        {left}
      </Frame>
    );
  }
  const track = kind === "pass" ? banner?.trackProgress : undefined;
  if (!track)
    return (
      <Frame picture={picture} centred eventId={category.id}>
        <div className={`shrink-0 ${NAME}`}>{title}</div>
        {hub && <Line />}
        {left}
      </Frame>
    );
  const next = track.nextReward;
  const real = next && (next.name || next.description || next.level) ? next : null;
  return (
    <Frame picture={picture} eventId={category.id}>
      <div className="flex items-start gap-[16px]">
        {real && <NextReward reward={real} />}
        <div className="min-w-0">
          <div className={NAME}>{title}</div>
          {real && (
            <Line>
              {real.state === "PREMIUM" ? t("Next Reward") : t("Free Reward")}
              {": "}
              <span className="font-semibold">{t("Level {n}", { n: real.level ?? "" })}</span>
              {real.name && <span className="text-grey-1"> · {real.name}</span>}
            </Line>
          )}
        </div>
      </div>
      <div className={real ? "mt-[22px]" : "mt-[44px]"}>
        <XpBar level={track.currentLevel ?? 0} xp={track.currentXP ?? 0} next={track.nextLevelXP ?? 0} unit={t("BXP")} />
      </div>
      {left}
    </Frame>
  );
}
