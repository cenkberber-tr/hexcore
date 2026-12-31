// Pieces shared by the Items page and the Scenario builder: item icons, the
// item picker, the six build slots, stat totals and change lists.
import { Modal } from "@/components/Modal";
import { useId, useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Plus, Search, X, Zap } from "lucide-react";
import { GameImage } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { english } from "@/components/EnglishWords";
import { itemIconUrl, wordDiff, type Item, type ItemCategory, type ItemChange, type StatKey } from "@/lib/items";
import { formatStat, statLabel, STAT_ORDER } from "@/lib/statNames";
import { formatNumber } from "@/lib/format";
import { fold } from "@/lib/searchText";
import { t, tk } from "@/i18n";

export const CATEGORY_LABEL: Record<ItemCategory, string> = {
  legendary: tk("Legendary"),
  epic: tk("Epic"),
  basic: tk("Basic"),
  boots: tk("Boots (items)"),
  starter: tk("Starter"),
  support: tk("Support"),
  consumable: tk("Consumables"),
  trinket: tk("Trinkets"),
};
/** Categories ordered from 0 gold upward: trinkets, consumables, support, then the shop's tiers. */
export const OTHER_CATEGORIES: ItemCategory[] = ["trinket", "consumable", "support"];
export const MAIN_CATEGORIES: ItemCategory[] = ["starter", "basic", "boots", "epic", "legendary"];
export const CATEGORY_ORDER: ItemCategory[] = [...OTHER_CATEGORIES, ...MAIN_CATEGORIES];

/** The stat icons the game uses in tooltips and the shop. */
const STAT_ICON = (name: string) => `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/assets/ux/fonts/texticons/lol/statsicon/${name}.png`;

/**
 * Data Dragon tags offered as filters, grouped like the in-game shop:
 * attack, magic, defense, utility. `icon: null` uses a drawn icon.
 */
export const TAG_FILTERS: { tag: string; label: string; icon: string | null; group: number }[] = [
  { tag: "Damage", label: tk("Attack Damage"), icon: STAT_ICON("scalead"), group: 0 },
  { tag: "AttackSpeed", label: tk("Attack Speed"), icon: STAT_ICON("scaleas"), group: 0 },
  { tag: "CriticalStrike", label: tk("Critical Strike"), icon: STAT_ICON("scalecrit"), group: 0 },
  { tag: "ArmorPenetration", label: tk("Armor Penetration"), icon: STAT_ICON("scaleapen"), group: 0 },
  { tag: "LifeSteal", label: tk("Life Steal"), icon: STAT_ICON("scalels"), group: 0 },
  { tag: "OnHit", label: tk("On-hit effects"), icon: STAT_ICON("onhit"), group: 0 },
  { tag: "SpellDamage", label: tk("Ability Power"), icon: STAT_ICON("scaleap"), group: 1 },
  { tag: "MagicPenetration", label: tk("Magic Penetration"), icon: STAT_ICON("scalempen"), group: 1 },
  { tag: "Mana", label: tk("Mana"), icon: STAT_ICON("scalemana"), group: 1 },
  { tag: "ManaRegen", label: tk("Mana Regen"), icon: STAT_ICON("scalemanaregen"), group: 1 },
  { tag: "Health", label: tk("Health"), icon: STAT_ICON("scalehealth"), group: 2 },
  { tag: "HealthRegen", label: tk("Health Regen"), icon: STAT_ICON("scalehpregen"), group: 2 },
  { tag: "Armor", label: tk("Armor"), icon: STAT_ICON("scalearmor"), group: 2 },
  { tag: "SpellBlock", label: tk("Magic Resist"), icon: STAT_ICON("scalemr"), group: 2 },
  { tag: "AbilityHaste", label: tk("Ability Haste"), icon: STAT_ICON("scaleah"), group: 3 },
  { tag: "NonbootsMovement", label: tk("Move Speed"), icon: STAT_ICON("scalems"), group: 3 },
  { tag: "Tenacity", label: tk("Tenacity"), icon: STAT_ICON("scaletenacity"), group: 3 },
  { tag: "SpellVamp", label: tk("Omnivamp"), icon: STAT_ICON("scalesv"), group: 3 },
  { tag: "Active", label: tk("Active"), icon: null, group: 3 },
];

/**
 * Stat filters as icon buttons, like the in-game shop: the name shows on
 * hover, and the chosen ones are listed in words next to the label.
 */
export function StatFilters({ tags, selected, onToggle }: { tags: typeof TAG_FILTERS; selected: string[]; onToggle: (tag: string) => void }) {
  const groups = [...new Set(tags.map((f) => f.group))];
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {groups.map((g) => (
        <div key={g} className="flex items-center gap-[3px]">
          {tags
            .filter((f) => f.group === g)
            .map((f) => {
              const on = selected.includes(f.tag);
              return (
                <button
                  key={f.tag}
                  title={t(f.label)}
                  aria-label={t(f.label)}
                  aria-pressed={on}
                  onClick={() => onToggle(f.tag)}
                  className={`flex h-7 w-7 items-center justify-center border transition ${
                    on ? "border-gold-2 bg-gold-6 shadow-[inset_0_0_8px_rgb(var(--gold-2)/0.35)]" : "border-grey-3 bg-hex-black opacity-70 hover:border-gold-4 hover:opacity-100"
                  }`}
                >
                  {f.icon ? <img src={f.icon} alt="" draggable={false} className="h-[18px] w-[18px]" /> : <Zap size={14} className="text-gold-2" />}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}

export function ItemIcon({
  version,
  item,
  id,
  size = 40,
  className = "",
  tip = true,
}: {
  version: string;
  item?: Item;
  id?: string;
  size?: number;
  className?: string;
  /** Show the name on hover; off where a richer hover card takes over. */
  tip?: boolean;
}) {
  const iid = item?.raw ?? item?.id ?? id ?? "";
  return (
    <div className={`shrink-0 overflow-hidden border border-gold-5 bg-hex-black ${className}`} style={{ width: size, height: size }} title={tip ? item?.name : undefined}>
      {iid && <GameImage src={itemIconUrl(item?.version ?? version, iid)} alt={item?.name ?? iid} className="h-full w-full" />}
    </div>
  );
}

export function matchesSearch(item: Item, q: string) {
  const s = fold(q.trim());
  return !s || item.search.includes(s) || item.id === s;
}

/** Search + category list of items in a dialog; picks one. */
export function ItemPickerDialog({
  open,
  items,
  version,
  onPick,
  onClose,
  title = t("Choose an item"),
}: {
  open: boolean;
  items: Item[];
  version: string;
  onPick: (item: Item) => void;
  onClose: () => void;
  title?: string;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<ItemCategory | "all">("all");
  const searching = q.trim().length > 0;
  const list = useMemo(
    () =>
      items.filter(
        (i) => matchesSearch(i, q) && (searching || (cat === "all" ? !["consumable", "trinket"].includes(i.category) : i.category === cat)),
      ),
    [items, q, searching, cat],
  );
  const cats = CATEGORY_ORDER.filter((c) => items.some((i) => i.category === c));
  return (
    <Modal open={!!(open)} onClose={onClose} label={title ?? ""} className="flex h-[min(640px,calc(100vh-64px))] w-[760px] max-w-[calc(100vw-32px)] flex-col">
            <div className="flex items-center justify-between border-b border-hex-line px-4 py-3">
              <h3 className="lol-eyebrow">{english(title)}</h3>
              <button className="text-grey-1 hover:text-gold-1" onClick={onClose} aria-label={t("Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-hex-line p-3">
              <div className="relative w-56">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
                <input autoFocus className="lol-input pl-9" placeholder={t("Search items")} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <Chip active={cat === "all"} onClick={() => setCat("all")}>
                {t("All")}
              </Chip>
              {cats.map((c) => (
                <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
                  {t(CATEGORY_LABEL[c])}
                </Chip>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
                {list.map((i) => (
                  <button key={i.id} className="lol-card flex items-center gap-2 p-1.5 text-left" onClick={() => onPick(i)}>
                    <ItemIcon version={version} item={i} size={34} />
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] text-gold-1">{i.name}</span>
                      <span className="block text-[11px] tabular-nums text-gold-3">{formatNumber(i.gold.total)}</span>
                    </span>
                  </button>
                ))}
              </div>
              {list.length === 0 && <div className="p-10 text-center text-[12px] text-grey-faint">{t("No items match.")}</div>}
            </div>
      </Modal>
  );
}

/** A group of filters with a small label above it. `grow` takes the free width. */
export function FilterRow({ label, children, grow, extra }: { label: string; children: ReactNode; grow?: boolean; extra?: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${grow ? "flex-1 basis-[420px]" : ""}`}>
      <div className="flex h-4 min-w-0 items-center gap-2">
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-grey-faint">{label}</span>
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Joined buttons for one choice out of several; `fill` spreads them over the row. */
export function Segmented<T extends string>({ options, value, onChange, fill }: { options: { id: T; label: string }[]; value: string; onChange: (v: T) => void; fill?: boolean }) {
  // The gold highlight slides to the chosen option.
  const highlight = useId();
  const reduceMotion = useReduceMotion();
  return (
    <div className={`flex flex-wrap gap-y-1 ${fill ? "w-full" : ""}`}>
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={`relative -ml-px h-8 whitespace-nowrap border border-grey-3 bg-hex-black px-3 font-display text-[10px] font-semibold uppercase tracking-client transition-colors first:ml-0 ${fill ? "flex-1" : ""} ${
            value === o.id ? "z-10 text-gold-1" : "text-grey-1 hover:text-gold-1"
          }`}
        >
          {value === o.id && (
            <motion.span
              layoutDependency={0} layoutId={highlight}
              className="absolute -inset-px border border-gold-3 bg-gold-6"
              transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE }}
            />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Chip({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`h-7 border px-2.5 font-display text-[10px] font-semibold uppercase tracking-client ${
        active ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
      }`}
    >
      {children}
    </button>
  );
}

/** Six item slots. Click a slot to pick, ✕ to empty it. */
export function BuildSlots({
  items,
  byId,
  shop,
  version,
  onChange,
  size = 52,
}: {
  items: string[];
  byId: Map<string, Item>;
  shop: Item[];
  version: string;
  onChange: (items: string[]) => void;
  size?: number;
}) {
  const [picking, setPicking] = useState<number | null>(null);
  const slots = Array.from({ length: 6 }, (_, i) => items[i] ?? "");
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {slots.map((id, i) => {
          const item = id ? byId.get(id) : undefined;
          return (
            <div key={i} className="group relative">
              <button
                className={`flex items-center justify-center border ${item ? "border-gold-4" : "border-dashed border-grey-3 hover:border-gold-4"} bg-hex-black`}
                style={{ width: size, height: size }}
                onClick={() => setPicking(i)}
                title={item?.name ?? t("Add an item")}
              >
                {item ? <ItemIcon version={version} item={item} size={size - 2} className="border-0" /> : <Plus size={16} className="text-grey-2" />}
              </button>
              {item && (
                <button
                  className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center border border-grey-3 bg-hex-black text-grey-1 hover:text-loss group-hover:flex"
                  onClick={() => onChange(slots.map((s, k) => (k === i ? "" : s)))}
                  aria-label={t("Remove")}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <ItemPickerDialog
        open={picking !== null}
        items={shop}
        version={version}
        onClose={() => setPicking(null)}
        onPick={(it) => {
          const next = [...slots];
          next[picking ?? 0] = it.id;
          onChange(next);
          setPicking(null);
        }}
      />
    </>
  );
}

/** Stat totals as rows (label, value, optional bar). */
export function StatRows({ totals, max, extra }: { totals: Partial<Record<StatKey, number>>; max?: Partial<Record<StatKey, number>>; extra?: (k: StatKey) => ReactNode }) {
  const keys = STAT_ORDER.filter((k) => totals[k]);
  if (!keys.length) return <div className="text-[12px] text-grey-faint">{t("No stats.")}</div>;
  return (
    <div className="flex flex-col gap-1.5">
      {keys.map((k) => (
        <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <span className="truncate text-[12px] text-grey-1">{statLabel(k)}</span>
          <span className="text-right text-[13px] font-semibold tabular-nums text-gold-1">
            {formatStat(k, totals[k]!)}
            {extra?.(k)}
          </span>
          {max?.[k] ? (
            <div className="col-span-2 h-1 bg-hex-black">
              <div className="h-full bg-gradient-to-r from-gold-4 to-gold-2" style={{ width: `${Math.min(100, (totals[k]! / max[k]!) * 100)}%` }} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Up is good for stats and bad for price. */
function Delta({ from, to, invert, k }: { from: number | null; to: number | null; invert?: boolean; k: StatKey | null }) {
  const up = (to ?? 0) > (from ?? 0);
  const good = invert ? !up : up;
  return (
    <span className="tabular-nums">
      <span className="text-grey-faint">{from === null ? "—" : formatStat(k, from)}</span>
      <span className="mx-1.5 text-grey-2">→</span>
      <span className={good ? "text-[#5fd17a]" : "text-loss"}>{to === null ? "—" : formatStat(k, to)}</span>
    </span>
  );
}

/** Old text with the removed words marked, then new text with the added words marked. */
export function TextDiff({ from, to }: { from: string; to: string }) {
  const parts = useMemo(() => wordDiff(from, to), [from, to]);
  const side = (skip: "add" | "del", mark: string) =>
    parts
      .filter((p) => p.type !== skip)
      .map((p, i) =>
        p.type === "same" ? (
          <span key={i}>{p.text}</span>
        ) : (
          <mark key={i} className={`rounded-[2px] px-px ${mark}`}>
            {p.text}
          </mark>
        ),
      );
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 gap-y-1.5 border-l-2 border-hex-line2 pl-3 text-[12px] leading-relaxed">
      <span className="pt-px text-[10px] font-semibold uppercase tracking-[0.08em] text-loss/80">{t("Old")}</span>
      <div className="whitespace-pre-line text-grey-2">{side("add", "bg-loss/20 text-[#ff8a8a] line-through decoration-loss/70")}</div>
      <span className="pt-px text-[10px] font-semibold uppercase tracking-[0.08em] text-[#7fe39a]/80">{t("New")}</span>
      <div className="whitespace-pre-line text-grey-1">{side("del", "bg-[#5fd17a]/20 text-[#9af0b0]")}</div>
    </div>
  );
}

/** One item's changes in one patch. */
/** `older`: the patch the changes are from, for the old recipe's icons (default: `version`). */
export function ChangeList({ changes, byId, version, older }: { changes: ItemChange[]; byId: Map<string, Item>; version: string; older?: string }) {
  return (
    <div className="flex flex-col gap-1.5 text-[12px]">
      {changes.map((c, i) => {
        switch (c.kind) {
          case "added":
            return (
              <div key={i} className="text-[#7fe39a]">
                {t("Added to the shop")}
              </div>
            );
          case "removed":
            return (
              <div key={i} className="text-loss">
                {t("Removed from the shop")}
              </div>
            );
          case "renamed":
            return (
              <div key={i} className="text-grey-1">
                {t("Renamed")}: <span className="text-grey-faint">{c.from}</span> → <span className="text-gold-1">{c.to}</span>
              </div>
            );
          case "gold":
            return (
              <div key={i} className="flex justify-between gap-3">
                <span className="text-grey-1">{t("Cost")}</span>
                <Delta from={c.from} to={c.to} invert k={null} />
              </div>
            );
          case "stat":
            return (
              <div key={i} className="flex justify-between gap-3">
                <span className="text-grey-1">{c.key ? statLabel(c.key) : c.label.replace(/[-+]?%?\d+(?:[.,]\d+)?%?/, "").trim()}</span>
                <Delta from={c.from} to={c.to} k={c.key} />
              </div>
            );
          case "recipe":
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-grey-1">{t("Recipe")}</span>
                {c.from.map((id, k) => (
                  <ItemIcon key={`a${k}`} version={older ?? version} id={id} item={byId.get(id)} size={20} className="opacity-50" />
                ))}
                <span className="text-grey-2">→</span>
                {c.to.map((id, k) => (
                  <ItemIcon key={`b${k}`} version={version} id={id} item={byId.get(id)} size={20} />
                ))}
              </div>
            );
          case "text":
            return (
              <div key={i} className="flex flex-col gap-1">
                <span className="text-grey-1">{t("Passive / active")}</span>
                <TextDiff from={c.from} to={c.to} />
              </div>
            );
        }
      })}
    </div>
  );
}
