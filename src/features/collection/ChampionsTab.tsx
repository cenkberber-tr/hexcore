// Collection › Champions, as the client shows them: tall cards with the champion's loading art, the
// mastery crest and level, the name below; grouped by position, role or ownership and sorted by
// mastery, the season, Eternals or the last game.
import { ArtBack } from "@/components/ArtBack";
import { useMemo } from "react";
import { Search } from "lucide-react";
import { HoverTip } from "@/components/HoverTip";
import { Collapse } from "@/components/motion";
import { Checkbox, GameImage, Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { usePositions } from "@/hooks/usePositions";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { BONUS_MILESTONE, CHAMPION_GROUPS, CHAMPION_SORTS, gradeBoxes, groupChampions, roman, usable, type ChampionCard, type ChampionGroupBy, type ChampionLabels, type ChampionSort, type EternalsSet } from "@/lib/championGroups";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { openChampion } from "@/lib/links";
import type { CurrentSummoner } from "@/lib/types";
import { useTabPrefs } from "@/stores/collectionPrefs";
import { useSessionState } from "@/stores/sessionState";
import { useFavorites } from "@/stores/favorites";
import { FavoriteStar } from "@/components/FavoriteStar";
import { localeTag, t, tk } from "@/i18n";
import { GroupedGrid } from "./GroupedGrid";
import { ChampionTip, MasteryRing } from "./InfoCards";
import { Loading, PanelFrame } from "./parts";
import { openPurchase } from "./PurchaseHost";

const IMAGES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images";
const ITEM_ART = `${IMAGES}/item-element`;

const GROUP_LABEL: Record<ChampionGroupBy, string> = {
  allChampions: tk("All champions"),
  favorites: tk("Favorites"),
  position: tk("Most popular position"),
  role: tk("Role"),
  ownership: tk("Ownership"),
};
const SORT_LABEL: Record<ChampionSort, string> = {
  firstLetterAscending: tk("Alphabetical ▲"),
  recentlyPlayed: tk("Recently played"),
  championMastery: tk("Champion mastery"),
  seasonalChampionMastery: tk("Seasonal mastery"),
  milestonesPassed: tk("Eternals Milestones"),
  purchase: tk("Purchase date ▼"),
};

interface MinimalChampion {
  id: number;
  name: string;
  freeToPlay: boolean;
  isVisibleInClient?: boolean;
  roles?: string[];
  ownership: { owned: boolean; loyaltyReward?: boolean; xboxGPReward?: boolean; rental?: { rented?: boolean; endDate?: number; purchaseDate?: number; winCountRemaining?: number } };
}

export interface Mastery {
  championId: number;
  championLevel: number;
  championPoints: number;
  championPointsSinceLastLevel: number;
  championPointsUntilNextLevel: number;
  championSeasonMilestone?: number;
  highestGrade?: string;
  lastPlayTime?: number;
  markRequiredForNextLevel?: number;
  tokensEarned?: number;
  milestoneGrades?: string[] | null;
  nextSeasonMilestone?: { requireGradeCounts?: Record<string, number>; rewardMarks?: number; bonus?: boolean } | null;
}
export interface EternalsSummary {
  championId: number;
  milestonesPassed: number;
  stonesOwned: number;
  sets?: EternalsSet[];
}

/** Every champion with what the account has on it. */
export function useChampionCards(): { cards: ChampionCard[] | null; error: string | null } {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const path = me ? `/lol-champions/v1/inventories/${me.summonerId}/champions-minimal` : null;
  const q = useLcuQuery<MinimalChampion[]>(path, { refetchOn: path ? [path] : [] });
  const masteryQ = useLcuQuery<Mastery[]>("/lol-champion-mastery/v1/local-player/champion-mastery", { refetchOn: ["/lol-champion-mastery/v1/local-player"] });
  const eternalsQ = useLcuQuery<EternalsSummary[]>("/lol-statstones/v2/player-summary-self");
  const { data: summary } = useGameData<{ id: number; name: string; roles?: string[] }[]>("champion-summary.json");
  const { data: skins } = useGameData<Record<string, { loadScreenPath?: string }>>("skins.json");
  const positions = usePositions();
  const cards = useMemo(() => {
    // Mastery decides the order and the cards' feet, so the grid waits for it (not for Eternals).
    if (!q.data || !summary || (!masteryQ.data && !masteryQ.error)) return null;
    const info = new Map(summary.map((c) => [c.id, c]));
    const mastery = new Map((masteryQ.data ?? []).map((m) => [m.championId, m]));
    const eternals = new Map((Array.isArray(eternalsQ.data) ? eternalsQ.data : []).map((e) => [e.championId, e]));
    // A champion never played asks for what the others on their first milestone do.
    const first = (masteryQ.data ?? []).find((m) => !m.championSeasonMilestone)?.nextSeasonMilestone?.requireGradeCounts ?? { "A-": 1 };
    return q.data
      .filter((c) => c.id > 0 && c.id < 1000 && c.isVisibleInClient !== false)
      .map((c): ChampionCard => {
        const m = mastery.get(c.id);
        const e = eternals.get(c.id);
        const r = c.ownership.rental;
        return {
          id: c.id,
          name: info.get(c.id)?.name ?? c.name,
          owned: c.ownership.owned,
          free: c.freeToPlay,
          rental: r?.rented ? { ends: r.endDate ?? 0, wins: r.winCountRemaining ?? 0 } : null,
          loyalty: !!c.ownership.loyaltyReward,
          gamePass: !!c.ownership.xboxGPReward,
          bought: r?.purchaseDate ?? 0,
          roles: info.get(c.id)?.roles ?? c.roles ?? [],
          positions: positions.get(c.id) ?? [],
          art: lcuAssetUrl(skins?.[String(c.id * 1000)]?.loadScreenPath),
          level: m?.championLevel ?? 0,
          points: m?.championPoints ?? 0,
          levelPoints: m?.championPointsSinceLastLevel ?? 0,
          levelGoal: m ? m.championPointsSinceLastLevel + m.championPointsUntilNextLevel : 1800,
          marks: m?.tokensEarned ?? 0,
          marksNeeded: m?.markRequiredForNextLevel ?? 0,
          lastPlayed: m?.lastPlayTime ?? 0,
          milestone: m?.championSeasonMilestone ?? 0,
          grades: gradeBoxes(m?.milestoneGrades ?? [], m?.nextSeasonMilestone?.requireGradeCounts ?? first),
          bestGrade: m?.highestGrade ?? "",
          milestones: e?.milestonesPassed ?? 0,
          stonesOwned: e?.stonesOwned ?? 0,
          eternals: e?.sets ?? [],
        };
      });
  }, [q.data, summary, masteryQ.data, masteryQ.error, eternalsQ.data, skins, positions]);
  return { cards, error: q.error };
}

export function ChampionsTab() {
  const { cards, error } = useChampionCards();
  // The client's own total: it counts champions that have no card here too, as the profile does.
  const score = useLcuQuery<number>("/lol-champion-mastery/v1/local-player/champion-mastery-score", { keep: true, refetchOn: ["/lol-champion-mastery/v1/local-player"] });
  const { prefs, set } = useTabPrefs("champions");
  const [query, setQuery] = useSessionState("collection.champions.query", "");
  const by = (prefs?.by ?? "allChampions") as ChampionGroupBy;
  const sort = (prefs?.sort ?? "firstLetterAscending") as ChampionSort;
  const byOwnership = by === "ownership";
  const unowned = byOwnership || !!prefs?.unowned;
  // Favorites go by the champion's Data Dragon name, as on its card.
  const { champions: favs, toggleChampion } = useFavorites();
  const champs = useChampions();
  const starred = useMemo(() => {
    const names = new Set(favs.map((f) => f.toLowerCase()));
    return new Set([...(champs?.values() ?? [])].filter((c) => names.has(c.alias.toLowerCase())).map((c) => c.id));
  }, [favs, champs]);
  const star = (id: number) => {
    const alias = champs?.get(id)?.alias;
    // Written as it was starred, whatever its capitals.
    if (alias) toggleChampion(favs.find((f) => f.toLowerCase() === alias.toLowerCase()) ?? alias);
  };
  const groups = useMemo(() => {
    if (!cards) return null;
    const labels: ChampionLabels = {
      position: { top: t("Top"), jungle: t("Jungle"), middle: t("Mid"), bottom: t("Bottom"), support: t("Support") },
      role: { assassin: t("Assassins"), fighter: t("Fighters"), mage: t("Mages"), marksman: t("Marksmen"), support: t("Supports"), tank: t("Tanks") },
      ownership: { free: t("Free to play"), rented: t("Rentals"), owned: t("Owned"), unowned: t("Not owned") },
      favorites: { starred: t("Favorites"), others: t("Others") },
    };
    // "All champions" has no heading of its own, only the count, and that only with the unowned shown.
    return groupChampions(cards, by, sort, { query, unowned, locale: localeTag(), starred }, labels).map((g) => (g.title || unowned ? g : { ...g, bare: true }));
  }, [cards, by, sort, query, unowned, starred]);

  if (!cards || !groups || !prefs || (score.data === undefined && !score.error)) return <Loading error={error} />;
  const gold = "relative bg-gradient-to-b from-gold-soft via-gold-2 via-35% to-gold-4 bg-clip-text font-display text-[40px] font-bold leading-[36px] text-transparent";
  const under = "relative mx-auto font-display text-[12px] font-bold uppercase leading-[15px] tracking-[0.075em] text-grey-1";
  return (
    // Measured on the client at 1280 x 720: the side column 194 wide from x 8, then cells of 154 x 250.
    <div className="-mb-5 -mr-6 flex h-[calc(100vh-138px)] min-h-[500px] gap-[25px]">
      <aside className="ml-[8px] flex w-[194px] shrink-0 flex-col overflow-y-auto pb-[20px]">
        {/* The client's box: a double gold frame, total mastery level and Eternals milestones. */}
        <div className="relative mt-[2px] h-[178px] shrink-0 pt-[20px] text-center">
          <PanelFrame art="square-hextech-frame" top={18} bottom={18} />
          <div className={gold}>{formatNumber(score.data ?? cards.reduce((s, c) => s + c.level, 0))}</div>
          <div className={`mt-[3px] max-w-[150px] ${under}`}>{t("Total mastery level")}</div>
          <div className={`mt-[14px] ${gold}`}>{formatNumber(cards.reduce((s, c) => s + c.milestones, 0))}</div>
          <div className={`mt-[6px] max-w-[160px] ${under}`}>{t("Eternals Milestones")}</div>
        </div>
        <div className="relative mt-[21px]">
          <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-gold-soft" />
          <input className="lol-input h-[28px] border-gold-4 pl-[28px] text-[12px]" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Collapse open={!byOwnership} className="shrink-0">
          <div className="pt-[12px]">
            <Checkbox checked={prefs.unowned} onChange={(v) => set({ unowned: v })} label={t("Show unowned")} />
          </div>
        </Collapse>
        <div className="mt-[13px] flex flex-col gap-[14px]">
          <Select size="sm" className="w-full" aria-label={t("Group by")} value={by} onChange={(v) => set({ by: v })} options={CHAMPION_GROUPS.map((g) => ({ value: g, label: t(GROUP_LABEL[g]) }))} />
          <Select size="sm" className="w-full" aria-label={t("Sort")} value={sort} onChange={(v) => set({ sort: v })} options={CHAMPION_SORTS.map((s) => ({ value: s, label: t(SORT_LABEL[s]) }))} />
          {by === "favorites" && starred.size === 0 && <p className="text-[12px] leading-[17px] text-grey-1">{t("Nothing starred yet. Rest on a card and click its star.")}</p>}
        </div>
      </aside>
      <div className="relative min-h-0 min-w-0 flex-1">
        {groups.length === 0 ? (
          <div className="flex h-full items-center justify-center px-[40px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.025em] text-gold-1">{t("No champion matches your search.")}</div>
        ) : (
          <GroupedGrid
            // New groups start at the top and fade in as one.
            key={`${by}/${sort}/${unowned}`}
            groups={groups}
            cols={5}
            rowHeight={250}
            headHeight={48}
            counts={unowned && !byOwnership}
            tile={(c) => <ChampionTile card={c} seasonal={sort === "seasonalChampionMastery"} starred={starred.has(c.id)} onStar={() => star(c.id)} />}
          />
        )}
      </div>
    </div>
  );
}

/** By mastery level: the banner behind the season ring. */
const banner = (level: number) => (level >= 10 ? "red-max" : level >= 8 ? "blue-max" : level >= 6 ? "blue-lr-lines" : level >= 5 ? "blue-solid" : "gold-solid");

/** A champion card: loading art, a bar with the mastery crest and level, the name under it. Opens the champion's card. */
function ChampionTile({ card, seasonal, starred, onStar }: { card: ChampionCard; seasonal: boolean; starred: boolean; onStar: () => void }) {
  const has = usable(card);
  const done = card.grades.filter((g) => g.done).length;
  const played = card.milestone > 0 || card.points > 0;
  const badges = [card.loyalty || card.gamePass ? "loyalty.png" : "", card.rental ? "rental.png" : "", card.free ? "free-rotation.png" : ""].filter(Boolean);
  return (
    <HoverTip side="right" delay={150} tip={<ChampionTip c={card} />} className="group relative block h-[250px] w-[154px] shrink-0">
      <button type="button" data-sound="gridClick" onClick={() => openChampion(card.id)} className="absolute left-[8px] top-[8px] block w-[134px]" aria-label={card.name}>
        <span className="relative block h-[200px] border border-grey-4 bg-hex-black transition-colors duration-150 group-hover:border-gold-3">
          <span className="block h-full overflow-hidden">
            <GameImage src={card.art} alt="" className={`h-full w-full object-cover object-top transition-opacity duration-200 group-hover:opacity-100 ${has ? "opacity-80" : "opacity-60"}`} />
          </span>
          {has && (
            <>
              {/* The client's footer: the Eternals milestones on the right; the mastery banner is drawn over it. */}
              <span className="absolute inset-x-0 bottom-0 flex h-[35px] items-center justify-center border-t border-grey-4 bg-gradient-to-t from-hex-black to-hex-black/65 pl-[52px]">
                <img src={`${ITEM_ART}/${card.stonesOwned > 0 ? "eternal-icon-grey.png" : "eternal-icon-dark-grey.png"}`} alt="" className="mr-[9px] h-[15px] w-[11px] object-contain" />
                <span className={`relative top-[1px] text-[12px] ${card.stonesOwned > 0 ? "text-grey-1 group-hover:text-gold-soft" : "text-grey-3"}`}>{card.milestones}</span>
              </span>
              {seasonal && played ? (
                  <>
                    <img src={`${ITEM_ART}/mastery-banner-${banner(card.level)}.png`} alt="" className="pointer-events-none absolute -left-[8px] top-[157px] h-[62px] max-w-none" />
                    <span className="absolute left-[3px] top-[166px]">
                      <MasteryRing size={37} percent={card.grades.length ? (done / card.grades.length) * 100 : 0}>
                        <b className="font-display text-[14px] tracking-[0.05em] text-gold-1">{roman(Math.min(card.milestone, BONUS_MILESTONE))}</b>
                      </MasteryRing>
                    </span>
                  </>
              ) : (
                // It hangs from the footer past the card's bottom edge (a grey crest with no mastery).
                <img
                  src={`${ITEM_ART}/crest-and-banner-mastery-${seasonal ? 0 : Math.min(10, card.level)}.png`}
                  alt=""
                  className={`pointer-events-none absolute max-w-none object-contain ${card.level > 0 && !seasonal ? "-left-[8px] top-[158px] h-[62px] w-[65px]" : "left-0 top-[163px] h-[35px] w-[46px] object-left-top"}`}
                />
              )}
            </>
          )}
        </span>
        <span className={`mt-[15px] block truncate text-center text-[13px] ${has ? "text-gold-1" : "text-grey-2"}`}>{card.name}</span>
      </button>
      <FavoriteStar on={starred} onToggle={onStar} className="left-[9px] top-[9px]" />
      {badges.map((b, i) => (
        <img key={b} src={`${ITEM_ART}/${b}`} alt="" className="pointer-events-none absolute right-[4px] h-[24px] w-[24px] object-contain" style={{ top: -2 + i * 20 }} />
      ))}
      {!has && <LockButton className="left-[63px] top-[196px]" size={24} label={t("Unlock {name}", { name: card.name })} onClick={() => openPurchase({ category: "CHAMPION", itemId: card.id, name: card.name, art: { src: skinSplashUrl(card.id * 1000), cover: true } })} />}
    </HoverTip>
  );
}

/** The client's lock on something you don't have; it opens the purchase window. */
export function LockButton({ size, label, className = "", onClick }: { size: number; label: string; className?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-sound="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`group/lock absolute isolate z-10 ${className}`}
      style={{ width: size, height: size }}
    >
      <ArtBack src={`${IMAGES}/purchase/icon-lock.png`} className="bg-contain bg-center" />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover/lock:opacity-100" style={{ backgroundImage: `url(${IMAGES}/purchase/icon-lock-hover.png)` }} />
    </button>
  );
}
