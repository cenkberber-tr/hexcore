// The end-of-game scoreboard, in the client's sizes (its own styles, 956px wide, 40px rows): per
// team its name, score and gold, then a row per player with level, champion art, spells, runes or
// augments, items, K/D/A, two columns whose stat the arrows over them change, and the challenge
// that moved most. The ··· button opens the row's menu.
//
// Motion: rows fade in one after another; a column's numbers fade and its bars slide to the new stat.

import { useMemo, useState, type MouseEvent } from "react";
import { motion } from "framer-motion";
import { Star } from "lucide-react";
import { Slot, matchQueueToShopId, openItemInCatalog, useLookup } from "@/components/Loadout";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { useSmoothImage } from "@/lib/smoothImage";
import { augmentLabel, type ClientAugment } from "@/lib/augments";
import { stripTags } from "@/lib/ddragon";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import {
  bestOf,
  columnOptions,
  kdaRatio,
  showsRunes,
  statOf,
  topChallenge,
  type ColumnStat,
  type PostGame,
  type PostPlayer,
  type PostTeam,
  type UpdatedChallenge,
} from "@/lib/postGame";
import { localeTag, t, tk } from "@/i18n";
import { PlayerActions, type ActionsAt } from "./PlayerActions";
import { PG } from "./art";

const STAT_INFO: Record<ColumnStat, { label: string; icon: string; bar?: string; perMinute?: number }> = {
  totalDamageDealtToChampions: { label: tk("Damage dealt to champions"), icon: "scoreboard-sword-icon", bar: "#cdfafa" },
  totalDamageTaken: { label: tk("Damage taken from champions"), icon: "scoreboard-stat-switcher-shield", bar: "#1f995c" },
  timeCCingOthers: { label: tk("Crowd control score"), icon: "scoreboard-stat-switcher-cc-score", bar: "#8566ff" },
  goldEarned: { label: tk("Gold earned"), icon: "scoreboard-coins-icon", perMinute: 0 },
  cs: { label: tk("Minions slain"), icon: "scoreboard-stat-switcher-minions-slain", perMinute: 1 },
  visionScore: { label: tk("Vision score"), icon: "scoreboard-stat-switcher-eye", perMinute: 1 },
};

/** Arena's teams by number, as the client names them. */
const ARENA_TEAMS = [tk("Poro"), tk("Minion"), tk("Scuttle"), tk("Krug"), tk("Raptor"), tk("Sentinel"), tk("Wolf"), tk("Gromp")];

const decimals = (n: number, d: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: d, maximumFractionDigits: d });

/** A client icon drawn in the text colour. */
function MaskIcon({ name, size, flip = false }: { name: string; size: number; flip?: boolean }) {
  const mask = `url(${PG}/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden className={`block shrink-0 bg-current ${flip ? "-scale-x-100" : ""}`} style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}

function Switcher({ options, value, onChange }: { options: ColumnStat[]; value: ColumnStat; onChange: (s: ColumnStat) => void }) {
  const step = (by: number) => onChange(options[(options.indexOf(value) + by + options.length) % options.length]!);
  const info = STAT_INFO[value];
  return (
    <div className="flex h-full w-[90px] items-center justify-center text-[#a09b8c]">
      <button type="button" onClick={() => step(-1)} aria-label={t("Previous stat")} className="transition-colors duration-150 hover:text-[#f0e6d2]">
        <MaskIcon name="scoreboard-stat-switcher-arrow" size={20} />
      </button>
      <motion.span key={value} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade, ease: EASE }} title={t(info.label)}>
        <MaskIcon name={info.icon} size={20} />
      </motion.span>
      <button type="button" onClick={() => step(1)} aria-label={t("Next stat")} className="transition-colors duration-150 hover:text-[#f0e6d2]">
        <MaskIcon name="scoreboard-stat-switcher-arrow" size={20} flip />
      </button>
    </div>
  );
}

function StatCell({ game, player, stat, best }: { game: PostGame; player: PostPlayer; stat: ColumnStat; best: number }) {
  const info = STAT_INFO[stat];
  const value = statOf(player, stat);
  const slide = useTransition(0.43);
  return (
    <div className="flex h-full w-[90px] flex-col items-center justify-center">
      <motion.span
        key={stat}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: DURATION.fade, ease: EASE }}
        className="flex h-[16px] items-center font-display text-[13px] font-bold tabular-nums leading-[16px] text-[#f0e6d2]"
      >
        {info.bar && value > 0 && value === best && <Star size={10} className="mr-[3px] fill-[#c8aa6e] text-[#c8aa6e]" aria-label={t("Best in the match")} />}
        {formatNumber(value)}
      </motion.span>
      <span className="flex h-[16px] items-center">
        {info.bar ? (
          <span className="block h-[4px] w-[52px] bg-[#3c3c41]">
            <motion.span
              className="block h-full origin-left transition-colors duration-500"
              style={{ background: player.local ? "#fabe0a" : info.bar }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: best > 0 ? value / best : 0 }}
              transition={slide}
            />
          </span>
        ) : (
          <motion.span key={stat} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade, ease: EASE }} className="whitespace-nowrap text-[11.5px] leading-[14px] text-[#a09b8c]">
            {t("{n} / min", { n: decimals(value / Math.max(game.seconds / 60, 1), info.perMinute ?? 0) })}
          </motion.span>
        )}
      </span>
    </div>
  );
}

function ChallengeCell({ gameId, puuid }: { gameId: number; puuid: string }) {
  const path = puuid ? `/lol-challenges/v1/updated-challenges/${gameId}/${encodeURIComponent(puuid)}` : null;
  const { data } = useLcuQuery<Record<string, UpdatedChallenge> | UpdatedChallenge[]>(path, { retry: false, refetchOn: path ? [path] : undefined });
  const top = useMemo(() => topChallenge(Object.values(data ?? {}).filter((c) => c && typeof c === "object" && "currentLevel" in c)), [data]);
  const icons = top?.levelToIconPath ?? {};
  const src = top ? lcuAssetUrl(icons[top.currentLevel !== "NONE" ? top.currentLevel : (top.nextLevel ?? "")]) : null;
  return src ? (
    <span title={`${top!.name}\n${stripTags(top!.description ?? "")}`.trim()} className="block h-[28px] w-[28px]">
      <GameImage src={src} alt={top!.name} className="h-full w-full object-contain" />
    </span>
  ) : (
    <span className="block h-[28px] w-[28px] rounded-full border border-[#1e2328] bg-[#0f1417]" />
  );
}

const RARITY: Record<string, { edge: string; icon: string }> = {
  kSilver: { edge: "#5b5a56", icon: "#a3b9bd" },
  kGold: { edge: "#5b5a56", icon: "#e3c49f" },
  kPrismatic: { edge: "linear-gradient(180deg,#e78fff,#70008f)", icon: "#f2c2ff" },
};

function Augment({ id, all }: { id: number; all: Map<number, ClientAugment> | null }) {
  const a = id ? all?.get(id) : undefined;
  const look = RARITY[a?.rarity ?? ""] ?? { edge: "#5b5a56", icon: "#ffffff" };
  const mask = a ? `url("${lcuAssetUrl(a.augmentSmallIconPath)}") center / contain no-repeat` : undefined;
  const desc = stripTags(a?.augmentDescTRA ?? a?.descTRA ?? "").replace(/\s+/g, " ").trim();
  return (
    <span title={a ? [augmentLabel(a, id, t("Empower")), desc].filter(Boolean).join("\n") : undefined} className="relative block h-[24px] w-[24px] shrink-0 p-px" style={{ background: look.edge }}>
      <span className={`block h-full w-full ${a ? "bg-[#010a13]" : "bg-[#1e2328]"}`} />
      {mask && <span aria-hidden className="absolute inset-0" style={{ background: look.icon, mask, WebkitMask: mask }} />}
    </span>
  );
}

function Runes({ player }: { player: PostPlayer }) {
  const perks = useLookup("perks.json");
  const styles = useLookup("perkstyles.json");
  const key = player.stats.perk0 ? perks?.get(player.stats.perk0) : undefined;
  const sub = player.stats.perkSubStyle ? styles?.get(player.stats.perkSubStyle) : undefined;
  return (
    <span className="relative ml-[16px] block h-[30px] w-[40px] shrink-0">
      {key && (
        <span className="absolute left-0 top-0 flex h-[30px] w-[30px] items-center justify-center bg-contain" style={{ backgroundImage: `url(${PG}/scoreboard-icon-frame.svg)` }} title={[key.name, stripTags(key.shortDesc ?? "")].filter(Boolean).join("\n")}>
          <GameImage src={lcuAssetUrl(key.iconPath)} alt={key.name} className="h-[28px] w-[28px]" />
        </span>
      )}
      {sub && (
        <span className="absolute bottom-0 right-0 flex h-[20px] w-[20px] items-center justify-center bg-contain" style={{ backgroundImage: `url(${PG}/scoreboard-icon-frame-small.svg)` }} title={sub.name}>
          <GameImage src={lcuAssetUrl(sub.iconPath)} alt={sub.name} className="h-[12px] w-[12px]" />
        </span>
      )}
    </span>
  );
}

function Row({
  game,
  team,
  player,
  index,
  stats,
  best,
  augments,
  withAugments,
  queueId,
  onMenu,
}: {
  game: PostGame;
  team: PostTeam;
  player: PostPlayer;
  index: number;
  stats: [ColumnStat, ColumnStat];
  best: [number, number];
  augments: Map<number, ClientAugment> | null;
  withAugments: boolean;
  queueId?: number;
  onMenu: (at: ActionsAt) => void;
}) {
  const champs = useChampions();
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const enter = useTransition(DURATION.size, { delay: Math.min(index, 12) * 0.03 });
  const runes = !withAugments && showsRunes(game.gameMode);
  const bar = player.local ? "#fabe0a" : team.mine ? "#0a96aa" : "#be1e37";
  // Scaled down smoothly to the row's size: drawn straight, the big splash came out jagged.
  const art = useSmoothImage((player.splash && lcuAssetUrl(player.splash)) || skinSplashUrl(player.championId * 1000), 200);
  const shop = matchQueueToShopId(queueId, game.gameMode);
  const s = player.stats;
  const openItem = (id: number) => (e: MouseEvent) => {
    e.preventDefault();
    openItemInCatalog(id, shop);
  };
  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (!player.bot) onMenu({ player, x: e.clientX, y: e.clientY });
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={enter} className="group relative h-[40px] w-full" onContextMenu={openMenu}>
      <div className="flex h-full w-full items-center">
        <span className="h-full w-[3px] shrink-0" style={{ background: bar }} />
        <div className="relative h-full shrink-0 overflow-hidden" style={{ width: withAugments ? 265 : 336 }}>
          <span
            aria-hidden
            className={`absolute left-[10px] top-0 h-full w-[200px] bg-cover bg-[center_22%] transition-[filter] duration-200 group-hover:brightness-125 ${player.leaver ? "saturate-[.25]" : ""}`}
            style={{ backgroundImage: `url("${art}")`, WebkitMaskImage: "linear-gradient(90deg,rgba(0,0,0,.35) 0%,#000 30%,#000 52%,transparent 66%)" }}
          />
          <span aria-hidden className="absolute inset-y-0 left-0 w-[207px] bg-[linear-gradient(90deg,#010a13,rgba(1,10,19,0)_30%)] transition-opacity duration-200 group-hover:opacity-0" />
          <div className="relative flex h-full items-center">
            <span className="w-[36px] shrink-0 text-center font-display text-[17px] font-bold tabular-nums text-[#f0e6d2]">{player.level || ""}</span>
            <span className="w-[108px] shrink-0" />
            <span className="min-w-0 flex-1 pr-[4px]">
              <span className={`block truncate font-display text-[13px] font-bold leading-[18px] ${player.local ? "text-[#fabe0a]" : "text-[#f0e6d2]"}`} title={player.tag ? `${player.name}#${player.tag}` : player.name}>
                {player.name}
              </span>
              <span className="block truncate text-[12px] leading-[17px] text-[#cdbe91]/80">{player.leaver ? t("Left the game") : (champs?.get(player.championId)?.name ?? "")}</span>
            </span>
            {!player.local && !player.bot ? (
              <button type="button" onClick={openMenu} aria-label={t("Options for {name}", { name: player.name })} className="relative h-[24px] w-[24px] shrink-0">
                <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/scoreboard-row-player-actions-button.png)` }} />
                <span className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ backgroundImage: `url(${PG}/scoreboard-row-player-actions-button-hover.png)` }} />
              </button>
            ) : (
              <span className="h-[24px] w-[24px] shrink-0" />
            )}
          </div>
        </div>
        <span className="h-[26px] w-px shrink-0 bg-[#3c3c41]" />
        {runes && <Runes player={player} />}
        <span className="ml-[3px] mr-[8px] flex w-[16px] shrink-0 flex-col gap-px">
          {player.spells.map((id, i) => (
            <Slot key={i} entry={id ? spells?.get(id) : undefined} size={15} />
          ))}
        </span>
        {withAugments && (
          <span className="mr-[6px] flex shrink-0 gap-[2px]">
            {Array.from({ length: augmentCount(game) }, (_, i) => (
              <Augment key={i} id={player.augments[i] ?? 0} all={augments} />
            ))}
          </span>
        )}
        <span className="flex shrink-0 items-center">
          {player.items.map((id, i) => (
            <span key={i} className="transition-[filter] duration-100 hover:brightness-125">
              <Slot entry={id ? items?.get(id) : undefined} size={24} onContextMenu={id ? openItem(id) : undefined} />
            </span>
          ))}
          {s.roleBoundItem ? (
            <span className="ml-[6px]">
              <Slot entry={items?.get(s.roleBoundItem)} size={26} />
            </span>
          ) : null}
        </span>
        <span className="flex-1" />
        <div className="flex h-full w-[298px] shrink-0 items-center">
          <div className="flex h-full w-[90px] flex-col items-center justify-center whitespace-nowrap">
            <span className="font-display text-[13px] font-bold tabular-nums leading-[16px] text-[#f0e6d2]">
              {s.kills ?? 0} / {s.deaths ?? 0} / {s.assists ?? 0}
            </span>
            <span className="text-[11.5px] leading-[16px] text-[#a09b8c]">{t("{n} KDA", { n: decimals(kdaRatio(s), 1) })}</span>
          </div>
          <StatCell game={game} player={player} stat={stats[0]} best={best[0]} />
          <StatCell game={game} player={player} stat={stats[1]} best={best[1]} />
          <ChallengeCell gameId={game.gameId} puuid={player.puuid} />
        </div>
      </div>
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(205,250,250,.08)_88%,transparent)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
    </motion.div>
  );
}

/** Five slots as in the client, six when someone has that many. */
const augmentCount = (g: PostGame) => Math.max(5, ...g.teams.flatMap((x) => x.players.map((p) => p.augments.length)));

export function Scoreboard({ game, queueId }: { game: PostGame; queueId?: number }) {
  const [options1, options2] = useMemo(() => columnOptions(game), [game]);
  const [stats, setStats] = useState<[ColumnStat, ColumnStat]>(["totalDamageDealtToChampions", "goldEarned"]);
  const [menu, setMenu] = useState<ActionsAt | null>(null);
  const withAugments = game.teams.some((x) => x.players.some((p) => p.augments.length > 0));
  const { data: raw } = useGameData<ClientAugment[]>(withAugments ? "cherry-augments.json" : null);
  const augments = useMemo(() => (raw ? new Map(raw.map((a) => [a.id, a])) : null), [raw]);
  const best: [number, number] = [bestOf(game, stats[0]), bestOf(game, stats[1])];
  let index = 0;
  return (
    <div className="w-[956px]">
      {game.teams.map((team, ti) => {
        const sum = (key: string) => team.players.reduce((n, p) => n + (p.stats[key] ?? 0), 0);
        const arenaName = team.subteam ? ARENA_TEAMS[team.subteam - 1] : undefined;
        const bullet = <span aria-hidden className="mx-[16px] h-[8px] w-[8px] bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/scoreboard-separator-bullet.svg)` }} />;
        return (
          <section key={team.key} className={team.subteam ? "mb-[8px]" : ""}>
            <header className="flex h-[35px] items-center justify-between">
              <div className="flex items-center whitespace-nowrap text-[#a09b8c]">
                <h3 className={`font-display text-[17px] font-bold tracking-[0.05em] ${team.mine ? "text-[#0acbe6]" : "text-[#be1e37]"}`}>
                  {arenaName ? t(arenaName) : t("Team {n}", { n: ti + 1 })}
                </h3>
                {team.place ? (
                  <>
                    {bullet}
                    <span className="font-display text-[13px] font-bold tracking-[0.05em]">{t("Place {n}", { n: team.place })}</span>
                  </>
                ) : null}
                {bullet}
                <span className="flex items-center gap-[4px] font-display text-[13px] font-bold tabular-nums tracking-[0.05em]" title={t("Team's combined kill score")}>
                  <img src={`${PG}/scoreboard-kda-icon.svg`} alt="" className="h-[16px] w-[16px]" />
                  {sum("kills")} / {sum("deaths")} / {sum("assists")}
                </span>
                {bullet}
                <span className="flex items-center gap-[4px] font-display text-[13px] font-bold tabular-nums tracking-[0.05em]" title={t("Team's combined gold")}>
                  <img src={`${PG}/scoreboard-coins-icon.svg`} alt="" className="h-[16px] w-[16px]" />
                  {formatNumber(sum("goldEarned"))}
                </span>
              </div>
              {ti === 0 && (
                <div className="flex h-full w-[298px] items-center">
                  <span className="flex w-[90px] justify-center" title={t("Kill score")}>
                    <img src={`${PG}/scoreboard-kda-icon.svg`} alt="" className="h-[20px] w-[20px]" />
                  </span>
                  <Switcher options={options1} value={stats[0]} onChange={(x) => setStats([x, stats[1]])} />
                  <Switcher options={options2} value={stats[1]} onChange={(x) => setStats([stats[0], x])} />
                  <span className="flex w-[28px] justify-center" title={t("Most progressed this game")}>
                    <img src={`${PG}/scoreboard-challenge-crystal-icon.svg`} alt="" className="h-[20px] w-[20px]" />
                  </span>
                </div>
              )}
            </header>
            {team.players.map((p) => (
              <div key={p.puuid || `${team.key}-${p.championId}`}>
                <div className="h-px bg-[linear-gradient(90deg,#3c3c41_85%,transparent)]" />
                <Row game={game} team={team} player={p} index={index++} stats={stats} best={best} augments={augments} withAugments={withAugments} queueId={queueId} onMenu={setMenu} />
              </div>
            ))}
            <div className="h-px bg-[linear-gradient(90deg,#3c3c41_85%,transparent)]" />
          </section>
        );
      })}
      <PlayerActions at={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
