import { useEffect, useState } from "react";
import type { ChampionTraits } from "@/lib/enemyIntel";
import { loadGameData } from "@/lib/gameData";
import { useLang } from "@/i18n";

/** The game's own data of these champions (lib/enemyIntel.ts), as it arrives. */
export function useTraits(ids: number[]): (ChampionTraits | undefined)[] {
  const lang = useLang();
  const [known, setKnown] = useState<Map<number, ChampionTraits>>(new Map());
  const key = ids.join();
  useEffect(() => {
    let alive = true;
    for (const id of ids)
      void loadGameData<ChampionTraits>(`champions/${id}.json`, lang)
        .then((c) => alive && setKnown((m) => (m.get(id) === c ? m : new Map(m).set(id, c))))
        .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang]);
  return ids.map((id) => known.get(id));
}
