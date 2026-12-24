// The rest of a profile beside its icon and background: border, banner, title and tokens, read from the
// client and put back in one go. Kept with a profile preset (premium).
import { parseSelected } from "./challengePrefs";
import { saveIdentity, toSlots } from "./identity";
import { lcu } from "./lcu";
import { effectiveCrest, setRegalia, type CrestType } from "./regalia";
import type { ChallengeSummary, Regalia, SummonerProfile } from "./types";

export interface ProfileLayout {
  crest: CrestType;
  /** The level whose border shows; 0: the one of your level. */
  borderLevel: number;
  bannerId: string;
  /** -1: none. */
  titleId: number;
  tokens: number[];
}

const CRESTS: CrestType[] = ["none", "prestige", "ranked"];

export function isLayout(v: unknown): v is ProfileLayout {
  const l = v as Partial<ProfileLayout> | null;
  return (
    !!l && typeof l === "object" && CRESTS.includes(l.crest as CrestType) && Number.isInteger(l.borderLevel) && typeof l.bannerId === "string" && Number.isInteger(l.titleId) &&
    Array.isArray(l.tokens) && l.tokens.length <= 3 && l.tokens.every(Number.isInteger)
  );
}

export async function readLayout(): Promise<ProfileLayout> {
  const [summary, regalia, profile] = await Promise.all([
    lcu.get<ChallengeSummary & { prestigeCrestBorderLevel?: number }>("/lol-challenges/v1/summary-player-data/local-player"),
    lcu.get<Regalia>("/lol-regalia/v2/current-summoner/regalia"),
    lcu.get<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile"),
  ]);
  return {
    crest: effectiveCrest(regalia, profile) ?? "prestige",
    borderLevel: summary.prestigeCrestBorderLevel ?? 0,
    bannerId: summary.bannerId || "1",
    titleId: summary.title?.itemId ?? -1,
    tokens: parseSelected(summary.selectedChallengesString),
  };
}

export async function applyLayout(l: ProfileLayout): Promise<void> {
  await saveIdentity({
    crest: l.crest === "none" ? undefined : { type: l.crest, level: l.borderLevel || undefined },
    bannerId: l.bannerId,
    titleId: l.titleId,
    tokens: toSlots(l.tokens),
  });
  if (l.crest === "none") await setRegalia({ crest: "none" });
}
