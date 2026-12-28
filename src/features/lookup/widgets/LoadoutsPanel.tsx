// Profile Analysis › Items and runes: what the player ends games with, for one champion or all of them,
// how often and how it goes (lib/loadouts.ts). An item opens in the Collection's Items.
import { useMemo } from "react";
import { ChampionIcon } from "@/components/league";
import { openItemInCatalog, Slot, useLookup } from "@/components/Loadout";
import { FadeSwitch } from "@/components/motion";
import { Panel, Select, Spinner } from "@/components/ui";
import { useClientItems } from "@/features/item-sets/useItemSets";
import { useChampions } from "@/hooks/useGameData";
import { formatNumber } from "@/lib/format";
import { loadoutsOf, type Use } from "@/lib/loadouts";
import { formatPercent } from "@/lib/statNames";
import type { MatchGame } from "@/lib/types";
import type { ShopId } from "@/lib/modeItems";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { Nothing } from "@/features/lookup/widgets/StatsPanel";

const TOP_ITEMS = 12;
const TOP = 5;

/** Its picture, its name, how often (a bar) and how it goes. */
function UseRow({ picture, name, use, of, onClick }: { picture: React.ReactNode; name: string; use: Use; /** The games it is a share of. */ of: number; onClick?: () => void }) {
  const share = of ? (use.games / of) * 100 : 0;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} title={onClick ? t("View in Items") : undefined} onClick={onClick} className={`grid h-[42px] w-full grid-cols-[auto_minmax(0,1fr)_110px_42px_62px] items-center gap-3 px-4 text-left text-[13px] tabular-nums transition-colors ${onClick ? "hover:bg-hex-raised" : ""}`}>
      {picture}
      <span className="truncate text-gold-1" title={onClick ? undefined : name}>{name}</span>
      <span className="flex items-center gap-2">
        <span className="h-[5px] flex-1 bg-hex-black">
          <span className="block h-full bg-gold-3 transition-[width] duration-300" style={{ width: `${share}%` }} />
        </span>
        <span className="w-[34px] text-right text-[12px] text-grey-1">{formatPercent(Math.round(share))}</span>
      </span>
      <span className={`text-right font-semibold ${use.winRate >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(Math.round(use.winRate))}</span>
      <span className="text-right text-[12px] text-grey-faint">{t("{n} games", { n: formatNumber(use.games) })}</span>
    </Tag>
  );
}

export function LoadoutsPanel({ games, busy, shop }: { games: MatchGame[]; busy: boolean; shop: ShopId }) {
  const champs = useChampions();
  const items = useClientItems();
  const perks = useLookup("perks.json");
  const styles = useLookup("perkstyles.json");
  const spells = useLookup("summoner-spells.json");
  const [wanted, setChampion] = useSessionState<number>("lookup.loadouts.champion", 0);
  const played = useMemo(() => {
    const n = new Map<number, number>();
    for (const g of games) if (g.gameDuration >= 300 && g.participants[0]) n.set(g.participants[0].championId, (n.get(g.participants[0].championId) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [games]);
  // What was chosen for another player or mode may not be there here.
  const champion = played.some(([id]) => id === wanted) ? wanted : 0;
  const use = useMemo(() => loadoutsOf(champion ? games.filter((g) => g.participants[0]?.championId === champion) : games, items.byId), [games, champion, items.byId]);
  const nameOf = (id: number) => champs?.get(id)?.name ?? `#${id}`;
  const itemName = (id: number) => items.byId.get(id)?.name ?? `#${id}`;
  const itemRow = (u: Use) => <UseRow key={u.id} picture={<Slot entry={items.byId.get(u.id)} size={30} />} name={itemName(u.id)} use={u} of={use.withItems} onClick={() => openItemInCatalog(u.id, shop)} />;

  if (!items.items)
    return (
      <div className="lol-panel flex h-[160px] items-center justify-center">
        {items.error ? <Nothing busy={false}>{t("The item list couldn't be loaded.")}</Nothing> : <Spinner size={24} />}
      </div>
    );
  if (!use.withItems && !use.withRunes && !use.spells.length)
    return (
      <div className="lol-panel flex p-6">
        <Nothing busy={busy}>{t("No matches in this mode and period.")}</Nothing>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="lol-panel flex items-center gap-2 px-4 py-3">
        {/* The most played ones at a click, the rest in the list. */}
        {[0, ...played.slice(0, 8).map(([id]) => id)].map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={champion === id}
            title={id ? nameOf(id) : t("Every champion")}
            onClick={() => setChampion(id)}
            className={`flex h-[36px] min-w-[36px] items-center justify-center border text-[12px] transition-colors duration-150 ${champion === id ? "border-gold-2 text-gold-1" : "border-hex-line2 text-grey-1 hover:border-gold-4 hover:text-gold-1"} ${id ? "" : "bg-hex-black/40 px-3"}`}
          >
            {id ? <ChampionIcon id={id} size={32} className={`!border-0 transition-opacity duration-150 ${champion && champion !== id ? "opacity-60" : ""}`} /> : t("All")}
          </button>
        ))}
        <Select size="sm" className="ml-2 w-[200px]" aria-label={t("Champion")} value={String(champion)} onChange={(v) => setChampion(Number(v))} options={[{ value: "0", label: t("Every champion") }, ...played.map(([id, n]) => ({ value: String(id), label: `${nameOf(id)} (${n})` }))]} />
        <span className="ml-auto flex items-center gap-2 text-[12px] tabular-nums text-grey-faint">
          <BusyMark show={busy} />
          {t("{n} games with items", { n: formatNumber(use.withItems) })}
        </span>
      </div>
      <FadeSwitch id={String(champion)} className="grid grid-cols-2 items-start gap-3">
        <Panel title={t("Finished items")} bodyClassName="flex flex-col py-1.5">
          {use.items.length ? use.items.slice(0, TOP_ITEMS).map(itemRow) : <Nothing busy={busy}>{t("No source gave the items of these games.")}</Nothing>}
        </Panel>
        <div className="flex flex-col gap-3">
          <Panel title={t("Runes")} bodyClassName="flex flex-col py-1.5">
            {use.runes.length ? (
              use.runes.slice(0, TOP).map((u) => (
                <UseRow
                  key={`${u.id}-${u.other}`}
                  picture={
                    <span className="flex items-center gap-1">
                      <Slot entry={perks?.get(u.id)} size={30} round />
                      <Slot entry={styles?.get(u.other)} size={20} round />
                    </span>
                  }
                  name={[perks?.get(u.id)?.name, styles?.get(u.other)?.name].filter(Boolean).join(" · ")}
                  use={u}
                  of={use.withRunes}
                />
              ))
            ) : (
              <Nothing busy={busy}>{t("No runes in these games.")}</Nothing>
            )}
          </Panel>
          <Panel title={t("Boots")} bodyClassName="flex flex-col py-1.5">
            {use.boots.length ? use.boots.slice(0, TOP).map(itemRow) : <Nothing busy={busy}>{t("No boots in these games.")}</Nothing>}
          </Panel>
          <Panel title={t("Summoner Spells")} bodyClassName="flex flex-col py-1.5">
            {use.spells.slice(0, 4).map((u) => (
              <UseRow
                key={`${u.id}-${u.other}`}
                picture={
                  <span className="flex gap-1">
                    <Slot entry={spells?.get(u.id)} size={26} />
                    <Slot entry={spells?.get(u.other)} size={26} />
                  </span>
                }
                name={[spells?.get(u.id)?.name, spells?.get(u.other)?.name].filter(Boolean).join(" + ")}
                use={u}
                of={use.spells.reduce((n, x) => n + x.games, 0)}
              />
            ))}
          </Panel>
        </div>
      </FadeSwitch>
    </div>
  );
}
