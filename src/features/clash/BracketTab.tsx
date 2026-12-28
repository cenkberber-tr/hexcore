// Clash › Bracket: the rounds as columns with the lines between their matches, the consolation bracket
// beside it, your way through in blue. A team opens its players (ScoutDialog).
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FadeSwitch } from "@/components/motion";
import { Tabs } from "@/components/ui";
import { BYE, nextMatch, opponentOf, ownMatch, rounds, type Bracket, type BracketMatch, type BracketTeam } from "@/lib/clash";
import { t } from "@/i18n";
import { CLASH_ART, type ClashNow } from "./data";
import { Empty, TeamLogo } from "./parts";
import { PhaseLine } from "./PhaseLine";
import { ScoutDialog } from "./ScoutDialog";

/** The client's match box and the room between the columns. */
const W = 250;
const H = 62;
const GAP = 66;

export function BracketTab({ clash }: { clash: ClashNow }) {
  const [picked, setPicked] = useState<boolean | null>(null);
  const [team, setTeam] = useState<BracketTeam | null>(null);
  const b = clash.bracket;
  if (!b) return <Empty art={`${CLASH_ART}/winners/no-results.png`} title={t("The bracket is drawn once the tournament starts.")} />;
  const me = Number(clash.roster?.id ?? -1);
  const next = nextMatch(b, me);
  const other = next && opponentOf(b, next, me);
  const own = ownMatch(b, me);
  // On the side your team plays on, until the other is picked.
  const losers = picked ?? own?.loserBracket ?? false;
  const hasLosers = b.matches.some((m) => m.loserBracket);
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-[24px]">
        <h2 className="flex-1 font-display text-[20px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("{n}-team bracket", { n: b.size })}{b.isComplete ? ` ◇ ${t("Complete")}` : ""}</h2>
        {hasLosers && <Tabs tabs={[{ id: "main", label: t("Main bracket") }, { id: "losers", label: t("Consolation") }]} value={losers ? "losers" : "main"} onChange={(v) => setPicked(v === "losers")} />}
      </div>
      <FadeSwitch id={String(losers)} className="min-h-0 flex-1">
        <Columns b={b} losers={losers} me={me} own={own?.id} onTeam={setTeam} />
      </FadeSwitch>
      <PhaseLine clash={clash}>
        {next && (
          <div className="flex items-center gap-[10px] text-[13px] text-grey-1">
            {other === "bye" ? t("Free win: you go straight to the next round") : other === "waiting" ? t("Your next opponent is still playing") : other && (
              <>
                {t("Your opponent")} <TeamLogo id={other.logo} color={other.logoColor} size={34} />
                <button type="button" className="lol-btn" onClick={() => setTeam(other)}>{t("View Opponent")}</button>
              </>
            )}
          </div>
        )}
      </PhaseLine>
      <ScoutDialog team={team} onClose={() => setTeam(null)} sample={clash.sample} />
    </div>
  );
}

function Columns({ b, losers, me, own, onTeam }: { b: Bracket; losers: boolean; me: number; /** The match to open on, where the bracket is larger than the page. */ own?: number; onTeam: (x: BracketTeam) => void }) {
  const cols = useMemo(() => rounds(b, losers), [b, losers]);
  const most = Math.max(1, ...cols.map((c) => c.length));
  const height = Math.max(most * (H + 26), 300);
  /** Middle of a match: a column's matches share the height evenly, so each stands between the two it comes from. */
  const mid = (col: number, row: number) => ((row + 0.5) * height) / cols[col]!.length;
  const left = (col: number) => col * (W + GAP);
  const box = useRef<HTMLDivElement>(null);
  const [c0, r0] = cols.reduce<[number, number]>((at, col, c) => { const row = col.findIndex((m) => m.id === own); return row >= 0 ? [c, row] : at; }, [-1, -1]);
  const spot = c0 >= 0 ? { x: left(c0) + W / 2, y: 30 + mid(c0, r0) } : null;
  // Once for each match, not at every answer: where you scrolled to stays.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !spot) return;
    el.scrollLeft = spot.x - el.clientWidth / 2;
    el.scrollTop = spot.y - el.clientHeight / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, losers]);
  return (
    <div ref={box} className="flex h-full overflow-auto [scrollbar-gutter:stable]">
      <div className="relative mx-auto my-auto shrink-0" style={{ width: cols.length * (W + GAP) - GAP, height: height + 30 }}>
        <svg aria-hidden className="absolute left-0 top-[30px]" width="100%" height={height}>
          {cols.slice(1).flatMap((col, c) => cols[c]!.map((from, row) => {
            const to = Math.min(col.length - 1, Math.floor((row * col.length) / cols[c]!.length));
            const x = left(c) + W;
            const own = from.winnerId === me && me > 0;
            return <path key={from.id} d={`M${x},${mid(c, row)} H${x + GAP / 2} V${mid(c + 1, to)} H${x + GAP}`} fill="none" className={own ? "stroke-teal-2" : "stroke-gold-4"} strokeWidth={own ? 2 : 1} opacity={own ? 1 : 0.6} />;
          }))}
        </svg>
        {cols.map((col, c) => (
          <div key={c}>
            <div className="absolute top-0 text-center font-display text-[12px] font-bold uppercase text-gold-2" style={{ left: left(c), width: W }}>{c === cols.length - 1 ? (losers ? t("Consolation Finals") : t("Finals")) : t("Round {n}", { n: c + 1 })}</div>
            {col.map((m, row) => <Match key={m.id} b={b} m={m} me={me} onTeam={onTeam} style={{ left: left(c), top: 30 + Math.round(mid(c, row) - H / 2), width: W, height: H }} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Match({ b, m, me, onTeam, style }: { b: Bracket; m: BracketMatch; me: number; onTeam: (x: BracketTeam) => void; style: React.CSSProperties }) {
  const mine = me > 0 && (m.rosterId1 === me || m.rosterId2 === me);
  return (
    <div className={`absolute flex items-center border bg-hex-black/80 ${mine ? "border-teal-2" : "border-gold-4/70"}`} style={style}>
      <Side b={b} m={m} id={m.rosterId1} me={me} onTeam={onTeam} />
      <span className={`w-[20px] shrink-0 text-center text-[11px] ${m.status === "STARTED" ? "text-teal-2" : "text-grey-2"}`} title={m.status === "STARTED" ? t("Match in progress") : undefined}>vs</span>
      <Side b={b} m={m} id={m.rosterId2} me={me} onTeam={onTeam} mirrored />
    </div>
  );
}

function Side({ b, m, id, me, onTeam, mirrored }: { b: Bracket; m: BracketMatch; id: number; me: number; onTeam: (x: BracketTeam) => void; mirrored?: boolean }) {
  const team = b.rosters.find((r) => r.rosterId === id);
  if (!team) {
    return (
      <span className="flex h-full min-w-0 flex-1 items-center justify-center text-[12px] text-grey-2" title={id === BYE ? t("Nobody stands here: the other team wins at once.") : t("Teams are still playing for this place.")}>
        {id === BYE ? t("BYE##clash") : <img src={`${CLASH_ART}/brackets/roster-tbd.png`} alt="" className="h-[14px] w-[70px] object-contain opacity-60" />}
      </span>
    );
  }
  const over = m.winnerId > 0;
  const won = m.winnerId === id;
  return (
    <button type="button" title={team.name} onClick={() => onTeam(team)} className={`flex h-full min-w-0 flex-1 items-center justify-center gap-[8px] transition-[background-color,opacity] duration-150 hover:bg-gold-1/[0.07] ${mirrored ? "flex-row-reverse" : ""} ${over && !won ? "opacity-50" : ""}`}>
      <span className={over && !won ? "grayscale" : ""}><TeamLogo id={team.logo} color={team.logoColor} size={46} /></span>
      <span className={`font-display text-[14px] font-bold ${id === me ? (won ? "text-teal-2" : "text-[#fabe0a]") : won ? "text-gold-2" : "text-gold-1"}`}>{team.shortName}</span>
    </button>
  );
}
