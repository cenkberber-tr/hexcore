// The card over a champion in the grid, after the pointer rests on it, as in the client: roles,
// range, difficulty and abilities. Hexcore adds your mastery, your record this season and why it
// suggests the champion. A champion you can't choose says why.
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import type { ChampionRecord } from "@/lib/banSuggest";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { formatPercent } from "@/lib/statNames";
import { t, tk } from "@/i18n";

interface ChampionInfo {
  title?: string;
  roles?: string[];
  tacticalInfo?: { difficulty?: number; attackType?: string };
  passive?: { name: string; abilityIconPath?: string };
  spells?: { spellKey: string; name: string; abilityIconPath?: string }[];
}

export const ROLES: Record<string, string> = {
  assassin: tk("Assassin"),
  fighter: tk("Fighter"),
  mage: tk("Mage"),
  marksman: tk("Marksman"),
  support: tk("Support"),
  tank: tk("Tank"),
};

export interface Mastery {
  championLevel: number;
  championPoints: number;
}

export function ChampionCard({ id, name, blocked, mastery, record, note }: { id: number; name: string; blocked?: string; mastery?: Mastery; record?: ChampionRecord; note?: string }) {
  const { data } = useGameData<ChampionInfo>(`champions/${id}.json`);
  const roles = (data?.roles ?? []).map((r) => (ROLES[r] ? t(ROLES[r]!) : r));
  const attack = data?.tacticalInfo?.attackType;
  const line = [...roles, attack === "melee" ? t("Melee") : attack === "ranged" ? t("Ranged") : ""].filter(Boolean).join(" · ");
  const difficulty = data?.tacticalInfo?.difficulty ?? 0;
  const abilities = data ? [{ key: "P", ...data.passive }, ...(data.spells ?? []).map((s) => ({ key: s.spellKey.toUpperCase(), ...s }))].filter((a) => a.name) : [];
  return (
    <div className="w-[262px] px-[14px] py-[12px]">
      <div className="font-display text-[16px] font-bold leading-[20px] tracking-[0.03em] text-gold-1">{name}</div>
      {/* The heights are kept while the text loads, so the card doesn't jump. */}
      <div className="h-[16px] truncate italic text-gold-2">{data?.title}</div>
      {blocked && <div className="mt-[6px] font-bold text-[#e84057]">{blocked}</div>}
      <div className="mt-[8px] flex min-h-[16px] items-center justify-between gap-[10px]">
        <span>{line}</span>
        {difficulty > 0 && (
          <span className="flex shrink-0 items-center gap-[4px]">
            <span className="mr-[2px]">{t("Difficulty")}</span>
            {[1, 2, 3].map((n) => (
              <span key={n} className={`block h-[7px] w-[7px] rotate-45 border border-gold-4 ${n <= difficulty ? "bg-gold-2" : ""}`} />
            ))}
          </span>
        )}
      </div>
      <div className="mt-[8px] min-h-[140px] space-y-[4px]">
        {abilities.map((a) => (
          <div key={a.key} className="flex h-[24px] items-center gap-[8px]">
            <GameImage src={lcuAssetUrl(a.abilityIconPath)} alt="" className="h-[24px] w-[24px] shrink-0 border border-[#3c3c41]" />
            <span className="w-[10px] shrink-0 text-center font-bold text-gold-2">{a.key}</span>
            <span className="truncate text-gold-soft">{a.name}</span>
          </div>
        ))}
      </div>
      {(mastery || record || note) && (
        <div className="mt-[10px] space-y-[4px] border-t border-[#3c3c41] pt-[8px]">
          {mastery && (
            <Fact label={t("Mastery")}>{t("Level {n} · {points} points", { n: mastery.championLevel, points: formatNumber(mastery.championPoints) })}</Fact>
          )}
          {record && (
            <Fact label={t("This season")}>
              {t("{n} games", { n: formatNumber(record.games) })} ·{" "}
              <span className={record.wins * 2 >= record.games ? "text-[#0acbe6]" : "text-[#e84057]"}>{formatPercent(Math.round((record.wins / record.games) * 100))}</span>
            </Fact>
          )}
          {note && <div className="text-[#0acbe6]">{note}</div>}
        </div>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-[10px]">
      <span>{label}</span>
      <span className="text-right text-gold-1">{children}</span>
    </div>
  );
}
