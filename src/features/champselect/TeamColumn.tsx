// The client's team columns: your team down the left, the enemy down the right, 80px rows
// separated by the client's linework. A round portrait in its ring, the lane, the champion or
// the player, and the summoner spells; the player acting now is lit in gold. Each team has one clock.
import { AnimatePresence, motion } from "framer-motion";
import { RoundChampionIcon } from "@/components/league";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { formatPercent } from "@/lib/statNames";
import type { Lane } from "@/lib/laneMeta";
import type { ChampSelectPlayer, ChampionSummary } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { t, tk } from "@/i18n";
import { CS_ART } from "./art";
import { clockRow, type DraftView } from "./model";
import type { Mutes } from "./mutes";

const LANE: Record<string, string> = { top: tk("Top"), jungle: tk("Jungle"), middle: tk("Mid"), bottom: tk("Bot"), utility: tk("Support") };
export const laneName = (pos?: string) => (pos && LANE[pos.toLowerCase()] ? t(LANE[pos.toLowerCase()]!) : "");

export const ROW_TOP = 96;
export const ROW_H = 80;

interface Common {
  view: DraftView;
  champs: Map<number, ChampionSummary> | null;
  left: number | null;
}

export function AllyColumn({
  players,
  local,
  nameOf,
  spellIcon,
  mutes,
  extra,
  ...c
}: Common & {
  players: ChampSelectPlayer[];
  local: number;
  nameOf: (p: ChampSelectPlayer) => string;
  spellIcon: (id?: number) => string | undefined;
  mutes: Mutes;
  /** Something at the end of a teammate's row (the swap button). */
  extra?: (p: ChampSelectPlayer) => React.ReactNode;
}) {
  const clock = clockRow(players.map((p) => p.cellId), local, c.view);
  return (
    <div className="absolute left-0 w-[304px]" style={{ top: ROW_TOP }}>
      {players.map((p, i) => {
        const mine = p.cellId === local;
        const acting = c.view.acting.get(p.cellId) ?? (mine && c.view.turn === "intent" ? "pick" : undefined);
        const champId = p.championId || p.championPickIntent || 0;
        const champ = champId ? c.champs?.get(champId)?.name : undefined;
        const intentOnly = !p.championId && !!p.championPickIntent;
        const name = nameOf(p);
        const muted = !mine && mutes.isMuted(p);
        const lookup = p.gameName && p.tagLine ? () => useNav.getState().go("player-lookup", { lookupRiotId: `${p.gameName}#${p.tagLine}`, lookupPuuid: p.puuid }) : undefined;
        return (
          <Row key={p.cellId} index={i} acting={!!acting} side="left">
            <div className="flex w-[24px] flex-col gap-[2px]">
              {[p.spell1Id, p.spell2Id].map((s, n) => (
                <span key={n} className="block h-[24px] w-[24px] overflow-hidden border border-[#1e2328] bg-[#010a13]">
                  {spellIcon(s) && <GameImage src={spellIcon(s)!} alt="" className="h-full w-full" />}
                </span>
              ))}
            </div>
            <Portrait id={champId} faded={intentOnly} muted={muted} className="ml-[12px]" />
            <div className="relative ml-[11px] min-w-0 flex-1 leading-none">
              {acting && mine && (
                <div className="mb-[3px] text-[12px] font-bold leading-[14px] tracking-[0.025em] text-[#f0e6d2]">
                  {acting === "ban" ? t("Banning...") : c.view.turn === "intent" ? t("Declaring intent") : t("Picking...")}
                </div>
              )}
              <div className={`text-[11px] uppercase leading-[14px] tracking-[0.1em] ${mine ? "font-bold text-[#c8aa6e]" : "text-[#a09b8c]"}`}>{laneName(p.assignedPosition)}</div>
              <button
                type="button"
                disabled={!lookup}
                onClick={lookup}
                title={lookup ? t("Open in Player Lookup") : undefined}
                className={`mt-[3px] block max-w-full truncate text-left font-display text-[15px] font-bold leading-[18px] tracking-[0.025em] ${mine ? "text-[#f0e6d2]" : intentOnly ? "text-[#a09b8c]" : "text-[#f0e6d2]"} ${lookup ? "hover:text-gold-1" : "cursor-default"}`}
              >
                {champ ?? (mine ? name : name || "")}
              </button>
              {/* The player under their champion; empty where the client hides teammates' names. */}
              {champ && name && <div className={`mt-[3px] truncate text-[11px] leading-[13px] tracking-[0.05em] ${mine ? "font-bold text-[#c8aa6e]" : "text-[#a09b8c]"}`}>{name}</div>}
              {mutes.can(p) && <MuteButton muted={muted} onClick={() => void mutes.toggle(p, name || p.playerAlias || champ || laneName(p.assignedPosition) || t("Teammate"))} />}
            </div>
            {extra?.(p) && <div className="mr-[12px] shrink-0">{extra(p)}</div>}
            {clock !== null && Math.abs(i - clock) < 1 && <ClockSpace />}
          </Row>
        );
      })}
      <Clock row={clock} left={c.left} />
    </div>
  );
}

export function EnemyColumn({ players, laneGuess, vsYou, ...c }: Common & { players: ChampSelectPlayer[]; laneGuess: (id: number) => Lane | null | undefined; vsYou: (id: number) => { games: number; winRate: number } | undefined }) {
  const clock = c.view.turn === "intent" ? null : clockRow(players.map((p) => p.cellId), -1, c.view);
  return (
    <div className="absolute right-0 w-[304px]" style={{ top: ROW_TOP }}>
      {players.map((p, i) => {
        const champ = p.championId ? c.champs?.get(p.championId)?.name : undefined;
        const acting = c.view.acting.get(p.cellId);
        const lane = p.championId ? laneGuess(p.championId) : undefined;
        const vs = p.championId ? vsYou(p.championId) : undefined;
        return (
          <Row key={p.cellId} index={i} acting={!!acting} side="right">
            {/* Your team's row mirrored: from the right edge, the portrait, the name, then the clock. */}
            <Portrait id={p.championId} enemy />
            <div className="mr-[11px] min-w-0 text-right leading-none">
              <div className="truncate font-display text-[15px] font-bold leading-[18px] tracking-[0.025em] text-[#f0e6d2]">{champ ?? (acting === "ban" ? t("Banning...") : acting ? t("Picking...") : "")}</div>
              <div className="mt-[3px] truncate text-[12px] leading-[14px] tracking-[0.025em] text-[#a09b8c]">
                {/* The client hides enemy lanes: Hexcore's guess. */}
                {lane ? <span title={t("The client hides enemy lanes; this is where the champion is usually played")}>{laneName(lane)}</span> : t("Opponent {n}", { n: i + 1 })}
              </div>
            </div>
            {vs && vs.games > 0 && (
              <span className={`mr-[12px] shrink-0 text-[13px] font-bold tabular-nums leading-none ${vs.winRate >= 50 ? "text-[#0acbe6]" : "text-[#e84057]"}`} title={t("Your win rate in your games against this champion")}>
                {formatPercent(Math.round(vs.winRate))}
              </span>
            )}
            <span className="flex-1" />
            {clock !== null && Math.abs(i - clock) < 1 && <ClockSpace />}
          </Row>
        );
      })}
      <Clock row={clock} left={c.left} mirrored />
    </div>
  );
}

/** One row with the client's linework under it and the gold light of the player acting. */
function Row({ index, acting, side, children }: { index: number; acting: boolean; side: "left" | "right"; children: React.ReactNode }) {
  const left = side === "left";
  return (
    <motion.div
      initial={{ opacity: 0, x: left ? -16 : 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, delay: 0.05 * index, ease: EASE }}
      className={`group/row relative flex items-center ${left ? "pl-[20px]" : "flex-row-reverse pr-[20px]"}`}
      style={{ height: ROW_H }}
    >
      <motion.span
        aria-hidden
        initial={false}
        animate={{ opacity: acting ? 1 : 0 }}
        transition={{ duration: 0.3 }}
        className={`pointer-events-none absolute inset-y-[2px] ${left ? "left-0 right-0 bg-gradient-to-r" : "left-0 right-0 bg-gradient-to-l"} from-[#c8aa6e]/25 via-[#c8aa6e]/8 to-transparent`}
      />
      <motion.span
        aria-hidden
        initial={false}
        animate={{ scaleY: acting ? 1 : 0 }}
        transition={{ duration: 0.3, ease: EASE }}
        className={`pointer-events-none absolute inset-y-[2px] w-[6px] bg-[#c8aa6e] ${left ? "left-0" : "right-0"}`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute bottom-[-9px] h-[18px] w-[290px] bg-no-repeat ${left ? "left-[14px]" : "right-[14px] -scale-x-100"}`}
        style={{ backgroundImage: `url(${CS_ART.linework})`, backgroundSize: "auto 18px", backgroundPosition: "left center" }}
      />
      <div className={`relative flex min-w-0 flex-1 items-center ${left ? "" : "flex-row-reverse"}`}>{children}</div>
    </motion.div>
  );
}

/** The client's mute button: over the row's end while the pointer is on the row, or on focus. */
function MuteButton({ muted, onClick }: { muted: boolean; onClick: () => void }) {
  const label = muted ? t("Unmute Player") : t("Mute Player");
  const [icon, hover] = muted ? [CS_ART.unmute, CS_ART.unmuteHover] : [CS_ART.mute, CS_ART.muteHover];
  return (
    <span className="pointer-events-none absolute inset-y-[-6px] right-0 flex items-center bg-gradient-to-l from-[#010a13] from-55% to-transparent pl-[28px] pr-[8px] opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover/row:opacity-100">
      <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={muted} className="group/mute pointer-events-auto relative block h-[26px] w-[26px]">
        <img src={icon} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-150 group-hover/mute:opacity-0" />
        <img src={hover} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover/mute:opacity-100" />
      </button>
    </span>
  );
}

function Portrait({ id, faded, enemy, muted, className = "" }: { id: number; faded?: boolean; enemy?: boolean; muted?: boolean; className?: string }) {
  return (
    <span className={`relative block h-[62px] w-[62px] shrink-0 ${className}`}>
      {id > 0 ? (
        <motion.span key={id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: faded ? 0.55 : 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE }} className="absolute inset-[2px]">
          <RoundChampionIcon id={id} size={58} ring={2} className={faded ? "grayscale-[0.6]" : ""} />
        </motion.span>
      ) : (
        <span className={`absolute inset-[2px] rounded-full border-2 ${enemy ? "border-[#3c1d22] bg-[#140a0d]" : "border-[#3c3c41] bg-[#0a1219]"}`} />
      )}
      <AnimatePresence initial={false}>
        {muted && (
          <motion.img
            key="muted"
            src={CS_ART.mute}
            alt={t("Muted")}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="absolute bottom-0 right-0 h-[20px] w-[20px] rounded-full bg-[#010a13]/85"
          />
        )}
      </AnimatePresence>
    </span>
  );
}

/** Keeps the end of a row free for the clock standing over it. */
const ClockSpace = () => <span aria-hidden className="w-[72px] shrink-0" />;

/** The team's clock: at the player acting, or between the two who are. */
function Clock({ row, left, mirrored }: { row: number | null; left: number | null; mirrored?: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {row !== null && left !== null && (
        <motion.span
          key="clock"
          initial={{ opacity: 0, y: row * ROW_H }}
          animate={{ opacity: 1, y: row * ROW_H }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
          style={{ height: ROW_H }}
          className={`pointer-events-none absolute top-0 flex items-center font-display text-[32px] font-bold leading-none tracking-[0.05em] text-[#f0e6d2] ${mirrored ? "left-[14px] flex-row-reverse" : "right-[14px]"}`}
        >
          <span className={`mx-[4px] h-0 w-0 border-y-[6px] border-y-transparent ${mirrored ? "border-l-[7px] border-l-[#e84057]" : "border-r-[7px] border-r-[#0acbe6]"}`} />
          {left}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
