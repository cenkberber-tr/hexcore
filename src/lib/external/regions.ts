// Riot's servers as OP.GG and U.GG name them, and ids made for players and games only they know.


export const DIV_ROMAN: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV" };
export const ROMAN_NUM: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
const PLATFORM_TO_UGG: Record<string, string> = {
  TR: "tr1", TR1: "tr1",
  EUW: "euw1", EUW1: "euw1",
  EUN: "eun1", EUN1: "eun1", EUNE: "eun1",
  NA: "na1", NA1: "na1",
  KR: "kr",
  JP: "jp1", JP1: "jp1",
  BR: "br1", BR1: "br1",
  LA1: "la1", LAN: "la1",
  LA2: "la2", LAS: "la2",
  OC1: "oc1", OCE: "oc1",
  RU: "ru",
  ME: "me1", ME1: "me1",
  SG: "sg2", SG2: "sg2",
  TW: "tw2", TW2: "tw2",
  VN: "vn2", VN2: "vn2",
  PH: "ph2", PH2: "ph2",
  TH: "th2", TH2: "th2",
};
const PLATFORM_TO_OPGG: Record<string, string> = {
  TR: "TR", TR1: "TR",
  EUW: "EUW", EUW1: "EUW",
  EUN: "EUNE", EUN1: "EUNE", EUNE: "EUNE",
  NA: "NA", NA1: "NA",
  KR: "KR",
  JP: "JP", JP1: "JP",
  BR: "BR", BR1: "BR",
  LA1: "LAN", LAN: "LAN",
  LA2: "LAS", LAS: "LAS",
  OC1: "OCE", OCE: "OCE",
  RU: "RU",
  ME: "ME", ME1: "ME",
  SG: "SG", SG2: "SG",
  TW: "TW", TW2: "TW",
  VN: "VN", VN2: "VN",
  PH: "PH", PH2: "PH",
  TH: "TH", TH2: "TH",
};
const PLATFORM_CANONICAL: Record<string, string> = {
  TR: "TR1", TR1: "TR1",
  EUW: "EUW1", EUW1: "EUW1",
  EUNE: "EUN1", EUN1: "EUN1", EUN: "EUN1",
  NA: "NA1", NA1: "NA1",
  KR: "KR",
  JP: "JP1", JP1: "JP1",
  BR: "BR1", BR1: "BR1",
  LAN: "LA1", LA1: "LA1",
  LAS: "LA2", LA2: "LA2",
  OCE: "OC1", OC1: "OC1",
  RU: "RU",
  ME: "ME1", ME1: "ME1",
  SG: "SG2", SG2: "SG2",
  TW: "TW2", TW2: "TW2",
  VN: "VN2", VN2: "VN2",
  PH: "PH2", PH2: "PH2",
  TH: "TH2", TH2: "TH2",
};
export function platformToUggRegion(platformOrRegion: string): string {
  return PLATFORM_TO_UGG[platformOrRegion.trim().toUpperCase()] ?? "tr1";
}
export function platformToOpggRegion(platformOrRegion: string): string {
  return PLATFORM_TO_OPGG[platformOrRegion.trim().toUpperCase()] ?? "TR";
}
export function canonicalPlatform(platformOrRegion: string): string {
  return PLATFORM_CANONICAL[platformOrRegion.trim().toUpperCase()] ?? "TR1";
}
export function externalPuuid(gameName: string, tagLine: string): string {
  return `ext:${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`;
}
export function stableGameId(raw: string | number): number {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) return raw;
  const s = String(raw);
  const asNum = Number(s);
  if (Number.isSafeInteger(asNum) && asNum > 0) return asNum;
  // Deterministic 50-bit positive integer hash from opaque match id strings.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return (h1 & 0x3fffff) * 0x10000000 + (h2 & 0x0fffffff) + 1;
}
