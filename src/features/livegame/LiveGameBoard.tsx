// The running game's players, a team in a row: who queued together, everyone's rank, how they do on the
// champion they play and in their last games, and beside each team what it adds up to. Drawn for the game
// screen (InGameScreen) and for another player's game (LiveGameDialog).
import { useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { EyeOff, Users } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { ChampionIcon } from "@/components/league";
import { SpellsRunes } from "@/components/Loadout";
import { useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { useTraits } from "@/hooks/useChampionTraits";
import { useChampions } from "@/hooks/useGameData";
import { rankMiniCrestUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { recordTone, standsOut, TEAM_NOTES, teamProfile } from "@/lib/enemyIntel";
import { formatNumber, formatRank } from "@/lib/format";
import { arenaOrder, byLane, isArena, kdaOf, missingFrom, rateOf, tagsOf, teamNumbers, type LiveGame, type LivePick, type LivePlayer, type LiveRank, type LiveTag } from "@/lib/liveGame";
import { gameCounts, lanesPlayed, lastGames, looksFilled, numbersOf, rankedRecord, type GameCount, type LanesPlayed, type LiveScope, type ScopedNumbers } from "@/lib/liveHistory";
import { formatPercent } from "@/lib/statNames";
import type { MatchParticipantStats } from "@/lib/types";
import { localeTag, t, tk } from "@/i18n";
import { useHistories, useLiveScope } from "./liveScope";

const TONE = { good: "text-win", bad: "text-loss", none: "text-gold-1" };
const FAINT = "text-[11px] leading-[14px] text-grey-1";
const TEAM = { 100: { line: "bg-[#0a96aa]", name: tk("Blue team") }, 200: { line: "bg-[#be1e37]", name: tk("Red team") } } as const;
const QUEUE = { solo: tk("Solo/Duo"), flex: tk("Flex") };
const TAGS: Record<LiveTag, { text: string; tone: string }> = {
  main: { text: tk("Mains this champion"), tone: "border-gold-4 text-gold-2" },
  strong: { text: tk("Strong on this champion"), tone: "border-[#0a96aa] text-win" },
  new: { text: tk("New to this champion"), tone: "border-[#785a28] text-[#f0b232]" },
  winStreak: { text: tk("{n} wins in a row"), tone: "border-[#0a96aa] text-win" },
  loseStreak: { text: tk("{n} losses in a row"), tone: "border-[#7d2434] text-[#f28b98]" },
};

const one = (n: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 402118 → "402K", 1250000 → "1,3M". */
const short = (n: number) => (n < 1000 ? String(n) : n < 999_500 ? `${Math.round(n / 1000)}K` : `${one(n / 1e6)}M`);

/** What arrives late fades in where its place already was. */
function Late({ ready, children }: { ready: boolean; children: ReactNode }) {
  const fade = useTransition();
  return (
    <motion.div key={ready ? "known" : "waiting"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
      {children}
    </motion.div>
  );
}

const Dash = () => <span className="text-grey-2">—</span>;

function Rate({ games, wins }: { games: number; wins: number }) {
  const rate = rateOf({ games, wins });
  return rate === null ? <Dash /> : <span className={`font-bold tabular-nums ${TONE[recordTone(games, rate)]}`}>{formatPercent(Math.round(rate))}</span>;
}

/** What a record without games says, by what was counted. */
const NONE: Record<LiveScope["mode"], Record<LiveScope["period"], string>> = {
  all: { month: tk("Not in the last 30 days"), season: tk("First time this season") },
  this: { month: tk("Not in this mode for 30 days"), season: tk("First time in this mode this season") },
};

const FIT = { main: "border-[#0a96aa]", some: "border-[#f0b232]", rare: "border-[#be1e37]" };

/** The lane they have in this game, ringed by how much they play it, and the ones they play most. */
function LaneNow({ p, lanes }: { p: LivePlayer; lanes?: LanesPlayed }) {
  const name = (lane: string) => t(POSITION_LABEL[lane.toUpperCase()]!);
  const about = [
    p.lane && lanes?.games && t("{lane}: {n} of their last {all} games", { lane: name(p.lane), n: lanes.here.games, all: lanes.games }),
    p.lane && lanes?.here.games && t("{pct} won there", { pct: formatPercent(Math.round(rateOf(lanes.here)!)) }),
    lanes?.mains.length && t("Main position: {lanes}", { lanes: lanes.mains.map(name).join(", ") }),
    p.laneGuess && t("The lane is guessed from the champion."),
  ].filter(Boolean).join("\n");
  return (
    <div className="flex h-[20px] items-center justify-between gap-[6px] text-[11px] leading-[18px]" title={about || undefined}>
      <span className="flex min-w-0 items-center gap-[5px]">
        <span className={`flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${lanes?.fit ? FIT[lanes.fit] : "border-grey-3"}`}>
          {p.lane ? <PositionIcon light position={p.lane.toUpperCase()} size={11} /> : <span className="text-[10px] font-bold leading-none text-grey-1">?</span>}
        </span>
        <span className="truncate text-[12px] font-bold text-gold-1">{p.lane ? name(p.lane) : <Dash />}</span>
      </span>
      {p.history && (
        <Late ready={!!lanes?.mains.length}>
          <span className="flex shrink-0 items-center gap-[4px] text-grey-1">
            {t("Main##lane")} {lanes?.mains.length ? lanes.mains.map((l) => <PositionIcon key={l} light position={l.toUpperCase()} size={13} />) : <Dash />}
          </span>
        </Late>
      )}
    </div>
  );
}

/** `numbers`: from their own games, in the chosen modes and period; without them OP.GG's, of this mode's season. */
function Champion({ p, numbers, scope, runes }: { /** The mode has rune pages. */ runes: boolean; p: LivePlayer; numbers?: ScopedNumbers; scope: LiveScope }) {
  const champions = useChampions();
  const shown = numbers?.champion ?? p.champion;
  const kda = kdaOf(shown);
  return (
    <div className="h-[66px]">
      <div className="flex gap-[8px]">
        <span title={champions?.get(p.championId)?.name}>
          <ChampionIcon id={p.championId} size={44} />
        </span>
        <SpellsRunes runes={runes} size={21} spell1Id={p.spells[0]} spell2Id={p.spells[1]} stats={{ perk0: p.keystone, perkSubStyle: p.subStyle } as MatchParticipantStats} />
        <div className="min-w-0 flex-1 text-right" title={p.mastery ? t("Mastery {level}, {points} points", { level: p.mastery.level, points: formatNumber(p.mastery.points) }) : undefined}>
          {p.mastery && (
            <Late ready>
              <div className={`${FAINT} truncate`}>{t("Mastery")}</div>
              <div className="text-[12px] font-bold leading-[16px] tabular-nums text-gold-2">{short(p.mastery.points)}</div>
            </Late>
          )}
        </div>
      </div>
      <Late ready={!!shown}>
        <div className="mt-[5px] flex items-baseline justify-between gap-[4px] text-[13px] leading-[16px]">
          <span className="min-w-0 truncate">
            {shown ? (
              shown.games > 0 ? (
                <>
                  <Rate {...shown} /> <span className={FAINT}>{t("{n} games", { n: shown.games })}</span>
                </>
              ) : (
                <span className={FAINT}>{numbers && !numbers.whole ? <Dash /> : t(numbers ? NONE[scope.mode][scope.period] : NONE.this.season)}</span>
              )
            ) : (
              <Dash />
            )}
          </span>
          {kda !== null && <span className="shrink-0 text-[12px] tabular-nums text-gold-soft">{t("{n} KDA", { n: one(kda) })}</span>}
        </div>
      </Late>
    </div>
  );
}

/** One queue's rank. `r`: null without one this season, undefined while it isn't known. `counted`: their own games there. */
function RankRow({ queue, r, counted, exact }: { /** `r` is the client's own, which is right. */ exact?: boolean; counted: { games: number; wins: number } | null; queue: LiveRank["queue"]; r?: LiveRank | null }) {
  const told = r ? { games: r.wins + r.losses, wins: r.wins } : { games: 0, wins: 0 };
  // OP.GG's can be days old, and without a rank there is none: then their own games tell.
  const { games, wins } = counted && counted.games > told.games && !(exact && told.games) ? counted : told;
  return (
    <div className="h-[28px]" title={games > 0 ? `${t(QUEUE[queue])}: ${t("{w}W {l}L", { w: wins, l: games - wins })}` : undefined}>
      <Late ready={r !== undefined}>
        <div className="flex h-[28px] items-center gap-[8px]">
          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center">
            {r ? <GameImage src={rankMiniCrestUrl(r.tier)} alt="" className="h-[26px] w-[26px] object-contain" /> : <span className="block h-[10px] w-[10px] rotate-45 border border-grey-3" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-[4px] leading-[14px]">
              <span className={`min-w-0 truncate text-[12px] font-bold ${r ? "text-gold-1" : "text-grey-1"}`}>{r === undefined ? <Dash /> : r ? formatRank(r.tier, r.division) : t("Unranked")}</span>
              {r && <span className={`${FAINT} shrink-0 tabular-nums`}>{t("{n} LP", { n: formatNumber(r.lp) })}</span>}
            </div>
            <div className="flex items-baseline justify-between gap-[4px] text-[11px] leading-[14px]">
              <span className={`${FAINT} min-w-0 truncate`}>{t(QUEUE[queue])}</span>
              {games > 0 && (
                <span className="shrink-0">
                  <Rate games={games} wins={wins} />
                </span>
              )}
            </div>
          </div>
        </div>
      </Late>
    </div>
  );
}

function Ranks({ p, now }: { p: LivePlayer; now: number }) {
  const [solo, flex] = useMemo(() => [rankedRecord(p.history, "solo", now), rankedRecord(p.history, "flex", now)], [p.history, now]);
  const last = p.lastSeason ? t("Last season: {rank}", { rank: formatRank(p.lastSeason.tier, p.lastSeason.division) }) : undefined;
  return (
    <div className="flex flex-col gap-[2px]" title={last}>
      <RankRow queue="solo" r={p.ranks?.solo} counted={solo} exact={p.me} />
      <RankRow queue="flex" r={p.ranks?.flex} counted={flex} exact={p.me} />
    </div>
  );
}

const DOTS = 10;
function Recent({ p, numbers }: { p: LivePlayer; numbers?: ScopedNumbers }) {
  // OP.GG's games come without the last ones: the season's numbers stand in.
  const r = p.recent;
  const base: { games: number; wins?: number; kills: number; deaths: number; assists: number } | undefined = numbers?.all ?? r ?? (p.season?.games ? p.season : undefined);
  const kda = kdaOf(base);
  return (
    <div className="h-[30px]">
      <Late ready={!!base}>
        {r && r.games > 0 ? (
          <div className="mb-[5px] flex gap-[3px]" title={t("Last {n} games, newest first", { n: Math.min(DOTS, r.games) })}>
            {Array.from({ length: DOTS }, (_, i) => (
              <span key={i} className={`h-[8px] min-w-0 flex-1 ${r.results[i] === undefined ? "bg-grey-4" : r.results[i] ? "bg-[#0a96aa]" : "bg-[#7d2434]"}`} />
            ))}
          </div>
        ) : (
          <div className={`${FAINT} mb-[5px] h-[8px] leading-[8px]`}>{base && !numbers ? t("This season") : ""}</div>
        )}
        <div className="flex items-baseline justify-between gap-[4px] text-[12px] leading-[16px]">
          <span className="min-w-0 truncate">
            {base ? (
              <>
                {base.wins !== undefined && <Rate games={base.games} wins={base.wins} />} <span className={FAINT}>{t("{n} games", { n: base.games })}</span>
              </>
            ) : (
              <Dash />
            )}
          </span>
          {kda !== null && <span className="shrink-0 tabular-nums text-gold-soft">{t("{n} KDA", { n: one(kda) })}</span>}
        </div>
      </Late>
    </div>
  );
}

/** How much they play: all their games, and those of each ranked queue, whatever is chosen above. */
function Counts({ p, now }: { p: LivePlayer; now: number }) {
  const of = (r?: LiveRank | null) => (r ? r.wins + r.losses : 0);
  const [solo, flex] = [of(p.ranks?.solo), of(p.ranks?.flex)];
  const n = useMemo(() => gameCounts(p.history, { solo, flex }, now, p.me), [p.history, solo, flex, now, p.me]);
  const line = (label: string, c: GameCount) => (
    <div className="grid h-[13px] grid-cols-[1.1fr_1fr_1fr_1fr] text-right text-[11px] leading-[13px] tabular-nums text-gold-1" title={c.more ? t("Older games are still being counted.") : undefined}>
      <span className="truncate text-left text-grey-1">{label}</span>
      {[c.all, c.solo, c.flex].map((v, i) => (
        <span key={i}>{v !== null ? formatNumber(v) : c.more ? "…" : <Dash />}</span>
      ))}
    </div>
  );
  return (
    <div className="mt-[4px] h-[38px]">
      <div className="grid h-[12px] grid-cols-[1.1fr_1fr_1fr_1fr] whitespace-nowrap text-right text-[10px] leading-[12px] text-grey-1">
        <span className="text-left">{t("Games##count")}</span>
        <span>{t("All")}</span>
        <span>{t(QUEUE.solo)}</span>
        <span>{t(QUEUE.flex)}</span>
      </div>
      {line(t("30 days"), n.month)}
      {line(t("Season"), n.season)}
    </div>
  );
}

function PlayerCard({ p, focus, scope, now, queueId, runes, arena, rift, onOpen }: { rift: boolean; arena: boolean; runes: boolean; p: LivePlayer; focus: boolean; scope: LiveScope; now: number; queueId: number; onOpen?: (p: LivePlayer) => void }) {
  const hidden = !p.gameName && !p.puuid && !p.bot;
  const numbers = useMemo(() => (p.history ? numbersOf(p.history, p.championId, queueId, scope, now) : undefined), [p.history, p.championId, queueId, scope, now]);
  const lanes = useMemo(() => (rift && p.history ? lanesPlayed(p.history, p.lane) : undefined), [rift, p.history, p.lane]);
  const filled = looksFilled(p, queueId, lanes);
  const tags = tagsOf(p, numbers?.champion, numbers?.all);
  const open = p.gameName && onOpen ? () => onOpen(p) : undefined;
  return (
    <article onContextMenu={playerMenu({ gameName: p.gameName, tagLine: p.tagLine, puuid: p.puuid, open })} className={`group relative h-[var(--card)] min-w-0 border bg-hex-panel/85 transition-colors duration-150 ${focus ? "border-gold-3" : "border-hex-line"} ${open ? "hover:border-gold-4" : ""}`}>
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] ${arena ? (focus ? "bg-gold-2" : "bg-gold-5") : TEAM[p.teamId].line}`} />
      {/* The whole card opens the profile; what has a note of its own lies over it. */}
      {open && <button type="button" onClick={open} aria-label={t("Open {name} in Profile Analysis", { name: p.gameName })} className="absolute inset-0 outline-none focus-visible:bg-gold-1/[0.05]" />}
      <div className="pointer-events-none relative px-[10px] pt-[7px] [&_[title]]:pointer-events-auto">
        <header className="flex h-[33px] items-start justify-between gap-[6px]">
          <div className="min-w-0">
            <div className={`truncate text-[13px] font-bold leading-[17px] transition-colors duration-150 ${hidden ? "italic text-grey-1" : focus ? "text-gold-2" : "text-gold-1"} ${open ? "group-hover:text-gold-2" : ""}`}>
              {p.bot ? t("Bot##player") : hidden ? t("Hidden name") : p.gameName || <Dash />}
            </div>
            <div className={`${FAINT} truncate`}>{[p.tagLine && `#${p.tagLine}`, p.level && t("Lv {level}", { level: p.level })].filter(Boolean).join(" · ")}</div>
          </div>
          {p.party && (
            <span title={t("Queued together")} className="mt-[1px] flex h-[16px] shrink-0 items-center gap-[3px] border border-gold-5 bg-hex-black px-[4px] text-[11px] font-bold leading-none text-gold-2">
              <Users size={10} /> {p.party}
            </span>
          )}
        </header>
        <Champion p={p} numbers={numbers} scope={scope} runes={runes} />
        {rift && !p.bot ? <div className="mb-[6px]"><LaneNow p={p} lanes={lanes} /></div> : <div className="h-[6px]" />}
        {hidden ? (
          <p className={`${FAINT} mt-[10px] flex items-start gap-[6px] border-t border-hex-line pt-[10px]`}>
            <EyeOff size={13} className="mt-[1px] shrink-0" /> {t("This player hides their name, so nothing else is shown.")}
          </p>
        ) : p.bot ? null : (
          <>
            <div className="border-t border-hex-line py-[4px]">
              <Ranks p={p} now={now} />
            </div>
            <div className="border-t border-hex-line pt-[7px]">
              <Recent p={p} numbers={numbers} />
              <Counts p={p} now={now} />
            </div>
            {/* In the lower cards of the dialog there is room for one row beside lanes: a second tag shows where it fits. */}
            <div className={`mt-[4px] flex flex-wrap items-start gap-[3px] overflow-hidden ${rift ? "h-[var(--tags)]" : "h-[35px]"}`}>
              {filled && (
                <span title={t("They hardly ever play this lane, so it was probably given to them.")} className="max-w-full truncate border border-[#7d2434] bg-hex-black/60 px-[5px] text-[10px] font-bold leading-[14px] text-[#f28b98]">
                  {t("Autofill?")}
                </span>
              )}
              {tags.map(({ tag, n }) => (
                <span key={tag} className={`max-w-full truncate border bg-hex-black/60 px-[5px] text-[10px] font-bold leading-[14px] ${TAGS[tag].tone}`}>
                  {t(TAGS[tag].text, { n })}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </article>
  );
}

const Figure = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <div className={FAINT}>{label}</div>
    <div className="mt-[1px] h-[18px] text-[14px] font-bold leading-[18px] tabular-nums text-gold-1">{children}</div>
  </div>
);

/** Whoever is left out of the list: what they play, where the client tells, and that they hide the rest. */
function HiddenCard({ pick, teamId, runes }: { pick?: LivePick; teamId: 100 | 200; runes: boolean }) {
  const champions = useChampions();
  return (
    <div className="relative flex h-[var(--card)] min-w-0 flex-col items-center justify-center border border-dashed border-hex-line bg-hex-black/50 px-[12px] text-center">
      {pick && (
        <>
          <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] opacity-60 ${TEAM[teamId].line}`} />
          <div className="flex gap-[8px]">
            <ChampionIcon id={pick.championId} size={64} />
            <SpellsRunes runes={runes} size={31} spell1Id={pick.spells[0]} spell2Id={pick.spells[1]} stats={{} as MatchParticipantStats} />
          </div>
          <div className="mt-[8px] max-w-full truncate text-[14px] font-bold leading-[18px] text-gold-1">{champions?.get(pick.championId)?.name}</div>
        </>
      )}
      <EyeOff size={pick ? 15 : 18} className={`text-grey-2 ${pick ? "mt-[16px]" : ""}`} />
      <p className={`${FAINT} mt-[6px]`}>{t("This player hides their information.")}</p>
    </div>
  );
}

function TeamCard({ name, teamId, players, hidden, bans, side, arena }: { arena: boolean; hidden: LivePick[]; name: string; teamId: 100 | 200; players: LivePlayer[]; bans: number[]; side: "ally" | "enemy" }) {
  const n = useMemo(() => teamNumbers(players), [players]);
  const traits = teamProfile(useTraits([...players, ...hidden].map((p) => p.championId)));
  const trait = traits && standsOut(traits, side);
  return (
    <section className="relative h-[var(--card)] min-w-0 border border-hex-line bg-hex-black/80 px-[12px] pt-[11px]">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] ${arena ? "bg-gold-4" : TEAM[teamId].line}`} />
      <h3 className="truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.03em] text-gold-1">{name}</h3>
      {arena && <p className={FAINT}>{t("{n} players", { n: players.length })}</p>}
      <div className="mt-[8px] flex flex-col gap-[6px]">
        <Figure label={t("Average rank")}>{n.rank ? formatRank(n.rank.tier, n.rank.division) : <Dash />}</Figure>
        <Figure label={t("Win rate")}>{n.winRate === null ? <Dash /> : formatPercent(Math.round(n.winRate))}</Figure>
        <Figure label={t("KDA")}>{n.kda === null ? <Dash /> : one(n.kda)}</Figure>
      </div>
      <div className="mt-[8px] h-[75px] border-t border-hex-line pt-[7px]">
        {/* What a whole team deals says nothing where everyone plays for a few. */}
        {traits && !arena && (
          <Late ready>
            <div className="flex justify-between text-[11px] font-bold leading-[14px] tabular-nums">
              <span className="text-[#ff9d5c]" title={t("Physical damage")}>{formatPercent(traits.physical)}</span>
              <span className="text-[#6fb7ff]" title={t("Magic damage")}>{formatPercent(100 - traits.physical)}</span>
            </div>
            <div className="mt-[3px] h-[4px] bg-[#3f84c4]">
              <div className="h-full bg-[#d9793a]" style={{ width: `${traits.physical}%` }} />
            </div>
            <p className="mt-[5px] line-clamp-3 text-[11px] leading-[13px] text-gold-2">{trait && t(TEAM_NOTES[trait])}</p>
          </Late>
        )}
      </div>
      {bans.length > 0 && (
        <div className="absolute bottom-[8px] left-[12px] right-[8px] flex flex-wrap gap-[3px]" title={t("Bans")}>
          {bans.slice(0, arena ? 18 : 5).map((id, i) => (
            <span key={i} className="opacity-70 grayscale">
              <ChampionIcon id={id} size={20} />
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

/** `tall`: the cards take the whole height of the game screen; the dialog has less. */
export function LiveGameBoard({ game: given, focus, tall = false, onOpen }: { tall?: boolean; game: LiveGame; /** Whose game it is, when it isn't yours. */ focus?: string; onOpen?: (p: LivePlayer) => void }) {
  const mode = useLiveScope((s) => s.mode);
  const period = useLiveScope((s) => s.period);
  const scope = useMemo<LiveScope>(() => ({ mode, period }), [mode, period]);
  const histories = useHistories(given);
  // The period is counted back from when the game was opened: nothing changes under your eyes.
  const [now] = useState(() => Date.now());
  const game = useMemo<LiveGame>(
    () => ({
      ...given,
      players: given.players.map((p) => {
        const history = (p.puuid && p.gameName && histories.get(p.puuid)) || p.history;
        return history ? { ...p, history, recent: lastGames(history, p.championId) } : p;
      }),
    }),
    [given, histories],
  );
  const runes = modeHasRunes(game.queueId, game.gameMode);
  const isFocus = (p: LivePlayer) => p.me || (!!focus && !!p.gameName && `${p.gameName}#${p.tagLine}`.toLocaleLowerCase("en") === focus.toLocaleLowerCase("en"));
  const mine = game.players.find((p) => p.me)?.teamId;
  const first = game.players.find(isFocus)?.teamId ?? 100;
  const arena = isArena(game);
  const order: (100 | 200)[] = arena ? [100] : first === 200 ? [200, 100] : [100, 200];
  return (
    <div className={`flex flex-col gap-[8px] ${tall ? "[--card:324px] [--tags:35px]" : "[--card:303px] [--tags:16px]"}`}>
      {order.map((id) => {
        const players = arena ? arenaOrder(game.players, isFocus) : byLane(game.players.filter((p) => p.teamId === id));
        if (players.length === 0) return null;
        const name = arena ? t("All players") : mine ? (id === mine ? t("Your team##draft") : t("Enemy team")) : t(TEAM[id].name);
        return (
          <div key={id} className="grid grid-cols-[142px_repeat(5,minmax(0,1fr))] gap-[6px]">
            <TeamCard name={name} teamId={id} players={players} hidden={(!arena && game.hidden?.[id]) || []} bans={arena ? [...game.bans[100], ...game.bans[200]] : game.bans[id]} side={id === first ? "ally" : "enemy"} arena={arena} />
            {players.map((p, i) => (
              // Past five (Arena) the next row starts under the first card, clear of the team's own.
              <div key={p.key} style={i >= 5 && i % 5 === 0 ? { gridColumnStart: 2 } : undefined} className="min-w-0">
                <PlayerCard p={p} focus={isFocus(p)} scope={scope} now={now} queueId={game.queueId} runes={runes} arena={arena} rift={game.rift && !arena} onOpen={onOpen} />
              </div>
            ))}
            {Array.from({ length: missingFrom(game, id) }, (_, i) => (
              <HiddenCard key={`hidden:${i}`} pick={game.hidden?.[id][i]} teamId={id} runes={runes} />
            ))}
          </div>
        );
      })}
    </div>
  );
}
