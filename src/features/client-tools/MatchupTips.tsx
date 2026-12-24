// Matchup tips in champion select, for every champion (not only those Riot wrote tips for):
// - each enemy: Riot's "playing against" tips when it has them (Data Dragon enemytips), and
//   always its passive and ultimate with the ultimate's cooldowns, in the app language;
// - your lane opponent also gets this patch's matchup from OP.GG: who wins the lane, who gets
//   solo kills, how to play it, when your champion is strongest, and OP.GG's tip;
// - you: Riot's "playing as" tips.
import { useEffect, useMemo, useRef, useState } from "react";
import { Shield, Swords } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { FadeSwitch } from "@/components/motion";
import { GameImage, Panel } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { fetchMatchupBuild, type LaneEdge, type MatchupInfo } from "@/lib/champBuild";
import { ddImg, getChampionDetail, stripTags, type DDChampionDetail, type DDContext } from "@/lib/ddragon";
import type { Lane } from "@/lib/laneMeta";
import { t, tk, useLang } from "@/i18n";

function useDetails(ids: number[]) {
  const { ctx, champions } = useDDragonChampions();
  const [details, setDetails] = useState<Map<number, DDChampionDetail>>(new Map());
  const aliases = useMemo(() => new Map((champions ?? []).map((c) => [Number(c.key), c.id])), [champions]);
  const fetchedRef = useRef<Set<string>>(new Set());
  const key = ids.join(",");

  useEffect(() => {
    if (!ctx) return;
    let alive = true;
    const langKey = `${ctx.version}:${ctx.locale}`;
    for (const id of ids) {
      const alias = aliases.get(id);
      const cacheKey = `${langKey}:${id}`;
      if (!alias || fetchedRef.current.has(cacheKey)) continue;
      fetchedRef.current.add(cacheKey);
      getChampionDetail(ctx, alias)
        .then((d) => alive && setDetails((m) => new Map(m).set(id, d)))
        .catch(() => {
          fetchedRef.current.delete(cacheKey);
        });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, aliases, key]);

  return { details, ctx };
}

/** This patch's matchup against the lane opponent (Summoner's Rift only). */
function useMatchup(myChampionId: number, opponentId: number | undefined, lane: Lane | null | undefined) {
  const [info, setInfo] = useState<MatchupInfo | null>(null);
  useEffect(() => {
    setInfo(null);
    if (!myChampionId || !opponentId || !lane) return;
    let alive = true;
    void fetchMatchupBuild(myChampionId, opponentId, lane)
      .then((b) => alive && setInfo(b.matchup ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [myChampionId, opponentId, lane]);
  return info;
}

const shorten = (text: string, max = 170) => {
  const s = stripTags(text).replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

const EDGE_LABEL: Record<LaneEdge, string> = { me: tk("You"), opponent: tk("Them"), even: tk("Even") };
const EDGE_TONE: Record<LaneEdge, string> = { me: "text-[#7fe39a]", opponent: "text-loss", even: "text-gold-1" };
const STYLE_LABEL: Record<string, string> = { aggressive: tk("Aggressive"), even: tk("Even"), passive: tk("Passive") };

/** When your champion does best in this matchup, from its win rate by game length. */
function powerCurve(m: MatchupInfo): string | null {
  const pts = [...m.gameLengths].sort((a, b) => a.minute - b.minute);
  if (pts.length < 2) return null;
  const early = pts[0]!.winRate;
  const late = pts[pts.length - 1]!.winRate;
  if (early - late >= 0.02) return t("Stronger early: try to end it");
  if (late - early >= 0.02) return t("Stronger late: play safe early");
  return t("Even all game");
}

function Chip({ label, value, tone = "text-gold-1" }: { label: string; value: string; tone?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-hex-line bg-hex-black/55 px-2 py-0.5 text-[11px]">
      <span className="text-grey-faint">{label}</span>
      <span className={`font-semibold ${tone}`}>{value}</span>
    </span>
  );
}

function AbilityLine({ ctx, icon, kind, name, cooldown, text }: { ctx: DDContext | null; icon?: string; kind: string; name: string; cooldown?: string; text: string }) {
  return (
    <div className="flex gap-2.5">
      <div className="h-8 w-8 shrink-0 overflow-hidden border border-hex-line bg-hex-black">{icon && ctx && <GameImage src={icon} alt={name} className="h-full w-full" />}</div>
      <div className="min-w-0 text-[11.5px] leading-snug">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[9.5px] uppercase tracking-wider text-grey-faint">{kind}</span>
          <span className="font-semibold text-gold-1">{name}</span>
          {cooldown && <span className="tabular-nums text-grey-muted">{t("Cooldown {cd} s", { cd: cooldown })}</span>}
        </div>
        <div className="text-grey-2">{text}</div>
      </div>
    </div>
  );
}

interface Tab {
  key: string;
  championId: number;
  name: string;
  against: boolean;
  laneOpponent: boolean;
}

export function MatchupTips({
  myChampionId,
  enemyIds,
  laneOpponentId,
  lane,
  focus,
}: {
  myChampionId: number;
  enemyIds: number[];
  /** The enemy most likely in your lane: it comes first and gets this patch's matchup. */
  laneOpponentId?: number;
  lane?: Lane | null;
  /** The enemy shown first when it opens. */
  focus?: number;
}) {
  const lang = useLang();
  const uniqueEnemies = useMemo(() => {
    const ids = [...new Set(enemyIds.filter((x) => x > 0))];
    return laneOpponentId && ids.includes(laneOpponentId) ? [laneOpponentId, ...ids.filter((x) => x !== laneOpponentId)] : ids;
  }, [enemyIds, laneOpponentId]);
  const ids = useMemo(() => [...new Set([myChampionId, ...uniqueEnemies].filter((x) => x > 0))], [myChampionId, uniqueEnemies]);
  const { details, ctx } = useDetails(ids);
  const matchup = useMatchup(myChampionId, laneOpponentId, lane);

  const tabs = useMemo<Tab[]>(() => {
    const list: Tab[] = uniqueEnemies.map((eid) => ({
      key: `enemy-${eid}`,
      championId: eid,
      name: details.get(eid)?.name ?? `#${eid}`,
      against: true,
      laneOpponent: eid === laneOpponentId,
    }));
    const mine = myChampionId > 0 ? details.get(myChampionId) : undefined;
    if (mine?.allytips?.length) list.push({ key: `ally-${myChampionId}`, championId: myChampionId, name: mine.name, against: false, laneOpponent: false });
    return list;
  }, [uniqueEnemies, details, myChampionId, laneOpponentId]);

  const [selectedKey, setSelectedKey] = useState(focus ? `enemy-${focus}` : "");
  const activeKey = tabs.some((x) => x.key === selectedKey) ? selectedKey : (tabs[0]?.key ?? "");
  const active = tabs.find((x) => x.key === activeKey);
  if (!active) return null;
  const d = details.get(active.championId);
  const ult = d?.spells?.[3];
  const showMatchup = active.laneOpponent && matchup && matchup.opponentId === active.championId;
  const curve = showMatchup ? powerCurve(matchup) : null;

  return (
    <Panel title={t("Matchup tips")} bodyClassName="p-0">
      {tabs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-hex-line bg-hex-black/45 px-4 py-2">
          {tabs.map((tab) => {
            const on = tab.key === activeKey;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSelectedKey(tab.key)}
                className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[11px] transition-colors ${
                  on
                    ? tab.against
                      ? "border-loss/70 bg-loss/15 font-semibold text-gold-1"
                      : "border-teal-3/70 bg-teal-5/40 font-semibold text-gold-1"
                    : "border-hex-line bg-hex-black/60 text-grey-muted hover:border-gold-4 hover:text-gold-1"
                }`}
              >
                <ChampionIcon id={tab.championId} size={20} />
                {tab.against ? <Swords size={10} className="text-loss" /> : <Shield size={10} className="text-teal-2" />}
                <span>{tab.name}</span>
                {tab.laneOpponent && <span className="text-[9px] uppercase tracking-wider text-gold-3">{t("Lane")}</span>}
              </button>
            );
          })}
        </div>
      )}

      <FadeSwitch id={active.key}>
        <div className="flex gap-3 px-4 py-3.5">
          <ChampionIcon id={active.championId} size={38} />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-gold-1">
              {active.against ? <Swords size={12} className="text-loss" /> : <Shield size={12} className="text-teal-2" />}
              {active.against ? t("Against {name}", { name: active.name }) : t("Playing {name}", { name: active.name })}
            </div>

            {showMatchup && (
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <Chip label={t("Lane")} value={t(EDGE_LABEL[matchup.laneAdvantage])} tone={EDGE_TONE[matchup.laneAdvantage]} />
                  <Chip label={t("Solo kills")} value={t(EDGE_LABEL[matchup.soloKillAdvantage])} tone={EDGE_TONE[matchup.soloKillAdvantage]} />
                  <Chip label={t("Play style")} value={t(STYLE_LABEL[matchup.playStyle] ?? matchup.playStyle)} />
                  {curve && <Chip label={t("Power")} value={curve} />}
                </div>
                {matchup.tip && (
                  <div className="border-l-2 border-gold-4/60 bg-hex-black/40 px-2.5 py-1.5 text-[11.5px] leading-snug text-grey-1">
                    {matchup.tip}
                    {lang === "tr" && <span className="ml-1.5 border border-hex-line px-1 text-[9px] uppercase tracking-wider text-grey-faint">{t("English")}</span>}
                    <span className="ml-1.5 text-[10px] text-grey-faint">OP.GG</span>
                  </div>
                )}
              </div>
            )}

            {(active.against ? d?.enemytips : d?.allytips)?.length ? (
              <ul className="list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-grey-1">
                {(active.against ? d!.enemytips! : d!.allytips!).map((tip, i) => (
                  <li key={i}>{stripTags(tip)}</li>
                ))}
              </ul>
            ) : null}

            {active.against && d && (
              <div className="flex flex-col gap-2 border-t border-hex-line/60 pt-2.5">
                <AbilityLine
                  ctx={ctx}
                  icon={ctx ? ddImg.passive(ctx, d.passive.image.full) : undefined}
                  kind={t("Passive")}
                  name={d.passive.name}
                  text={shorten(d.passive.description)}
                />
                {ult && (
                  <AbilityLine
                    ctx={ctx}
                    icon={ctx ? ddImg.spell(ctx, ult.image.full) : undefined}
                    kind={t("Ultimate (R)")}
                    name={ult.name}
                    cooldown={ult.cooldownBurn}
                    text={shorten(ult.description)}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </FadeSwitch>
    </Panel>
  );
}
