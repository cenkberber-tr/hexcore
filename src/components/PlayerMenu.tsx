// Right-click on a player's name, wherever it stands without a menu of its own: open them in Profile
// Analysis, see their profile, copy their Riot ID. One menu for the whole app (PlayerMenuHost); a place
// only says who is meant: onContextMenu={playerMenu({ gameName, tagLine, puuid })}.
import { useCallback, type MouseEvent, type ReactNode } from "react";
import { Copy, UserRound, UserSearch } from "lucide-react";
import { create } from "zustand";
import { ContextMenu, type MenuItem } from "@/components/ContextMenu";
import { openProfile } from "@/lib/openProfile";
import { findSeenPuuid } from "@/lib/seenPlayers";
import { useIsConnected } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export interface MenuPlayer {
  gameName?: string;
  tagLine?: string;
  puuid?: string;
  /** Another server than the client's: Profile Analysis looks there, and the client has no profile. */
  platformId?: string;
  /** Before leaving for another page: a window over it closes. */
  onLeave?: () => void;
  /** In place of the usual way there, where a screen has to get out of the way first. */
  open?: () => void;
}

const useMenu = create<{ at: { x: number; y: number; who: MenuPlayer } | null }>(() => ({ at: null }));

/** Loads a player in Profile Analysis. */
export function analysePlayer(p: MenuPlayer): void {
  if (p.open) return p.open();
  const riotId = `${p.gameName}#${p.tagLine}`;
  p.onLeave?.();
  useNav.getState().go("player-lookup", { lookupRiotId: riotId, lookupPuuid: p.puuid && !p.puuid.startsWith("ext:") ? p.puuid : findSeenPuuid(riotId), lookupPlatformId: p.platformId });
}

/** The right-click handler for a player's name; undefined while their Riot ID isn't known. */
export function playerMenu(p: MenuPlayer): ((e: MouseEvent) => void) | undefined {
  if (!p.gameName || !p.tagLine) return undefined;
  return (e) => {
    e.preventDefault();
    e.stopPropagation();
    useMenu.setState({ at: { x: e.clientX, y: e.clientY, who: p } });
  };
}

/** The item for menus of their own. */
export const analyseItem = (p: MenuPlayer): MenuItem => ({ key: "analyse", label: t("Open in Profile Analysis"), icon: <UserSearch size={15} />, disabled: !p.gameName || !p.tagLine, onPick: () => analysePlayer(p) });

export function PlayerMenuHost() {
  const at = useMenu((s) => s.at);
  const connected = useIsConnected();
  const close = useCallback(() => useMenu.setState({ at: null }), []);
  const who = at?.who;
  const riotId = `${who?.gameName}#${who?.tagLine}`;
  const puuid = who?.puuid && !who.puuid.startsWith("ext:") ? who.puuid : undefined;
  const items: MenuItem[] = !who
    ? []
    : [
        analyseItem(who),
        ...(puuid && connected && !who.platformId && !who.open
          ? [{ key: "profile", label: t("View Profile"), icon: <UserRound size={15} />, onPick: () => (who.onLeave?.(), void openProfile({ puuid, riotId })) }]
          : []),
        {
          key: "copy",
          label: t("Copy Riot ID"),
          icon: <Copy size={15} />,
          onPick: () =>
            void navigator.clipboard
              .writeText(riotId)
              .then(() => notify.success(t("Riot ID copied"), riotId))
              .catch(() => notify.error(t("Couldn't access the clipboard"))),
        },
      ];
  return <ContextMenu at={at && who ? { x: at.x, y: at.y, title: riotId, items } : null} onClose={close} />;
}

export function PlayerName({ gameName, tagLine, puuid, children, className }: { gameName?: string; tagLine?: string; puuid?: string; children: ReactNode; className?: string }) {
  const known = !!gameName && !!tagLine;
  return (
    <span
      className={`${className ?? ""} ${known ? "cursor-pointer select-none" : ""}`}
      onContextMenu={playerMenu({ gameName, tagLine, puuid })}
      onDoubleClick={(e) => {
        if (!known) return;
        e.preventDefault();
        e.stopPropagation();
        analysePlayer({ gameName, tagLine, puuid });
      }}
      title={known ? t("Double-click to view the profile, right-click for options") : undefined}
    >
      {children}
    </span>
  );
}
