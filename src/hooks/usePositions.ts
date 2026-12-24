// The positions each champion is mostly played in, as the client's own pages use them. The client
// ships the table inside its statistics script, so it is read from there; until it is here (or
// without a connection) the app's own lane lists stand in.
import { useEffect, useMemo, useState } from "react";
import { useChampions } from "./useGameData";
import { parsePositions, type Position } from "@/lib/championGroups";
import { aliasFitsLane, LANES } from "@/lib/laneMeta";

const SCRIPT = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champion-statistics/global/default/rcp-fe-lol-champion-statistics.js";
let table: Map<number, Position[]> | null = null;
let asked: Promise<void> | null = null;

const load = () =>
  (asked ??= fetch(SCRIPT)
    .then(async (r) => {
      const found = r.ok ? parsePositions(await r.text()) : null;
      if (found?.size) table = found;
      else asked = null;
    })
    .catch(() => void (asked = null)));

export function usePositions(): ReadonlyMap<number, Position[]> {
  const [own, setOwn] = useState(table);
  const champions = useChampions();
  useEffect(() => {
    if (table) return;
    let alive = true;
    void load().then(() => alive && table && setOwn(table));
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => {
    if (own) return own;
    const out = new Map<number, Position[]>();
    for (const c of champions?.values() ?? [])
      out.set(c.id, LANES.filter((l) => aliasFitsLane(c.alias, l, c.roles)).map((l) => (l === "utility" ? "support" : l)));
    return out;
  }, [own, champions]);
}
