// "Custom Profile": saved presets, wired to the Profile Studio preview card.
// Clicking a preset loads it into the card; saving stores what the card shows.
import { useState } from "react";
import { ClipboardCopy, ClipboardPaste, Save, Trash2 } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { ConfirmDialog, EmptyState, GameImage, InlineError, Panel } from "@/components/ui";
import { skinSplashUrl } from "@/lib/assets";
import { notify } from "@/stores/notifications";
import { usePresets, type Preset } from "@/stores/presets";
import type { ProfileSnapshot } from "@/stores/profileHistory";
import { PremiumOnly } from "@/components/Premium";
import { errorMessage } from "@/lib/format";
import { readLayout, type ProfileLayout } from "@/lib/profileLayout";
import { useFeature } from "@/stores/premium";
import { t } from "@/i18n";

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const importMany = usePresets((s) => s.importMany);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function doImport() {
    try {
      const parsed: unknown = JSON.parse(text);
      const n = importMany((Array.isArray(parsed) ? parsed : [parsed]) as Preset[]);
      if (n === 0) throw new Error(t("No valid presets found in that text."));
      notify.success(t("Imported {n} presets", { n }));
      setText("");
      setError(null);
      onClose();
    } catch (e) {
      setError(e instanceof SyntaxError ? t("That isn't valid JSON.") : e instanceof Error ? e.message : t("Import failed"));
    }
  }

  return (
    <ConfirmDialog open={open} title={t("Import presets")} confirmLabel={t("Import")} onConfirm={doImport} onCancel={onClose}>
      <textarea
        className="lol-input h-40 py-2 font-mono text-[11px]"
        placeholder={t("Paste exported preset JSON here")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
      />
      {error && (
        <div className="mt-2">
          <InlineError message={error} />
        </div>
      )}
    </ConfirmDialog>
  );
}

export function CustomProfileTab({
  draft,
  includeStatus,
  onIncludeStatus,
  includeLayout,
  onIncludeLayout,
  loadedId,
  onLoad,
}: {
  draft: ProfileSnapshot;
  includeStatus: boolean;
  onIncludeStatus: (v: boolean) => void;
  includeLayout: boolean;
  onIncludeLayout: (v: boolean) => void;
  loadedId: string | null;
  onLoad: (p: Preset) => void;
}) {
  const { presets, save, remove } = usePresets();
  const loaded = presets.find((p) => p.id === loadedId) ?? null;
  const [name, setName] = useState(loaded?.name ?? "");
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<Preset | null>(null);

  const wholeOpen = useFeature("profileLayouts");
  const whole = wholeOpen && includeLayout;

  async function store(asNew: boolean) {
    let layout: ProfileLayout | undefined;
    try {
      if (whole) layout = await readLayout();
    } catch (e) {
      return notify.error(t("Could not read your border, banner, title and tokens"), errorMessage(e));
    }
    const finalName = name.trim() || loaded?.name || t("Untitled preset");
    save({
      id: asNew ? undefined : loaded?.id,
      name: finalName,
      iconId: draft.iconId,
      backgroundSkinId: draft.backgroundSkinId,
      statusMessage: includeStatus ? draft.statusMessage : undefined,
      layout,
    });
    notify.success(asNew ? t("Preset saved") : t("Preset updated"), finalName);
  }

  async function exportAll() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(presets, null, 2));
      notify.success(t("Copied {n} presets", { n: presets.length }), t("Paste it somewhere safe to keep a backup."));
    } catch {
      notify.error(t("Couldn't access the clipboard"));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("Save the card as a preset")} bodyClassName="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          <input
            className="lol-input min-w-[180px] flex-1"
            placeholder={loaded?.name ?? t("Preset name")}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {loaded && (
            <button className="lol-btn-ghost" onClick={() => void store(false)} title={t("Overwrite “{name}” with the card", { name: loaded.name })}>
              <Save size={13} /> {t("Update")}
            </button>
          )}
          <button className="lol-btn" onClick={() => void store(true)}>
            <Save size={13} /> {t("Save as new")}
          </button>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-grey-muted">
          <input type="checkbox" checked={includeStatus} onChange={(e) => onIncludeStatus(e.target.checked)} />
          <span>{t("Include current status message")}</span>
        </label>
        <PremiumOnly id="profileLayouts" className="-my-1.5 py-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-grey-muted">
            <input type="checkbox" checked={whole} onChange={(e) => onIncludeLayout(e.target.checked)} />
            <span>{t("Include border, banner, title and tokens")}</span>
          </label>
        </PremiumOnly>
      </Panel>

      <div className="flex items-center justify-between gap-2">
        <div className="lol-eyebrow">{t("Your presets ({n})", { n: presets.length })}</div>
        <div className="flex gap-2">
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => void exportAll()} disabled={presets.length === 0}>
            <ClipboardCopy size={12} /> {t("Export")}
          </button>
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => setImportOpen(true)}>
            <ClipboardPaste size={12} /> {t("Import")}
          </button>
        </div>
      </div>

      {presets.length === 0 ? (
        <div className="lol-panel py-10">
          <EmptyState title={t("No presets yet")} detail={t("Set up the card on the left, then save it here to switch back in one click.")} />
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {presets.map((p) => (
            <div key={p.id} className="lol-card group relative" data-selected={p.id === loadedId} onClick={() => onLoad(p)} title={t("Load into the card")}>
              <div className="relative h-28 overflow-hidden">
                <GameImage src={skinSplashUrl(p.backgroundSkinId)} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_20%]" />
                <div className="absolute inset-0 bg-gradient-to-t from-hex-black to-transparent" />
                <div className="absolute bottom-2 left-2.5">
                  <SummonerIcon id={p.iconId} size={42} />
                </div>
                <button
                  className="absolute right-1.5 top-1.5 bg-hex-black/70 p-1 text-grey-1 opacity-0 hover:text-loss group-hover:opacity-100"
                  aria-label={t("Delete")}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleting(p);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="px-3 py-2">
                <div className="truncate text-[13px] text-gold-1">{p.name}</div>
                <div className="truncate text-[11px] text-grey-faint">{p.layout ? t("Whole profile") : p.statusMessage !== undefined ? `“${p.statusMessage}”` : t("Icon + background")}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <ConfirmDialog
        open={deleting !== null}
        title={t("Delete preset?")}
        confirmLabel={t("Delete")}
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove(deleting.id);
          setDeleting(null);
        }}
      >
        {t("“{name}” will be removed from this computer. Your in-game profile isn't affected.", { name: deleting?.name ?? "" })}
      </ConfirmDialog>
    </div>
  );
}
