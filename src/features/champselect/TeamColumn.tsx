// The client's team columns: your team down the left, the enemy down the right, 80px rows
// separated by the client's linework. A round portrait in its ring, the lane, the champion or
// the player, and the summoner spells; the player acting now is lit in gold. Each team has one clock.
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { playerMenu } from "@/components/PlayerMenu";
import { ContextMenu, type MenuAt } from "@/components/ContextMenu";
import { RoundChampionIcon } from "@/components/league";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { championIconUrl, lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { recordTone } from "@/lib/enemyIntel";
import { useChromaParents } from "@/lib/gameData";
import { formatPercent } from "@/lib/statNames";
import { HoverTip } from "@/components/HoverTip";
import { Swords } from "lucide-react";
import type { ChampSelectPlayer, ChampionSummary } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { t, tk } from "@/i18n";
import { BRAVERY_ID } from "@/lib/champSelectLogic";
import { CS_ART } from "./art";
import { clockRow, useClockValue, type DraftClock, type DraftView } from "./model";
import type { Mutes } from "./mutes";
import { reportLabel, type Reports } from "./reports";
import { showcasePlace, showcaseSkin } from "./skinShowcase";
import { SpellTip, type SpellInfo } from "./SpellTip";
import { EnemyCard, TONE, type EnemyIntel } from "./EnemyCard";

const LANE: Record<string, string> = { top: tk("Top"), jungle: tk("Jungle"), middle: tk("Mid"), bottom: tk("Bot"), utility: tk("Support") };
export const laneName = (pos?: string) => (pos && LANE[pos.toLowerCase()] ? t(LANE[pos.toLowerCase()]!) : "");

export const ROW_TOP = 96;
export const ROW_H = 80;

interface Common {
  view: DraftView;
  champs: Map<number, ChampionSummary> | null;
  clock: DraftClock;
}

export function AllyColumn({
  players,
  local,
  nameOf,
  shortNameOf,
  spellOf,
  mutes,
  reports,
  extra,
  ...c
}: Common & {
  players: ChampSelectPlayer[];
  local: number;
  nameOf: (p: ChampSelectPlayer) => string;
  /** Without the stand-in in brackets, for the large line beside the clock: both don't fit there. */
  shortNameOf: (p: ChampSelectPlayer) => string;
  spellOf: (id: number) => SpellInfo | undefined;
  mutes: Mutes;
  reports: Reports;
  /** Something at the end of a teammate's row (the swap button). */
  extra?: (p: ChampSelectPlayer) => React.ReactNode;
}) {
  const clockAt = clockRow(players.map((p) => p.cellId), local, c.view);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const parents = useChromaParents();
  return (
    <div className="absolute left-0 w-[304px]" style={{ top: ROW_TOP }}>
      {players.map((p, i) => {
        const mine = p.cellId === local;
        const acting = c.view.acting.get(p.cellId) ?? (mine && c.view.turn === "intent" ? "pick" : undefined);
        const champId = p.championId || p.championPickIntent || 0;
        const champ = champId === BRAVERY_ID ? t("Bravery") : champId ? c.champs?.get(champId)?.name : undefined;
        const intentOnly = !p.championId && !!p.championPickIntent;
        // Beside the clock there is only room for the name itself.
        const name = acting && mine ? shortNameOf(p) : nameOf(p);
        const muted = !mine && mutes.isMuted(p);
        const shownName = name || champ || laneName(p.assignedPosition) || t("Teammate");
        const lookup = p.gameName && p.tagLine ? () => useNav.getState().go("player-lookup", { lookupRiotId: `${p.gameName}#${p.tagLine}`, lookupPuuid: p.puuid }) : undefined;
        return (
          <Row key={p.cellId} index={i} acting={!!acting} side="left" back={<SkinShowcase row={i} skinId={showcaseSkin(p, acting === "pick", parents)} />}>
            {/* Your ban turn: as in the client, the champion you are about to ban stands in the spells' place. */}
            {mine && acting === "ban" ? (
              <BanChoice id={c.view.myBan?.championId ?? 0} />
            ) : (
            <div className="flex w-[24px] flex-col gap-[2px]">
              {[p.spell1Id, p.spell2Id].map((s, n) => {
                const spell = s ? spellOf(s) : undefined;
                return (
                  <SpellTip key={n} spell={spell} side="right" className="block h-[24px] w-[24px] overflow-hidden border border-grey-4 bg-hex-black">
                    {spell?.iconPath && <GameImage src={lcuAssetUrl(spell.iconPath)} alt="" className="h-full w-full" />}
                  </SpellTip>
                );
              })}
            </div>
            )}
            <Portrait id={champId} faded={intentOnly} muted={muted} className="ml-[12px]" />
            {/* The shadow keeps the names readable on a bright splash. */}
            <div className="relative ml-[11px] min-w-0 flex-1 leading-none [text-shadow:0_0_3px_rgb(var(--hex-black)),0_0_6px_rgb(var(--hex-black)/.9),0_1px_2px_rgb(var(--hex-black))]" onContextMenu={playerMenu({ gameName: p.gameName, tagLine: p.tagLine, puuid: p.puuid })}>
              {acting && mine && (
                <div className="mb-[3px] text-[12px] font-bold leading-[14px] tracking-[0.025em] text-gold-1">
                  {acting === "ban" ? t("Banning…") : c.view.turn === "intent" ? t("Declaring intent") : t("Picking…")}
                </div>
              )}
              <div className={`text-[11px] uppercase leading-[14px] tracking-[0.1em] ${mine ? "font-bold text-gold-2" : "text-grey-1"}`}>{laneName(p.assignedPosition)}</div>
              <button
                type="button"
                disabled={!lookup}
                onClick={lookup}
                title={lookup ? t("Open in Profile Analysis") : undefined}
                className={`mt-[3px] block max-w-full truncate text-left font-display text-[15px] font-bold leading-[18px] tracking-[0.025em] ${mine ? "text-gold-1" : intentOnly ? "text-grey-1" : "text-gold-1"} ${lookup ? "hover:text-gold-1" : "cursor-default"}`}
              >
                {champ ?? shortNameOf(p)}
              </button>
              {/* The player under their champion; a stand-in where the client hides teammates' names. */}
              {champ && name && <div className={`mt-[3px] truncate text-[11px] leading-[13px] tracking-[0.05em] ${mine ? "font-bold text-gold-2" : p.championId > 0 ? "text-gold-1/80" : "text-grey-1"}`}>{name}</div>}
              {(mutes.can(p) || reports.can(p)) && (
                // The client's mute and report buttons: over the row's end while the pointer is on the row, or on focus.
                <span className="pointer-events-none absolute right-[-12px] top-1/2 flex h-[78px] -translate-y-1/2 items-center gap-[4px] bg-[linear-gradient(90deg,transparent,rgb(var(--hex-black)/.85)_35%,rgb(var(--hex-black)/.85)_75%,transparent)] pl-[32px] pr-[20px] opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover/row:opacity-100">
                  {mutes.can(p) && <MuteButton muted={muted} onClick={() => void mutes.toggle(p, shownName)} />}
                  {reports.can(p) && (
                    <ReportButton
                      sent={reports.sent(p)}
                      onOpen={(x, y) =>
                        setMenu({
                          x,
                          y,
                          title: t("Report {name} for:", { name: shownName }),
                          items: reports.categories.map((k) => ({ key: k, label: reportLabel(k), onPick: () => void reports.send(p, k, shownName) })),
                        })
                      }
                    />
                  )}
                </span>
              )}
            </div>
            {extra?.(p) && <div className="mr-[12px] shrink-0">{extra(p)}</div>}
            {clockAt !== null && Math.abs(i - clockAt) < 1 && <ClockSpace />}
          </Row>
        );
      })}
      <Clock row={clockAt} clock={c.clock} />
      <ContextMenu at={menu} onClose={() => setMenu(null)} />
    </div>
  );
}

export function EnemyColumn({
  players,
  intelOf,
  record,
  laneOpponentId,
  myChampionId,
  onOpen,
  ...c
}: Common & {
  players: ChampSelectPlayer[];
  intelOf: (id: number) => EnemyIntel;
  /** Your games against a champion, in the period the pick advisor is set to. */
  record: (id: number) => { games: number; wins: number; losses: number; winRate: number } | undefined;
  /** The enemy most likely in your lane. */
  laneOpponentId?: number;
  myChampionId: number;
  /** How to play against this one. */
  onOpen: (id: number) => void;
}) {
  const clockAt = c.view.turn === "intent" ? null : clockRow(players.map((p) => p.cellId), -1, c.view);
  return (
    <div className="absolute right-0 w-[304px]" style={{ top: ROW_TOP }}>
      {players.map((p, i) => {
        const champ = p.championId === BRAVERY_ID ? t("Bravery") : p.championId ? c.champs?.get(p.championId)?.name : undefined;
        const acting = c.view.acting.get(p.cellId);
        const intel = p.championId > 0 ? intelOf(p.championId) : undefined;
        const lane = intel?.lane;
        const vs = p.championId ? record(p.championId) : undefined;
        const facing = !!p.championId && p.championId === laneOpponentId;
        return (
          <Row key={p.cellId} index={i} acting={!!acting} side="right">
            {/* Your team's row mirrored: from the right edge, the portrait, the name, then the clock. */}
            <HoverTip
              side="left"
              delay={250}
              className="group/enemy relative flex h-[62px] min-w-0 flex-1 flex-row-reverse items-center"
              tip={champ && intel && <EnemyCard id={p.championId} name={champ} intel={intel} myChampionId={myChampionId} myChampionName={c.champs?.get(myChampionId)?.name} laneName={laneName(lane ?? "")} />}
            >
              <Portrait id={p.championId} enemy />
              <div className="mr-[11px] min-w-[88px] text-right leading-none">
                <div className="truncate font-display text-[15px] font-bold leading-[18px] tracking-[0.025em] text-gold-1">{champ ?? (acting === "ban" ? t("Banning…") : acting ? t("Picking…") : "")}</div>
                <div className={`mt-[3px] flex items-center justify-end gap-[5px] text-[12px] leading-[14px] tracking-[0.025em] ${facing ? "text-gold-2" : "text-grey-1"}`}>
                  {facing && <Swords size={12} aria-label={t("Your lane opponent")} className="shrink-0" />}
                  {/* The client hides enemy lanes: Hexcore's guess. */}
                  <span className="truncate">{lane ? laneName(lane) : t("Opponent {n}", { n: i + 1 })}</span>
                </div>
              </div>
              {vs && vs.games > 0 && (
                <span className="mr-[12px] shrink-0 border-r border-grey-3 pr-[11px] text-right tabular-nums leading-none">
                  <span className={`block text-[14px] font-bold leading-[18px] ${TONE[recordTone(vs.games, vs.winRate)]}`}>{formatPercent(Math.round(vs.winRate))}</span>
                  <span className="mt-[3px] block text-[11px] leading-[14px] text-grey-1">{t("{w}W {l}L", { w: vs.wins, l: vs.losses })}</span>
                </span>
              )}
              {champ && p.championId > 0 && (
                <button
                  type="button"
                  aria-label={t("How to play against {name}", { name: champ })}
                  onClick={() => onOpen(p.championId)}
                  className="absolute inset-y-[-6px] left-0 right-[-20px] bg-gradient-to-l from-gold-1/10 to-transparent opacity-0 outline-none transition-opacity duration-150 hover:opacity-100 focus-visible:opacity-100"
                />
              )}
            </HoverTip>
            {clockAt !== null && Math.abs(i - clockAt) < 1 && <ClockSpace />}
          </Row>
        );
      })}
      <Clock row={clockAt} clock={c.clock} mirrored />
    </div>
  );
}

/** One row with the client's linework under it and the gold light of the player acting. */
function Row({ index, acting, side, back, children }: { index: number; acting: boolean; side: "left" | "right"; back?: React.ReactNode; children: React.ReactNode }) {
  const left = side === "left";
  return (
    <motion.div
      initial={{ opacity: 0, x: left ? -16 : 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.35, delay: 0.05 * index, ease: EASE }}
      className={`group/row relative flex items-center ${left ? "pl-[20px]" : "flex-row-reverse pr-[20px]"}`}
      style={{ height: ROW_H }}
    >
      {back}
      <motion.span
        aria-hidden
        initial={false}
        animate={{ opacity: acting ? 1 : 0 }}
        transition={{ duration: 0.3 }}
        className={`pointer-events-none absolute inset-y-[2px] ${left ? "left-0 right-0 bg-gradient-to-r" : "left-0 right-0 bg-gradient-to-l"} from-gold-2/25 via-gold-2/8 to-transparent`}
      />
      <motion.span
        aria-hidden
        initial={false}
        animate={{ scaleY: acting ? 1 : 0 }}
        transition={{ duration: 0.3, ease: EASE }}
        className={`pointer-events-none absolute inset-y-[2px] w-[6px] bg-gold-2 ${left ? "left-0" : "right-0"}`}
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

/**
 * The splash of a teammate's skin behind their row, as in the client: faded at both ends and cut along the
 * ring in the middle. The ring's mask is laid out for the whole window, so each row shows its own piece of it.
 */
function SkinShowcase({ row, skinId }: { row: number; skinId: number }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute left-[-12px] top-[-1px] h-[79px] w-[480px] overflow-hidden opacity-70"
      style={{
        WebkitMaskImage: `url(${CS_ART.skinShowcaseMask}), url(${CS_ART.splashRingMask})`,
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: "100% 100%, auto",
        WebkitMaskPosition: `0 0, -1px ${-ROW_TOP - row * ROW_H}px`,
        WebkitMaskComposite: "source-out",
      }}
    >
      <AnimatePresence initial={false}>
        {skinId > 0 && (
          <motion.div key={skinId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="absolute inset-0">
            <div className="absolute h-[270px] w-[480px]" style={showcasePlace(skinId)}>
              <GameImage eager src={skinSplashUrl(skinId)} alt="" className="h-full w-full !bg-transparent object-cover" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MuteButton({ muted, onClick }: { muted: boolean; onClick: () => void }) {
  const label = muted ? t("Unmute Player") : t("Mute Player");
  const [icon, hover] = muted ? [CS_ART.unmute, CS_ART.unmuteHover] : [CS_ART.mute, CS_ART.muteHover];
  return <ArtButton label={label} pressed={muted} icon={icon} hover={hover} onClick={onClick} />;
}

/** The client's report button; once a report is sent it stays, dimmed. */
function ReportButton({ sent, onOpen }: { sent: boolean; onOpen: (x: number, y: number) => void }) {
  return (
    <ArtButton
      label={sent ? t("Report Sent") : t("Report Player")}
      icon={sent ? CS_ART.reportSent : CS_ART.report}
      hover={sent ? CS_ART.reportSent : CS_ART.reportHover}
      onClick={(e) => {
        if (sent) return;
        const r = e.currentTarget.getBoundingClientRect();
        onOpen(r.left, r.bottom + 4);
      }}
    />
  );
}

function ArtButton({ label, pressed, icon, hover, onClick }: { label: string; pressed?: boolean; icon: string; hover: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={pressed} className="group/art pointer-events-auto relative block h-[26px] w-[26px]">
      <img src={icon} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-150 group-hover/art:opacity-0" />
      <img src={hover} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover/art:opacity-100" />
    </button>
  );
}

/** The champion you are about to ban, greyed, with the client's red ban mark on its corner. */
function BanChoice({ id }: { id: number }) {
  return (
    <span className="relative block h-[24px] w-[24px] shrink-0 border border-[#1e282d] bg-hex-black/60 bg-center bg-no-repeat" style={{ backgroundImage: id > 0 ? undefined : `url(${CS_ART.banIcon})`, backgroundSize: "66.7%" }}>
      <AnimatePresence initial={false}>
        {id > 0 && <motion.img key={id} src={championIconUrl(id)} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="absolute inset-0 h-full w-full brightness-75 grayscale-[0.6]" />}
      </AnimatePresence>
      {id > 0 && <img src={CS_ART.showcaseBanRed} alt="" className="pointer-events-none absolute -bottom-[5px] -left-[5px] h-[15px] w-[15px]" />}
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
      ) : id === BRAVERY_ID ? (
        <img src={CS_ART.braveryRound} alt="" className={`absolute inset-[2px] h-[58px] w-[58px] ${faded ? "opacity-55" : ""}`} />
      ) : (
        <span className={`absolute inset-[2px] rounded-full border-2 ${enemy ? "border-[#3c1d22] bg-[#140a0d]" : "border-grey-3 bg-[#0a1219]"}`} />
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
            className="absolute bottom-0 right-0 h-[20px] w-[20px] rounded-full bg-hex-black/85"
          />
        )}
      </AnimatePresence>
    </span>
  );
}

/** Keeps the end of a row free for the clock standing over it. */
const ClockSpace = () => <span aria-hidden className="w-[72px] shrink-0" />;

/** The team's clock: at the player acting, or between the two who are. */
function Clock({ row, clock, mirrored }: { row: number | null; clock: DraftClock; mirrored?: boolean }) {
  const left = useClockValue(clock, (c) => c.left);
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
          className={`pointer-events-none absolute top-0 flex items-center font-display text-[32px] font-bold leading-none tracking-[0.05em] text-gold-1 ${mirrored ? "left-[14px] flex-row-reverse" : "right-[14px]"}`}
        >
          <span className={`mx-[4px] h-0 w-0 border-y-[6px] border-y-transparent ${mirrored ? "border-l-[7px] border-l-loss" : "border-r-[7px] border-r-win"}`} />
          {left}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
