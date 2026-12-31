// The running game's players, a team in a row: who queued together, everyone's rank, how they do on the
// champion they play and in their last games, and beside each team what it adds up to. Drawn for the game
// screen (InGameScreen) and for another player's game (LiveGameDialog).
import { useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { EyeOff, Users } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { SpellsRunes } from "@/components/Loadout";
import { useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useTraits } from "@/hooks/useChampionTraits";
import { useChampions } from "@/hooks/useGameData";
import { rankMiniCrestUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { recordTone, standsOut, TEAM_NOTES, teamProfile } from "@/lib/enemyIntel";
import { formatNumber, formatRank } from "@/lib/format";
import { arenaOrder, byLane, isArena, kdaOf, missingFrom, rateOf, tagsOf, teamNumbers, type LiveGame, type LivePlayer, type LiveRank, type LiveTag } from "@/lib/liveGame";
import { lastGames, numbersOf, type LiveScope, type ScopedNumbers } from "@/lib/liveHistory";
import { formatPercent } from "@/lib/statNames";
import type { MatchParticipantStats } from "@/lib/types";
import { localeTag, t, tk } from "@/i18n";
import { useHistories, useLiveScope } from "./liveScope";

const TONE = { good: "text-[#0acbe6]", bad: "text-[#e84057]", none: "text-gold-1" };
const FAINT = "text-[11px] leading-[14px] text-[#a09b8c]";
const TEAM = { 100: { line: "bg-[#0a96aa]", name: tk("Blue team") }, 200: { line: "bg-[#be1e37]", name: tk("Red team") } } as const;
const QUEUE = { solo: tk("Solo/Duo"), flex: tk("Flex") };
const TAGS: Record<LiveTag, { text: string; tone: string }> = {
  main: { text: tk("Mains this champion"), tone: "border-gold-4 text-gold-2" },
  strong: { text: tk("Strong on this champion"), tone: "border-[#0a96aa] text-[#0acbe6]" },
  new: { text: tk("New to this champion"), tone: "border-[#785a28] text-[#f0b232]" },
  winStreak: { text: tk("{n} wins in a row"), tone: "border-[#0a96aa] text-[#0acbe6]" },
  loseStreak: { text: tk("{n} losses in a row"), tone: "border-[#7d2434] text-[#f28b98]" },
};

const one = (n: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const short = (n: number) => n.toLocaleString(localeTag(), { notation: "compact", maximumFractionDigits: 0 });

/** What arrives late fades in where its place already was. */
function Late({ ready, children }: { ready: boolean; children: ReactNode }) {
  const fade = useTransition();
  return (
    <motion.div key={ready ? "known" : "waiting"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
      {children}
    </motion.div>
  );
}

const Dash = () => <span className="text-[#5b5a56]">—</span>;

function Rate({ games, wins }: { games: number; wins: number }) {
  const rate = rateOf({ games, wins });
  return rate === null ? <Dash /> : <span className={`font-bold tabular-nums ${TONE[recordTone(games, rate)]}`}>{formatPercent(Math.round(rate))}</span>;
}

/** What a record without games says, by what was counted. */
const NONE: Record<LiveScope["mode"], Record<LiveScope["period"], string>> = {
  all: { month: tk("Not in the last 30 days"), season: tk("First time this season") },
  this: { month: tk("Not in this mode for 30 days"), season: tk("First time in this mode this season") },
};

/** `numbers`: from their own games, in the chosen modes and period; without them OP.GG's, of this mode's season. */
function Champion({ p, numbers, scope, runes }: { /** The mode has rune pages. */ runes: boolean; p: LivePlayer; numbers?: ScopedNumbers; scope: LiveScope }) {
  const champions = useChampions();
  const shown = numbers?.champion ?? p.champion;
  const kda = kdaOf(shown);
  return (
    <div className="h-[84px]">
      <div className="flex gap-[8px]">
        <span title={champions?.get(p.championId)?.name}>
          <ChampionIcon id={p.championId} size={44} />
        </span>
        <SpellsRunes runes={runes} size={21} spell1Id={p.spells[0]} spell2Id={p.spells[1]} stats={{ perk0: p.keystone, perkSubStyle: p.subStyle } as MatchParticipantStats} />
        <div className="min-w-0 flex-1 text-right" title={p.mastery ? t("Mastery {level}, {points} points", { level: p.mastery.level, points: formatNumber(p.mastery.points) }) : undefined}>
          {p.mastery && (
            <Late ready>
              <div className="text-[12px] font-bold leading-[16px] text-gold-2">{t("M{level}", { level: p.mastery.level })}</div>
              <div className={`${FAINT} truncate tabular-nums`}>{short(p.mastery.points)}</div>
            </Late>
          )}
        </div>
      </div>
      <Late ready={!!shown}>
        <div className="mt-[7px] flex items-baseline justify-between gap-[4px] text-[13px] leading-[16px]">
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

/** One queue's rank. `r`: null without one this season, undefined while it isn't known. */
function RankRow({ queue, r }: { queue: LiveRank["queue"]; r?: LiveRank | null }) {
  const games = r ? r.wins + r.losses : 0;
  return (
    <div className="h-[28px]" title={games > 0 ? `${t(QUEUE[queue])}: ${t("{w}W {l}L", { w: r!.wins, l: r!.losses })}` : undefined}>
      <Late ready={r !== undefined}>
        <div className="flex h-[28px] items-center gap-[8px]">
          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center">
            {r ? <GameImage src={rankMiniCrestUrl(r.tier)} alt="" className="h-[26px] w-[26px] object-contain" /> : <span className="block h-[10px] w-[10px] rotate-45 border border-[#3c3c41]" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-[4px] leading-[14px]">
              <span className={`min-w-0 truncate text-[12px] font-bold ${r ? "text-gold-1" : "text-[#a09b8c]"}`}>{r === undefined ? <Dash /> : r ? formatRank(r.tier, r.division) : t("Unranked")}</span>
              {r && <span className={`${FAINT} shrink-0 tabular-nums`}>{t("{n} LP", { n: formatNumber(r.lp) })}</span>}
            </div>
            <div className="flex items-baseline justify-between gap-[4px] text-[11px] leading-[14px]">
              <span className={`${FAINT} min-w-0 truncate`}>{t(QUEUE[queue])}</span>
              {games > 0 && (
                <span className="shrink-0">
                  <Rate games={games} wins={r!.wins} />
                </span>
              )}
            </div>
          </div>
        </div>
      </Late>
    </div>
  );
}

function Ranks({ p }: { p: LivePlayer }) {
  const last = p.lastSeason ? t("Last season: {rank}", { rank: formatRank(p.lastSeason.tier, p.lastSeason.division) }) : undefined;
  return (
    <div className="flex flex-col gap-[4px]" title={last}>
      <RankRow queue="solo" r={p.ranks?.solo} />
      <RankRow queue="flex" r={p.ranks?.flex} />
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
    <div className="h-[36px]">
      <Late ready={!!base}>
        {r && r.games > 0 ? (
          <div className="mb-[5px] flex gap-[3px]" title={t("Last {n} games, newest first", { n: Math.min(DOTS, r.games) })}>
            {Array.from({ length: DOTS }, (_, i) => (
              <span key={i} className={`h-[8px] min-w-0 flex-1 ${r.results[i] === undefined ? "bg-[#1e2328]" : r.results[i] ? "bg-[#0a96aa]" : "bg-[#7d2434]"}`} />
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

function PlayerCard({ p, line, focus, scope, now, queueId, runes, onOpen }: { runes: boolean; p: LivePlayer; /** The team's colour. */ line: string; focus: boolean; scope: LiveScope; now: number; queueId: number; onOpen?: (p: LivePlayer) => void }) {
  const hidden = !p.gameName && !p.puuid && !p.bot;
  const numbers = useMemo(() => (p.history ? numbersOf(p.history, p.championId, queueId, scope, now) : undefined), [p.history, p.championId, queueId, scope, now]);
  const tags = tagsOf(p, numbers?.champion, numbers?.all).slice(0, 2);
  const open = p.gameName && onOpen ? () => onOpen(p) : undefined;
  return (
    <article className={`group relative h-[294px] min-w-0 border bg-hex-panel/85 transition-colors duration-150 ${focus ? "border-gold-3" : "border-hex-line"} ${open ? "hover:border-gold-4" : ""}`}>
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] ${line}`} />
      {/* The whole card opens the profile; what has a note of its own lies over it. */}
      {open && <button type="button" onClick={open} aria-label={t("Open {name} in Profile Analysis", { name: p.gameName })} className="absolute inset-0 outline-none focus-visible:bg-gold-1/[0.05]" />}
      <div className="pointer-events-none relative px-[10px] pt-[9px] [&_[title]]:pointer-events-auto">
        <header className="flex h-[36px] items-start justify-between gap-[6px]">
          <div className="min-w-0">
            <div className={`truncate text-[13px] font-bold leading-[17px] transition-colors duration-150 ${hidden ? "italic text-[#a09b8c]" : focus ? "text-gold-2" : "text-gold-1"} ${open ? "group-hover:text-gold-2" : ""}`}>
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
        {hidden ? (
          <p className={`${FAINT} mt-[10px] flex items-start gap-[6px] border-t border-hex-line pt-[10px]`}>
            <EyeOff size={13} className="mt-[1px] shrink-0" /> {t("This player hides their name, so nothing else is shown.")}
          </p>
        ) : p.bot ? null : (
          <>
            <div className="border-t border-hex-line py-[6px]">
              <Ranks p={p} />
            </div>
            <div className="border-t border-hex-line pt-[9px]">
              <Recent p={p} numbers={numbers} />
            </div>
            <div className="mt-[6px] flex flex-col items-start gap-[3px]">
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

function TeamCard({ name, line, players, bans, side }: { name: string; line: string; players: LivePlayer[]; bans: number[]; /** null: not one team (Arena), so nothing is said of its damage. */ side: "ally" | "enemy" | null }) {
  const n = useMemo(() => teamNumbers(players), [players]);
  const profile = teamProfile(useTraits(players.map((p) => p.championId)));
  const traits = side && profile;
  const trait = traits && standsOut(traits, side);
  return (
    <section className="relative h-[294px] min-w-0 border border-hex-line bg-hex-black/80 px-[12px] pt-[11px]">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[2px] ${line}`} />
      <h3 className="truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.03em] text-gold-1">{name}</h3>
      <div className="mt-[8px] flex flex-col gap-[6px]">
        <Figure label={t("Average rank")}>{n.rank ? formatRank(n.rank.tier, n.rank.division) : <Dash />}</Figure>
        <Figure label={t("Win rate")}>{n.winRate === null ? <Dash /> : formatPercent(Math.round(n.winRate))}</Figure>
        <Figure label={t("KDA")}>{n.kda === null ? <Dash /> : one(n.kda)}</Figure>
      </div>
      <div className="mt-[8px] h-[62px] border-t border-hex-line pt-[7px]">
        {traits && (
          <Late ready>
            <div className="flex justify-between text-[11px] font-bold leading-[14px] tabular-nums">
              <span className="text-[#ff9d5c]" title={t("Physical damage")}>{formatPercent(traits.physical)}</span>
              <span className="text-[#6fb7ff]" title={t("Magic damage")}>{formatPercent(100 - traits.physical)}</span>
            </div>
            <div className="mt-[3px] h-[4px] bg-[#3f84c4]">
              <div className="h-full bg-[#d9793a]" style={{ width: `${traits.physical}%` }} />
            </div>
            <p className="mt-[5px] line-clamp-2 text-[11px] leading-[13px] text-gold-2">{trait && t(TEAM_NOTES[trait])}</p>
          </Late>
        )}
      </div>
      {bans.length > 0 && (
        <div className="absolute bottom-[8px] left-[12px] flex gap-[3px]" title={t("Bans")}>
          {bans.slice(0, 5).map((id, i) => (
            <span key={i} className="opacity-70 grayscale">
              <ChampionIcon id={id} size={20} />
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

export function LiveGameBoard({ game: given, focus, onOpen }: { game: LiveGame; /** Whose game it is, when it isn't yours. */ focus?: string; onOpen?: (p: LivePlayer) => void }) {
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
  const order: (100 | 200)[] = first === 200 ? [200, 100] : [100, 200];
  const card = (p: LivePlayer, line: string) => <PlayerCard p={p} line={line} focus={isFocus(p)} scope={scope} now={now} queueId={game.queueId} runes={runes} onOpen={onOpen} />;
  // Past five the next row starts under the first card, clear of the team's own.
  const place = (i: number) => (i >= 5 && i % 5 === 0 ? { gridColumnStart: 2 } : undefined);
  if (isArena(game)) {
    return (
      <div className="grid grid-cols-[142px_repeat(5,minmax(0,1fr))] gap-[6px]">
        <TeamCard name={t("Players")} line="bg-gold-4" players={game.players} bans={[]} side={null} />
        {arenaOrder(game.players, isFocus).map((p, i) => (
          <div key={p.key} style={place(i)} className="min-w-0">
            {card(p, "bg-gold-4")}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-[8px]">
      {order.map((id) => {
        const players = byLane(game.players.filter((p) => p.teamId === id));
        if (players.length === 0) return null;
        const name = mine ? (id === mine ? t("Your team##draft") : t("Enemy team")) : t(TEAM[id].name);
        return (
          <div key={id} className="grid grid-cols-[142px_repeat(5,minmax(0,1fr))] gap-[6px]">
            <TeamCard name={name} line={TEAM[id].line} players={players} bans={game.bans[id]} side={id === first ? "ally" : "enemy"} />
            {players.map((p, i) => (
              <div key={p.key} style={place(i)} className="min-w-0">
                {card(p, TEAM[id].line)}
              </div>
            ))}
            {/* Whoever is left out of the list: only that they are there. */}
            {Array.from({ length: missingFrom(game, id) }, (_, i) => (
              <div key={`hidden:${i}`} className="flex h-[294px] flex-col items-center justify-center gap-[8px] border border-dashed border-hex-line bg-hex-black/50 px-[14px] text-center">
                <EyeOff size={18} className="text-[#5b5a56]" />
                <p className={FAINT}>{t("This player hides their information.")}</p>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
