// The identity window's icons: yours, under the year you got them, or by set, esports team or tier. Ours
// besides: a colour to keep, by colour, your favorites, and those you don't own (friends see them in chat).
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { ColorSwatches, FAMILY_LABEL, FavStar, LockBadge, MoreButtons, useIconCatalog, type IconInfo } from "@/components/pickers";
import { Collapse } from "@/components/motion";
import { Checkbox, GameImage, Notice, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { profileIconUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { groupIcons, inventoryDate, regional, type IconGrouping, type IconHeading, type IdentityIcon } from "@/lib/identity";
import { COLOR_FAMILIES, colorSortKey, familyOf, useIconColors, type ColorFamily } from "@/lib/iconColors";
import { gemOf } from "@/lib/skinGroups";
import type { InventoryItem, RegionLocale } from "@/lib/types";
import { useFavorites } from "@/stores/favorites";
import { useProfileKeep } from "@/stores/profileKeep";
import { localeTag, t, tk } from "@/i18n";
import { art, Controls, EmptySearch, isNew, List, matches, Pip, SearchBox, SELECT, SELECT_BUTTON, Tips, useOnLeave, useTips } from "./parts";

const GROUPINGS: { value: IconGrouping; label: string }[] = [
  { value: "all", label: tk("All") },
  { value: "set", label: tk("Set") },
  { value: "esports", label: tk("Esports Teams") },
  { value: "tier", label: tk("Tier") },
];
/** Ours, after the client's four. */
type IconView = IconGrouping | "colour" | "favorites" | "unowned";
const VIEWS: { value: IconView; label: string }[] = [...GROUPINGS, { value: "colour", label: tk("Colour") }, { value: "favorites", label: tk("Favorites") }, { value: "unowned", label: tk("Icons you don't own") }];
/** Thousands aren't owned: a page of them at a time. */
const PAGE = 140;
const TIERS = [tk("Common"), tk("Rare"), tk("Epic"), tk("Legendary"), tk("Mythic"), tk("Ultimate")];
const gem = (rarity: number) => (rarity === 1 ? art("summoner-icon/summoner-icon-rare.png") : gemOf([undefined, undefined, "kEpic", "kLegendary", "kMythic", "kUltimate"][rarity]));

const headingText = (h: IconHeading) =>
  h.by === "year" ? t("Acquired in {year}", { year: h.year }) : h.by === "set" ? h.name : h.by === "tier" ? t(TIERS[h.tier] ?? TIERS[0]!) : t("Others");

interface IconData extends IconInfo {
  isLegacy?: boolean;
  descriptions?: { region: string; description: string }[];
  rarities?: { region: string; rarity: number }[];
}

export function IconsTab({ owned, value, seen: [seen, markSeen], onPick }: { owned: InventoryItem[] | undefined; value: number; seen: [number | null, () => void]; onPick: (id: number) => void }) {
  const { data: catalog } = useIconCatalog();
  const { data: sets } = useGameData<{ displayName: string; hidden: boolean; icons: number[] }[]>("summoner-icon-sets.json");
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const [query, setQuery] = useState("");
  const [by, setBy] = useState<IconView>("all");
  const [limit, setLimit] = useState(PAGE);
  const { icons: favs, toggleIcon } = useFavorites();
  const keep = useProfileKeep();
  const [family, setFamily] = useState<ColorFamily | null>(null);
  const tips = useTips("top");
  useOnLeave(markSeen);

  const lists = useMemo<{ mine: IdentityIcon[]; rest: IdentityIcon[] } | null>(() => {
    if (!owned || !catalog || !sets) return null;
    const data = new Map((catalog as IconData[]).map((i) => [i.id, i]));
    const setOf = new Map(sets.flatMap((s) => s.icons.map((id) => [id, { name: s.displayName, esports: s.hidden }] as const)));
    const got = new Map(owned.filter((i) => i.owned && i.itemId !== 29).map((i) => [i.itemId, inventoryDate(i.purchaseDate)]));
    // Everyone has the first 29 (0 to 28), whether the inventory lists them or not.
    for (let id = 0; id <= 28; id++) if (!got.has(id)) got.set(id, 0);
    const icon = (id: number, acquired: number): IdentityIcon[] => {
      const d = data.get(id);
      if (!d) return [];
      return [{ id, acquired, title: d.title ?? "", description: regional(d.descriptions, locale?.region)?.description ?? "", rarity: regional(d.rarities, locale?.region)?.rarity ?? 0, legacy: !!d.isLegacy, set: setOf.get(id) }];
    };
    const rest = [...data.keys()].filter((id) => id >= 0 && !got.has(id)).sort((a, b) => b - a);
    return { mine: [...got].flatMap(([id, acquired]) => icon(id, acquired)), rest: rest.flatMap((id) => icon(id, 0)) };
  }, [owned, catalog, sets, locale]);
  const unowned = useMemo(() => new Set(lists?.rest.map((i) => i.id)), [lists]);
  const icons = useMemo(() => {
    if (!lists) return null;
    if (by === "unowned") return lists.rest;
    if (by !== "favorites") return lists.mine;
    const starred = new Set(favs);
    return [...lists.mine, ...lists.rest].filter((i) => starred.has(i.id));
  }, [lists, by, favs]);
  const ids = useMemo(() => (icons ?? []).map((i) => i.id), [icons]);
  const { colors, missing } = useIconColors(ids, profileIconUrl, family !== null || by === "colour");
  const groups = useMemo(() => {
    const inFamily = (id: number) => !family || (!!colors[id] && familyOf(colors[id]!) === family);
    const shown = (icons ?? []).filter((i) => inFamily(i.id) && (String(i.id) === query.trim() || matches(query, i.title, i.description, i.set?.name)));
    if (by === "favorites" || by === "unowned") return shown.length ? [{ key: by, title: t(by === "favorites" ? "Favorites" : "Icons you don't own"), items: shown }] : [];
    if (by !== "colour") return groupIcons(shown, by).map((g) => ({ key: g.key, title: headingText(g.heading), items: g.items }));
    const at = (id: number) => (colors[id] ? colorSortKey(colors[id]!) : Infinity);
    return [...COLOR_FAMILIES, null]
      .map((f) => ({ key: `colour-${f}`, title: f ? t(FAMILY_LABEL[f]) : t("Others"), items: shown.filter((i) => (colors[i.id] ? familyOf(colors[i.id]!) : null) === f).sort((a, b) => at(a.id) - at(b.id)) }))
      .filter((g) => g.items.length);
  }, [icons, query, by, family, colors]);
  const reading = missing > 0;
  const total = by === "unowned" ? (groups[0]?.items.length ?? 0) : 0;
  useEffect(() => setLimit(PAGE), [by, query, family]);
  const clear = () => (setQuery(""), setFamily(null));

  return (
    <>
      <Controls>
        <SearchBox value={query} onChange={setQuery} />
        {/* Ours, in the client's empty space between its two boxes. The last place is always kept: nothing moves. */}
        <span role="group" aria-label={t("Filter by colour")} className="flex h-[30px] items-center gap-[6px] pl-[18px]">
          <ColorSwatches value={family} onChange={setFamily} size={18} />
          <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center">
            {reading ? (
              <Spinner size={12} />
            ) : (
              <button type="button" onClick={() => setFamily(null)} disabled={!family} aria-label={t("Clear")} title={t("Clear")} className="flex h-full w-full items-center justify-center text-grey-1 transition-[opacity,color] duration-150 hover:text-gold-1 disabled:pointer-events-none disabled:opacity-0">
                <X size={12} strokeWidth={2} />
              </button>
            )}
          </span>
        </span>
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={by} onChange={(v) => setBy(v as IconView)} options={VIEWS.map((g) => ({ value: g.value, label: t(g.label) }))} aria-label={t("Group by")} />
      </Controls>
      <Collapse open={unowned.has(value) || keep.chatIconId !== null}>
        <div className="mr-[20px] flex flex-col gap-2 pt-[10px]">
          {unowned.has(value) && <Notice>{t("You don't own this icon. Friends will see it in chat, the friends list and hover cards, but your profile page keeps your current icon.")}</Notice>}
          <span className="text-[12px]" title={t("Riot doesn't store unowned icons, so the client drops it when you log in again.")}>
            <Checkbox checked={keep.keepChatIcon} onChange={(on) => keep.set({ keepChatIcon: on })} label={t("Re-apply this icon automatically after each login (while Hexcore is running)")} />
          </span>
        </div>
      </Collapse>
      <List at={24}>
        {!icons || (reading && !groups.length) ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : !groups.length ? (
          <EmptySearch onClear={query || family ? clear : undefined} />
        ) : (
          groups.map((g) => (
            <section key={g.key}>
              <h4 className="client-caps h-[41px] font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-grey-1">{g.title}</h4>
              <div className="flex flex-wrap">
                {(total ? g.items.slice(0, limit) : g.items).map((i) => {
                  const mark = gem(i.rarity);
                  return (
                    <button
                      key={i.id}
                      type="button"
                      data-sound="identitySelect"
                      aria-label={i.title}
                      aria-pressed={i.id === value}
                      onClick={() => i.id !== value && onPick(i.id)}
                      {...tips.over(() => <IconTip icon={i} />)}
                      className="group group/icon relative mb-[20px] mr-[20px] block h-[78px] w-[78px]"
                    >
                      <GameImage src={profileIconUrl(i.id)} alt="" className="h-full w-full transition-[filter] duration-100 group-hover/icon:brightness-[1.2]" />
                      <span
                        aria-hidden
                        className={`absolute inset-0 border-solid ${
                          i.id === value
                            ? "border-2 [border-image:linear-gradient(0deg,rgb(var(--gold-2)),rgb(var(--gold-3))_44%,rgb(var(--gold-ring))_59%,rgb(var(--gold-4)))_1]"
                            : "border border-[#3e3501] group-hover/icon:[border-image:linear-gradient(0deg,rgb(var(--gold-3))_4%,rgb(var(--gold-1)))_1]"
                        }`}
                      />
                      <FavStar on={favs.includes(i.id)} onToggle={() => toggleIcon(i.id)} />
                      {unowned.has(i.id) && <LockBadge />}
                      {mark && <img src={mark} alt="" draggable={false} className="absolute -bottom-[7px] left-1/2 h-[14px] w-auto -translate-x-1/2" />}
                      {isNew(i.acquired, seen) && <Pip className="left-[8px] top-[8px]" />}
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
        {total > 0 && (
          <div className="pb-[20px] pr-[20px]">
            <MoreButtons total={total} limit={limit} step={PAGE} onLimit={setLimit} />
          </div>
        )}
      </List>
      <Tips tips={tips} />
    </>
  );
}

function IconTip({ icon }: { icon: IdentityIcon }) {
  const mark = gem(icon.rarity);
  const more = icon.description || icon.acquired || icon.legacy;
  return (
    <div className="flex w-[266px] flex-col p-[18px] text-center font-body text-[12px] leading-[16px] tracking-[0.025em]">
      <div className="flex">
        {mark && <img src={mark} alt="" className="h-[18px] w-[18px] shrink-0 object-contain" />}
        <span className="client-caps mx-[10px] w-full font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{icon.title}</span>
      </div>
      {more ? <span aria-hidden className="mt-[15px] h-px w-full bg-gold-4" /> : null}
      {icon.description && <span className="mt-[15px]">{icon.description}</span>}
      {icon.acquired > 0 && <span className="mt-[15px] text-gold-3">{t("Acquired on {date}", { date: new Date(icon.acquired).toLocaleDateString(localeTag()) })}</span>}
      {icon.legacy && (
        <span className="mt-[15px] flex items-center self-center">
          <img src={art("summoner-icon/icon-legacy.png")} alt="" className="mr-[5px] h-[18px] w-[18px]" />
          {t("Legacy")}
        </span>
      )}
    </div>
  );
}
