import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { GameImage, PageHeader } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { useGameData } from "@/lib/gameData";
import type { Perk, PerkStyle } from "@/lib/runes";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { RuneInventory } from "./RuneInventory";

export interface Draft {
  id?: number;
  /** The client's temporary page stays one when it is saved, or it would need a free slot. */
  isTemporary?: boolean;
  name: string;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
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
