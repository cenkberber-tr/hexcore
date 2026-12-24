// Right-click menu for a player name: open their profile in Profile Analysis or
// copy their Riot ID. Rendered in a portal at the mouse position.
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Copy, UserSearch } from "lucide-react";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { findSeenPuuid } from "@/lib/seenPlayers";
import { t } from "@/i18n";

interface MenuState {
  x: number;
  y: number;
  riotId: string;
}

export function PlayerName({
  gameName,
  tagLine,
  puuid,
  children,
  className,
}: {
  gameName?: string;
  tagLine?: string;
  puuid?: string;
  children: ReactNode;
  className?: string;
}) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const riotId = gameName && tagLine ? `${gameName}#${tagLine}` : null;

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const open = (e: MouseEvent) => {
    if (!riotId) return;
    e.preventDefault();
    e.stopPropagation();
    // Keep the menu on screen.
    const x = Math.min(e.clientX, window.innerWidth - 220);
    const y = Math.min(e.clientY, window.innerHeight - 90);
    setMenu({ x, y, riotId });
  };

  const item = "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 hover:bg-gold-6/60 hover:text-gold-1";

  const viewProfile = (id: string) => {
    const resolvedPuuid = puuid && !puuid.startsWith("ext:") ? puuid : findSeenPuuid(id);
    useNav.getState().go("player-lookup", { lookupRiotId: id, lookupPuuid: resolvedPuuid });
  };

  return (
    <>
      <span
        className={`${className ?? ""} ${riotId ? "cursor-pointer select-none" : ""}`}
        onContextMenu={open}
        onDoubleClick={(e) => {
          if (!riotId) return;
          e.preventDefault();
          e.stopPropagation();
          viewProfile(riotId);
        }}
        title={riotId ? t("Double-click to view the profile, right-click for options") : undefined}
      >
        {children}
      </span>
      {menu &&
        createPortal(
          <div
            className="lol-panel-gold fixed z-[100] w-52 py-1 shadow-xl shadow-black/60"
            style={{ left: menu.x, top: menu.y }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="truncate border-b border-hex-line px-3 pb-1.5 pt-1 text-[11px] text-grey-faint">{menu.riotId}</div>
            <button
              className={item}
              onClick={() => {
                setMenu(null);
                viewProfile(menu.riotId);
              }}
            >
              <UserSearch size={14} className="text-gold-3" /> {t("View profile")}
            </button>
            <button
              className={item}
              onClick={() => {
                setMenu(null);
                void navigator.clipboard
                  .writeText(menu.riotId)
                  .then(() => notify.success(t("Riot ID copied"), menu.riotId))
                  .catch(() => notify.error(t("Couldn't access the clipboard")));
              }}
            >
              <Copy size={14} className="text-gold-3" /> {t("Copy Riot ID")}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
