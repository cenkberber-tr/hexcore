// "Hexcore's item picks" in champion select, once your champion is locked in: this patch's starter,
// core items and boots for it (against your lane opponent when it is known), and situational
// items for the enemy team. One click writes them to the client as an item set, so they show in
// the in-game shop.
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ShoppingBag } from "lucide-react";
import { motion } from "framer-motion";
import { ChampionIcon } from "@/components/league";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage, Panel, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { fetchBuild } from "@/lib/champBuild";
import { resolveContext, type DDChampion } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { adviseItems, writeItemSet, type ItemAdvice, type SituationalReason } from "@/lib/itemAdvice";
import { itemIconUrl, loadItems, type DDItem } from "@/lib/items";
import type { Lane } from "@/lib/laneMeta";
import type { ClientBuild, CurrentSummoner } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t, tk, useLang } from "@/i18n";

const REASON: Record<SituationalReason, string> = {
  ad: tk("Enemy team is AD-heavy"),
  ap: tk("Enemy team is AP-heavy"),
  heal: tk("Enemy team heals a lot"),
  tanks: tk("Enemy team has several tanks"),
};

export const itemSetLabels = () => ({
  starter: t("Starter"),
  core: t("Core items"),
  boots: t("Boots"),
  situational: t("Situational"),
});

/** Data Dragon items in the app language, for the client's patch. */
function useItemData() {
  const { data: build } = useLcuQuery<ClientBuild>("/system/v1/builds");
  const locale = useLang() === "tr" ? "tr_TR" : "en_US";
  const [state, setState] = useState<{ version: string; items: Record<string, DDItem> } | null>(null);
  useEffect(() => {
    let alive = true;
    void resolveContext(build?.version, locale)
      .then(async (ctx) => {
        const items = await loadItems(ctx.version, ctx.locale);
        if (alive) setState({ version: ctx.version, items });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [build?.version, locale]);
  return state;
}

function ItemIcon({ id, version, items, size = 30 }: { id: number; version: string; items: Record<string, DDItem>; size?: number }) {
  const it = items[String(id)];
  return (
    <span className="shrink-0 overflow-hidden border border-hex-line bg-hex-black" style={{ width: size, height: size }} title={it?.name ?? `#${id}`}>
      <GameImage src={itemIconUrl(version, String(id))} alt={it?.name ?? ""} className="h-full w-full" />
    </span>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3">
      <span className="text-[10px] uppercase tracking-client text-grey-faint">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

export function ItemAdvicePanel({
  championId,
  lane,
  opponentId,
  mode,
  mapId,
  enemyIds,
  ddById,
}: {
  championId: number;
  lane: Lane | null;
  opponentId?: number;
  mode: "ranked" | "aram";
  mapId: number;
  enemyIds: number[];
  ddById: Map<number, DDChampion>;
}) {
  const reduceMotion = useReduceMotion();
  const data = useItemData();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const [build, setBuild] = useState<Awaited<ReturnType<typeof fetchBuild>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(null);
    void fetchBuild(championId, { lane, opponentId, mode })
      .then((b) => alive && setBuild(b))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [championId, lane, opponentId, mode]);

  const enemyKey = enemyIds.join(",");
  const advice = useMemo<ItemAdvice | null>(
    () => (build && data && build.championId === championId ? adviseItems(build, enemyIds, ddById, data.items) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [build, data, championId, enemyKey, ddById],
  );

  async function write() {
    if (!advice || !me?.summonerId || writing) return;
    setWriting(true);
    try {
      await writeItemSet(me.summonerId, championId, mapId, advice, itemSetLabels());
      notify.success(t("Item set written"), t("It is in the in-game shop as \"Hexcore\"."));
    } catch (e) {
      notify.error(t("Could not write the item set"), errorMessage(e));
    } finally {
      setWriting(false);
    }
  }

  const v = data?.version;
  return (
    <Panel
      title={
        <span className="flex items-center gap-1.5">
          <ShoppingBag size={12} /> {t("Hexcore's item picks")}
        </span>
      }
      actions={
        <div className="flex items-center gap-2.5">
          {advice?.opponentId ? (
            <span className="flex items-center gap-1 text-[11px] text-grey-muted">
              <ChampionIcon id={advice.opponentId} size={16} />
              {t("against {name}", { name: ddById.get(advice.opponentId)?.name ?? "" })}
            </span>
          ) : (
            advice && <span className="text-[11px] text-grey-faint">{t("This patch")}</span>
          )}
          <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!advice || writing || !me?.summonerId} onClick={() => void write()}>
            {writing ? <Spinner size={11} /> : <ShoppingBag size={11} />} {t("Write as item set")}
          </button>
        </div>
      }
      bodyClassName="p-4"
    >
      {!advice || !v || !data ? (
        <div className="flex items-center gap-2 text-[12px] text-grey-faint">
          {error ? t("No item data for this champion right now.") : <><Spinner size={12} /> {t("Loading items…")}</>}
        </div>
      ) : (
        <motion.div
          key={`${championId}:${advice.opponentId ?? 0}`}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: EASE }}
          className="flex flex-col gap-2.5"
        >
          {advice.starter.length > 0 && (
            <Row label={t("Starter")}>
              {advice.starter.map((id, i) => (
                <ItemIcon key={`${id}-${i}`} id={id} version={v} items={data.items} />
              ))}
            </Row>
          )}
          {advice.core.length > 0 && (
            <Row label={t("Core items")}>
              {advice.core.map((id, i) => (
                <span key={id} className="flex items-center gap-1.5">
                  {i > 0 && <ChevronRight size={12} className="text-grey-faint" />}
                  <ItemIcon id={id} version={v} items={data.items} size={34} />
                </span>
              ))}
              {advice.coreWinRate !== undefined && (
                <span className="ml-2 text-[11px] tabular-nums text-grey-muted">
                  {t("{n}% wins", { n: Math.round(advice.coreWinRate * 100) })}
                  {advice.corePickRate !== undefined && <span className="text-grey-faint"> · %{Math.round(advice.corePickRate * 100)} {t("pick rate")}</span>}
                </span>
              )}
            </Row>
          )}
          {advice.boots && (
            <Row label={t("Boots")}>
              <ItemIcon id={advice.boots} version={v} items={data.items} />
              <span className="text-[11.5px] text-grey-1">{data.items[String(advice.boots)]?.name}</span>
            </Row>
          )}
          {advice.situational.length > 0 && (
            <Row label={t("Situational")}>
              {advice.situational.map((s) => (
                <span key={s.id} className="flex items-center gap-2 border border-hex-line/60 bg-hex-black/40 py-1 pl-1 pr-2.5">
                  <ItemIcon id={s.id} version={v} items={data.items} size={26} />
                  <span className="leading-tight">
                    <span className="block text-[11.5px] text-gold-1">{data.items[String(s.id)]?.name}</span>
                    <span className="block text-[10px] text-grey-faint">{t(REASON[s.reason])}</span>
                  </span>
                </span>
              ))}
            </Row>
          )}
        </motion.div>
      )}
    </Panel>
  );
}
