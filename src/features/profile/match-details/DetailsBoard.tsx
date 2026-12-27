// The match details window's Scoreboard tab, at the client's sizes: the shown player's team first,
// a 35px row per player (keystone, spells, level, champion, name, items, K/D/A, minions, gold) and,
// beside each team, its bans and objectives. A row's right click opens the player menu.

import { ClientImg } from "@/components/ui";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { HoverTip } from "@/components/HoverTip";
import { RoundChampionIcon } from "@/components/league";
import { openItemInCatalog, Slot, useLookup } from "@/components/Loadout";
import { DURATION, useTransition } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { showsRunes } from "@/lib/postGame";
import { championIconUrl } from "@/lib/assets";
import type { ClientAugment } from "@/lib/augments";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { dragonsOf, type Timeline } from "@/lib/matchOverview";
import { statOf, type PostGame, type PostPlayer, type PostTeam } from "@/lib/postGame";
import { t, tk } from "@/i18n";
import { PLACES } from "../../postgame/HeaderParts";
import { PlayerActions, type ActionsAt } from "../../postgame/PlayerActions";
import { ARENA_TEAMS, Augment } from "../../postgame/Scoreboard";
import { MH } from "./parts";

export interface RawTeam {
  teamId: number;
  bans?: { championId: number; pickTurn: number }[];
  towerKills?: number;
  inhibitorKills?: number;
  baronKills?: number;
  dragonKills?: number;
  riftHeraldKills?: number;
  hordeKills?: number;
}

const BLUE = "#0a96aa";
const RED = "#be1e37";
const NO_MINIONS = new Set(["CHERRY", "KIWI", "KIWI_JADE"]);
const SUBTEAM_ART = ["poro", "minion", "scuttle", "krug", "raptor", "sentinel", "wolf", "gromp"];
const STAT = "font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] tabular-nums";

/** One of `icons.png`'s marks, in the text colour: kills, minions, gold. */
function Mark({ row }: { row: 0 | 1 | 2 }) {
  const mask = `url(${MH}/icons.png) 0 ${-20 * row}px / 20px 140px no-repeat`;
  return <span aria-hidden className="block h-[20px] w-[20px] shrink-0 bg-current" style={{ mask, WebkitMask: mask }} />;
}

const DRAGON_ROW: Record<string, number> = { AIR_DRAGON: 0, EARTH_DRAGON: 1, FIRE_DRAGON: 2, WATER_DRAGON: 3, ELDER_DRAGON: 4 };

function Objective({ row, count, label, dragons }: { row: number; count: number; label: string; dragons?: string[] }) {
  const kinds = [...new Set(dragons ?? [])].filter((d) => d in DRAGON_ROW);
  return (
    <HoverTip
      tip={
        <div className="px-[14px] py-[10px] text-center text-gold-1">
          {label}
          {kinds.length > 0 && (
            <div className="mt-[8px] flex justify-center gap-[12px]">
              {kinds.map((d) => (
                <span key={d} className="flex flex-col items-center gap-[2px] tabular-nums">
                  <span className="block h-[20px] w-[20px]" style={{ background: `url(${MH}/elemental-dragons.png) 0 ${-20 * DRAGON_ROW[d]!}px / cover no-repeat` }} />
                  {dragons!.filter((x) => x === d).length}
                </span>
              ))}
            </div>
          )}
        </div>
      }
      className="mb-[12px] flex w-[20px] flex-col items-center"
    >
      <span className="block h-[20px] w-[20px]" style={{ background: `url(${MH}/right_icons_grub.png) 0 ${-20 * row}px / 20px 140px no-repeat` }} />
      <span className="text-[12px] leading-[16px] tabular-nums text-gold-1">{count}</span>
    </HoverTip>
  );
}

function Ban({ id }: { id: number }) {
  const champs = useChampions();
  const name = champs?.get(id)?.name ?? t("No ban");
  return (
    <span title={name} className="relative block h-[31px] w-[31px] overflow-hidden border-2 border-[#5c5b57] bg-hex-black">
      {id > 0 && <ClientImg src={championIconUrl(id)} alt={name} draggable={false} className="h-full w-full" />}
      <span aria-hidden className="absolute left-[12px] top-[-7px] h-[41px] w-[2px] rotate-45 bg-[#5c5b57]" />
    </span>
  );
}

function Side({ raw, team, mapId, gameMode, color, timeline, ids }: { raw: RawTeam; team: PostTeam; mapId: number; gameMode: string; color: string; timeline?: Timeline; ids: ReadonlyMap<string, number> }) {
  const bans = [...(raw.bans ?? [])].sort((a, b) => a.pickTurn - b.pickTurn);
  const objectives = gameMode !== "CHERRY";
  const dragons = useMemo(() => dragonsOf(timeline, new Set(team.players.flatMap((p) => ids.get(playerKey(p)) ?? []))), [timeline, team, ids]);
  if (!bans.length && !objectives) return null;
  const rows: [number, number, string, string[]?][] = [
    [0, raw.towerKills ?? 0, t("Towers Destroyed")],
    [1, raw.inhibitorKills ?? 0, t("Inhibitors Destroyed")],
    ...(mapId === 11
      ? ([
          [2, raw.baronKills ?? 0, t("Barons slain")],
          [3, raw.dragonKills ?? 0, t("Dragons slain"), dragons],
          [4, raw.riftHeraldKills ?? 0, t("Rift Heralds slain")],
          [6, raw.hordeKills ?? 0, t("Voidgrubs slain")],
        ] as [number, number, string, string[]?][])
      : []),
  ];
  return (
    <aside className="absolute left-[783px] top-[3px] w-[216px] border-l border-[#1e282d] pl-[32px]">
      <h4 className="mb-[12px] whitespace-nowrap font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.04em]" style={{ color }}>
        {bans.length ? (objectives ? t("Bans + Objectives") : t("Bans")) : t("Objectives")}
      </h4>
      {bans.length > 0 && (
        <div className="mb-[14px] flex w-[184px] flex-wrap gap-x-[28px] gap-y-[6px]">
          {bans.map((b, i) => (
            <Ban key={i} id={b.championId} />
          ))}
        </div>
      )}
      {objectives && (
        <div className={`-ml-[6px] flex ${mapId === 11 ? "w-[174px] justify-between" : "gap-[28px]"}`}>
          {rows.map(([row, count, label, d]) => (
            <Objective key={row} row={row} count={count} label={label} dragons={d} />
          ))}
        </div>
      )}
    </aside>
  );
}

/** A player of the scoreboard, back to the timeline's participant. */
export const playerKey = (p: Pick<PostPlayer, "puuid" | "championId">) => `${p.puuid}:${p.championId}`;

function Row({ runes, player, index, minions, withAugments, augments, banned, mapId, onMenu }: { /** The mode has rune pages. */ runes: boolean; player: PostPlayer; mapId: number; index: number; minions: boolean; withAugments: boolean; augments: Map<number, ClientAugment> | null; banned: boolean; onMenu: (at: ActionsAt) => void }) {
  const champs = useChampions();
  const perks = useLookup("perks.json");
  const spells = useLookup("summoner-spells.json");
  const items = useLookup("items.json");
  const enter = useTransition(DURATION.size, { delay: Math.min(index, 12) * 0.025 });
  const s = player.stats;
  const color = player.local ? "text-[#fabe0a]" : "text-gold-1";
  const name = player.name || champs?.get(player.championId)?.name || "";
  // The client leaves the trinket out where augments need its room.
  const bag = withAugments ? player.items.slice(0, 6) : player.items;
  const cell = (id: number, key: number | string, size = 23): ReactNode => (
    <span key={key} className="-ml-px block border border-gold-5 bg-hex-black/50 transition-[filter] duration-100 first:ml-0 hover:brightness-125" style={{ width: size + 1, height: size + 1 }}>
      {id ? (
        <Slot
          entry={items?.get(id)}
          size={size - 1}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openItemInCatalog(id);
          }}
        />
      ) : null}
    </span>
  );
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={enter}
      onContextMenu={(e) => {
        e.preventDefault();
        if (player.puuid && !player.bot) onMenu({ player, x: e.clientX, y: e.clientY, build: { items: player.items, championId: player.championId, mapId } });
      }}
      className="relative h-[35px] w-[730px] transition-colors duration-100 hover:bg-[linear-gradient(90deg,transparent,rgb(var(--teal-1)/.06)_10%,rgb(var(--teal-1)/.06)_90%,transparent)]"
    >
      <span className="absolute left-0 top-[6px] h-[24px] w-[24px] [&_img]:border-0">{runes && s.perk0 ? <Slot entry={perks?.get(s.perk0)} size={24} /> : null}</span>
      <span className="absolute left-[26px] top-[5px] flex flex-col gap-px">
        {player.spells.map((id, i) => (
          <Slot key={i} entry={id ? spells?.get(id) : undefined} size={13} />
        ))}
      </span>
      <span className={`absolute left-[45px] top-[9px] w-[24px] text-center ${STAT} ${color}`}>{player.level || ""}</span>
      <span title={champs?.get(player.championId)?.name} className="absolute left-[74px] top-[2px] h-[32px] w-[32px] rounded-full p-[2px]" style={{ background: player.local ? "#fabe0a" : "linear-gradient(0deg,rgb(var(--gold-dim)),rgb(var(--ring-1)) 23%,rgb(var(--ring-2)) 93%,rgb(var(--gold-2)))" }}>
        <RoundChampionIcon id={player.championId} size={28} ring={0} />
      </span>
      <span className={`absolute left-[114px] w-[130px] truncate text-[12px] leading-[16px] tracking-[0.025em] ${player.local ? "text-[#fabe0a]" : "text-[#a09b8c]"}`} style={{ top: banned ? 4 : 10 }} title={player.tag ? `${name}#${player.tag}` : name}>
        {name}
      </span>
      {banned && <span className="absolute left-[114px] top-[18px] w-[130px] truncate text-[12px] leading-[16px] text-[#be1e37]">{t("Disruptive")}</span>}
      <span className="absolute top-[6px] flex items-center" style={{ left: withAugments ? 260 : 270 }}>
        {bag.map((id, i) => cell(id, i))}
        {s.roleBoundItem ? <span className="ml-[8px]">{cell(s.roleBoundItem, "role")}</span> : null}
        {withAugments && (
          <span className="ml-[8px] flex gap-[2px]">
            {Array.from({ length: Math.max(5, player.augments.length) }, (_, i) => (
              <Augment key={i} id={player.augments[i] ?? 0} all={augments} />
            ))}
          </span>
        )}
      </span>
      <span className={`absolute right-0 top-[9px] flex ${STAT} ${color}`}>
        <span className="flex w-[102px] justify-center">
          {[s.kills ?? 0, s.deaths ?? 0, s.assists ?? 0].map((n, i) => (
            <Fragment key={i}>
              {i > 0 && "/"}
              <span className="w-[26px] text-center">{n}</span>
            </Fragment>
          ))}
        </span>
        {minions && <span className="w-[94px] text-center">{statOf(player, "cs")}</span>}
        <span className="w-[62px] text-center">{formatNumber(s.goldEarned ?? 0)}</span>
      </span>
    </motion.div>
  );
}

/** `startedAt`: when the game was made (ms); its players can be reported for a while after. */
export function DetailsBoard({ game, raw, mapId, startedAt, timeline, ids, transgressors }: { game: PostGame; raw: RawTeam[]; mapId: number; startedAt?: number; timeline?: Timeline; ids: ReadonlyMap<string, number>; transgressors: ReadonlySet<string> }) {
  const [menu, setMenu] = useState<ActionsAt | null>(null);
  const { data: me } = useLcuQuery<{ puuid: string }>("/lol-summoner/v1/current-summoner", { retry: false, keep: true });
  // `local` marks whose match list this is; the menu needs to know which one is you.
  const openMenu = (at: ActionsAt) =>
    setMenu({
      ...at,
      player: me ? { ...at.player, local: at.player.puuid === me.puuid } : at.player,
      report: {
        gameId: game.gameId,
        from: "history",
        championId: at.build?.championId ?? 0,
        played: !!me && game.teams.some((x) => x.players.some((p) => p.puuid === me.puuid)),
        startedAt,
      },
    });
  const withAugments = game.teams.some((x) => x.players.some((p) => p.augments.length > 0));
  const { data: list } = useGameData<ClientAugment[]>(withAugments ? "cherry-augments.json" : null);
  const augments = useMemo(() => (list ? new Map(list.map((a) => [a.id, a])) : null), [list]);
  const arena = game.teams.some((x) => x.subteam);
  // Your own team first; Arena's in the order they finished.
  const teams = useMemo(() => (arena ? game.teams : [...game.teams].sort((a, b) => Number(b.mine) - Number(a.mine))), [game, arena]);
  const minions = !NO_MINIONS.has(game.gameMode);
  let index = 0;
  return (
    <div className="client-scroll h-full overflow-y-auto overflow-x-hidden pb-[12px] pl-[33px] pr-[14px]">
      {teams.map((team, ti) => {
        const sum = (key: string) => team.players.reduce((n, p) => n + (p.stats[key] ?? 0), 0);
        const color = team.mine ? BLUE : RED;
        const side = arena ? (ti === 0 ? raw[0] : undefined) : raw.find((r) => String(r.teamId) === team.key);
        const number = [...game.teams].sort((a, b) => Number(a.key) - Number(b.key)).indexOf(team) + 1;
        return (
          <section key={team.key} className="relative mt-[11px] min-h-[110px] first:mt-0">
            <header className="flex h-[28px] w-[730px] items-center whitespace-nowrap" style={{ color }}>
              <h3 className="flex w-[120px] shrink-0 items-center font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em]">
                {team.subteam ? (
                  <>
                    {t(ARENA_TEAMS[team.subteam - 1] ?? tk("Team"))}
                    <img src={`${MH}/images/subteams/${SUBTEAM_ART[team.subteam - 1] ?? "poro"}.svg`} alt="" className="ml-[8px] h-[28px] w-[28px]" />
                  </>
                ) : (
                  t("Team {n}", { n: number })
                )}
              </h3>
              <span className={`flex items-center ${STAT}`} title={t("Team's combined kill score")}>
                {[sum("kills"), sum("deaths"), sum("assists")].map((n, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span className="w-[25px] text-center">/</span>}
                    {n}
                  </Fragment>
                ))}
                <span className="ml-[9px]">
                  <Mark row={0} />
                </span>
              </span>
              <span className={`ml-[30px] flex items-center gap-[3px] text-[#a09b8c] ${STAT}`} title={t("Team's combined gold")}>
                {formatNumber(sum("goldEarned"))}
                <Mark row={2} />
              </span>
              {team.place ? <span className="ml-[30px] font-display text-[12px] font-bold tracking-[0.05em] text-[#a09b8c]">{t(PLACES[team.place - 1] ?? PLACES[0]!)}</span> : null}
              <span className="ml-auto flex text-[#a09b8c]">
                <span className="flex w-[102px] justify-center" title={t("Kill score")}>
                  <Mark row={0} />
                </span>
                {minions && (
                  <span className="flex w-[94px] justify-center" title={t("Minions slain")}>
                    <Mark row={1} />
                  </span>
                )}
                <span className="flex w-[62px] justify-center" title={t("Gold earned")}>
                  <Mark row={2} />
                </span>
              </span>
            </header>
            {team.players.map((p) => (
              <Row key={playerKey(p)} runes={showsRunes(game.gameMode)} player={p} mapId={mapId} index={index++} minions={minions} withAugments={withAugments} augments={augments} banned={transgressors.has(playerKey(p))} onMenu={openMenu} />
            ))}
            {side && <Side raw={side} team={team} mapId={mapId} gameMode={game.gameMode} color={color} timeline={timeline} ids={ids} />}
          </section>
        );
      })}
      <PlayerActions at={menu} onClose={() => setMenu(null)} />
    </div>
  );
}
