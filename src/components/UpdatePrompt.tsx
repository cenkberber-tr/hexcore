import { useEffect } from "react";
import { Modal } from "@/components/Modal";
import { ArrowRight, Download, Sparkles } from "lucide-react";
import { Spinner } from "./ui";
import { useGameflow } from "@/hooks/useGameflow";
import { useUpdate } from "@/stores/update";
import { t, useLang, type Lang } from "@/i18n";

/** Don't interrupt champion select or a game; the dialog waits until it's over. */
const BUSY_PHASES = new Set(["ChampSelect", "GameStart", "InProgress", "Reconnect"]);

/**
 * "A new version is out, install it now?" in the middle of the screen, over a
 * darkened app, after an automatic check finds an update. "Later" closes it
 * until the next start; the Updates panel in Settings can still install.
 */
export function UpdatePrompt({ installed }: { installed: string }) {
  const { prompt, update, status, progress, install, dismissPrompt } = useUpdate();
  const { phase } = useGameflow();
  const downloading = status === "downloading";
  const open = prompt && !!update && (status === "available" || downloading) && (downloading || !BUSY_PHASES.has(phase ?? ""));
  const pct = progress !== null ? Math.round(progress * 100) : null;

  useEffect(() => {
    if (!open || downloading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismissPrompt();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, downloading, dismissPrompt]);

  const lang = useLang();
  const notes = parseNotes(update?.body, lang);
  return (
    <Modal open={!!(open && update)} onClose={dismissPrompt} label={t("Update available")} dismissible={!downloading} className="w-[520px] max-w-[calc(100vw-32px)]">
      <header className="mx-6 flex h-[64px] items-center justify-between border-b border-gold-5/70">
        <h2 className="flex items-center gap-[10px] font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">
          <Sparkles size={18} className="text-gold-2" />
          {t("Update available")}
        </h2>
        {/* What is installed, and what this update brings. */}
        <span className="flex items-center gap-[8px] font-display text-[12px] font-bold tracking-[0.06em]">
          <span className="text-[#a09b8c]">{installed || "—"}</span>
          <ArrowRight size={13} className="text-gold-4" />
          <span className="border border-gold-4 bg-gold-6/40 px-[7px] py-[1px] text-gold-1">{update?.version}</span>
        </span>
      </header>
      <div className="px-6 pb-12 pt-5">
        {notes.length > 0 ? (
          <>
            <div className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#5b5a56]">{t("What's new")}</div>
            <ul className="mt-2 max-h-[180px] space-y-[7px] overflow-y-auto pr-2">
              {notes.map((n) => (
                <li key={n} className="flex gap-[10px] text-[13px] leading-[19px] text-grey-1">
                  <span aria-hidden className="mt-[7px] h-[4px] w-[4px] shrink-0 rotate-45 bg-gold-3" />
                  {n}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-[13px] text-grey-1">{t("Version {version} is ready. Install it now?", { version: update?.version ?? "" })}</p>
        )}
        <div className="mt-5">
          {downloading ? (
            <>
              <div className="h-[4px] w-full overflow-hidden bg-hex-black/60">
                <div className="h-full bg-gradient-to-r from-gold-4 to-gold-2 transition-[width] duration-300" style={{ width: `${pct ?? 15}%` }} />
              </div>
              <div className="mt-1.5 text-[11px] text-grey-2">{pct !== null ? t("Downloading… {n}%", { n: pct }) : t("Downloading…")}</div>
            </>
          ) : (
            <p className="text-[11px] text-grey-faint">{t("The app restarts after installing. Your settings and accounts are kept.")}</p>
          )}
        </div>
      </div>
      {/* The buttons on the bottom edge, as in the settings dialog. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[16px] flex justify-center gap-3">
        <button className="lol-btn-ghost pointer-events-auto h-[32px] min-w-[110px] bg-hex-black" onClick={dismissPrompt} disabled={downloading}>
          {t("Later")}
        </button>
        <button className="lol-btn pointer-events-auto h-[32px] min-w-[150px] bg-hex-black" onClick={() => void install()} disabled={downloading} autoFocus>
          {downloading ? <Spinner size={14} /> : <Download size={14} />} {t("Install now")}
        </button>
      </div>
    </Modal>
  );
}

/** The manifest's notes: {"en": [...], "tr": [...]} from scripts/release.mjs, or plain lines. */
function parseNotes(body: string | undefined, lang: Lang): string[] {
  if (!body?.trim()) return [];
  try {
    const o = JSON.parse(body) as Partial<Record<Lang, string[]>>;
    return (o[lang] ?? o.en ?? []).filter(Boolean);
  } catch {
    return body
      .split("\n")
      .map((l) => l.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  }
}
