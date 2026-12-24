// The Collection's hover cards, as in the client's grids: a thing's rarity gem, name, when you got
// it, Legacy or Limited and its price; a champion's mastery, season milestone and Eternals.
import { Fragment, type ReactNode } from "react";
import { CURRENCY_ICON } from "@/shell/StoreSubNav";
import { formatNumber } from "@/lib/format";
import { BONUS_MILESTONE, roman, type ChampionCard } from "@/lib/championGroups";
import type { Currency } from "@/lib/store";
import { localeTag, t } from "@/i18n";
import { LEGACY_ICON } from "./parts";

const IMAGES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images";
const ITEM_ART = `${IMAGES}/item-element`;
export const CHROMA_ICON = `${IMAGES}/skins-viewer/icon-chroma.png`;
const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
const MASTERY = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/champion-mastery";

export interface ItemInfo {
  name: string;
  gem?: string | null;
  description?: string;
  owned: boolean;
  bought: number;
  released?: number;
  legacy?: boolean;
  /** Not sold, not in a bundle, not in loot. */
  limited?: boolean;
  chromas?: boolean;
  /** Forms unlocked of a skin that has several. */
  forms?: { owned: number; total: number };
  /** What it costs now, and before a sale. */
  price?: Partial<Record<Currency, number>>;
  regular?: Partial<Record<Currency, number>>;
}

const day = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" });

export function ItemTip({ item }: { item: ItemInfo }) {
  const costs = (["IP", "RP"] as Currency[]).filter((c) => !item.owned && item.price?.[c]);
  const rows: ReactNode[] = [];
  if (item.description) rows.push(<p>{item.description}</p>);
  if (item.bought) rows.push(<p className="text-gold-3">{t("Acquired {date}", { date: day(item.bought) })}</p>);
  else if (item.released) rows.push(<p>{t("Released {date}", { date: day(item.released) })}</p>);
  if (item.legacy)
    rows.push(
      <p className="flex items-center justify-center gap-[5px]">
        <img src={LEGACY_ICON} alt="" className="h-[20px] w-[20px] object-contain" /> {t("Legacy")}
      </p>,
    );
  if (item.forms) rows.push(<p className={item.forms.owned ? "text-gold-2" : ""}>{t("{n}/{total} forms unlocked", { n: item.forms.owned, total: item.forms.total })}</p>);
  if (costs.length)
    rows.push(
      <div className="flex items-center justify-center gap-[16px]">
        {costs.map((c) => (
          <span key={c} className="flex items-center gap-[5px] text-gold-1">
            <img src={CURRENCY_ICON[c]} alt="" className="h-[18px] w-[18px] object-contain" />
            {item.regular?.[c] && item.regular[c] !== item.price![c] && <s className="text-[#dd2d38]">{formatNumber(item.regular[c]!)}</s>}
            {formatNumber(item.price![c]!)}
          </span>
        ))}
      </div>,
    );
  if (item.limited) rows.push(<p className="text-gold-3">{t("Limited")}</p>);
  return (
    <div className="relative w-max min-w-[180px] max-w-[280px] p-[14px] text-center">
      <div className="flex items-center justify-center">
        {item.gem && <img src={item.gem} alt="" className="h-[18px] w-[18px] shrink-0 object-contain" />}
        <h5 className="mx-[4px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{item.name}</h5>
      </div>
      {(rows.length > 0 || item.chromas) && (
        <div className={`mt-[10px] flex flex-col gap-[8px] border-t border-gold-4 pt-[12px] ${item.chromas ? "min-h-[32px] px-[24px]" : ""}`}>
          {rows.map((r, i) => (
            <Fragment key={i}>{r}</Fragment>
          ))}
        </div>
      )}
      {item.chromas && <img src={CHROMA_ICON} alt="" className="absolute bottom-[14px] right-[14px] h-[20px] w-[20px]" />}
    </div>
  );
}

/** The client's blue ring: it fills clockwise from the bottom. */
export function MasteryRing({ percent, size, children }: { percent: number; size: number; children?: ReactNode }) {
  const mask = `conic-gradient(from 180deg, #000 ${Math.min(100, Math.max(0, percent))}%, transparent 0)`;
  return (
    <span className="relative flex shrink-0 items-center justify-center rounded-full bg-hex-black/60" style={{ width: size, height: size }}>
      <img src={`${MASTERY}/empty-meter-blue.png`} alt="" className="absolute inset-0 h-full w-full" />
      <img src={`${MASTERY}/full-meter-blue.png`} alt="" className="absolute inset-0 h-full w-full" style={{ maskImage: mask, WebkitMaskImage: mask }} />
      <span className="relative">{children}</span>
    </span>
  );
}

/** The grades a season milestone asks for, those reached under the client's tick. */
export function GradeBoxes({ grades, size = 26 }: { grades: ChampionCard["grades"]; size?: number }) {
  return (
    <div className="flex flex-wrap">
      {grades.map((g, i) => (
        <span key={i} className="relative block" style={{ width: size, height: size }}>
          {["grade-" + g.grade.charAt(0).toLowerCase(), ...(g.done ? ["completed-grade-overlay"] : [])].map((f) => (
            <span key={f} className="absolute inset-0 bg-center bg-no-repeat" style={{ backgroundImage: `url(${SHARED}/${f}.svg)`, backgroundSize: size + 2 }} />
          ))}
        </span>
      ))}
    </div>
  );
}

export const milestoneText = (n: number) => (n <= 0 ? t("START") : n < BONUS_MILESTONE ? t("MILESTONE {n}", { n: roman(n) }) : t("BONUS"));
export const levelPercent = (c: ChampionCard) => (c.levelGoal > 0 ? (c.levelPoints / c.levelGoal) * 100 : 0);

function rentalText(r: { ends: number; wins: number }): string {
  const left = Math.max(0, r.ends - Date.now());
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const time = days > 0 ? t("{d} days, {h} hours", { d: days, h: hours }) : hours > 0 ? t("{h} hours", { h: hours }) : "";
  const wins = r.wins > 0 ? t("{n} wins", { n: r.wins }) : "";
  const after = [time, wins].filter(Boolean).join(", ");
  return after ? t("Rental ends in {left}", { left: after }) : t("Rental ends soon");
}

export function ChampionTip({ c }: { c: ChampionCard }) {
  const badge = (icon: string, text: string) => (
    <div className="flex items-center gap-[6px] pb-[4px]">
      <img src={`${ITEM_ART}/${icon}`} alt="" className="h-[22px] w-[22px] object-contain" />
      {text}
    </div>
  );
  return (
    <div className="w-[300px] p-[14px]">
      <div className="flex items-center gap-[10px]">
        <MasteryRing percent={levelPercent(c)} size={45}>
          <b className={`font-display text-gold-1 ${c.level > 999 ? "text-[14px]" : "text-[18px]"}`}>{Math.max(1, c.level)}</b>
        </MasteryRing>
        <h4 className="font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{c.name}</h4>
      </div>
      <div className="mt-[12px] border-t border-gold-4 pt-[12px]">
        <div className="flex items-center gap-[5px]">
          <img src={`${ITEM_ART}/cm-generic-crest.svg`} alt="" className="h-[16px] w-[16px]" />
          {c.levelGoal > 0 ? t("{n} / {goal} pts", { n: formatNumber(c.levelPoints), goal: formatNumber(c.levelGoal) }) : t("{n} pts", { n: formatNumber(c.levelPoints) })}
        </div>
        {c.marksNeeded > 0 && (
          <div className="mt-[6px] flex items-center gap-[5px]">
            <img src={`${ITEM_ART}/cm-mastery-token.svg`} alt="" className="h-[16px] w-[16px]" />
            {t("{n} / {goal} Marks of Mastery", { n: c.marks, goal: c.marksNeeded })}
          </div>
        )}
        <div className="mt-[6px]">{t("Season's highest grade: {grade}", { grade: c.bestGrade || t("N/A") })}</div>
        <h5 className="mb-[6px] mt-[12px] font-display text-[14px] font-bold tracking-[0.075em] text-gold-2">{milestoneText(c.milestone)}</h5>
        <GradeBoxes grades={c.grades} />
      </div>
      {(c.loyalty || c.gamePass || c.rental || c.free) && (
        <div className="mt-[10px]">
          {c.loyalty && badge("loyalty.svg", t("League Unlocked"))}
          {c.gamePass && badge("xbox.svg", "Game Pass")}
          {c.rental && badge("rental.png", rentalText(c.rental))}
          {c.free && badge("free-rotation.png", t("Free to play"))}
        </div>
      )}
      {c.eternals.length > 0 && (
        <div className="mt-[10px] border-t border-gold-4 pt-[7px]">
          <h6 className="mb-[6px] font-display text-[12px] font-bold tracking-[0.075em] text-gold-2">{t("Eternals Progression")}</h6>
          {c.eternals.map((s) => (
            <div key={s.name} className="mb-[2px] flex items-center justify-between">
              {s.name}
              {s.stonesOwned === 0 ? (
                <img src={`${ITEM_ART}/tooltip-lock.png`} alt="" className="h-[14px] w-[9px] object-contain" />
              ) : (
                <span className={`flex items-center gap-[3px] ${s.milestonesPassed >= SET_MILESTONES ? "text-gold-2" : "text-gold-soft"}`}>
                  <img src={`${ITEM_ART}/${s.milestonesPassed >= SET_MILESTONES ? "eternal-icon-dark-gold" : "eternal-icon-gold"}.png`} alt="" className="h-[14px] w-[14px] object-contain" />
                  {s.milestonesPassed >= SET_MILESTONES ? s.milestonesPassed : `${s.milestonesPassed} / ${SET_MILESTONES}`}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A set of Eternals is complete at this many milestones. */
const SET_MILESTONES = 15;
