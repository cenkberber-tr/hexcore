// Pranks on friends (Hexcore Settings › Trolls). Each one is a small script over
// `Hands`, so the same script runs on the client, in practice (nothing is sent) and in the tests.
//
// The limits are part of the pranks, not of the UI: one friend at a time, so many messages or
// invites and no more, a rest before the same friend's turn comes again, and it ends the moment the
// friend writes that they have had enough. Strangers never feel any of it: the bench dance needs a
// team of friends. Everyone can use them, so the limits stay as they are.
import { choosePick, myOpenPick } from "./champSelectLogic";
import type { ChampSelectSession, Lobby } from "./types";
import { t, tk } from "@/i18n";

export const LIMITS = {
  /** Messages in one run, whatever the prank. */
  messages: 20,
  invites: 10,
  /** Apart from each other, in ms. */
  messageGap: 1100,
  inviteGap: 5000,
  /** The parrot listens this long. */
  parrotMs: 5 * 60_000,
  /** Before the same friend can be pranked again. */
  restMs: 2 * 60_000,
  danceRounds: 3,
  danceGap: 450,
  /** Left untouched at the end of champion select, so everyone gets the champion they want. */
  draftSpareMs: 12_000,
  hovers: 40,
  hoverGap: 700,
} as const;

export type TrollKind = "repeat" | "parrot" | "words" | "news" | "invites" | "bench" | "undecided";
/** Those done to one friend; the others happen in champion select. */
export const FRIEND_TROLLS = ["repeat", "parrot", "words", "news", "invites"] as const satisfies readonly TrollKind[];
export type FriendTroll = (typeof FRIEND_TROLLS)[number];

export interface Heard {
  id: string;
  body: string;
}

export interface Target {
  /** The chat id ("puuid@region.pvp.net"). */
  id: string;
  puuid: string;
  summonerId: number;
  name: string;
}

/** What a script can do. `on` turns false when it is stopped; `wait` resolves early then. */
export interface Hands {
  on: () => boolean;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  progress: (done: number, total: number) => void;
  say: (text: string) => Promise<void>;
  /** The friend's messages since the prank began, each told once. */
  heard: () => Promise<Heard[]>;
  phase: () => Promise<string>;
  lobby: () => Promise<Lobby | null>;
  openLobby: (queueId: number) => Promise<void>;
  leaveLobby: () => Promise<void>;
  invite: () => Promise<void>;
}

/** Ends a prank before its time, with what to say about it. */
export class TrollOver extends Error {}
/** The friend asked for it to end. */
export class HadEnough extends TrollOver {}

const ENOUGH = /^(du+r+(sana|artık)?|durdur|dursana|yete+r+|kes|bırak|sus|sto+p+|enough|quit)$/;
/** Whether a message asks for it to end: one of its words says so ("yeter artık", "DURRR"). */
export const isEnough = (text: string) =>
  text
    .toLocaleLowerCase("tr")
    .split(/[^\p{L}]+/u)
    .some((w) => ENOUGH.test(w));

/** "nE yApıyOrsuN": every other letter large. */
export function mocked(text: string): string {
  let up = true;
  return [...text]
    .map((c) => {
      if (!/\p{L}/u.test(c)) return c;
      up = !up;
      return up ? c.toLocaleUpperCase("tr") : c.toLocaleLowerCase("tr");
    })
    .join("");
}

/** A sentence in messages of a word each; a long one in as many as are allowed. */
export function inWords(text: string, most: number = LIMITS.messages): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const each = Math.max(1, Math.ceil(words.length / most));
  return Array.from({ length: Math.ceil(words.length / each) }, (_, i) => words.slice(i * each, (i + 1) * each).join(" "));
}

/** The big news that never comes. */
export const newsLines = (): string[] => [
  t("I have something very important to tell you"),
  t("are you ready?"),
  ...Array.from({ length: 10 }, (_, i) => String(10 - i)),
  t("I forgot"),
];

export const repeated = (text: string, times: number): string[] => Array.from({ length: Math.min(LIMITS.messages, Math.max(0, Math.floor(times))) }, () => text.trim());

/** How long until this friend may be pranked again, in ms. */
export const restLeft = (last: number | undefined, now: number) => (last === undefined || last > now ? 0 : Math.max(0, last + LIMITS.restMs - now));

/** Whether every teammate is a friend of yours, and known to be: a hidden name is a stranger. */
export function onlyFriends(session: ChampSelectSession, friends: ReadonlySet<string>): boolean {
  const others = session.myTeam.filter((p) => p.cellId !== session.localPlayerCellId);
  return others.length > 0 && others.every((p) => !!p.puuid && friends.has(p.puuid));
}

/* ------------------------------------------------------------------ */
/* To one friend                                                       */
/* ------------------------------------------------------------------ */

async function listen(h: Hands): Promise<Heard[]> {
  const got = await h.heard();
  if (got.some((m) => isEnough(m.body))) throw new HadEnough();
  return got;
}

/** Sends the lines one by one, listening before each. */
export async function sendLines(h: Hands, lines: string[], gap: number = LIMITS.messageGap): Promise<number> {
  const list = lines.filter((l) => l.trim()).slice(0, LIMITS.messages);
  let n = 0;
  h.progress(0, list.length);
  for (const line of list) {
    if (n) await h.wait(gap);
    if (!h.on()) break;
    await listen(h);
    if (!h.on()) break;
    await h.say(line);
    h.progress(++n, list.length);
  }
  return n;
}

/** Answers everything the friend writes with their own words. */
export async function parrot(h: Hands): Promise<number> {
  const until = h.now() + LIMITS.parrotMs;
  let n = 0;
  h.progress(0, LIMITS.messages);
  while (h.on() && n < LIMITS.messages && h.now() < until) {
    for (const m of await listen(h)) {
      if (!h.on() || n >= LIMITS.messages) break;
      if (!m.body.trim()) continue;
      await h.wait(LIMITS.messageGap);
      if (!h.on()) break;
      await h.say(mocked(m.body));
      h.progress(++n, LIMITS.messages);
    }
    await h.wait(1000);
  }
  return n;
}

const FALLBACK_QUEUE = 450;

/** A new lobby and an invite, again and again: the friend hears the invite each time. */
export async function inviteRain(h: Hands, target: Target, times: number): Promise<number> {
  const total = Math.min(LIMITS.invites, Math.max(1, Math.floor(times)));
  const first = await h.lobby();
  // Nobody else's lobby is closed for a joke.
  if (first && first.members.length > 1) throw new TrollOver(t("Someone else is in your lobby. Leave it first."));
  const queueId = first && !first.gameConfig.isCustom && first.gameConfig.queueId > 0 ? first.gameConfig.queueId : FALLBACK_QUEUE;
  let n = 0;
  h.progress(0, total);
  while (n < total) {
    if (n) await h.wait(LIMITS.inviteGap);
    if (!h.on()) break;
    await listen(h);
    const phase = await h.phase();
    if (phase !== "None" && phase !== "Lobby") throw new TrollOver(t("You are in the queue or a game."));
    const lobby = await h.lobby();
    if (lobby?.members.some((m) => m.summonerId === target.summonerId)) return n;
    if (lobby && lobby.members.length > 1) throw new TrollOver(t("Someone joined your lobby."));
    if (lobby) await h.leaveLobby();
    await h.openLobby(queueId);
    if (!h.on()) break;
    await h.invite();
    h.progress(++n, total);
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* In champion select                                                  */
/* ------------------------------------------------------------------ */

export interface DraftHands {
  on: () => boolean;
  wait: (ms: number) => Promise<void>;
  progress: (done: number, total: number) => void;
  /** The draft now, and the time left in its phase in ms; null once it is over. */
  draft: () => { session: ChampSelectSession; left: number } | null;
  swap: (championId: number) => Promise<unknown>;
  hover: (actionId: number, championId: number) => Promise<unknown>;
}

const mineIn = (s: ChampSelectSession) => s.myTeam.find((p) => p.cellId === s.localPlayerCellId)?.championId ?? 0;
const onBench = (s: ChampSelectSession, id: number) => !!s.benchChampions?.some((b) => b.championId === id);
/** Tries for one card before the next is tried. */
const TRIES = 8;

/**
 * Takes every champion of the bench in turn, over and over, and ends on the one it began with (or
 * `keep`), with time left for the others.
 */
export async function benchDance(h: DraftHands, keep?: number): Promise<number> {
  const start = h.draft();
  if (!start) return 0;
  const home = keep || mineIn(start.session);
  if (!home) throw new TrollOver(t("Choose your champion first."));
  const cards = (start.session.benchChampions ?? []).map((b) => b.championId);
  if (cards.length === 0) throw new TrollOver(t("The bench is empty."));
  const total = cards.length * LIMITS.danceRounds;
  let steps = 0;
  let swaps = 0;
  h.progress(0, total);
  const spare = () => (h.draft()?.left ?? 0) > LIMITS.draftSpareMs;
  /** True once the card is ours. `patient`: one that isn't on the bench may still be on its way there. */
  const take = async (id: number, still: () => boolean, patient = false) => {
    for (let i = 0; i < TRIES && still(); i++) {
      const now = h.draft();
      if (!now) return false;
      if (mineIn(now.session) === id) return true;
      if (!onBench(now.session, id)) {
        if (!patient) return false;
        await h.wait(LIMITS.danceGap);
        continue;
      }
      try {
        await h.swap(id);
        return true;
      } catch {
        await h.wait(LIMITS.danceGap);
      }
    }
    return false;
  };
  dance: for (let round = 0; round < LIMITS.danceRounds; round++) {
    for (const id of cards) {
      if (!h.on() || !spare()) break dance;
      if (await take(id, () => h.on() && spare())) swaps++;
      h.progress(++steps, total);
      await h.wait(LIMITS.danceGap);
    }
  }
  // Back to the champion you play, stopped or not.
  if (swaps) await h.wait(LIMITS.danceGap);
  if (h.draft() && !(await take(home, () => true, true)) && h.draft()) throw new TrollOver(t("A friend was faster: your champion is taken."));
  return swaps;
}

/** Your pick intent changes all the time; the real one is back before your time is up. */
export async function undecided(h: DraftHands, pool: number[], dice: () => number = Math.random): Promise<number> {
  const start = h.draft();
  const open = start && myOpenPick(start.session);
  if (!start || !open) throw new TrollOver(t("You have no pick open."));
  const me = start.session.myTeam.find((p) => p.cellId === start.session.localPlayerCellId);
  const real = open.championId || me?.championPickIntent || 0;
  let n = 0;
  let last = real;
  h.progress(0, LIMITS.hovers);
  while (h.on() && n < LIMITS.hovers) {
    const now = h.draft();
    const action = now && myOpenPick(now.session);
    // Locked in, or the draft is over.
    if (!now || !action) return n;
    if (now.left <= LIMITS.draftSpareMs) break;
    const free = pool.filter((id) => id !== last && choosePick(now.session, [id], pool) === id);
    const next = free[Math.floor(dice() * free.length)];
    if (next) {
      try {
        await h.hover(action.id, next);
        last = next;
        n++;
        h.progress(n, LIMITS.hovers);
      } catch {
        // The client takes no hover just now (someone else's turn): tried again.
      }
    }
    await h.wait(LIMITS.hoverGap);
  }
  // The champion you meant, or none: a random one must never be what the clock locks in.
  for (let i = 0; i < TRIES; i++) {
    const action = h.draft() && myOpenPick(h.draft()!.session);
    if (!action || last === real) break;
    try {
      await h.hover(action.id, real);
      last = real;
    } catch {
      await h.wait(400);
    }
  }
  return n;
}

export const TROLLS: Record<TrollKind, { label: string; detail: string }> = {
  repeat: { label: tk("Same message"), detail: tk("Your message, sent over and over.") },
  parrot: { label: tk("Parrot"), detail: tk("Whatever your friend writes comes back as \"wHaT dO yOu wAnT\", for five minutes.") },
  words: { label: tk("Word by word"), detail: tk("Every word of your sentence as a message of its own.") },
  news: { label: tk("Big news"), detail: tk("Says there is something very important, counts down from 10, and forgets it.") },
  invites: { label: tk("Invite rain"), detail: tk("Closes and opens your lobby and invites your friend each time, so the invite sound never ends.") },
  bench: { label: tk("Bench dance"), detail: tk("ARAM: takes every champion of the bench in turn, over and over, and ends on yours.") },
  undecided: { label: tk("Undecided"), detail: tk("Your pick intent changes all the time. Your real champion is back before your time is up.") },
};
