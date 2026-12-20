// "Choose your champion" card picker for subset modes (ARAM, ARAM: Mayhem):
// shows the offered champions as vertical client-style cards right under the timer
// banner so a single click picks and locks in the champion.
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Award, Sparkles } from "lucide-react";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { skinSplashUrl } from "@/lib/assets";
import type { MasteryEntry } from "@/lib/champRecommend";
import { ddImg, type DDChampion } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { loadPlayerSeasonDetails, peekSeasonDetails, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import type { ChampSelectAction, ChampionSummary, CurrentSummoner, RegionLocale } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";

const ROLE_LABELS: Record<string, string> = {
  Assassin: tk("Assassin"),
  Fighter: tk("Fighter"),
  Mage: tk("Mage"),
  Marksman: tk("Marksman"),
  Support: tk("Support"),
  Tank: tk("Tank"),
};

function normalizeTag(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const hit = Object.keys(ROLE_LABELS).find((k) => k.toLowerCase() === raw.toLowerCase());
  return hit ? t(ROLE_LABELS[hit]!) : raw;
}

export function SubsetChampionPicker({
  offered,
  action,
  champs,
  takenIds,
}: {
  offered: number[];
  action: ChampSelectAction;
  champs: Map<number, ChampionSummary> | null;
  takenIds: Set<number>;
}) {
  const reduceMotion = useReduceMotion();
  const { champions: ddChamps } = useDDragonChampions();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: mastery } = useLcuQuery<MasteryEntry[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const [snap, setSnap] = useState<SeasonDetailsSnapshot | undefined>(() => (me?.puuid ? peekSeasonDetails(me.puuid) : undefined));
  const [pickingId, setPickingId] = useState<number | null>(null);

  useEffect(() => {
    if (!me?.puuid) return;
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails(
      { puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, platformId: region?.region || "TR1" },
      { signal: ctrl.signal, onUpdate: (s) => setSnap(s) },
    );
    return () => ctrl.abort();
  }, [me?.puuid, me?.gameName, me?.tagLine, region?.region]);

  const ddById = useMemo(() => new Map<number, DDChampion>((ddChamps ?? []).map((c) => [Number(c.key), c])), [ddChamps]);
  const masteryById = useMemo(() => new Map((mastery ?? []).map((m) => [m.championId, m])), [mastery]);

  const statsById = useMemo(() => {
    const out = new Map<number, { games: number; wins: number }>();
    if (!me?.puuid || !snap?.details.length) return out;
    const puuids = new Set([me.puuid, snap.opggPuuid].filter((p): p is string => !!p));
    const myName = me.gameName?.toLowerCase();
    const myTag = me.tagLine?.toLowerCase();
    for (const d of snap.details) {
      if (d.gameDuration < 300) continue;
      const ident = d.participantIdentities.find(
        (i) =>
          puuids.has(i.player.puuid) ||
          (!!myName && i.player.gameName?.toLowerCase() === myName && (!myTag || i.player.tagLine?.toLowerCase() === myTag)),
      );
      if (!ident) continue;
      const part = d.participants.find((p) => p.participantId === ident.participantId);
      if (!part || part.championId <= 0) continue;
      const cur = out.get(part.championId) ?? { games: 0, wins: 0 };
      cur.games++;
      if (part.stats.win) cur.wins++;
      out.set(part.championId, cur);
    }
    return out;
  }, [me?.puuid, me?.gameName, me?.tagLine, snap?.details, snap?.opggPuuid]);

  async function pickCard(championId: number) {
    if (pickingId !== null || takenIds.has(championId)) return;
    setPickingId(championId);
    try {
      try {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${action.id}`, {
          championId,
          completed: true,
        });
      } catch {
        await lcu.patch(`/lol-champ-select/v1/session/actions/${action.id}`, { championId });
        await lcu.post(`/lol-champ-select/v1/session/actions/${action.id}/complete`);
      }
    } catch (e) {
      notify.error(t("Could not lock in champion"), errorMessage(e));
    } finally {
      setPickingId(null);
    }
  }

  return (
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      className="lol-panel overflow-hidden border-gold-3/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold-4/35 bg-gold-6/15 px-4 py-2.5">
        <span className="flex items-center gap-2 font-display text-[12px] font-bold uppercase tracking-client text-gold-1">
          <Sparkles size={14} className="text-gold-2" />
          {t("Choose your champion")}
        </span>
        <span className="text-[11px] text-grey-faint">{t("Click a card to pick right away")}</span>
      </div>

      <div className="flex flex-wrap items-stretch justify-center gap-4 bg-gradient-to-b from-hex-panel/60 to-hex-black/90 px-5 py-5">
        {offered.map((id, idx) => {
          const dd = ddById.get(id);
          const summary = champs?.get(id);
          const name = dd?.name ?? summary?.name ?? `#${id}`;
          const role = normalizeTag(dd?.tags[0] ?? summary?.roles[0]);
          const artUrl = dd ? ddImg.loading(dd.id, 0) : skinSplashUrl(id * 1000);
          const m = masteryById.get(id);
          const stat = statsById.get(id);
          const wr = stat && stat.games > 0 ? Math.round((stat.wins / stat.games) * 100) : null;
          const wrCls = wr === null ? "" : wr >= 55 ? "text-[#7fe39a]" : wr <= 45 ? "text-loss" : "text-gold-1";
          const taken = takenIds.has(id);
          const busy = pickingId === id;

          return (
            <motion.button
              key={id}
              type="button"
              disabled={pickingId !== null || taken}
              onClick={() => void pickCard(id)}
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: reduceMotion ? 0 : idx * 0.05, ease: EASE }}
              className="group relative aspect-[308/440] w-[168px] overflow-hidden border border-gold-4/70 bg-hex-black text-center transition-all hover:-translate-y-1 hover:border-gold-1 hover:shadow-[0_0_24px_rgba(200,170,110,0.28)] disabled:cursor-not-allowed disabled:opacity-55 sm:w-[184px]"
            >
              <GameImage
                src={artUrl}
                alt={name}
                className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-hex-black via-hex-black/60 to-transparent" />

              {(!!(m && m.championLevel > 0) || (stat && stat.games > 0)) && (
                <div className="absolute inset-x-2 top-2 flex items-center justify-between gap-1">
                  {m && m.championLevel > 0 ? (
                    <span
                      title={t("Mastery level {n}", { n: m.championLevel })}
                      className="inline-flex items-center gap-1 border border-gold-4/55 bg-hex-black/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-gold-1"
                    >
                      <Award size={10} className="text-gold-2" />
                      {m.championLevel}
                    </span>
                  ) : (
                    <span />
                  )}

                  {stat && stat.games > 0 && wr !== null && (
                    <span
                      title={t("{w}W {l}L", { w: stat.wins, l: stat.games - stat.wins })}
                      className={`border border-hex-line bg-hex-black/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${wrCls}`}
                    >
                      %{wr} · {stat.games}
                    </span>
                  )}
                </div>
              )}

              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 px-3 pb-3.5 pt-8">
                {role && <span className="text-[10px] font-semibold uppercase tracking-wider text-gold-3">{role}</span>}
                <span className="font-display text-[15px] font-bold leading-tight text-gold-1 group-hover:text-white">
                  {name}
                </span>
                <span className="mt-1 inline-flex items-center gap-1 border border-gold-4/60 bg-hex-black/75 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold-2 transition-colors group-hover:border-gold-2 group-hover:bg-gold-6/70 group-hover:text-gold-1">
                  {busy ? (
                    <>
                      <Spinner size={10} /> {t("Locking in…")}
                    </>
                  ) : taken ? (
                    t("Already picked")
                  ) : (
                    t("Select")
                  )}
                </span>
              </div>

              {busy && (
                <div className="absolute inset-0 flex items-center justify-center bg-hex-black/45">
                  <Spinner size={22} />
                </div>
              )}
            </motion.button>
          );
        })}
      </div>
    </motion.section>
  );
}
