import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { AlertTriangle, CheckCircle2, Download, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { ConfirmDialog, Panel } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { useUpdate } from "@/stores/update";
import { t } from "@/i18n";

/** Settings → Updates: installed version, check state, and the install button when a new version is out. */
export function UpdatePanel() {
  const { status, update, progress, checkedAt, error, checkNow, install } = useUpdate();
  const [version, setVersion] = useState("");
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (isTauri()) void getVersion().then(setVersion);
  }, []);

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
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-hex-black/40 px-3 py-2">
          <div className="lol-eyebrow">{t("Installed")}</div>
          <div className="mt-0.5 text-[15px] font-semibold text-gold-1">v{version || "—"}</div>
        </div>
        <div className={`px-3 py-2 ${ready ? "border border-gold-4 bg-gold-6/30" : "bg-hex-black/40"}`}>
          <div className="lol-eyebrow">{t("Latest")}</div>
          <div className={`mt-0.5 text-[15px] font-semibold ${ready ? "text-gold-1" : "text-grey-1"}`}>
            {ready ? `v${update!.version}` : status === "none" ? `v${version}` : "—"}
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2.5 bg-hex-black/40 px-3 py-2.5">
        <span className="mt-0.5 shrink-0">{state.icon}</span>
        <div className="min-w-0 flex-1">
          <div className={`break-words text-[13px] ${state.tone}`}>{state.text}</div>
          {checkedAt && status !== "checking" && <div className="text-[11px] text-grey-2">{t("Last checked {ago}", { ago: timeAgo(checkedAt) })}</div>}
        </div>
      </div>

      {ready && update?.body && <p className="max-h-40 overflow-y-auto whitespace-pre-line bg-hex-black/30 px-3 py-2 text-[12px] text-grey-1">{update.body}</p>}

      {downloading && (
        <div className="h-1.5 w-full overflow-hidden bg-hex-black/60">
          <div className="h-full bg-gold-3 transition-[width]" style={{ width: `${pct ?? 15}%` }} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {ready && (
          <button className="lol-btn lol-btn-sm" disabled={downloading} onClick={() => setConfirm(true)}>
            <Download size={13} /> {downloading ? (pct !== null ? `${pct}%` : t("Downloading…")) : t("Install version {version}", { version: update!.version })}
          </button>
        )}
        <button className="lol-btn-ghost lol-btn-sm" disabled={!isTauri() || status === "checking" || downloading} onClick={() => void checkNow()}>
          <RefreshCw size={12} className={status === "checking" ? "animate-spin" : ""} /> {t("Check now")}
        </button>
      </div>

      <p className="border-t border-hex-line pt-3 text-[12px] text-grey-1">{t("Updates are checked every time the app starts and then every hour.")}</p>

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
