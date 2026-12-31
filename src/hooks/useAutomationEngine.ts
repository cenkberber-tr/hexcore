// Runs opt-in champion-select automation from LCU WebSocket events.
// Mounted once at the app root so it works on every page.
//
// Endpoints (all listed by the client's /help on patch 16.23):
//   POST  /lol-matchmaking/v1/ready-check/accept
//   GET   /lol-champ-select/v1/pickable-champion-ids, /bannable-champion-ids
//   PATCH /lol-champ-select/v1/session/actions/{id}   { championId, completed }
//   PATCH /lol-champ-select/v1/session/my-selection   { spell1Id, spell2Id }
//   GET   /lol-chat/v1/conversations (type "championSelect"), POST …/{id}/messages
import { useEffect } from "react";
import { dodgeChampSelect } from "@/lib/dodge";
import { notifyDodge } from "@/features/client-tools/DodgeDialog";
import { isTauri, lcu, subscribe, type LcuEvent } from "@/lib/lcu";
import { loadGameData } from "@/lib/gameData";
import { currentLang } from "@/i18n";
import { errorMessage } from "@/lib/format";
import { applyBestRunes, APP_RUNE_PAGE, chosenByHand, lastRunes, markRunesByHand, putBack, runesByHand, takenByClient, type RunePage } from "@/lib/runes";
import { logInfo } from "@/lib/log";
import { fetchBuild } from "@/lib/champBuild";
import { getChampions, resolveContext } from "@/lib/ddragon";
import { adviseItems, writeItemSet } from "@/lib/itemAdvice";
import { loadItems } from "@/lib/items";
import { fetchAllLaneMeta, guessLanes } from "@/lib/draftMeta";
import { normalizeLane } from "@/lib/laneMeta";
import { baseChampionId } from "@/lib/champions";
import { actionsToHandle, allyChampions, chooseBan, chooseIntent, choosePick, isChoice, modeHasRunes, myChampion, myIntent, myOpenPick, shouldDodge } from "@/lib/champSelectLogic";
import type { ChampSelectSession, GameflowSession } from "@/lib/types";
import { forLane, mayJoin } from "@/lib/automationRules";
import { aramWishes, benchToTake, byMostPlayed, cardToTake, leftByHand } from "@/lib/aramTake";
import { useAutomation } from "@/stores/automation";
import { useClientBridge } from "@/lib/clientBridge";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

interface ReadyCheck {
  state: string; // "InProgress" | "Invalid" | ...
  playerResponse: string; // "None" | "Accepted" | "Declined"
}

/** The champions a mode deals you to choose from (ARAM). */
const CARDS = "/lol-lobby-team-builder/champ-select/v1/subset-champion-list";

/** The automation settings as they are now. */
const settings = () => useAutomation.getState();

const championName = (id: number) => `#${id}`; // replaced by names in notifications via lookup below

export function useAutomationEngine() {
  const addListener = useConnection((s) => s.addListener);

  useEffect(() => {
    // Actions already handled, as "gameId:actionId" (ids restart at 0 in every
    // champion select) → the settings they were handled with. An action that's
    // still open (skipped, or only hovered) is handled again as soon as those
    // settings change, so every option works in real time.
    const handled = new Map<string, string>();
    const signature = (s: ReturnType<typeof useAutomation.getState>, type: string) =>
      type === "ban" ? `ban:${s.autoBan}:${s.banChampions.join(",")}` : `pick:${s.autoPick}:${s.pickChampions.join(",")}:${s.lockIn}`;
    /** Turns with nothing to choose, told once: they are looked at again, as a teammate may still let go of a champion. */
    const nothingFor = new Set<string>();
    const tellOnce = (key: string, title: string, detail: string) => {
      if (nothingFor.has(key)) return;
      nothingFor.add(key);
      notify.info(title, detail);
    };
    let spellsDoneFor: number | null = null;
    let spellTries = 0;
    let runesDoneFor: string | null = null;
    /** A rune write waiting for the hovered champion to settle, and the one it is for. */
    let runesPendingFor: string | null = null;
    let runesTimer: ReturnType<typeof setTimeout> | undefined;
    /** Whether the app wrote a page in this champion select (later writes follow only while it stays selected). */
    let runesWroteIn: number | null = null;
    /** The page in use when this champion select began: another one, or other runes on it, are the player's. */
    let startPage: { game: number; page: Promise<RunePage | null> } | null = null;
    /** Runes the client wrote over are put back a few times, not for ever. */
    let puttingBack = false;
    let putBacks = 0;
    async function keepRunes(page: RunePage | null) {
      const put = takenByClient(page);
      // Only while Hexcore covers the client: on the client's own screen the player may have picked its page.
      if (!put || puttingBack || putBacks >= 3 || useClientBridge.getState().connected === 0) return;
      puttingBack = true;
      putBacks++;
      try {
        await putBack(put);
        logInfo("runes: the client wrote over them, put back");
      } catch (e) {
        logInfo(`runes: the client wrote over them, not put back: ${errorMessage(e)}`);
      } finally {
        puttingBack = false;
      }
    }
    const currentPage = () => lcu.get<RunePage>("/lol-perks/v1/currentpage").catch(() => null);
    /** Runes chosen or edited by hand for this champion stay, however they were made. */
    async function runesAreMine(championId: number, gameKey: number): Promise<boolean> {
      if (runesByHand() === championId) return true;
      const wrote = runesWroteIn === gameKey;
      const [now, start, pages] = await Promise.all([currentPage(), wrote ? null : startPage?.page, wrote ? [] : lcu.get<RunePage[]>("/lol-perks/v1/pages").catch(() => [] as RunePage[])]);
      if (!chosenByHand(now, championId, wrote, start ?? null, pages.map((p) => p.id))) return false;
      markRunesByHand(championId);
      return true;
    }
    let itemSetDoneFor: string | null = null;
    let dodgedFor: number | null = null;
    let chatFor: number | null = null;
    let intentFor: string | null = null;
    const answeredInvites = new Set<string>();
    let acceptTimer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let names: Map<number, string> | null = null;

    async function nameOf(id: number): Promise<string> {
      if (!names) {
        try {
          // Names in the app language, like the rest of the UI.
          const list = await loadGameData<{ id: number; name: string }[]>("champion-summary.json", currentLang());
          names = new Map(list.map((c) => [c.id, c.name]));
        } catch {
          names = new Map();
        }
      }
      return names.get(id) ?? championName(id);
    }

    /** The enemy most likely in your lane, once picked (the client hides enemy lanes). */
    async function laneOpponent(session: ChampSelectSession, position: string | undefined): Promise<number | undefined> {
      const lane = normalizeLane(position);
      const enemies = session.theirTeam.map((p) => p.championId).filter((id) => id > 0);
      if (!lane || enemies.length === 0) return undefined;
      try {
        const lanes = guessLanes(enemies, await fetchAllLaneMeta());
        return enemies.find((id) => lanes.get(id) === lane);
      } catch {
        return undefined;
      }
    }

    async function applyAutoRunes(session: ChampSelectSession, key: string, championId: number, locked: boolean, position: string | undefined, opponentId: number | undefined, teams: { allies: number[]; enemies: number[] }) {
      runesPendingFor = null;
      if (!settings().autoRunes) return;
      // Still the champion and opponent this was for?
      const now = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
      if (!now) return;
      const gameKey = now.gameId ?? 0;
      if (myChampion(now).id !== championId) return;
      if (await runesAreMine(championId, gameKey)) return;
      runesDoneFor = key;
      const flow = await lcu.get<GameflowSession>("/lol-gameflow/v1/session").catch(() => null);
      if (!modeHasRunes(flow?.gameData?.queue?.id ?? session.queueId, flow?.gameData?.queue?.gameMode ?? flow?.map?.gameMode, flow?.map?.id)) return;
      try {
        const res = await applyBestRunes(championId, { position: position?.toUpperCase() ?? "", mapId: flow?.map?.id ?? 11, opponentId, ...teams }, async () => settings().autoRunes && !(await runesAreMine(championId, gameKey)));
        if (!res.wrote) return;
        runesWroteIn = gameKey;
        logInfo(`runes: set by themselves for champion ${championId}${locked ? ", locked in" : ""}`);
        // A toast when it matters (locked in, or set against the opponent), not for every hover.
        if (locked || res.opponentId) {
          const champ = await nameOf(championId);
          notify.success(
            res.scenario?.kinds.includes("teams") ? t("Runes set for both teams") : res.opponentId && !res.scenario?.likely ? t("Runes set against your lane opponent") : res.source === "client" ? t("The client's runes applied") : t("Hexcore's runes applied"),
            res.opponentId && !res.scenario?.likely && !res.scenario?.kinds.includes("teams") ? `${champ} · ${t("against {name}", { name: await nameOf(res.opponentId) })}` : champ,
          );
        }
      } catch (err) {
        notify.error(
          t("Auto runes skipped"),
          errorMessage(err) === "NO_FREE_PAGE" ? t("The client refused a temporary page and all your rune page slots are used. Free one and try again.") : errorMessage(err),
        );
      }
    }

    /** The suggested items as the app's item set; quiet on success after the first time in a game. */
    let itemSetToastFor: number | null = null;
    async function writeAutoItemSet(championId: number, lane: ReturnType<typeof normalizeLane>, opponentId: number | undefined, enemies: number[], gameKey: number) {
      try {
        const flow = await lcu.get<GameflowSession>("/lol-gameflow/v1/session").catch(() => null);
        const mapId = flow?.map?.id ?? 11;
        if (mapId !== 11 && mapId !== 12) return;
        const mode = mapId === 12 ? "aram" : "ranked";
        const [build, clientBuild, me] = await Promise.all([
          fetchBuild(championId, { lane: mode === "ranked" ? lane : null, opponentId: mode === "ranked" ? opponentId : undefined, mode }),
          lcu.get<{ version?: string }>("/system/v1/builds").catch(() => null),
          lcu.get<{ summonerId: number }>("/lol-summoner/v1/current-summoner"),
        ]);
        const ctx = await resolveContext(clientBuild?.version, currentLang() === "tr" ? "tr_TR" : "en_US");
        const [champions, items] = await Promise.all([getChampions(ctx), loadItems(ctx.version, ctx.locale)]);
        const ddById = new Map(champions.map((c) => [Number(c.key), c]));
        await writeItemSet(me.summonerId, championId, mapId, adviseItems(build, enemies, ddById, items), {
          starter: t("Starter"),
          core: t("Core items"),
          boots: t("Boots"),
          situational: t("Situational"),
        });
        if (itemSetToastFor !== gameKey) {
          itemSetToastFor = gameKey;
          notify.success(t("Item set written"), await nameOf(championId));
        }
      } catch (err) {
        notify.error(t("Could not write the item set"), errorMessage(err));
      }
    }

    const wantsSession = (s: ReturnType<typeof useAutomation.getState>) =>
      s.autoBan || s.autoPick || s.autoSpells || s.autoRunes || s.autoItemSet || s.autoChat || s.aramTake || s.aramMost;

    /** ARAM: what was dealt, and how taking goes in this champion select. */
    const freshAram = (game: number) => ({ game, wanted: "", dealt: [] as number[], mine: 0, stopped: false, tries: new Map<number, number>() });
    let aram = freshAram(-1);
    let aramAgain: ReturnType<typeof setTimeout> | undefined;
    let mostPlayed: number[] | null = null;
    const ARAM_TRIES = 12;

    const lookAgain = async () => {
      const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
      if (session) void onSession(session);
    };

    /**
     * ARAM and ARAM: Mayhem: chooses a wanted champion among the cards dealt to you, and takes a more
     * wanted one from the bench. Others' cards open only once the team has picked (benchQueue.ts), and the
     * client says yes without giving one, so it counts as taken only when it is yours. True: a card was chosen.
     */
    async function takeInAram(session: ChampSelectSession, s: ReturnType<typeof useAutomation.getState>, gameKey: number): Promise<boolean> {
      if (aram.game !== gameKey) aram = freshAram(gameKey);
      if (s.aramMost && !mostPlayed) mostPlayed = await lcu.get<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery").then(byMostPlayed, () => null);
      const wishes = aramWishes(s, mostPlayed ?? []);
      if (!wishes.length) return false;
      // Other wishes: what was refused or left before counts no more.
      if (aram.wanted !== wishes.join()) aram = { ...aram, wanted: wishes.join(), stopped: false, tries: new Map() };
      if (session.allowSubsetChampionPicks) {
        const dealt = await lcu.get<number[]>(CARDS).catch(() => []);
        if (dealt.length) aram.dealt = dealt;
      }
      const again = (id: number, why: string) => {
        const n = (aram.tries.get(id) ?? 0) + 1;
        aram.tries.set(id, n);
        if (n === 1 || n === ARAM_TRIES) logInfo(`aram: champion ${id} not taken (try ${n}): ${why}`);
        clearTimeout(aramAgain);
        if (n < ARAM_TRIES) aramAgain = setTimeout(() => void lookAgain(), 350);
      };
      const free = (id: number) => (aram.tries.get(id) ?? 0) < ARAM_TRIES;

      const pick = myOpenPick(session);
      const phase = session.timer?.phase;
      if (pick?.isInProgress && phase === "BAN_PICK") {
        const card = cardToTake(wishes, aram.dealt.filter(free));
        if (!card) return false;
        try {
          await completeAction(pick.id, card, true);
          aram.mine = card;
          notify.success(t("Taken automatically"), await nameOf(card));
        } catch (e) {
          again(card, errorMessage(e));
        }
        return true;
      }

      const mine = session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.championId ?? 0;
      // Away from a wanted champion by your own hand: nothing more is taken in this game.
      if (mine !== aram.mine && leftByHand(wishes, aram.mine, mine)) aram.stopped = true;
      aram.mine = mine;
      if (aram.stopped || !isChoice(mine) || mine < 0 || phase === "GAME_STARTING") return false;
      const open = (id: number) => free(id) && (phase !== "BAN_PICK" || aram.dealt.includes(id));
      const id = benchToTake(wishes, mine, (session.benchChampions ?? []).map((b) => b.championId), open);
      if (!id) return false;
      try {
        await lcu.post(`/lol-champ-select/v1/session/bench/swap/${id}`);
        for (let i = 0; i < 7; i++) {
          await new Promise((r) => setTimeout(r, 120));
          const now = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
          if (now?.myTeam.find((p) => p.cellId === now.localPlayerCellId)?.championId !== id) continue;
          aram.mine = id;
          notify.success(t("Taken automatically"), await nameOf(id));
          return false;
        }
        again(id, "the client said yes and gave nothing");
      } catch (e) {
        again(id, errorMessage(e));
      }
      return false;
    }

    /**
     * Champion-select chat: each line is a message, the set is sent chatRepeat
     * times. The room shows up a moment after champion select starts, so it's
     * looked for for up to 15 s. Stops if champion select (that game) ends.
     */
    async function sendChat(gameKey: number) {
      const s = settings();
      const lines = s.chatLines.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
      const stillHere = async () => {
        const cs = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
        return !!cs && (cs.gameId ?? 0) === gameKey;
      };
      let room: string | null = null;
      for (let i = 0; i < 30 && !room; i++) {
        const convs = await lcu.get<{ id: string; type: string }[]>("/lol-chat/v1/conversations").catch(() => [] as { id: string; type: string }[]);
        room = convs.find((c) => c.type === "championSelect")?.id ?? null;
        if (!room) await sleep(500);
      }
      if (!room) return notify.error(t("Auto chat skipped"), t("The champion select chat didn't open."));
      await sleep(s.chatDelay);
      let first = true;
      for (let r = 0; r < Math.max(1, s.chatRepeat); r++) {
        for (const body of lines) {
          if (!first) await sleep(s.chatInterval);
          first = false;
          // Typing time, as if written at chatCps characters per second.
          if (s.chatCps > 0) await sleep((body.length / s.chatCps) * 1000);
          if (!(await stillHere())) return;
          try {
            await lcu.post(`/lol-chat/v1/conversations/${encodeURIComponent(room)}/messages`, { body, type: "chat" });
          } catch (err) {
            return notify.error(t("Auto chat stopped"), errorMessage(err));
          }
        }
      }
    }

    function onReadyCheck(rc: ReadyCheck | null) {
      const s = settings();
      if (!rc || rc.state !== "InProgress" || rc.playerResponse !== "None") {
        // Ready check over (accepted, declined or gone): forget any pending accept.
        clearTimeout(acceptTimer);
        acceptTimer = undefined;
        return;
      }
      // Other players accepting sends more updates; keep the timer already running
      // instead of restarting it, or it could be pushed past the end of the check.
      if (!s.autoAccept || acceptTimer) return;
      acceptTimer = setTimeout(async () => {
        acceptTimer = undefined;
        try {
          // Re-check: the match may have been accepted manually or cancelled meanwhile.
          const now = await lcu.get<ReadyCheck>("/lol-matchmaking/v1/ready-check");
          if (now.state !== "InProgress" || now.playerResponse !== "None") return;
          // Turned off while it waited.
          if (!settings().autoAccept) return;
          await lcu.post("/lol-matchmaking/v1/ready-check/accept");
          notify.success(t("Match accepted automatically"));
        } catch (e) {
          notify.error(t("Auto-accept failed"), errorMessage(e));
        }
      }, Math.max(0, s.acceptDelay) * 1000);
    }

    // Session updates that arrive while one is being handled are kept (latest
    // wins) and handled right after, instead of being dropped. Dropping them made
    // auto-ban wait until the next update, e.g. the user clicking a champion.
    let queued: ChampSelectSession | null = null;

    async function onSession(session: ChampSelectSession | null) {
      if (!session) return;
      if (busy) {
        queued = session;
        return;
      }
      // Your lane's own lists, where it has them.
      const s = forLane(settings(), session.myTeam.find((p) => p.cellId === session.localPlayerCellId)?.assignedPosition);
      if (!wantsSession(s)) return;
      busy = true;
      try {
        const gameKey = session.gameId ?? 0;

        if (s.autoChat && chatFor !== gameKey && s.chatLines.trim()) {
          chatFor = gameKey;
          void sendChat(gameKey);
        }

        if (s.autoSpells && spellsDoneFor !== gameKey) {
          spellsDoneFor = gameKey;
          await lcu.patch("/lol-champ-select/v1/session/my-selection", { spell1Id: s.spell1, spell2Id: s.spell2 }).catch(() => {
            // The client can be busy as champion select opens: a few tries more, then the mode doesn't take them.
            if (++spellTries < 5) spellsDoneFor = null;
          });
        }

        // Auto runes: the champion you hover or locked in gets this patch's best page right away,
        // and it follows your changes (another champion, your lane opponent picking). Hovering
        // waits a moment, so browsing champions doesn't write a page for each.
        if (s.autoRunes) {
          if (startPage?.game !== gameKey) startPage = { game: gameKey, page: currentPage() };
          const me = session.myTeam.find((p) => p.cellId === session.localPlayerCellId);
          const { id: championId, locked } = myChampion(session);
          const opponentId = championId ? await laneOpponent(session, me?.assignedPosition) : undefined;
          // Every champion that shows on either side can change what suits the draft.
          const teams = { allies: [...allyChampions(session)].sort(), enemies: session.theirTeam.map((p) => p.championId).filter((id) => id > 0).sort() };
          const key = championId ? `${gameKey}:${championId}:${opponentId ?? 0}:${teams.enemies.join(",")}:${teams.allies.join(",")}` : null;
          if (championId > 0 && key !== runesDoneFor && key !== runesPendingFor) {
            clearTimeout(runesTimer);
            runesPendingFor = key;
            runesTimer = setTimeout(
              () => void applyAutoRunes(session, key!, championId, locked, me?.assignedPosition, opponentId, teams),
              // Bench cards can be swapped through quickly.
              locked ? (session.benchEnabled ? 500 : 0) : 900,
            );
          }
        }

        // Auto item set: like the runes, after lock-in and again against the lane opponent.
        if (s.autoItemSet) {
          const me = session.myTeam.find((p) => p.cellId === session.localPlayerCellId);
          const { id: championId, locked } = myChampion(session);
          const mine = locked && championId > 0;
          const opponentId = mine ? await laneOpponent(session, me?.assignedPosition) : undefined;
          const enemies = session.theirTeam.map((p) => p.championId).filter((id) => id > 0);
          const key = mine ? `${gameKey}:${championId}:${opponentId ?? 0}:${enemies.length}` : null;
          if (mine && key !== itemSetDoneFor) {
            itemSetDoneFor = key;
            void writeAutoItemSet(championId, normalizeLane(me?.assignedPosition), opponentId, enemies, gameKey);
          }
        }

        // Dodge when the first champion of the pick list was banned (by anyone),
        // before anything was locked in for you. Once per game.
        if (s.autoPick && s.dodgeIfPickBanned && shouldDodge(session, s.pickChampions) && dodgedFor !== gameKey) {
          dodgedFor = gameKey;
          notify.info(t("Your champion was banned: dodging"), await nameOf(baseChampionId(s.pickChampions[0]!)));
          try {
            notifyDodge(await dodgeChampSelect());
          } catch (err) {
            notify.error(t("Could not leave champion select"), errorMessage(err));
          }
          return;
        }

        // PLANNING: show the auto-pick champion as your intent right away, so
        // teammates see it (and the app's own auto-ban skips it) before bans.
        // Hovering your pick action in this phase is what sets the intent.
        if (session.timer?.phase === "PLANNING" && s.autoPick && s.pickChampions.length) {
          const pickAction = myOpenPick(session);
          const pickable = await lcu.get<number[]>("/lol-champ-select/v1/pickable-champion-ids").catch(() => [] as number[]);
          const choice = chooseIntent(session, s.pickChampions, pickable);
          // Once per game and choice (a new list shows the new choice right away).
          const key = `${gameKey}:${choice}`;
          if (pickAction && choice && intentFor !== key) {
            if (myIntent(session) === choice) intentFor = key;
            else {
              intentFor = key; // also if it fails (no toast every poll)
              try {
                await lcu.patch(`/lol-champ-select/v1/session/actions/${pickAction.id}`, { championId: choice });
                notify.info(t("Pick intent shown"), await nameOf(choice));
              } catch (err) {
                notify.error(t("Champion select automation failed"), errorMessage(err));
              }
            }
          }
        }

        if (session.benchEnabled && (s.aramTake || s.aramMost) && (await takeInAram(session, s, gameKey))) return;

        // Bans and picks only count in BAN_PICK (see actionsToHandle).
        const mine = actionsToHandle(session, (a) => handled.get(`${gameKey}:${a.id}`) === signature(s, a.type));
        if (!mine.length) return;

        for (const action of mine) {
          if (action.type === "ban" && s.autoBan && s.banChampions.length) {
            const bannable = await lcu.get<number[]>("/lol-champ-select/v1/bannable-champion-ids").catch(() => [] as number[]);
            const choice = chooseBan(session, s.banChampions, bannable);
            if (!choice) {
              tellOnce(`${gameKey}:${action.id}:${signature(s, "ban")}`, t("Auto-ban skipped"), t("None of your champions can be banned."));
            } else {
              handled.set(`${gameKey}:${action.id}`, signature(s, "ban"));
              try {
                await completeAction(action.id, choice, true);
                notify.success(t("Banned automatically"), await nameOf(choice));
              } catch (err) {
                handled.delete(`${gameKey}:${action.id}`); // try again on the next update or poll
                throw err;
              }
            }
          } else if (action.type === "pick" && s.autoPick && s.pickChampions.length) {
            // Where a mode offers a few champions, the client still lists every one as pickable: only the offer counts.
            const few = !!session.allowSubsetChampionPicks;
            const pickable = await lcu.get<number[]>(few ? CARDS : "/lol-champ-select/v1/pickable-champion-ids").catch(() => null);
            // No answer isn't "none", nor is an offer not dealt yet: asked again with the next update.
            if (!pickable || (few && pickable.length === 0)) continue;
            const choice = choosePick(session, s.pickChampions, pickable);
            if (choice) {
              handled.set(`${gameKey}:${action.id}`, signature(s, "pick"));
              try {
                await completeAction(action.id, choice, s.lockIn);
                notify.success(s.lockIn ? t("Locked in automatically") : t("Hovered automatically"), await nameOf(choice));
              } catch (err) {
                handled.delete(`${gameKey}:${action.id}`);
                throw err;
              }
            } else {
              tellOnce(`${gameKey}:${action.id}:${signature(s, "pick")}`, t("Auto-pick skipped"), t("None of your champions are available."));
            }
          }
        }
      } catch (e) {
        notify.error(t("Champion select automation failed"), errorMessage(e));
      } finally {
        busy = false;
        if (queued) {
          const next = queued;
          queued = null;
          void onSession(next);
        }
      }
    }

    /**
     * Hover, then lock, then check that it took. In a custom Tournament Draft on
     * patch 16.23, POST …/complete answered 204 but left the pick unlocked, and a
     * PATCH with completed:true is sometimes refused right at the start of a
     * phase. So each way is tried in turn until the session shows it completed.
     */
    async function completeAction(id: number, championId: number, lock: boolean) {
      await lcu.patch(`/lol-champ-select/v1/session/actions/${id}`, { championId });
      if (!lock) return;
      const attempts = [
        () => lcu.patch(`/lol-champ-select/v1/session/actions/${id}`, { championId, completed: true }),
        () => lcu.post(`/lol-champ-select/v1/session/actions/${id}/complete`),
      ];
      let lastError: unknown = null;
      for (const attempt of attempts) {
        try {
          await attempt();
          lastError = null;
        } catch (e) {
          lastError = e;
          continue;
        }
        if (await isCompleted(id)) return;
      }
      throw lastError ?? new Error(t("The client didn't lock it in."));
    }

    async function isCompleted(id: number): Promise<boolean> {
      await new Promise((r) => setTimeout(r, 300));
      const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
      const action = (session?.actions ?? []).flat().find((a) => a.id === id);
      // No session or action any more: the phase moved on, nothing left to do.
      return !action || action.completed;
    }

    /**
     * Game invites: accept or decline pending ones, as set on the Friends page.
     * Endpoints listed by /help on patch 16.23: GET /lol-lobby/v2/received-invitations,
     * POST …/{invitationId}/accept and …/decline. Accepting is skipped while you're
     * queued, in champion select or in a game, so an invite never pulls you out.
     */
    async function onInvites(list: { invitationId: string; state: string; fromSummonerName?: string; fromGameName?: string }[] | null) {
      const action = useAutomation.getState().inviteAction;
      if (action === "off" || !list) return;
      const pending = list.filter((i) => i.state === "Pending" && !answeredInvites.has(i.invitationId));
      if (!pending.length) return;
      if (action === "accept") {
        const phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null);
        if (!mayJoin(phase)) return;
      }
      for (const inv of pending) {
        // The client tells of one invite more than once: answered while the phase was asked for.
        if (answeredInvites.has(inv.invitationId)) continue;
        answeredInvites.add(inv.invitationId);
        const who = inv.fromGameName || inv.fromSummonerName || "";
        try {
          await lcu.post(`/lol-lobby/v2/received-invitations/${encodeURIComponent(inv.invitationId)}/${action}`);
          notify.info(action === "accept" ? t("Invite accepted automatically") : t("Invite declined automatically"), who || undefined);
        } catch (e) {
          notify.error(action === "accept" ? t("Could not accept the invite") : t("Could not decline the invite"), errorMessage(e));
        }
        if (action === "accept") break; // one lobby at a time
      }
    }

    // Safety net for missed WebSocket events. The gameflow phase comes from its
    // WebSocket event; the client is only asked every 1.5 s while a ready check
    // or champion select is on (so automation never waits on a click), and now
    // and then otherwise in case an event was missed.
    let phase: string | null = null;
    let tick = 0;
    const ACTIVE = ["ReadyCheck", "ChampSelect"];
    const poll = setInterval(async () => {
      tick++;
      const s = settings();
      const wantsSelect = wantsSession(s);
      if (useConnection.getState().status.state !== "connected") {
        phase = null;
        return;
      }
      // Invites arrive as events too; this only catches a missed one (every 9 s).
      if (s.inviteAction !== "off" && tick % 6 === 0) void onInvites(await lcu.get<Parameters<typeof onInvites>[0]>("/lol-lobby/v2/received-invitations").catch(() => null));
      if (!s.autoAccept && !wantsSelect) return;
      if (phase === null || ACTIVE.includes(phase) || tick % 10 === 0) phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null);
      if (phase === "ReadyCheck" && s.autoAccept) {
        onReadyCheck(await lcu.get<ReadyCheck>("/lol-matchmaking/v1/ready-check").catch(() => null));
      } else if (phase === "ChampSelect" && wantsSelect && !busy) {
        const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
        if (session) void onSession(session);
      }
    }, 1500);

    if (isTauri()) void subscribe(["/lol-perks/v1/currentpage", CARDS]).catch(() => undefined);
    const off = addListener((e: LcuEvent) => {
      if (e.uri === "/lol-gameflow/v1/gameflow-phase") phase = typeof e.data === "string" ? e.data : null;
      if (e.uri === "/lol-lobby/v2/received-invitations" && e.eventType !== "Delete") void onInvites(e.data as Parameters<typeof onInvites>[0]);
      else if (e.uri === "/lol-perks/v1/currentpage" && phase === "ChampSelect") {
        // Who changed the runes can only be told from the order of these lines (ours, by hand, or somebody else).
        const page = e.data as (RunePage & { recommendationChampionId?: number }) | null;
        if (page?.id) logInfo(`runes: page ${page.id}${page.name === APP_RUNE_PAGE ? " (Hexcore)" : ""}${page.isTemporary ? " temporary" : ""}, recommended for ${page.recommendationChampionId ?? 0}, by hand for ${runesByHand() ?? 0}: ${page.selectedPerkIds?.join()}`);
        void keepRunes(page);
      }
      // The cards come a moment after the draft opened: chosen at once, not at the next look.
      else if (e.uri === CARDS && e.eventType !== "Delete" && (settings().aramTake || settings().aramMost)) void lookAgain();
      else if (e.uri === "/lol-matchmaking/v1/ready-check") onReadyCheck(e.eventType === "Delete" ? null : (e.data as ReadyCheck));
      else if (e.uri === "/lol-champ-select/v1/session") {
        if (e.eventType === "Delete") {
          // Champion select is over: forget everything done in it. Keys use the
          // game id, which can be 0 in some modes, so without this the next
          // champion select would look already handled.
          handled.clear();
          nothingFor.clear();
          spellTries = 0;
          putBacks = 0;
          chatFor = null;
          spellsDoneFor = null;
          runesDoneFor = null;
          runesPendingFor = null;
          runesWroteIn = null;
          startPage = null;
          markRunesByHand(null);
          lastRunes.perkIds = null;
          clearTimeout(runesTimer);
          itemSetDoneFor = null;
          dodgedFor = null;
          intentFor = null;
          clearTimeout(aramAgain);
          aram = freshAram(-1);
          mostPlayed = null;
        } else void onSession(e.data as ChampSelectSession);
      }
    });
    // Any setting changed during champion select: act on it now instead of at
    // the next poll (a new ban or pick list, lock in, an option turned on…).
    let kick: ReturnType<typeof setTimeout> | undefined;
    const offSettings = useAutomation.subscribe((now, before) => {
      // Turned on again: act on the current champion even if it was done before.
      if (now.autoRunes && !before.autoRunes) {
        runesDoneFor = null;
        runesWroteIn = null;
        startPage = null;
        markRunesByHand(null);
      }
      if (now.autoItemSet && !before.autoItemSet) itemSetDoneFor = null;
      clearTimeout(kick);
      // Short debounce: typing in a field or picking from a list sends several changes.
      kick = setTimeout(async () => {
        if (useConnection.getState().status.state !== "connected") return;
        const phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null);
        if (phase !== "ChampSelect") return;
        const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
        if (session) void onSession(session);
      }, 250);
    });
    // Spells changed in the app (or auto spells turned on) during champion select:
    // send them to the client right away instead of only once at the start.
    const offSpells = useAutomation.subscribe((now, before) => {
      if (!now.autoSpells) return;
      if (now.spell1 === before.spell1 && now.spell2 === before.spell2 && before.autoSpells) return;
      void (async () => {
        const phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null);
        if (phase !== "ChampSelect") return;
        try {
          await lcu.patch("/lol-champ-select/v1/session/my-selection", { spell1Id: now.spell1, spell2Id: now.spell2 });
        } catch (e) {
          notify.error(t("Could not change summoner spells"), errorMessage(e));
        }
      })();
    });
    return () => {
      off();
      offSpells();
      offSettings();
      clearTimeout(kick);
      clearTimeout(aramAgain);
      clearTimeout(runesTimer);
      clearTimeout(acceptTimer);
      clearInterval(poll);
    };
  }, [addListener]);
}
