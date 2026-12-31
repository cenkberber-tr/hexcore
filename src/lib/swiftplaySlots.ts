// Saving the two Swiftplay picks the way the client does (measured on patch 16.24, 2026-12-30).
//
// The runes of a pick have to stand on a rune page too: the client looks for a page with the same runes
// and, when there is none, puts the pick back to the runes of the page it had, some 80 ms later and only
// every other time. Its own window makes a temporary page first, then writes the pick; so does this.
import { currentLang } from "@/i18n";
import { loadGameData } from "./gameData";
import { lcu } from "./lcu";
import type { Perk, RunePage } from "./runes";
import type { Lobby, QuickPlaySlot } from "./types";

const SLOTS = "/lol-lobby/v1/lobby/members/localMember/player-slots";
/** The client's memory of the picks for the next lobby, by queue. */
const SAVED = "/lol-settings/v2/account/LCUPreferences/lol-quick-play";

interface Runes {
  perkIds: number[];
  perkStyle: number;
  perkSubStyle: number;
}

/** A pick's runes, or null while it has none. */
export function readRunes(raw: string | undefined): Runes | null {
  try {
    const p = JSON.parse(raw || "{}") as Partial<Runes>;
    return p.perkStyle && p.perkSubStyle && p.perkIds?.length === 9 ? { perkIds: p.perkIds, perkStyle: p.perkStyle, perkSubStyle: p.perkSubStyle } : null;
  } catch {
    return null;
  }
}

export const hasRunes = (page: Pick<RunePage, "primaryStyleId" | "subStyleId" | "selectedPerkIds">, r: Runes) =>
  page.primaryStyleId === r.perkStyle && page.subStyleId === r.perkSubStyle && page.selectedPerkIds.join() === r.perkIds.join();

/** The client's name for such a page: "Jinx - Fleet Footwork". */
async function pageName(championId: number, keystone: number): Promise<string> {
  const lang = currentLang();
  const [champions, perks] = await Promise.all([
    loadGameData<{ id: number; name: string }[]>("champion-summary.json", lang).catch(() => []),
    loadGameData<Perk[]>("perks.json", lang).catch(() => []),
  ]);
  const names = [champions.find((c) => c.id === championId)?.name, perks.find((p) => p.id === keystone)?.name].filter(Boolean);
  return names.join(" - ") || "Hexcore";
}

/** A temporary page takes no slot and replaces the champion's last one; your own pages are left alone. */
async function ensurePage(slot: QuickPlaySlot): Promise<void> {
  const runes = readRunes(slot.perks);
  if (!runes || slot.championId <= 0) return;
  const pages = await lcu.get<RunePage[]>("/lol-perks/v1/pages");
  if (pages.some((p) => hasRunes(p, runes))) return;
  await lcu.post("/lol-perks/v1/pages", {
    name: await pageName(slot.championId, runes.perkIds[0]!),
    primaryStyleId: runes.perkStyle,
    subStyleId: runes.perkSubStyle,
    selectedPerkIds: runes.perkIds,
    isTemporary: true,
    order: pages.length,
    recommendationChampionId: slot.championId,
  });
}

/** The runes last used on a champion in a position, or the client's recommendation; null when it doesn't say. */
export async function lastRunesOf(championId: number, position: string): Promise<string | null> {
  const raw = await lcu.get<string | Runes>(`/lol-perks/v1/quick-play-selections/champion/${championId}/position/${position}`).catch(() => null);
  const text = typeof raw === "string" ? raw : raw ? JSON.stringify(raw) : "";
  return readRunes(text) ? text : null;
}

interface SavedPicks {
  data?: { slots?: QuickPlaySlot[]; slotsByQueueId?: Record<string, QuickPlaySlot[]> } | null;
}
async function remember(queueId: number, slots: QuickPlaySlot[]): Promise<void> {
  const now = await lcu.get<SavedPicks>(SAVED);
  await lcu.put(SAVED, { data: { ...now?.data, slotsByQueueId: { ...now?.data?.slotsByQueueId, [queueId]: slots } }, schemaVersion: 1 });
}

export const SMITE = 11;
/** The jungle needs Smite; no other position keeps it. */
export function fitSmite(slot: QuickPlaySlot): void {
  if (slot.positionPreference === "JUNGLE") {
    if (slot.spell1 !== SMITE && slot.spell2 !== SMITE) slot[slot.spell1 === 4 ? "spell2" : "spell1"] = SMITE;
  } else {
    for (const k of ["spell1", "spell2"] as const) if (slot[k] === SMITE) slot[k] = slot[k === "spell1" ? "spell2" : "spell1"] === 14 ? 4 : 14;
  }
}

/** One write at a time: each starts from what the one before it left in the lobby. */
let line: Promise<unknown> = Promise.resolve();

/** Writes the picks: `change` gets them as the lobby has them now. Throws what the client refuses. */
export function writeSlots(change: (now: QuickPlaySlot[]) => QuickPlaySlot[] | Promise<QuickPlaySlot[]>): Promise<void> {
  const run = line.then(async () => {
    const lobby = await lcu.get<Lobby>("/lol-lobby/v2/lobby");
    const next = await change((lobby.localMember.playerSlots ?? []).map((s) => ({ ...s })));
    for (const slot of next) await ensurePage(slot);
    await lcu.put(SLOTS, next);
    // Only a convenience for the next lobby: the picks are in without it.
    await remember(lobby.gameConfig.queueId, next).catch(() => undefined);
  });
  line = run.catch(() => undefined);
  return run;
}
