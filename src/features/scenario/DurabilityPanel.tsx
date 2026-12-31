// Durability, tankiness, reflection (Thornmail/Rammus/Sunfire) and
// event-combination / permutation analysis tab for Scenario Studio.
import { useMemo, type ReactNode } from "react";
import { Flame, Layers, Shield, ShieldAlert, Swords, Timer } from "lucide-react";
import { GameImage, Panel } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import type { ChampionBin } from "@/lib/championBin";
import {
  ATTACKER_PRESETS,
  computeDurability,
  defaultAttackerProfile,
  type AttackerPresetId,
  type AttackerProfile,
  type DefenseLayer,
} from "@/lib/durabilityScenario";
import { formatDecimal, formatNumber } from "@/lib/format";
import type { Item } from "@/lib/items";
import type { Perk } from "@/lib/runes";
import type { ScenarioResult } from "@/lib/scenario";
import { formatPercent } from "@/lib/statNames";
import { useSessionState } from "@/stores/sessionState";
import { ItemIcon } from "@/features/items/ItemParts";
import { Stepper } from "./ScenarioParts";
import { t } from "@/i18n";

export function DurabilityPanel({
  bin,
  alias,
  base,
  ranks,
  itemIds,
  perks,
  stacks,
  spells,
  perkList,
  byId,
  version,
}: {
  bin: ChampionBin;
  alias: string;
  base: ScenarioResult;
  ranks: Record<"Q" | "W" | "E" | "R", number>;
  itemIds: string[];
  perks: number[];
  stacks: Record<string, number>;
  spells: Record<string, { name: string; icon: string | null }> | null;
  perkList: Perk[];
  byId: Map<string, Item>;
  version: string;
}) {
  const [profile, setProfile] = useSessionState<AttackerProfile>("scenario.durabilityProfile", defaultAttackerProfile("adc"));

  const res = useMemo(
    () => computeDurability(bin, alias, base, ranks, itemIds, perks, stacks, profile),
    [bin, alias, base, ranks, itemIds, perks, stacks, profile],
  );

  const perkById = useMemo(() => new Map(perkList.map((p) => [String(p.id), p])), [perkList]);
  const applyPreset = (preset: AttackerPresetId) =>
    setProfile((p) => ({
      ...p,
      preset,
      ...ATTACKER_PRESETS[preset].profile,
    }));

  const setField = <K extends keyof AttackerProfile>(k: K, v: AttackerProfile[K]) => setProfile((p) => ({ ...p, [k]: v }));

  const hasShieldAxis = res.totalShields + res.magicOnlyShields > 0;
  const hasAbilityAxis = !!res.champDefenseNote;
  const hasHealAxis = res.sustainedSelfHeal > 0;
  const hasPenAxis = profile.armorPenPct > 0 || profile.lethality > 0 || profile.magicPenPct > 0 || profile.magicPenFlat > 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Main Durability Test & Attacker Configuration */}
      <Panel title={t("Durability test")} bodyClassName="p-0">
        {/* Preset selector bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-hex-line bg-hex-black/40 px-4 py-2.5">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-client text-grey-faint">{t("Attacker profile")}</span>
          {(Object.keys(ATTACKER_PRESETS) as AttackerPresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`min-h-7 border px-2.5 py-1 font-display text-[10px] font-semibold uppercase tracking-client ${
                profile.preset === id ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
              }`}
              onClick={() => applyPreset(id)}
            >
              {t(ATTACKER_PRESETS[id].label)}
            </button>
          ))}
        </div>

        {/* Fine-tune controls */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-hex-line px-4 py-3 text-[11px] text-grey-1 sm:grid-cols-3 lg:grid-cols-5">
          <NumField label={t("Raw DPS")} value={profile.rawDps} min={50} max={5000} step={50} onChange={(v) => setField("rawDps", v)} />
          <NumField label={t("Physical (%)")} value={profile.physPct} min={0} max={100} step={5} onChange={(v) => setField("physPct", v)} />
          <NumField label={t("Magic (%)")} value={profile.magicPct} min={0} max={100} step={5} onChange={(v) => setField("magicPct", v)} />
          <NumField label={t("True (%)")} value={profile.truePct} min={0} max={100} step={5} onChange={(v) => setField("truePct", v)} />
          <NumField label={t("Crit chance (%)")} value={profile.critChance} min={0} max={100} step={5} onChange={(v) => setField("critChance", v)} />
          <NumField label={t("Armor Pen (%)")} value={profile.armorPenPct} min={0} max={100} step={5} onChange={(v) => setField("armorPenPct", v)} />
          <NumField label={t("Lethality")} value={profile.lethality} min={0} max={120} step={5} onChange={(v) => setField("lethality", v)} />
          <NumField label={t("Magic Pen (%)")} value={profile.magicPenPct} min={0} max={100} step={5} onChange={(v) => setField("magicPenPct", v)} />
          <NumField label={t("Fight window (s)")} value={profile.fightDuration} min={1} max={30} step={1} onChange={(v) => setField("fightDuration", v)} />
          <NumField label={t("Attacker MR")} value={profile.attackerMr} min={0} max={300} step={5} onChange={(v) => setField("attackerMr", v)} />
        </div>

        {/* Toggle strip */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-hex-line bg-hex-black/30 px-4 py-2 text-[11px] text-grey-1">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={profile.grievousWounds} onChange={(e) => setField("grievousWounds", e.target.checked)} />
            <span>{t("Grievous Wounds (-40%)")}</span>
          </label>
          {res.champDefenseNote && (
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={profile.defensiveAbilityActive} onChange={(e) => setField("defensiveAbilityActive", e.target.checked)} />
              <span>
                {t("Defensive ability active")} ({res.champDefenseNote.slot}: {t(res.champDefenseNote.labelKey)})
              </span>
            </label>
          )}
          <div className="ml-auto flex items-center gap-2 text-grey-faint">
            <span>{t("Basic attack share (%)")}</span>
            <Stepper value={profile.aaSharePct} min={0} max={100} width="w-10" onChange={(v) => setField("aaSharePct", v)} />
          </div>
        </div>

        {/* 4 Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <Kpi
            icon={<Shield size={13} className="shrink-0 text-gold-2" />}
            label={t("Total Effective HP")}
            value={formatNumber(Math.round(res.totalEffectiveHp))}
            sub={`${formatNumber(Math.round(res.physEhp))} / ${formatNumber(Math.round(res.magicEhp))}`}
          />
          <Kpi
            icon={<Timer size={13} className="shrink-0 text-[#7fe39a]" />}
            label={t("Survival time")}
            value={t("{s} s", { s: formatDecimal(res.survivalSec, 1) })}
            sub={t("{n} net DPS", { n: formatNumber(Math.round(res.netIncomingDps)) })}
          />
          <Kpi
            icon={<ShieldAlert size={13} className="shrink-0 text-teal-2" />}
            label={t("Damage mitigation")}
            value={formatPercent(res.mitigationPct, 1)}
            sub={`${Math.round(res.effArmor)} / ${Math.round(res.effMr)} ${t("Armor / MR")}`}
          />
          <Kpi
            icon={<Layers size={13} className="shrink-0 text-[#7da6ff]" />}
            label={t("Shields & healing")}
            value={formatNumber(Math.round(res.totalShields + res.sustainedSelfHeal))}
            sub={
              res.magicOnlyShields > 0
                ? t("+{n} magic shield", { n: formatNumber(Math.round(res.magicOnlyShields)) })
                : res.deathsDanceStaggerPct > 0
                  ? t("Death's Dance: {pct}% staggered", { pct: res.deathsDanceStaggerPct })
                  : undefined
            }
          />
        </div>
      </Panel>

      {/* Reflection & Passive Return Damage (Thornmail, Bramble, Rammus W, Sunfire, Hollow Radiance) */}
      <Panel title={t("Reflection & return damage")}>
        {res.reflection.sources.length === 0 ? (
          <p className="text-[12px] text-grey-faint">
            {t("Add Thornmail, Bramble Vest, Sunfire Aegis, or Hollow Radiance (or pick Rammus) to simulate reflected and burn damage dealt back to the attacker.")}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Kpi
                icon={<Swords size={13} className="shrink-0 text-[#f3a15a]" />}
                label={t("Reflect per attack")}
                value={`${formatNumber(Math.round(res.reflection.perHitRaw))} → ${formatNumber(Math.round(res.reflection.perHitNet))}`}
                sub={t("raw → net vs {mr} MR", { mr: profile.attackerMr })}
              />
              <Kpi
                icon={<Flame size={13} className="shrink-0 text-[#7da6ff]" />}
                label={t("Aura / burn DPS")}
                value={`${formatNumber(Math.round(res.reflection.burnDpsRaw))} → ${formatNumber(Math.round(res.reflection.burnDpsNet))}`}
                sub={t("{n} attacks/s taken", { n: formatDecimal(res.reflection.effectiveAttacksPerSec, 2) })}
              />
              <Kpi
                icon={<ShieldAlert size={13} className="shrink-0 text-gold-2" />}
                label={t("Total return damage")}
                value={formatNumber(Math.round(res.reflection.totalReturnNet))}
                sub={t("across {n} hits in fight", { n: Math.round(res.reflection.hitsTaken) })}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {res.reflection.sources.map((src) => (
                <div key={src.id} className="flex items-center gap-2.5 border border-hex-line bg-hex-black/40 p-2.5">
                  {src.source === "item" ? (
                    <ItemIcon version={version} id={src.ref} item={byId.get(src.ref)} size={32} />
                  ) : spells?.[src.ref]?.icon ? (
                    <GameImage src={spells[src.ref]!.icon!} alt="" className="h-8 w-8 shrink-0 border border-gold-4" />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-gold-4 text-[11px] font-bold text-gold-1">{src.ref}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-semibold text-gold-1">{t(src.labelKey)}</div>
                    <div className="text-[11px] text-grey-faint">
                      {src.perHitRaw > 0
                        ? t("{n} magic damage per incoming attack", { n: formatNumber(Math.round(src.perHitRaw)) })
                        : t("{n} magic damage per second", { n: formatNumber(Math.round(src.dpsRaw)) })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Active Defensive Layers */}
      <Panel title={t("Active defensive layers")}>
        {res.layers.length === 0 ? (
          <p className="text-[12px] text-grey-faint">{t("No special defensive items, runes, or abilities active yet. Only base Armor, Magic Resist, and Health apply.")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {res.layers.map((layer) => (
              <LayerCard key={layer.id} layer={layer} byId={byId} version={version} perkById={perkById} spells={spells} />
            ))}
          </div>
        )}
      </Panel>

      {/* Event Combinations & Permutations Matrix (2^k) */}
      <Panel title={t("Event combinations & permutations")} bodyClassName="p-0">
        <div className="border-b border-hex-line bg-hex-black/30 px-4 py-2 text-[11px] text-grey-faint">
          {t("Every combination of active shields, defensive abilities, self-healing, and enemy penetration sorted from highest to lowest survival time.")}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-hex-line text-[10px] uppercase tracking-client text-grey-faint">
                <th className="px-4 py-2 font-semibold">{t("Scenario conditions")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Effective HP")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Survival")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Hits taken")}</th>
                <th className="px-4 py-2 text-right font-semibold">{t("Return dmg")}</th>
              </tr>
            </thead>
            <tbody>
              {res.combinations.map((row) => (
                <tr
                  key={row.id}
                  className={`border-b border-hex-line last:border-0 ${row.isCurrent ? "bg-gold-6/25" : "hover:bg-hex-black/40"}`}
                >
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.isCurrent && (
                        <span className="border border-gold-3 bg-gold-6 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-client text-gold-1">
                          {t("Active")}
                        </span>
                      )}
                      {hasShieldAxis && <CondPill on={row.shieldsOn} label={t("Shields")} />}
                      {hasAbilityAxis && <CondPill on={row.abilityOn} label={res.champDefenseNote!.slot} />}
                      {hasHealAxis && <CondPill on={row.healingOn} label={t("Healing")} />}
                      {hasPenAxis && <CondPill on={!row.penOn} label={row.penOn ? t("Enemy pen") : t("No pen")} invert />}
                      {!hasShieldAxis && !hasAbilityAxis && !hasHealAxis && !hasPenAxis && (
                        <span className="text-[11px] text-grey-1">{t("Base resistances")}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-gold-1">{formatNumber(Math.round(row.effectiveHp))}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#7fe39a]">{t("{s} s", { s: formatDecimal(row.survivalSec, 1) })}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-grey-1">{Math.round(row.hitsSurvived)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-[#7da6ff]">
                    {row.totalReturnDmg > 0 ? formatNumber(Math.round(row.totalReturnDmg)) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Comparison across all 5 Attacker Archetypes */}
      <Panel title={t("Comparison across attacker profiles")} bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[12px]">
            <thead>
              <tr className="border-b border-hex-line text-[10px] uppercase tracking-client text-grey-faint">
                <th className="px-4 py-2 font-semibold">{t("Attacker")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Mitigation")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Effective HP")}</th>
                <th className="px-3 py-2 text-right font-semibold">{t("Survival")}</th>
                <th className="px-4 py-2 text-right font-semibold">{t("Return dmg")}</th>
              </tr>
            </thead>
            <tbody>
              {res.archetypes.map((a) => {
                const selected = a.preset === profile.preset;
                return (
                  <tr
                    key={a.preset}
                    className={`cursor-pointer border-b border-hex-line last:border-0 ${selected ? "bg-gold-6/25" : "hover:bg-hex-black/40"}`}
                    onClick={() => applyPreset(a.preset)}
                  >
                    <td className="px-4 py-2 font-semibold text-gold-1">{t(a.labelKey)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-teal-2">{formatPercent(a.mitigationPct, 1)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-gold-1">{formatNumber(Math.round(a.effectiveHp))}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#7fe39a]">{t("{s} s", { s: formatDecimal(a.survivalSec, 1) })}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-[#7da6ff]">
                      {a.totalReturnDmg > 0 ? formatNumber(Math.round(a.totalReturnDmg)) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function NumField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="truncate text-[10px] uppercase tracking-[0.06em] text-grey-faint">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        className="lol-input h-7 px-2 text-[12px] tabular-nums"
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
        }}
      />
    </label>
  );
}

function CondPill({ on, label, invert }: { on: boolean; label: string; invert?: boolean }) {
  const good = invert ? on : on;
  return (
    <span
      className={`border px-1.5 py-0.5 text-[10px] font-medium ${
        good ? "border-[#7fe39a]/40 bg-[#7fe39a]/10 text-[#7fe39a]" : "border-grey-3 bg-hex-black text-grey-faint line-through"
      }`}
    >
      {label}
    </span>
  );
}

function LayerCard({
  layer,
  byId,
  version,
  perkById,
  spells,
}: {
  layer: DefenseLayer;
  byId: Map<string, Item>;
  version: string;
  perkById: Map<string, Perk>;
  spells: Record<string, { name: string; icon: string | null }> | null;
}) {
  const item = layer.source === "item" ? byId.get(layer.ref) : undefined;
  const perk = layer.source === "rune" ? perkById.get(layer.ref) : undefined;
  const spell = layer.source === "champion" ? spells?.[layer.ref] : undefined;
  const displayName = item?.name ?? perk?.name ?? (spell?.name ? `${spell.name} (${layer.ref})` : t(layer.nameKey, layer.summaryParams));
  const badgeColor =
    layer.category === "shield"
      ? "text-teal-2"
      : layer.category === "heal"
        ? "text-[#7fe39a]"
        : layer.category === "reflect"
          ? "text-[#f3a15a]"
          : "text-gold-1";
  const badgeValue =
    layer.unit === "pct"
      ? formatPercent(layer.value)
      : layer.unit === "shield" || layer.unit === "magicShield" || layer.unit === "heal" || layer.unit === "dmg" || layer.unit === "flat"
        ? formatNumber(Math.round(layer.value))
        : "";

  return (
    <div className="flex items-center gap-2.5 border border-hex-line bg-hex-black/40 p-2.5">
      {layer.source === "item" ? (
        <ItemIcon version={version} id={layer.ref} item={item} size={32} />
      ) : layer.source === "rune" ? (
        <GameImage src={lcuAssetUrl(perk?.iconPath)} alt="" className="h-8 w-8 shrink-0 rounded-full" />
      ) : spell?.icon ? (
        <GameImage src={spell.icon} alt="" className="h-8 w-8 shrink-0 border border-gold-4" />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-gold-4 text-[11px] font-bold text-gold-1">{layer.ref}</span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-semibold text-gold-1">{displayName}</div>
        <div className="truncate text-[11px] text-grey-faint">{t(layer.summaryKey, layer.summaryParams)}</div>
      </div>
      {badgeValue && <span className={`shrink-0 text-[13px] font-bold tabular-nums ${badgeColor}`}>{badgeValue}</span>}
    </div>
  );
}

function Kpi({ icon, label, value, sub }: { icon: ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 border border-hex-line bg-hex-black/40 p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] text-grey-faint">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 truncate font-display text-[16px] font-bold tabular-nums text-gold-1" title={value}>
        {value}
      </div>
      {sub && (
        <div className="truncate text-[11px] tabular-nums text-grey-faint" title={sub}>
          {sub}
        </div>
      )}
    </div>
  );
}
