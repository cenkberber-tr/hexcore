// Attaches the real Riot ID/PUUID (and session, if remembered) to the account
// that was just signed in to from the Accounts page.
import { closeAccounts } from "@/stores/accountsDialog";
import { useEffect } from "react";
import { accounts, takeSnapshot } from "@/lib/accounts";
import { lcu } from "@/lib/lcu";
import type { CurrentSummoner, RegionLocale } from "@/lib/types";
import { useAccountLogin } from "@/stores/accountLogin";
import { useNav } from "@/stores/navigation";
import { useConnection } from "@/stores/connection";
import { useLcuQuery } from "./useLcuQuery";

export function useAccountLink() {
  const pending = useAccountLogin((s) => s.pending);
  const epoch = useConnection((s) => s.epoch);
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });

  useEffect(() => {
    if (!pending || !connected || epoch <= pending.epoch || !me?.puuid) return;
    const id = setTimeout(async () => {
      try {
        const region = await lcu.get<RegionLocale>("/riotclient/region-locale").catch(() => null);
        await accounts.link(pending.id, { puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, region: region?.region ?? "" });
        await accounts.setSnapshot(me.puuid, await takeSnapshot(me, Date.now())).catch(() => undefined);
        window.dispatchEvent(new Event("accounts-changed"));
      } finally {
        // A page asked to be opened once this account is in (e.g. its Mythic Shop).
        const { redirect } = useAccountLogin.getState();
        useAccountLogin.getState().set({ pending: null, redirect: null });
        if (redirect?.accountId === pending.id) {
          closeAccounts();
          useNav.getState().go(redirect.page);
          for (const [k, v] of Object.entries(redirect.view)) useNav.getState().setView(k, v, false);
        }
      }
    }, 3000);
    return () => clearTimeout(id);
  }, [pending, epoch, connected, me]);
}
