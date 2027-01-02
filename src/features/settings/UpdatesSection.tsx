// Settings › Updates: how Hexcore stands, in one word and one button. It checks by itself
// (stores/update.ts); this says when it did and when it does next.
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { AlertTriangle, ArrowRight, CheckCircle2, Download } from "lucide-react";
import { Spinner } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { Group } from "@/features/panel/ui";
import { CHANGELOG } from "@/lib/changelog";
import { UPDATES } from "@/lib/edition";
import { timeAgo } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { parseNotes } from "@/lib/updateNotes";
import { useUpdate } from "@/stores/update";
import { useVersionNotes } from "@/stores/versionNotes";
import { t, useLang } from "@/i18n";
import { Item } from "./parts";

/** "Checked 12 min ago · next in 48 min", kept up to date by itself. */
function Clock() {
  const { checkedAt, nextAt, status } = useUpdate();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const next = nextAt ? Math.max(1, Math.round((nextAt - Date.now()) / 60_000)) : null;
  const parts = [checkedAt ? t("Last checked {ago}", { ago: timeAgo(checkedAt) }) : null, next !== null && status !== "available" ? t("next check in {n} min", { n: next }) : null].filter(Boolean);
  return <p className="h-[17px] text-[12px] leading-[17px] text-grey-faint">{status === "checking" || status === "downloading" ? "" : parts.join(" · ")}</p>;
}

export function UpdatesSection() {
  const { status, update, progress, checkNow, install } = useUpdate();
  const [version, setVersion] = useState("");
  useEffect(() => {
    if (isTauri()) void getVersion().then(setVersion).catch(() => undefined);
  }, []);
  const lang = useLang();
  const downloading = status === "downloading";
  const ready = !!update && (status === "available" || downloading);
  const pct = progress === null ? null : Math.round(progress * 100);
  const notes = ready ? parseNotes(update.body, lang) : CHANGELOG[0]!.notes.map((n) => t(n));
  const [icon, title, detail] = !UPDATES
    ? [<CheckCircle2 key="i" size={34} strokeWidth={1.4} className="text-gold-2" />, t("Your own copy of Hexcore"), t("Installed version: {version}", { version: version || "—" })]
    : ready
    ? [<Download key="i" size={34} strokeWidth={1.4} className="text-gold-2" />, downloading ? t("Downloading version {version}", { version: update.version }) : t("Version {version} is ready", { version: update.version }), t("Installed version: {version}", { version: version || "—" })]
    : status === "checking"
      ? [<Spinner key="i" size={32} />, t("Checking for updates…"), t("Installed version: {version}", { version: version || "—" })]
      : status === "error"
        ? [<AlertTriangle key="i" size={34} strokeWidth={1.4} className="text-loss" />, t("Could not check for updates"), t("Hexcore tries again by itself. Check your internet connection if this stays.")]
        : [<CheckCircle2 key="i" size={34} strokeWidth={1.4} className="text-gold-2" />, status === "none" ? t("Hexcore is up to date") : t("Not checked yet."), t("Installed version: {version}", { version: version || "—" })];
  return (
    <div className="flex flex-col gap-[24px]">
      <Item id="updates" flush>
        {/* One height for every answer: nothing under it moves. */}
        <div className="flex h-[252px] flex-col items-center justify-center border-b border-hex-line pb-[20px] text-center">
          <FadeSwitch id={`${status}:${update?.version ?? ""}`} className="flex flex-col items-center">
            <span className="flex h-[36px] items-center">{icon}</span>
            <h3 className="mt-[12px] font-display text-[22px] font-bold leading-[28px] text-gold-1">{title}</h3>
            <p className="mt-[2px] text-[13px] leading-[18px] text-grey-1">{detail}</p>
          </FadeSwitch>
          <div className="mt-[16px] flex h-[38px] w-[300px] items-center justify-center">
            {!UPDATES ? (
              <p className="text-[13px] leading-[18px] text-grey-1">{t("It doesn't look for updates.")}</p>
            ) : downloading ? (
              <div className="w-full" role="progressbar" aria-valuenow={pct ?? undefined} aria-label={t("Downloading…")}>
                <div className="h-[4px] w-full bg-hex-line">
                  <div className="h-full bg-gold-2 transition-[width] duration-300" style={{ width: `${pct ?? 15}%` }} />
                </div>
                <p className="mt-[6px] text-[12px] tabular-nums text-grey-1">{pct === null ? t("Downloading…") : t("Downloading… {n}%", { n: pct })}</p>
              </div>
            ) : ready ? (
              <button type="button" className="lol-btn min-w-[180px]" onClick={() => void install()}>
                {t("Download and install")}
              </button>
            ) : (
              <button type="button" className="lol-btn-ghost min-w-[180px]" disabled={!isTauri() || status === "checking"} onClick={() => void checkNow()}>
                {t("Check now")}
              </button>
            )}
          </div>
          <div className="mt-[14px]">{ready ? <p className="h-[17px] text-[12px] leading-[17px] text-grey-faint">{t("Hexcore restarts after installing. Your settings and accounts are kept.")}</p> : UPDATES && <Clock />}</div>
        </div>
      </Item>
      <Item id="about" flush>
        <Group
          title={ready ? t("What {version} brings", { version: update.version }) : t("What's new in {version}", { version: CHANGELOG[0]!.version })}
          actions={
            <button type="button" className="flex shrink-0 items-center gap-[5px] text-[12px] text-gold-3 transition-colors hover:text-gold-1" onClick={() => useVersionNotes.getState().show()}>
              {t("Notes of every version")} <ArrowRight size={13} />
            </button>
          }
        >
          <ul className="space-y-[8px] pt-[2px]">
            {(notes.length ? notes : [t("This version came without notes.")]).map((n) => (
              <li key={n} className="flex gap-[12px] text-[13px] leading-[19px] text-grey-1">
                <span aria-hidden className="mt-[7px] h-[5px] w-[5px] shrink-0 rotate-45 bg-gold-3" />
                {n}
              </li>
            ))}
          </ul>
        </Group>
      </Item>
    </div>
  );
}
