// The accounts the panel lists: the saved ones, and the one signed in now even if it isn't saved.
import { useEffect, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accounts as saved, type SavedAccount } from "@/lib/accounts";
import { isTauri } from "@/lib/lcu";
import type { CurrentSummoner } from "@/lib/types";

export interface AccountRow {
  puuid: string;
  name: string;
  icon: number | null;
}

export function useAccountRows(): AccountRow[] {
  const [list, setList] = useState<SavedAccount[]>([]);
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  useEffect(() => {
    if (!isTauri()) return;
    const read = () => void saved.list().then(setList).catch(() => undefined);
    read();
    window.addEventListener("accounts-changed", read);
    return () => window.removeEventListener("accounts-changed", read);
  }, []);
  const rows = list.filter((a) => a.puuid).map((a) => ({ puuid: a.puuid, name: a.label || `${a.gameName}#${a.tagLine}`, icon: a.snapshot?.profileIconId ?? null }));
  if (me?.puuid && !rows.some((r) => r.puuid === me.puuid)) rows.unshift({ puuid: me.puuid, name: `${me.gameName}#${me.tagLine}`, icon: me.profileIconId });
  return rows;
}
