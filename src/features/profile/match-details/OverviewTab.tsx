// The match details window's Overview tab, from the client's game timeline: the gold chart (team
// lead, each team's gold, or each champion's), the objectives and kills of every minute under it,
// and the map with where champions died and buildings fell.
//
// Motion: the lines grow out of the base line when a chart is picked, the pointer's line runs
// through both charts, and the map's marks fade.

import { useEffect, useMemo, useState } from "react";
import { animate, AnimatePresence, motion } from "framer-motion";
import { HoverTip } from "@/components/HoverTip";
import { RoundChampionIcon } from "@/components/league";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { ClientImg, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { championIconUrl } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { leadPoints, MAP_BOUNDS, niceTicks, type EventFrame, type KillRow, type MapMark, type Overview, type Side, type Victim } from "@/lib/matchOverview";
import { t } from "@/i18n";
import { durationText, MH } from "./parts";

const BLUE = "#4788b6";
const RED = "#e62142";
const OWN = "#fabe0a";
const EVEN = "rgb(var(--gold-soft))";
const COLOR: Record<Side, string> = { mine: BLUE, theirs: RED };
/** The client's art is numbered by team: the shown player's is always drawn as 100, the blue one. */
const TEAM: Record<Side, 100 | 200> = { mine: 100, theirs: 200 };
const ART_COLOR: Record<Side, string> = { mine: "blue", theirs: "red" };

const W = 687;
const H = 325;
const M = { t: 14, b: 25, l: 43, r: 20 };
const PLOT_W = W - M.l - M.r;
const PLOT_H = H - M.t - M.b;

type ChartKind = "lead" | "team" | "champion";
interface Line {
  key: string;
  color: string;
  points: { x: number; y: number }[];
}

const clock = (ms: number) => durationText(Math.round(ms / 1000));

/** 0 → 1 each time `id` changes; the chart's lines are drawn from the base line by it. */
function useGrow(id: string) {
  const [k, setK] = useState(0);
  useEffect(() => {
    const run = animate(0, 1, { duration: 0.43, delay: 0.1, ease: "easeOut", onUpdate: setK });
    return () => run.stop();
  }, [id]);
  return k;
}

function GoldChart({ data, kind, shown, hover, told, onHover }: { data: Overview; kind: ChartKind; shown: ReadonlySet<number>; hover: number | null; /** Whether the pointer is on this chart: only then does it say the gold. */ told: boolean; onHover: (i: number | null) => void }) {
  const champs = useChampions();
  const grow = useGrow(kind);
  const gold = data.gold;
  const end = gold[gold.length - 1]!.timestamp || 1;
  const px = (ms: number) => M.l + (ms / end) * PLOT_W;

  const lines = useMemo<Line[]>(() => {
    if (kind === "lead") return [{ key: "lead", color: EVEN, points: gold.map((g) => ({ x: g.timestamp, y: g.mine - g.theirs })) }];
    if (kind === "team") return (["mine", "theirs"] as const).map((s) => ({ key: s, color: COLOR[s], points: gold.map((g) => ({ x: g.timestamp, y: g[s] })) }));
    return data.players
      .filter((p) => shown.has(p.participantId))
      .map((p) => ({ key: String(p.participantId), color: p.owner ? OWN : COLOR[p.side], points: gold.map((g) => ({ x: g.timestamp, y: g.byPlayer[p.participantId] ?? 0 })) }));
  }, [kind, gold, data.players, shown]);

  // Every champion sets the scale, so the lines don't jump as they are switched on and off.
  const top = useMemo(() => {
    const all = kind === "lead" ? gold.map((g) => Math.abs(g.mine - g.theirs)) : kind === "team" ? gold.map((g) => Math.max(g.mine, g.theirs)) : gold.flatMap((g) => Object.values(g.byPlayer));
    return Math.max(1, Math.ceil(Math.max(...all) / 1000)) * 1000;
  }, [kind, gold]);
  const low = kind === "lead" ? -top : 0;
  const still = (v: number) => M.t + PLOT_H - ((v - low) / (top - low)) * PLOT_H;
  const py = (v: number) => still(v * grow);
  const path = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${px(p.x).toFixed(1)} ${py(p.y).toFixed(1)}`).join("");
  const lead = kind === "lead" ? leadPoints(lines[0]!.points) : [];
  const half = (sign: 1 | -1) => lead.map((p) => ({ x: p.x, y: sign * p.y > 0 ? p.y : 0 }));
  const colorAt = (line: Line, y: number) => (kind === "lead" ? (y > 0 ? BLUE : y < 0 ? RED : EVEN) : line.color);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const ms = ((((e.clientX - box.left) / box.width) * W - M.l) / PLOT_W) * end;
    let best = 0;
    gold.forEach((g, i) => {
      if (Math.abs(g.timestamp - ms) < Math.abs(gold[best]!.timestamp - ms)) best = i;
    });
    onHover(best);
  };

  const at = hover !== null ? gold[hover] : undefined;
  const tips = at
    ? lines.map((line) => {
        const y = line.points[hover!]!.y;
        const time = clock(at.timestamp);
        const label =
          kind === "lead"
            ? y === 0
              ? t("Even at {time}", { time })
              : t("{team} ahead by {gold} at {time}", { team: y > 0 ? t("Blue") : t("Red"), gold: formatNumber(Math.abs(y)), time })
            : t("{gold} at {time}", { gold: formatNumber(y), time });
        const player = kind === "champion" ? data.players.find((p) => String(p.participantId) === line.key) : undefined;
        return { key: line.key, label, color: colorAt(line, y), name: player && champs?.get(player.championId)?.name, y: still(y) };
      })
    : [];
  const tipLeft = !!at && px(at.timestamp) > W / 2;

  return (
    <div className="relative" style={{ width: W, height: H }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={() => onHover(null)} className="block cursor-default select-none" role="img" aria-label={t("Gold chart")}>
        <g fontSize={12} fill="#a09b8c" letterSpacing=".03em" textAnchor="end">
          {niceTicks(low, top, kind === "lead" ? 8 : 6).map((v) => (
            <g key={v}>
              <line x1={M.l} x2={W - M.r} y1={still(v)} y2={still(v)} stroke={v === 0 ? "rgb(var(--gold-soft))" : "#666"} strokeWidth={v === 0 ? 0.9 : 0.5} />
              <text x={M.l - 7} y={still(v) + 4}>
                {v === 0 ? "0" : t("{n}k", { n: formatNumber(Math.abs(v) / 1000) })}
              </text>
            </g>
          ))}
          {niceTicks(0, end / 60000, 5).map((m) => (
            <text key={m} x={px(m * 60000) + 15} y={H - 6}>
              {clock(m * 60000)}
            </text>
          ))}
        </g>
        {kind === "lead" ? (
          ([1, -1] as const).map((sign) => {
            const color = sign > 0 ? BLUE : RED;
            const clip = `gold-lead-${sign > 0 ? "up" : "down"}`;
            return (
              <g key={sign}>
                <clipPath id={clip}>
                  <rect x={0} width={W} y={sign > 0 ? 0 : still(0)} height={sign > 0 ? still(0) : H - still(0)} />
                </clipPath>
                <path d={`${path(half(sign))}L${px(end)} ${py(0)}L${px(0)} ${py(0)}Z`} fill={color} opacity={0.3} />
                <path d={path(lead)} clipPath={`url(#${clip})`} fill="none" stroke={color} strokeWidth={2} />
              </g>
            );
          })
        ) : (
          <AnimatePresence initial={false}>
            {lines.map((l) => (
              <motion.path key={l.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }} d={path(l.points)} fill="none" stroke={l.color} strokeWidth={2} />
            ))}
          </AnimatePresence>
        )}
        {at && <line x1={px(at.timestamp)} x2={px(at.timestamp)} y1={0} y2={H - M.b} stroke="rgb(var(--gold-soft))" strokeWidth={0.7} pointerEvents="none" />}
        {lines.map((l) =>
          l.points.map((p, i) => (
            <circle key={`${l.key}-${i}`} cx={px(p.x)} cy={py(p.y)} r={i === hover ? 5.6 : 4.2} fill={colorAt(l, p.y)} stroke="#000" strokeWidth={1.5} style={{ transition: "r 100ms" }} />
          )),
        )}
      </svg>
      {told && at && tips.length > 0 && (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap border-2 border-[rgb(var(--gold-tip))] bg-[#1a1c21] px-[14px] py-[9px] text-[12px] leading-[18px] text-gold-1 shadow-[0_0_14px_rgba(0,0,0,0.6)]"
          style={{
            left: px(at.timestamp) + (tipLeft ? -14 : 14),
            top: Math.max(4, Math.min(H - 30 - tips.length * 18, Math.min(...tips.map((x) => x.y)) - 12)),
            transform: tipLeft ? "translateX(-100%)" : undefined,
          }}
        >
          {tips.map((x) => (
            <div key={x.key} className="flex items-center gap-[7px]">
              {kind !== "lead" && <span className="h-[7px] w-[7px] rounded-full" style={{ background: x.color }} />}
              {x.name && <span className="text-[#a09b8c]">{x.name}</span>}
              {x.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Objectives and kills, minute by minute

const FACE = "block h-[36px] w-[36px] shrink-0";

function VictimIcon({ v }: { v: Victim }) {
  if ("championId" in v) return <ClientImg src={championIconUrl(v.championId)} alt="" className={FACE} />;
  // The nexus has no mark of its own in this set: its building's does.
  const art = v.objective === "nexus" ? `nexus_building_${ART_COLOR[v.side]}` : `${v.objective}-${TEAM[v.side]}`;
  return <span className={`${FACE} bg-contain bg-center bg-no-repeat`} style={{ backgroundImage: `url(${MH}/${art}.png)` }} />;
}

const Swords = () => <img src={`${MH}/kills.png`} alt="" className="mx-[10px] h-[14px] w-[14px]" />;

function FrameTip({ rows, side, time }: { rows: KillRow[]; side: Side; time: number }) {
  return (
    <div className="max-w-[420px] px-[16px] py-[12px]">
      <div className="mb-[8px] text-center font-bold tabular-nums text-gold-1">{clock(time)}</div>
      <div className="flex flex-col gap-[6px]">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center">
            <img src={r.championId ? championIconUrl(r.championId) : `${MH}/minion-${TEAM[side]}.jpg`} alt="" className={FACE} />
            <Swords />
            <span className="flex flex-wrap gap-[4px]">
              {r.victims.map((v, n) => (
                <VictimIcon key={n} v={v} />
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EventChart({ events, end, hover, onHover }: { events: EventFrame[]; end: number; hover: number | null; onHover: (i: number | null) => void }) {
  const most = Math.max(1, ...events.flatMap((f) => [f.sides.mine.kills, f.sides.theirs.kills]));
  const size = (kills: number) => (most === 1 ? 4 : 2 + (6 * kills) / most) * 2;
  const step = PLOT_W / Math.max(1, events.length - 1);
  const label = `${t("Objectives")} / ${t("Kills")}`;
  return (
    <div className="relative" style={{ width: W, height: 95 }}>
      {(["mine", "theirs"] as const).map((side, n) => (
        <div key={side} className="absolute left-[13px] h-[42px] w-[662px]" style={{ top: n ? 50 : 5, background: side === "mine" ? "rgba(71,136,182,.16)" : "rgba(230,33,66,.14)" }}>
          <span className="pointer-events-none absolute left-[6px] top-[3px] text-[12px] leading-[14px] text-[#a09b8c] opacity-60">{label}</span>
        </div>
      ))}
      {hover !== null && events[hover] && <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-gold-soft opacity-70" style={{ left: M.l + (events[hover]!.timestamp / end) * PLOT_W }} />}
      {events.map((f, i) => (
        <span key={i} onMouseEnter={() => onHover(i)} onMouseLeave={() => onHover(null)} className="absolute inset-y-0" style={{ left: M.l + (f.timestamp / end) * PLOT_W - step / 2, width: step }}>
          {(["mine", "theirs"] as const).map((side, n) => {
            const s = f.sides[side];
            if (!s.rows.length) return null;
            return (
              <HoverTip key={side} delay={60} tip={<FrameTip rows={s.rows} side={side} time={f.timestamp} />} className="absolute inset-x-0 h-[42px] transition-[filter] duration-150 hover:brightness-150" style={{ top: n ? 50 : 5 }}>
                {s.objective && (
                  <span
                    className="absolute left-1/2 top-[1px] h-[20px] w-[20px] -translate-x-1/2 bg-contain bg-center bg-no-repeat"
                    style={{ backgroundImage: `url(${MH}/${s.objective === "nexus" ? `nexus_building_${ART_COLOR[side]}` : `${s.objective}-${TEAM[side]}`}.png)` }}
                  />
                )}
                {s.kills > 0 && <span className="absolute left-1/2 top-[31px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: size(s.kills), height: size(s.kills), background: COLOR[side] }} />}
              </HoverTip>
            );
          })}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The map

const MAP = 279;
const loser = (m: MapMark): Side => (m.side === "mine" ? "theirs" : "mine");

function MapTip({ mark, data }: { mark: MapMark; data: Overview }) {
  const champion = (id: number | undefined) => data.players.find((p) => p.participantId === id)?.championId;
  const killer = champion(mark.killer);
  const victim = champion(mark.victim);
  return (
    <div className="px-[14px] py-[10px]">
      <div className="flex items-center">
        <img src={killer ? championIconUrl(killer) : `${MH}/minion-${TEAM[mark.side]}.jpg`} alt="" className={FACE} />
        <Swords />
        <VictimIcon v={victim ? { championId: victim } : { objective: mark.building ?? "tower", side: loser(mark) }} />
      </div>
      <div className="mt-[6px] text-center tabular-nums text-gold-1">{clock(mark.timestamp)}</div>
    </div>
  );
}

function MapView({ data, mapId, what, player }: { data: Overview; mapId: number; what: "kills" | "buildings"; player: number | null }) {
  const bounds = MAP_BOUNDS[mapId]!;
  const fade = useTransition(DURATION.fade);
  const marks = (what === "kills" ? data.kills : data.buildings).filter((m) => player === null || m.killer === player || m.victim === player);
  const at = (v: number, axis: 0 | 1) => ((v - bounds.min[axis]) / (bounds.max[axis] - bounds.min[axis])) * MAP;
  return (
    <div className="relative border border-gold-6 bg-hex-black" style={{ width: MAP + 2, height: MAP + 2 }}>
      <img src={`${MH}/map${mapId}.png`} alt="" draggable={false} className="h-full w-full" />
      <AnimatePresence initial={false}>
        {marks.map((m) => {
          const died = what === "kills" && player !== null && m.victim === player;
          const art = what === "buildings" ? `${m.building}_building_${ART_COLOR[loser(m)]}` : died ? `dead_${ART_COLOR[loser(m)]}` : null;
          const s = what === "buildings" ? 24 : died ? 18 : 8;
          return (
            <motion.span
              key={`${what}-${m.timestamp}-${m.killer}-${m.victim ?? m.building}-${died}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              className="absolute hover:z-10"
              style={{ left: at(m.x, 0) - s / 2, top: MAP - at(m.y, 1) - s / 2, width: s, height: s }}
            >
              <HoverTip delay={40} tip={<MapTip mark={m} data={data} />} className="block h-full w-full transition-[filter] duration-100 hover:brightness-150">
                {art ? (
                  <span className="block h-full w-full bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${MH}/${art}.png)` }} />
                ) : (
                  <span className="block h-full w-full rounded-full border border-black/70" style={{ background: COLOR[m.side] }} />
                )}
              </HoverTip>
            </motion.span>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** The round portraits that switch a champion's line, or the map's player, on and off. */
function Faces({ data, on, onToggle, className = "" }: { data: Overview; on: (id: number) => boolean; onToggle: (id: number) => void; className?: string }) {
  const champs = useChampions();
  return (
    <div className={className}>
      {(["mine", "theirs"] as const).map((side) => (
        <span key={side} className="flex gap-[6px]">
          {data.players
            .filter((p) => p.side === side)
            .map((p) => {
              const active = on(p.participantId);
              const name = champs?.get(p.championId)?.name;
              return (
                <button
                  key={p.participantId}
                  type="button"
                  data-sound="gridClick"
                  aria-pressed={active}
                  aria-label={name}
                  title={name}
                  onClick={() => onToggle(p.participantId)}
                  className={`rounded-full p-[2px] transition-[filter] duration-150 hover:brightness-100 ${active ? "" : "brightness-50"}`}
                  style={{ background: p.owner ? OWN : COLOR[side] }}
                >
                  <RoundChampionIcon id={p.championId} size={23} ring={0} />
                </button>
              );
            })}
        </span>
      ))}
    </div>
  );
}

export function OverviewTab({ data, loading, mapId }: { data: Overview | null; loading: boolean; mapId: number }) {
  const [kind, setKind] = useState<ChartKind>("lead");
  const [what, setWhat] = useState<"kills" | "buildings">("kills");
  const [player, setPlayer] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [onGold, setOnGold] = useState(false);
  const [toggled, setToggled] = useState<ReadonlySet<number>>(new Set());
  // Your own line starts shown: `toggled` holds what differs from that.
  const shown = useMemo(() => new Set((data?.players ?? []).filter((p) => toggled.has(p.participantId) !== p.owner).map((p) => p.participantId)), [data, toggled]);
  if (!data) {
    return (
      <div className="flex h-full items-center justify-center">
        {loading ? <Spinner size={26} /> : <p className="max-w-[560px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{t("This game has no available timeline data")}</p>}
      </div>
    );
  }
  const toggle = (id: number) =>
    setToggled((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <div className="flex h-full pl-[25px] pr-[34px]">
      <div className="w-[700px] shrink-0">
        <div className="flex h-[38px] items-center gap-[14px]">
          <Select
            aria-label={t("Select a graph")}
            variant="display"
            className="w-[300px] shrink-0"
            value={kind}
            onChange={(v) => setKind(v as ChartKind)}
            options={[
              { value: "lead", label: t("Team gold advantage") },
              { value: "team", label: t("Team gold") },
              { value: "champion", label: t("Champion gold") },
            ]}
          />
          <AnimatePresence initial={false}>
            {kind === "champion" && (
              <motion.div key="faces" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade, ease: EASE }}>
                <Faces data={data} on={(id) => shown.has(id)} onToggle={toggle} className="flex gap-[16px]" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="mt-[14px]">
          <GoldChart data={data} kind={kind} shown={shown} hover={hover} told={onGold} onHover={(i) => (setHover(i), setOnGold(i !== null))} />
          <EventChart events={data.events} end={data.gold[data.gold.length - 1]!.timestamp || 1} hover={hover} onHover={setHover} />
        </div>
      </div>
      {MAP_BOUNDS[mapId] && (
        <div className="ml-auto w-[281px] shrink-0">
          <div className="flex h-[38px] items-center">
            <Select
              aria-label={t("On the map")}
              variant="display"
              className="w-full"
              value={what}
              onChange={(v) => setWhat(v as "kills" | "buildings")}
              options={[
                { value: "kills", label: t("Champion kills") },
                { value: "buildings", label: t("Building kills") },
              ]}
            />
          </div>
          <div className="mt-[14px]">
            <MapView data={data} mapId={mapId} what={what} player={player} />
          </div>
          <Faces data={data} on={(id) => player === null || player === id} onToggle={(id) => setPlayer((p) => (p === id ? null : id))} className="mt-[16px] flex flex-col items-center gap-[10px]" />
        </div>
      )}
    </div>
  );
}
