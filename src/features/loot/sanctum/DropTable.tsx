// What a banner can give and how often, tier by tier, in the client's words and layout. Hexcore's
// own: how much of each tier you have, and a search in the long B-tier list.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Search } from "lucide-react";
import { Checkbox, GameImage, Spinner } from "@/components/ui";
import { sanctumPath, tableOf, type IsOwned, type Lookup, type SanctumBanner, type SanctumContent, type SanctumOdds, type SanctumReward } from "@/lib/sanctum";
import { fold } from "@/lib/searchText";
import { t } from "@/i18n";
import { clientText } from "../names";
import { askContent } from "./data";
import { PageLayer, percentText, rarityOf, rewardArt, rewardName, SANCTUM_BG, STATIC_ART } from "./parts";

/** `joined`: the S tier's things come together, so they stand side by side and only the skin names the odds. */
function Item({ item, gem, joined }: { item: SanctumReward; gem: string | null; joined: boolean }) {
  const small = item.kind === "currency" || item.kind === "title";
  const art = rewardArt(item);
  return (
    <div
      title={rewardName(item)}
      className={`relative h-[182px] w-[182px] shrink-0 overflow-hidden border bg-hex-black/50 ${joined ? "ml-[-1px]" : ""} ${item.owned ? "border-gold-2 shadow-[0_0_4px_rgb(var(--gold-2))]" : "border-gold-5"}`}
    >
      {sanctumPath(art) && <GameImage src={art} alt="" className={small ? "absolute inset-x-0 top-0 mx-auto h-[133px] w-[143px] object-contain" : "h-full w-full object-contain"} />}
      <div className="absolute inset-x-0 bottom-0 flex h-[90px] flex-col items-center justify-end bg-[linear-gradient(transparent,rgba(0,0,0,.8)_47%,rgba(0,0,0,.9))] px-[5px] pb-[8px] text-center text-[14px] leading-[20px] tracking-[0.025em] text-gold-1">
        <span className="line-clamp-2">{rewardName(item)}</span>
      </div>
      {(!joined || item.kind === "skin" || item.kind === "currency" || item.owned) && <span
        className={`absolute left-[5px] top-[5px] flex h-[16px] min-w-[16px] items-center justify-center rounded-[2px] border border-hex-black/50 px-[4px] text-[12px] font-medium tracking-[0.05em] text-hex-black ${item.owned ? "bg-gold-3" : "bg-grey-1"}`}
        title={item.owned ? t("Owned") : undefined}
      >
        {item.owned ? <Check size={12} strokeWidth={3} /> : percentText(item.odds)}
      </span>}
      {item.chase && item.kind === "skin" && gem && <img src={gem} alt="" className="absolute right-[4px] top-[4px] h-[22px] w-[22px]" />}
      {item.kind === "chroma" && <img src={`${STATIC_ART}/images/icons/chroma-icon.png`} alt="" className="absolute right-[4px] top-[4px] h-[20px] w-[20px]" />}
    </div>
  );
}

function Tier({ title, odds, colour, notes, lead, high, owned, children }: { /** Stands over the highlighted line. */ lead?: string; title?: string; odds?: number; colour?: string; notes: string[]; high?: string; owned?: [number, number]; children: ReactNode }) {
  return (
    <section className="flex">
      <div className="min-h-[217px] w-[237px] shrink-0 border-r-2 border-t-2 border-gold-5 pt-[25px]">
        {title && (
          <h3 className="px-[25px] pb-[5px] font-display text-[18px] client-caps font-bold leading-[22px] tracking-[0.05em]" style={{ color: colour }}>
            {title} <span className="whitespace-nowrap">({percentText(odds ?? 0)})</span>
          </h3>
        )}
        {lead && <p className="px-[25px] pb-[16px] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{lead}</p>}
        {high && <p className="px-[25px] py-[4px] font-display text-[12px] font-bold leading-[16px] tracking-[0.025em] text-[#c49b67]">{high}</p>}
        {notes.filter(Boolean).map((n) => (
          <p key={n} className="px-[25px] pb-[16px] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
            {n}
          </p>
        ))}
        {owned && owned[1] > 0 && <p className="px-[25px] pb-[10px] text-[12px] tabular-nums text-gold-2">{t("{n} of {total} owned", { n: owned[0], total: owned[1] })}</p>}
      </div>
      <div className="min-w-0 flex-1 border-t-2 [border-image:linear-gradient(90deg,rgb(var(--gold-5))_50%,transparent)_1]">{children}</div>
    </section>
  );
}

const Grid = ({ items, gem, joined = false }: { items: SanctumReward[]; gem: string | null; joined?: boolean }) => (
  <div className={`flex w-[800px] flex-wrap gap-y-[20px] py-[10px] ${joined ? "pl-[11px]" : "gap-x-[15px] pl-[10px]"}`}>
    {items.map((i) => (
      <Item key={i.key} item={i} gem={gem} joined={joined} />
    ))}
  </div>
);

const share = (items: SanctumReward[]): [number, number] => [items.filter((i) => i.owned).length, items.length];

export function DropTable({ banner, name, odds, look, owns, onClose }: { banner: SanctumBanner; name: string; odds: SanctumOdds | undefined; look: Lookup; owns: IsOwned; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);
  // The few things the game data has no list for.
  const [extra, setExtra] = useState<Record<string, SanctumContent>>({});
  useEffect(() => {
    if (!odds) return;
    let alive = true;
    const missing = [odds.sTierRewards, odds.aTierRewards].flatMap((x) => x.mainDrops).filter((d) => d.type !== "CURRENCY" && !look(d.itemInstanceId));
    for (const d of missing) void askContent(d.itemInstanceId).then((c) => alive && c && setExtra((e) => ({ ...e, [d.itemInstanceId]: c })));
    return () => {
      alive = false;
    };
  }, [odds, look]);
  const table = useMemo(() => {
    if (!odds) return null;
    const find: Lookup = (id) => look(id) ?? extra[id];
    const of = (x: SanctumOdds["sTierRewards"]) => ({ odds: x.odds, main: tableOf(x.mainDrops, odds, find, owns), rest: tableOf(x.fallbackDrops, odds, find, owns) });
    return { s: of(odds.sTierRewards), a: of(odds.aTierRewards), b: of(odds.bTierRewards) };
  }, [odds, look, owns, extra]);
  const wanted = fold(query.trim());
  const rows = useMemo(() => (table ? table.b.main.filter((r) => r.name && !(missingOnly && r.owned) && (!wanted || fold(r.name).includes(wanted))) : []), [table, wanted, missingOnly]);
  const gem = rarityOf(banner.bannerSkin.rarity).gem;
  const text = clientText;
  return (
    <PageLayer label={text("banner_drop_rates")} onClose={onClose} art={SANCTUM_BG}>
      <div className="relative flex h-full flex-col">
        <h2 className="client-caps h-[110px] shrink-0 pt-[20px] text-center font-display text-[30px] font-bold leading-[65px] tracking-[0.05em] text-gold-1">{text("banner_drop_rates")}</h2>
        {!table ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner size={32} />
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pb-[40px] [scrollbar-gutter:stable]">
            <Tier
              title={text("banner_tier_s")}
              odds={table.s.odds}
              colour="#c49b67"
              high={text("banner_drop_rates_tier_s_pity_guarantee", { threshold: banner.chasePityThreshold })}
              lead={text("banner_drop_rates_tier_s_bundle", { name })}
              notes={[text("banner_drop_rates_tier_s_desc", { odds: percentText(table.s.odds), threshold: banner.chasePityThreshold })]}
            >
              <Grid items={table.s.main} gem={gem} joined />
            </Tier>
            {table.s.rest.length > 0 && (
              <Tier notes={[text("banner_drop_rates_tier_s_fallback_desc", { name })]}>
                <Grid items={table.s.rest} gem={null} />
              </Tier>
            )}
            <Tier
              title={text("banner_tier_a")}
              odds={table.a.odds}
              colour="#b693d3"
              owned={share(table.a.main)}
              notes={[text("banner_drop_rates_tier_a_desc", { odds: percentText(table.a.odds), threshold: banner.highlightPityThreshold }), text("banner_drop_rates_tier_a_probability_scaling_desc")]}
            >
              <Grid items={table.a.main} gem={gem} />
            </Tier>
            {table.a.rest.length > 0 && (
              <Tier notes={[text("banner_drop_rates_tier_a_fallback_desc")]}>
                <Grid items={table.a.rest} gem={null} />
              </Tier>
            )}
            <Tier
              title={text("banner_tier_b")}
              odds={table.b.odds}
              colour="rgb(var(--gold-1))"
              owned={share(table.b.main)}
              notes={[
                text("banner_drop_rates_tier_b_desc", { odds: percentText(table.b.odds) }),
                table.b.main.some((r) => r.bonus > 0) ? text("banner_drop_rates_tier_b_bonus_mythic_essence_desc") : "",
                text("banner_drop_rates_disclaimer"),
              ]}
            >
              {/* Stays in sight over the hundreds of rows under it. */}
              <div className="sticky top-0 z-[1] flex items-center gap-[20px] bg-hex-black p-[12px]">
              <label className="flex h-[30px] w-[240px] items-center gap-[6px] border border-gold-4 bg-hex-black px-[8px] transition-colors focus-within:border-gold-3">
                <Search size={13} className="shrink-0 text-gold-1" />
                <input className="min-w-0 flex-1 bg-transparent text-[13px] text-gold-1 outline-none placeholder:text-grey-2" placeholder={t("Search")} spellCheck={false} value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <Checkbox checked={missingOnly} onChange={setMissingOnly} label={t("Only what I don't have")} />
              </div>
              <ul className="grid min-h-[260px] grid-cols-2 content-start gap-x-[16px] px-[12px]">
                {rows.map((r) => (
                  <li key={r.key} className="flex h-[25px] items-center gap-[8px] text-[12px] text-grey-1 [contain-intrinsic-size:auto_25px] [content-visibility:auto]">
                    <span className={`flex h-[16px] min-w-[52px] shrink-0 items-center justify-center rounded-[2px] text-[11px] font-semibold tabular-nums text-hex-black ${r.owned ? "bg-gold-3" : "bg-grey-1"}`}>
                      {r.owned ? <Check size={11} strokeWidth={3} aria-label={t("Owned")} /> : percentText(r.odds)}
                    </span>
                    <span className="truncate" title={rewardName(r)}>
                      {rewardName(r)}
                    </span>
                  </li>
                ))}
                {rows.length === 0 && <li className="col-span-2 py-[20px] text-[12px] text-grey-2">{t("Nothing found.")}</li>}
              </ul>
            </Tier>
          </div>
        )}
      </div>
    </PageLayer>
  );
}
