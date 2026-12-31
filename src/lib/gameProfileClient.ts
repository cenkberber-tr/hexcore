// Reading and writing the account's game settings and keys, for the setting profiles.
import { changesTo, isEmpty, type GameValues } from "./gameProfiles";
import type { GameSettings } from "./clientSettings";
import { lcu } from "./lcu";

const KEYS = "/lol-settings/v2/account/GamePreferences/input-settings";
const GAME = "/lol-settings/v2/account/GamePreferences/game-settings";

export async function readValues(): Promise<GameValues> {
  const [keys, game] = await Promise.all([lcu.get<{ data?: GameSettings | null }>(KEYS), lcu.get<{ data?: GameSettings | null }>(GAME)]);
  // Without them nothing could be put back.
  if (!keys?.data || !game?.data) throw new Error("The client has no game settings for this account yet.");
  return { keys: keys.data, game: game.data };
}

/** Writes only the values given; the client keeps the rest. */
export async function writeValues(v: GameValues): Promise<void> {
  if (Object.keys(v.keys).length) await lcu.patch(KEYS, { schemaVersion: 1, data: v.keys });
  if (Object.keys(v.game).length) await lcu.patch(GAME, { schemaVersion: 1, data: v.game });
}

/** Puts a profile on; false when the account had all of it already. */
export async function putOn(wanted: GameValues): Promise<boolean> {
  const change = changesTo(wanted, await readValues());
  if (isEmpty(change)) return false;
  await writeValues(change);
  return true;
}
