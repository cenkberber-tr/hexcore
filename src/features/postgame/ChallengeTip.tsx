// A challenge's hover card, as the client draws it: what it is worth in the corner, the map it is
// earned on, the token with its level and how rare it is, what it asks for and its group. On another
// player's challenge your own standing follows, to compare.
import { GameImage } from "@/components/ui";
import { challengeArtUrl, lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { formatNumber, tierName } from "@/lib/format";
import { challengeIcon, challengeMap, levelShare, upgraded, type GameChallenge } from "@/lib/progression";
import { localeTag, t, tk } from "@/i18n";

const art = (name: string) => challengeArtUrl(`challenges-shared/${name}`);
const ONLY: Record<"aram" | "classic" | "cherry", string> = { aram: tk("ARAM only"), classic: tk("Summoner's Rift only"), cherry: tk("Arena only") };

/** The corner with the points a level is worth. */
export function PointsCorner({ c }: { c: GameChallenge }) {
  if (!c.pointsAwarded || c.currentLevel === "NONE") return null;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute left-0 top-0 block h-[41px] w-[49px] bg-contain bg-no-repeat"
      style={{ backgroundImage: `url(${art(`challenge-card-points-container-${c.currentLevel.toLowerCase()}.png`)})` }}
    >
      <span className={`mt-[5px] block w-[25px] text-center font-display font-bold leading-[18px] text-gold-1 ${c.pointsAwarded > 99 ? "text-[12px]" : "text-[14px]"}`}>{c.pointsAwarded}</span>
    </span>
  );
}

function Standing({ c }: { c: GameChallenge }) {
  const icon = challengeIcon(c);
  const rare = c.percentile ?? 0;
  const top = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(c.currentLevel);
  return (
    <div className="flex items-center gap-[12px]">
      <span className="h-[55px] w-[55px] shrink-0">
        <GameImage src={icon ? lcuAssetUrl(icon) : null} alt="" className={`h-full w-full object-contain ${c.currentLevel === "NONE" ? "opacity-30" : ""}`} />
      </span>
      <div className="min-w-0">
        <div className="font-display text-[14px] font-bold leading-[19px] tracking-[0.05em] text-gold-1">{c.name}</div>
        <div className="font-display text-[12px] font-bold leading-[18px] tracking-[0.05em] text-[#a09b8c]">{c.currentLevel === "NONE" ? t("Not started") : tierName(c.currentLevel)}</div>
        {rare > 0 && c.currentLevel !== "NONE" && (
          <div className={`flex items-center gap-[4px] whitespace-nowrap text-[12px] italic leading-[17px] ${top ? "text-gold-2" : "text-[#a09b8c]"}`}>
            <img src={art(top ? "icon_people_gold.svg" : "icon_people.svg")} alt="" className="h-[12px] w-[12px]" />
            {t("{n}% of players have earned this", { n: rare.toLocaleString(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}
          </div>
        )}
      </div>
    </div>
  );
}

const day = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "2-digit", month: "2-digit", year: "numeric" });

/** `mine` with `me`: your own standing in the same challenge, under another player's. */
export function ChallengeTip({ challenge: c, mine, me }: { challenge: GameChallenge; mine?: GameChallenge; me?: string }) {
  const map = challengeMap(c.gameModes);
  const group = c.capstoneGroupName || c.parentName;
  // A game's own list dates every challenge to that game: true only when the level was gained in it.
  const earned = (me ? mine : upgraded(c) ? c : undefined)?.currentLevelAchievedTime ?? 0;
  return (
    <div className="w-[314px] pb-[14px] pt-[38px]">
      <PointsCorner c={c} />
      {map && (
        <div className="absolute right-[10px] top-[9px] flex items-center gap-[6px] text-[12px] tracking-[0.025em] text-[#5b5a56]">
          <img src={art(`icon-map-${map}.svg`)} alt="" className="h-[20px] w-[20px]" />
          {t(ONLY[map])}
        </div>
      )}
      <div className="px-[15px]">
        <Standing c={c} />
        {c.description && <p className="mt-[10px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{stripTags(c.description)}</p>}
        {!me && !c.isApex && c.nextThreshold > 0 && (
          <div className="relative mt-[10px] h-[19px] border border-[#3c3c41] bg-[#1e282d]">
            <span className="absolute inset-y-0 left-0 bg-[linear-gradient(90deg,rgb(var(--teal-4)),rgb(var(--teal-3))_58%,rgb(var(--cool-pale)))]" style={{ width: `${levelShare(c) * 100}%` }} />
            <span className="absolute inset-0 flex items-center justify-center text-[12px] font-semibold tabular-nums text-gold-1">
              {formatNumber(c.currentValue)}/{formatNumber(c.nextThreshold)}
            </span>
          </div>
        )}
        {group && (
          <div className="mt-[8px] flex items-center gap-[9px] text-[13px] tracking-[0.025em] text-[#a09b8c]">
            <img src={art("icon-capstone.svg")} alt="" className="h-[20px] w-[20px]" />
            {group}
          </div>
        )}
        {me && mine && (
          <>
            <span aria-hidden className="mt-[8px] block h-px bg-[#1e2328]" />
            <div className="mb-[10px] mt-[10px] font-display text-[12px] font-bold tracking-[0.025em] text-gold-3">{me}</div>
            <Standing c={mine} />
          </>
        )}
        {earned > 0 && <div className="mt-[8px] text-[12px] tracking-[0.025em] text-[#5b5a56]">{t("Earned on {date}", { date: day(earned) })}</div>}
      </div>
    </div>
  );
}
