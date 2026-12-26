// The client's own settings, read and saved where the client's Settings window does it. A change
// shows at once and what the client then holds takes over.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { gameDefaults, mergeGame, settleGame, type GameKey, type GameSchema, type GameSettings } from "@/lib/clientSettings";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const couldNot = (e: unknown) => notify.error(t("Couldn't save the client's setting"), errorMessage(e));

export interface Prefs<T> {
  values: Partial<T>;
  save: (change: Partial<T>) => Promise<void>;
}

/** One entry of the client's preferences: kept with the account, or on this computer. */
export function usePrefs<T extends object>(scope: "account" | "local", entry: string, schemaVersion: number): Prefs<T> {
  const path = scope === "local" ? `/lol-settings/v1/local/${entry}` : `/lol-settings/v2/account/LCUPreferences/${entry}`;
  const { data, refetch } = useLcuQuery<{ data?: Partial<T> | null }>(path, { retry: false, keep: true, refetchOn: [path] });
  const [draft, setDraft] = useState<Partial<T>>({});
  const save = useCallback(
    async (change: Partial<T>) => {
      setDraft((d) => ({ ...d, ...change }));
      try {
        await lcu.patch(path, { schemaVersion, data: change });
      } catch (e) {
        couldNot(e);
      }
      await refetch();
      // Unless it was changed again meanwhile.
      setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => !(k in change) || v !== change[k as keyof T])) as Partial<T>);
    },
    [path, schemaVersion, refetch],
  );
  const values = useMemo(() => ({ ...data?.data, ...draft }) as Partial<T>, [data, draft]);
  return { values, save };
}

const GAME = "/lol-game-settings/v1/game-settings";
const GAME_SAVED = "/lol-settings/v2/account/GamePreferences/game-settings";

export interface GamePrefs {
  get: (k: GameKey) => unknown;
  set: (k: GameKey, value: unknown) => void;
  save: (change: GameSettings) => Promise<void>;
  /** Puts these back to the game's own defaults. */
  reset: (keys: GameKey[]) => Promise<void>;
}

/** The game's settings, as the client holds them for the account. */
export function useGameSettings(): GamePrefs {
  const { data, refetch } = useLcuQuery<GameSettings>(GAME, { retry: false, keep: true, refetchOn: [GAME] });
  const { data: schema } = useLcuQuery<GameSchema>(`${GAME}-schema`, { retry: false, keep: true });
  const [draft, setDraft] = useState<GameSettings>({});
  // Once the client holds a change, its word counts: the game (or the client) can change it again.
  useEffect(() => {
    if (data) setDraft((d) => settleGame(d, data));
  }, [data]);
  const save = useCallback(
    async (change: GameSettings) => {
      setDraft((d) => mergeGame(d, change));
      try {
        await lcu.patch(GAME_SAVED, { schemaVersion: 1, data: change });
      } catch (e) {
        couldNot(e);
        setDraft({});
      }
      await refetch();
    },
    [refetch],
  );
  return useMemo(() => {
    const all = mergeGame(data ?? {}, draft);
    return {
      get: ({ section, key }) => all[section]?.[key] ?? schema?.[section]?.[key]?.default,
      set: ({ section, key }, value) => void save({ [section]: { [key]: value } }),
      save,
      reset: (keys) => save(gameDefaults(schema ?? {}, keys)),
    };
  }, [data, draft, schema, save]);
}
