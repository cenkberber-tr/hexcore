// What Hexcore knows about an enemy pick. The card beside its row: your record against it, how your
// champion does into it, who beats it, your own best picks, its cooldowns and what it is like.
// Under each column, that team as a whole: its damage split and how tough, controlling and mobile
// it is. All of it from champions everyone can see (the lane is a guess, and says so).
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChampionIcon } from "@/components/league";
import { EASE } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import type { VsEnemyBreakdown } from "@/lib/champRecommend";
import { ddImg, getChampionDetail, type DDChampionDetail } from "@/lib/ddragon";
import type { CounterData, LaneMetaEntry } from "@/lib/draftMeta";
import { ENOUGH_GAMES, headToHead, levelOf, recordTone, standsOut, teamProfile, type ChampionTraits, type TeamTrait } from "@/lib/enemyIntel";
import { formatNumber } from "@/lib/format";
import { loadGameData, useGameData } from "@/lib/gameData";
import type { Lane } from "@/lib/laneMeta";
import { formatPercent } from "@/lib/statNames";
import { t, tk, useLang } from "@/i18n";
import { ROLES } from "./ChampionCard";

export interface EnemyIntel {
  lane: Lane | null;
  /** This patch's place in that lane. */
  meta?: LaneMetaEntry;
  counters?: CounterData;
  /** Your games against it. */
  you?: VsEnemyBreakdown;
}

export const TONE = { good: "text-[#0acbe6]", bad: "text-[#e84057]", none: "text-[#a09b8c]" };
const DAMAGE: Record<string, string> = { kPhysical: tk("Physical damage"), kMagic: tk("Magic damage"), kMixed: tk("Mixed damage") };
const LEVELS = [tk("Low##level"), tk("Medium##level"), tk("High##level")];

const wr = (n: number) => formatPercent(Math.round(n));

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-[#3c3c41] px-[14px] py-[9px]">
      <div className="mb-[6px] text-[10px] font-bold uppercase leading-[12px] tracking-[0.08em] text-gold-3">{label}</div>
      {children}
    </div>
  );
}

function Record({ label, games, wins, losses, winRate }: { label: string; games: number; wins: number; losses: number; winRate: number }) {
  return (
    <div className="flex items-baseline justify-between gap-[10px]">
      <span>{label}</span>
      <span className="tabular-nums text-gold-1">
        {t("{w}W {l}L", { w: wins, l: losses })} · <b className={TONE[recordTone(games, winRate)]}>{wr(winRate)}</b>
      </span>
    </div>
  );
}

/** Three marks, `n` of them lit. */
function Marks({ label, n }: { label: string; n: number }) {
  return (
    <div className="flex items-center justify-between gap-[8px]">
      <span className="truncate">{label}</span>
      <span className="flex shrink-0 gap-[4px]">
        {[1, 2, 3].map((k) => (
          <span key={k} className={`block h-[7px] w-[7px] rotate-45 border border-gold-4 ${k <= n ? "bg-gold-2" : ""}`} />
        ))}
      </span>
    </div>
  );
}

const Champ = ({ id, children }: { id: number; children: ReactNode }) => (
  <div className="flex w-[48px] flex-col items-center gap-[3px] text-[11px] leading-[13px]">
    <ChampionIcon id={id} size={32} />
    {children}
  </div>
);

export function EnemyCard({ id, name, intel, myChampionId, myChampionName, laneName }: { id: number; name: string; intel: EnemyIntel; myChampionId: number; myChampionName?: string; laneName: string }) {
  const { data } = useGameData<ChampionTraits>(`champions/${id}.json`);
  const { ctx, champions } = useDDragonChampions();
  const alias = champions?.find((c) => Number(c.key) === id)?.id;
  const [detail, setDetail] = useState<DDChampionDetail | null>(null);
  useEffect(() => {
    if (!ctx || !alias) return;
    let alive = true;
    void getChampionDetail(ctx, alias)
      .then((d) => alive && setDetail(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ctx, alias]);

  const attack = data?.tacticalInfo?.attackType;
  const kind = [...(data?.roles ?? []).map((r) => (ROLES[r] ? t(ROLES[r]!) : r)), attack === "melee" ? t("Melee") : attack === "ranged" ? t("Ranged") : ""].filter(Boolean).join(" · ");
  const damage = data?.tacticalInfo?.damageType;
  const { meta, counters, you } = intel;
  const mine = headToHead(myChampionId, counters);
  const beatenBy = [...(counters?.beatenBy ?? [])].sort((a, b) => b.winRate - a.winRate).slice(0, 5);
  const best = (you?.bestPicks ?? []).filter((p) => p.season.games > 0 && p.championId !== myChampionId).slice(0, 5);
  const style = data?.playstyleInfo;

  return (
    <div className="w-[286px]">
      <div className="flex items-start gap-[11px] px-[14px] pb-[10px] pt-[12px]">
        <ChampionIcon id={id} size={44} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[16px] font-bold leading-[19px] tracking-[0.03em] text-gold-1">{name}</div>
          {/* Heights kept while the texts load, so the card doesn't jump. */}
          <div className="min-h-[16px] truncate">{kind}</div>
          <div className={`min-h-[16px] ${damage === "kMagic" ? "text-[#6fb7ff]" : damage === "kPhysical" ? "text-[#ff9d5c]" : "text-gold-soft"}`}>{damage && DAMAGE[damage] ? t(DAMAGE[damage]!) : ""}</div>
        </div>
      </div>

      {intel.lane && (
        <Section label={t("{lane}, by where it is usually played", { lane: laneName })}>
          {meta ? (
            <div className="flex items-baseline justify-between gap-[10px]">
              <span>{t("Tier {n}##patch", { n: meta.tier })}</span>
              <span className="tabular-nums text-gold-1">{t("{wr} win rate · {pr} picked", { wr: formatPercent(Math.round(meta.winRate * 1000) / 10), pr: formatPercent(Math.round(meta.pickRate * 1000) / 10) })}</span>
            </div>
          ) : (
            <span>{t("Not played enough in this lane to rank")}</span>
          )}
          {mine && (
            <div className="mt-[3px] flex items-baseline justify-between gap-[10px]">
              <span className="truncate">{t("{name} against it", { name: myChampionName ?? "" })}</span>
              <span className="shrink-0 tabular-nums text-gold-1">
                <b className={mine.winRate >= 50 ? TONE.good : TONE.bad}>{formatPercent(Math.round(mine.winRate * 10) / 10)}</b> · {t("{n} games", { n: formatNumber(mine.games) })}
              </span>
            </div>
          )}
        </Section>
      )}

      <Section label={t("You against it")}>
        {you && you.season.games > 0 ? (
          <>
            <Record label={t("This season")} {...you.season} />
            {you.last30.games > 0 && you.last30.games < you.season.games && <Record label={t("Last 30 days")} {...you.last30} />}
            {you.season.games < ENOUGH_GAMES && <div className="mt-[2px] text-[11px] text-[#7c776b]">{t("Too few games to say much")}</div>}
          </>
        ) : (
          <span>{t("You haven't played against it this season")}</span>
        )}
      </Section>

      {best.length > 0 && (
        <Section label={t("What you beat it with")}>
          <div className="flex gap-[4px]">
            {best.map((p) => (
              <Champ key={p.championId} id={p.championId}>
                <span className={`whitespace-nowrap tabular-nums ${TONE[recordTone(p.season.games, p.season.winRate)]}`}>{t("{w}W {l}L", { w: p.season.wins, l: p.season.losses })}</span>
              </Champ>
            ))}
          </div>
        </Section>
      )}

      {beatenBy.length > 0 && (
        <Section label={t("Strong against it")}>
          <div className="flex gap-[4px]">
            {beatenBy.map((m) => (
              <Champ key={m.championId} id={m.championId}>
                <span className="tabular-nums text-[#0acbe6]">{formatPercent(Math.round(m.winRate * 1000) / 10)}</span>
              </Champ>
            ))}
          </div>
        </Section>
      )}

      <Section label={t("Cooldowns (s)")}>
        <div className="flex min-h-[48px] gap-[4px]">
          {(detail?.spells ?? []).slice(0, 4).map((s, i) => (
            <div key={s.id ?? i} className="flex w-[61px] flex-col items-center gap-[3px]">
              <span className="relative block h-[32px] w-[32px] border border-[#3c3c41]">
                {ctx && <GameImage src={ddImg.spell(ctx, s.image.full)} alt="" className="h-[30px] w-[30px]" />}
                <span className="absolute -bottom-[1px] -right-[1px] flex h-[13px] w-[13px] items-center justify-center bg-hex-black text-[10px] font-bold leading-none text-gold-1">{"QWER"[i]}</span>
              </span>
              <span className="whitespace-nowrap text-[11px] tabular-nums leading-[13px] text-gold-1">{shortCooldown(s.cooldownBurn)}</span>
            </div>
          ))}
        </div>
      </Section>

      {style && (
        <div className="grid grid-cols-2 gap-x-[18px] gap-y-[3px] border-t border-[#3c3c41] px-[14px] py-[9px]">
          <Marks label={t("Damage")} n={style.damage ?? 0} />
          <Marks label={t("Durability")} n={style.durability ?? 0} />
          <Marks label={t("Crowd control")} n={style.crowdControl ?? 0} />
          <Marks label={t("Mobility")} n={style.mobility ?? 0} />
        </div>
      )}
      <div className="border-t border-[#3c3c41] px-[14px] py-[7px] text-[11px] text-gold-3">{t("Click for how to play against it")}</div>
    </div>
  );
}

/** "120/100/80" as "120–80"; one number when every rank has the same. */
function shortCooldown(burn?: string): string {
  const parts = (burn ?? "").split("/").filter(Boolean);
  if (!parts.length) return "–";
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  return first === last ? first : `${first}–${last}`;
}

/** The game data of the enemy champions, as it arrives. */
function useTraits(ids: number[]): (ChampionTraits | undefined)[] {
  const lang = useLang();
  const [known, setKnown] = useState<Map<number, ChampionTraits>>(new Map());
  const key = ids.join();
  useEffect(() => {
    let alive = true;
    for (const id of ids)
      void loadGameData<ChampionTraits>(`champions/${id}.json`, lang)
        .then((c) => alive && setKnown((m) => (m.get(id) === c ? m : new Map(m).set(id, c))))
        .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang]);
  return ids.map((id) => known.get(id));
}

/** The one line under a team: for the enemy what to do about it, for yours what it lacks. */
const NOTES: Record<TeamTrait, string> = {
  armor: tk("Mostly physical damage: armor goes a long way"),
  magicResist: tk("Mostly magic damage: magic resist goes a long way"),
  noFront: tk("Nobody to stand in front yet"),
  onlyPhysical: tk("Little magic damage: they only need armor"),
  onlyMagic: tk("Little physical damage: they only need magic resist"),
  littleControl: tk("Little crowd control"),
};

/**
 * A team as a whole, under its column. Yours stands where the chat opens: the chat covers it while
 * it is in use (BottomBar).
 */
export function TeamSummary({ ids, side }: { ids: number[]; side: "ally" | "enemy" }) {
  const p = teamProfile(useTraits(ids));
  const trait = p && standsOut(p, side);
  return (
    <AnimatePresence>
      {p && (
        <motion.section
          key="team"
          aria-label={side === "ally" ? t("Your team##draft") : t("Enemy team")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className={`absolute top-[518px] w-[270px] text-[11px] leading-[14px] text-[#a09b8c] ${side === "ally" ? "left-[24px]" : "right-[24px]"}`}
        >
          <div className="flex justify-between font-bold tabular-nums">
            <span className="text-[#ff9d5c]">{t("Physical {n}", { n: formatPercent(p.physical) })}</span>
            <span className="text-[#6fb7ff]">{t("Magic {n}", { n: formatPercent(100 - p.physical) })}</span>
          </div>
          <div className="mt-[5px] h-[4px] overflow-hidden bg-[#3f84c4]">
            <motion.div initial={false} animate={{ width: `${p.physical}%` }} transition={{ duration: 0.35, ease: EASE }} className="h-full bg-[#d9793a]" />
          </div>
          <div className="mt-[10px] grid grid-cols-[auto_auto_auto] justify-between">
            {(
              [
                [t("Durability"), p.durability],
                [t("Crowd control"), p.crowdControl],
                [t("Mobility"), p.mobility],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <div>{label}</div>
                <div className={`mt-[2px] text-[12px] font-bold ${levelOf(value) === 2 ? "text-gold-1" : "text-gold-soft"}`}>{t(LEVELS[levelOf(value)]!)}</div>
              </div>
            ))}
          </div>
          <div className="mt-[8px] min-h-[14px] text-gold-2">{trait && t(NOTES[trait])}</div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
