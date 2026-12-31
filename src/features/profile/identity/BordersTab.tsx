// The identity window's borders: your rank's, and the level borders you have reached.
import { useState } from "react";
import { CircleOff } from "lucide-react";
import { challengeArtUrl, levelFrameUrl, rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked } from "@/lib/format";
import { earnedBorders, borderTheme, type IdentityDraft } from "@/lib/identity";
import type { Regalia } from "@/lib/types";
import { t, tk } from "@/i18n";
import { LevelBorder } from "./art";
import { Controls, EmptySearch, List, matches, SearchBox } from "./parts";
import { ReloadNotice } from "./panels";

/** The client's names for the level borders, in order. */
const NAMES = [
  tk("Piltover"), tk("Zaun"), tk("Hextech"), tk("Infernal"), tk("Light"), tk("Chemtech"), tk("Shadow Isles"), tk("Shurima"), tk("Lunari"), tk("Warmaster"), tk("Freljord"),
  tk("Battlecast"), tk("Ionia"), tk("Bilgewater"), tk("Runic"), tk("Noxus"), tk("Celestial"), tk("Elderwood"), tk("Void"), tk("Blood Moon"), tk("Eternus"),
];
const QUEUES: Record<string, string> = { RANKED_SOLO_5x5: tk("Solo/Duo"), RANKED_FLEX_SR: tk("Flex") };

const CARD = "relative block h-[216px] w-[155px] shrink-0 border border-solid text-center";
/** A card's face and edge, as the client has them for each state. */
export const cardLook = (selected: boolean, off: boolean) =>
  selected
    ? "bg-[linear-gradient(0deg,rgb(var(--teal-1)/0.08),rgb(var(--teal-1)/0.08)),linear-gradient(180deg,#1e2328,#090c14)] [border-image:linear-gradient(180deg,rgb(var(--gold-3)),rgb(var(--gold-1)))_1]"
    : off
      ? "cursor-default bg-[#090c14] [border-image:linear-gradient(180deg,rgba(91,90,86,0.8),rgba(60,60,65,0.8))_1]"
      : "bg-[linear-gradient(180deg,#1a1c21,#090c14)] [border-image:linear-gradient(180deg,rgba(91,90,86,0.8),rgba(60,60,65,0.8))_1] hover:bg-[linear-gradient(180deg,#1e2328,#090c14)] hover:[border-image:linear-gradient(180deg,rgb(var(--gold-1)),rgb(var(--gold-3)))_1]";

export function BordersTab({ level, rank, crest, borderLevel, onPick }: { level: number; rank: Regalia["highestRankedEntry"]; crest: string | undefined; borderLevel: number; onPick: (crest: NonNullable<IdentityDraft["crest"]>) => void }) {
  const [query, setQuery] = useState("");
  const ranked = isRanked(rank?.tier);
  const rankTitle = ranked ? t("{tier} Border", { tier: formatRank(rank!.tier, "NA") }) : t("Ranked Border");
  const rankDetail = ranked ? t(QUEUES[rank!.queueType] ?? "Ranked") : t("Play Ranked to unlock!");
  const levels = earnedBorders(level)
    .map((at, i) => ({ at, name: t(NAMES[i]!), detail: t("Level {n}", { n: at }) }))
    .filter((b) => matches(query, b.name, b.detail));
  const showRank = matches(query, rankTitle, rankDetail);
  const worn = borderTheme(borderLevel);
  const none = [t("Empty frame (experimental)"), t("Only works if you finished last season unranked.")] as const;
  const showNone = matches(query, ...none);
  return (
    <>
      <Controls>
        <SearchBox value={query} onChange={setQuery} />
      </Controls>
      <List>
        {!showRank && !levels.length && !showNone ? (
          <EmptySearch onClear={() => setQuery("")} />
        ) : (
          <div className="flex flex-wrap gap-[16px] pb-[16px]">
            {showRank && (
              <button
                type="button"
                disabled={!ranked}
                data-sound="identitySelect"
                aria-pressed={crest === "ranked"}
                onClick={() => crest !== "ranked" && onPick({ type: "ranked" })}
                className={`${CARD} ${cardLook(crest === "ranked" && ranked, !ranked)}`}
              >
                <span className="absolute left-[8px] top-[25px] flex h-[110px] w-[137px] items-center justify-center overflow-hidden">
                  {ranked ? (
                    // The emblem is 308px wide in the middle of a 1280 x 720 picture.
                    <img src={rankEmblemUrl(rank!.tier)} alt="" draggable={false} className="h-[257px] w-[457px] max-w-none shrink-0" />
                  ) : (
                    <img src={challengeArtUrl("border-unranked.png")} alt="" draggable={false} className="h-[66px] w-[93px]" />
                  )}
                </span>
                <Label title={rankTitle} detail={rankDetail} />
              </button>
            )}
            {levels.map((b) => {
              const on = crest === "prestige" && worn === borderTheme(b.at);
              return (
                <button key={b.at} type="button" data-sound="identitySelect" aria-pressed={on} onClick={() => !on && onPick({ type: "prestige", level: b.at })} className={`${CARD} overflow-hidden ${cardLook(on, false)}`}>
                  <LevelBorder src={levelFrameUrl(b.at)} hole={70} centerX={76.5} centerY={88} />
                  <Label title={b.name} detail={b.detail} />
                </button>
              );
            })}
            {/* Ours: no frame at all. */}
            {showNone && (
              <button type="button" data-sound="identitySelect" aria-pressed={crest === "none"} onClick={() => crest !== "none" && onPick({ type: "none" })} title={none[1]} className={`${CARD} ${cardLook(crest === "none", false)}`}>
                <CircleOff size={40} strokeWidth={1.25} className="absolute left-[57px] top-[68px] text-grey-2" />
                <Label title={none[0]} detail="" />
              </button>
            )}
          </div>
        )}
        <div className="pb-[16px] pr-[20px]">
          <ReloadNotice />
        </div>
      </List>
    </>
  );
}

const Label = ({ title, detail }: { title: string; detail: string }) => (
  <span className="absolute inset-x-[4px] top-[164px] flex flex-col items-center font-body">
    <span className="text-[14px] leading-[16px] tracking-[0.04em] text-[#ccc4b3]">{title}</span>
    <span className="mt-[4px] text-[12px] leading-[16px] tracking-[0.05em] text-grey-1">{detail}</span>
  </span>
);
