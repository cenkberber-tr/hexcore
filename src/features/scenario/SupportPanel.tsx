// Support, healing, shielding and survivability results tab for Scenario Studio.
import { useMemo, type ReactNode } from "react";
import { Heart, Shield, Sparkles } from "lucide-react";
import { GameImage, Panel } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { calcLabelTr } from "@/lib/calcNames";
import { splitName, type ChampionBin } from "@/lib/championBin";
import { formatNumber } from "@/lib/format";
import type { Item } from "@/lib/items";
import type { Perk } from "@/lib/runes";
import type { ScenarioResult, Slot } from "@/lib/scenario";
import { computeSupport, type SupportOptions } from "@/lib/supportScenario";
import { formatPercent } from "@/lib/statNames";
import { useSessionState } from "@/stores/sessionState";
import { ItemIcon } from "@/features/items/ItemParts";
import { Stepper } from "./ScenarioParts";
import { t, useLang } from "@/i18n";

export function SupportPanel({
  bin,
  base,
  ranks,
  itemIds,
  perks,
  stacks,
  spells,
  perkList,
  byId,
  version,
  abilitiesActions,
  levelUpGrid,
}: {
  bin: ChampionBin;
  base: ScenarioResult;
  ranks: Record<"Q" | "W" | "E" | "R", number>;
  itemIds: string[];
  perks: number[];
  stacks: Record<string, number>;
  spells: Record<string, { name: string; icon: string | null }> | null;
  perkList: Perk[];
  byId: Map<string, Item>;
  version: string;
  abilitiesActions?: ReactNode;
  levelUpGrid?: ReactNode;
}) {
  const lang = useLang();
  const [opts, setOpts] = useSessionState<SupportOptions>("scenario.supportOpts", {
    selfTarget: false,
    targetHpPct: 60,
    grievousWounds: false,
  });

  const sup = useMemo(
    () => computeSupport(bin, base, ranks, itemIds, perks, stacks, opts),
    [bin, base, ranks, itemIds, perks, stacks, opts],
  );

  const perkById = useMemo(() => new Map(perkList.map((p) => [String(p.id), p])), [perkList]);
  const calcName = (raw: string) => (lang === "tr" ? calcLabelTr(raw) : null) ?? splitName(raw);
  const slots: Slot[] = ["P", "Q", "W", "E", "R"];
  const fmtPerSec = (n: number) => t("{n} / s", { n: formatNumber(Math.round(n)) });

  return (
    <div className="flex flex-col gap-5">
      {/* Support summary & scenario controls (controls live inside body so Panel h-10 header stays clean) */}
      <Panel title={t("Support & survivability")} bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hex-line bg-hex-black/40 px-4 py-2.5 text-[11px] text-grey-1">
          <div className="flex border border-grey-3 bg-hex-black">
            <button
              type="button"
              className={`px-2.5 py-1 font-display text-[10px] font-semibold uppercase tracking-client ${!opts.selfTarget ? "bg-gold-6 text-gold-1" : "text-grey-2 hover:text-gold-1"}`}
              onClick={() => setOpts((o) => ({ ...o, selfTarget: false }))}
            >
              {t("Ally")}
            </button>
            <button
              type="button"
              className={`px-2.5 py-1 font-display text-[10px] font-semibold uppercase tracking-client ${opts.selfTarget ? "bg-gold-6 text-gold-1" : "text-grey-2 hover:text-gold-1"}`}
              onClick={() => setOpts((o) => ({ ...o, selfTarget: true }))}
            >
              {t("Self")}
            </button>
          </div>
          <label className="flex items-center gap-2">
            <span>{t("Target HP (%)")}</span>
            <Stepper value={opts.targetHpPct} min={1} max={100} width="w-10" onChange={(targetHpPct) => setOpts((o) => ({ ...o, targetHpPct }))} />
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={opts.grievousWounds}
              onChange={(e) => setOpts((o) => ({ ...o, grievousWounds: e.target.checked }))}
            />
            <span>{t("Grievous Wounds (-40%)")}</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <Kpi
            icon={<Heart size={13} className="shrink-0 text-[#7fe39a]" />}
            label={t("Total healing")}
            value={formatNumber(Math.round(sup.totalHeal))}
            sub={sup.hps > 0 ? fmtPerSec(sup.hps) : undefined}
          />
          <Kpi
            icon={<Shield size={13} className="shrink-0 text-teal-2" />}
            label={t("Total shielding")}
            value={formatNumber(Math.round(sup.totalShield))}
            sub={sup.sps > 0 ? fmtPerSec(sup.sps) : undefined}
          />
          <Kpi
            icon={<Sparkles size={13} className="shrink-0 text-gold-2" />}
            label={t("Heal & Shield Power")}
            value={formatPercent(sup.effectiveHsp)}
            sub={`×${formatNumber(Math.round(sup.healMult * 100) / 100)} / ×${formatNumber(Math.round(sup.shieldMult * 100) / 100)}`}
          />
          <Kpi
            icon={<Shield size={13} className="shrink-0 text-gold-3" />}
            label={t("Effective HP")}
            value={`${formatNumber(Math.round(sup.selfPhysEhp))} / ${formatNumber(Math.round(sup.selfMagicEhp))}`}
            sub={t("Physical / Magic")}
          />
        </div>
      </Panel>

      {/* Abilities — matches Damage tab's exact header, rank bars, cooldown format & icon badge geometry */}
      <Panel title={t("Abilities")} actions={abilitiesActions} bodyClassName="p-0">
        {levelUpGrid}
        {sup.rows.length === 0 ? (
          <p className="p-4 text-[12px] text-grey-faint">{t("No healing or shielding calculations found in this champion's ability files.")}</p>
        ) : (
          slots.map((slot) => {
            const list = sup.rows.filter((x) => x.slot === slot);
            if (!list.length) return null;
            const sp = spells?.[slot];
            const rank = slot === "P" ? null : ranks[slot];
            const max = slot === "R" ? 3 : 5;
            const cd = list[0]?.cd ?? null;
            return (
              <div key={slot} className="flex gap-3 border-b border-hex-line px-4 py-3 last:border-0">
                <div className="relative h-11 w-11 shrink-0 self-start">
                  {sp?.icon ? <GameImage src={sp.icon} alt="" className="h-11 w-11 border border-gold-4" /> : <div className="h-11 w-11 border border-grey-3" />}
                  <span className="absolute -bottom-1 -right-1 border border-gold-4 bg-hex-black px-1 font-display text-[10px] font-bold text-gold-1">{slot}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="truncate text-[13px] font-semibold text-gold-1">{sp?.name ?? slot}</span>
                    {rank !== null && (
                      <span className="flex shrink-0 items-center gap-1" title={t("Rank {n}", { n: rank })}>
                        {Array.from({ length: max }, (_, i) => (
                          <span key={i} className={`h-2.5 w-4 border ${i < rank ? "border-gold-3 bg-gold-3" : "border-grey-3 bg-hex-black"}`} />
                        ))}
                      </span>
                    )}
                    {cd !== null && (
                      <span className="text-[11px] tabular-nums text-grey-faint">
                        {t("{s} s cooldown", { s: formatNumber(Math.round(cd * 10) / 10) })}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex max-w-[620px] flex-col gap-1">
                    {list.map((row) => (
                      <div key={row.calc} className="flex items-center gap-2 text-[12px]">
                        <span className="min-w-0 flex-1 truncate text-grey-1" title={calcName(row.calc)}>
                          {calcName(row.calc)}
                          {row.partial && (
                            <span className="ml-1 text-[10px] text-grey-faint" title={t("Part of this formula wasn't read from the game files; the number may be low.")}>
                              ≈
                            </span>
                          )}
                        </span>
                        <span className="w-14 shrink-0 text-right tabular-nums text-grey-faint">{formatNumber(Math.round(row.raw))}</span>
                        <span className="shrink-0 text-grey-faint">→</span>
                        <span className={`w-14 shrink-0 text-right font-semibold tabular-nums ${row.kind === "heal" ? "text-[#7fe39a]" : "text-teal-2"}`}>
                          {formatNumber(Math.round(row.effective))}
                        </span>
                        <span className="w-20 shrink-0 text-right text-[11px] tabular-nums text-grey-faint">
                          {row.perSec !== null ? fmtPerSec(row.perSec) : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </Panel>

      {/* Support Items, Runes & Team Buffs */}
      {(sup.procs.length > 0 || sup.buffs.length > 0) && (
        <Panel title={t("Support items & runes")}>
          <div className="flex flex-col gap-2">
            {sup.procs.map((p) => {
              const item = p.source === "item" ? byId.get(p.id) : null;
              const perk = p.source === "rune" ? perkById.get(p.id) : null;
              return (
                <div key={`${p.source}-${p.id}`} className="flex items-center gap-3 border border-hex-line bg-hex-black px-3 py-2">
                  {item ? (
                    <ItemIcon version={version} item={item} size={28} />
                  ) : perk ? (
                    <GameImage src={lcuAssetUrl(perk.iconPath)} alt="" className="h-7 w-7 shrink-0" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-gold-1">{item?.name ?? perk?.name ?? p.id}</div>
                    {p.note && <div className="truncate text-[10px] text-grey-faint">{t(p.note)}</div>}
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className={`text-[13px] font-semibold ${p.kind === "heal" ? "text-[#7fe39a]" : "text-teal-2"}`}>
                      {formatNumber(Math.round(p.effective))}
                    </div>
                    <div className="text-[10px] text-grey-faint">{p.kind === "heal" ? t("Heal") : t("Shield")}</div>
                  </div>
                </div>
              );
            })}
            {sup.buffs.map((b) => {
              const item = byId.get(b.itemId);
              return (
                <div key={b.itemId} className="flex items-center gap-3 border border-hex-line bg-hex-black px-3 py-2">
                  {item && <ItemIcon version={version} item={item} size={28} />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-gold-1">{item?.name ?? b.itemId}</div>
                    <div className="truncate text-[11px] text-grey-1">{t(b.summary)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}

function Kpi({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border border-hex-line bg-hex-black p-2.5">
      <div className="flex items-center gap-1.5 font-display text-[10px] font-semibold uppercase tracking-client text-grey-faint">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 truncate font-display text-[16px] font-bold tabular-nums text-gold-1" title={value}>
        {value}
      </div>
      {sub && <div className="truncate text-[10px] tabular-nums text-grey-faint">{sub}</div>}
    </div>
  );
}
