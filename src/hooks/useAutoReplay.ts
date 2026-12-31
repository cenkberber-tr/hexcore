// Downloads the replay of a game that just ended, if Settings › Replays says so. Riot has it ready a
// little after the game, so it is asked for until it is there. Run by the Engine; what it says goes to
// every UI as an event.
import { useEffect } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { isS, wantsReplay } from "@/lib/autoReplay";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe, type LcuEvent } from "@/lib/lcu";
import { logInfo } from "@/lib/log";
import { downloadReplay, prepareReplay, type ReplayConfiguration } from "@/lib/replays";
import type { GameflowSession } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

const BLOCK = "/lol-end-of-game/v1/eog-stats-block";
const NEWS = "hexcore://auto-replay";
const EVERY_MS = 15_000;
/** The client itself gives a replay up after half an hour. */
const TRIES = 120;
/** The grade comes with the end of game screen; after two minutes there won't be one. */
const GRADE_TRIES = 8;

interface Block {
  gameId: number;
  gameLength: number;
  gameType?: string;
  gameEndedInEarlySurrender?: boolean;
  endOfGameTimestamp?: number;
}

export function useAutoReplayEngine() {
  const addListener = useConnection((s) => s.addListener);
  const epoch = useConnection((s) => s.epoch);
  useEffect(() => {
    if (!isTauri()) return;
    let over = false;
    const seen = new Set<number>();
    const wait = () => new Promise((r) => setTimeout(r, EVERY_MS));
    const choice = () => useSettings.getState().autoReplay;

    async function gradeOf(gameId: number): Promise<string | undefined> {
      for (let i = 0; i < GRADE_TRIES && !over; i++) {
        const m = await lcu.get<{ gameId: number; grade?: string }>("/lol-end-of-game/v1/champion-mastery-updates").catch(() => null);
        if (m?.gameId === gameId && m.grade) return m.grade;
        const n = await lcu.get<{ gameId: number; playerGrade?: string }>("/lol-champion-mastery/v1/notifications").catch(() => null);
        if (n?.gameId === gameId && n.playerGrade) return n.playerGrade;
        await wait();
      }
      return undefined;
    }

    async function keep(b: Block) {
      const endedAt = b.endOfGameTimestamp || Date.now();
      const flow = await lcu.get<GameflowSession>("/lol-gameflow/v1/session").catch(() => null);
      const queueId = flow?.gameData?.queue?.id ?? 0;
      const gameType = b.gameType ?? "MATCHED_GAME";
      const wanted = wantsReplay(choice(), { gameType, queueId, remake: !!b.gameEndedInEarlySurrender });
      if (wanted === "no" || (wanted === "grade" && !isS(await gradeOf(b.gameId)))) return;
      let asked = false;
      for (let i = 0; i < TRIES && !over && choice() !== "off"; i++) {
        const config = await lcu.get<ReplayConfiguration>("/lol-replays/v1/configuration").catch(() => null);
        if (config?.isReplaysEnabled && !config.isPlayingGame && !config.isPlayingReplay && !config.isPatching && !config.isInTournament) {
          const { state } = await prepareReplay({ gameId: b.gameId, gameVersion: config.gameVersion, gameType, queueId, gameCreation: endedAt - b.gameLength * 1000, gameDuration: b.gameLength });
          if (state === "watch") {
            // Already there before: the player downloaded it by hand.
            if (asked) void emit(NEWS, null).catch(() => undefined);
            return;
          }
          if (state === "lost" || state === "unsupported" || state === "incompatible") return logInfo(`auto replay: ${state}`);
          if (state === "download" || state === "error") {
            await downloadReplay(b.gameId);
            asked = true;
          }
        }
        await wait();
      }
    }

    function onBlock(b: Block | null) {
      if (!b?.gameId || seen.has(b.gameId)) return;
      seen.add(b.gameId);
      if (choice() !== "off") void keep(b).catch((e) => logInfo(`auto replay: ${errorMessage(e)}`));
    }
    void subscribe([BLOCK]).catch(() => undefined);
    const off = addListener((e: LcuEvent) => {
      if (e.uri === BLOCK && e.eventType !== "Delete") onBlock(e.data as Block);
    });
    // The client closes during a game on some computers: the end of the game is then only found here.
    void lcu.get<Block>(BLOCK).then(onBlock).catch(() => undefined);
    return () => {
      over = true;
      off();
    };
  }, [addListener, epoch]);
}

/** In every UI. */
export function useAutoReplayNews() {
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen(NEWS, () => notify.success(t("Replay downloaded"), t("Watch it from Match History until the next patch.")));
    return () => void off.then((f) => f());
  }, []);
}
