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
import type { ChampSelectSession, CurrentSummoner, RegionLocale } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";

export interface DraftPrepConfig {
  enemyIds: number[];
  allyIds: number[];
  myChampionId: number;
  lane: Lane | null;
  queueId?: number;
  gameMode?: string;
  onPickChampion?: (id: number) => void;
}

export interface PickAdviceInput {
  session?: ChampSelectSession;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
  draftPrep?: DraftPrepConfig;
}

/** Modes where lanes, the patch tier lists and lane counters mean something. */
const RIFT_MODES = new Set<RecommendModeFilter>(["all", "solo", "flex", "ranked", "sr"]);

export function usePickAdvice({ session, queueId, gameMode, mapId, draftPrep }: PickAdviceInput) {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: auth } = useLcuQuery<{ currentPlatformId?: string }>("/lol-rso-auth/v1/authorization");
  const { data: pickableLcu } = useLcuQuery<number[]>(session ? "/lol-champ-select/v1/pickable-champion-ids" : null, { enabled: !!session });
  // Modes that offer a few champions to choose from (the newer ARAM, Arena): the client still lists
  // every champion as pickable, but only these offers can actually be picked.
  const subsetMode = !!session?.allowSubsetChampionPicks;
  const { data: subsetLcu } = useLcuQuery<number[]>(subsetMode ? "/lol-lobby-team-builder/champ-select/v1/subset-champion-list" : null, {
    enabled: subsetMode,
    refetchOn: ["/lol-lobby-team-builder/champ-select/v1/subset-champion-list", "/lol-champ-select/v1/session"],
  });
  const offered = useMemo(() => (subsetLcu ?? []).filter((id) => id > 0), [subsetLcu]);
  const { data: mastery } = useLcuQuery<MasteryEntry[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const { champions: ddChamps } = useDDragonChampions();

  const [snapshot, setSnapshot] = useState<SeasonDetailsSnapshot>({ details: [], sources: [], loading: false, scannedCount: 0 });
  /** The season loader has answered at least once. */
  const [seasonStarted, setSeasonStarted] = useState(false);
  const [hoveringId, setHoveringId] = useState<number | null>(null);
  const [lockingId, setLockingId] = useState<number | null>(null);
  const [period, setPeriod] = useSessionState<PerformancePeriod>("pickAdvisor.period", "season");

  const effectiveQueueId = queueId ?? draftPrep?.queueId;
  const effectiveGameMode = gameMode ?? draftPrep?.gameMode;
  const detectedMode = useMemo(() => detectModeForSession(effectiveQueueId, effectiveGameMode, mapId), [effectiveQueueId, effectiveGameMode, mapId]);
  const [modeFilter, setModeFilterState] = useState<RecommendModeFilter>(() => detectedMode);
  const userChangedModeRef = useRef(false);
  const lastSessionKeyRef = useRef("");
  const sessionKey = `${session ? (session.gameId ?? "live") : "prep"}:${effectiveQueueId ?? ""}:${effectiveGameMode ?? ""}:${mapId ?? ""}`;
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
    if (draftPrep) return draftPrep.lane;
    if (!session) return null;
    return normalizeLane(session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.assignedPosition);
  }, [draftPrep, session]);

  // In draft prep the lane you choose is kept for the session; in a live draft it starts from your assigned role.
  const [prepLane, setPrepLane] = useSessionState<Lane | "all" | null>("pickAdvisor.prepLane", null);
  const [liveLane, setLiveLane] = useState<Lane | "all" | null>(null);
  const laneOverride = draftPrep ? prepLane : liveLane;
  const setLaneOverride = draftPrep ? setPrepLane : setLiveLane;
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
    if (session) return offered.length > 0 ? offered : (pickableLcu ?? []);
    return [...ddById.keys()];
  }, [session, pickableLcu, offered, ddById]);

  const takenSet = useMemo(() => {
    if (session) return new Set([...takenChampions(allActions(session)), ...allyChampions(session)]);
    if (draftPrep) return new Set([...draftPrep.enemyIds, ...draftPrep.allyIds].filter((id) => id > 0));
    return new Set<number>();
  }, [session, draftPrep]);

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
    const ids = (draftPrep?.allyIds ?? []).filter((id) => id > 0);
    return {
      allies: ids.map((id) => ({ id, lane: null as Lane | null })),
      allyIds: ids,
      enemyIds: (draftPrep?.enemyIds ?? []).filter((id) => id > 0),
      myChampionId: draftPrep?.myChampionId ?? 0,
    };
  }, [session, draftPrep]);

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
  // LCU only allows hovering during PLANNING or when your own pick action is actively in progress.
  const canHover = !!myPickAction && (session?.timer?.phase === "PLANNING" || myPickAction.isInProgress);
  const canLock = !!myPickAction && myPickAction.isInProgress && !myPickAction.completed;
  const activeHoveredId = myPickAction?.championId || myChampionId || 0;

  async function selectOrHover(championId: number) {
    if (draftPrep?.onPickChampion) {
      draftPrep.onPickChampion(championId);
      return;
    }
    if (!myPickAction || !canHover || hoveringId !== null || lockingId !== null) return;
    setHoveringId(championId);
    try {
      await lcu.patch(`/lol-champ-select/v1/session/actions/${myPickAction.id}`, { championId });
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
    if (draftPrep?.onPickChampion) return true;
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
    hasPatchData: !!allMeta,
    intelLoading: intelLoading > 0,
    /** Anything the suggestions are made of is still on its way. */
    dataLoading: !!me?.puuid && (!seasonStarted || snapshot.loading || intelLoading > 0),
    isPrep: !!draftPrep?.onPickChampion,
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
