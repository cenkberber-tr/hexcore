// The "Group" view's rows: a capstone with the tokens of its groups, and a group with its cards.
// Sizes, frames and level art are the client's (777 px wide rows).
import { HoverTip } from "@/components/HoverTip";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { ofNext, type CollectionChallenge } from "@/lib/challengeCollection";
import { challengeIcon } from "@/lib/progression";
import { t } from "@/i18n";
import { ChallengeCard } from "./ChallengeCard";
import { CollectionTip, GroupPointsTip, HeadingTip, Points } from "./CollectionTips";
import { art, Bar, LevelIcon, useCollection } from "./parts";

const CARD_STEP = 223;
const layer = "pointer-events-none absolute inset-0 bg-no-repeat";
const level = (c: CollectionChallenge) => (c.currentLevel === "NONE" ? "iron" : c.currentLevel.toLowerCase());

function Head({ c, icon, note }: { c: CollectionChallenge; icon: "icon-capstone-light" | "icon-medal"; note: string }) {
  const { text, reward } = useCollection();
  const next = reward(c);
  const picture = challengeIcon(c);
  return (
    <>
      <HoverTip side="right" tip={<CollectionTip c={c} />} className="flex h-full w-[170px] shrink-0 items-center justify-center">
        <span className="block h-[122px] w-[113px]">
          <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className="h-full w-full object-contain" />
        </span>
      </HoverTip>
      <div className="flex w-[585px] flex-col justify-center">
        <div className="flex justify-between">
          <div className="client-caps flex min-w-0 font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-[#f0e6d2]">
            <img src={art(`${icon}.svg`)} alt="" className={icon === "icon-medal" ? "mr-[2px] mt-px h-[20px] w-[20px]" : "mr-[4px] mt-px h-[18px] w-[18px]"} />
            <span className="truncate">{text(c).name}</span>
          </div>
          {next && (
            <div className="ml-[12px] flex shrink-0 items-center text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
              <img src={art("icon_reward_title.svg")} alt="" className="ml-[6px] mr-[2px] h-[20px] w-[20px]" />
              {next.text}
              <span className="ml-[3px]">
                <LevelIcon level={next.level} />
              </span>
            </div>
          )}
        </div>
        <Bar className="mt-[5px]" share={ofNext(c)} current={c.currentValue} next={c.nextThreshold} />
        <p className="mt-[5px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{note}</p>
        {icon === "icon-capstone-light" && <Groups c={c} />}
      </div>
    </>
  );
}

function Groups({ c }: { c: CollectionChallenge }) {
  const { byId, text, goTo } = useCollection();
  const groups = c.childrenIds.map((id) => byId.get(id)).filter((g): g is CollectionChallenge => !!g);
  return (
    <div className="mt-[8px] flex">
      {groups.map((g) => {
        const picture = challengeIcon(g);
        return (
          <HoverTip key={g.id} side="right" tip={<GroupPointsTip c={g} />} className="mr-[10px]">
            <button
              type="button"
              aria-label={text(g).name}
              onClick={() => goTo(g.id)}
              className="block h-[39px] w-[36px] transition-[filter] duration-150 hover:brightness-125"
            >
              <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className="h-full w-full object-contain" />
            </button>
          </HoverTip>
        );
      })}
    </div>
  );
}

export function CapstoneRow({ c }: { c: CollectionChallenge }) {
  return (
    <div data-challenge={c.id} className="relative h-[176px] w-[777px] pt-[8px]">
      <div className="relative h-[168px]">
        <span aria-hidden className={`${layer} bg-contain`} style={{ backgroundImage: `url(${art("challenge-row-capstone-base.png")})` }} />
        <span aria-hidden className={`${layer} bg-contain`} style={{ backgroundImage: `url(${art(`challenge-row-capstone-${level(c)}.png`)})` }} />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[158px] bg-cover bg-no-repeat" style={{ backgroundImage: `url(${art("challenge-row-capstone-overlay.png")})` }} />
        <div className="relative flex h-[160px]">
          <Head c={c} icon="icon-capstone-light" note={t("Earn progress from the challenge groups below:")} />
        </div>
        <Points c={c} dim />
      </div>
    </div>
  );
}

function Cards({ list }: { list: CollectionChallenge[] }) {
  return (
    <div className="ml-[8px] mt-[5px] flex flex-wrap">
      {list.map((c) => (
        <div key={c.id} className="-mt-[5px] h-[228px] w-[192px]">
          <ChallengeCard c={c} />
        </div>
      ))}
    </div>
  );
}

const frameOf = (file: string, width: string) => ({ borderStyle: "solid", borderWidth: width, borderImageSource: `url(${art(file)})`, borderImageSlice: "12% fill", borderImageRepeat: "stretch" }) as const;

export function GroupRow({ c }: { c: CollectionChallenge }) {
  const { byId } = useCollection();
  const list = c.childrenIds
    .map((id) => byId.get(id))
    .filter((x): x is CollectionChallenge => !!x)
    .sort((a, b) => a.id - b.id);
  return (
    <div data-challenge={c.id} className="relative w-[777px] pt-[8px]" style={{ height: 174 + CARD_STEP * Math.ceil(list.length / 4) }}>
      <div className="relative h-full">
        <span aria-hidden className="pointer-events-none absolute inset-0" style={frameOf(`challenge-row-group-${level(c)}.svg`, "46px 90px")} />
        <span aria-hidden className={`${layer} bg-contain`} style={{ backgroundImage: `url(${art(`challenge-row-group-trim-${level(c)}.svg`)})` }} />
        <div className="relative flex h-[160px]">
          <Head c={c} icon="icon-medal" note={t("Earn progress from the individual challenges below:")} />
        </div>
        <Cards list={list} />
        <Points c={c} dim />
      </div>
    </div>
  );
}

/** Single challenges that belong to no group. */
export function LooseRow({ ids }: { ids: number[] }) {
  const { byId } = useCollection();
  const list = ids.map((id) => byId.get(id)).filter((x): x is CollectionChallenge => !!x);
  return (
    <div className="relative w-[777px] pt-[8px]" style={{ height: 20 + CARD_STEP * Math.ceil(list.length / 4) }}>
      <div className="relative h-full">
        <span aria-hidden className="pointer-events-none absolute inset-0" style={frameOf("challenge-row-group-no-capstone.svg", "20px 90px")} />
        <div className="relative pt-[5px]">
          <Cards list={list} />
        </div>
      </div>
    </div>
  );
}

export function RowTitle({ title }: { title: "capstones" | "groups" | "retired" }) {
  const look = {
    capstones: { icon: "icon-capstone-light", text: t("Capstones"), name: t("Capstone"), about: t("Capstones are challenges completed through progressing challenge groups (found below).") },
    groups: { icon: "icon-medal", text: t("Groups"), name: t("Challenge group"), about: t("Challenge groups are made up of individual challenges. Finish individual challenges to rank up the challenge group capstone.") },
    retired: { icon: "icon-lock-square", text: t("Retired"), name: t("Retired challenges"), about: t("Retired challenges can no longer be progressed.") },
  }[title];
  return (
    <div className="flex h-[40px] w-[777px] items-center">
      <HoverTip
        side="bottom"
        className="flex shrink-0 items-center"
        tip={
          <HeadingTip icon={look.icon} title={look.name}>
            {look.about}
          </HeadingTip>
        }
      >
        <img src={art(`${look.icon}.svg`)} alt="" className="mr-[4px] h-[24px] w-[24px]" />
        <span className="client-caps font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-[#f0e6d2]">{look.text}</span>
      </HoverTip>
      <span aria-hidden className="ml-[10px] h-px flex-1 bg-[#494d4e]" />
    </div>
  );
}
