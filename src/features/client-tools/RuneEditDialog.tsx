// Edit runes without leaving champion select: the loadout's rune block grows into this dialog
// (the same morph as elsewhere) with the Runes page's editor. It edits the selected page when it
// is yours to edit; otherwise the app's page ("Hexcore"), created if needed. Saving
// makes the page active. With auto runes on, the app's page keeps following the draft.
import { useEffect, useMemo, useState } from "react";
import { Info, PenLine } from "lucide-react";
import { MorphDialog, MorphDialogHeader, type Morph } from "@/components/MorphDialog";
import { Spinner } from "@/components/ui";
import { Editor, RuneDescriptions, useRuneDetailsPref, type Draft } from "@/features/runes/RunesPage";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { defaultPerks, savePage, type Perk, type PerkStyle, type RunePage } from "@/lib/runes";
import { useAutomation } from "@/stores/automation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export const APP_RUNE_PAGE = "Hexcore";

export function RuneEditDialog({
  morph,
  pages,
  currentPage,
  onSaved,
}: {
  morph: Morph;
  pages: RunePage[];
  currentPage: RunePage | undefined;
  onSaved: () => void;
}) {
  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");
  const perks = useMemo(() => new Map((perksQ.data ?? []).map((p) => [p.id, p])), [perksQ.data]);
  const styles = useMemo(() => [...(stylesQ.data?.styles ?? [])].sort((a, b) => a.id - b.id), [stylesQ.data]);
  const autoRunes = useAutomation((s) => s.autoRunes);
  const [details, setDetails] = useRuneDetailsPref();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  // Each opening starts from the page as it is now.
  useEffect(() => {
    if (!morph.open || !styles.length) return;
    const appPage = pages.find((p) => p.isEditable && p.name === APP_RUNE_PAGE);
    const target = currentPage?.isEditable ? currentPage : appPage;
    if (target) {
      setDraft({ id: target.id, name: target.name, primaryStyleId: target.primaryStyleId, subStyleId: target.subStyleId, selectedPerkIds: [...target.selectedPerkIds] });
    } else {
      // Not editable (a default page) and no app page yet: a new app page, starting from what is selected.
      const from = currentPage && currentPage.selectedPerkIds.length === 9 ? currentPage : null;
      setDraft({
        name: APP_RUNE_PAGE,
        primaryStyleId: from?.primaryStyleId ?? styles[0]!.id,
        subStyleId: from?.subStyleId ?? styles[1]!.id,
        selectedPerkIds: from ? [...from.selectedPerkIds] : defaultPerks(styles[0]!, styles[1]!),
      });
    }
    // Only when it opens: a refetch while editing must not reset the edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [morph.open, styles.length]);

  const isAppPage = draft?.name === APP_RUNE_PAGE;

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await savePage({ ...draft, name: draft.name.trim() || APP_RUNE_PAGE });
      notify.success(t("Rune page saved"), draft.name);
      onSaved();
      morph.hide();
    } catch (e) {
      notify.error(t("Could not save the rune page"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <MorphDialog morph={morph} label={t("Edit runes")} className="h-[min(720px,100%)] w-[min(1000px,100%)]">
      <MorphDialogHeader icon={<PenLine size={14} className="text-gold-2" />} title={t("Edit runes")} extra={draft?.name} onClose={morph.hide} />
      {!draft || !perks.size ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner size={22} />
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-3 border-b border-hex-line px-5 py-2.5">
            <input
              className="lol-input min-w-0 flex-1"
              maxLength={50}
              value={draft.name}
              disabled={isAppPage && !!draft.id}
              title={isAppPage ? t("The app's page keeps its name so auto runes can find it.") : undefined}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          {/* Editor, and with details on, the nine runes explained beside it. */}
          <div className={`grid min-h-0 flex-1 ${details ? "grid-cols-[minmax(0,1fr)_320px]" : "grid-cols-1"}`}>
            <div className="min-h-0 overflow-y-auto px-6 py-5">
              <div className="mx-auto max-w-[640px]">
                <Editor draft={draft} onChange={setDraft} styles={styles} perks={perks} detailed={details} />
              </div>
            </div>
            {details && (
              <div className="min-h-0 overflow-y-auto border-l border-hex-line bg-hex-black/30 px-4 py-4">
                <RuneDescriptions draft={draft} perks={perks} />
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-hex-line px-5 py-3">
            <div className="flex min-w-0 flex-col gap-1">
              <label className="flex items-center gap-2 text-[12px] text-grey-muted">
                <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
                {t("Show detailed descriptions")}
              </label>
              {isAppPage && autoRunes && (
                <span className="flex items-center gap-1.5 text-[11px] text-grey-faint">
                  <Info size={11} className="shrink-0 text-gold-3" />
                  {t("Auto runes is on: this page keeps updating as the draft changes (another champion, your lane opponent).")}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="lol-btn-ghost" onClick={morph.hide} disabled={busy}>
                {t("Cancel")}
              </button>
              <button type="button" className="lol-btn-play" onClick={() => void save()} disabled={busy}>
                {busy ? <Spinner size={14} /> : t("Save")}
              </button>
            </div>
          </div>
        </>
      )}
    </MorphDialog>
  );
}
