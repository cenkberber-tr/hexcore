// Profile › Match History, laid out like the client's (its own sizes and art at 1280×720): "Recent
// games (last 20)" on the left, one row per game; on the right the three most played champions of
// those games and the "Recent activity" meters (share of games per champion class). Everything
// comes from the client's own match history; what its list leaves out is filled in (lib/recentGames). A row opens the match details window.
// Ours besides the client's: a champion on the right shows only its games, and the last games'
// record and KDA stand under the meters.
//
// Motion: rows fade in one after another, the meters fill, the row's gold frame fades on hover.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HoverTip } from "@/components/HoverTip";
import { RequiresClient } from "@/components/RequiresClient";
import { Slot, useLookup } from "@/components/Loadout";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { PageCover } from "@/components/PageCover";
import { GameImage, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl } from "@/lib/assets";
import { formatDecimal, formatNumber } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { formOf, historyResult, mostPlayed, type SummaryGame } from "@/lib/matchOverview";
import { useRecentGames } from "@/lib/recentGames";
import type { ReplayConfiguration } from "@/lib/replays";
import { useNav, usePageView } from "@/stores/navigation";
import { t, tk } from "@/i18n";
import { ReplayRound } from "../postgame/RoundButton";
import { MatchDetails } from "./match-details/MatchDetails";
import { dateText, durationText, MH, RESULT_LOOK, useMaps, type Game } from "./match-details/parts";
import type { SearchedPlayer } from "./ProfileOverview";

const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";

/** The client's six champion classes, in its order, with its icons. */
const ROLES = [
  { id: "fighter", label: tk("Fighter") },
  { id: "tank", label: tk("Tank") },
  { id: "mage", label: tk("Mage") },
  { id: "assassin", label: tk("Assassin") },
  { id: "support", label: tk("Support") },
  { id: "marksman", label: tk("Marksman") },
] as const;

function Row({ g, index, last, onOpen, replays }: { g: Game; index: number; last: boolean; onOpen: () => void; replays?: ReplayConfiguration }) {
  const queues = useQueueNames();
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const maps = useMaps();
  const enter = useTransition(DURATION.size, { delay: Math.min(index, 10) * 0.035 });
  const p = g.participants[0]!;
  const s = p.stats;
  const look = RESULT_LOOK[historyResult(s, g.endOfGameResult)];
  const queue = queues?.get(g.queueId);
  const slots = [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6];
  const [seen, setSeen] = useState(false);
  const light = "transition-colors duration-300 group-hover:text-gold-1";
  const cell = (id: number | undefined, key: number | string) => (
    <span key={key} className="-ml-px block h-[34px] w-[35px] border border-gold-5 bg-hex-black/50 first:ml-0">
      {id ? <span className="block h-full w-full overflow-hidden [&_img]:border-0"><Slot entry={items?.get(id)} size={33} /></span> : null}
    </span>
  );
  return (
    // A div, not a button: the replay button sits inside the row as in the client.
    <motion.div
      role="button"
      tabIndex={0}
      data-sound="gridClick"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={enter}
      onViewportEnter={() => setSeen(true)}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onOpen();
      }}
      aria-label={t("Match details")}
      className="group relative mt-[-3px] h-[91px] cursor-pointer pb-[13px] pt-[12px] text-left outline-none first:mt-0"
    >
      {!last && (
        <>
          <span aria-hidden className="absolute bottom-0 left-[5px] right-0 h-[5px] bg-repeat-x" style={{ backgroundImage: `url(${MH}/player_object_border.png)` }} />
          <span aria-hidden className="absolute bottom-0 left-0 h-[5px] w-[5px] bg-no-repeat" style={{ backgroundImage: `url(${MH}/player_object_border_left.png)` }} />
        </>
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute left-[-35px] top-0 h-[92px] w-[calc(100%+35px)] bg-no-repeat opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
        style={{ backgroundImage: `url(${MH}/player_object_hover_border.png)`, backgroundPosition: "0 1px", backgroundSize: "auto 90px" }}
      />
      <span className="relative flex">
        <span className="relative mt-px block h-[61px] w-[61px] shrink-0">
          <span className="absolute left-[3px] top-[3px] h-[55px] w-[55px] overflow-hidden rounded-full">
            <GameImage src={championIconUrl(p.championId)} alt="" className="absolute left-[-4px] top-[-4px] h-[64px] w-[64px] max-w-none" />
          </span>
          <span aria-hidden className="absolute inset-0" style={{ background: `url(${MH}/champion_frame.png) 0 100% / 100% no-repeat` }} />
          <span aria-hidden className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: `url(${MH}/champion_frame.png) 0 0 / 100% no-repeat` }} />
          <span className="absolute bottom-[1px] right-[-4px] flex h-[22px] w-[22px] items-center justify-center rounded-full border border-gold-3 bg-hex-black font-display text-[12px] font-bold text-grey-1">{s.champLevel}</span>
        </span>
        <span className="ml-[20px] block w-[157px] shrink-0">
          <span className="block truncate font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em]" style={{ color: look.color }}>
            {t(look.label)}
          </span>
          <span className={`mb-[5px] mt-[2px] block truncate text-[12px] leading-[16px] tracking-[0.025em] text-grey-1 ${light}`}>{g.gameType === "CUSTOM_GAME" ? t("Custom") : queue?.description || queue?.name || g.gameMode}</span>
          <span className="flex">
            {[p.spell1Id, p.spell2Id].map((id, i) => (
              <span key={i} className="-ml-px block border border-gold-5 first:ml-0 [&_img]:border-0">
                <Slot entry={spells?.get(id)} size={20} />
              </span>
            ))}
          </span>
        </span>
        {/* As wide as the longest row (with a role quest's boots): what follows starts at one line in every row. */}
        <span className="block w-[279px] shrink-0 pt-[4px]">
          <span className="flex">
            {slots.map(cell)}
            {/* The boots a role quest gives in Summoner's Rift, beside the bag as in the client. */}
            {s.roleBoundItem ? <span className="-mr-[5px] ml-[10px]">{cell(s.roleBoundItem, "role")}</span> : null}
          </span>
          <span className={`ml-[25px] mt-[9px] flex pr-[10px] font-display text-[16px] font-bold tabular-nums leading-[18px] tracking-[0.05em] text-grey-1 ${light}`}>
            <span className="min-w-[98px] whitespace-nowrap">
              {s.kills} / {s.deaths} / {s.assists}
            </span>
            <span className="mx-[9px] flex min-w-[48px] items-center justify-end">
              {s.totalMinionsKilled + s.neutralMinionsKilled}
              <img src={`${MH}/icon_minions.png`} alt={t("Minions")} className="relative ml-[3px] h-[14px] w-[13px] opacity-60 transition-opacity duration-300 group-hover:opacity-100" />
            </span>
            <span className="ml-auto flex items-center">
              {formatNumber(s.goldEarned)}
              <img src={`${MH}/icon_gold.png`} alt={t("Gold")} className="ml-[3px] h-[13px] w-[16px] opacity-60 transition-opacity duration-300 group-hover:opacity-100" />
            </span>
          </span>
        </span>
        <span className={`ml-[16px] block w-[146px] min-w-0 whitespace-nowrap text-[12px] leading-[21px] tracking-[0.025em] text-grey-1 ${light}`}>
          <span className="mb-[4px] block truncate">{maps.name(g)}</span>
          <span className="flex items-center tabular-nums">
            {durationText(g.gameDuration)}
            <span className="mx-[6px] text-grey-3">•</span>
            {dateText(g.gameCreation)}
          </span>
        </span>
      </span>
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="absolute right-[-4px] top-[12px]">
        {replays?.isReplaysEnabled && <ReplayRound plain game={g} config={replays} active={seen} />}
      </span>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Beside the list

interface Mastery {
  championId: number;
  championLevel: number;
  championPoints: number;
  championPointsSinceLastLevel?: number;
  championPointsUntilNextLevel?: number;
}

/** The client's ribbon under a mastery crest: none, bronze, blue, purple. */
const ribbonOf = (level: number) => (level >= 10 ? "3.svg" : level >= 5 ? "2.svg" : level >= 1 ? "1.svg" : "0.png");

function MasteryTip({ name, mastery, games }: { name: string; mastery?: Mastery; games: SummaryGame[] }) {
  const form = formOf(games);
  const since = mastery?.championPointsSinceLastLevel ?? 0;
  const until = mastery?.championPointsUntilNextLevel ?? 0;
  const part = since + until > 0 ? Math.max(0, Math.min(1, since / (since + until))) : 1;
  const round = 2 * Math.PI * 21;
  return (
    <div className="flex items-center gap-[14px] px-[16px] py-[13px]">
      <span className="relative block h-[46px] w-[46px]">
        <svg viewBox="0 0 46 46" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="23" cy="23" r="21" fill="none" stroke="#1e2328" strokeWidth="3" />
          <circle cx="23" cy="23" r="21" fill="none" stroke="rgb(var(--gold-2))" strokeWidth="3" strokeDasharray={`${round * part} ${round}`} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-display text-[16px] font-bold text-gold-1">{mastery?.championLevel ?? 0}</span>
      </span>
      <div className="whitespace-nowrap">
        <div className="font-display text-[14px] font-bold leading-[18px] tracking-[0.05em] text-gold-1">{name}</div>
        {mastery && <div className="mt-[3px] tabular-nums">{until > 0 ? t("{current} / {next} pts", { current: formatNumber(since), next: formatNumber(since + until) }) : t("{n} pts", { n: formatNumber(mastery.championPoints) })}</div>}
        <div className="mt-[3px] tabular-nums">{t("{w} W {l} L · {kda} KDA", { w: form.wins, l: form.losses, kda: formatDecimal(form.kda, 1) })}</div>
      </div>
    </div>
  );
}

function Summary({ games, puuid, only, onOnly }: { games: SummaryGame[]; puuid: string | null; only: number | null; onOnly: (id: number | null) => void }) {
  const champs = useChampions();
  const { data: masteries } = useLcuQuery<Mastery[]>(
    puuid ? `/lol-champion-mastery/v1/${encodeURIComponent(puuid)}/champion-mastery` : "/lol-champion-mastery/v1/local-player/champion-mastery",
    { retry: false },
  );
  const top = useMemo(() => mostPlayed(games), [games]);
  const form = useMemo(() => formOf(games), [games]);
  const roles = useMemo(() => {
    const n = new Map<string, number>();
    for (const g of games) {
      const role = champs?.get(g.championId)?.roles?.[0];
      if (role) n.set(role, (n.get(role) ?? 0) + 1);
    }
    return n;
  }, [games, champs]);
  return (
    <motion.aside initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade, ease: EASE }} className="absolute right-[34px] top-[56px] w-[240px]">
      <div className="mb-[12px] border-b border-grey-4 pb-[21px] pt-[13px]">
        <h3 className="mb-[13px] whitespace-nowrap text-center font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-gold-1">{t("Recently played champions")}</h3>
        <div className="ml-[3px] flex gap-[16px]">
          {top.map(({ championId: id, share }) => {
            const mastery = masteries?.find((m) => m.championId === id);
            const level = mastery?.championLevel ?? 0;
            const name = champs?.get(id)?.name ?? "";
            return (
              <HoverTip key={id} side="left" tip={<MasteryTip name={name} mastery={mastery} games={games.filter((g) => g.championId === id)} />}>
                <button
                  type="button"
                  data-sound="gridClick"
                  aria-pressed={only === id}
                  aria-label={t("Show only {champion} games", { champion: name })}
                  onClick={() => onOnly(only === id ? null : id)}
                  className={`relative block h-[137px] w-[67px] transition-[filter,opacity] duration-200 hover:brightness-125 ${only !== null && only !== id ? "opacity-45" : ""}`}
                >
                  <img src={`${SHARED}/mastery-banner-${ribbonOf(level)}`} alt="" draggable={false} className="absolute max-w-none object-contain" style={level ? { top: 38, left: 0, width: 67, height: 80 } : { top: 38, left: 3, width: "90%", height: 72 }} />
                  <span className={`absolute left-0 top-0 block h-[67px] w-[67px] overflow-hidden border transition-colors duration-200 ${only === id ? "border-gold-2" : "border-grey-3"}`}>
                    <GameImage src={championIconUrl(id)} alt={name} className="absolute left-[-4px] top-[-4px] h-[calc(100%+8px)] w-[calc(100%+8px)] max-w-none" />
                  </span>
                  {level > 0 && (
                    <img
                      src={`${SHARED}/mastery-${Math.min(10, level)}.png`}
                      alt=""
                      draggable={false}
                      className="absolute max-w-none"
                      style={{ top: level >= 5 && level <= 9 ? 36 : 40, width: level >= 10 ? 62 : 67, left: level >= 10 ? 2 : 0 }}
                    />
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,rgb(var(--gold-soft)),rgb(var(--gold-2))_35%,rgb(var(--gold-4)))] bg-clip-text text-center font-display text-[16px] font-bold italic leading-[20px] tracking-[0.05em] text-transparent">{t("{n}%", { n: share })}</span>
                </button>
              </HoverTip>
            );
          })}
        </div>
        <p className="mt-[15px] text-center text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{t("% of games played")}</p>
      </div>
      <div className="pb-[21px] pt-[15px]">
        <h3 className="mb-[13px] text-center font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-gold-1">{t("Recent activity")}</h3>
        <div className="flex justify-center gap-[26px]">
          {ROLES.map((r, i) => {
            const share = games.length ? Math.round((100 * (roles.get(r.id) ?? 0)) / games.length) : 0;
            return (
              <HoverTip
                key={r.id}
                tip={
                  <div className="px-[14px] py-[10px] text-center">
                    <div className="text-gold-1">{t(r.label)}</div>
                    {t("{n}% of games", { n: share })}
                  </div>
                }
                className="flex w-[18px] flex-col items-center"
              >
                <span className="theme-art relative block h-[90px] w-[8px]" style={{ background: `url(${MH}/vertmeter-container.png) 0 0 / 100% 100% no-repeat` }}>
                  <motion.span
                    className="own-art absolute bottom-[2px] left-[2px] w-[4px] bg-bottom bg-no-repeat"
                    style={{ backgroundImage: `url(${MH}/vertmeter-fill.png)`, backgroundSize: "4px 86px" }}
                    initial={{ height: 0 }}
                    animate={{ height: (86 * share) / 100 }}
                    transition={{ duration: 0.43, delay: i * 0.07, ease: [0, 0, 0, 1] }}
                  />
                </span>
                <img src={`${MH}/roleicon-${r.id}.png`} alt={t(r.label)} className="mt-[10px] h-[18px] w-[18px] object-contain" />
              </HoverTip>
            );
          })}
        </div>
      </div>
      <div className="flex justify-between border-t border-grey-4 px-[8px] pt-[14px] text-center">
        {[
          { value: `${form.wins} - ${form.losses}`, label: t("Wins - Losses") },
          { value: t("{n}%", { n: form.rate }), label: t("Win rate") },
          { value: formatDecimal(form.kda, 2), label: t("KDA") },
        ].map((x) => (
          <span key={x.label} className="min-w-[60px]">
            <span className="block font-display text-[16px] font-bold tabular-nums leading-[20px] tracking-[0.05em] text-gold-1">{x.value}</span>
            <span className="block whitespace-nowrap text-[11px] leading-[16px] text-grey-1">{x.label}</span>
          </span>
        ))}
      </div>
    </motion.aside>
  );
}

function NoGames() {
  return (
    <div className="pl-[35px] pt-[60px] text-grey-1">
      <h2 className="font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-1">{t("We didn't find any matches for this player.")}</h2>
      <h3 className="mb-[10px] mt-[24px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{t("This might be because...")}</h3>
      <ul className="list-disc space-y-[6px] pl-[18px] text-[14px] leading-[20px]">
        <li>{t("This player hasn't played any ranked matches")}</li>
        <li>{t("This player isn't friends with you (and thus you can't see their matches)")}</li>
        <li>{t("This player hasn't played any matches for a long time")}</li>
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Matches() {
  const searched = usePageView<SearchedPlayer>("player");
  const openId = usePageView<number>("match");
  const puuid = searched?.puuid ?? null;
  const { data, error, loading } = useLcuQuery<{ games: { games: Game[] } }>(
    puuid
      ? `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=19`
      : "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19",
    { retry: false, refetchOn: ["/lol-end-of-game/v1/eog-stats-block"] },
  );
  const { data: replays } = useLcuQuery<ReplayConfiguration>("/lol-replays/v1/configuration", { refetchOn: ["/lol-replays/v1/configuration"] });
  const champs = useChampions();
  const listed = useMemo(() => data?.games.games.filter((g) => g.participants.length).slice(0, 20), [data]);
  const recent = useRecentGames(listed, puuid);
  const games: Game[] = recent.games;
  const summary = useMemo<SummaryGame[]>(
    () =>
      games.map((g) => {
        const p = g.participants[0]!;
        return { championId: p.championId, result: historyResult(p.stats, g.endOfGameResult), kills: p.stats.kills, deaths: p.stats.deaths, assists: p.stats.assists };
      }),
    [games],
  );
  // A champion's filter belongs to the player it was picked on.
  const [picked, setPicked] = useState<{ puuid: string | null; id: number } | null>(null);
  const only = picked && picked.puuid === puuid && games.some((g) => g.participants[0]!.championId === picked.id) ? picked.id : null;
  const shown = only === null ? games : games.filter((g) => g.participants[0]!.championId === only);
  const open = games.find((g) => g.gameId === openId);
  const close = useCallback(() => useNav.getState().setView("match", undefined), []);
  const analyse = (g: Game) =>
    useNav.getState().go("player-lookup", searched ? { focusGameId: g.gameId, lookupRiotId: searched.riotId, lookupPuuid: searched.puuid } : { focusGameId: g.gameId });

  // The list's ends fade while there is more past them.
  const list = useRef<HTMLDivElement>(null);
  const fadeEnds = useCallback(() => {
    const el = list.current;
    if (!el) return;
    el.style.setProperty("--top", `${Math.min(24, el.scrollTop)}px`);
    el.style.setProperty("--end", `${Math.min(24, Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop))}px`);
  }, []);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [only, puuid]);
  useEffect(fadeEnds, [fadeEnds, only, puuid, games.length]);

  if (!loading && !error && data && games.length === 0 && !recent.filling) return <NoGames />;
  return (
    // Full bleed: the list scrolls inside, the summary on the right stays.
    <div className="relative -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[560px]">
      <section className="flex h-full w-[772px] flex-col pt-[28px]">
        <h2 className="mb-[10px] pl-[35px] font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] text-gold-1">{t("Recent games (last 20)")}</h2>
        <div className="flex h-[40px] shrink-0 items-start pl-[35px] pr-[22px]">
          <span className="border-b-[3px] border-gold-3 px-[12px] font-display text-[12px] font-bold leading-[30px] tracking-[0.1em] text-gold-1">{t("General")}</span>
          <AnimatePresence>
            {only !== null && (
              <motion.button
                key="only"
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: DURATION.fade, ease: EASE }}
                onClick={() => setPicked(null)}
                className="ml-auto text-[12px] leading-[30px] tracking-[0.025em] text-grey-1 transition-colors duration-150 hover:text-gold-1"
              >
                {t("Only {champion} games ({n}). Show all", { champion: champs?.get(only)?.name ?? "", n: shown.length })}
              </motion.button>
            )}
          </AnimatePresence>
        </div>
        <div ref={list} onScroll={fadeEnds} className="client-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pl-[35px] pr-[13px]">
          {(loading && !data) || (games.length === 0 && recent.filling) ? (
            <div className="flex h-40 items-center justify-center">
              <Spinner size={24} />
            </div>
          ) : error && !data ? (
            <p className="pt-6 text-center text-[13px] text-grey-1">{t("Could not load the match history.")}</p>
          ) : (
            <div key={only ?? "all"}>
              {shown.map((g, i) => (
                <Row key={g.gameId} g={g} index={i} last={i === shown.length - 1} onOpen={() => useNav.getState().setView("match", g.gameId)} replays={replays} />
              ))}
              {/* The client's list was short: the rest is on its way. */}
              {recent.filling && only === null && (
                <div className="flex h-[72px] items-center gap-[10px] pl-[20px] text-[13px] text-grey-1">
                  <Spinner size={18} /> {t("Loading more games...")}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
      {/* Its shares are of all the games: it waits for the last of them. */}
      {games.length > 0 && !recent.filling && <Summary games={summary} puuid={puuid} only={only} onOnly={(id) => setPicked(id === null ? null : { puuid, id })} />}
      <PageCover>
        <AnimatePresence>{open && <MatchDetails key={open.gameId} game={open} onClose={close} onAnalyse={() => analyse(open)} replays={replays} />}</AnimatePresence>
      </PageCover>
    </div>
  );
}

export default function ProfileMatches() {
  return (
    <RequiresClient>
      <Matches />
    </RequiresClient>
  );
}
