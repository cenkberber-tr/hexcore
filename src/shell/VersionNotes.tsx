// The version notes dialog: every release on the left (newest first), the chosen one's notes
// on the right (src/lib/changelog.ts). Opened from Hexcore's version at the bottom of the
// social column, and on the first start after an update (stores/versionNotes.ts).
import { useId } from "react";
import { motion } from "framer-motion";
import { Modal } from "@/components/Modal";
import { FadeSwitch, useTransition } from "@/components/motion";
import { CHANGELOG } from "@/lib/changelog";
import { useVersionNotes } from "@/stores/versionNotes";
import { t } from "@/i18n";

export function VersionNotes({ installed }: { installed: string }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { open, version, select, hide } = useVersionNotes();
  const slide = useTransition(0.24);
  const release = CHANGELOG.find((r) => r.version === version) ?? CHANGELOG[0]!;
  return (
    <Modal open={open} onClose={hide} label={t("Hexcore notes")} className="flex h-[460px] max-h-[calc(100vh-48px)] w-[680px] max-w-[calc(100vw-48px)] flex-col">
      <header className="mx-6 flex h-[64px] shrink-0 items-center justify-between border-b border-gold-5/70">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Hexcore notes")}</h2>
        <span className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-grey-1">{t("Installed: {version}", { version: installed })}</span>
      </header>
      <div className="mx-6 flex min-h-0 flex-1 pb-10">
        {/* Every release, newest first. */}
        <nav className="flex w-[150px] shrink-0 flex-col overflow-y-auto border-r border-gold-5/60 py-3 pr-3">
          <div className="px-4 pb-2 pt-1 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-grey-2">{t("Versions")}</div>
          {CHANGELOG.map((r) => {
            const active = r.version === release.version;
            return (
              <button
                key={r.version}
                type="button"
                onClick={() => select(r.version)}
                className={`relative flex h-[32px] w-full shrink-0 items-center justify-between pl-4 pr-2 text-left font-display text-[13px] font-bold tracking-[0.06em] transition-colors duration-150 ${
                  active ? "text-gold-1" : "text-gold-soft hover:text-gold-1"
                }`}
              >
                {active && <motion.span layoutDependency={0} layoutId={`version-notes-rail-${rail}`} transition={slide} className="absolute inset-y-[6px] left-0 w-[2px] bg-gold-2" />}
                {r.version}
                {r.version === installed && <span className="h-[6px] w-[6px] rotate-45 bg-gold-3" title={t("Installed")} />}
              </button>
            );
          })}
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto py-5 pl-6 pr-3 [scrollbar-gutter:stable]">
          <FadeSwitch id={release.version}>
            <h3 className="font-display text-[15px] font-bold uppercase tracking-[0.075em] text-gold-1">{t("Version {version}", { version: release.version })}</h3>
            <ul className="mt-3 space-y-[8px]">
              {release.notes.map((n) => (
                <li key={n} className="flex gap-[10px] text-[13px] leading-[19px] text-grey-1">
                  <span aria-hidden className="mt-[7px] h-[4px] w-[4px] shrink-0 rotate-45 bg-gold-3" />
                  {t(n)}
                </li>
              ))}
            </ul>
          </FadeSwitch>
        </div>
      </div>
      {/* OK on the bottom edge, as in the settings dialog. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[16px] flex justify-center">
        <button type="button" className="lol-btn pointer-events-auto h-[32px] min-w-[100px] bg-hex-black" onClick={hide} autoFocus>
          {t("OK")}
        </button>
      </div>
    </Modal>
  );
}
