// Runs with the app's engine: knows who is signed in, and puts the automation profile in use that the
// open mode or the account asks for. What it changes is sent on to the UI inside the client.
import { useEffect } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { modeKind, wantedProfile } from "@/lib/automationRules";
import { shareStore } from "@/lib/clientBridge";
import type { CurrentSummoner, GameflowSession } from "@/lib/types";
import { useAccountSettings } from "@/stores/accountSettings";
import { useAutomationProfiles } from "@/stores/automationProfiles";
import { notify } from "@/stores/notifications";
import { useFeature } from "@/stores/premium";
import { t } from "@/i18n";

const SESSION = "/lol-gameflow/v1/session";
const ME = "/lol-summoner/v1/current-summoner";

export function usePersonalEngine() {
  const { data: me } = useLcuQuery<CurrentSummoner>(ME, { refetchOn: [ME] });
  const { data: flow } = useLcuQuery<GameflowSession>(SESSION, { retry: false, refetchOn: [SESSION] });
  useEffect(() => {
    if (!me?.puuid || useAccountSettings.getState().current === me.puuid) return;
    useAccountSettings.getState().setCurrent(me.puuid);
    shareStore("hexcore.account-settings");
  }, [me?.puuid]);

  const profilesOpen = useFeature("automationProfiles");
  const accountsOpen = useFeature("accountSettings");
  const account = useAccountSettings((s) => (accountsOpen && s.current ? (s.accounts[s.current]?.automation ?? null) : null));
  // "None" keeps the last lobby's queue for a moment; only an open lobby and what follows count.
  const mode = flow && flow.phase !== "None" ? modeKind(flow.gameData?.queue) : null;
  // The rules of who gets what: a mode given to another profile counts at once.
  const modes = useAutomationProfiles((s) => s.profiles.map((p) => `${p.id}:${p.modes.join("+")}`).join(","));
  useEffect(() => {
    if (!profilesOpen) return;
    const state = useAutomationProfiles.getState();
    const want = wantedProfile(state, mode, account);
    if (!want) return;
    state.use(want, false);
    shareStore("hexcore.automation");
    shareStore("hexcore.automation-profiles");
    const name = useAutomationProfiles.getState().profiles.find((p) => p.id === want)?.name;
    notify.info(t("Automation profile: {name}", { name: name || t("Standard") }));
  }, [profilesOpen, mode, account, modes]);
}
