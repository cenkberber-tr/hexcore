// A champion's card over the page it was opened from (lib/links.ts, openChampion): the Collection, the
// Store, a match… Which one is open is kept with the page's view, so Back closes it, and coming
// back to that page by Back shows it again.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { useDDragonChampions } from "@/hooks/useDDragon";
import type { LaneTables } from "@/lib/championGuide";
import type { DDChampion } from "@/lib/ddragon";
import { fetchAllLaneMeta } from "@/lib/draftMeta";
import { CHAMPION_CARD, type OpenCard } from "@/lib/links";
import { useNav } from "@/stores/navigation";
import { localeTag } from "@/i18n";
import { ChampionDetail } from "./ChampionDetail";

/** This patch's lane tables, once a card asks for them; empty when OP.GG can't be reached. */
function useLaneTables(wanted: boolean): LaneTables | null {
  const [tables, setTables] = useState<LaneTables | null>(null);
  useEffect(() => {
    if (!wanted || tables?.size) return;
    let alive = true;
    void fetchAllLaneMeta()
      .catch((): LaneTables => new Map())
      .then((m) => alive && setTables(m));
    return () => {
      alive = false;
    };
    // Asked again with the next card when nothing came.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  return tables;
}

export default function ChampionCard() {
  const card = useNav((s) => s.view[CHAMPION_CARD]) as OpenCard | null | undefined;
  const { ctx, champions } = useDDragonChampions();
  const tables = useLaneTables(!!card);
  const list = useMemo(() => [...(champions ?? [])].sort((a, b) => a.name.localeCompare(b.name, localeTag())), [champions]);
  const at = card ? list.findIndex((c) => c.key === String(card.id)) : -1;
  const champ = at < 0 ? null : list[at]!;
  // Going to the next or the previous champion keeps the same card; a new one starts afresh.
  const browsing = useRef(false);
  const key = useRef("");
  const shown = useRef<OpenCard | null>(null);
  if (card && shown.current !== card) {
    if (!browsing.current) key.current = `${card.id}:${card.at}`;
    browsing.current = false;
  }
  shown.current = card ?? null;
  const show = (next: OpenCard | null, push: boolean) => useNav.getState().setView(CHAMPION_CARD, next, push);
  const go = (c: DDChampion) => {
    browsing.current = true;
    show({ id: Number(c.key), at: Date.now() }, false);
  };
  return (
    <AnimatePresence>
      {card && champ && ctx && (
        <ChampionDetail
          key={key.current}
          ctx={ctx}
          champ={champ}
          tables={tables}
          initialSkinNum={card.skin}
          onClose={() => show(null, true)}
          prev={at > 0 ? list[at - 1]! : null}
          next={at < list.length - 1 ? list[at + 1]! : null}
          onGo={go}
        />
      )}
    </AnimatePresence>
  );
}
