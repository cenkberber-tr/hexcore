import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { GameImage, PageHeader } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { useGameData } from "@/lib/gameData";
import { defaultPerks, styleRows, type Perk, type PerkStyle } from "@/lib/runes";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { RuneInventory } from "./RuneInventory";

export interface Draft {
  id?: number;
  name: string;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
}

function RuneIcon({
  perk,
  active,
  onClick,
  size = 40,
  round = true,
  detailed = false,
}: {
  perk: Perk | PerkStyle | undefined;
  active: boolean;
  onClick?: () => void;
  size?: number;
  round?: boolean;
  /** Hover text: the long description (as the client shows it) instead of the short one. */
  detailed?: boolean;
}) {
  const desc =
    perk && "shortDesc" in perk ? stripTags((detailed ? perk.longDesc || perk.shortDesc : perk.shortDesc) ?? "").trim() || undefined : undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      title={perk ? `${perk.name}${desc ? `\n${desc}` : ""}` : ""}
      className={`shrink-0 transition ${round ? "rounded-full" : ""} ${active ? "opacity-100 ring-2 ring-gold-2" : "opacity-40 grayscale hover:opacity-80 hover:grayscale-0"}`}
      style={{ width: size, height: size }}
    >
      <GameImage src={perk ? lcuAssetUrl(perk.iconPath) : null} alt={perk?.name ?? ""} className={`h-full w-full ${round ? "rounded-full" : ""}`} />
    </button>
  );
}

/** One centred row of the editor (fixed height, so both columns line up). */
function EditorRow({ children, h }: { children: React.ReactNode; h: string }) {
  return <div className={`flex items-center justify-center gap-7 ${h}`}>{children}</div>;
}

/** The rune page editor: primary and secondary paths side by side, shards below. Also used in champion select. */
export function Editor({ draft, onChange, styles, perks, detailed }: { draft: Draft; onChange: (d: Draft) => void; styles: PerkStyle[]; perks: Map<number, Perk>; detailed: boolean }) {
  const byId = new Map(styles.map((s) => [s.id, s]));
  const primary = byId.get(draft.primaryStyleId);
  const secondary = byId.get(draft.subStyleId);
  const p = styleRows(primary);
  const s = styleRows(secondary);
  const sel = draft.selectedPerkIds;
  const set = (i: number, id: number) => onChange({ ...draft, selectedPerkIds: sel.map((x, j) => (j === i ? id : x)) });

  const pickPrimary = (id: number) => {
    if (id === draft.primaryStyleId) return;
    const sub = id === draft.subStyleId ? styles.find((x) => x.id !== id)!.id : draft.subStyleId;
    onChange({ ...draft, primaryStyleId: id, subStyleId: sub, selectedPerkIds: defaultPerks(byId.get(id)!, byId.get(sub)!) });
  };
  const pickSecondary = (id: number) => {
    if (id === draft.subStyleId || id === draft.primaryStyleId) return;
    const rows = styleRows(byId.get(id)).rows;
    onChange({ ...draft, subStyleId: id, selectedPerkIds: [...sel.slice(0, 4), rows[0]![0]!, rows[1]![0]!, ...sel.slice(6)] });
  };
  // Secondary: two runes from two different rows; picking a third row drops the older pick.
  const secondaryRowOf = (id: number) => s.rows.findIndex((r) => r.includes(id));
  const pickSub = (id: number) => {
    const [a, b] = [sel[4]!, sel[5]!];
    if (id === a || id === b) return;
    const row = secondaryRowOf(id);
    let next: [number, number];
    if (secondaryRowOf(a) === row) next = [id, b];
    else if (secondaryRowOf(b) === row) next = [a, id];
    else next = [b, id];
    onChange({ ...draft, selectedPerkIds: [...sel.slice(0, 4), next[0], next[1], ...sel.slice(6)] });
  };

  // Two equal, centred columns with fixed row heights, so the secondary rows
  // line up with the primary path's minor rows and the shards sit under them.
  const Row = EditorRow;
  return (
    <div className="grid grid-cols-2 gap-8">
      <div className="flex flex-col items-center">
        <div className="lol-eyebrow mb-3">{t("Primary path")}</div>
        <Row h="h-12">
          {styles.map((st) => (
            <RuneIcon key={st.id} perk={st} active={st.id === draft.primaryStyleId} onClick={() => pickPrimary(st.id)} size={34} />
          ))}
        </Row>
        <div className="my-3 h-px w-4/5 bg-hex-line" />
        <Row h="h-20">
          {p.keystones.map((id) => (
            <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[0] === id} onClick={() => set(0, id)} size={60} />
          ))}
        </Row>
        {p.rows.map((row, ri) => (
          <Row key={ri} h="h-16">
            {row.map((id) => (
              <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[ri + 1] === id} onClick={() => set(ri + 1, id)} size={44} />
            ))}
          </Row>
        ))}
      </div>
      <div className="flex flex-col items-center">
        <div className="lol-eyebrow mb-3">{t("Secondary path")}</div>
        <Row h="h-12">
          {styles
            .filter((st) => st.id !== draft.primaryStyleId)
            .map((st) => (
              <RuneIcon key={st.id} perk={st} active={st.id === draft.subStyleId} onClick={() => pickSecondary(st.id)} size={34} />
            ))}
        </Row>
        <div className="my-3 h-px w-4/5 bg-hex-line" />
        {/* Same height as the keystone row on the left, so the rows below align. */}
        <div className="h-20" />
        {s.rows.map((row, ri) => (
          <Row key={ri} h="h-16">
            {row.map((id) => (
              <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[4] === id || sel[5] === id} onClick={() => pickSub(id)} size={44} />
            ))}
          </Row>
        ))}
      </div>
      <div className="col-span-2 flex flex-col items-center border-t border-hex-line pt-4">
        <div className="lol-eyebrow mb-3">{t("Shards")}</div>
        <div className="flex flex-col gap-2.5">
          {p.shards.map((row, ri) => (
            <Row key={ri} h="h-9">
              {row.map((id) => (
                <RuneIcon key={`${ri}-${id}`} detailed={detailed} perk={perks.get(id)} active={sel[ri + 6] === id} onClick={() => set(ri + 6, id)} size={30} />
              ))}
            </Row>
          ))}
        </div>
      </div>
    </div>
  );
}

/** "Show detailed descriptions", remembered on this computer (shared by the Runes page and champion select). */
export function useRuneDetailsPref(): [boolean, (v: boolean) => void] {
  const [details, setDetails] = useState(() => {
    try {
      return localStorage.getItem("hexcore.rune-details") === "1";
    } catch {
      return false;
    }
  });
  const toggle = (v: boolean) => {
    setDetails(v);
    try {
      localStorage.setItem("hexcore.rune-details", v ? "1" : "0");
    } catch {
      /* storage unavailable: keep it for this session */
    }
  };
  return [details, toggle];
}

/** The page's nine runes with their full descriptions. */
export function RuneDescriptions({ draft, perks, className = "" }: { draft: Draft; perks: Map<number, Perk>; className?: string }) {
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {draft.selectedPerkIds.map((id, i) => {
        const perk = perks.get(id);
        if (!perk) return null;
        return (
          <div key={`${i}-${id}`} className="flex gap-3">
            <GameImage src={lcuAssetUrl(perk.iconPath)} alt={perk.name} className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0">
              <div className="text-[13px] text-gold-1">{perk.name}</div>
              <p className="whitespace-pre-line text-[12px] leading-relaxed text-grey-muted">{stripTags(perk.longDesc || perk.shortDesc || "")}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Rune pages as the Collection's Runes tab (no page header). */
export function RunesContent() {
  const [focusRuneId, setFocusRuneId] = useSessionState<number | null>("runes.focusId", null);
  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");

  const focusedPerk = useMemo(
    () => (focusRuneId ? perksQ.data?.find((p) => p.id === focusRuneId) ?? null : null),
    [focusRuneId, perksQ.data],
  );
  const focusedStyle = useMemo(
    () => (!focusedPerk && focusRuneId ? stylesQ.data?.styles.find((s) => s.id === focusRuneId) ?? null : null),
    [focusedPerk, focusRuneId, stylesQ.data],
  );
  const focused = focusedPerk ?? focusedStyle;

  return (
    <div className="flex flex-col gap-[14px]">
      {focused && (
        <div className="lol-panel-gold flex items-start gap-3.5 px-4 py-3">
          <GameImage
            src={lcuAssetUrl(focused.iconPath)}
            alt={focused.name}
            className="h-11 w-11 shrink-0 rounded-full border border-gold-4 bg-hex-black/70 p-0.5"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-display text-[14px] font-bold text-gold-1">{focused.name}</span>
              <span className="lol-chip text-[10px]">{t("Runes")}</span>
            </div>
            {focusedPerk && (
              <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-grey-1">
                {stripTags(focusedPerk.longDesc || focusedPerk.shortDesc || "")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFocusRuneId(null)}
            aria-label={t("Close")}
            className="shrink-0 p-1 text-grey-2 transition-colors hover:text-gold-1"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <RuneInventory />
    </div>
  );
}

export default function RunesPage() {
  return (
    <>
      <PageHeader title={t("Rune Pages")} />
      <RequiresClient>
        <RunesContent />
      </RequiresClient>
    </>
  );
}
