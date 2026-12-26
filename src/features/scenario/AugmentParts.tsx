// Game mode and augments for the Scenario builder (ARAM: Mayhem and Arena).
import { Modal } from "@/components/Modal";
import { useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Search, Sparkles, Trash2, X } from "lucide-react";
import { GameImage, Select, Spinner } from "@/components/ui";
import { english } from "@/components/EnglishWords";
import { lcuAssetUrl } from "@/lib/assets";
import type { AbilitySlot, Augment, AugmentMode, AugmentStat, Rarity } from "@/lib/augments";
import type { CalcStats } from "@/lib/championBin";
import type { StatKey } from "@/lib/items";
import { formatPercent, formatStat, statLabel, STAT_ORDER } from "@/lib/statNames";
import { fold } from "@/lib/searchText";
import { localeTag, t, tk } from "@/i18n";
import { Stepper } from "./ScenarioParts";

export type GameMode = "sr" | "aram" | AugmentMode;

export const MODES: { id: GameMode; label: string }[] = [
  { id: "sr", label: tk("Summoner's Rift") },
  { id: "aram", label: tk("Howling Abyss") },
  { id: "mayhem", label: tk("ARAM: Mayhem") },
  { id: "arena", label: tk("Arena") },
];

/** A chosen augment. `stats` set: entered by hand (replaces what was read from the data). */
export interface ScnAugment {
  id: number;
  level: number;
  /** Bound ability slot for ability-bound ARAM: Mayhem augments (mutually exclusive: one slot per augment). */
  abilitySlot?: AbilitySlot;
  stats?: AugmentStat[];
}

export const MAX_AUGMENTS = 6;

const levelStats = (level: number): CalcStats => ({
  level,
  ap: 0,
  ad: 0,
  baseAd: 0,
  armor: 0,
  baseArmor: 0,
  mr: 0,
  baseMr: 0,
  hp: 0,
  baseHp: 0,
  mana: 0,
  baseMana: 0,
  attackSpeed: 0,
  bonusAttackSpeed: 0,
  moveSpeed: 0,
  critChance: 0,
  critDamage: 1.75,
  lethality: 0,
  range: 0,
});

/** The stat gains of the chosen augments at the champion's current level. */
export function augmentStats(chosen: ScnAugment[], list: Augment[] | null | undefined, champLevel = 11): AugmentStat[] {
  if (!list) return chosen.flatMap((c) => c.stats ?? []);
  const byId = new Map(list.map((a) => [a.id, a]));
  const cs = levelStats(champLevel);
  return chosen.flatMap((c) => c.stats ?? byId.get(c.id)?.stats(c.level, cs) ?? []);
}

/** Canonical IDs of chosen augments that are still using automatic effects (not manually overridden). */
export function augmentDynamicIds(chosen: ScnAugment[], list: Augment[] | null | undefined): string[] {
  if (!list) return [];
  const byId = new Map(list.map((a) => [a.id, a]));
  const ids: string[] = [];
  for (const c of chosen) {
    if (c.stats) continue;
    const amId = byId.get(c.id)?.amId;
    if (amId) ids.push(amId);
  }
  return ids;
}

const RARITY_STYLE: Record<Rarity, { text: string; border: string; label: string }> = {
  prismatic: { text: "text-[#d2b4ff]", border: "border-[#a77bff]", label: tk("Prismatic") },
  gold: { text: "text-gold-1", border: "border-gold-3", label: tk("Gold") },
  silver: { text: "text-grey-1", border: "border-grey-2", label: tk("Silver") },
};

export function ModePicker({ mode, onChange }: { mode: GameMode; onChange: (m: GameMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          title={t(m.label)}
          className={`min-h-8 border px-2 py-1 font-display text-[10px] font-semibold uppercase leading-tight tracking-client ${mode === m.id ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"}`}
          onClick={() => onChange(m.id)}
        >
          {t(m.label)}
        </button>
      ))}
    </div>
  );
}

function statText(s: AugmentStat) {
  if (s.amp) {
    const label = s.bonusOnly ? t("bonus {stat}", { stat: statLabel(s.stat) }) : statLabel(s.stat);
    return `+${formatPercent(s.value * 100)} ${label}`;
  }
  return `+${formatStat(s.stat, s.value)} ${statLabel(s.stat)}`;
}

export function AugmentList({
  mode,
  chosen,
  augments,
  strings,
  spells,
  champId,
  champLevel = 11,
  champRange,
  loading,
  onChange,
}: {
  mode: AugmentMode;
  chosen: ScnAugment[];
  augments: Augment[] | null;
  strings?: Record<string, string>;
  spells?: Record<string, { name: string; icon: string | null }>;
  champId?: string;
  champLevel?: number;
  champRange?: number;
  loading: boolean;
  onChange: (next: ScnAugment[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  const byId = useMemo(() => new Map((augments ?? []).map((a) => [a.id, a])), [augments]);
  const isMelee = champRange !== undefined && champRange <= 300;
  const pool = useMemo(
    () => (augments ?? []).filter((a) => a.mode === mode && !(isMelee && a.rangedOnly)),
    [augments, mode, isMelee],
  );
  const hasAramMayhemData = useMemo(() => mode === "mayhem" && pool.some((a) => a.fromAramMayhem), [mode, pool]);
  const cs = useMemo(() => levelStats(champLevel), [champLevel]);
  const set = (i: number, patch: Partial<ScnAugment>) => onChange(chosen.map((c, k) => (k === i ? { ...c, ...patch } : c)));

  return (
    <div className="flex flex-col gap-2">
      {chosen.length === 0 && <p className="text-[12px] text-grey-faint">{mode === "arena" ? t("Add the augments you took in Arena.") : t("Add the augments you took in ARAM: Mayhem.")}</p>}
      {chosen.map((c, i) => {
        const a = byId.get(c.id);
        const style = RARITY_STYLE[a?.rarity ?? "silver"];
        const auto = a?.stats(c.level, cs) ?? [];
        const stats = c.stats ?? auto;
        const boundSlot: AbilitySlot | undefined = a?.abilityBound ? (c.abilitySlot ?? "Q") : undefined;
        const boundSpell = boundSlot
          ? spells?.[boundSlot]?.name
            ? `${spells[boundSlot]!.name} (${boundSlot})`
            : boundSlot
          : undefined;
        const desc = a?.desc(c.level, cs, strings, boundSpell) ?? "";
        const note = c.stats
          ? null
          : a?.hasDynamicEffect
            ? t("Dynamic augment effect is calculated automatically from your stats.")
            : a?.borrowed && auto.length
              ? t("Values from the Arena version; ARAM: Mayhem may differ.")
              : !auto.length
                ? t("No flat stat gains on this augment. Add stats by hand if needed.")
                : null;
        return (
          <div key={`${c.id}-${i}`} className={`border bg-hex-black p-2 ${style.border}`}>
            <div className="flex items-center gap-2.5">
              {a ? <GameImage src={lcuAssetUrl(a.icon)} alt="" className="h-9 w-9 shrink-0" /> : <div className="h-9 w-9 shrink-0 border border-grey-3" />}
              <div className="min-w-0 flex-1">
                <div className={`truncate text-[13px] font-semibold ${style.text}`}>{a?.name ?? `#${c.id}`}</div>
                <div className="text-[10px] uppercase tracking-client text-grey-faint">{t(style.label)}</div>
              </div>
              {a && a.maxLevel > 1 && (
                <div className="flex shrink-0 items-center gap-1.5" title={t("Augment level")}>
                  <span className="text-[10px] text-grey-faint">{t("Level")}</span>
                  <Stepper value={c.level} min={1} max={a.maxLevel} width="w-7" onChange={(level) => set(i, { level })} />
                </div>
              )}
              <button type="button" className="shrink-0 text-grey-2 hover:text-loss" onClick={() => onChange(chosen.filter((_, k) => k !== i))} aria-label={t("Remove")} title={t("Remove")}>
                <Trash2 size={13} />
              </button>
            </div>
            {a?.abilityBound && boundSlot && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-[46px]">
                <span className="text-[10px] uppercase tracking-client text-grey-faint">{t("Bound ability")}</span>
                <div className="flex border border-grey-3 bg-hex-black">
                  {(["Q", "W", "E", "R"] as AbilitySlot[]).map((slot) => {
                    const active = boundSlot === slot;
                    const spName = spells?.[slot]?.name;
                    return (
                      <button
                        key={slot}
                        type="button"
                        title={spName ? `${spName} (${slot})` : slot}
                        className={`h-6 w-7 font-display text-[11px] font-bold ${active ? "bg-gold-6 text-gold-1" : "text-grey-2 hover:text-gold-1"}`}
                        onClick={() => set(i, { abilitySlot: slot })}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
                {spells?.[boundSlot]?.name && (
                  <span className="min-w-0 truncate text-[11px] text-gold-2">{spells[boundSlot]!.name}</span>
                )}
              </div>
            )}
            {desc && <p className="mt-1.5 pl-[46px] text-[11px] leading-snug text-grey-1">{desc}</p>}
            <StatEditor
              stats={stats}
              manual={!!c.stats}
              note={note}
              onChange={(next) => set(i, { stats: next })}
              onReset={c.stats ? () => set(i, { stats: undefined }) : undefined}
            />
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {chosen.length < MAX_AUGMENTS && (
          <button type="button" className="lol-btn-ghost lol-btn-sm self-start" disabled={!augments} onClick={() => setPicking(true)}>
            {loading ? <Spinner size={12} /> : <Plus size={12} />} {loading ? t("Loading") : t("Add augment")}
          </button>
        )}
        {hasAramMayhemData && (
          <span className="text-[10px] text-grey-faint">{t("ARAM: Mayhem data: arammayhem.com (CC BY 4.0)")}</span>
        )}
      </div>
      <AugmentPickerDialog
        open={picking}
        augments={pool}
        strings={strings}
        champId={champId}
        champStats={cs}
        taken={new Set(chosen.map((c) => c.id))}
        onClose={() => setPicking(false)}
        onPick={(a) => {
          onChange([...chosen, { id: a.id, level: 1, abilitySlot: a.abilityBound ? "Q" : undefined }]);
          setPicking(false);
        }}
      />
    </div>
  );
}

function StatEditor({
  stats,
  manual,
  note,
  onChange,
  onReset,
}: {
  stats: AugmentStat[];
  manual: boolean;
  note: string | null;
  onChange: (next: AugmentStat[]) => void;
  onReset?: () => void;
}) {
  const [stat, setStat] = useState<StatKey>("ad");
  const [amount, setAmount] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 flex flex-col gap-1.5 pl-[46px]">
      <div className="flex flex-wrap items-center gap-1.5">
        {stats.map((s, k) => (
          <span key={k} className="flex items-center gap-1 border border-hex-line2 bg-hex-black px-1.5 py-0.5 text-[11px] text-gold-1">
            {statText(s)}
            <button type="button" className="text-grey-2 hover:text-loss" onClick={() => onChange(stats.filter((_, j) => j !== k))} aria-label={t("Remove")} title={t("Remove")}>
              <X size={10} />
            </button>
          </span>
        ))}
        <button type="button" className="text-[11px] text-grey-1 underline-offset-2 hover:text-gold-1 hover:underline" onClick={() => setOpen((o) => !o)}>
          {t("Add stat")}
        </button>
        {onReset && (
          <button type="button" className="flex items-center gap-1 text-[11px] text-grey-faint hover:text-gold-1" onClick={onReset} title={t("Back to the values read from the game data")}>
            <RotateCcw size={10} /> {t("Reset")}
          </button>
        )}
      </div>
      {note && !manual && <p className="text-[10px] text-grey-faint">{note}</p>}
      {open && (
        <form
          className="flex max-w-[420px] items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = Number(amount.replace(",", "."));
            if (!v) return;
            onChange([...stats, { stat, value: v }]);
            setAmount("");
            setOpen(false);
          }}
        >
          <Select
            className="min-w-0 flex-1"
            buttonClassName="text-[12px]"
            size="xs"
            aria-label={t("Stats")}
            value={stat}
            onChange={(v) => setStat(v as StatKey)}
            options={STAT_ORDER.filter((k) => !["gp10", "cdr", "hpRegen", "manaRegen"].includes(k)).map((k) => ({
              value: k,
              label: statLabel(k),
            }))}
          />
          <input autoFocus className="lol-input h-7 w-20 shrink-0 text-[12px]" placeholder="+0" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button className="lol-btn-ghost lol-btn-sm shrink-0" type="submit" disabled={!Number(amount.replace(",", "."))}>
            {t("Add")}
          </button>
        </form>
      )}
    </div>
  );
}

function AugmentPickerDialog({
  open,
  augments,
  strings,
  champId,
  champStats,
  taken,
  onPick,
  onClose,
}: {
  open: boolean;
  augments: Augment[];
  strings?: Record<string, string>;
  champId?: string;
  champStats: CalcStats;
  taken: Set<number>;
  onPick: (a: Augment) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [rarity, setRarity] = useState<Rarity | "synergy" | null>(null);
  useEffect(() => {
    if (!open) {
      setQ("");
      setRarity(null);
    }
  }, [open]);

  const hasSynergy = useMemo(
    () => !!champId && augments.some((a) => a.synergyChamps?.includes(champId)),
    [augments, champId],
  );
  const loc = localeTag();
  const s = fold(q.trim());
  const list = useMemo(() => {
    return augments.filter((a) => {
      if (s) {
        return (
          fold(a.name).includes(s) ||
          a.key.toLowerCase().includes(s) ||
          (a.amId?.replace(/_/g, " ").includes(s) ?? false)
        );
      }
      if (rarity === "synergy") return !!champId && !!a.synergyChamps?.includes(champId);
      if (rarity) return a.rarity === rarity;
      return true;
    });
  }, [augments, s, loc, rarity, champId]);

  return (
    <Modal open={!!(open)} onClose={onClose} label={t("Choose augment")} className="flex h-[min(640px,calc(100vh-64px))] w-[780px] max-w-[calc(100vw-32px)] flex-col">
            <div className="flex items-center justify-between border-b border-hex-line px-4 py-3">
              <h3 className="lol-eyebrow">{english(t("Choose augment"))}</h3>
              <button type="button" className="text-grey-1 hover:text-gold-1" onClick={onClose} aria-label={t("Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-hex-line p-3">
              <div className="relative min-w-[200px] flex-1 sm:max-w-[260px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
                <input autoFocus className="lol-input pl-9" placeholder={t("Search")} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              {([null, "prismatic", "gold", "silver"] as (Rarity | null)[]).map((r) => (
                <button
                  key={r ?? "all"}
                  type="button"
                  className={`h-9 shrink-0 border px-3 font-display text-[11px] font-semibold uppercase tracking-client ${rarity === r ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 text-grey-1 hover:text-gold-1"}`}
                  onClick={() => setRarity(r)}
                >
                  {r ? t(RARITY_STYLE[r].label) : t("All")}
                </button>
              ))}
              {hasSynergy && (
                <button
                  type="button"
                  className={`flex h-9 shrink-0 items-center gap-1.5 border px-3 font-display text-[11px] font-semibold uppercase tracking-client ${rarity === "synergy" ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 text-grey-1 hover:text-gold-1"}`}
                  onClick={() => setRarity(rarity === "synergy" ? null : "synergy")}
                >
                  <Sparkles size={12} className="shrink-0 text-gold-2" />
                  {t("Synergy")}
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                {list.map((a) => {
                  const st = RARITY_STYLE[a.rarity];
                  const gains = a.stats(1, champStats);
                  const desc = a.desc(1, champStats, strings);
                  const isTaken = taken.has(a.id);
                  const isSynergy = !!champId && !!a.synergyChamps?.includes(champId);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={isTaken}
                      data-disabled={isTaken || undefined}
                      className={`lol-card group flex items-start gap-2 border p-2 text-left disabled:cursor-not-allowed disabled:opacity-40 ${st.border}`}
                      title={desc || gains.map(statText).join(", ") || undefined}
                      onClick={() => onPick(a)}
                    >
                      <GameImage src={lcuAssetUrl(a.icon)} alt="" className="h-9 w-9 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className={`min-w-0 flex-1 truncate text-[12px] font-semibold leading-tight ${st.text} group-hover:text-gold-1`}>{a.name}</span>
                          {a.abilityBound && (
                            <span
                              title={t("Binds to one chosen ability (Q, W, E, or R)")}
                              className="shrink-0 border border-grey-3 px-1 text-[9px] uppercase tracking-client text-grey-faint"
                            >
                              {t("Ability")}
                            </span>
                          )}
                          {isSynergy && (
                            <span title={t("Strong synergy with this champion")} className="shrink-0 text-gold-2">
                              <Sparkles size={11} />
                            </span>
                          )}
                        </div>
                        {desc ? (
                          <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-grey-faint">{desc}</div>
                        ) : gains.length > 0 ? (
                          <div className="mt-0.5 truncate text-[10px] text-grey-faint">{gains.map(statText).join(", ")}</div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
              {list.length === 0 && <p className="p-4 text-center text-[12px] text-grey-faint">{t("Nothing found.")}</p>}
            </div>
      </Modal>
  );
}
