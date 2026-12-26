// The advanced details' Runes tab, as in the client: per player a row (spells, champion with its
// level, name, the two rune paths, items, K/D/A, minions and gold), then a row per rune with its
// end-of-game numbers ("Total healing: 1,234"), worded by the client's own rune data.
//
// Motion: players' blocks fade in one after another.

import { Fragment, useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Slot, useLookup } from "@/components/Loadout";
import { RoundChampionIcon } from "@/components/league";
import { DURATION, useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { showsRunes } from "@/lib/postGame";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import type { PostGame, PostPlayer } from "@/lib/postGame";
import { t } from "@/i18n";
import { PG } from "./art";

interface Perk {
  id: number;
  name: string;
  iconPath: string;
  shortDesc?: string;
  endOfGameStatDescs?: string[];
}

const SLOTS = [0, 1, 2, 3, 4, 5];

/** Whether the game's players have rune pages to show. */
export const hasRunes = (g: PostGame) => showsRunes(g.gameMode) && g.teams.some((x) => x.players.some((p) => (p.stats.perk0 ?? 0) > 0));

/** "Total healing: @eogvar1@" with the numbers in, drawn bright as the client does. */
function statLine(desc: string, player: PostPlayer, slot: number): ReactNode[] {
  return stripTags(desc)
    .split(/@eogvar(\d)@/)
    .map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} className="font-bold text-gold-1">
          {formatNumber(player.stats[`perk${slot}Var${part}`] ?? 0)}
        </span>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}

function MaskIcon({ name, size }: { name: string; size: number }) {
  const mask = `url(${PG}/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden className="ml-[3px] inline-block shrink-0 bg-current" style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}

function PlayerRunes({ player, mine, index, perks }: { player: PostPlayer; mine: boolean; index: number; perks: Map<number, Perk> | null }) {
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const styles = useLookup("perkstyles.json");
  const enter = useTransition(DURATION.size, { delay: Math.min(index, 10) * 0.04 });
  const s = player.stats;
  const paths = [s.perkPrimaryStyle, s.perkSubStyle].map((id) => (id ? styles?.get(id)?.name : undefined)).filter(Boolean);
  const cs = (s.totalMinionsKilled ?? 0) + (s.neutralMinionsKilled ?? 0);
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={enter} className="mb-[12px]">
      <div className="flex h-[66px] items-center bg-[#1e2328]/60">
        <span className="ml-[22px] flex w-[18px] shrink-0 flex-col gap-[2px]">
          {player.spells.map((id, i) => (
            <Slot key={i} entry={id ? spells?.get(id) : undefined} size={18} />
          ))}
        </span>
        <span className="relative ml-[29px] shrink-0">
          <RoundChampionIcon id={player.championId} size={56} ring={1} />
          {player.level > 0 && (
            <span className="absolute -bottom-[2px] -right-[4px] flex h-[20px] w-[20px] items-center justify-center rounded-full border border-gold-4 bg-hex-black text-[10px] font-bold tabular-nums text-gold-1">
              {player.level}
            </span>
          )}
        </span>
        <span className="ml-[44px] w-[200px] min-w-0 shrink-0">
          <span className={`block truncate font-display text-[13px] font-bold leading-[18px] ${mine ? "text-[#0acbe6]" : "text-[#e84057]"}`} title={player.tag ? `${player.name}#${player.tag}` : player.name}>
            {player.name}
          </span>
          <span className="block truncate text-[12px] leading-[16px] text-[#a09b8c]">{paths.join(" / ")}</span>
        </span>
        <span className="ml-[19px] flex shrink-0 border border-[#3c3c41]/60">
          {player.items.map((id, i) => (
            <span key={i} className="border-r border-[#3c3c41]/60 last:border-r-0">
              <Slot entry={id ? items?.get(id) : undefined} size={30} />
            </span>
          ))}
        </span>
        <span className="flex flex-1 items-center justify-around font-display text-[15px] font-bold tabular-nums text-gold-1">
          <span>
            {s.kills ?? 0} / {s.deaths ?? 0} / {s.assists ?? 0}
          </span>
          <span className="flex items-center" title={t("Minions slain")}>
            {formatNumber(cs)}
            <MaskIcon name="scoreboard-stat-switcher-minions-slain" size={14} />
          </span>
          <span className="flex items-center" title={t("Gold earned")}>
            {formatNumber(s.goldEarned ?? 0)}
            <MaskIcon name="scoreboard-coins-icon" size={14} />
          </span>
          <span className="w-[60px]" />
        </span>
      </div>
      {SLOTS.map((slot) => {
        const perk = perks?.get(s[`perk${slot}`] ?? 0);
        if (!perk) return null;
        return (
          <div key={slot} className="flex h-[66px] items-center border-b border-[#1e2328] last:border-b-0">
            <span className="ml-[62px] flex w-[56px] shrink-0 justify-center" title={[perk.name, stripTags(perk.shortDesc ?? "")].filter(Boolean).join("\n")}>
              {slot === 0 ? (
                <GameImage src={lcuAssetUrl(perk.iconPath)} alt={perk.name} className="h-[52px] w-[52px] object-contain" />
              ) : (
                <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-gold-4 bg-hex-black">
                  <GameImage src={lcuAssetUrl(perk.iconPath)} alt={perk.name} className="h-[28px] w-[28px] object-contain" />
                </span>
              )}
            </span>
            <span className="ml-[44px] w-[219px] shrink-0 truncate font-display text-[12px] font-bold text-gold-soft">{perk.name}</span>
            <span className="flex min-w-0 flex-1 flex-col text-[12px] leading-[17px] text-[#a09b8c]">
              {(perk.endOfGameStatDescs ?? []).map((d, i) => (
                <span key={i} className="truncate">
                  {statLine(d, player, slot)}
                </span>
              ))}
            </span>
          </div>
        );
      })}
    </motion.section>
  );
}

export function RunesTab({ game }: { game: PostGame }) {
  const { data } = useGameData<Perk[]>("perks.json");
  const perks = useMemo(() => (data ? new Map(data.map((p) => [p.id, p])) : null), [data]);
  let index = 0;
  return (
    <div className="h-full overflow-y-auto pb-[16px]" style={{ scrollbarGutter: "stable" }}>
      <div className="ml-[30px] w-[990px]">
        {game.teams.map((team) =>
          team.players.map((p) => <PlayerRunes key={p.puuid || `${team.key}-${p.championId}`} player={p} mine={team.mine} index={index++} perks={perks} />),
        )}
      </div>
    </div>
  );
}
