// The identity window's icons: yours, under the year you got them, or by set, esports team or tier.
import { useMemo, useState } from "react";
import { useIconCatalog, type IconInfo } from "@/components/pickers";
import { GameImage, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { profileIconUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { groupIcons, inventoryDate, regional, type IconGrouping, type IconHeading, type IdentityIcon } from "@/lib/identity";
import { gemOf } from "@/lib/skinGroups";
import type { InventoryItem, RegionLocale } from "@/lib/types";
import { localeTag, t, tk } from "@/i18n";
import { art, Controls, EmptySearch, isNew, List, matches, Pip, SearchBox, SELECT, SELECT_BUTTON, Tips, useOnLeave, useTips } from "./parts";

const GROUPINGS: { value: IconGrouping; label: string }[] = [
  { value: "all", label: tk("All") },
  { value: "set", label: tk("Set") },
  { value: "esports", label: tk("Esports Teams") },
  { value: "tier", label: tk("Tier") },
];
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
  const [by, setBy] = useState<IconGrouping>("all");
  const tips = useTips("top");
  useOnLeave(markSeen);

  const icons = useMemo<IdentityIcon[] | null>(() => {
    if (!owned || !catalog || !sets) return null;
    const data = new Map((catalog as IconData[]).map((i) => [i.id, i]));
    const setOf = new Map(sets.flatMap((s) => s.icons.map((id) => [id, { name: s.displayName, esports: s.hidden }] as const)));
    const got = new Map(owned.filter((i) => i.owned && i.itemId !== 29).map((i) => [i.itemId, inventoryDate(i.purchaseDate)]));
    // Everyone has the first 29 (0 to 28), whether the inventory lists them or not.
    for (let id = 0; id <= 28; id++) if (!got.has(id)) got.set(id, 0);
    return [...got].flatMap(([id, acquired]) => {
      const d = data.get(id);
      if (!d) return [];
      return [{ id, acquired, title: d.title ?? "", description: regional(d.descriptions, locale?.region)?.description ?? "", rarity: regional(d.rarities, locale?.region)?.rarity ?? 0, legacy: !!d.isLegacy, set: setOf.get(id) }];
    });
  }, [owned, catalog, sets, locale]);
  const groups = useMemo(() => groupIcons((icons ?? []).filter((i) => matches(query, i.title, i.description, i.set?.name)), by), [icons, query, by]);

  return (
    <>
      <Controls>
        <SearchBox value={query} onChange={setQuery} />
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={by} onChange={(v) => setBy(v as IconGrouping)} options={GROUPINGS.map((g) => ({ value: g.value, label: t(g.label) }))} aria-label={t("Group by")} />
      </Controls>
      <List at={24}>
        {!icons ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : !groups.length ? (
          <EmptySearch onClear={query ? () => setQuery("") : undefined} />
        ) : (
          groups.map((g) => (
            <section key={g.key}>
              <h4 className="client-caps h-[41px] font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-[#a09b8c]">{headingText(g.heading)}</h4>
              <div className="flex flex-wrap">
                {g.items.map((i) => {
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
                      className="group/icon relative mb-[20px] mr-[20px] block h-[78px] w-[78px]"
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
                      {mark && <img src={mark} alt="" draggable={false} className="absolute -bottom-[7px] left-1/2 h-[14px] w-auto -translate-x-1/2" />}
                      {isNew(i.acquired, seen) && <Pip className="right-[8px] top-[8px]" />}
                    </button>
                  );
                })}
              </div>
            </section>
          ))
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
