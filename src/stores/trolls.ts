// Runs the pranks of lib/trolls.ts, one at a time, in the UI where they were started: closing or
// reloading it ends them. In practice nothing leaves Hexcore: the lines show beside the button, and a made-up friend answers the parrot.
import { create } from "zustand";
import { choosePick } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import { untilQuick } from "@/lib/purchasePace";
import { useConnection } from "@/stores/connection";
import {
  backwardsLines, benchDance, countdownLines, FRIEND_TROLLS, HadEnough, inviteRain, inWords, newsLines, onlyFriends, parrot, repeated, sendLines, tuned, TrollOver, TROLLS, undecided, whereIs,
  type DraftHands, type FriendTroll, type Hands, type Target, type TrollKind, type Tuning, type Whereabouts,
} from "@/lib/trolls";
import type { ChampSelectSession, Friend, Lobby } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { persist } from "@/stores/persist";
import { t } from "@/i18n";

export interface TrollRun {
  id: number;
  kind: TrollKind;
  /** The friend, or nothing in champion select. */
  who: string | null;
  done: number;
  total: number;
  practice: boolean;
}

export interface TrollOrder {
  target?: Target;
  text?: string;
  times?: number;
  practice?: boolean;
  /** Bench dance: the champion to end on, if not the one you have. */
  keep?: number;
}

interface TrollStore {
  run: TrollRun | null;
  /** What practice "sent". */
  lines: string[];
  /** The Trolls section is on screen, with a Stop button of its own. */
  tabOpen: boolean;
  /** The limits the player set (lib/trolls.ts, `tuned` holds them to the bounds). */
  limits: Tuning;
  setLimits: (change: Partial<Tuning>) => void;
  start: (kind: TrollKind, order?: TrollOrder) => Promise<void>;
  stop: () => void;
}

/** The open draft, put here by the champion select screen (the sample one's plays along). */
export interface DraftPort {
  now: () => { session: ChampSelectSession; left: number };
  swap: DraftHands["swap"];
  hover: DraftHands["hover"];
  sample: boolean;
}
let port: DraftPort | null = null;
export function setDraftPort(next: DraftPort | null) {
  port = next;
}

interface Message {
  id: string;
  body: string;
  fromId?: string;
  fromSummonerId?: number;
  type?: string;
  timestamp?: string;
  /** From before the chat was opened; the client loads these a moment late. */
  isHistorical?: boolean;
}

/** Ends waits early when the prank is stopped. */
let wake: (() => void)[] = [];
const wait = (ms: number) =>
  new Promise<void>((go) => {
    const timer = window.setTimeout(go, ms);
    wake.push(() => {
      window.clearTimeout(timer);
      go();
    });
  });

const chatOf = (target: Target) => `/lol-chat/v1/conversations/${encodeURIComponent(target.id)}/messages`;

/** What the client's events keep current is read again this often all the same, in case one was missed. */
const CHAT_MS = 5000;
const FRIENDS_MS = 15_000;

function clientHands(target: Target, on: () => boolean): Omit<Hands, "on" | "progress"> & { close: () => void } {
  const told = new Set<string>();
  const since = Date.now();
  let begun = false;
  let readAt = 0;
  let news = true;
  let seenAt = 0;
  let where: Whereabouts = "here";
  const close = useConnection.getState().addListener((e) => {
    if (e.uri.startsWith("/lol-chat/v1/conversations")) news = true;
    else if (e.uri.startsWith("/lol-chat/v1/friends")) seenAt = 0;
  });
  const messages = async () => {
    const list = await lcu.get<Message[]>(chatOf(target)).catch((e: unknown) => {
      // The two never talked yet.
      if (e instanceof LcuError && e.status === 404) return [];
      throw e;
    });
    return Array.isArray(list) ? list : [];
  };
  /** From before the prank, loaded late: an earlier "stop" must not end this one. A minute for clocks that differ. */
  const old = (m: Message) => Date.parse(m.timestamp ?? "") < since - 60_000;
  const isTheirs = (m: Message) => (m.fromId ? m.fromId === target.id : m.fromSummonerId === target.summonerId);
  return {
    close,
    where: async () => {
      if (Date.now() - seenAt < FRIENDS_MS) return where;
      seenAt = Date.now();
      const friends = await lcu.get<Friend[]>("/lol-chat/v1/friends");
      return (where = whereIs(friends.find((f) => f.puuid === target.puuid)));
    },
    settled: async () => (await untilQuick(() => lcu.get<string>("/lol-gameflow/v1/gameflow-phase"), wait, on)) !== null,
    wait,
    now: () => Date.now(),
    say: async (body) => {
      await lcu.post(chatOf(target), { body, type: "chat" });
    },
    heard: async (idle) => {
      if (idle && !news && Date.now() - readAt < CHAT_MS) return [];
      news = false;
      readAt = Date.now();
      const list = await messages();
      const fresh = list.filter((m) => !told.has(m.id));
      for (const m of fresh) told.add(m.id);
      // The first look only learns what was there before.
      if (!begun) {
        begun = true;
        return [];
      }
      return fresh.filter((m) => !m.isHistorical && !old(m) && isTheirs(m)).map(({ id, body }) => ({ id, body }));
    },
    phase: () => lcu.get<string>("/lol-gameflow/v1/gameflow-phase"),
    lobby: () => lcu.get<Lobby>("/lol-lobby/v2/lobby").catch(() => null),
    openLobby: async (queueId) => {
      await lcu.post("/lol-lobby/v2/lobby", { queueId });
      // The party is there a moment after the answer.
      await wait(700);
    },
    leaveLobby: async () => {
      await lcu.del("/lol-lobby/v2/lobby");
      await wait(400);
    },
    invite: async () => {
      await lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: target.summonerId }]);
    },
  };
}

function practiceHands(show: (line: string) => void): Omit<Hands, "on" | "progress"> {
  const answers = [t("what are you doing"), t("are you ok?"), t("enough")];
  let asked = 0;
  let open = false;
  return {
    // Quicker than for real: it is only to see what comes.
    wait: (ms) => wait(Math.min(ms, 450)),
    now: () => Date.now(),
    say: async (line) => show(line),
    heard: async () => {
      if (useTrolls.getState().run?.kind !== "parrot" || ++asked % 3) return [];
      const body = answers[asked / 3 - 1];
      if (!body) return [];
      show(`› ${body}`);
      return [{ id: String(asked), body }];
    },
    where: async () => "here",
    settled: async () => true,
    phase: async () => "None",
    lobby: async () => (open ? ({ members: [{ summonerId: 0 }], gameConfig: { queueId: 450, isCustom: false } } as unknown as Lobby) : null),
    openLobby: async () => {
      open = true;
    },
    leaveLobby: async () => {
      open = false;
    },
    invite: async () => show(t("Invite sent")),
  };
}

async function toFriend(kind: FriendTroll, hands: Hands, target: Target, order: TrollOrder) {
  const set = tuned(useTrolls.getState().limits);
  switch (kind) {
    case "repeat":
      return sendLines(hands, repeated(order.text ?? "", order.times ?? 10), set);
    case "words":
      return sendLines(hands, inWords(order.text ?? "", set.messages), set);
    case "backwards":
      return sendLines(hands, backwardsLines(order.text ?? ""), set);
    case "countdown":
      return sendLines(hands, countdownLines(order.text ?? "", order.times ?? 10, set.messages), set);
    case "news":
      return sendLines(hands, newsLines(set.messages), set);
    case "parrot":
      return parrot(hands, set);
    case "invites":
      return inviteRain(hands, target, order.times ?? 5, set);
  }
}

async function inDraft(kind: "bench" | "undecided", hands: Pick<Hands, "on" | "progress">, order: TrollOrder) {
  const here = port;
  if (!here) throw new TrollOver(t("Only in champion select."));
  const draft: DraftHands = { ...hands, wait, draft: () => (port ? port.now() : null), swap: here.swap, hover: here.hover };
  if (kind === "bench") {
    const { session } = here.now();
    if (!session.benchEnabled) throw new TrollOver(t("This mode has no bench."));
    // The cards the others left open only once everyone has picked.
    if (session.timer?.phase === "BAN_PICK") throw new TrollOver(t("Not yet: your team is still picking."));
    if (!here.sample) {
      const friends = await lcu.get<Friend[]>("/lol-chat/v1/friends");
      if (!onlyFriends(session, new Set(friends.map((f) => f.puuid)))) throw new TrollOver(t("There is someone in your team who isn't your friend."));
    }
    return benchDance(draft, order.keep, useTrolls.getState().limits);
  }
  const { session } = here.now();
  const pool = here.sample ? [103, 86, 157, 64, 222, 412, 99, 1, 11, 25, 81, 84] : await lcu.get<number[]>("/lol-champ-select/v1/pickable-champion-ids");
  return undecided(draft, pool.filter((id) => id > 0 && choosePick(session, [id], pool) === id), undefined, useTrolls.getState().limits);
}

let counter = 0;
/** One is being carried out; stopped, it may still be bringing your champion back. */
let working = false;

export const useTrolls = create<TrollStore>()(
  persist(
    (set, get) => ({
      run: null,
      lines: [],
      tabOpen: false,
      limits: tuned(),
      setLimits: (change) => set((s) => ({ limits: tuned({ ...s.limits, ...change }) })),
      stop: () => {
        if (!get().run) return;
        set({ run: null });
        wake.forEach((go) => go());
        wake = [];
      },
      start: async (kind, order = {}) => {
        if (get().run || working) return;
        const { target, practice = false } = order;
        const friendly = (FRIEND_TROLLS as readonly TrollKind[]).includes(kind);
        if (friendly && !target) return;
        const id = ++counter;
        working = true;
        set({ run: { id, kind, who: target?.name ?? null, done: 0, total: 0, practice }, lines: [] });
        const mine = () => get().run?.id === id;
        const base = {
          on: mine,
          progress: (done: number, total: number) => set((s) => (s.run?.id === id ? { run: { ...s.run, done, total } } : s)),
        };
        const label = t(TROLLS[kind].label);
        let real: ReturnType<typeof clientHands> | null = null;
        try {
          let n: number;
          if (friendly) {
            real = practice ? null : clientHands(target!, mine);
            const hands = real ?? practiceHands((line) => mine() && set((s) => ({ lines: [...s.lines, line] })));
            if (real) {
              // The chat exists only once it was opened.
              await lcu.post("/lol-chat/v1/conversations", { id: target!.id, type: "chat" }).catch(() => undefined);
              await hands.heard();
            }
            n = await toFriend(kind as FriendTroll, { ...hands, ...base }, target!, order);
          } else n = await inDraft(kind as "bench" | "undecided", base, order);
          if (mine() && !practice) notify.success(t("{prank} is over", { prank: label }), n > 0 ? t("Done {n} times.", { n }) : undefined);
        } catch (e) {
          if (e instanceof HadEnough) {
            if (practice) return;
            notify.info(t("{prank} stopped", { prank: label }), t("{name} asked you to stop.", { name: target?.name ?? "" }));
          } else if (e instanceof TrollOver) notify.info(t("{prank} stopped", { prank: label }), e.message);
          else notify.error(t("{prank} stopped", { prank: label }), errorMessage(e));
        } finally {
          real?.close();
          working = false;
          if (mine()) set({ run: null });
          wake = [];
        }
      },
    }),
    { name: "hexcore.trolls", version: 1, partialize: (s) => ({ limits: s.limits }) as TrollStore },
  ),
);
