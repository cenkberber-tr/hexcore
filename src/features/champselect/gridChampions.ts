// What the client's champion grid knows about each champion: whether it is turned off for now, and
// the lanes you made it a favourite for. The favourites are the client's own, so both show the same.
import { useEffect, useMemo, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import type { Lane } from "@/lib/laneMeta";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

interface GridChampion {
  id: number;
  disabled?: boolean;
  freeToPlay?: boolean;
  /** Free to play in this queue, where that differs. */
  freeToPlayForQueue?: boolean;
  owned?: boolean;
  positionsFavorited?: string[];
}

const GRID = "/lol-champ-select/v1/all-grid-champions";
/** The client's name for a lane here: its "utility" is "support". */
const POSITION: Record<Lane, string> = { top: "top", jungle: "jungle", middle: "middle", bottom: "bottom", utility: "support" };

export interface GridChampions {
  disabled(id: number): boolean;
  /** Playable this week because it is in the free rotation. */
  free(id: number): boolean;
  /** Favourite for that lane, or for any without one. */
  favourite(id: number, lane?: Lane | null): boolean;
  toggle(id: number, lane: Lane): Promise<void>;
  /** The live list has arrived (or this is the sample): favourites can be changed. */
  ready: boolean;
}

export function useGridChampions(sample: boolean): GridChampions {
  const { data, refetch } = useLcuQuery<GridChampion[]>(sample ? null : GRID, { retry: false });
  // A change shows at once; the client's own list then takes over.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!sample) setChanged({});
  }, [data, sample]);
  const byId = useMemo(() => new Map((Array.isArray(data) ? data : []).map((c) => [c.id, c])), [data]);
  const has = (id: number, lane: Lane) => changed[`${id}:${lane}`] ?? !!byId.get(id)?.positionsFavorited?.includes(POSITION[lane]);
  return {
    ready: sample || byId.size > 0,
    disabled: (id) => !!byId.get(id)?.disabled,
    free: (id) => !!(byId.get(id)?.freeToPlay || byId.get(id)?.freeToPlayForQueue),
    favourite: (id, lane) => (lane ? has(id, lane) : (Object.keys(POSITION) as Lane[]).some((l) => has(id, l))),
    async toggle(id, lane) {
      const key = `${id}:${lane}`;
      setChanged((c) => ({ ...c, [key]: !has(id, lane) }));
      if (sample) return;
      try {
        await lcu.post(`/lol-champ-select/v1/toggle-favorite/${id}/${POSITION[lane]}`);
        await refetch();
      } catch (e) {
        setChanged(({ [key]: _, ...rest }) => rest);
        notify.error(t("Could not save your favorite"), errorMessage(e));
      }
    },
  };
}
