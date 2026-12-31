// Saved accounts (see src-tauri/src/accounts.rs): the Riot Client's
// "Stay signed in" session, encrypted with Windows DPAPI. No passwords.
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "./lcu";
import type { CurrentSummoner, InventoryItem, LootItem, RankedStats } from "./types";
import { readPersonalShop, realSkinIds, type ShopRotation } from "./shop";
import { isRealChampionId, isRealSkinId } from "./champions";
import { HIDDEN_LOOT_IDS } from "./lootNames";

export interface RankedEntry {
  queueType: string;
  tier: string;
  division: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  /** Where last season ended, and the best tier reached last season / ever. */
  previousSeasonEndTier?: string;
  previousSeasonEndDivision?: string;
  previousSeasonHighestTier?: string;
  previousSeasonHighestDivision?: string;
  highestTier?: string;
  highestDivision?: string;
}

export interface AccountSnapshot {
  takenAt: number;
  level: number;
  profileIconId: number;
  /** When League last signed in as this account (start of the current session when taken). */
  loginAt?: number;
  /** Every ranked queue the client reports (Solo/Duo, Flex, TFT…), with past-season results. */
  ranked: RankedEntry[];
  wallet: { rp?: number; be?: number; me?: number };
  champions: number[];
  skins: number[];
  chromas?: number[];
  rankedLoaded?: boolean;
  skinsLoaded?: boolean;
  /** Personal Mythic Essence shop as it was at takenAt. */
  shop?: ShopRotation[];
  /** Hextech Crafting inventory (chests, keys, shards, essences) at takenAt. */
  loot?: SavedLoot[];
}

export interface SavedLoot {
  lootId: string;
  type: string;
  name: string;
  count: number;
  tilePath: string;
}

export interface SavedAccount {
  id: string;
  /** Empty for a hand-added account that hasn't been signed in yet. */
  puuid: string;
  gameName: string;
  tagLine: string;
  label: string;
  /** Riot sign-in name (hand-added accounts). */
  username: string;
  hasPassword: boolean;
  hasSession: boolean;
  region: string;
  savedAt: number;
  snapshot?: AccountSnapshot | null;
}

export const accounts = {
  list: () => invoke<SavedAccount[]>("accounts_list"),
  remembered: () => invoke<boolean>("accounts_session_remembered"),
  saveCurrent: (identity: { puuid: string; gameName: string; tagLine: string; region: string }) =>
    invoke<SavedAccount>("accounts_save_current", { identity }),
  switchTo: (id: string) => invoke<void>("accounts_switch", { id }),
  signInNew: () => invoke<void>("accounts_sign_in_new"),
  /** Closes the client and signs out of the Riot Client; Hexcore's sign-in screen comes by itself. */
  signOut: () => invoke<void>("accounts_sign_out"),
  remove: (id: string) => invoke<void>("accounts_remove", { id }),
  setLabel: (id: string, label: string) => invoke<void>("accounts_set_label", { id, label }),
  setSnapshot: (puuid: string, snapshot: AccountSnapshot) => invoke<boolean>("accounts_set_snapshot", { puuid, snapshot }),
  /** Add (id null) or edit an account by hand. An empty password keeps the saved one. */
  saveManual: (id: string | null, account: { label: string; username: string; password: string; gameName: string; tagLine: string }) =>
    invoke<SavedAccount>("accounts_save_manual", { id, account }),
  /** Sign in: saved session if there is only that, otherwise the saved username and password. */
  /** Sign in to a saved account; League starts too unless launchLeague is false. */
  login: (id: string, verificationTimeoutSecs?: number, launchLeague = true) =>
    invoke<void>("accounts_login", { id, verificationTimeoutSecs: verificationTimeoutSecs ?? null, launchLeague }),
  /** Lets go of the sign-in under way and closes what it had opened. */
  cancelLogin: () => invoke<void>("accounts_cancel_login"),
  link: (id: string, identity: { puuid: string; gameName: string; tagLine: string; region: string }) => invoke<void>("accounts_link", { id, identity }),
  reorder: (ids: string[]) => invoke<void>("accounts_reorder", { ids }),
  /**
   * Encrypted with the passphrase (AES-256-GCM), or plain JSON when it is null;
   * a plain file holds passwords only with includePasswords. Returns how many accounts were written.
   */
  exportTo: (path: string, passphrase: string | null, includePasswords = false) => invoke<number>("accounts_export", { path, passphrase, includePasswords }),
  /** Whether the file is encrypted (needs a passphrase to import). */
  inspectImport: (path: string) => invoke<boolean>("accounts_import_inspect", { path }),
  importFrom: (path: string, passphrase: string | null) => invoke<{ added: number; updated: number }>("accounts_import", { path, passphrase }),
};

/** Read what the client shows about the signed-in account right now. */
/**
 * Keep the previous value of any part the client hadn't loaded yet, so a
 * snapshot taken right after sign-in never replaces a full one with zeros.
 */
export function mergeSnapshot(prev: AccountSnapshot | null | undefined, next: AccountSnapshot): AccountSnapshot {
  if (!prev) return next;
  return {
    ...next,
    loginAt: next.loginAt ?? prev.loginAt,
    ranked: next.rankedLoaded ? next.ranked : prev.ranked,
    rankedLoaded: next.rankedLoaded || prev.rankedLoaded,
    wallet: {
      rp: next.wallet.rp ?? prev.wallet.rp,
      be: next.wallet.be ?? prev.wallet.be,
      me: next.wallet.me ?? prev.wallet.me,
    },
    champions: next.champions.length ? next.champions : prev.champions,
    skins: next.skinsLoaded ? next.skins : prev.skins,
    chromas: next.skinsLoaded ? next.chromas : prev.chromas,
    skinsLoaded: next.skinsLoaded || prev.skinsLoaded,
    shop: next.shop?.length ? next.shop : prev.shop,
    loot: next.loot?.length ? next.loot : prev.loot,
  };
}

/** All parts were read (shop may legitimately be empty only if the client has none). */
export function snapshotComplete(s: AccountSnapshot): boolean {
  return s.wallet.be !== undefined && s.champions.length > 0 && s.ranked !== undefined && !!s.rankedLoaded && !!s.skinsLoaded && (s.shop?.length ?? 0) > 0;
}

export async function takeSnapshot(me: CurrentSummoner, loginAt?: number): Promise<AccountSnapshot> {
  const soft = <T>(p: Promise<T>) => p.catch(() => undefined);
  const [ranked, wallet, champs, skins, shop, real, loot] = await Promise.all([
    soft(lcu.get<RankedStats>("/lol-ranked/v1/current-ranked-stats")),
    soft(lcu.get<Record<string, number>>('/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]')),
    soft(lcu.get<{ id: number; ownership: { owned: boolean } }[]>("/lol-champions/v1/owned-champions-minimal")),
    soft(lcu.get<InventoryItem[]>("/lol-inventory/v2/inventory/CHAMPION_SKIN")),
    soft(readPersonalShop()),
    soft(realSkinIds()),
    soft(lcu.get<LootItem[]>("/lol-loot/v1/player-loot")),
  ]);
  // Skins count as loaded only once the list has entries (it's empty for a moment after sign-in).
  const skinsReady = !!skins && skins.length > 0;
  // Same rule as Skin Collection: no base skins, no mode variants. CHAMPION_SKIN
  // also lists chromas (same id range), so split them using CommunityDragon's skin list.
  const owned = (skins ?? []).filter((s) => s.owned && isRealSkinId(s.itemId)).map((s) => s.itemId);
  return {
    takenAt: Date.now(),
    loginAt,
    level: me.summonerLevel,
    profileIconId: me.profileIconId,
    rankedLoaded: !!ranked,
    skinsLoaded: skinsReady,
    ranked: (ranked?.queues ?? []).map((q) => {
      const x = q as typeof q & Partial<RankedEntry>;
      return {
        queueType: x.queueType,
        tier: x.tier,
        division: x.division,
        leaguePoints: x.leaguePoints,
        wins: x.wins,
        losses: x.losses,
        previousSeasonEndTier: x.previousSeasonEndTier,
        previousSeasonEndDivision: x.previousSeasonEndDivision,
        previousSeasonHighestTier: x.previousSeasonHighestTier,
        previousSeasonHighestDivision: x.previousSeasonHighestDivision,
        highestTier: x.highestTier,
        highestDivision: x.highestDivision,
      };
    }),
    wallet: { rp: wallet?.RP, be: wallet?.lol_blue_essence, me: wallet?.lol_mythic_essence },
    champions: (champs ?? []).filter((c) => c.ownership?.owned && isRealChampionId(c.id)).map((c) => c.id),
    skins: real ? owned.filter((id) => real.has(id)) : owned,
    chromas: real ? owned.filter((id) => !real.has(id)) : undefined,
    shop,
    loot: loot
      ?.filter((i) => i.count > 0 && i.type !== "CHAMPION_TOKEN" && !HIDDEN_LOOT_IDS.has(i.lootId))
      .map((i) => ({ lootId: i.lootId, type: i.type, name: i.itemDesc || i.localizedName || i.lootName.replace(/_/g, " "), count: i.count, tilePath: i.tilePath })),
  };
}

/** Backend error code inside an invoke error ("Invalid request: CODE[:detail]"), if any. */
/** Not a failure: the player cancelled it, or began another sign-in, which goes on in its place. */
export const loginLetGo = (e: unknown) => accountErrorCode(e)?.code === "LOGIN_REPLACED";

export function accountErrorCode(e: unknown): { code: string; detail: string } | null {
  const msg = String(e instanceof Error ? e.message : e);
  const m = msg.match(/\b([A-Z][A-Z_]{4,})(?::(.*))?$/);
  return m ? { code: m[1]!, detail: m[2] ?? "" } : null;
}
