// Profile frame (crest) and lobby banner. Two records hold them:
//  - /lol-regalia/v2/current-summoner/regalia: the client's own setting
//    ("ranked" | "prestige" crest, "blank" | "lastSeasonHighestRank" banner).
//    It rejects an empty crest ("Invalid preferredCrestType none", tested).
//  - the "regalia" key of /lol-summoner/v1/current-summoner/summoner-profile:
//    a JSON string with numeric types (crest 0 = none, 1 = level, 2 = ranked;
//    banner 1 = blank, 2 = last season's rank). It accepts crest 0 (tested).
// We keep both in sync so the client and other players see the same thing.
import { announceChange } from "@/stores/connection";
import { lcu } from "./lcu";
import type { Regalia, SummonerProfile } from "./types";

export type CrestType = "none" | "prestige" | "ranked";
export type BannerType = "blank" | "lastSeasonHighestRank";

const CREST_NUM: Record<CrestType, number> = { none: 0, prestige: 1, ranked: 2 };
const BANNER_NUM: Record<BannerType, number> = { blank: 1, lastSeasonHighestRank: 2 };

interface ProfileRegalia {
  bannerType: number;
  crestType: number;
  selectedPrestigeCrest: number;
}

export function parseProfileRegalia(profile: SummonerProfile | undefined): ProfileRegalia | null {
  try {
    return profile?.regalia ? (JSON.parse(profile.regalia) as ProfileRegalia) : null;
  } catch {
    return null;
  }
}

/** The crest players actually see: "none" if the profile record says so, else the client setting. */
export function effectiveCrest(regalia: Regalia | undefined, profile: SummonerProfile | undefined): CrestType | undefined {
  if (parseProfileRegalia(profile)?.crestType === 0) return "none";
  return regalia?.preferredCrestType as CrestType | undefined;
}

/** The client keeps answering with the old crest for a moment (0.6 s measured) after taking a new one. */
async function settled(want: { preferredCrestType: string; preferredBannerType: string }) {
  for (let i = 0; i < 20; i++) {
    const now = await lcu.get<Regalia>("/lol-regalia/v2/current-summoner/regalia").catch(() => null);
    if (now?.preferredCrestType === want.preferredCrestType && now.preferredBannerType === want.preferredBannerType) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}

export async function setRegalia(change: { crest?: CrestType; banner?: BannerType; /** A level border's theme number, 1 to 21. */ theme?: number }): Promise<void> {
  const [regalia, profile] = await Promise.all([
    lcu.get<Regalia>("/lol-regalia/v2/current-summoner/regalia"),
    lcu.get<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile"),
  ]);
  const current = parseProfileRegalia(profile);
  const crest: CrestType = change.crest ?? effectiveCrest(regalia, profile) ?? "prestige";
  const banner: BannerType = change.banner ?? (regalia.preferredBannerType as BannerType);

  const theme = change.theme ?? regalia.selectedPrestigeCrest;

  if (crest !== "none") {
    await lcu.put("/lol-regalia/v2/current-summoner/regalia", {
      preferredCrestType: crest,
      preferredBannerType: banner,
      selectedPrestigeCrest: theme,
    });
  } else if (change.banner) {
    // Keep the client's banner setting in step even while the crest is hidden.
    await lcu.put("/lol-regalia/v2/current-summoner/regalia", {
      preferredCrestType: regalia.preferredCrestType,
      preferredBannerType: banner,
      selectedPrestigeCrest: regalia.selectedPrestigeCrest,
    });
  }
  await lcu.post("/lol-summoner/v1/current-summoner/summoner-profile", {
    key: "regalia",
    value: JSON.stringify({
      bannerType: BANNER_NUM[banner],
      crestType: CREST_NUM[crest],
      selectedPrestigeCrest: change.theme ?? current?.selectedPrestigeCrest ?? theme,
    }),
  });
  await settled({ preferredCrestType: crest === "none" ? regalia.preferredCrestType : crest, preferredBannerType: crest === "none" && !change.banner ? regalia.preferredBannerType : banner });
  announceChange("/lol-regalia/v2/current-summoner/regalia");
  announceChange("/lol-summoner/v1/current-summoner/summoner-profile");
}
