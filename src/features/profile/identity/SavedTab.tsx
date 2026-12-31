// The identity window's saved looks: your presets, and how the profile stood before each change. Ours;
// clicking one puts it on at once, saving keeps the profile as it stands.
import { useState } from "react";
import { ClipboardCopy, ClipboardPaste, Save, Trash2 } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { Checkbox, ClientImg, ConfirmDialog, EmptyState, GameImage, InlineError, Section } from "@/components/ui";
import { lcuAssetUrl, profileIconUrl, skinSplashUrl } from "@/lib/assets";
import { useGameData, useIconNames } from "@/lib/gameData";
import { notify } from "@/stores/notifications";
import { usePresets, type Preset } from "@/stores/presets";
import { useProfileHistory, type ProfileSnapshot } from "@/stores/profileHistory";
import { useSessionState } from "@/stores/sessionState";
import { errorMessage, timeAgo } from "@/lib/format";
import { readLayout, type ProfileLayout } from "@/lib/profileLayout";
import { localeTag, t } from "@/i18n";
import { AVAILABILITY } from "./availability";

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

export function SavedTab({
  look,
  settle,
  loadedId,
  onLoad,
  onRestore,
}: {
  /** The profile as the window shows it. */
  look: ProfileSnapshot;
  /** Saves what was chosen in the other tabs, so a preset is made of it. */
  settle: () => Promise<void>;
  loadedId: string | null;
  onLoad: (p: Preset) => void;
  onRestore: (s: ProfileSnapshot) => void;
}) {
  const [includeStatus, setIncludeStatus] = useSessionState("identity.saved.status", false);
  const [includeLayout, setIncludeLayout] = useSessionState("identity.saved.layout", true);
  const { presets, save, remove } = usePresets();
  const loaded = presets.find((p) => p.id === loadedId) ?? null;
  const [name, setName] = useState(loaded?.name ?? "");
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState<Preset | null>(null);

  async function store(asNew: boolean) {
    let layout: ProfileLayout | undefined;
    try {
      await settle();
      if (includeLayout) layout = await readLayout();
    } catch (e) {
      return notify.error(t("Could not read your border, banner, title and tokens"), errorMessage(e));
    }
    const finalName = name.trim() || loaded?.name || t("Untitled preset");
    save({
      id: asNew ? undefined : loaded?.id,
      name: finalName,
      iconId: look.iconId,
      backgroundSkinId: look.backgroundSkinId,
      statusMessage: includeStatus ? look.statusMessage : undefined,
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
      <Section title={t("Save your current look")} bodyClassName="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            className="lol-input min-w-[180px] flex-1"
            placeholder={loaded?.name ?? t("Preset name")}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {loaded && (
            <button className="lol-btn-ghost" onClick={() => void store(false)} title={t("Overwrite “{name}” with your current look", { name: loaded.name })}>
              <Save size={13} /> {t("Update")}
            </button>
          )}
          <button className="lol-btn" onClick={() => void store(true)}>
            <Save size={13} /> {t("Save as new")}
          </button>
        </div>
        <Checkbox checked={includeStatus} onChange={setIncludeStatus} label={t("Include current status message")} />
        <Checkbox checked={includeLayout} onChange={setIncludeLayout} label={t("Include border, banner, title and tokens")} />
      </Section>

      <div className="mt-[6px] flex h-[34px] items-center justify-between gap-2 border-b border-gold-5/60">
        <h2 className="font-display text-[14px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Your presets ({n})", { n: presets.length })}</h2>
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
        <div>
          <EmptyState title={t("No presets yet")} detail={t("Set up your profile, then save it here to switch back in one click.")} />
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {presets.map((p) => (
            <div key={p.id} className="lol-card group relative" data-selected={p.id === loadedId} onClick={() => (setIncludeStatus(p.statusMessage !== undefined), onLoad(p))} title={t("Put this look on")}>
              <div className="pic-wait h-28 overflow-hidden">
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

      <Section title={t("History")}>
        <HistoryList onRestore={onRestore} />
      </Section>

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

function HistoryList({ onRestore }: { onRestore: (s: ProfileSnapshot) => void }) {
  const { entries, remove, clear } = useProfileHistory();
  const [confirmClear, setConfirmClear] = useState(false);
  const icons = useIconNames();
  const { data: skins } = useGameData<Record<string, { name: string; tilePath?: string }>>("skins.json");
  if (entries.length === 0)
    return <div className="py-10 text-center text-[12px] text-grey-faint">{t("Each time you apply changes, your previous profile is saved here.")}</div>;
  return (
    <div className="flex flex-col">
      <div className="flex justify-end pb-[8px]">
        <button className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirmClear(true)}>
          <Trash2 size={12} /> {t("Clear all")}
        </button>
      </div>
      {entries.map((e) => {
        const title = e.label ? e.label.charAt(0).toLocaleUpperCase(localeTag()) + e.label.slice(1) : e.label;
        const avail = AVAILABILITY.find((a) => a.id === e.availability);
        const skin = skins?.[String(e.backgroundSkinId)];
        return (
          <div key={e.at} className="flex items-center gap-[14px] border-b border-gold-5/40 px-[4px] py-[9px] transition-colors duration-150 last:border-0 hover:bg-grey-4/40">
            {/* The background with the icon on it, as they stood. */}
            <span className="pic-wait h-[46px] w-[76px] shrink-0 bg-hex-black">
              <GameImage eager src={skin?.tilePath ? lcuAssetUrl(skin.tilePath) : null} alt="" className="absolute inset-0 h-full w-full border border-gold-5 object-cover object-top" />
              <ClientImg src={profileIconUrl(e.iconId)} alt="" className="absolute bottom-[-3px] right-[-5px] h-[26px] w-[26px] rounded-full border border-gold-4 bg-hex-black" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] text-gold-1">{title}</div>
              <div className="flex items-center gap-1.5 truncate text-[11px] text-grey-faint">
                <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${avail?.color ?? "bg-grey-2"}`} />
                <span>{avail ? t(avail.label) : e.availability}</span>
                <span>·</span>
                <span className="truncate" title={`${icons?.get(e.iconId) ?? e.iconId} · ${skin?.name ?? e.backgroundSkinId}`}>
                  {icons?.get(e.iconId) ?? t("Icon {n}", { n: e.iconId })} · {skin?.name ?? t("Skin {n}", { n: e.backgroundSkinId })}
                </span>
                {e.statusMessage && (
                  <>
                    <span>·</span>
                    <span className="truncate italic">“{e.statusMessage}”</span>
                  </>
                )}
                <span className="shrink-0">· {timeAgo(e.at)}</span>
              </div>
            </div>
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => onRestore(e)}>
              {t("Load")}
            </button>
            <button className="p-1 text-grey-2 hover:text-loss" onClick={() => remove(e.at)} aria-label={t("Delete entry")}>
              <Trash2 size={14} />
            </button>
          </div>
        );
      })}
      <ConfirmDialog
        open={confirmClear}
        title={t("Clear history?")}
        confirmLabel={t("Clear all")}
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          clear();
          setConfirmClear(false);
        }}
      >
        {t("All {n} saved profiles will be removed from this computer. Your in-game profile isn't affected.", { n: entries.length })}
      </ConfirmDialog>
    </div>
  );
}
