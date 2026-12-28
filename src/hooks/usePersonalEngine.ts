// Runs with the app's engine: knows who is signed in, for the theme the account brings with it, and
// tells the UI inside the client.
import { useEffect } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { shareStore } from "@/lib/clientBridge";
import type { CurrentSummoner } from "@/lib/types";
import { useAccountSettings } from "@/stores/accountSettings";

const ME = "/lol-summoner/v1/current-summoner";

export function usePersonalEngine() {
  const { data: me } = useLcuQuery<CurrentSummoner>(ME, { refetchOn: [ME] });
  useEffect(() => {
    if (!me?.puuid || useAccountSettings.getState().current === me.puuid) return;
    useAccountSettings.getState().setCurrent(me.puuid);
    shareStore("hexcore.account-settings");
  }, [me?.puuid]);
}
