// Names for Clash trophies and banners, as the client gives them: every tournament has a theme
// ("Shadow_Isles", "MSI2024", "EOS2023") that also picks the art.
import { t, tk } from "@/i18n";

const NAMES: Record<string, string> = {
  pilot: tk("Beta Cup"),
  copilot: tk("Hextech Cup"),
  bandle_city: tk("Bandle City Cup"),
  bilgewater: tk("Bilgewater Cup"),
  demacia: tk("Demacia Cup"),
  freljord: tk("Freljord Cup"),
  ionia: tk("Ionia Cup"),
  ixtal: tk("Ixtal Cup"),
  mount_targon: tk("Mount Targon Cup"),
  noxus: tk("Noxus Cup"),
  piltover: tk("Piltover Cup"),
  shadow_isles: tk("Shadow Isles Cup"),
  shurima: tk("Shurima Cup"),
  void: tk("Void Cup"),
  zaun: tk("Zaun Cup"),
  conqueror: tk("Conqueror Cup"),
  preseason2022: tk("Forge God Cup"),
  aram2022: tk("ARAM Cup"),
};

export function tournamentName(theme: string): string {
  const key = theme.toLowerCase();
  if (NAMES[key]) return t(NAMES[key]!);
  if (key.startsWith("msi")) return t("MSI Cup");
  if (key.startsWith("worlds")) return t("Worlds Cup");
  if (key.startsWith("fst")) return t("First Stand Cup");
  const season = /^eos(\d{4})$/.exec(key)?.[1];
  return season ? t("Clash {year} Season", { year: season }) : t("Tournament Cup");
}

const ROMAN = ["", "I", "II", "III", "IV"];
export const trophyTier = (tier: number) => t("Tier {n}", { n: ROMAN[tier] ?? tier });

const SEASON_LEVELS = [tk("Contender"), tk("Conqueror"), tk("Champion")];
/** A banner's level; the end of season ones have names instead. */
export function bannerLevel(theme: string, level: number): string {
  const named = /^eos/i.test(theme) ? SEASON_LEVELS[level - 1] : undefined;
  return named ? t(named) : level >= 1 && level <= 4 ? t("Level {n}", { n: ROMAN[level]! }) : "";
}
