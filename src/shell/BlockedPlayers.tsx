// The Blocked tab of the Add Friend window: everyone on your block list, by name, with a button to
// unblock them. The client has no such list: there you only find out when you look a player up.
// Right-click a player for their profile.
//
// Motion: an unblocked player fades out of the list; the filter's results move into place.
import { useState, type MouseEvent } from "react";
import { AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { CellButton, PlayerCell } from "@/shell/PlayerCell";
import { notify } from "@/stores/notifications";
import { fold } from "@/lib/searchText";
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
  const wanted = fold(filter.trim());
  const shown = players
    .filter((p) => fold(`${nameOf(p)}#${p.gameTag}`).includes(wanted))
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
      <p className="ml-[20px] mt-[6px] h-[24px] shrink-0 truncate text-[12px] leading-[16px] text-gold-1/85">{t("Blocked players can't message you, add you or invite you.")}</p>
      <input
        className="ml-[20px] h-[32px] w-[551px] shrink-0 border border-gold-4 bg-hex-black px-[7px] text-[13px] text-gold-1 outline-none transition-colors duration-150 placeholder:text-[#a09b8c] focus:border-gold-2"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder={t("Search blocked players")}
        aria-label={t("Search blocked players")}
      />
      <div className="mb-[14px] mt-[14px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden pl-[20px] [scrollbar-gutter:stable]">
        <div className="grid grid-cols-3">
          <AnimatePresence initial={false}>
            {shown.map((p) => (
              <PlayerCell key={p.puuid} puuid={p.puuid} name={nameOf(p)} tag={p.gameTag} icon={p.icon > 0 ? p.icon : undefined} picture={<SummonerIcon id={p.icon > 0 ? p.icon : undefined} size={30} />} keepActions onMenu={(e) => onMenu(p, e)}>
                <CellButton label={t("Unblock {name}", { name: nameOf(p) })} disabled={working !== null} onClick={() => void unblock(p)}>
                  {working === p.puuid ? <Spinner size={12} /> : <X size={15} strokeWidth={2.5} />}
                </CellButton>
              </PlayerCell>
            ))}
          </AnimatePresence>
        </div>
        {shown.length === 0 && (
          <div className="flex h-[56px] items-center justify-center text-[12px] text-[#5b5a56]">
            {loading ? <Spinner size={14} /> : players.length === 0 ? t("You haven't blocked anyone.") : t("No blocked player by that name.")}
          </div>
        )}
      </div>
    </div>
  );
}
