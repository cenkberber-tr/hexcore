// The hover cards of Profile › Challenges, as the client draws them: a challenge in full (points,
// map, rarity, progress, ladder, friends, next rewards), the crystal and the categories, a group's
// points on a capstone, and what the headings mean.
import type { ReactNode } from "react";
import { ClientImg, GameImage } from "@/components/ui";
import { lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { artLevel, friendsToCompare, isRetired, levelRank, ofNext, retiresIn, type CollectionChallenge } from "@/lib/challengeCollection";
import { challengeIcon, challengeMap } from "@/lib/progression";
import { localeTag, t, tk } from "@/i18n";
import { art, Bar, levelFilter, levelName, LevelIcon, Rich, useCollection } from "./parts";

const MAPS = { aram: tk("ARAM only"), classic: tk("Summoner's Rift only"), cherry: tk("Arena only") } as const;
const day = (ms: number) => new Date(ms).toLocaleDateString(localeTag());
const percent = (n: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const compact = (n: number) => n.toLocaleString(localeTag(), { notation: "compact", maximumFractionDigits: 1 });

/** The corner with the points a challenge has given. `dim`: not started yet, on cards and rows. */
export function Points({ c, dim = false }: { c: CollectionChallenge; dim?: boolean }) {
  const off = dim && c.currentLevel === "NONE";
  return (
    <span
      className="pointer-events-none absolute left-0 top-0 block h-[41px] w-[49px] bg-[length:100%_100%] bg-no-repeat"
      style={{ backgroundImage: `url(${art(`challenge-card-points-container-${artLevel(c)}${off ? "-inactive" : ""}.png`)})` }}
    >
      <span className={`mt-[5px] block w-[25px] text-center font-display font-bold leading-[18px] ${(c.pointsAwarded ?? 0) >= 100 ? "text-[12px]" : "text-[14px] tracking-[0.075em]"} ${off ? "text-[#a09b8c]" : "text-gold-1"}`}>
        {c.pointsAwarded ?? 0}
      </span>
    </span>
  );
}

const Line = () => <span aria-hidden className="mx-auto block h-px w-[90%] bg-[#1e2328]" />;

/** The ladder of Master and above: where you stand between this level and the next one. */
function Ladder({ c }: { c: CollectionChallenge }) {
  const { ladderUpdate, myIcon } = useCollection();
  const last = c.currentLevel === "CHALLENGER";
  const leader = last && c.position === 1;
  const players = c.playersInLevel ?? 0;
  const [value, of] = last ? [players - (c.position ?? players) + 1, players] : [c.currentValue - c.currentThreshold, c.nextThreshold - c.currentThreshold];
  const share = of > 0 ? Math.min(Math.max(value / of, 0), 1) : 0;
  const left = (ladderUpdate - Date.now()) / 60_000;
  return (
    <div className="relative flex h-[96px] flex-col items-center bg-cover" style={{ backgroundImage: `url(${art("background-leaderboard.png")})` }}>
      <div className="relative mt-[35px] h-[8px] w-[calc(100%-50px)] border border-black/50 bg-[#3c3c41]">
        <span className="absolute inset-y-0 left-0 bg-[linear-gradient(90deg,rgb(var(--teal-4)),rgb(var(--teal-3))_81.77%,rgb(var(--teal-3)))]" style={{ width: `${share * 100}%` }} />
        <span className="absolute -left-[8px] -top-[8px] flex flex-col items-start">
          <LevelIcon level={c.currentLevel} size={24} />
          <span className="mt-[5px] text-gold-1">{compact(c.currentThreshold)}</span>
        </span>
        <span className="absolute -right-[8px] -top-[8px] flex flex-col items-end">
          {last ? (
            <img src={art(`icon-challenger-crown-${leader ? "yellow" : "blue"}.png`)} alt="" className={leader ? "-mt-[15px] mr-[2px] h-[18px] w-[18px]" : "-mt-[3px] h-[24px] w-[24px]"} />
          ) : (
            <>
              <LevelIcon level={c.nextLevel ?? "CHALLENGER"} size={24} />
              <span className="mt-[5px] text-gold-1">{compact(c.nextThreshold)}</span>
            </>
          )}
        </span>
        <span className="absolute -top-[12px] ml-[-12px] h-[32px] w-[32px]" style={{ left: `${share * 100}%` }}>
          {!leader && <span className="absolute -top-[18px] left-1/2 -translate-x-1/2 whitespace-nowrap text-gold-3">{compact(c.currentValue)}</span>}
          {myIcon !== undefined && <ClientImg src={profileIconUrl(myIcon)} alt="" className="absolute left-[2px] top-[2px] h-[28px] w-[28px] rounded-full bg-gold-soft" />}
          <img src={art("frame-summoner-icon.png")} alt="" className="absolute inset-0 h-full w-full" />
        </span>
      </div>
      {left > 0 && (
        <div className="mt-[28px] w-full text-center font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-[#5b5a56]">
          {t("Ladder update {time}", { time: `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}` })}
        </div>
      )}
    </div>
  );
}

const FRIENDS = {
  equal: [tk("<b>{a}</b> is at this level."), tk("<b>{a}</b> and <b>{b}</b> are at this level."), tk("<b>{a}</b>, <b>{b}</b>, and <b>{c}</b> are at this level."), tk("<b>{a}</b>, <b>{b}</b>, <b>{c}</b>, and <b>{n} more</b> are at this level.")],
  above: [tk("<b>{a}</b> is above this level."), tk("<b>{a}</b> and <b>{b}</b> are above this level."), tk("<b>{a}</b>, <b>{b}</b>, and <b>{c}</b> are above this level."), tk("<b>{a}</b>, <b>{b}</b>, <b>{c}</b>, and <b>{n} more</b> are above this level.")],
  below: [tk("<b>{a}</b> is below this level."), tk("<b>{a}</b> and <b>{b}</b> are below this level."), tk("<b>{a}</b>, <b>{b}</b>, and <b>{c}</b> are below this level."), tk("<b>{a}</b>, <b>{b}</b>, <b>{c}</b>, and <b>{n} more</b> are below this level.")],
} as const;

function Friends({ c }: { c: CollectionChallenge }) {
  const { friends } = useCollection();
  const found = friendsToCompare(c);
  const known = found?.puuids.map((id) => friends.get(id)).filter((f) => !!f) ?? [];
  if (!found || !known.length) return null;
  const [a, b, d] = known;
  const text = t(FRIENDS[found.where][Math.min(known.length, 4) - 1]!, { a: a!.gameName, b: b?.gameName ?? "", c: d?.gameName ?? "", n: known.length - 3 });
  return (
    <>
      <Line />
      <div className="mx-[15px] my-[8px] flex items-center">
        <span className="mr-[8px] flex shrink-0">
          {known.slice(0, 3).map((f, i) => (
            <span key={f.puuid} className={`relative h-[30px] w-[30px] ${i ? "-ml-[20px]" : ""}`}>
              <ClientImg src={profileIconUrl(f.icon)} alt="" className="absolute left-[2px] top-[2px] h-[26px] w-[26px] rounded-full" />
              <img src={art("frame-friend-summoner-icon.png")} alt="" className="absolute inset-0 h-full w-full" />
            </span>
          ))}
        </span>
        <span className="mt-[2px]">
          <Rich text={text} />
        </span>
      </div>
    </>
  );
}

/** Everything about one challenge. */
export function CollectionTip({ c }: { c: CollectionChallenge }) {
  const { byId, text, reward } = useCollection();
  const tx = text(c);
  const legacy = c.category === "LEGACY";
  const gone = isRetired(c);
  const map = challengeMap(c.gameModes);
  const [icon, about] = gone ? ["icon-lock", t("Retired {date}", { date: day(c.retireTimestamp) })] : c.isCapstone ? ["icon-capstone", t("Capstone")] : map ? [`icon-map-${map}`, t(MAPS[map])] : ["", ""];
  const ladder = c.isApex && c.hasLeaderboard && levelRank(c.currentLevel) >= levelRank("MASTER");
  const parent = byId.get(c.parentId);
  const rewards = c.thresholds?.[c.nextLevel ?? ""]?.rewards ?? [];
  const next = reward(c);
  const days = retiresIn(c);
  const picture = challengeIcon(c);
  // Some count levels instead of points ("Gold / Platinum").
  const mapped = (rank: number) => (c.valueMapping === "tierNames" ? levelName(["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND", "PLATINUM", "GOLD", "SILVER", "BRONZE", "IRON", "NONE"][rank]) : rank);
  return (
    <div className="relative w-[316px] pt-[5px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
      {!legacy && <Points c={c} />}
      <div className="mx-[10px] mb-[5px] mt-[5px] flex h-[24px] items-start justify-end">
        {about && (
          <span className="flex h-[20px] items-center text-[#5b5a56]">
            <img src={art(`${icon}.svg`)} alt="" className={gone ? "mr-[6px] h-[16px] w-[10px]" : "mr-[5px] h-[20px] w-[20px]"} />
            {about}
          </span>
        )}
      </div>
      <div className="mx-[15px] mb-[5px] flex">
        <span className={`w-[55px] shrink-0 ${c.isCapstone ? "h-[58px]" : "h-[55px]"}`}>
          <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className="h-full w-full object-contain" />
        </span>
        <div className="ml-[10px] min-w-0 flex-1">
          <div className="client-caps mb-[2px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{tx.name}</div>
          <div className="client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.075em]">
            {levelName(c.currentLevel)}
            {c.isApex && (c.position ?? 0) > 0 && ` #${c.position}`}
          </div>
          {!!c.percentile && c.currentLevel !== "NONE" && (
            <div className={`mt-[2px] flex items-center whitespace-nowrap italic ${c.isApex ? "text-gold-2" : "text-[#5b5a56]"}`}>
              <img src={art(c.isApex ? "icon_people_gold.svg" : "icon_people.svg")} alt="" className="-ml-[2px] -mt-[2px] mr-[2px] h-[16px] w-[16px]" />
              {t("{n}% of players have earned this", { n: percent(c.percentile) })}
            </div>
          )}
        </div>
      </div>
      {days !== null && (
        <div className="mx-[15px] mb-[5px] mt-[8px] flex items-center text-gold-2">
          <img src={art("icon-clock.svg")} alt="" className="-mt-px mr-[4px] h-[20px] w-[20px]" />
          {t("Retiring in {n} days", { n: days })}
        </div>
      )}
      <p className="mx-[15px] my-[10px]">
        <Rich text={ladder ? tx.short : tx.description} className="" />
      </p>
      {!c.isApex && c.nextThreshold > 0 && (
        <Bar
          className="mx-[15px] mb-[8px]"
          share={ofNext(c)}
          current={c.valueMapping ? mapped(c.currentThreshold) : c.currentValue}
          next={c.valueMapping ? mapped(c.nextThreshold) : c.nextThreshold}
        />
      )}
      {!c.nextLevel && c.currentLevel !== "CHALLENGER" && c.currentLevel !== "NONE" && c.currentLevelAchievedTime > 0 && (
        <div className="mb-[10px] ml-[15px] mt-[2px] text-[#5b5a56]">{t("Earned on {date}", { date: day(c.currentLevelAchievedTime) })}</div>
      )}
      {ladder && <Ladder c={c} />}
      {parent && (
        <div className="mx-[15px] my-[8px] flex items-center text-[14px] leading-[20px]">
          <img src={art("icon-capstone.svg")} alt="" className="mr-[9px] h-[20px] w-[20px]" />
          {text(parent).name}
        </div>
      )}
      <Friends c={c} />
      {rewards.length > 0 && (
        <>
          <Line />
          <div className="mx-[15px] mb-[10px] mt-[8px]">
            <div className="client-caps mb-[8px] font-display text-[12px] font-bold tracking-[0.075em] text-gold-1">{t("Next level rewards")}</div>
            {rewards.map((r, i) => (
              <div key={i} className="my-[5px] flex items-center">
                <img src={art(r.category === "TITLE" ? "icon_reward_title.svg" : "icon_reward_challenge_points.svg")} alt="" className="-mt-[2px] mr-[5px] h-[16px] w-[16px]" style={{ filter: levelFilter("GOLD") }} />
                {r.category === "CHALLENGE_POINTS" ? t("{n} capstone progress", { n: r.quantity }) : r.category === "TITLE" ? ((next?.level === c.nextLevel && next?.text) || r.name || t("New title")) : r.name || t("New banner accent")}
              </div>
            ))}
          </div>
        </>
      )}
      {next && <RewardFooter reward={next} wide />}
      {!next && !rewards.length && <span className="block h-[6px]" />}
    </div>
  );
}

/** The strip at the foot of a card: the title it leads to, and at which level. */
export function RewardFooter({ reward, wide = false }: { reward: { text: string; level: string }; wide?: boolean }) {
  return (
    <div className="flex h-[32px] w-full shrink-0 items-center border-t border-[#3c3c41] bg-[#1e2328]/75 text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
      <img src={art("icon_reward_title.svg")} alt="" className="ml-[6px] mr-[2px] h-[20px] w-[20px] shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{reward.text}</span>
      {wide && <span className="client-caps mx-[5px]">{levelName(reward.level)}</span>}
      <span className="mr-[5px]">
        <LevelIcon level={reward.level} />
      </span>
    </div>
  );
}

/** The crystal's and the categories' hover card. */
export function StandingTip({ picture, title, level, percentile, earned, description, current, next }: { picture: ReactNode; title: string; level?: string; percentile?: number; earned?: number; description: string; current?: number; next?: number }) {
  return (
    <div className="px-[5px] py-[10px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
      <div className="mx-[15px] mb-[5px] flex w-[256px] items-center">
        <span className="relative mt-[2px] h-[45px] w-[45px] shrink-0">{picture}</span>
        <div className="ml-[10px] min-w-0 flex-1">
          <div className="client-caps mb-[2px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{title}</div>
          {level !== undefined && <div className="client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.075em]">{levelName(level)}</div>}
          {!!percentile && (
            <div className="mt-[2px] flex items-center text-[#7d7c77]">
              <img src={art("icon_people.svg")} alt="" className="-ml-[2px] -mt-[2px] mr-[2px] h-[16px] w-[16px]" />
              {t("{n}% of players have earned this", { n: percent(percentile) })}
            </div>
          )}
          {earned !== undefined && <div className="mt-[3px] italic text-[#7d7c77]">{t("{n} earned", { n: earned })}</div>}
        </div>
      </div>
      <p className="my-[10px] ml-[10px] max-w-[270px]">{description}</p>
      {!!next && <Bar className="mx-[10px]" share={Math.min((current ?? 0) / next, 1)} current={current} next={next} />}
    </div>
  );
}

/** A group's token on a capstone: its own points and those of the challenges in it. */
export function GroupPointsTip({ c }: { c: CollectionChallenge }) {
  const { byId, text } = useCollection();
  const own = c.pointsAwarded ?? 0;
  const inside = c.childrenIds.reduce((sum, id) => sum + (byId.get(id)?.pointsAwarded ?? 0), 0);
  const row = (name: ReactNode, value: number) => (
    <div className="client-caps mt-[10px] flex justify-between font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">
      <span className="mr-[20px] flex">{name}</span>
      <span className="w-[50px] text-right">{value}</span>
    </div>
  );
  return (
    <div className="px-[17px] pb-[15px] pt-[5px]">
      {row(
        <>
          <img src={art("icon-medal.svg")} alt="" className="mr-[4px] h-[16px] w-[16px]" />
          {text(c).name}
        </>,
        own,
      )}
      {row(t("Individual challenges"), inside)}
      <span aria-hidden className="mt-[10px] block h-px bg-[#494d4e]" />
      {row(t("Group total"), own + inside)}
    </div>
  );
}

export function HeadingTip({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="w-[284px] px-[17px] py-[15px]">
      <div className="client-caps flex font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">
        <img src={art(`${icon}.svg`)} alt="" className="mr-[4px] h-[16px] w-[16px]" />
        {title}
      </div>
      <p className="mt-[8px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{children}</p>
    </div>
  );
}
