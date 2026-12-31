// Rose's rose in the top bar, where Rose's own plugin puts it in the client: there only while Rose
// runs, gone when it closes. It opens a small menu of Rose's settings under it, as Rose's does;
// managing mods leads to Settings › Rose. See src/lib/rose.ts.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Check, X } from "lucide-react";
import { EASE, Pop } from "@/components/motion";
import { Toggle } from "@/components/ui";
import { roseAsk, roseError, roseSend, saveRoseSettings, useRose, useRoseIcon, useRoseStatus, type RoseMessage, type RoseSettings } from "@/lib/rose";
import { openSettings } from "@/stores/settingsDialog";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { formatDecimal } from "@/lib/format";

const MIN_S = 0.35;
const MAX_S = 2;

/** The rose and the divider after it; both grow in and out with Rose. */
export function RoseTab({ divider }: { divider: React.ReactNode }) {
  const status = useRoseStatus();
  const icon = useRoseIcon(status.running);
  const shown = status.running && !!icon;
  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.div key="rose" initial={{ width: 0, opacity: 0 }} animate={{ width: 51, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="flex items-stretch">
          <RoseButton icon={icon} connected={status.connected} />
          {divider}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function RoseButton({ icon, connected }: { icon: string; connected: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const mask = `url(${icon}) center / contain no-repeat`;
  const label = t("Rose");
  return (
    <div ref={box} className="relative flex items-stretch">
      <button
        type="button"
        data-sound="tab"
        onClick={() => setOpen(!open)}
        title={connected ? label : t("Rose is running; Hexcore is connecting to it.")}
        aria-label={label}
        aria-expanded={open}
        className={`nav-tab group flex h-full w-[50px] items-center justify-center transition-colors duration-300 ${open ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}
      >
        <span aria-hidden className="relative block h-[24px] w-[24px] bg-current transition-transform duration-150 group-active:scale-95" style={{ mask, WebkitMask: mask }} />
      </button>
      <Pop show={open} className="absolute left-1/2 top-[calc(100%-6px)] z-[150] -ml-[220px]">
        <RoseMenu onClose={() => setOpen(false)} />
      </Pop>
    </div>
  );
}

function RoseMenu({ onClose }: { onClose: () => void }) {
  const status = useRose((s) => s.status);
  const settings = useRose((s) => s.settings);
  return (
    <div className="relative w-[440px] border border-gold-4 bg-hex-black/95 px-[22px] pb-[16px] pt-[14px] shadow-[0_0_24px_rgba(0,0,0,.6)]">
      {/* The arrow up to the rose. */}
      <span aria-hidden className="absolute -top-[7px] left-1/2 h-[12px] w-[12px] -translate-x-1/2 rotate-45 border-l border-t border-gold-4 bg-hex-black" />
      <div className="mb-[12px] flex h-[26px] items-center justify-center gap-[8px]">
        <span className="font-display text-[18px] font-bold tracking-[0.03em] text-gold-1">{t("Rose")}</span>
        {settings?.version && <span className="text-[12px] text-grey-muted">v{settings.version}</span>}
      </div>
      {settings && status.connected ? <Settings settings={settings} /> : <p className="py-[18px] text-center text-[13px] text-grey-muted">{t("Rose is running; Hexcore is connecting to it.")}</p>}
      <div className="mt-[14px] grid grid-cols-2 gap-[8px]">
        <button
          type="button"
          className="lol-btn h-[34px] !py-0"
          onClick={() => {
            onClose();
            openSettings("rose");
          }}
        >
          {t("Manage mods")}
        </button>
        <button type="button" className="lol-btn h-[34px] !py-0" disabled={!status.connected} onClick={() => void roseSend({ type: "open-mods-folder" }).catch((e: unknown) => notify.error(t("Could not open the folder"), roseError(e)))}>
          {t("Mods folder")}
        </button>
        <button type="button" className="lol-btn col-span-2 h-[34px] !py-0" disabled={!status.connected} onClick={() => void roseSend({ type: "open-logs-folder" }).catch((e: unknown) => notify.error(t("Could not open the folder"), roseError(e)))}>
          {t("Open the log folder")}
        </button>
      </div>
      <div className="mt-[12px] flex justify-end border-t border-hex-line pt-[10px]">
        <button type="button" className="text-[13px] text-grey-1 transition-colors duration-150 hover:text-gold-1" onClick={() => void openUrl("https://github.com/Alban1911/Rose")}>
          GitHub
        </button>
      </div>
    </div>
  );
}

function Settings({ settings }: { settings: RoseSettings }) {
  const [threshold, setThreshold] = useState(settings.threshold);
  const [path, setPath] = useState(settings.gamePath ?? "");
  const [valid, setValid] = useState(settings.gamePathValid);
  useEffect(() => setThreshold(settings.threshold), [settings.threshold]);
  useEffect(() => {
    setPath(settings.gamePath ?? "");
    setValid(settings.gamePathValid);
  }, [settings.gamePath, settings.gamePathValid]);
  const save = (patch: Partial<RoseSettings>) => saveRoseSettings(patch, (message) => notify.error(t("Rose did not save the setting"), message));
  const commitThreshold = () => threshold !== settings.threshold && save({ threshold });
  const checkPath = async () => {
    if (path === settings.gamePath) return;
    try {
      const r = await roseAsk<RoseMessage>({ type: "path-validate", gamePath: path }, "path-validation-result", (m) => m.gamePath === path);
      setValid(!!r.valid);
      if (r.valid) save({ gamePath: path, gamePathValid: true });
    } catch (e) {
      notify.error(t("Rose did not check the folder"), roseError(e));
    }
  };
  return (
    <div className="flex flex-col gap-[12px]">
      <label className="block">
        <span className="flex items-center justify-between text-[13px] text-gold-1">
          {t("Injection threshold")}
          <span className="tabular-nums text-grey-1">{t("{s} s", { s: formatDecimal(threshold, 2) })}</span>
        </span>
        <input
          type="range"
          className="lol-range mt-[6px] w-full"
          min={MIN_S}
          max={MAX_S}
          step={0.05}
          value={threshold}
          aria-label={t("Injection threshold")}
          onChange={(e) => setThreshold(Number(e.target.value))}
          onPointerUp={commitThreshold}
          onKeyUp={commitThreshold}
          style={{ "--fill": `${((threshold - MIN_S) / (MAX_S - MIN_S)) * 100}%` } as React.CSSProperties}
        />
      </label>
      <div className="grid grid-cols-2 gap-[8px]">
        <Toggle compact checked={!!settings.autostart} onChange={(v) => save({ autostart: v })} label={t("Start Rose with Windows")} />
        <Toggle compact checked={!!settings.hideEmptyCategories} onChange={(v) => save({ hideEmptyCategories: v })} label={t("Hide empty categories")} />
      </div>
      <label className="block">
        <span className="text-[13px] text-gold-1">{t("Game folder")}</span>
        <span className="mt-[6px] flex items-center gap-[8px]">
          <input value={path} onChange={(e) => setPath(e.target.value)} onBlur={() => void checkPath()} onKeyDown={(e) => e.key === "Enter" && void checkPath()} aria-label={t("Game folder")} className="lol-input h-[32px] min-w-0 flex-1" />
          <span title={valid ? t("Rose finds the game here.") : t("Rose does not find the game in this folder.")} className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center ${valid ? "bg-teal-4 text-gold-1" : "bg-loss text-gold-1"}`}>
            {valid ? <Check size={15} /> : <X size={15} />}
          </span>
        </span>
      </label>
    </div>
  );
}
