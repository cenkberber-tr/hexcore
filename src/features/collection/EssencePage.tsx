// Blue Essence helper: what you can afford, what shards would save, how much
// essence your spare shards are worth, and unlocking several champions at once
// (see lib/championPurchase.ts), without opening the client's heavy store.
// Prices: /lol-catalog/v1/items/CHAMPION ("IP" = Blue Essence), balance:
// /lol-inventory/v1/wallet/lol_blue_essence (tested on patch 16.23).
import { useMemo, useState } from "react";
import { Check, Gem, ShoppingCart } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { ConfirmDialog, InlineError, Notice, Panel, Select, Spinner, Stat } from "@/components/ui";
import { unlockChampions, type UnlockPlan } from "@/lib/championPurchase";
import { errorMessage } from "@/lib/format";
import { notify } from "@/stores/notifications";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { formatNumber } from "@/lib/format";
import type { LootItem } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";
import { useSessionState } from "@/stores/sessionState";
import { noShiftTextSelect, useRangeSelect } from "@/hooks/useRangeSelect";

interface CatalogChampion {
  itemId: number;
  name: string;
  owned: boolean;
  prices: { cost: number; currency: string }[];
}

type Sort = "price" | "name";

/** The Blue Essence Helper, shown as a section of the Store. */
export function EssenceHelper() {
  const walletQ = useLcuQuery<{ lol_blue_essence?: number }>("/lol-inventory/v1/wallet/lol_blue_essence");
  const catalogQ = useLcuQuery<CatalogChampion[]>("/lol-catalog/v1/items/CHAMPION");
  const lootQ = useLcuQuery<LootItem[]>("/lol-loot/v1/player-loot");
  const champions = useChampions();
  const [sort, setSort] = useSessionState<Sort>("essence.sort", "price");
  const [onlyAffordable, setOnlyAffordable] = useSessionState("essence.onlyAffordable", false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [buying, setBuying] = useState<{ done: number; total: number } | null>(null);

  const be = walletQ.data?.lol_blue_essence ?? 0;
  const champShards = useMemo(() => (lootQ.data ?? []).filter((i) => i.type === "CHAMPION_RENTAL" && i.count > 0), [lootQ.data]);
  const shardFor = useMemo(() => new Map(champShards.map((s) => [s.storeItemId ?? 0, s])), [champShards]);

  const catalog = catalogQ.data ?? [];
  const ownedIds = useMemo(() => new Set(catalog.filter((c) => c.owned).map((c) => c.itemId)), [catalog]);
  // Shards of champions you already own are only worth their essence.
  const spareShards = champShards.filter((s) => ownedIds.has(s.storeItemId ?? 0));
  const spareValue = spareShards.reduce((n, s) => n + s.disenchantValue * s.count, 0);

  const rows = useMemo(() => {
    const list = catalog
      .filter((c) => !c.owned)
      .map((c) => {
        const price = c.prices.find((p) => p.currency === "IP")?.cost ?? 0;
        const shard = shardFor.get(c.itemId);
        // Unlocking with a shard costs its upgrade value instead of the full price.
        const cost = shard ? Math.min(price || Infinity, shard.upgradeEssenceValue) : price;
        return { c, price, shard, cost, name: champions?.get(c.itemId)?.name ?? c.name };
      })
      .filter((r) => r.cost > 0 && Number.isFinite(r.cost));
    list.sort((a, b) => (sort === "price" ? a.cost - b.cost : a.name.localeCompare(b.name, "tr")));
    return onlyAffordable ? list.filter((r) => r.cost <= be) : list;
  }, [catalog, shardFor, champions, sort, onlyAffordable, be]);

  const allCost = rows.reduce((n, r) => n + r.cost, 0);
  const affordable = rows.filter((r) => r.cost <= be);
  // Greedy: how many of the cheapest you could buy with the current balance.
  let left = be;
  let canBuy = 0;
  for (const r of [...rows].sort((a, b) => a.cost - b.cost)) {
    if (r.cost > left) break;
    left -= r.cost;
    canBuy++;
  }

  const pickedRows = rows.filter((r) => picked.has(r.c.itemId));
  const pickedCost = pickedRows.reduce((n, r) => n + r.cost, 0);
  // A click ticks one champion; Shift + click ticks (or clears) everything in between.
  const multi = useRangeSelect<number>(
    rows.map((r) => r.c.itemId),
    (id) => picked.has(id),
    (ids, on) =>
      setPicked((cur) => {
        const n = new Set(cur);
        for (const id of ids) if (on) n.add(id); else n.delete(id);
        return n;
      }),
  );
  // As many of the cheapest as the balance allows.
  function pickCheapest() {
    let budget = be;
    const n = new Set<number>();
    for (const r of [...rows].sort((a, b) => a.cost - b.cost)) {
      if (r.cost > budget) break;
      budget -= r.cost;
      n.add(r.c.itemId);
    }
    setPicked(n);
  }

  async function buy() {
    setConfirm(false);
    const plans: UnlockPlan[] = pickedRows.map((r) => ({
      itemId: r.c.itemId,
      name: r.name,
      cost: r.cost,
      price: r.price,
      // Use the shard only when it's actually cheaper than buying.
      shard: r.shard && r.cost < r.price ? r.shard : undefined,
    }));
    const ok: string[] = [];
    const failed: string[] = [];
    let lastError = "";
    setBuying({ done: 0, total: plans.length });
    const left = new Set(plans.map((p) => p.itemId));
    const finished = await unlockChampions(plans, (p, err) => {
      left.delete(p.itemId);
      if (err) {
        failed.push(p.name);
        lastError = errorMessage(err);
      } else ok.push(p.name);
      setBuying((b) => (b ? { ...b, done: b.done + 1 } : b));
    });
    setBuying(null);
    setPicked(left);
    if (!finished) notify.info(t("Stopped: the client can't keep up"), t("The rest are still selected. Try again in a minute."));
    for (const q of [walletQ, catalogQ, lootQ]) await q.refetch();
    if (ok.length) notify.success(t("Unlocked {n} champions", { n: ok.length }), ok.join(", "));
    if (failed.length) notify.error(t("Could not unlock {n} champions", { n: failed.length }), `${failed.join(", ")}: ${lastError}`);
  }

  const error = walletQ.error ?? catalogQ.error ?? lootQ.error;
  if (error && !(walletQ.data && catalogQ.data && lootQ.data)) return <InlineError message={error} />;
  if (!walletQ.data || !catalogQ.data || !lootQ.data)
    return (
      <div className="flex h-60 items-center justify-center">
        <Spinner size={26} />
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <Panel bodyClassName="grid grid-cols-2 gap-6 p-5 md:grid-cols-4">
        <Stat label={t("Blue Essence")} value={formatNumber(be)} accent />
        <Stat label={t("Champions you don't own")} value={catalog.filter((c) => !c.owned).length} />
        <Stat label={t("You could unlock now")} value={t("{n} champions", { n: canBuy })} />
        <Stat label={t("Spare shards are worth")} value={t("{n} Blue Essence", { n: formatNumber(spareValue) })} />
      </Panel>

      {spareShards.length > 0 && (
        <Notice>
          {t("You have {n} shards of champions you already own. Disenchanting them in Loot Manager would add {value} Blue Essence.", {
            n: spareShards.reduce((x, s) => x + s.count, 0),
            value: formatNumber(spareValue),
          })}{" "}
          <button className="underline hover:text-gold-1" onClick={() => useNav.getState().go("loot")}>
            {t("Open Loot Manager")}
          </button>
        </Notice>
      )}

      <Panel
        title={t("Champions you can unlock ({n})", { n: rows.length })}
        bodyClassName="p-0"
      >
        {/* Actions on their own row: in the Store's narrower column the title bar can't hold them. */}
         <div className="flex flex-wrap items-center gap-3 border-b border-hex-line px-3 py-2.5">
           <button className="lol-btn-ghost lol-btn-sm" disabled={!!buying} onClick={pickCheapest}>
             {t("Pick what I can afford")}
           </button>
           {picked.size > 0 && (
             <button className="lol-btn-ghost lol-btn-sm" disabled={!!buying} onClick={() => setPicked(new Set())}>
               {t("Clear")}
             </button>
           )}
           <button
             className="lol-btn lol-btn-sm"
             disabled={!!buying || pickedRows.length === 0 || pickedCost > be}
             title={pickedCost > be ? t("{n} short", { n: formatNumber(pickedCost - be) }) : undefined}
             onClick={() => setConfirm(true)}
           >
             {buying ? <Spinner size={12} /> : <ShoppingCart size={13} />}{" "}
             {buying
               ? t("Unlocking {done}/{total}…", buying)
               : t("Unlock {n} · {cost} Blue Essence", { n: pickedRows.length, cost: formatNumber(pickedCost) })}
           </button>
           <label className="flex items-center gap-2 text-[12px] text-grey-muted">
             <input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} />
             {t("Only what I can afford")}
           </label>
           <Select
             size="sm"
             className="w-40 shrink-0"
             value={sort}
             onChange={(v) => setSort(v as Sort)}
             options={[
               { value: "price", label: t("Cheapest first") },
               { value: "name", label: t("By name") },
             ]}
           />
         </div>
  
        {rows.length === 0 ? (
          <div className="flex items-center gap-2 p-5 text-[12px] text-grey-faint">
            <Gem size={14} /> {t("Nothing to show.")}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-px bg-hex-line">
            {rows.map((r) => {
              const ok = r.cost <= be;
              const on = picked.has(r.c.itemId);
              return (
                <button
                  key={r.c.itemId}
                  type="button"
                  disabled={!!buying}
                  onMouseDown={noShiftTextSelect}
                  onClick={(e) => multi.click(e, r.c.itemId)}
                  className={`flex items-center gap-3 px-3 py-2.5 text-left transition-colors ${on ? "bg-gold-5/40" : "bg-hex-bg hover:bg-hex-raised/60"}`}
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${on ? "border-gold-2 bg-gold-4 text-hex-black" : "border-grey-3"}`}>
                    {on && <Check size={11} strokeWidth={3} />}
                  </span>
                  <ChampionIcon id={r.c.itemId} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] text-gold-1">{r.name}</div>
                    <div className="text-[11px] text-grey-faint">
                      {r.shard ? (
                        <span className="text-teal-soft">{t("With your shard: {cost} Blue Essence", { cost: formatNumber(r.cost) })}</span>
                      ) : (
                        t("{cost} Blue Essence", { cost: formatNumber(r.cost) })
                      )}
                      {r.shard && r.price > r.cost && <span className="ml-1 line-through">{formatNumber(r.price)}</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 text-[11px] font-semibold uppercase tracking-wider ${ok ? "text-win" : "text-grey-2"}`}>
                    {ok ? t("Affordable") : t("{n} short", { n: formatNumber(r.cost - be) })}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Panel>
      <p className="text-[11px] text-grey-2">
        {t("Prices come from the client's store. Pick champions and unlock them here; a shard is used when it's cheaper.")}{" "}
        {t("Unlocking everything listed would cost {cost} Blue Essence ({n} affordable one at a time).", { cost: formatNumber(allCost), n: affordable.length })}
      </p>

      <ConfirmDialog
        open={confirm}
        title={t("Unlock {n} champions?", { n: pickedRows.length })}
        confirmLabel={t("Unlock for {cost} Blue Essence", { cost: formatNumber(pickedCost) })}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void buy()}
      >
        <div className="flex flex-col gap-2 text-left">
          <p>{pickedRows.map((r) => `${r.name} (${formatNumber(r.cost)}${r.shard && r.cost < r.price ? ` · ${t("shard")}` : ""})`).join(", ")}</p>
          <p>
            {t("Total: {cost} Blue Essence. Your balance after: {left} Blue Essence. Blue Essence purchases can't be refunded.", {
              cost: formatNumber(pickedCost),
              left: formatNumber(be - pickedCost),
            })}
          </p>
        </div>
      </ConfirmDialog>
    </div>
  );
}

