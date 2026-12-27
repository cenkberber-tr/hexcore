// Pranks on friends (Hexcore Settings › Trolls). Each one is a small script over
// `Hands`, so the same script runs on the client, in practice (nothing is sent) and in the tests.
//
// The limits are part of the pranks, not of the UI: one friend at a time, so many messages or
// invites and no more, and it ends the moment the friend writes that they have had enough. Another can be
// started then (the lock for the rest of the day went in 0.3.1). Those of champion select go with any team
// since 0.3.2 (the maintainer's wish), and always leave the last seconds alone. Everyone can use them, so these limits are the
// outermost: the player sets their own within them (`TUNING`).
import { choosePick, myOpenPick } from "./champSelectLogic";
import type { ChampSelectSession, Friend, Lobby } from "./types";
import { t, tk } from "@/i18n";

export const LIMITS = {
  /** Messages in one run, whatever the prank. */
  messages: 20,
  invites: 10,
  /** Apart from each other, in ms. */
  messageGap: 250,
  inviteGap: 500,
  /** The parrot listens this long. */
  parrotMs: 15 * 60_000,
  danceRounds: 6,
  danceGap: 150,
  /** Between tries for a card the client refuses for now: long enough in all for its own wait. */
  retryGap: 450,
  /** Left untouched at the end of champion select, so everyone gets the champion they want. */
  draftSpareMs: 12_000,
  hovers: 40,
  hoverGap: 250,
} as const;

/** What the player can set, each within bounds that never go past `LIMITS`. */
export interface Tuning {
  messages: number;
  invites: number;
  /** In seconds. */
  messageGap: number;
  inviteGap: number;
  /** In minutes. */
  parrot: number;
  danceRounds: number;
  /** In seconds. */
  danceGap: number;
  hoverGap: number;
}
export const TUNING: Record<keyof Tuning, { min: number; max: number; step: number; first: number }> = {
  messages: { min: 5, max: LIMITS.messages, step: 1, first: LIMITS.messages },
  invites: { min: 2, max: LIMITS.invites, step: 1, first: LIMITS.invites },
  messageGap: { min: LIMITS.messageGap / 1000, max: 10, step: 0.05, first: 1.1 },
  inviteGap: { min: LIMITS.inviteGap / 1000, max: 30, step: 0.5, first: 5 },
  parrot: { min: 1, max: LIMITS.parrotMs / 60_000, step: 1, first: LIMITS.parrotMs / 60_000 },
  danceRounds: { min: 1, max: LIMITS.danceRounds, step: 1, first: LIMITS.danceRounds },
  danceGap: { min: LIMITS.danceGap / 1000, max: 2, step: 0.05, first: 0.45 },
  hoverGap: { min: LIMITS.hoverGap / 1000, max: 3, step: 0.05, first: 0.7 },
};
/** What was set, held to the bounds whatever the saved file says. */
export function tuned(set: Partial<Tuning> = {}): Tuning {
  const one = (k: keyof Tuning) => {
    const { min, max, first } = TUNING[k];
    const v = set?.[k];
    return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : first;
  };
  return { messages: Math.floor(one("messages")), invites: Math.floor(one("invites")), messageGap: one("messageGap"), inviteGap: one("inviteGap"), parrot: one("parrot"), danceRounds: Math.floor(one("danceRounds")), danceGap: one("danceGap"), hoverGap: one("hoverGap") };
}

export type TrollKind = "repeat" | "parrot" | "words" | "backwards" | "countdown" | "news" | "invites" | "bench" | "undecided";
/** Those done to one friend; the others happen in champion select. */
export const FRIEND_TROLLS = ["repeat", "words", "backwards", "countdown", "parrot", "news", "invites"] as const satisfies readonly TrollKind[];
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

/** A chat message as the client has it. */
export interface ChatLine {
  id: string;
  body: string;
  fromId?: string;
  fromSummonerId?: number;
  timestamp?: string;
  /** From before the chat was opened; the client loads these a moment late. */
  isHistorical?: boolean;
}

const person = (id: string) => id.split("@")[0]!.toLowerCase();
/** Written by the friend. The client signs a line with the id alone or with the server too ("…@eu1.pvp.net"). */
export const isFrom = (m: ChatLine, who: Pick<Target, "id" | "puuid" | "summonerId">): boolean =>
  (!!m.fromId && [person(who.id), who.puuid.toLowerCase()].includes(person(m.fromId))) || (!!who.summonerId && m.fromSummonerId === who.summonerId);

/**
 * From before the prank, loaded late: an earlier "stop" must not end this one. The time decides, with a
 * minute for clocks that differ; the client's mark only within that minute, or without a time.
 */
export function isOld(m: ChatLine, since: number): boolean {
  const said = m.timestamp ?? "";
  // A time without a zone is the server's (UTC).
  const at = Date.parse(/\d$/.test(said) && !/[+-]\d\d:?\d\d$/.test(said) ? `${said.replace(" ", "T")}Z` : said);
  if (!Number.isFinite(at)) return !!m.isHistorical;
  return at < (m.isHistorical ? since : since - 60_000);
}

/** Whether a prank can reach a friend: in a game too, messages and invites come through. */
export type Whereabouts = "here" | "offline";
export const whereIs = (f: Pick<Friend, "availability"> | undefined): Whereabouts =>
  !f || f.availability === "offline" || f.availability === "mobile" ? "offline" : "here";

/** What a script can do. `on` turns false when it is stopped; `wait` resolves early then. */
export interface Hands {
  on: () => boolean;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  progress: (done: number, total: number) => void;
  say: (text: string) => Promise<void>;
  /** The friend's messages since the prank began, each told once. `idle`: just listening, so the chat is read only when something came. */
  heard: (idle?: boolean) => Promise<Heard[]>;
  where: () => Promise<Whereabouts>;
  /** Waits until the client has caught up; false when it doesn't. */
  settled: () => Promise<boolean>;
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

/** Written from its end to its start, a character being what is seen as one. */
export const reversed = (text: string): string => [...new Intl.Segmenter().segment(text.trim())].map((s) => s.segment).reverse().join("");

/** The sentence backwards, and backwards again however often it is "put right". */
export const backwardsLines = (text: string): string[] => (text.trim() ? [reversed(text), t("oops, it came out backwards"), reversed(text), t("fixed it, look:"), reversed(text)] : []);

/** Counts down from a number, then says the sentence. */
export const countdownLines = (text: string, from: number, most: number = LIMITS.messages): string[] => {
  const n = Math.min(most - 1, Math.max(1, Math.floor(from)));
  return text.trim() ? [...Array.from({ length: n }, (_, i) => String(n - i)), text.trim()] : [];
};

/** The big news that never comes; with fewer messages it counts down from less. */
export const newsLines = (most: number = LIMITS.messages): string[] => [
  t("I have something very important to tell you"),
  t("are you ready?"),
  ...Array.from({ length: Math.min(10, most - 3) }, (_, i, n = Math.min(10, most - 3)) => String(n - i)),
  t("I forgot"),
];

export const repeated = (text: string, times: number): string[] => Array.from({ length: Math.min(LIMITS.messages, Math.max(0, Math.floor(times))) }, () => text.trim());

/* ------------------------------------------------------------------ */
/* To one friend                                                       */
/* ------------------------------------------------------------------ */

async function listen(h: Hands, idle = false): Promise<Heard[]> {
  const got = await h.heard(idle);
  if (got.some((m) => isEnough(m.body))) throw new HadEnough();
  if ((await h.where()) === "offline") throw new TrollOver(t("Your friend went offline."));
  return got;
}

/** Sends the lines one by one, listening before each. */
export async function sendLines(h: Hands, lines: string[], set?: Partial<Tuning>): Promise<number> {
  const { messages, messageGap } = tuned(set);
  const list = lines.filter((l) => l.trim()).slice(0, messages);
  let n = 0;
  h.progress(0, list.length);
  for (const line of list) {
    if (n) await h.wait(messageGap * 1000);
    if (!h.on()) break;
    await listen(h);
    if (!h.on()) break;
    await h.say(line);
    h.progress(++n, list.length);
  }
  return n;
}

/** Answers everything the friend writes with their own words. */
export async function parrot(h: Hands, set?: Partial<Tuning>): Promise<number> {
  const { messages, messageGap, parrot: minutes } = tuned(set);
  const until = h.now() + minutes * 60_000;
  let n = 0;
  h.progress(0, messages);
  while (h.on() && n < messages && h.now() < until) {
    for (const m of await listen(h, true)) {
      if (!h.on() || n >= messages) break;
      if (!m.body.trim()) continue;
      await h.wait(messageGap * 1000);
      if (!h.on()) break;
      await h.say(mocked(m.body));
      h.progress(++n, messages);
    }
    await h.wait(1000);
  }
  return n;
}

const FALLBACK_QUEUE = 450;

/** A new lobby and an invite, again and again: the friend hears the invite each time. */
export async function inviteRain(h: Hands, target: Target, times: number, set?: Partial<Tuning>): Promise<number> {
  const { invites, inviteGap } = tuned(set);
  const total = Math.min(invites, Math.max(1, Math.floor(times)));
  const first = await h.lobby();
  // Nobody else's lobby is closed for a joke.
  if (first && first.members.length > 1) throw new TrollOver(t("Someone else is in your lobby. Leave it first."));
  const queueId = first && !first.gameConfig.isCustom && first.gameConfig.queueId > 0 ? first.gameConfig.queueId : FALLBACK_QUEUE;
  let n = 0;
  h.progress(0, total);
  while (n < total) {
    if (n) {
      await h.wait(inviteGap * 1000);
      // Every lobby makes the client build its screens again.
      if (h.on() && !(await h.settled()) && h.on()) throw new TrollOver(t("The client can't keep up."));
    }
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
export async function benchDance(h: DraftHands, keep?: number, set?: Partial<Tuning>): Promise<number> {
  const { danceRounds, danceGap } = tuned(set);
  const start = h.draft();
  if (!start) return 0;
  const home = keep || mineIn(start.session);
  if (!home) throw new TrollOver(t("Choose your champion first."));
  const cards = (start.session.benchChampions ?? []).map((b) => b.championId);
  if (cards.length === 0) throw new TrollOver(t("The bench is empty."));
  // A single card can only be taken again once it was given back: yours takes turns with it.
  if (cards.length === 1 && cards[0] !== home) cards.push(home);
  const total = cards.length * danceRounds;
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
        await h.wait(LIMITS.retryGap);
        continue;
      }
      try {
        await h.swap(id);
        return true;
      } catch {
        await h.wait(LIMITS.retryGap);
      }
    }
    return false;
  };
  dance: for (let round = 0; round < danceRounds; round++) {
    for (const id of cards) {
      if (!h.on() || !spare()) break dance;
      if (await take(id, () => h.on() && spare())) swaps++;
      h.progress(++steps, total);
      await h.wait(danceGap * 1000);
    }
  }
  // Back to the champion you play, stopped or not.
  if (swaps) await h.wait(LIMITS.retryGap);
  if (h.draft() && !(await take(home, () => true, true)) && h.draft()) throw new TrollOver(t("A teammate was faster: your champion is taken."));
  return swaps;
}

/** Your pick intent changes all the time; the real one is back before your time is up. */
export async function undecided(h: DraftHands, pool: number[], dice: () => number = Math.random, set?: Partial<Tuning>): Promise<number> {
  const { hoverGap } = tuned(set);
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
    await h.wait(hoverGap * 1000);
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
  parrot: { label: tk("Parrot"), detail: tk("Whatever your friend writes comes back as \"wHaT dO yOu wAnT\".") },
  words: { label: tk("Word by word"), detail: tk("Every word of your sentence as a message of its own.") },
  backwards: { label: tk("Backwards"), detail: tk("Sends your message backwards, says sorry, and does it again.") },
  countdown: { label: tk("Countdown"), detail: tk("Counts down from the number you choose and ends with your message.") },
  news: { label: tk("Big news"), detail: tk("Says there is something very important, counts down, and forgets it.") },
  invites: { label: tk("Invite rain"), detail: tk("Closes and opens your lobby and invites your friend each time, so the invite sound never ends.") },
  bench: { label: tk("Bench dance"), detail: tk("ARAM: takes every champion of the bench in turn, over and over, and ends on yours.") },
  undecided: { label: tk("Undecided"), detail: tk("Your pick intent changes all the time. Your real champion is back before your time is up.") },
};
