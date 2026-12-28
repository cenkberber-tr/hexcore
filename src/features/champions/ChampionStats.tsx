// The champion's card › Stats: the base stats at any level, and beside another champion's at the same one.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Select } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { attackSpeedAtLevel, getMerakiGrowth, getMerakiRangeGrowth, statAtLevel } from "@/lib/abilityData";
import { getChampionDetail, type DDChampionDetail, type DDContext } from "@/lib/ddragon";
import { formatDecimal } from "@/lib/format";
import { patchLabel } from "@/lib/items";
import { formatPercent } from "@/lib/statNames";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t } from "@/i18n";

type RowId = "hp" | "hpregen" | "mp" | "mpregen" | "ad" | "as" | "armor" | "mr" | "speed" | "range";
interface Value {
  value: number;
  growth: string;
}

const DIGITS: Record<RowId, number> = { hp: 0, hpregen: 1, mp: 0, mpregen: 1, ad: 0, as: 3, armor: 0, mr: 0, speed: 0, range: 0 };
const loose = (n: number) => n.toLocaleString(localeTag(), { maximumFractionDigits: 3 });

/** The numbers of one champion; what Data Dragon leaves out comes a moment later from Meraki. */
function useStats(detail: DDChampionDetail | null) {
  const [extra, setExtra] = useState<{ of: string; growth: Partial<Record<string, number>>; range: { perLevel: number; bonus: [number, number] | null } } | null>(null);
  const id = detail?.id;
  useEffect(() => {
    if (!id) return;
    let alive = true;
    void Promise.all([getMerakiGrowth(id).catch(() => ({})), getMerakiRangeGrowth(id).catch(() => ({ perLevel: 0, bonus: null }))]).then(([growth, range]) => alive && setExtra({ of: id, growth, range }));
    return () => {
      alive = false;
    };
  }, [id]);
  return useMemo(() => {
    if (!detail) return null;
    const own = extra?.of === detail.id ? extra : null;
    const s = { ...detail.stats };
    // Data Dragon reports some growth values as 0 by mistake; fill those from Meraki.
    for (const [k, v] of Object.entries(own?.growth ?? {})) {
      const key = k as keyof typeof s;
      if (s[key] === 0 && v && v > 0) s[key] = v;
    }
    const range = own?.range ?? { perLevel: 0, bonus: null };
    return (level: number): Partial<Record<RowId, Value>> => {
      const grows = (base: number, per: number): Value => ({ value: statAtLevel(base, per, level), growth: per ? `+${loose(per)}` : "—" });
      return {
        hp: grows(s.hp, s.hpperlevel),
        hpregen: grows(s.hpregen, s.hpregenperlevel),
        ...(s.mp > 0 ? { mp: grows(s.mp, s.mpperlevel), mpregen: grows(s.mpregen, s.mpregenperlevel) } : {}),
        ad: grows(s.attackdamage, s.attackdamageperlevel),
        as: { value: attackSpeedAtLevel(s.attackspeed, s.attackspeedperlevel, level), growth: s.attackspeedperlevel ? `+${formatPercent(s.attackspeedperlevel, 2)}` : "—" },
        armor: grows(s.armor, s.armorperlevel),
        mr: grows(s.spellblock, s.spellblockperlevel),
        speed: { value: s.movespeed, growth: "—" },
        range: {
          // Some champions gain range with level (Tristana's passive, Gnar).
          value: statAtLevel(s.attackrange, range.perLevel, level) + (range.bonus ? range.bonus[0] + ((range.bonus[1] - range.bonus[0]) * (level - 1)) / 17 : 0),
          growth: range.bonus ? t("{min}–{max} by level", { min: range.bonus[0], max: range.bonus[1] }) : range.perLevel ? `+${loose(Math.round(range.perLevel * 100) / 100)}` : "—",
        },
      };
    };
  }, [detail, extra]);
}

export function ChampionStats({ ctx, detail }: { ctx: DDContext; detail: DDChampionDetail }) {
  const [level, setLevel] = useState(1);
  const { champions } = useDDragonChampions();
  const [otherId, setOtherId] = useSessionState<string>("champions.compare", "");
  const [other, setOther] = useState<DDChampionDetail | null>(null);
  const wanted = otherId && otherId !== detail.id ? otherId : "";
  useEffect(() => {
    if (!wanted) return setOther(null);
    let alive = true;
    getChampionDetail(ctx, wanted)
      .then((d) => alive && setOther(d))
      .catch(() => alive && setOther(null));
    return () => {
      alive = false;
    };
  }, [ctx, wanted]);
  const beside = wanted && other?.id === wanted ? other : null;
  const mine = useStats(detail)!(level);
  const theirs = useStats(beside)?.(level) ?? null;
  const resource = detail.partype || t("Resource");
  const label: Record<RowId, string> = {
    hp: t("Health"),
    hpregen: t("Health regen (per 5 s)"),
    mp: resource,
    mpregen: t("{resource} regen (per 5 s)", { resource }),
    ad: t("Attack damage (AD)"),
    as: t("Attack speed"),
    armor: t("Armor"),
    mr: t("Magic resist"),
    speed: t("Movement speed"),
    range: t("Attack range"),
  };
  const rows = (Object.keys(DIGITS) as RowId[]).filter((id) => mine[id] || theirs?.[id]);
  const written = (id: RowId, v?: Value) => (v ? formatDecimal(v.value, DIGITS[id]) : "—");
  const cols = theirs ? "grid-cols-[minmax(0,1fr)_72px_140px_72px]" : "grid-cols-[minmax(0,1fr)_90px_150px]";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <span className="lol-eyebrow w-[72px] shrink-0 tabular-nums">{t("Level {n}", { n: level })}</span>
        <input type="range" min={1} max={18} value={level} onChange={(e) => setLevel(Number(e.target.value))} aria-label={t("Level")} className="lol-range flex-1" style={{ "--fill": `${((level - 1) / 17) * 100}%` } as CSSProperties} />
        {/* Quick jumps: start, first ultimate rank points and max level. */}
        <div className="flex shrink-0">
          {[1, 6, 11, 16, 18].map((n) => (
            <button key={n} type="button" onClick={() => setLevel(n)} className={`-ml-px h-7 w-8 border text-[11px] tabular-nums transition-colors first:ml-0 ${level === n ? "relative z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"}`}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="flex h-[36px] items-center gap-3">
        <span className="text-[12px] text-grey-faint">{t("Compare with")}</span>
        <Select size="sm" className="w-[200px]" aria-label={t("Compare with")} value={wanted} placeholder={t("Choose a champion")} onChange={setOtherId} options={(champions ?? []).filter((c) => c.id !== detail.id).map((c) => ({ value: c.id, label: c.name }))} />
        {beside && (
          <button type="button" onClick={() => setOtherId("")} aria-label={t("Stop comparing")} title={t("Stop comparing")} className="p-1 text-grey-2 transition-colors hover:text-gold-1">
              <X size={15} />
            </button>
        )}
      </div>
      <div className="border border-hex-line bg-hex-black/50">
        <div className={`grid ${cols} items-center gap-3 border-b border-hex-line px-4 py-2 text-[12px] text-grey-faint`}>
          <span>{t("Stat")}</span>
          <span className="text-right">{theirs ? <span className="flex items-center justify-end" title={detail.name}><ChampionIcon id={Number(detail.key)} size={26} /></span> : t("Value")}</span>
          {theirs ? <span /> : <span className="text-right">{t("Per level")}</span>}
          {theirs && beside && <span title={beside.name}><ChampionIcon id={Number(beside.key)} size={26} /></span>}
        </div>
        {rows.map((id) => {
          const a = mine[id];
          const b = theirs?.[id];
          const [x, y] = [a ? Number(a.value.toFixed(DIGITS[id])) : 0, b ? Number(b.value.toFixed(DIGITS[id])) : 0];
          const ahead = !theirs || !a || !b || x === y ? 0 : x > y ? 1 : 2;
          return (
            <div key={id} className={`grid ${cols} min-h-[36px] items-center gap-3 border-b border-hex-line/60 px-4 text-[13px] tabular-nums last:border-b-0`}>
              <span className="truncate text-grey-1">{label[id]}</span>
              <span className={`text-right ${ahead === 2 ? "text-grey-1" : "font-semibold text-gold-1"}`}>{written(id, a)}</span>
              {theirs ? (
                // Both from the middle outwards, so the longer one is seen at once.
                <span className="flex items-center gap-[2px]">
                  {([[x, 1], [y, 2]] as const).map(([v, side]) => (
                    <span key={side} className={`flex h-[6px] flex-1 bg-hex-black ${side === 1 ? "justify-end" : ""}`}>
                      <span className={`h-full transition-[width] duration-200 ${ahead === side ? "bg-gold-2" : "bg-grey-3"}`} style={{ width: `${(v / Math.max(x, y, 0.001)) * 100}%` }} />
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-right text-grey-faint">{a?.growth}</span>
              )}
              {theirs && <span className={ahead === 1 ? "text-grey-1" : "font-semibold text-gold-1"}>{written(id, b)}</span>}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-grey-2">{t("Base stats of patch {version}. Values at higher levels use the game's growth formula.", { version: patchLabel(ctx.version) })}</p>
    </div>
  );
}
