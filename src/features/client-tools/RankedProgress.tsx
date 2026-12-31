// The ranked lobby's "Progress" tab, as in the client: the season's ranked objective on its own card.
import { useMemo } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { ObjectiveCard } from "@/features/missions/ObjectiveCard";
import { buildCategories, isDone, type RawObjectives } from "@/lib/objectives";
import type { Mission } from "@/lib/missions";

const LIVE = "/lol-missions/v1/missions";
const LIST = "/lol-objectives/v1/objectives/lol";

/** The ranked objective to show: the first still open, or the last one done. Null when there is none. */
export function useRankedObjective(ranked: boolean): Mission | null {
  const { data: live } = useLcuQuery<Mission[]>(ranked ? LIVE : null, { keep: true, refetchOn: [LIVE] });
  const { data: raw } = useLcuQuery<RawObjectives[]>(ranked ? LIST : null, { keep: true, refetchOn: ["/lol-objectives/v1/objectives", LIVE] });
  return useMemo(() => {
    if (!ranked) return null;
    const missions = buildCategories(raw, live, Date.now())
      .flatMap((c) => c.groups)
      .filter((g) => g.id.startsWith("Ranked"))
      .flatMap((g) => g.missions);
    return missions.find((m) => !isDone(m)) ?? missions[missions.length - 1] ?? null;
  }, [ranked, raw, live]);
}

export function RankedProgress({ mission }: { mission: Mission }) {
  return (
    <div className="px-[6px] pt-[6px]">
      <ObjectiveCard m={mission} hubType="NON_PASS" lit={false} slim />
    </div>
  );
}
