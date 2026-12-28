// Dev app only: previews the in-game / reconnect / waiting-for-stats overlay.
import type { InGameMode } from "@/lib/inGame";
import { useInGame } from "@/stores/inGame";

const SR_BG =
  "/lol-game-data/assets/content/src/leagueclient/gamemodeassets/classic_sru/img/gameflow-background.jpg";

export function startArenaSample() {
  useInGame.getState().setDismissed(false);
  useInGame.getState().setSample({ mode: "in-progress", mapName: "Rings of Wrath", queueName: "Arena 3x6", arena: true });
}

export function startInGameSample(mode: InGameMode = "in-progress") {
  useInGame.getState().setDismissed(false);
  useInGame.getState().setSample({
    mode,
    mapName: "Summoner's Rift",
    mapBg: SR_BG,
    queueName: "Ranked Solo/Duo",
  });
}
