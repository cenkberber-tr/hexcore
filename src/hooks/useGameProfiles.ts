// Puts a setting profile on by itself for the champion you locked or the mode, before the game starts,
// and what was there before back after it. Run by the Engine in Hexcore's own window; what it says goes
// to every UI as an event.
import { useEffect } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { myChampion } from "@/lib/champSelectLogic";
import { readValues, writeValues } from "@/lib/gameProfileClient";
import { changesTo, isEmpty, modeOf, profileFor, valuesBefore, valuesToPutBack } from "@/lib/gameProfiles";
import { isTauri, lcu, type LcuEvent } from "@/lib/lcu";
import { logInfo } from "@/lib/log";
import { errorMessage } from "@/lib/format";
import type { ChampSelectSession, CurrentSummoner, GameflowSession } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useGameProfiles, useSwapped } from "@/stores/gameProfiles";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const NEWS = "hexcore://game-profile";
const PHASE = "/lol-gameflow/v1/gameflow-phase";
/** A trade or a reroll right after another: only the last champion counts. */
const SETTLE_MS = 700;
/** The client takes the game's own changes over as it ends; the old values go on top of them, and are looked at once more. */
const AFTER_GAME_MS = [4000, 12_000];
/** Nothing of a game is on any more. */
const OVER = new Set(["None", "Lobby", "Matchmaking", "ReadyCheck", "PreEndOfGame", "EndOfGame"]);

export function useGameProfileEngine() {
  const addListener = useConnection((s) => s.addListener);
  const epoch = useConnection((s) => s.epoch);
  useEffect(() => {
    if (!isTauri()) return;
    let over = false;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let later: ReturnType<typeof setTimeout>[] = [];
    let doneFor = "";
    // One after the other: a profile is never put on while the one before is being taken off.
    let queue: Promise<unknown> = Promise.resolve();
    const inTurn = (work: () => Promise<void>) => (queue = queue.then(() => (over ? undefined : work())).catch((e) => logInfo(`game profiles: ${errorMessage(e)}`)));
    const me = () => lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner").then((x) => x.puuid);

    /** `last`: the values are not needed after this. */
    async function putBack(last: boolean) {
      const { swapped } = useSwapped.getState();
      if (!swapped || (await me()) !== swapped.puuid) return;
      const back = valuesToPutBack(swapped.before, swapped.applied, await readValues());
      if (!isEmpty(back)) {
        await writeValues(back);
        logInfo("game profiles: the settings from before are back");
      }
      if (last) useSwapped.setState({ swapped: null });
    }

    async function putOnFor(championId: number) {
      const { profiles } = useGameProfiles.getState();
      if (!useSwapped.getState().swapped && !profiles.some((p) => p.champions.length || p.modes.length)) return;
      const flow = await lcu.get<GameflowSession>("/lol-gameflow/v1/session");
      // The game reads its settings as it starts: later is too late.
      if (flow.phase !== "ChampSelect" && flow.phase !== "GameStart") return;
      const profile = profileFor(profiles, championId, modeOf(flow.gameData?.queue?.gameMode || flow.map?.gameMode));
      const { swapped } = useSwapped.getState();
      if (swapped && swapped.profileId === profile?.id) return;
      if (swapped) await putBack(true);
      if (!profile) return;
      const now = await readValues();
      const applied = changesTo(profile, now);
      if (isEmpty(applied)) return;
      // Kept first: should anything go wrong after this, the old values are known.
      useSwapped.setState({ swapped: { puuid: await me(), profileId: profile.id, before: valuesBefore(applied, now), applied } });
      await writeValues(applied);
      void emit(NEWS, { title: t("Setting profile: {name}", { name: profile.name }), detail: t("Your own settings come back after the game.") }).catch(() => undefined);
    }

    function onSession(session: ChampSelectSession) {
      const { id, locked } = myChampion(session);
      const key = `${session.gameId}:${id}`;
      if (!id || !locked || session.isSpectating || key === doneFor) return;
      clearTimeout(settle);
      settle = setTimeout(() => {
        doneFor = key;
        void inTurn(() =>
          putOnFor(id).catch((e) => {
            void emit(NEWS, { title: t("The setting profile couldn't be put on"), detail: errorMessage(e), failed: true }).catch(() => undefined);
          }),
        );
      }, SETTLE_MS);
    }

    function onPhase(phase: string | null) {
      later.forEach(clearTimeout);
      later = [];
      if (!phase || !OVER.has(phase)) return;
      clearTimeout(settle);
      doneFor = "";
      if (!useSwapped.getState().swapped) return;
      later = AFTER_GAME_MS.map((ms, i) => setTimeout(() => void inTurn(() => putBack(i === AFTER_GAME_MS.length - 1)), ms));
    }

    const off = addListener((e: LcuEvent) => {
      if (e.uri === PHASE) onPhase(typeof e.data === "string" ? e.data : null);
      else if (e.uri === "/lol-champ-select/v1/session" && e.eventType !== "Delete") onSession(e.data as ChampSelectSession);
    });
    // Hexcore or the client was closed in between.
    void lcu
      .get<string>(PHASE)
      .then(async (phase) => {
        if (over) return;
        onPhase(phase);
        if (phase === "ChampSelect") onSession(await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session"));
      })
      .catch(() => undefined);
    return () => {
      over = true;
      off();
      clearTimeout(settle);
      later.forEach(clearTimeout);
    };
  }, [addListener, epoch]);
}

/** In every UI: shows what the engine says. */
export function useGameProfileNews() {
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<{ title: string; detail: string; failed?: boolean }>(NEWS, ({ payload }) => (payload.failed ? notify.error : notify.info)(payload.title, payload.detail));
    return () => void off.then((f) => f());
  }, []);
}
