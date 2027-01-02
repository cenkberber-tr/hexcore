// The farewell version's one page: Hexcore takes itself off the computer after ten seconds. The player
// agreed to that in the update window (notes.ts). What they saved stays unless they tick the box, as that window
// promised. The setup window does the work (setup/src/main.rs, `--farewell`).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, FolderOpen, Minus, X } from "lucide-react";
import { AppLogo } from "@/components/layout/AppLogo";
import { t } from "@/i18n";

export interface FarewellStatus {
  /** The client (or a game) is open: it holds files Hexcore put into it. */
  clientOpen: boolean;
  /** How many pictures and videos of their own the player added. */
  ownFiles: number;
}

const LOOK_MS = 2000;
const SECONDS = 10;

export function Farewell() {
  const [status, setStatus] = useState<FarewellStatus | null>(null);
  const [left, setLeft] = useState(SECONDS);
  const [data, setData] = useState(false);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    let on = true;
    const look = () =>
      void invoke<FarewellStatus>("farewell_status")
        .then((s) => on && setStatus(s))
        // Without an answer it still has to go.
        .catch(() => on && setStatus({ clientOpen: false, ownFiles: 0 }));
    look();
    const id = window.setInterval(look, LOOK_MS);
    return () => {
      on = false;
      window.clearInterval(id);
    };
  }, []);
  const clientOpen = !!status?.clientOpen;
  const counting = !!status && !clientOpen && !failed;
  // Closing the window doesn't stop it: the player agreed in the update window. It only goes at once.
  // The count waits while the client is open, and starts over after it.
  useEffect(() => {
    if (!counting) return setLeft(SECONDS);
    const id = window.setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => window.clearInterval(id);
  }, [counting]);
  useEffect(() => {
    if (left > 0 || !counting || asked.current) return;
    asked.current = true;
    // Hexcore closes itself once the setup window is there.
    invoke("farewell_remove", { data }).catch(() => setFailed(true));
  }, [left, counting, data]);
  const control = "flex h-[28px] w-[36px] items-center justify-center text-grey-1 transition-colors duration-150 hover:text-gold-1";
  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-hex-black text-grey-1">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgb(var(--hex-bg2)),transparent_65%)]" />
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-[36px]" />
      <div className="absolute right-[6px] top-[4px] flex">
        <button type="button" className={control} aria-label={t("Minimize")} title={t("Minimize")} onClick={() => void getCurrentWindow().minimize()}>
          <Minus size={16} />
        </button>
        <button type="button" className={control} aria-label={t("Close")} title={t("Close")} onClick={() => (counting ? setLeft(0) : void getCurrentWindow().close())}>
          <X size={16} />
        </button>
      </div>

      <main className="relative flex w-[560px] flex-col items-center text-center">
        <AppLogo size={112} />
        <h1 className="mt-[24px] font-display text-[30px] font-bold leading-[36px] text-gold-1">{t("Hexcore is being removed")}</h1>

        {/* One height for every answer: nothing under it moves. */}
        <div className="mt-[26px] flex h-[76px] flex-col items-center justify-center" aria-live="polite">
          {failed ? (
            <p className="text-[14px] leading-[20px] text-gold-2">{t("Hexcore's uninstaller could not start. You can remove Hexcore in Windows Settings › Apps.")}</p>
          ) : clientOpen ? (
            <p className="text-[14px] leading-[20px] text-gold-2">{t("Hexcore removes itself once the client is closed: it still holds some of Hexcore's files.")}</p>
          ) : (
            <>
              <span className="font-display text-[40px] font-bold leading-[44px] tabular-nums text-gold-1">{left}</span>
              <p className="mt-[4px] text-[14px] leading-[20px]">{t("seconds left")}</p>
            </>
          )}
        </div>

        <section className="mt-[26px] w-full border border-hex-line bg-hex-bg2/60 px-[24px] py-[20px] text-left">
          <p className="text-[13px] leading-[19px]">
            {t("Your saved accounts, settings, builds, scenarios, pictures and videos stay in Hexcore's folder. Your Riot account, the client and the game stay as they are.")}
          </p>
          <label className="mt-[14px] flex cursor-pointer items-center gap-[10px] text-[13px] font-bold text-gold-1">
            <input type="checkbox" className="peer sr-only" checked={data} onChange={(e) => setData(e.target.checked)} />
            <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center border transition-colors duration-150 ${data ? "border-gold-2 text-gold-2" : "border-grey-2 text-transparent"}`}>
              <Check size={13} strokeWidth={3} />
            </span>
            {t("Delete these too. This can't be undone.")}
          </label>
          {!!status?.ownFiles && (
            <button type="button" className="mt-[12px] flex items-center gap-[8px] text-[13px] font-bold text-gold-2 transition-colors hover:text-gold-1" onClick={() => void invoke("farewell_open_files")}>
              <FolderOpen size={15} /> {t("Open my pictures and videos")}
            </button>
          )}
        </section>
        <p className="mt-[14px] text-[12px] leading-[18px]">{t("If Hexcore is attached to the client, Windows asks for approval once.")}</p>
      </main>
    </div>
  );
}
