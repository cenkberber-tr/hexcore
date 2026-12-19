// A sign-in started from the Accounts page. Once League connects afterwards,
// the signed-in account's Riot ID and PUUID are attached to that entry
// (hooks/useAccountLink.ts), so hand-added accounts fill themselves in.
import { create } from "zustand";
import type { PageId } from "./navigation";

interface AccountLoginStore {
  /** Account being signed in to (busy while the Riot Client form is filled). */
  busyId: string | null;
  /** Waiting for League to connect as this account; epoch = connection epoch at the start. */
  pending: { id: string; epoch: number } | null;
  /** Where to go once that sign-in is done (e.g. the Store's Mythic Shop). */
  redirect: { accountId: string; page: PageId; view: Record<string, unknown> } | null;
  /** Sign in to this account as soon as the Accounts page is open (quick sign-in from the welcome screen). */
  quick: string | null;
  set: (s: Partial<Pick<AccountLoginStore, "busyId" | "pending" | "redirect" | "quick">>) => void;
}

export const useAccountLogin = create<AccountLoginStore>((set) => ({
  busyId: null,
  pending: null,
  redirect: null,
  quick: null,
  set: (s) => set(s),
}));
