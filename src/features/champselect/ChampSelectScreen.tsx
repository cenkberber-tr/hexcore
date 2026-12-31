// Champion select over the whole window, laid out like the client's: the phase and timer at
// the top, your team on the left, the enemy on the right, the champion grid (or, once you
// lock in, your splash and skins) in the middle, chat and loadout along the bottom. Hexcore's
// suggestions sit in the grid and its tools in a drawer; the corner's chat and friends buttons
// open the chat window and friends list over the draft, as in the client.
import { ClientBackground, useClientBackgrounds } from "@/components/layout/ClientBackground";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Dices, Hourglass } from "lucide-react";
import { GameImage, Spinner } from "@/components/ui";
import { EASE } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl, skinSplashUrl } from "@/lib/assets";
import { banThreats, championRecords } from "@/lib/banSuggest";
import { bringForwardSoon } from "@/lib/bringForward";
import { allyChampions, banConflict, BRAVERY_ID, isChoice, modeHasRunes } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { normalizeLane } from "@/lib/laneMeta";
import { loadPlayerSeasonDetails, peekSeasonDetails, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import { formatPercent } from "@/lib/statNames";
import type { ChampSelectPlayer, ChampSelectSession, CurrentSummoner, GameflowSession, RegionLocale } from "@/lib/types";
import { useAutomation } from "@/stores/automation";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { WindowControls } from "@/shell/ShellParts";
import { dodgeChampSelect, isWatching } from "@/lib/dodge";
import { DodgeDialog } from "../client-tools/DodgeDialog";
import { usePickAdvice } from "../client-tools/usePickAdvice";
import { CS_ART } from "./art";
import { BanShowcase } from "./BanShowcase";
import { BottomBar, useSpellIcons } from "./BottomBar";
import { Disconnected } from "./Disconnected";
import { useGridChampions } from "./gridChampions";
import { useReports } from "./reports";
import { ChampionGrid, type Suggestion } from "./ChampionGrid";
import { Finalization } from "./Finalization";
import { RoseMods } from "./RoseMods";
import { Header, SecondsLeft } from "./Header";
import type { OrderSource } from "./heldOrder";
import { useBenchQueue } from "./benchQueue";
import { useChampSelectShown } from "./ChampSelectOverlay";
import { BenchDanceButton, useDraftPort } from "./DraftTrolls";
import { CardSelect } from "./CardSelect";
import { playSound } from "@/lib/sounds";
import { liveCalls, MAYHEM_CARDS, phaseMessage, phaseTimeLeft, tickSound, useDraftClock, useDraftView, useSampleChampSelect, useSampleDraft, useSampleMayhem, type ChampSelectCalls, type DraftClock } from "./model";
import { PositionMap, usePositionIntro } from "./PositionIntro";
import { OPEN_STATES, useSwaps } from "./swaps";
import { useTeammateNames } from "./teammateNames";
import { QuickAutomation } from "./QuickAutomation";
import { requestSwap, SwapButton, swapOptionsFor, SwapPrompt } from "./SwapUi";
import { useTradeQueue } from "./tradeQueue";
import { samePlayer, senderIds, useMutes } from "./mutes";
import { AllyColumn, EnemyColumn, laneName } from "./TeamColumn";
import { TeamSummary, type EnemyIntel } from "./EnemyCard";
import { getSessionValue, setSessionValue } from "@/stores/sessionState";
import { ToolsDrawer } from "./ToolsDrawer";

/** The live draft from the client. */
export function LiveChampSelectScreen() {
  // Asked again right away: the client's own sounds (the enemy's bans) run from the same moment.
  const { data: session } = useLcuQuery<ChampSelectSession>("/lol-champ-select/v1/session", { refetchOn: ["/lol-champ-select/v1/session"], retry: false, debounce: 40 });
  const { data: flow } = useLcuQuery<GameflowSession>("/lol-gameflow/v1/session", { refetchOn: ["/lol-gameflow/v1/session"], retry: false });
  if (!session) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={28} />
      </div>
    );
  }
  return <Screen session={session} calls={liveCalls} sample={false} queueId={flow?.gameData?.queue?.id ?? session.queueId} gameMode={flow?.gameData?.queue?.gameMode ?? flow?.map?.gameMode} mapId={flow?.map?.id} />;
}

/** Light round the screen's edge while it is your turn: three strong pulses, then a calm glow. Red for a ban. */
function TurnLight({ turn }: { turn: "ban" | "pick" | "intent" | null }) {
  return (
    <AnimatePresence>
      {(turn === "ban" || turn === "pick") && (
        <motion.div key={turn} aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="pointer-events-none absolute inset-0 z-20">
          <span className={`turn-light absolute inset-0 border-[3px] ${turn === "ban" ? "border-loss shadow-[inset_0_0_70px_10px_rgba(232,64,87,0.55)]" : "border-gold-2 shadow-[inset_0_0_70px_10px_rgb(var(--gold-2)/0.5)]"}`} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The dev app's sample: a ranked draft, or ARAM: Mayhem's cards. */
export function SampleChampSelectScreen() {
  const mode = useSampleChampSelect((s) => s.mode);
  return mode === "mayhem" ? <SampleMayhem /> : <SampleDraft />;
}
function SampleDraft() {
  const { session, calls } = useSampleDraft();
  return <Screen session={session} calls={calls} sample queueId={420} gameMode="CLASSIC" mapId={11} />;
}
function SampleMayhem() {
  const { session, calls } = useSampleMayhem();
  return <Screen session={session} calls={calls} sample queueId={2400} gameMode="KIWI" mapId={12} />;
}

function Screen({ session, calls, sample, queueId, gameMode, mapId }: { session: ChampSelectSession; calls: ChampSelectCalls; sample: boolean; queueId?: number; gameMode?: string; mapId?: number }) {
  const view = useDraftView(session);
  useDraftPort(session, calls, sample);
  const champs = useChampions();
  const teammate = useTeammateNames(session);
  /** The real name, or "" where the client hides it. */
  const nameOf = (p: ChampSelectPlayer) => teammate(p).name;
  /** What the client shows: hidden players have a stand-in ("Gromp"), the same in the list and the chat. */
  const shownNameOf = (p: ChampSelectPlayer) => teammate(p).shown;
  const clock = useDraftClock(session.timer);
  // With the number, not at the client's own moment: it looks at its clock three times a second,
  // so its tick came up to a third of a second after the number (the plugin skips that one).
  const ticking = useRef({ phase: view.phase, turn: view.turn, few: false });
  ticking.current = { phase: view.phase, turn: view.turn, few: !!session.allowSubsetChampionPicks };
  useEffect(() => {
    let last = clock.get().left;
    return clock.subscribe(() => {
      const { left } = clock.get();
      if (left === last) return;
      last = left;
      const { phase, turn, few } = ticking.current;
      const tick = left === null ? null : tickSound(left, phase, turn, few);
      // Not from a screen on its way out.
      if (tick && useChampSelectShown.getState()) playSound(tick);
    });
  }, [clock]);
  const spells = useSpellIcons();
  const mutes = useMutes(session.localPlayerCellId, sample);
  const reports = useReports(session, queueId, mutes, sample);
  const notices = useMemo(() => [...mutes.notices, ...reports.notices].sort((a, b) => a.at - b.at), [mutes.notices, reports.notices]);
  const grid = useGridChampions(sample);
  const advice = usePickAdvice({ session, queueId, gameMode, mapId, sample, sampleCalls: sample ? calls : undefined, sampleOffer: sample && session.allowSubsetChampionPicks ? MAYHEM_CARDS : undefined });
  const { data: summoner } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const records = useMemo(() => championRecords(advice.snapshot.details, [summoner?.puuid, advice.snapshot.opggPuuid]), [advice.snapshot, summoner?.puuid]);
  const banSuggestions = useBanSuggestions(session, view.turn === "ban");
  const [drawer, setDrawer] = useState(false);
  /** The enemy the assistant's Matchup page opens on (from a click on its row). */
  const [against, setAgainst] = useState(0);
  const [dodge, setDodge] = useState(false);
  const watching = !sample && isWatching(session);
  const [leaving, setLeaving] = useState(false);
  /** Out of a game you only watch: no penalty, so no question. */
  async function stopWatching() {
    if (leaving) return;
    setLeaving(true);
    await dodgeChampSelect().catch((e) => notify.error(t("Could not stop watching"), errorMessage(e)));
    setLeaving(false);
  }
  // The client comes to the front when your turn starts; Hexcore comes back over it.
  useEffect(() => {
    if (!sample && view.turn && view.turn !== "intent") return bringForwardSoon();
  }, [sample, view.turn]);

  const me = view.me;
  const myChamp = me ? me.championId || me.championPickIntent || 0 : 0;
  const bravery = myChamp === BRAVERY_ID;
  /** For everything that is about one champion: Bravery is none yet. */
  const knownChamp = Math.max(0, myChamp);
  const myLane = normalizeLane(me?.assignedPosition);
  const intro = usePositionIntro(!!me?.assignedPosition, view.phase, phaseTimeLeft(session.timer, Date.now(), Date.now()), session.timer?.totalTimeInPhase ?? 0);
  const laneOpponentId = myLane ? advice.enemyIds.find((id) => advice.enemyLanes.get(id) === myLane) : undefined;
  const allyIds = useMemo(() => session.myTeam.map((p) => p.championId || p.championPickIntent || 0).filter((id) => id > 0), [session.myTeam]);
  const enemyIds = useMemo(() => session.theirTeam.map((p) => p.championId).filter((id) => id > 0), [session.theirTeam]);
  const intelOf = (id: number): EnemyIntel => {
    const lane = advice.enemyLanes.get(id) ?? null;
    return { lane, meta: lane ? advice.allMeta?.get(lane)?.get(id) : undefined, counters: advice.counters.get(id), you: advice.analysis?.enemyBreakdowns.find((e) => e.enemyId === id) };
  };
  const buildMode: "ranked" | "aram" | null = advice.isRift ? "ranked" : advice.modeFilter === "aram" || advice.modeFilter === "mayhem" ? "aram" : null;

  const has = { bans: view.hasBans, picks: view.actions.some((a) => a.type === "pick"), lanes: !!myLane, runes: modeHasRunes(queueId, gameMode, mapId), items: buildMode !== null, bench: !!session.benchEnabled };

  const pickSuggestions: Suggestion[] = useMemo(() => {
    const a = advice.analysis;
    if (!a) return [];
    const seen = new Set<number>();
    return [...a.recommendations, ...a.metaRecommendations]
      .filter((r) => !seen.has(r.championId) && seen.add(r.championId))
      .map((r) => ({ championId: r.championId, note: r.reason ? t(r.reason.text, r.reason.vars) : t("Hexcore's pick for this draft") }));
  }, [advice.analysis]);

  // Modes that offer a few champions to choose from.
  const subset = !!session.allowSubsetChampionPicks;
  const { data: offeredRaw } = useLcuQuery<number[]>(subset && !sample ? "/lol-lobby-team-builder/champ-select/v1/subset-champion-list" : null, {
    refetchOn: ["/lol-lobby-team-builder/champ-select/v1/subset-champion-list", "/lol-champ-select/v1/session"],
  });
  // Real champions for the grid; the cards also take Bravery (-3).
  const offeredAll = subset ? (sample ? MAYHEM_CARDS : (offeredRaw ?? [])) : null;
  const offered = offeredAll ? offeredAll.filter((id) => id > 0) : null;

  const swaps = useSwaps({ sample, phase: view.phase, local: session.localPlayerCellId, cells: session.myTeam.map((p) => p.cellId) });
  const swapOpen = !!swaps.ongoing && OPEN_STATES.has(swaps.ongoing.swap.state);
  const trades = useTradeQueue(session, swaps);
  // Who could be swapped with so far in this draft: their button greys while it is closed, not goes.
  const offeredSwaps = useRef({ game: session.gameId, cells: new Set<number>() });
  if (offeredSwaps.current.game !== session.gameId) offeredSwaps.current = { game: session.gameId, cells: new Set() };
  const swapped = offeredSwaps.current.cells;
  for (const cell of swaps.available.keys()) swapped.add(cell);

  // The client hides teammates' names in ranked drafts: their lane stands in.
  const msg = phaseMessage(view, session, (p) => nameOf(p) || laneName(p.assignedPosition) || shownNameOf(p) || t("Teammate"));
  // Between your ban and the first pick: the bans themselves, in the grid's place.
  // As in the client, a small button puts the champion grid in their place, so you can show the
  // champion you want while the others ban; the reveal of the bans closes it again.
  const [gridAsked, setGridAsked] = useState(false);
  const waitingBans = !view.turn && view.phase === "BAN_PICK" && view.bansOpen && !view.bansRevealed;
  useEffect(() => setGridAsked(false), [waitingBans]);
  const canToggleGrid = waitingBans && view.intending;
  const showcase = !view.turn && view.phase === "BAN_PICK" && (view.bansOpen || view.bansRevealed) && !(canToggleGrid && gridAsked);
  const tone: "blue" | "red" = view.turn === "ban" || showcase ? "red" : "blue";
  const final = view.locked || view.phase === "FINALIZATION" || view.phase === "GAME_STARTING" || (session.benchEnabled && isChoice(myChamp));
  // ARAM: Mayhem deals cards instead of the grid while your pick is open.
  const cards = !final && offeredAll && offeredAll.length >= 2 && view.myPick ? offeredAll : null;
  const bgChamp = view.turn === "ban" ? 0 : knownChamp;
  const bgSkin = me?.selectedSkinId && Math.floor(me.selectedSkinId / 1000) === bgChamp ? me.selectedSkinId : bgChamp * 1000;
  const quitLabel = session.isCustomGame || session.showQuitButton || watching ? t("Quit") : t("Dodge");
  const leave = () => {
    if (sample) useSampleChampSelect.getState().stop();
    // Back where you were before champion select opened; the Play button brings it back.
    const nav = useNav.getState();
    const prev = nav.history[nav.history.length - 1]?.page;
    if (prev && prev !== "champselect") nav.back();
    else nav.go("lobby");
  };

  const clientArt = useClientBackgrounds();

  return (
    <div className="relative h-full w-full overflow-hidden bg-hex-black text-grey-1">
      {/* The map with everyone's lane: the draft's opening, then dimmed until a champion is on. */}
      <PositionMap team={session.myTeam} local={session.localPlayerCellId} intro={intro} shown={intro.playing || (clientArt && bgChamp === 0 && !final && (view.planning || view.phase === "BAN_PICK"))} />
      {/* The background: the champion you're on, dimmed (or Hexcore's); red light over everything in a ban. */}
      <ClientBackground covering>
        <AnimatePresence initial={false}>
          {bravery && view.turn !== "ban" && (
            <motion.div key="bravery" initial={{ opacity: 0 }} animate={{ opacity: final ? 0.6 : 0.28 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE }} className="pointer-events-none absolute inset-0">
              <GameImage src={CS_ART.bravery} alt="" className="h-full w-full object-cover" />
            </motion.div>
          )}
          {bgChamp > 0 && !intro.playing && (
            <motion.div key={bgSkin} initial={{ opacity: 0 }} animate={{ opacity: final ? 0.35 : 0.28 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: EASE }} className="pointer-events-none absolute inset-0">
              <GameImage src={skinSplashUrl(bgSkin)} alt="" className={`h-full w-full object-cover ${final ? "scale-105 blur-[6px]" : ""}`} />
            </motion.div>
          )}
        </AnimatePresence>
      </ClientBackground>
      <motion.div aria-hidden initial={false} animate={{ opacity: tone === "red" ? 0.2 : 0 }} transition={{ duration: 0.5 }} className="pointer-events-none absolute inset-0 bg-cover mix-blend-screen" style={{ backgroundImage: `url(${CS_ART.banGlow})` }} />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgb(var(--hex-black)/.85)_100%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[100px] bg-cover" style={{ backgroundImage: `url(${CS_ART.topDarken})` }} />
      {/* The client's ring arcs round the middle; the skins' view has its own gold ring (Finalization). */}
      <motion.img aria-hidden src={CS_ART.ringOuter} alt="" initial={false} animate={{ opacity: final ? 0 : 0.7 }} transition={{ duration: 0.3, ease: EASE }} className="pointer-events-none absolute left-[300px] top-[120px] h-[440px] w-[82px]" />
      <motion.img aria-hidden src={CS_ART.ringOuter} alt="" initial={false} animate={{ opacity: final ? 0 : 0.7 }} transition={{ duration: 0.3, ease: EASE }} className="pointer-events-none absolute left-[898px] top-[120px] h-[440px] w-[82px] -scale-x-100" />

      <TurnLight turn={intro.playing ? null : view.turn} />

      {/* The top strip drags the window, as the client's does. */}
      <div data-tauri-drag-region className="absolute inset-x-0 top-0 h-[28px]" />
      <div className="absolute right-[4px] top-[4px] z-30">
        <WindowControls />
      </div>

      <Header
        message={t(msg.text, msg.vars)}
        mine={msg.mine}
        clock={clock}
        tone={tone}
        champs={champs}
        allyBans={view.allyBanSlots}
        enemyBans={view.enemyBanSlots}
        simultaneousBans={view.simultaneousBans}
        banSlots={view.hasBans ? Math.ceil((session.bans?.numBans ?? 0) / 2) : 0}
        // Only a draft has a first pick.
        firstPickMine={view.hasBans && session.theirTeam.length > 0 ? view.firstPickMine : null}
        benchTop={!!session.benchEnabled}
      />

      <AllyColumn
        players={session.myTeam}
        local={session.localPlayerCellId}
        nameOf={shownNameOf}
        shortNameOf={(p) => nameOf(p) || shownNameOf(p)}
        spellOf={(id) => spells.byId.get(id)}
        mutes={mutes}
        reports={reports}
        view={view}
        champs={champs}
        clock={clock}
        extra={(p) => {
          const options = swapOptionsFor(swaps, p.cellId, session.localPlayerCellId);
          const name = nameOf(p) || shownNameOf(p) || (p.championId ? champs?.get(p.championId)?.name : "") || laneName(p.assignedPosition) || t("A teammate");
          // Closed until the cards are picked, or open and about to be asked for.
          const queued = trades.queued === p.cellId;
          if (!watching && p.cellId !== session.localPlayerCellId && (trades.closed || queued)) {
            return <SwapButton options={[]} later={{ queued, early: trades.early, onToggle: () => trades.toggle(p.cellId) }} name={name} busy={false} onRequest={async () => {}} />;
          }
          if (options.length) return <SwapButton options={options} name={name} busy={swapOpen} onRequest={(type, id) => requestSwap(swaps, type, id)} />;
          // Listed for a trade the client won't allow now, or while swapping is closed: the button stays, greyed.
          if (watching || p.cellId === session.localPlayerCellId || swapOpen) return null;
          const blocked = p.championId > 0 && swaps.blocked.has(p.cellId);
          return blocked || session.benchEnabled || swapped.has(p.cellId) ? <SwapButton options={[]} closed={!blocked} name={name} busy={false} onRequest={async () => {}} /> : null;
        }}
      />
      <EnemyColumn
        players={session.theirTeam}
        view={view}
        champs={champs}
        clock={clock}
        laneOpponentId={laneOpponentId}
        myChampionId={knownChamp}
        intelOf={intelOf}
        record={(id) => {
          const you = intelOf(id).you;
          return advice.period === "30d" ? you?.last30 : you?.season;
        }}
        onOpen={(id) => {
          setAgainst(id);
          setSessionValue("champselect.drawerTab", "matchup");
          setDrawer(true);
        }}
      />
      <TeamSummary side="enemy" ids={enemyIds} />
      {/* Yours counts what you and your teammates only show so far, too. */}
      <TeamSummary side="ally" ids={allyIds} />

      {session.benchEnabled && <Bench session={session} clock={clock} calls={calls} champs={champs} dealt={offered} dance={!watching && <BenchDanceButton session={session} />} />}

      <SwapPrompt swaps={swaps} team={session.myTeam} champs={champs} />

      {/* Crossfaded, not one after the other: a lock shows the next view at once. */}
      <AnimatePresence initial={false}>
        {intro.playing && !final ? null : final ? (
          <motion.div key="final" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.3, ease: EASE }} className="pointer-events-none absolute inset-0 [&>*:not(.pointer-events-none)]:pointer-events-auto">
            {bravery ? (
              // As in the client: nothing to dress up yet.
              <div className="pointer-events-none absolute inset-x-[304px] top-[300px] text-center">
                <div className="font-display text-[40px] font-bold uppercase leading-[48px] tracking-[0.05em] text-gold-1 [text-shadow:0_0_12px_rgb(var(--hex-black))]">{t("Bravery")}</div>
                <div className="mt-[8px] text-[14px] leading-[18px] text-grey-1">{t("Your champion is revealed on the loading screen.")}</div>
              </div>
            ) : (
              <Finalization championId={knownChamp} championName={champs?.get(knownChamp)?.name ?? ""} selectedSkinId={me?.selectedSkinId ?? 0} calls={calls} sample={sample} />
            )}
          </motion.div>
        ) : showcase ? (
          <motion.div key="bans" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.2 }} className="pointer-events-none absolute inset-0">
            <BanShowcase view={view} champs={champs} sample={sample} />
          </motion.div>
        ) : cards ? (
          <motion.div key="cards" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.3, ease: EASE }} className="pointer-events-none absolute inset-0 [&>*:not(.pointer-events-none)]:pointer-events-auto">
            <CardSelect ids={cards} view={view} champs={champs} calls={calls} />
          </motion.div>
        ) : (
          <motion.div key="grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} transition={{ duration: 0.3, ease: EASE }} className="pointer-events-none absolute inset-0 [&>*:not(.pointer-events-none)]:pointer-events-auto">
            <ChampionGrid view={view} champs={champs} calls={calls} sample={sample} picks={{ items: pickSuggestions, loading: advice.dataLoading, fromDisk: !!advice.snapshot.fromDisk }} bans={banSuggestions} bravery={gameMode === "CHERRY"} offered={offered} clock={clock} grid={grid} records={records}
              conflictOf={(id) => {
                const c = banConflict(session, id);
                return c && { who: c.who, blocked: c.blocked, name: nameOf(c.player) || shownNameOf(c.player) || (laneName(c.player.assignedPosition) ? t("Your teammate ({lane})", { lane: laneName(c.player.assignedPosition) }) : t("A teammate")) };
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {canToggleGrid && !intro.playing && (
          <motion.div key="toggle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="absolute left-[444px] top-[600px] flex w-[392px] flex-col items-center">
            <button
              type="button"
              data-sound="none"
              aria-expanded={gridAsked}
              onClick={() => {
                playSound(gridAsked ? "gridClose" : "gridOpen");
                setGridAsked(!gridAsked);
              }}
              className="group flex flex-col items-center text-gold-soft outline-none transition-colors duration-150 hover:text-gold-1 focus-visible:text-gold-1"
            >
              <span className="flex items-center gap-[4px]">
                <span aria-hidden className="h-[7px] w-[171px] -scale-x-100 bg-no-repeat" style={{ backgroundImage: `url(${CS_ART.gridToggleBracket})` }} />
                <span className="flex h-[20px] w-[50px] items-center justify-center border border-gold-4 bg-grey-4 transition-colors duration-150 group-hover:border-gold-2 group-focus-visible:border-gold-2">
                  <img src={CS_ART.gridToggle} alt="" className={`h-[6px] w-[8px] transition-transform duration-200 ${gridAsked ? "rotate-180" : ""}`} />
                </span>
                <span aria-hidden className="h-[7px] w-[171px] bg-no-repeat" style={{ backgroundImage: `url(${CS_ART.gridToggleBracket})` }} />
              </span>
              <span className="mt-[5px] text-[12px] leading-[15px]">{gridAsked ? t("Show the bans") : t("Show the champion you want")}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {!watching && (
        <QuickAutomation
          lane={myLane}
          has={has}
          onAll={() => {
            setSessionValue("champselect.drawerTab", "automation");
            setDrawer(true);
          }}
        />
      )}
      {/* Rose's custom mods, where Rose's own button stands: over the bar's right end. */}
      {!sample && <RoseMods championId={knownChamp} skinId={me?.selectedSkinId && Math.floor(me.selectedSkinId / 1000) === knownChamp ? me.selectedSkinId : knownChamp * 1000} />}

      <BottomBar
        me={me}
        championId={knownChamp}
        queueId={queueId}
        gameMode={gameMode}
        mapId={mapId}
        laneOpponentId={laneOpponentId}
        allies={[...allyChampions(session)]}
        enemies={enemyIds}
        calls={calls}
        sample={sample}
        quitLabel={quitLabel}
        onQuit={() => (sample ? leave() : watching ? void stopWatching() : setDodge(true))}
        toolsOpen={drawer}
        onTools={() => {
          setAgainst(0);
          // Your pick is made: what to buy says more than whom to pick.
          if (!drawer && view.locked && buildMode && (getSessionValue("champselect.drawerTab") ?? "advice") === "advice") setSessionValue("champselect.drawerTab", "items");
          setDrawer(!drawer);
        }}
        senderName={(m) => {
          const p = session.myTeam.find((x) => samePlayer(x, senderIds(m)));
          // Never a message from nobody.
          return (p && shownNameOf(p)) || t("Teammate");
        }}
        mutes={mutes}
        notices={notices}
        ready={view.locked && view.phase !== "GAME_STARTING"}
        planning={view.planning && !intro.playing}
        watching={watching}
      />
      {!sample && <Disconnected session={session} />}

      <ToolsDrawer
        open={drawer}
        onClose={() => setDrawer(false)}
        session={session}
        advice={advice}
        myChampionId={knownChamp}
        lockedChampionId={Math.max(0, me?.championId ?? 0)}
        myLane={myLane}
        laneOpponentId={laneOpponentId}
        against={against}
        buildMode={buildMode}
        mapId={mapId}
        sample={sample}
        has={has}
      />

      {sample && <div className="pointer-events-none absolute left-1/2 top-[647px] -translate-x-1/2 text-[11px] text-grey-2">{t("Sample champion select")}</div>}
      {!sample && <DodgeDialog open={dodge} onClose={() => setDodge(false)} isCustomGame={!!session.isCustomGame} />}
    </div>
  );
}

/** ARAM's bench across the top, as in the client: "Available Champions", ten slots, the reroll die on the right. */
function Bench({ session, clock, calls, champs, dealt, dance }: { clock: DraftClock; /** The cards dealt to you, where the mode deals some. */ dealt: number[] | null; /** The bench dance's button, at the end of the row. */ dance?: React.ReactNode; session: ChampSelectSession; calls: ChampSelectCalls; champs: ReturnType<typeof useChampions> }) {
  const [rolling, setRolling] = useState(false);
  const { queued, busy, click, locked: closed, teamPicks, early } = useBenchQueue(session, dealt, calls.swapBench);
  async function reroll() {
    setRolling(true);
    try {
      await calls.reroll();
    } catch (e) {
      notify.error(t("Could not reroll"), errorMessage(e));
    } finally {
      setRolling(false);
    }
  }
  const rerolls = session.rerollsRemaining ?? 0;
  const canReroll = session.allowRerolling !== false && rerolls > 0;
  return (
    <div className="absolute left-[340px] top-[9px] z-10 flex h-[50px] items-center">
      <span className="absolute right-[calc(100%+12px)] w-[90px] text-right text-[12px] font-bold leading-[14px] text-grey-1">{t("Available Champions")}</span>
      <div className="flex gap-[9px]">
        {Array.from({ length: Math.max(10, session.benchChampions?.length ?? 0) }, (_, i) => {
          const b = session.benchChampions?.[i];
          const waits = !!b && teamPicks(b.championId);
          const locked = closed || waits;
          const grey = queued !== b?.championId && locked;
          return b ? (
            <motion.button
              key={b.championId}
              layout
              type="button"
              disabled={busy !== null || rolling || (locked && !early)}
              onClick={() => void click(b.championId)}
              title={waits && queued !== b.championId ? (early ? t("Opens once everyone has picked. Click to queue it.") : `${t("Opens once everyone has picked.")}\n${t("Queue cards and swaps is off in Settings › Champion select.")}`) : locked && !early ? `${t("Cards can't be taken right now.")}\n${t("Queue cards and swaps is off in Settings › Champion select.")}` : queued === b.championId || locked ? t("Queued: tried as soon as the client allows it. Click to cancel.") : t("Click to switch your selection to {champion}.", { champion: b.championId === BRAVERY_ID ? t("Bravery") : (champs?.get(b.championId)?.name ?? "") })}
              aria-pressed={queued === b.championId}
              className={`relative h-[50px] w-[50px] overflow-hidden border transition-[filter,border-color,box-shadow] duration-200 ${grey ? (waits ? "grayscale" : "opacity-50 grayscale") : "hover:brightness-125"} ${
                queued === b.championId ? "border-teal-2 shadow-[0_0_10px_rgb(var(--teal-2)/0.65)]" : "border-gold-4"
              }`}
            >
              <GameImage src={b.championId === BRAVERY_ID ? CS_ART.braveryTile : championIconUrl(b.championId)} alt="" className="h-full w-full scale-110" />
              {busy === b.championId && (
                <span className="absolute inset-0 flex items-center justify-center bg-hex-black/70">
                  <Spinner size={12} />
                </span>
              )}
              <AnimatePresence>
                {(waits || queued === b.championId) && busy === null && (
                  <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="absolute inset-0 flex items-center justify-center bg-hex-black/55 text-teal-1">
                    {waits ? <span className={`text-[18px] font-bold tabular-nums ${queued === b.championId ? "text-teal-1" : "text-gold-1"}`}><SecondsLeft clock={clock} /></span> : <Hourglass size={18} className="animate-pulse" />}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          ) : (
            <span key={`empty-${i}`} className="block h-[50px] w-[50px] border border-grey-4 bg-hex-black/60" />
          );
        })}
      </div>
      {session.allowRerolling !== false && (
        // The tip sits on the frame: a disabled button hears no pointer.
        <span className="ml-[16px] block" title={rerolls ? t("You have {n} champion rerolls available.", { n: rerolls }) : t("You have no champion rerolls available.")}>
        <button
          type="button"
          disabled={!canReroll || busy !== null || rolling || session.timer?.phase === "GAME_STARTING"}
          data-sound="reroll"
          onClick={() => void reroll()}
          aria-label={t("Get a new random champion")}
          className="relative flex h-[36px] w-[36px] items-center justify-center rounded-full border border-gold-4 bg-grey-4 text-gold-soft transition-colors hover:text-gold-1 disabled:opacity-40"
        >
          {rolling ? <Spinner size={12} /> : <Dices size={16} />}
          <span className="absolute -bottom-[4px] -right-[4px] flex h-[16px] w-[16px] items-center justify-center rounded-full border border-gold-4 bg-hex-black text-[10px] font-bold text-gold-1">{rerolls}</span>
        </button>
        </span>
      )}
      {dance}
    </div>
  );
}

/** Hexcore's ban suggestions: the champions that beat you most this season, then your ban list. */
function useBanSuggestions(session: ChampSelectSession, active: boolean): OrderSource<Suggestion> {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const banList = useAutomation((s) => s.banChampions);
  const [snap, setSnap] = useState<SeasonDetailsSnapshot | undefined>(() => (me?.puuid ? peekSeasonDetails(me.puuid) : undefined));
  useEffect(() => {
    if (!active || !me?.puuid) return;
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails({ puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, platformId: region?.region || "TR1" }, { signal: ctrl.signal, onUpdate: (s) => setSnap(s) });
    return () => ctrl.abort();
  }, [active, me?.puuid, me?.gameName, me?.tagLine, region?.region]);
  const items = useMemo(() => {
    const out: Suggestion[] = banThreats(snap?.details ?? [], [me?.puuid, snap?.opggPuuid], 3)
      .slice(0, 10)
      .map((x) => ({ championId: x.championId, note: t("Against it {wr} · {w}W {l}L", { wr: formatPercent(Math.round(x.winRate)), w: x.wins, l: x.games - x.wins }) }));
    for (const id of banList) if (!out.some((s) => s.championId === id)) out.push({ championId: id, note: t("Your ban list") });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap?.details, snap?.opggPuuid, me?.puuid, banList, session.gameId]);
  return { items, loading: active && !!snap?.loading, fromDisk: !!snap?.fromDisk };
}
