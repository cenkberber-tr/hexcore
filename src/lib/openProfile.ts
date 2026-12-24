// Opens a player's profile (Profile › Overview), from anywhere. A player who hid their profile
// gets the client's "Private Player" dialog instead (features/profile/PrivateProfileDialog).
import { create } from "zustand";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { lcu } from "@/lib/lcu";
import { useNav } from "@/stores/navigation";

/** The player whose hidden profile was asked for, while the dialog is up. */
export const usePrivateProfile = create<{ name: string | null; hide(): void }>((set) => ({ name: null, hide: () => set({ name: null }) }));

/** Whether they hid it. Riot can switch the setting off for everyone; unknown counts as open. */
export async function isPrivateProfile(puuid: string): Promise<boolean> {
  const [on, who] = await Promise.all([
    lcu.get<unknown>("/lol-summoner/v1/profile-privacy-enabled").catch(() => null),
    lcu.get<{ privacy?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(puuid)}`).catch(() => null),
  ]);
  return on === "ENABLED" && who?.privacy === "PRIVATE";
}

let asked = 0;

/** Your own profile without a player. */
export async function openProfile(player?: SearchedPlayer): Promise<void> {
  const turn = ++asked;
  if (player && (await isPrivateProfile(player.puuid))) {
    if (turn === asked) usePrivateProfile.setState({ name: player.riotId.split("#")[0] || player.riotId });
    return;
  }
  // Another profile was asked for meanwhile.
  if (turn !== asked) return;
  if (useNav.getState().page !== "profile") useNav.getState().go("profile");
  useNav.getState().setView("player", player);
}
