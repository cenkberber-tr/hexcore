import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { ConfirmDialog, Panel } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { useUpdate } from "@/stores/update";
import { parseNotes } from "@/lib/updateNotes";
import { t, useLang } from "@/i18n";

/** Settings → Updates: installed version, check state, and the install button when a new version is out. */
export function UpdatePanel() {
  const { status, update, progress, checkedAt, error, checkNow, install } = useUpdate();
  const [version, setVersion] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (isTauri()) void getVersion().then(setVersion);
  }, []);

  const notes = parseNotes(update?.body, useLang());
  const ready = !!update && (status === "available" || status === "downloading");
  const downloading = status === "downloading";
  const pct = progress !== null ? Math.round(progress * 100) : null;

  const state = (() => {
    if (status === "checking") return { icon: <Loader2 size={16} className="animate-spin text-gold-2" />, text: t("Checking…"), tone: "text-grey-1" };
    if (ready) return { icon: <Sparkles size={16} className="text-gold-1" />, text: t("Version {version} is available.", { version: update!.version }), tone: "text-gold-1" };
    if (status === "none") return { icon: <CheckCircle2 size={16} className="text-teal-1" />, text: t("You have the latest version."), tone: "text-teal-soft" };
    if (status === "error") return { icon: <AlertTriangle size={16} className="text-loss" />, text: t("Last check failed: {error}", { error: error ?? "" }), tone: "text-[#f2c4c4]" };
    return { icon: <RefreshCw size={16} className="text-grey-2" />, text: t("Not checked yet."), tone: "text-grey-faint" };
  })();

  return (
    <Panel title={t("Updates")} bodyClassName="flex flex-col gap-3 p-4">
      {/* The buttons go under the text where both don't fit. */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="shrink-0">{state.icon}</span>
        <div className="min-w-0 flex-[1_1_240px]">
          <div className={`break-words text-[13px] ${state.tone}`}>{state.text}</div>
          <div className="text-[12px] text-grey-faint">
            {t("Installed")}: v{version || "—"}
            {checkedAt && status !== "checking" && ` · ${t("Last checked {ago}", { ago: timeAgo(checkedAt) })}`}
          </div>
        </div>
        {ready && (
          <button className="lol-btn lol-btn-sm shrink-0" disabled={downloading} onClick={() => setConfirm(true)}>
            <Download size={13} /> {downloading ? (pct !== null ? t("{n}%", { n: pct }) : t("Downloading…")) : t("Install version {version}", { version: update!.version })}
          </button>
        )}
        <button className="lol-btn-ghost lol-btn-sm shrink-0" disabled={!isTauri() || status === "checking" || downloading} onClick={() => void checkNow()}>
          <RefreshCw size={12} className={status === "checking" ? "animate-spin" : ""} /> {t("Check now")}
        </button>
      </div>

      {ready && notes.length > 0 && (
        <ul className="max-h-40 space-y-[6px] overflow-y-auto bg-hex-black/30 px-3 py-2 text-[12px] leading-[17px] text-grey-1">
          {notes.map((n) => (
            <li key={n} className="flex gap-[9px]">
              <span aria-hidden className="mt-[7px] h-[4px] w-[4px] shrink-0 rotate-45 bg-gold-3" />
              {n}
            </li>
          ))}
        </ul>
      )}

      {downloading && (
        <div className="h-1.5 w-full overflow-hidden bg-hex-black/60">
          <div className="h-full bg-gold-3 transition-[width]" style={{ width: `${pct ?? 15}%` }} />
        </div>
      )}

      <ConfirmDialog
        open={confirm}
        title={t("Install version {version}?", { version: update?.version ?? "" })}
        confirmLabel={t("Install and restart")}
        busy={downloading}
        onCancel={() => setConfirm(false)}
        onConfirm={() => void install()}
      >
        <p className="text-left text-[12px] text-grey-faint">{t("The update is downloaded, its signature is checked, and the app restarts. Your settings are kept.")}</p>
      </ConfirmDialog>
    </Panel>
  );
}
