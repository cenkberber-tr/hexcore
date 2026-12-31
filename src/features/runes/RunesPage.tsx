import { CollectionBackdrop } from "@/features/collection/parts";
import { useMemo } from "react";
import { X } from "lucide-react";
import { RequiresClient } from "@/components/RequiresClient";
import { GameImage, PageHeader } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { useGameData } from "@/lib/gameData";
import type { Perk, PerkStyle } from "@/lib/runes";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { RuneInventory } from "./RuneInventory";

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
      <CollectionBackdrop />
      <PageHeader title={t("Rune Pages")} />
      <RequiresClient>
        <RunesContent />
      </RequiresClient>
    </>
  );
}
