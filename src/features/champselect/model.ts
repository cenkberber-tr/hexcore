// The full-window champion select's data: what the screen shows, read from a session, and the
// calls it makes (hover, lock in, spells, skin, bench). The live screen sends them to the
// client; the dev app's sample session (useSampleChampSelect) plays a draft locally, so the
// ban and planning phases can be worked on without a real draft.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { create } from "zustand";
import { allActions } from "@/lib/champSelectLogic";
import { lcu } from "@/lib/lcu";
import { tk } from "@/i18n";
import type { ChampSelectAction, ChampSelectPlayer, ChampSelectSession } from "@/lib/types";

/** What the screen can ask for; the live version calls the client, the sample one changes its state. */
export interface ChampSelectCalls {
  /** Hover a champion for a ban or pick (in planning: declare the pick intent). */
  hover(action: ChampSelectAction, championId: number): Promise<unknown>;
  lock(action: ChampSelectAction, championId: number): Promise<unknown>;
  selection(patch: { spell1Id?: number; spell2Id?: number; selectedSkinId?: number }): Promise<unknown>;
  skin(skinId: number): Promise<unknown>;
  swapBench(championId: number): Promise<unknown>;
  reroll(): Promise<unknown>;
}

async function confirmSelectedSkin(skinId: number) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session");
    const mine = current.myTeam.find((p) => p.cellId === current.localPlayerCellId);
    if (mine?.selectedSkinId === skinId) return;
    await new Promise((resolve) => window.setTimeout(resolve, 150));
  }
  throw new Error("The League client did not confirm the selected skin.");
}

export const liveCalls: ChampSelectCalls = {
  hover: (a, id) => lcu.patch(`/lol-champ-select/v1/session/actions/${a.id}`, { championId: id }),
  // One call, as the client makes it: the champion and the lock together. Only if the client
  // refuses that does it go the long way (select, then complete).
  async lock(a, id) {
    try {
      await lcu.patch(`/lol-champ-select/v1/session/actions/${a.id}`, { championId: id, completed: true });
    } catch {
      if (a.championId !== id) await lcu.patch(`/lol-champ-select/v1/session/actions/${a.id}`, { championId: id });
      await lcu.post(`/lol-champ-select/v1/session/actions/${a.id}/complete`);
    }
  },
  selection: (patch) => lcu.patch("/lol-champ-select/v1/session/my-selection", patch),
  async skin(skinId) {
    const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session");
    const action = session.actions?.flat().find((a) => a.actorCellId === session.localPlayerCellId && a.type === "pick" && a.isInProgress && !a.completed);
    if (action) {
      try {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${action.id}`, { selectedSkinId: skinId });
        await confirmSelectedSkin(skinId);
        return;
      } catch {
        // Once the pick action closes, my-selection is the client's fallback.
      }
    }
    await lcu.patch("/lol-champ-select/v1/session/my-selection", { selectedSkinId: skinId });
    await confirmSelectedSkin(skinId);
  },
  swapBench: (id) => lcu.post(`/lol-champ-select/v1/session/bench/swap/${id}`),
  reroll: () => lcu.post("/lol-champ-select/v1/session/my-selection/reroll"),
};

/** The enemy's bans are shown one after another, this far apart (the client's own step). */
export const BAN_STEP_MS = 650;

/** One ban of a team: 0 until a champion is on it. */
export interface BanSlot {
  id: number;
  championId: number;
  completed: boolean;
}

export type Turn = "ban" | "pick" | "intent" | null;

/** Everything the screen derives from a session, in one place. */
export function useDraftView(session: ChampSelectSession) {
  return useMemo(() => {
    const actions = allActions(session);
    const phase = session.timer?.phase ?? "";
    const planning = phase === "PLANNING";
    const local = session.localPlayerCellId;
    const me = session.myTeam.find((p) => p.cellId === local);
    const acting = new Map<number, "ban" | "pick">();
    if (!planning) {
      for (const a of actions) if (a.isInProgress && !a.completed && (a.type === "ban" || a.type === "pick")) acting.set(a.actorCellId, a.type);
    }
    const myBan = actions.find((a) => a.actorCellId === local && a.type === "ban" && a.isInProgress && !a.completed);
    const myPick = actions.find((a) => a.actorCellId === local && a.type === "pick" && !a.completed);
    const turn: Turn = planning ? (myPick ? "intent" : null) : myBan ? "ban" : myPick?.isInProgress ? "pick" : null;
    // As in the client: whenever you aren't banning or picking and your pick is still to come, you
    // can show (or change) the champion you want, also while the others are banning.
    const intending = !!myPick && !myPick.isInProgress && !myBan && (planning || phase === "BAN_PICK");
    const myCells = new Set(session.myTeam.map((p) => p.cellId));
    const banned = actions.filter((a) => a.type === "ban" && a.completed && a.championId > 0);
    const allyBans = session.bans?.myTeamBans?.length ? session.bans.myTeamBans : banned.filter((a) => myCells.has(a.actorCellId)).map((a) => a.championId);
    const enemyBans = session.bans?.theirTeamBans?.length ? session.bans.theirTeamBans : banned.filter((a) => !myCells.has(a.actorCellId)).map((a) => a.championId);
    // Champions no one may pick or ban now: banned, or locked by anyone.
    const taken = new Set<number>([...allyBans, ...enemyBans]);
    for (const a of actions) if (a.type === "pick" && a.completed && a.championId > 0) taken.add(a.championId);
    for (const p of [...session.myTeam, ...session.theirTeam]) if (p.championId > 0 && p.cellId !== local) taken.add(p.championId);
    // Teammates' hovers and intents: the client won't let you take them.
    const allyIntents = new Set<number>();
    for (const p of session.myTeam) if (p.cellId !== local && (p.championPickIntent ?? 0) > 0) allyIntents.add(p.championPickIntent!);
    const firstPick = actions.find((a) => a.type === "pick");
    const firstPickMine = firstPick ? myCells.has(firstPick.actorCellId) : null;
    const hasBans = actions.some((a) => a.type === "ban") || (session.bans?.numBans ?? 0) > 0;
    const locked = !!me && me.championId > 0 && !myPick;
    // The set of actions open now, and whether it is everyone's at once (ranked bans).
    const current = session.actions?.find((set) => set.some((a) => a.isInProgress && !a.completed && (a.type === "ban" || a.type === "pick"))) ?? [];
    const allAct = current.length > 0 && current.length === session.myTeam.length + session.theirTeam.length;
    // Bans made at once, and the client's own pause after them while the enemy's are shown.
    const bansOpen = !planning && current.filter((a) => a.type === "ban").length > 1;
    const bansRevealed = actions.some((a) => a.type === "ten_bans_reveal" && a.isInProgress && !a.completed);
    const slotsOf = (mine: boolean, known: number[]): BanSlot[] => {
      const bans = actions.filter((a) => a.type === "ban" && myCells.has(a.actorCellId) === mine);
      if (bans.length) return bans.map((a) => ({ id: a.id, championId: Math.max(0, a.championId), completed: a.completed }));
      return known.map((championId, i) => ({ id: -1 - i, championId, completed: true }));
    };
    const allyBanSlots = slotsOf(true, allyBans);
    const enemyBanSlots = slotsOf(false, enemyBans);
    const simultaneousBans = !!session.actions?.some((set) => set.filter((a) => a.type === "ban").length > 1);
    return { intending, allAct, bansOpen, bansRevealed, allyBanSlots, enemyBanSlots, simultaneousBans, actions, phase, planning, me, acting, myBan, myPick, turn, allyBans, enemyBans, taken, allyIntents, firstPickMine, hasBans, locked };
  }, [session]);
}
export type DraftView = ReturnType<typeof useDraftView>;

/**
 * The row the team's one clock stands at (a half between two players), or null for none. As in the
 * client: where everyone acts at once only you have a clock, until you are done; otherwise it
 * stands in the middle of the team's players acting now. While planning, it is at your row.
 */
export function clockRow(cells: number[], local: number, v: Pick<DraftView, "turn" | "acting" | "allAct">): number | null {
  const mine = cells.indexOf(local);
  if (v.turn === "intent") return mine >= 0 ? mine : null;
  if (v.allAct) return mine >= 0 && v.turn ? mine : null;
  const rows = cells.flatMap((c, i) => (v.acting.has(c) ? [i] : []));
  return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : null;
}

/** The client's phase line over the timer. */
export function phaseMessage(v: DraftView, session: ChampSelectSession, nameOf: (p: ChampSelectPlayer) => string): { text: string; vars?: Record<string, string>; mine: boolean } {
  if (v.phase === "FINALIZATION") return { text: tk("Prepare your loadout!"), mine: true };
  if (v.phase === "GAME_STARTING") return { text: tk("Prepare for battle!"), mine: true };
  if (v.turn === "ban") return { text: tk("Ban a champion!"), mine: true };
  if (v.turn === "pick" || v.turn === "intent") return { text: tk("Pick your champion!"), mine: true };
  const other = [...v.acting.entries()][0];
  // Everyone else banning at once is nobody's turn in particular.
  if (other && !(v.bansOpen && v.acting.size > 1)) {
    const ally = session.myTeam.find((p) => p.cellId === other[0]);
    if (!ally) return { text: tk("Enemy team is picking..."), mine: false };
    return { text: other[1] === "ban" ? tk("{name} is banning") : tk("{name} is picking"), vars: { name: nameOf(ally) }, mine: false };
  }
  return { text: tk("Waiting for other players"), mine: false };
}

/**
 * Time left in the phase at `now`, as the client counts it: what was left when the timer was made,
 * less the time since (both by this computer's clock). A timer without that moment, or one that
 * makes no sense against our clock, counts from when it arrived.
 */
export function phaseTimeLeft(timer: ChampSelectSession["timer"], now: number, arrived: number): number {
  const left = timer?.adjustedTimeLeftInPhase ?? 0;
  const made = timer?.internalNowInEpochMs;
  const sane = !!made && made <= arrived + 1000 && arrived - made <= Math.max(timer?.totalTimeInPhase ?? 0, left) + 1000;
  return Math.max(0, left - (now - (sane ? made : arrived)));
}

/** Whole seconds shown: rounded down, as in the client ("10" while 10.0 to 10.9 s are left). */
export const shownSeconds = (ms: number) => Math.floor(ms / 1000);

/** What the draft's clock shows: whole seconds left (null without a timer) and how far through the phase it is (0..1). */
export interface ClockState {
  left: number | null;
  done: number;
}
/** The one clock of the draft. Only what shows it redraws as it runs (useClockValue), not the whole screen. */
export interface DraftClock {
  get(): ClockState;
  subscribe(fn: () => void): () => void;
}

export function useDraftClock(timer: ChampSelectSession["timer"]): DraftClock {
  const [clock] = useState(() => {
    let state: ClockState = { left: null, done: 0 };
    const fns = new Set<() => void>();
    return {
      get: () => state,
      subscribe(fn: () => void) {
        fns.add(fn);
        return () => void fns.delete(fn);
      },
      set(next: ClockState) {
        if (next.left === state.left && next.done === state.done) return;
        state = next;
        fns.forEach((fn) => fn());
      },
    };
  });
  const arrival = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const key = `${timer?.phase}:${timer?.internalNowInEpochMs}:${timer?.adjustedTimeLeftInPhase}:${timer?.totalTimeInPhase}`;
  if (arrival.current.key !== key) arrival.current = { key, at: Date.now() };
  const timerRef = useRef(timer);
  timerRef.current = timer;
  // Before the paint: a new phase never shows the last one's number for a frame.
  useLayoutEffect(() => {
    // Every quarter second for the bar, and right when the number changes.
    let id = 0;
    const tick = () => {
      const total = timerRef.current?.totalTimeInPhase ?? 0;
      if (!timerRef.current || total <= 0) return clock.set({ left: null, done: 0 });
      const ms = phaseTimeLeft(timerRef.current, Date.now(), arrival.current.at);
      clock.set({ left: shownSeconds(ms), done: Math.min(1, 1 - ms / total) });
      id = window.setTimeout(tick, ms > 0 ? Math.min(250, (ms % 1000) + 2) : 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [key, clock]);
  return clock;
}

/** Part of the clock; the caller redraws only when that part changes. */
export function useClockValue<T extends string | number | boolean | null>(clock: DraftClock, of: (s: ClockState) => T): T {
  return useSyncExternalStore(clock.subscribe, () => of(clock.get()));
}

/**
 * The tick for the number now shown, by the client's rules: the last 5 s of planning, the last
 * 10 s of finalization, and the last 10 s of your own ban or pick (a softer one for the last 5 s
 * where you pick from a few champions).
 */
export function tickSound(left: number, phase: string, turn: Turn, fewChampions: boolean): "tick" | "tickSmall" | null {
  if ((phase === "PLANNING" && left <= 5) || (phase === "FINALIZATION" && left <= 10)) return "tickSmall";
  if (phase !== "BAN_PICK") return null;
  if (fewChampions) return left <= 5 ? "tickSmall" : null;
  return left <= 10 && (turn === "ban" || turn === "pick") ? "tick" : null;
}

// ---------------------------------------------------------------------------
// The dev app's sample draft.

interface SampleStore {
  on: boolean;
  /** "draft": a ranked draft; "mayhem": ARAM: Mayhem's champion cards and bench. */
  mode: "draft" | "mayhem";
  start(mode?: "draft" | "mayhem"): void;
  stop(): void;
}
/** Whether the dev app is showing a sample champion select (opened from the Champion Select page). */
export const useSampleChampSelect = create<SampleStore>((set) => ({
  on: false,
  mode: "draft",
  start: (mode = "draft") => set({ on: true, mode }),
  stop: () => set({ on: false }),
}));

const SAMPLE_ALLIES = [
  { pos: "top", champ: 0 },
  { pos: "jungle", champ: 64 },
  { pos: "middle", champ: 0 },
  { pos: "bottom", champ: 0 },
  { pos: "utility", champ: 0 },
];
const SAMPLE_ENEMIES = [24, 11, 61, 222, 412];
const SAMPLE_ALLY_PICKS = [266, 64, 0, 51, 117];
const SAMPLE_ENEMY_BANS = [157, 238, 777, 350, 141];
/** By cell; yours is the one you ban. */
const SAMPLE_ALLY_BANS = [84, 555, 0, 119, 53];
const STAGE_MS: Record<string, number> = { PLANNING: 30_000, BAN: 30_000, REVEAL: 6400, PICK: 30_000, FINALIZATION: 60_000 };

type Stage = "PLANNING" | "BAN" | "REVEAL" | "PICK" | "FINALIZATION";

function sampleSession(stage: Stage, mine: { intent: number; ban: number; banDone: boolean; pick: number; pickDone: boolean; spells: [number, number]; skin: number }, since: number): ChampSelectSession {
  const local = 2;
  const afterBans = stage === "PICK" || stage === "FINALIZATION";
  const myTeam: ChampSelectPlayer[] = SAMPLE_ALLIES.map((a, i) => ({
    cellId: i,
    championId: i === local ? (mine.pickDone ? mine.pick : stage === "PICK" ? mine.pick : 0) : afterBans && i !== 4 ? SAMPLE_ALLY_PICKS[i]! : 0,
    championPickIntent: i === local ? mine.intent : SAMPLE_ALLY_PICKS[i] || 0,
    assignedPosition: a.pos,
    spell1Id: i === local ? mine.spells[0] : 4,
    spell2Id: i === local ? mine.spells[1] : i === 1 ? 11 : 14,
    selectedSkinId: i === local ? mine.skin : 0,
    gameName: i === local ? "Hexcore" : "",
    tagLine: i === local ? "DEV" : "",
    team: 1,
  }));
  const theirTeam: ChampSelectPlayer[] = SAMPLE_ENEMIES.map((c, i) => ({ cellId: 5 + i, championId: afterBans && i < 4 ? c : 0, assignedPosition: "", team: 2 }));
  const ban = (cell: number, champ: number, done: boolean, prog: boolean, id: number): ChampSelectAction => ({ id, actorCellId: cell, championId: champ, type: "ban", completed: done, isInProgress: prog });
  const bansDone = afterBans || stage === "REVEAL";
  const banRound: ChampSelectAction[] = [
    ...SAMPLE_ALLY_BANS.map((c, i) =>
      i === local ? ban(i, mine.ban, mine.banDone, stage === "BAN" && !mine.banDone, 10 + i) : ban(i, stage === "PLANNING" ? 0 : c, bansDone, stage === "BAN", 10 + i),
    ),
    ...SAMPLE_ENEMY_BANS.map((c, i) => ban(5 + i, bansDone ? c : 0, bansDone, stage === "BAN", 15 + i)),
  ];
  const reveal: ChampSelectAction[] = [{ id: 40, actorCellId: -1, championId: 0, type: "ten_bans_reveal", completed: afterBans, isInProgress: stage === "REVEAL" }];
  const pickRound: ChampSelectAction[] = [0, 1, local, 3, 4].map((cell, i) => ({
    id: 20 + i,
    actorCellId: cell,
    championId: cell === local ? mine.pick : afterBans && cell !== 4 ? SAMPLE_ALLY_PICKS[cell]! : 0,
    type: "pick",
    completed: cell === local ? mine.pickDone : afterBans && cell !== 4,
    isInProgress: cell === local ? stage === "PICK" && !mine.pickDone : cell === 4 && stage === "PICK" && mine.pickDone,
  }));
  return {
    localPlayerCellId: local,
    myTeam,
    theirTeam,
    actions: [banRound, reveal, pickRound],
    bans: { myTeamBans: bansDone ? SAMPLE_ALLY_BANS.map((c, i) => (i === local ? mine.ban : c)).filter((x) => x > 0) : [], theirTeamBans: bansDone ? SAMPLE_ENEMY_BANS : [], numBans: 10 },
    timer: { phase: stage === "BAN" || stage === "REVEAL" || stage === "PICK" ? "BAN_PICK" : stage, adjustedTimeLeftInPhase: STAGE_MS[stage]!, internalNowInEpochMs: since, totalTimeInPhase: STAGE_MS[stage] },
    isCustomGame: false,
    showQuitButton: false,
    benchEnabled: false,
    queueId: 420,
  };
}

/** The sample draft: planning, your ban, your pick, then the loadout; each phase restarts its timer when it runs out. */
export function useSampleDraft(): { session: ChampSelectSession; calls: ChampSelectCalls } {
  const [stage, setStage] = useState<Stage>("PLANNING");
  const [since, setSince] = useState(() => Date.now());
  const [mine, setMine] = useState({ intent: 0, ban: 0, banDone: false, pick: 0, pickDone: false, spells: [4, 14] as [number, number], skin: 0 });
  const go = (s: Stage) => {
    setStage(s);
    setSince(Date.now());
  };
  // Planning and the bans' reveal end by themselves, as in the client; the other phases wait for you.
  useEffect(() => {
    const id = window.setTimeout(() => (stage === "PLANNING" ? go("BAN") : stage === "REVEAL" ? go("PICK") : setSince(Date.now())), Math.max(0, STAGE_MS[stage]! - (Date.now() - since)));
    return () => window.clearTimeout(id);
  }, [stage, since]);
  // After your ban the others take a moment.
  useEffect(() => {
    if (stage !== "BAN" || !mine.banDone) return;
    const id = window.setTimeout(() => go("REVEAL"), 4000);
    return () => window.clearTimeout(id);
  }, [stage, mine.banDone]);
  const session = useMemo(() => sampleSession(stage, mine, since), [stage, mine, since]);
  const calls: ChampSelectCalls = {
    async hover(a, id) {
      if (stage === "PLANNING") setMine((m) => ({ ...m, intent: id, pick: id }));
      else if (a.type === "ban") setMine((m) => ({ ...m, ban: id }));
      else setMine((m) => ({ ...m, pick: id, intent: stage === "PICK" ? m.intent : id }));
    },
    async lock(a, id) {
      if (a.type === "ban") {
        setMine((m) => ({ ...m, ban: id, banDone: true }));
      } else {
        setMine((m) => ({ ...m, pick: id, pickDone: true, skin: id * 1000 }));
        go("FINALIZATION");
      }
    },
    async selection(p) {
      setMine((m) => ({ ...m, spells: [p.spell1Id ?? m.spells[0], p.spell2Id ?? m.spells[1]], skin: p.selectedSkinId ?? m.skin }));
    },
    async skin(skinId) {
      setMine((m) => ({ ...m, skin: skinId }));
    },
    async swapBench() {},
    async reroll() {},
  };
  return { session, calls };
}

// ---------------------------------------------------------------------------
// The dev app's sample ARAM: Mayhem: three champion cards (the third from a Blessing), then the
// bench and your loadout once one is chosen.

const MAYHEM_TEAM = [55, 0, 99, 236, 89];
const MAYHEM_ENEMIES = [86, 25, 22, 54, 63];
export const MAYHEM_CARDS = [157, 103, 222];
const MAYHEM_BENCH = [7, 91, 498, 145];

export function useSampleMayhem(): { session: ChampSelectSession; calls: ChampSelectCalls } {
  const [since, setSince] = useState(() => Date.now());
  const [mine, setMine] = useState({ pick: 0, done: false, spells: [32, 4] as [number, number], skin: 0, bench: MAYHEM_BENCH });
  const stage = mine.done ? "FINALIZATION" : "BAN_PICK";
  useEffect(() => {
    const id = window.setTimeout(() => setSince(Date.now()), Math.max(0, 30_000 - (Date.now() - since)));
    return () => window.clearTimeout(id);
  }, [since]);
  const session = useMemo<ChampSelectSession>(() => {
    const local = 1;
    const myTeam: ChampSelectPlayer[] = MAYHEM_TEAM.map((c, i) => ({
      cellId: i,
      championId: i === local ? (mine.done ? mine.pick : 0) : c,
      assignedPosition: "",
      spell1Id: i === local ? mine.spells[0] : 32,
      spell2Id: i === local ? mine.spells[1] : 4,
      selectedSkinId: i === local ? mine.skin : 0,
      gameName: i === local ? "Hexcore" : "",
      tagLine: i === local ? "DEV" : "",
      team: 1,
    }));
    const theirTeam: ChampSelectPlayer[] = MAYHEM_ENEMIES.map((c, i) => ({ cellId: 5 + i, championId: c, assignedPosition: "", team: 2 }));
    return {
      localPlayerCellId: local,
      myTeam,
      theirTeam,
      actions: [[{ id: 1, actorCellId: local, championId: mine.pick, type: "pick", completed: mine.done, isInProgress: !mine.done }]],
      bans: { myTeamBans: [], theirTeamBans: [], numBans: 0 },
      timer: { phase: stage, adjustedTimeLeftInPhase: 30_000, internalNowInEpochMs: since, totalTimeInPhase: 30_000 },
      isCustomGame: false,
      showQuitButton: false,
      benchEnabled: true,
      benchChampions: mine.bench.map((championId) => ({ championId })),
      allowRerolling: false,
      allowSubsetChampionPicks: true,
      queueId: 2400,
    };
  }, [mine, since, stage]);
  const calls: ChampSelectCalls = {
    async hover(_a, id) {
      setMine((m) => ({ ...m, pick: id }));
    },
    async lock(_a, id) {
      setMine((m) => ({ ...m, pick: id, done: true, skin: id * 1000 }));
      setSince(Date.now());
    },
    async selection(p) {
      setMine((m) => ({ ...m, spells: [p.spell1Id ?? m.spells[0], p.spell2Id ?? m.spells[1]], skin: p.selectedSkinId ?? m.skin }));
    },
    async skin(skinId) {
      setMine((m) => ({ ...m, skin: skinId }));
    },
    async swapBench(id) {
      // Refused until your card is chosen and for three seconds after, to try the waiting card.
      if (!mine.done || Date.now() - since < 3000) throw new Error("Not yet");
      setMine((m) => ({ ...m, pick: id, skin: id * 1000, bench: [...m.bench.filter((b) => b !== id), m.pick] }));
    },
    async reroll() {},
  };
  return { session, calls };
}
