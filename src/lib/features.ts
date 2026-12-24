// Which of Hexcore's own features there are, and which of them are premium. This table is what a
// release goes by; on the maintainer's computer the panel's admin page can try other tiers.
// Never premium: what leans on Riot's rules (hidden teammates and the search on them, bench cards, automatic picks).
import { tk } from "@/i18n";

export type Tier = "free" | "premium" | "off";

export type PanelSection = "overview" | "premium" | "look" | "automation" | "champselect" | "social" | "accounts" | "backup" | "admin";

export interface Feature {
  id: string;
  label: string;
  /** One line for the premium page; only premium features need one. */
  detail?: string;
  tier: Exclude<Tier, "off">;
  /** Where it is set up: a section of the panel, or a page. */
  at: PanelSection | "profile-studio" | "player-lookup";
}

export const FEATURES = [
  { id: "themes", label: tk("Themes and your own colour"), detail: tk("Seven ready themes, or any colour you like for the whole of Hexcore."), tier: "premium", at: "look" },
  { id: "openingVideo", label: tk("Your own opening"), detail: tk("One of your videos plays when Hexcore opens, with its sound."), tier: "premium", at: "look" },
  { id: "hdSplash", label: tk("4K splash art"), detail: tk("Champion Info shows skins in 4K."), tier: "premium", at: "look" },
  { id: "automationProfiles", label: tk("Automation profiles"), detail: tk("Different automation for ranked, ARAM and the rest, changed by itself with the queue."), tier: "premium", at: "automation" },
  { id: "laneLists", label: tk("Champion lists by lane"), detail: tk("Automatic picks and bans from a list of their own for each lane."), tier: "premium", at: "automation" },
  { id: "autoItemSet", label: tk("Auto item set"), detail: tk("The suggested items for your matchup, in the in-game shop."), tier: "premium", at: "automation" },
  { id: "autoChat", label: tk("Auto chat message"), detail: tk("Your lines in the champion select chat when it starts."), tier: "premium", at: "automation" },
  { id: "queueTimers", label: tk("Queue and lobby timers"), detail: tk("Start the queue or set up a lobby after a while."), tier: "premium", at: "automation" },
  { id: "accountSettings", label: tk("Settings for each account"), detail: tk("Every account opens with its own theme and automation profile."), tier: "premium", at: "accounts" },
  { id: "profileLayouts", label: tk("Whole profile layouts"), detail: tk("Presets that also keep your border, banner, title and tokens."), tier: "premium", at: "profile-studio" },
  { id: "compare", label: tk("Compare players"), detail: tk("Two players side by side in Profile Analysis."), tier: "premium", at: "player-lookup" },
  { id: "weeklySummary", label: tk("Weekly summary"), detail: tk("Your last seven days beside the week before."), tier: "premium", at: "player-lookup" },
  { id: "backup", label: tk("Backup"), detail: tk("All of Hexcore's settings in one file, to restore on any computer."), tier: "premium", at: "backup" },
  { id: "autoAccept", label: tk("Auto-accept matches"), tier: "free", at: "automation" },
  { id: "autoBan", label: tk("Auto-ban"), tier: "free", at: "automation" },
  { id: "autoPick", label: tk("Auto-pick"), tier: "free", at: "automation" },
  { id: "autoSpells", label: tk("Auto summoner spells"), tier: "free", at: "automation" },
  { id: "autoRunes", label: tk("Auto runes"), tier: "free", at: "automation" },
  { id: "benchQueue", label: tk("Take bench cards early"), tier: "free", at: "champselect" },
  { id: "revealTeamNames", label: tk("Show hidden teammates"), tier: "free", at: "champselect" },
  { id: "autoMultiSearch", label: tk("Search the team automatically"), tier: "free", at: "champselect" },
  { id: "discordRpc", label: tk("Discord Presence"), tier: "free", at: "social" },
] as const satisfies readonly Feature[];

export type FeatureId = (typeof FEATURES)[number]["id"];
const BY_ID = new Map<string, Feature>(FEATURES.map((f) => [f.id, f]));
export const featureOf = (id: FeatureId): Feature => BY_ID.get(id)!;

export interface License {
  id: string;
  name: string;
  /** Days since 1970; null: for good. */
  lastDay: number | null;
}

const DAY = 86_400_000;
export const today = (now = Date.now()) => Math.floor(now / DAY);
export const lastDate = (license: License) => (license.lastDay === null ? null : new Date(license.lastDay * DAY));
export const licenseOver = (license: License, now = Date.now()) => license.lastDay !== null && license.lastDay < today(now);

/** What decides whether a feature is open. */
export interface Access {
  license: License | null;
  /** The maintainer's computer. */
  admin: boolean;
  /** Admin: seen as someone with or without premium. */
  viewAs: "premium" | "free";
  /** Admin: other tiers than the table's. */
  tiers: Partial<Record<FeatureId, Tier>>;
}

export const isPremium = (a: Access, now = Date.now()) => (a.admin ? a.viewAs === "premium" : !!a.license && !licenseOver(a.license, now));
export const tierOf = (a: Access, id: FeatureId): Tier => (a.admin && a.tiers[id]) || featureOf(id).tier;

export function isOpen(a: Access, id: FeatureId, now = Date.now()): boolean {
  const tier = tierOf(a, id);
  return tier === "free" || (tier === "premium" && isPremium(a, now));
}
