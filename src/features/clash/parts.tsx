// The small pieces every Clash tab is made of.
import type { ReactNode } from "react";
import { GameImage } from "@/components/ui";
import { SummonerIcon } from "@/components/league";
import { useSummoners } from "@/hooks/useGameData";
import { leftParts, ROMAN_TIER, dayOf } from "@/lib/clash";
import { tournamentName } from "@/lib/clashArt";
import { t } from "@/i18n";
import { teamLogo, useClashSample, useNow } from "./data";

export const cupName = (theme: string, secondary: string) => {
  const day = dayOf(secondary);
  return day ? `${tournamentName(theme)} ◇ ${t("Day {n}", { n: day })}` : tournamentName(theme);
};

export function TeamLogo({ id, color, size, className = "" }: { id: number; color: number; size: number; className?: string }) {
  return (
    <span className={`block shrink-0 ${id > 0 ? "" : "opacity-40"} ${className}`} style={{ width: size, height: size }}>
      <GameImage src={teamLogo(id, color)} alt="" className="own-art h-full w-full object-contain" />
    </span>
  );
}

/** The diamond with a team's or a player's tier. */
export function Tier({ tier, tip }: { tier: number; tip?: string }) {
  if (!ROMAN_TIER[tier]) return null;
  return (
    <span title={tip ?? t("Tier {n}", { n: ROMAN_TIER[tier]! })} className="relative inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center">
      <span className="absolute inset-[4px] rotate-45 border border-gold-4 bg-hex-black" />
      <span className="relative font-display text-[10px] font-bold text-gold-1">{ROMAN_TIER[tier]}</span>
    </span>
  );
}

/** Names and icons of players by summoner id; a sample's are made up. */
export function usePlayers(ids: number[]) {
  const sample = useClashSample((s) => s.sample);
  const found = useSummoners(sample ? [] : ids);
  return (id: number) => {
    if (sample) return { name: sample.names[id] ?? t("Player"), tag: "TR1", icon: id, puuid: "" };
    const s = found.get(id);
    return { name: s?.gameName ?? "…", tag: s?.tagLine ?? "", icon: s?.profileIconId ?? 29, puuid: s?.puuid ?? "" };
  };
}

/** For the player menu. */
export const asPlayer = (p: { name: string; tag: string; puuid: string }) => ({ gameName: p.name, tagLine: p.tag, puuid: p.puuid || undefined });

export const PlayerIcon = ({ icon, size }: { icon: number; size: number }) => <SummonerIcon id={icon} size={size} />;

/** "2 g. 4 sa.": redraws itself alone. */
export function Countdown({ to, className = "" }: { to: number; className?: string }) {
  const { d, h, m, s } = leftParts(to - useNow());
  const text = d ? t("{d}d {h}h##left", { d, h }) : h ? t("{h}h {m}m##left", { h, m }) : m ? t("{m}m {s}s##left", { m, s }) : t("{s}s##left", { s });
  return <span className={`tabular-nums ${className}`}>{text}</span>;
}

export function Empty({ art, title, children }: { art?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      {art && <img src={art} alt="" className="own-art mb-[6px] h-[170px] object-contain" />}
      <p className="max-w-[420px] text-[14px] leading-[20px] text-grey-1">{title}</p>
      {children}
    </div>
  );
}
