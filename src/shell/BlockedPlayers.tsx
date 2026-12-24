// The Blocked tab of the Add Friend window: everyone on your block list, by name, with a button to
// unblock them. The client has no such list: there you only find out when you look a player up.
// Right-click a player for their profile.
//
// Motion: an unblocked player slides out of the list; the filter's results move into place.
import { useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SummonerIcon } from "@/components/league";
import { EASE, useReduceMotion } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";

export const BLOCKED = "/lol-chat/v1/blocked-players";

export interface BlockedPlayer {
  id?: string;
  puuid: string;
  summonerId: number;
  gameName: string;
  gameTag: string;
  name?: string;
  icon: number;
}

const nameOf = (p: BlockedPlayer) => p.gameName || p.name || t("Unknown player");

export function BlockedPlayers({
  players,
  loading,
  onMenu,
  onChanged,
}: {
  players: BlockedPlayer[];
  loading: boolean;
  onMenu: (p: BlockedPlayer, e: MouseEvent) => void;
  onChanged: () => Promise<unknown>;
}) {
  const [filter, setFilter] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const reduce = useReduceMotion();
  const wanted = filter.trim().toLocaleLowerCase(localeTag());
  const shown = players
    .filter((p) => `${nameOf(p)}#${p.gameTag}`.toLocaleLowerCase(localeTag()).includes(wanted))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), localeTag()));

  async function unblock(p: BlockedPlayer) {
    setWorking(p.puuid);
    try {
      await lcu.del(`${BLOCKED}/${encodeURIComponent(p.id ?? p.puuid)}`);
      notify.success(t("Player unblocked"), `${nameOf(p)}#${p.gameTag}`);
      await onChanged();
    } catch (e) {
      notify.error(t("Could not unblock the player"), errorMessage(e));
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="px-6 pb-5">
        <p className="mb-3 text-center text-[12px] text-[#a09b8c]">{t("Blocked players can't message you, add you or invite you.")}</p>
        <input className="lol-input h-[34px]" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("Search blocked players")} aria-label={t("Search blocked players")} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden border-t border-gold-5 [scrollbar-gutter:stable]">
        <AnimatePresence initial={false}>
          {shown.map((p) => (
            <motion.div
              key={p.puuid}
              layout={reduce ? false : "position"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, x: -8 }}
              transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
              onContextMenu={(e) => {
                e.preventDefault();
                onMenu(p, e);
              }}
              className="flex h-[48px] items-center gap-[10px] border-b border-hex-line px-[14px] transition-colors duration-150 last:border-0 hover:bg-[#1e2328]/60"
            >
              <SummonerIcon id={p.icon > 0 ? p.icon : undefined} size={30} />
              <div className="min-w-0 flex-1 truncate text-[13px] text-gold-1">
                {nameOf(p)}
                {p.gameTag && <span className="text-[#a09b8c]">#{p.gameTag}</span>}
              </div>
              <button type="button" className="lol-btn-ghost lol-btn-sm min-w-[104px] shrink-0" disabled={working !== null} onClick={() => void unblock(p)} aria-label={t("Unblock {name}", { name: nameOf(p) })}>
                {working === p.puuid ? <Spinner size={12} /> : t("Unblock")}
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
        {shown.length === 0 && (
          <div className="flex h-[56px] items-center justify-center text-[12px] text-[#5b5a56]">
            {loading ? <Spinner size={14} /> : players.length === 0 ? t("You haven't blocked anyone.") : t("No blocked player by that name.")}
          </div>
        )}
      </div>
    </div>
  );
}
