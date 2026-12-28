// Everything the Champion Select advisor knows, in one hook: the player's season matches (Client,
// OP.GG, U.GG), mastery, the draft, this patch's OP.GG data, and the ranked picks it gives. The
// live champion select calls it once and hands it to the three top picks, the enemy team panel
// and the full list, so they all show the same numbers.
import { useEffect, useMemo, useRef, useState } from "react";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { allActions, allyChampions, takenChampions } from "@/lib/champSelectLogic";
import {
  detectModeForSession,
  recommendChampions,
  type DraftIntel,
  type MasteryEntry,
  type PerformancePeriod,
  type RecommendModeFilter,
} from "@/lib/champRecommend";
import {
  fetchAllLaneMeta,
  fetchCounters,
  fetchSynergies,
  guessLanes,
  type CounterData,
  type LaneMetaEntry,
  type SynergyEntry,
} from "@/lib/draftMeta";
import { lcu } from "@/lib/lcu";
import { errorMessage } from "@/lib/format";
import { normalizeLane, type Lane } from "@/lib/laneMeta";
import { loadPlayerSeasonDetails, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import type { ChampSelectAction, ChampSelectSession, CurrentSummoner, RegionLocale } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";

export interface PickAdviceInput {
  session?: ChampSelectSession;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
  /** A made-up draft: the client has nothing to answer about it. */
  sample?: boolean;
  /** What the made-up draft does with a pick, and the champions it offers: nothing of it goes to the client. */
  sampleCalls?: { hover(action: ChampSelectAction, championId: number): Promise<unknown>; lock(action: ChampSelectAction, championId: number): Promise<unknown> };
  sampleOffer?: number[];
}

/** Modes where lanes, the patch tier lists and lane counters mean something. */
const RIFT_MODES = new Set<RecommendModeFilter>(["all", "solo", "flex", "ranked", "sr"]);

export function usePickAdvice({ session, queueId, gameMode, mapId, sample, sampleCalls, sampleOffer }: PickAdviceInput) {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: auth } = useLcuQuery<{ currentPlatformId?: string }>("/lol-rso-auth/v1/authorization");
  const { data: pickableLcu } = useLcuQuery<number[]>(session && !sample ? "/lol-champ-select/v1/pickable-champion-ids" : null, { enabled: !!session && !sample });
  // Modes that offer a few champions to choose from (the newer ARAM, Arena): the client still lists
  // every champion as pickable, but only these offers can actually be picked.
  const subsetMode = !!session?.allowSubsetChampionPicks && !sample;
  const { data: subsetLcu } = useLcuQuery<number[]>(subsetMode ? "/lol-lobby-team-builder/champ-select/v1/subset-champion-list" : null, {
    enabled: subsetMode,
    refetchOn: ["/lol-lobby-team-builder/champ-select/v1/subset-champion-list", "/lol-champ-select/v1/session"],
  });
  const offered = useMemo(() => (sample ? (sampleOffer ?? []) : (subsetLcu ?? [])).filter((id) => id > 0), [sample, sampleOffer, subsetLcu]);
  const { data: mastery } = useLcuQuery<MasteryEntry[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const { champions: ddChamps } = useDDragonChampions();

  const [snapshot, setSnapshot] = useState<SeasonDetailsSnapshot>({ details: [], sources: [], loading: false, scannedCount: 0 });
  /** The season loader has answered at least once. */
  const [seasonStarted, setSeasonStarted] = useState(false);
  const [hoveringId, setHoveringId] = useState<number | null>(null);
  const [lockingId, setLockingId] = useState<number | null>(null);
  const [period, setPeriod] = useSessionState<PerformancePeriod>("pickAdvisor.period", "season");

  const detectedMode = useMemo(() => detectModeForSession(queueId, gameMode, mapId), [queueId, gameMode, mapId]);
  const [modeFilter, setModeFilterState] = useState<RecommendModeFilter>(() => detectedMode);
  const userChangedModeRef = useRef(false);
  const lastSessionKeyRef = useRef("");
  const sessionKey = `${session ? (session.gameId ?? "live") : "prep"}:${queueId ?? ""}:${gameMode ?? ""}:${mapId ?? ""}`;
  useEffect(() => {
    if (lastSessionKeyRef.current !== sessionKey) {
      lastSessionKeyRef.current = sessionKey;
      userChangedModeRef.current = false;
      setModeFilterState(detectedMode);
      return;
    }
    if (!userChangedModeRef.current) setModeFilterState(detectedMode);
  }, [sessionKey, detectedMode]);
  const setModeFilter = (v: RecommendModeFilter) => {
    userChangedModeRef.current = true;
    setModeFilterState(v);
  };

  const assignedLane = useMemo(() => {
    if (!session) return null;
    return normalizeLane(session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.assignedPosition);
  }, [session]);

  // The lane starts from your assigned role.
  const [laneOverride, setLaneOverride] = useState<Lane | "all" | null>(null);
  const isRift = RIFT_MODES.has(modeFilter);
  const activeLane: Lane | null = !isRift ? null : laneOverride === "all" ? null : (laneOverride ?? assignedLane);

  const platformId = auth?.currentPlatformId || region?.region || "TR1";

  const triggerLoad = useRef<(force?: boolean) => void>(() => {});
  useEffect(() => {
    const puuid = me?.puuid;
    if (!puuid) return;
    let ctrl = new AbortController();
    const run = (force = false) => {
      ctrl.abort();
      ctrl = new AbortController();
      void loadPlayerSeasonDetails(
        { puuid, gameName: me.gameName, tagLine: me.tagLine, platformId },
        {
          force,
          onUpdate: (snap) => {
            if (ctrl.signal.aborted) return;
            setSnapshot(snap);
            setSeasonStarted(true);
          },
          signal: ctrl.signal,
        },
      )
        .catch(() => undefined)
        .finally(() => setSeasonStarted(true));
    };
    triggerLoad.current = run;
    run(false);
    return () => ctrl.abort();
  }, [me?.puuid, me?.gameName, me?.tagLine, platformId]);

  const ddById = useMemo(() => new Map((ddChamps ?? []).map((c) => [Number(c.key), c])), [ddChamps]);

  const pickableIds = useMemo(() => {
    if (session && (!sample || offered.length > 0)) return offered.length > 0 ? offered : (pickableLcu ?? []);
    return [...ddById.keys()];
  }, [session, sample, pickableLcu, offered, ddById]);

  const takenSet = useMemo(() => {
    if (session) return new Set([...takenChampions(allActions(session)), ...allyChampions(session)]);
    return new Set<number>();
  }, [session]);

  const { allies, allyIds, enemyIds, myChampionId } = useMemo(() => {
    if (session) {
      const local = session.myTeam.find((p) => p.cellId === session.localPlayerCellId);
      const allies = session.myTeam
        .filter((p) => p.cellId !== session.localPlayerCellId)
        .map((p) => ({ id: p.championId || p.championPickIntent || 0, lane: normalizeLane(p.assignedPosition) }))
        .filter((a) => a.id > 0);
      return {
        allies,
        allyIds: allies.map((a) => a.id),
        enemyIds: session.theirTeam.map((p) => p.championId).filter((id) => id > 0),
        myChampionId: local ? local.championId || local.championPickIntent || 0 : 0,
      };
    }
    return { allies: [], allyIds: [], enemyIds: [], myChampionId: 0 };
  }, [session]);

  // This patch's data from OP.GG: the lane tier lists once, then counters for each enemy pick and
  // synergies for each ally as they appear. Each piece arrives on its own; nothing waits for it.
  const [allMeta, setAllMeta] = useState<Map<Lane, Map<number, LaneMetaEntry>> | null>(null);
  const [counters, setCounters] = useState<Map<number, CounterData>>(new Map());
  const [synergies, setSynergies] = useState<Map<string, SynergyEntry[]>>(new Map());
  const [intelLoading, setIntelLoading] = useState(0);
  useEffect(() => {
    if (!isRift || allMeta) return;
    let alive = true;
    setIntelLoading((n) => n + 1);
    void fetchAllLaneMeta()
      .then((m) => alive && m.size > 0 && setAllMeta(m))
      .finally(() => setIntelLoading((n) => n - 1));
    return () => {
      alive = false;
    };
  }, [isRift, allMeta]);

  const enemyLanes = useMemo(() => (allMeta && isRift ? guessLanes(enemyIds, allMeta) : new Map<number, Lane | null>()), [allMeta, isRift, enemyIds]);
  const allyLanes = useMemo(() => {
    const out = new Map<number, Lane | null>();
    const unknown = allies.filter((a) => !a.lane).map((a) => a.id);
    for (const a of allies) if (a.lane) out.set(a.id, a.lane);
    if (unknown.length && allMeta) {
      const taken = [...allies.map((a) => a.lane).filter((l): l is Lane => !!l), ...(activeLane ? [activeLane] : [])];
      for (const [id, lane] of guessLanes(unknown, allMeta, taken)) out.set(id, lane);
    }
    return out;
  }, [allies, allMeta, activeLane]);

  const enemyKey = [...enemyLanes].map(([id, l]) => `${id}:${l}`).join(",");
  useEffect(() => {
    if (!isRift) return;
    let alive = true;
    for (const [eid, lane] of enemyLanes) {
      if (!lane) continue;
      setIntelLoading((n) => n + 1);
      void fetchCounters(eid, lane)
        .then((c) => alive && setCounters((cur) => (cur.get(eid) === c ? cur : new Map(cur).set(eid, c))))
        .catch(() => undefined)
        .finally(() => setIntelLoading((n) => n - 1));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRift, enemyKey]);

  const allyKey = `${activeLane}|${[...allyLanes].map(([id, l]) => `${id}:${l}`).join(",")}`;
  useEffect(() => {
    if (!isRift || !activeLane) return;
    let alive = true;
    for (const [aid, lane] of allyLanes) {
      if (!lane || lane === activeLane) continue;
      const key = `${aid}:${lane}:${activeLane}`;
      setIntelLoading((n) => n + 1);
      void fetchSynergies(aid, lane, activeLane)
        .then((s) => alive && setSynergies((cur) => (cur.get(key) === s ? cur : new Map(cur).set(key, s))))
        .catch(() => undefined)
        .finally(() => setIntelLoading((n) => n - 1));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRift, allyKey]);

  const intel = useMemo<DraftIntel | undefined>(() => {
    if (!isRift) return undefined;
    const syn = new Map<number, SynergyEntry[]>();
    if (activeLane) {
      for (const [aid, lane] of allyLanes) {
        const list = lane ? synergies.get(`${aid}:${lane}:${activeLane}`) : undefined;
        if (list) syn.set(aid, list);
      }
    }
    const cnt = new Map<number, CounterData>();
    for (const eid of enemyIds) {
      const c = counters.get(eid);
      if (c) cnt.set(eid, c);
    }
    return {
      laneMeta: activeLane ? allMeta?.get(activeLane) : undefined,
      enemyLanes,
      counters: cnt,
      synergies: syn,
    };
  }, [isRift, activeLane, allyLanes, synergies, enemyIds, counters, enemyLanes, allMeta]);

  const analysis = useMemo(() => {
    if (!pickableIds.length || !ddById.size || !me?.puuid) return null;
    return recommendChampions({
      pickableIds,
      takenIds: takenSet,
      allyIds,
      enemyIds,
      mastery: mastery ?? [],
      seasonDetails: snapshot.details,
      myPuuid: me.puuid,
      myOpggPuuid: snapshot.opggPuuid,
      myGameName: me.gameName,
      myTagLine: me.tagLine,
      myChampionId,
      ddById,
      lane: activeLane,
      modeFilter,
      periodFocus: period,
      intel,
    });
  }, [pickableIds, ddById, me?.puuid, me?.gameName, me?.tagLine, takenSet, allyIds, enemyIds, mastery, snapshot.details, snapshot.opggPuuid, myChampionId, activeLane, modeFilter, period, intel]);

  const myPickAction = useMemo(
    () => (session ? allActions(session).find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && !a.completed) : undefined),
    [session],
  );
  // As in the client: until your pick is made you can show a champion at any time but your own ban.
  const banning = useMemo(() => !!session && allActions(session).some((a) => a.actorCellId === session.localPlayerCellId && a.type === "ban" && a.isInProgress && !a.completed), [session]);
  const canHover = !!myPickAction && !banning && (session?.timer?.phase === "PLANNING" || session?.timer?.phase === "BAN_PICK");
  const canLock = !!myPickAction && myPickAction.isInProgress && !myPickAction.completed;
  const activeHoveredId = myPickAction?.championId || myChampionId || 0;

  async function selectOrHover(championId: number) {
    if (!myPickAction || !canHover || hoveringId !== null || lockingId !== null) return;
    setHoveringId(championId);
    try {
      if (sample) await sampleCalls?.hover(myPickAction, championId);
      else await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, { championId });
    } catch (e) {
      notify.error(t("Could not hover champion"), errorMessage(e));
    } finally {
      setHoveringId(null);
    }
  }

  async function lockIn(championId: number) {
    if (!myPickAction || !canLock || hoveringId !== null || lockingId !== null) return;
    setLockingId(championId);
    try {
      if (sample) {
        await sampleCalls?.lock(myPickAction, championId);
        return;
      }
      if (myPickAction.championId !== championId) {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, { championId });
      }
      try {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, { championId, completed: true });
      } catch {
        await lcu.post(`/lol-champ-select/v1/session/actions/${myPickAction.id}/complete`);
      }
    } catch (e) {
      notify.error(t("Could not lock in champion"), errorMessage(e));
    } finally {
      setLockingId(null);
    }
  }

  const canActOnPick = (id: number) => {
    if (takenSet.has(id)) return false;
    return !!myPickAction;
  };

  return {
    analysis,
    snapshot,
    period,
    setPeriod,
    modeFilter,
    setModeFilter,
    isRift,
    activeLane,
    assignedLane,
    setLaneOverride,
    ddById,
    offered,
    enemyIds,
    enemyLanes,
    allMeta,
    counters,
    hasPatchData: !!allMeta,
    intelLoading: intelLoading > 0,
    /** Anything the suggestions are made of is still on its way. */
    dataLoading: !!me?.puuid && (!seasonStarted || snapshot.loading || intelLoading > 0),
    myPickAction,
    canHover,
    canLock,
    activeHoveredId,
    hoveringId,
    lockingId,
    selectOrHover,
    lockIn,
    canActOnPick,
    refresh: (force = true) => triggerLoad.current(force),
  };
}

export type PickAdvice = ReturnType<typeof usePickAdvice>;
