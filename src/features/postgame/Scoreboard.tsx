// The end-of-game scoreboard, in the client's sizes (its own styles, 956px wide, 40px rows): per
// team its name, score and gold, then a row per player with level, champion art, spells, runes or
// augments, items, K/D/A, two columns whose stat the arrows over them change, and the challenge
// that moved most. The ··· button opens the row's menu; resting on a row shows its quickest actions
// beside it. Players who have left this screen's chat are dimmed.
//
// Motion: rows fade in one after another; a column's numbers fade and its bars slide to the new stat.

import { ArtBack } from "@/components/ArtBack";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Slot, matchQueueToShopId, openItemInCatalog, useLookup } from "@/components/Loadout";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { centeredSplashUrl, lcuAssetUrl } from "@/lib/assets";
import { useSmoothImage } from "@/lib/smoothImage";
import { augmentLabel, type ClientAugment } from "@/lib/augments";
import { stripTags } from "@/lib/ddragon";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { challengeIcon, type GameChallenge } from "@/lib/progression";
import {
  bestOf,
  columnOptions,
  kdaRatio,
  playersOf,
  showsRunes,
  statOf,
  topChallenge,
  type ColumnStat,
  type PostGame,
  type PostPlayer,
  type PostTeam,
} from "@/lib/postGame";
import { localeTag, t, tk } from "@/i18n";
import { HoverTip } from "@/components/HoverTip";
import { ChallengeTip } from "./ChallengeTip";
import { PlayerActions, useQuickActions, type ActionsAt, type QuickActions } from "./PlayerActions";
import { PG } from "./art";

const MUTES = "/lol-chat/v1/player-mutes";

const STAT_INFO: Record<ColumnStat, { label: string; icon: string; bar?: string; perMinute?: number }> = {
  totalDamageDealtToChampions: { label: tk("Damage dealt to champions"), icon: "scoreboard-sword-icon", bar: "#cdfafa" },
  totalDamageTaken: { label: tk("Damage taken from champions"), icon: "scoreboard-stat-switcher-shield", bar: "#1f995c" },
  timeCCingOthers: { label: tk("Crowd control score"), icon: "scoreboard-stat-switcher-cc-score", bar: "#8566ff" },
  goldEarned: { label: tk("Gold earned"), icon: "scoreboard-coins-icon", perMinute: 0 },
  cs: { label: tk("Minions slain"), icon: "scoreboard-stat-switcher-minions-slain", perMinute: 1 },
  visionScore: { label: tk("Vision score"), icon: "scoreboard-stat-switcher-eye", perMinute: 1 },
};

/** Arena's teams by number, as the client names them. */
export const ARENA_TEAMS = [tk("Poro"), tk("Minion"), tk("Scuttle"), tk("Krug"), tk("Raptor"), tk("Sentinel"), tk("Wolf"), tk("Gromp")];

/** The client writes these without a thousands separator ("1055 / min"). */
const decimals = (n: number, d: number) => n.toLocaleString(localeTag(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false });
const BIG = "font-display text-[14px] font-bold tabular-nums leading-[18px] tracking-[0.065em] text-gold-1";
const SMALL = "whitespace-nowrap text-[12px] leading-[16px] tracking-[0.025em] text-grey-1";

/** A client icon drawn in the text colour. */
function MaskIcon({ name, size, flip = false }: { name: string; size: number; flip?: boolean }) {
  const mask = `url(${PG}/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden className={`block shrink-0 bg-current ${flip ? "-scale-x-100" : ""}`} style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}

function Switcher({ options, value, onChange }: { options: ColumnStat[]; value: ColumnStat; onChange: (s: ColumnStat) => void }) {
  const step = (by: number) => onChange(options[(options.indexOf(value) + by + options.length) % options.length]!);
  const info = STAT_INFO[value];
  return (
    <div className="flex h-full w-[90px] items-center justify-center text-grey-1">
      <button type="button" onClick={() => step(-1)} aria-label={t("Previous stat")} className="transition-colors duration-150 hover:text-gold-1">
        <MaskIcon name="scoreboard-stat-switcher-arrow" size={20} />
      </button>
      <motion.span key={value} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade, ease: EASE }} title={t(info.label)}>
        <MaskIcon name={info.icon} size={20} />
      </motion.span>
      <button type="button" onClick={() => step(1)} aria-label={t("Next stat")} className="transition-colors duration-150 hover:text-gold-1">
        <MaskIcon name="scoreboard-stat-switcher-arrow" size={20} flip />
      </button>
    </div>
  );
}

/** `best`: the match's highest, which gets the star; `teamBest`: the team's, which fills the bar. */
function StatCell({ game, player, stat, best, teamBest, className = "" }: { game: PostGame; player: PostPlayer; stat: ColumnStat; best: number; teamBest: number; className?: string }) {
  const info = STAT_INFO[stat];
  const value = statOf(player, stat);
  const slide = useTransition(0.43);
  return (
    <div className={`flex h-full w-[90px] flex-col items-center justify-center ${className}`}>
      <motion.span
        key={stat}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: DURATION.fade, ease: EASE }}
        className={`relative flex h-[18px] items-center ${BIG}`}
      >
        {info.bar && value > 0 && value === best && <img src={`${PG}/scoreboard-row-stat-star-icon.svg`} alt={t("Best in the match")} className="mr-[2px] h-[14px] w-[14px]" />}
        {formatNumber(value)}
      </motion.span>
      <span className="flex h-[16px] items-center">
        {info.bar ? (
          <span className="block h-[4px] w-[52px] bg-grey-3">
            <motion.span
              className="block h-full origin-left transition-colors duration-500"
              style={{ background: player.local ? "#fabe0a" : info.bar }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: teamBest > 0 ? value / teamBest : 0 }}
              transition={slide}
            />
          </span>
        ) : (
          <motion.span key={stat} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade, ease: EASE }} className={SMALL}>
            {t("{n} / min", { n: decimals(value / Math.max(game.seconds / 60, 1), info.perMinute ?? 0) })}
          </motion.span>
        )}
      </span>
    </div>
  );
}

function ChallengeCell({ gameId, player, me, onOpen }: { gameId: number; player: PostPlayer; me: Mine; onOpen: () => void }) {
  const { puuid } = player;
  const path = puuid ? `/lol-challenges/v1/updated-challenges/${gameId}/${encodeURIComponent(puuid)}` : null;
  const { data } = useLcuQuery<Record<string, GameChallenge> | GameChallenge[]>(path, { retry: false, refetchOn: path ? [path] : undefined });
  const top = useMemo(() => topChallenge(Object.values(data ?? {}).filter((c) => c && typeof c === "object" && "currentLevel" in c)) as GameChallenge | undefined, [data]);
  const icon = top && challengeIcon(top);
  return top && icon ? (
    <span onMouseEnter={onOpen}>
      <HoverTip side="left" className="block h-[28px] w-[28px]" tip={<ChallengeTip challenge={top} me={player.local ? undefined : me.name} mine={me.challenges?.[top.id]} />}>
        <GameImage src={lcuAssetUrl(icon)} alt={top.name} className="h-full w-full object-contain" />
      </HoverTip>
    </span>
  ) : (
    <span className="block h-[28px] w-[28px] rounded-full border border-grey-3/70 bg-hex-black/30" />
  );
}

/** Your own standing, which other players' challenges are compared to. */
interface Mine {
  name: string;
  challenges?: Record<string, GameChallenge>;
}

/** The client's buttons that appear on a row: Invite and Add Friend. Report is in the row's menu, as there. */
function RowButtons({ player, quick }: { player: PostPlayer; quick: QuickActions }) {
  const button = (label: string, on: boolean, onClick: () => void, icon: ReactNode) => (
    <button type="button" aria-label={label} title={label} disabled={!on} onClick={onClick} className="flex h-[24px] w-[26px] items-center justify-center text-grey-1 transition-colors duration-150 enabled:hover:text-gold-1 disabled:opacity-40">
      {icon}
    </button>
  );
  return (
    <span className="pointer-events-none absolute inset-y-0 right-[27px] flex w-[190px] items-center justify-end bg-[linear-gradient(270deg,#1d2e32_35%,rgba(29,46,50,0)_75%)] opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
      {button(t("Invite to Party"), quick.canInvite(player), () => quick.invite(player), <MaskIcon name="scoreboard-action-invite-to-party" size={20} />)}
      {button(t("Add Friend"), quick.canAdd(player), () => quick.add(player), <MaskIcon name="scoreboard-action-add-friend" size={20} />)}
    </span>
  );
}

const RARITY: Record<string, { edge: string; icon: string }> = {
  kSilver: { edge: "#5b5a56", icon: "#a3b9bd" },
  kGold: { edge: "#5b5a56", icon: "#e3c49f" },
  kPrismatic: { edge: "linear-gradient(180deg,#e78fff,#70008f)", icon: "#f2c2ff" },
};

export function Augment({ id, all }: { id: number; all: Map<number, ClientAugment> | null }) {
  const a = id ? all?.get(id) : undefined;
  const look = RARITY[a?.rarity ?? ""] ?? { edge: "#5b5a56", icon: "#ffffff" };
  const mask = a ? `url("${lcuAssetUrl(a.augmentSmallIconPath)}") center / contain no-repeat` : undefined;
  const desc = stripTags(a?.augmentDescTRA ?? a?.descTRA ?? "").replace(/\s+/g, " ").trim();
  return (
    <span title={a ? [augmentLabel(a, id, t("Empower")), desc].filter(Boolean).join("\n") : undefined} className="relative block h-[24px] w-[24px] shrink-0 p-px" style={{ background: look.edge }}>
      <span className={`block h-full w-full ${a ? "bg-hex-black" : "bg-grey-4"}`} />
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
        <span className="absolute left-0 top-0 isolate flex h-[30px] w-[30px] items-center justify-center" title={[key.name, stripTags(key.shortDesc ?? "")].filter(Boolean).join("\n")}>
          <ArtBack src={`${PG}/scoreboard-icon-frame.svg`} className="bg-contain" />
          <GameImage src={lcuAssetUrl(key.iconPath)} alt={key.name} className="h-[28px] w-[28px]" />
        </span>
      )}
      {sub && (
        <span className="absolute bottom-0 right-0 isolate flex h-[20px] w-[20px] items-center justify-center" title={sub.name}>
          <ArtBack src={`${PG}/scoreboard-icon-frame-small.svg`} className="bg-contain" />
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
  teamBest,
  augments,
  withAugments,
  queueId,
  away,
  muted,
  quick,
  me,
  onCompare,
  onMenu,
  sample,
}: {
  game: PostGame;
  team: PostTeam;
  player: PostPlayer;
  index: number;
  stats: [ColumnStat, ColumnStat];
  best: [number, number];
  teamBest: [number, number];
  augments: Map<number, ClientAugment> | null;
  withAugments: boolean;
  queueId?: number;
  /** Has left this screen. */
  away: boolean;
  /** Riot muted this player (the client says so in the champion's place). */
  muted: boolean;
  quick: QuickActions;
  me: Mine;
  onCompare: () => void;
  onMenu: (at: ActionsAt) => void;
  sample: boolean;
}) {
  const champs = useChampions();
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const enter = useTransition(DURATION.size, { delay: Math.min(index, 12) * 0.03 });
  const runes = !withAugments && showsRunes(game.gameMode);
  const bar = player.local ? "#fabe0a" : team.mine ? "#0a96aa" : "#be1e37";
  // Scaled down smoothly to the row's size: drawn straight, the big splash came out jagged.
  const art = useSmoothImage(centeredSplashUrl(player.championId, player.splash), 247);
  const shop = matchQueueToShopId(queueId, game.gameMode);
  const s = player.stats;
  const openItem = (id: number) => (e: MouseEvent) => {
    e.preventDefault();
    openItemInCatalog(id, shop);
  };
  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (!player.bot) onMenu({ player, x: e.clientX, y: e.clientY, report: { gameId: game.gameId, from: "postgame", championId: player.championId, played: true, custom: game.gameType === "CUSTOM_GAME", sample } });
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={enter} className="group relative h-[40px] w-full" onContextMenu={openMenu}>
      <div className="flex h-full w-full items-center">
        <span className="h-full w-[3px] shrink-0" style={{ background: bar }} />
        <div className="relative h-full shrink-0 overflow-hidden" style={{ width: withAugments ? 265 : 336 }}>
          <span
            aria-hidden
            className={`absolute left-[-40px] top-0 h-full w-[247px] bg-[length:100%_auto] bg-no-repeat brightness-[1.15] transition-opacity duration-300 [background-position:0_-20px] ${player.leaver ? "saturate-[.25]" : ""} ${away ? "opacity-50" : ""}`}
            style={{ backgroundImage: `url("${art}")`, WebkitMaskImage: "linear-gradient(90deg,hsla(0,0%,77%,.26) 8.34%,hsla(0,0%,77%,.9) 34.37%,hsla(0,0%,77%,0) 75.3%)", WebkitMaskPosition: "25px 0" }}
          />
          <span aria-hidden className="absolute inset-y-0 left-0 w-[207px] bg-[linear-gradient(90deg,rgb(var(--hex-black)),rgb(var(--hex-black)/0)_37.09%)]" />
          <div className="relative flex h-full items-center">
            <span className="w-[37px] shrink-0 text-center font-display text-[18px] font-bold tabular-nums tracking-[0.05em] text-gold-1">{player.level || ""}</span>
            <span className="w-[80px] shrink-0" />
            <span className="min-w-0 flex-1 pr-[4px]">
              <span className={`block truncate font-display text-[13px] font-bold leading-[18px] tracking-[0.045em] ${player.local ? "text-[#fabe0a]" : "text-gold-1"}`} title={player.tag ? `${player.name}#${player.tag}` : player.name}>
                {player.name}
              </span>
              <span className={`block truncate text-[12px] leading-[15px] tracking-[0.025em] ${muted ? "text-loss" : "text-grey-1"}`}>{muted ? t("System Muted") : player.leaver ? t("Left the game") : (champs?.get(player.championId)?.name ?? "")}</span>
            </span>
            {!player.local && !player.bot && <RowButtons player={player} quick={quick} />}
            {!player.local && !player.bot ? (
              <button type="button" onClick={openMenu} aria-label={t("Options for {name}", { name: player.name })} className="relative mr-[2px] h-[20px] w-[25px] shrink-0">
                <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/scoreboard-row-player-actions-button.png)` }} />
                <span className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ backgroundImage: `url(${PG}/scoreboard-row-player-actions-button-hover.png)` }} />
              </button>
            ) : (
              <span className="mr-[2px] h-[20px] w-[25px] shrink-0" />
            )}
          </div>
        </div>
        <span className="h-[26px] w-px shrink-0 bg-grey-3" />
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
        <span className="ml-[2px] flex shrink-0 items-center">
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
          <div className="relative left-[4px] flex h-full w-[90px] flex-col items-center justify-center whitespace-nowrap">
            <span className={BIG}>
              {s.kills ?? 0} / {s.deaths ?? 0} / {s.assists ?? 0}
            </span>
            <span className={SMALL}>{t("{n} KDA", { n: decimals(kdaRatio(s), 1) })}</span>
          </div>
          <StatCell game={game} player={player} stat={stats[0]} best={best[0]} teamBest={teamBest[0]} className="relative left-[3px]" />
          <StatCell game={game} player={player} stat={stats[1]} best={best[1]} teamBest={teamBest[1]} />
          <ChallengeCell gameId={game.gameId} player={player} me={me} onOpen={onCompare} />
        </div>
      </div>
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(var(--teal-1)/.08)_88%,transparent)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
    </motion.div>
  );
}

/** Five slots as in the client, six when someone has that many. */
const augmentCount = (g: PostGame) => Math.max(5, ...g.teams.flatMap((x) => x.players.map((p) => p.augments.length)));

/** The PUUIDs still in this screen's chat room, or null while that isn't known. */
function usePresent(live: boolean): Set<string> | null {
  const { data: rooms } = useLcuQuery<{ id: string; type: string }[]>(live ? "/lol-chat/v1/conversations" : null, { refetchOn: ["/lol-chat/v1/conversations"], retry: false });
  const room = rooms?.find((r) => r.type === "postGame")?.id;
  const path = room ? `/lol-chat/v1/conversations/${encodeURIComponent(room)}/participants` : null;
  const { data } = useLcuQuery<{ puuid?: string; id?: string }[]>(path, { refetchOn: ["/lol-chat/v1/conversations"], retry: false });
  return useMemo(() => {
    const ids = (data ?? []).map((p) => p.puuid || p.id?.split("@")[0]).filter((x): x is string => !!x);
    return ids.length ? new Set(ids) : null;
  }, [data]);
}

export function Scoreboard({ game, queueId, live = true }: { game: PostGame; queueId?: number; live?: boolean }) {
  const [options1, options2] = useMemo(() => columnOptions(game), [game]);
  const [stats, setStats] = useState<[ColumnStat, ColumnStat]>(["totalDamageDealtToChampions", "goldEarned"]);
  const [menu, setMenu] = useState<ActionsAt | null>(null);
  const quick = useQuickActions();
  const present = usePresent(live);
  // All of your challenges, asked for when the first card to compare them on opens.
  const [compare, setCompare] = useState(false);
  const { data: mutes } = useLcuQuery<Record<string, { isSystemMuted?: boolean }>>(live ? MUTES : null, { refetchOn: [MUTES], retry: false });
  const { data: challenges } = useLcuQuery<Record<string, GameChallenge>>(compare ? "/lol-challenges/v1/challenges/local-player" : null, { retry: false });
  const self = playersOf(game).find((p) => p.local);
  const me: Mine = { name: self ? (self.tag ? `${self.name} #${self.tag}` : self.name) : "", challenges };
  const withAugments = game.teams.some((x) => x.players.some((p) => p.augments.length > 0));
  const { data: raw } = useGameData<ClientAugment[]>(withAugments ? "cherry-augments.json" : null);
  const augments = useMemo(() => (raw ? new Map(raw.map((a) => [a.id, a])) : null), [raw]);
  const best: [number, number] = [bestOf(game, stats[0]), bestOf(game, stats[1])];
  let index = 0;
  return (
    <div className="w-[956px]">
      {game.teams.map((team, ti) => {
        const sum = (key: string) => team.players.reduce((n, p) => n + (p.stats[key] ?? 0), 0);
        const teamBest: [number, number] = [Math.max(0, ...team.players.map((p) => statOf(p, stats[0]))), Math.max(0, ...team.players.map((p) => statOf(p, stats[1])))];
        const arenaName = team.subteam ? ARENA_TEAMS[team.subteam - 1] : undefined;
        const bullet = <span aria-hidden className="mx-[17px] h-[8px] w-[8px] bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/scoreboard-separator-bullet.svg)` }} />;
        return (
          <section key={team.key} className={team.subteam ? "mb-[8px]" : ""}>
            <header className="flex h-[35px] items-center justify-between">
              <div className="flex items-center whitespace-nowrap text-grey-1">
                <h3 className={`font-display text-[17px] font-bold tracking-[0.075em] ${team.mine ? "text-win" : "text-[#be1e37]"}`}>
                  {arenaName ? t(arenaName) : t("Team {n}", { n: ti + 1 })}
                </h3>
                {team.place ? (
                  <>
                    {bullet}
                    <span className="font-display text-[13px] font-bold tracking-[0.05em]">{t("Place {n}", { n: team.place })}</span>
                  </>
                ) : null}
                {bullet}
                <span className="flex items-center gap-[4px] font-display text-[13px] font-bold tabular-nums tracking-[0.1em]" title={t("Team's combined kill score")}>
                  <img src={`${PG}/scoreboard-kda-icon.svg`} alt="" className="h-[16px] w-[16px]" />
                  {sum("kills")} / {sum("deaths")} / {sum("assists")}
                </span>
                {bullet}
                <span className="flex items-center gap-[4px] font-display text-[13px] font-bold tabular-nums tracking-[0.1em]" title={t("Team's combined gold")}>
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
                <Row game={game} team={team} player={p} index={index++} stats={stats} best={best} teamBest={teamBest} away={!!present && !p.local && !p.bot && !present.has(p.puuid)} muted={!!mutes?.[p.puuid]?.isSystemMuted} quick={quick} me={me} onCompare={() => setCompare(true)} augments={augments} withAugments={withAugments} queueId={queueId} onMenu={setMenu} sample={!live} />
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
