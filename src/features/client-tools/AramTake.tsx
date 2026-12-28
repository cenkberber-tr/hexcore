// Settings of the champions automation takes in ARAM: your own list, in order, and those you play most.
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { byMostPlayed, MOST_PLAYED } from "@/lib/aramTake";
import { useAutomation } from "@/stores/automation";
import { Choice } from "../panel/ui";
import { localeTag, t } from "@/i18n";

/** Any number of champions; dragged into order, the first goes first. */
export function AramList() {
  const list = useAutomation((a) => a.aramChampions);
  const set = (aramChampions: number[]) => useAutomation.getState().set({ aramChampions });
  const champs = useChampions();
  const [held, setHeld] = useState<number | null>(null);
  const free = useMemo(
    () => [...(champs?.values() ?? [])].filter((c) => c.id > 0 && !list.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name, localeTag())).map((c) => ({ value: String(c.id), label: c.name })),
    [champs, list],
  );
  const moveTo = (over: number) => {
    if (held === null || held === over) return;
    const next = list.filter((id) => id !== held);
    next.splice(list.indexOf(over), 0, held);
    set(next);
  };
  return (
    <div className="flex flex-col gap-[10px]">
      <Select size="sm" className="w-[220px]" aria-label={t("Add a champion")} placeholder={t("Add a champion")} value="" onChange={(v) => v && set([...list, Number(v)])} options={free} />
      {list.length === 0 ? (
        <p className="text-[12px] text-grey-faint">{t("Add a champion, or nothing happens.")}</p>
      ) : (
        <div className="flex flex-wrap gap-[8px]">
          {list.map((id, i) => {
            const name = champs?.get(id)?.name ?? "";
            return (
              <div
                key={id}
                draggable="true"
                title={list.length > 1 ? t("{name}: drag to change the order", { name }) : name}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(id));
                  setHeld(id);
                }}
                onDragEnter={() => moveTo(id)}
                onDragOver={(e) => held !== null && e.preventDefault()}
                onDrop={(e) => e.preventDefault()}
                onDragEnd={() => setHeld(null)}
                className={`group relative cursor-grab transition-opacity duration-150 ${held === id ? "opacity-40" : ""}`}
              >
                <ChampionIcon id={id} size={40} />
                <span aria-hidden className="absolute bottom-0 left-0 min-w-[15px] bg-hex-black/90 px-[3px] text-center text-[10px] font-bold leading-[14px] text-gold-1">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => set(list.filter((x) => x !== id))}
                  aria-label={t("Remove {name}", { name })}
                  title={t("Remove {name}", { name })}
                  className="absolute right-0 top-0 flex h-[16px] w-[16px] items-center justify-center bg-hex-black/90 text-grey-1 opacity-0 transition-[color,opacity] duration-150 hover:text-loss focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** How many of those you play most, and who they are. */
export function AramMost() {
  const count = useAutomation((a) => a.aramMostCount);
  const champs = useChampions();
  const { data } = useLcuQuery<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery", { keep: true, retry: false });
  const most = useMemo(() => byMostPlayed(data ?? []).slice(0, count), [data, count]);
  return (
    <div className="flex flex-col gap-[10px]">
      <div className="w-[220px]">
        <Choice label={t("How many champions")} value={String(count)} onChange={(v) => useAutomation.getState().set({ aramMostCount: Number(v) })} options={MOST_PLAYED.map((n) => ({ id: String(n), label: t("{n} champions", { n }) }))} />
      </div>
      {most.length > 0 && (
        // Ten in a row.
        <div className="flex max-w-[374px] flex-wrap gap-[6px]">
          {most.map((id) => (
            <span key={id} title={champs?.get(id)?.name}>
              <ChampionIcon id={id} size={32} />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
