// Pickers for the Scenario builder: champion, runes, numbers.
import { Modal } from "@/components/Modal";
import { useMemo, useState, type ReactNode } from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import { GameImage } from "@/components/ui";
import { english } from "@/components/EnglishWords";
import { ddImg, type DDChampion, type DDContext } from "@/lib/ddragon";
import { lcuAssetUrl } from "@/lib/assets";
import { styleRows, type Perk, type PerkStyle } from "@/lib/runes";
import { fold } from "@/lib/searchText";
import { t } from "@/i18n";

/** The practice tool target dummy's portrait from the game files. */
export const DUMMY_ICON = "https://raw.communitydragon.org/latest/game/assets/characters/practicetool_targetdummy/hud/dummy_enemy.png";

export function ChampionPickerDialog({
  open,
  champions,
  ctx,
  onPick,
  onClose,
  title,
  allowNone,
}: {
  open: boolean;
  champions: DDChampion[];
  ctx: DDContext;
  onPick: (c: DDChampion | null) => void;
  onClose: () => void;
  title: string;
  allowNone?: string;
}) {
  const [q, setQ] = useState("");
  const s = fold(q.trim());
  const list = useMemo(() => champions.filter((c) => !s || fold(c.name).includes(s) || c.id.toLowerCase().includes(s)), [champions, s]);
  return (
    <Modal open={!!(open)} onClose={onClose} label={title} className="flex h-[min(640px,calc(100vh-64px))] w-[760px] max-w-[calc(100vw-32px)] flex-col">
            <div className="flex items-center justify-between border-b border-hex-line px-4 py-3">
              <h3 className="lol-eyebrow">{english(title)}</h3>
              <button className="text-grey-1 hover:text-gold-1" onClick={onClose} aria-label={t("Close")}>
                <X size={16} />
              </button>
            </div>
            <div className="flex items-center gap-2 border-b border-hex-line p-3">
              <div className="relative w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
                <input autoFocus className="lol-input pl-9" placeholder={t("Search name or ID")} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              {allowNone && (
                <button className="lol-btn-ghost lol-btn-sm" onClick={() => onPick(null)}>
                  <img src={DUMMY_ICON} alt="" className="h-4 w-4" />
                  {allowNone}
                </button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
                {list.map((c) => (
                  <button key={c.id} className="lol-card group text-center" onClick={() => onPick(c)}>
                    <GameImage src={ddImg.square(ctx, c.id)} alt={c.name} className="aspect-square w-full" />
                    <div className="truncate px-1 py-1 text-[11px] text-grey-muted group-hover:text-gold-1">{c.name}</div>
                  </button>
                ))}
              </div>
            </div>
      </Modal>
  );
}

export function Stepper({ value, min, max, onChange, width = "w-12" }: { value: number; min: number; max: number; onChange: (v: number) => void; width?: string }) {
  return (
    <div className="flex items-center border border-grey-3 bg-hex-black">
      <button className="flex h-7 w-6 items-center justify-center text-grey-1 hover:text-gold-1 disabled:opacity-30" aria-label={t("One fewer")} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus size={11} />
      </button>
      <input
        className={`h-7 ${width} border-x border-grey-3 bg-transparent text-center text-[12px] tabular-nums text-gold-1 outline-none`}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value.replace(/[^\d]/g, ""));
          if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
      />
      <button className="flex h-7 w-6 items-center justify-center text-grey-1 hover:text-gold-1 disabled:opacity-30" aria-label={t("One more")} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus size={11} />
      </button>
    </div>
  );
}

function PerkButton({ perk, active, onClick, size = 30, title }: { perk: Perk | undefined; active: boolean; onClick: () => void; size?: number; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title ?? perk?.name}
      className={`shrink-0 rounded-full border transition ${active ? "border-gold-2 opacity-100" : "border-transparent opacity-35 grayscale hover:opacity-80 hover:grayscale-0"}`}
      style={{ width: size, height: size }}
    >
      <GameImage src={lcuAssetUrl(perk?.iconPath)} alt={perk?.name ?? ""} className="h-full w-full" />
    </button>
  );
}

/**
 * Compact rune page: primary style (keystone + 3 rows), secondary style (2
 * picks from different rows) and stat shards. `perks` has 9 entries like the
 * client's selectedPerkIds.
 */
export function RunePicker({
  styles,
  perks: perkList,
  primary,
  sub,
  selected,
  onChange,
}: {
  styles: PerkStyle[];
  perks: Perk[];
  primary: number;
  sub: number;
  selected: number[];
  onChange: (primary: number, sub: number, selected: number[]) => void;
}) {
  const byId = useMemo(() => new Map(perkList.map((p) => [p.id, p])), [perkList]);
  const main = styles.filter((s) => s.slots.some((x) => x.type === "kKeyStone"));
  const p = styles.find((s) => s.id === primary) ?? main[0];
  const s = styles.find((x) => x.id === sub && x.id !== p?.id) ?? main.find((x) => x.id !== p?.id);
  if (!p || !s) return null;
  const pr = styleRows(p);
  const sr = styleRows(s);
  const sel = Array.from({ length: 9 }, (_, i) => selected[i] ?? 0);
  const set = (i: number, id: number) => {
    const next = [...sel];
    next[i] = id;
    onChange(p.id, s.id, next);
  };
  // Secondary: two picks, each from a different row; a third pick replaces the older one.
  const pickSecondary = (rowIndex: number, id: number) => {
    const rowOf = (pid: number) => sr.rows.findIndex((r) => r.includes(pid));
    const [a, b] = [sel[4]!, sel[5]!];
    let next: [number, number];
    if (rowOf(a) === rowIndex) next = [id, b];
    else if (rowOf(b) === rowIndex) next = [a, id];
    else next = [b, id];
    const all = [...sel];
    all[4] = next[0];
    all[5] = next[1];
    onChange(p.id, s.id, all);
  };
  const styleTabs = (current: number, skip: number | null, onPick: (id: number) => void) => (
    <div className="flex gap-1.5">
      {main
        .filter((x) => x.id !== skip)
        .map((x) => (
          <button
            key={x.id}
            onClick={() => onPick(x.id)}
            title={x.name}
            className={`h-8 w-8 rounded-full border p-1 ${x.id === current ? "border-gold-2 bg-gold-6" : "border-grey-3 opacity-50 hover:opacity-100"}`}
          >
            <GameImage src={lcuAssetUrl(x.iconPath)} alt={x.name} className="h-full w-full" />
          </button>
        ))}
    </div>
  );
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] uppercase tracking-[0.08em] text-grey-faint">{p.name}</span>
        </div>
        {styleTabs(p.id, null, (id) => {
          const np = styles.find((x) => x.id === id)!;
          const ns = id === s.id ? main.find((x) => x.id !== id)! : s;
          const r = styleRows(np);
          const next = [...sel];
          next[0] = 0;
          next[1] = next[2] = next[3] = 0;
          if (ns.id !== s.id) next[4] = next[5] = 0;
          // Shards are the same for every style; keep them.
          next[6] = next[6] || (r.shards[0]?.[0] ?? 0);
          onChange(id, ns.id, next);
        })}
        <div className="flex gap-1.5">
          {pr.keystones.map((id) => (
            <PerkButton key={id} perk={byId.get(id)} active={sel[0] === id} size={38} onClick={() => set(0, sel[0] === id ? 0 : id)} />
          ))}
        </div>
        {pr.rows.map((row, i) => (
          <div key={i} className="flex gap-1.5">
            {row.map((id) => (
              <PerkButton key={id} perk={byId.get(id)} active={sel[i + 1] === id} onClick={() => set(i + 1, sel[i + 1] === id ? 0 : id)} />
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2.5">
        <span className="text-[11px] uppercase tracking-[0.08em] text-grey-faint">{s.name}</span>
        {styleTabs(s.id, p.id, (id) => {
          const next = [...sel];
          next[4] = next[5] = 0;
          onChange(p.id, id, next);
        })}
        {sr.rows.map((row, i) => (
          <div key={i} className="flex gap-1.5">
            {row.map((id) => (
              <PerkButton key={id} perk={byId.get(id)} active={sel[4] === id || sel[5] === id} onClick={() => pickSecondary(i, id)} />
            ))}
          </div>
        ))}
        <div className="mt-1 flex flex-col gap-1.5 border-t border-hex-line pt-2">
          {pr.shards.map((row, i) => (
            <div key={i} className="flex gap-1.5">
              {row.map((id) => (
                <PerkButton key={id} perk={byId.get(id)} active={sel[6 + i] === id} size={22} onClick={() => set(6 + i, id)} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="lol-panel">
      <div className="flex h-10 items-center justify-between border-b border-hex-line px-4">
        <h2 className="lol-eyebrow">{english(title)}</h2>
        {actions}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
