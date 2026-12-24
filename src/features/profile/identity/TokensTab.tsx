// The identity window's tokens: every challenge you have a level in, for the banner's three slots.
import { useMemo, useState, type ReactNode } from "react";
import { GameImage, Select, Spinner } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import type { CollectionChallenge, Heading } from "@/lib/challengeCollection";
import { groupTokens, type TokenOrder, type Tokens } from "@/lib/identity";
import { challengeIcon } from "@/lib/progression";
import { useSessionState } from "@/stores/sessionState";
import { t, tk } from "@/i18n";
import { CollectionTip } from "../challenges/CollectionTips";
import { levelName, useCollection } from "../challenges/parts";
import { art, Controls, EmptySearch, HeadingRow, isNew, List, matches, Pip, SearchBox, SELECT, SELECT_BUTTON, Tips, useOnLeave, useTips } from "./parts";

const ORDERS: { value: `${TokenOrder}_${"UP" | "DOWN"}`; label: string }[] = [
  { value: "RARITY_UP", label: tk("Rarity ▲") },
  { value: "RARITY_DOWN", label: tk("Rarity ▼") },
  { value: "LEVEL_UP", label: tk("Tier ▲") },
  { value: "LEVEL_DOWN", label: tk("Tier ▼") },
  { value: "ACQUIRED_UP", label: tk("Time earned ▲") },
  { value: "ACQUIRED_DOWN", label: tk("Time earned ▼") },
];
const CATEGORIES = [
  { value: "ALL", label: tk("All") },
  { value: "EXPERTISE", label: tk("Expertise") },
  { value: "TEAMWORK", label: tk("Teamwork & Strategy") },
  { value: "IMAGINATION", label: tk("Imagination") },
  { value: "VETERANCY", label: tk("Veterancy") },
  { value: "COLLECTION", label: tk("Collection") },
  { value: "LEGACY", label: tk("Legacy") },
];

const headingText = (h: Heading) => {
  if (h?.by === "top") return t("Top {n}%", { n: h.percent });
  if (h?.by === "level") return levelName(h.level);
  if (h?.by === "year") return t("Earned in {year}", { year: h.year });
  return t("Other");
};

export function TokensTab({ list, tokens, slot, slots, seen: [seen, markSeen], onPick }: { list: CollectionChallenge[]; tokens: Tokens; slot: number; slots: ReactNode; seen: [number | null, () => void]; onPick: (id: number) => void }) {
  const { text } = useCollection();
  const [query, setQuery] = useState("");
  const [order, setOrder] = useSessionState<string>("identity.tokens.order", "RARITY_UP");
  const [category, setCategory] = useState("ALL");
  const tips = useTips("right");
  useOnLeave(markSeen);
  const groups = useMemo(() => {
    const [by, way] = order.split("_") as [TokenOrder, string];
    const shown = list.filter((c) => {
      if (category !== "ALL" && c.category !== category) return false;
      const tx = text(c);
      return matches(query, tx.name, tx.short, tx.description);
    });
    return groupTokens(shown, by, way === "UP");
  }, [list, order, category, query, text]);

  return (
    <>
      <Controls>
        <span className="flex w-[124px] shrink-0 gap-[4px]">{slots}</span>
        <span aria-hidden className="h-[30px] w-px bg-[#1e2328]" />
        <SearchBox value={query} onChange={setQuery} />
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={order} onChange={setOrder} options={ORDERS.map((o) => ({ value: o.value, label: t(o.label) }))} aria-label={t("Sort by")} />
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c.value, label: t(c.label) }))} aria-label={t("Category")} />
      </Controls>
      <List>
        {!list.length ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : !groups.length ? (
          <EmptySearch onClear={query ? () => setQuery("") : undefined} />
        ) : (
          groups.map((g) => (
            <section key={g.key}>
              <HeadingRow>{headingText(g.heading)}</HeadingRow>
              <div className="flex flex-wrap">
                {g.items.map((c) => {
                  const picture = challengeIcon(c);
                  const worn = tokens.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-sound="identitySelect"
                      aria-label={text(c).name}
                      aria-pressed={worn}
                      onClick={() => !worn && onPick(c.id)}
                      {...tips.over(() => <CollectionTip c={c} />)}
                      className={`relative flex h-[98px] w-[92px] items-center justify-center transition-[filter] duration-100 ${worn ? "cursor-default brightness-110" : "brightness-75 hover:brightness-[1.2]"}`}
                    >
                      {worn && <span aria-hidden className="absolute inset-x-px inset-y-[4px] rounded-full border border-gold-1 bg-[rgb(var(--teal-1)/0.08)]" />}
                      {tokens[slot] === c.id && <span aria-hidden className="absolute inset-x-px inset-y-[4px] bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("challenges-shared/next-token-border.svg")})` }} />}
                      <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className="h-[80px] w-[80px] object-contain" />
                      {isNew(c.currentLevelAchievedTime, seen) && <Pip className="right-[6px] top-[15px]" />}
                    </button>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </List>
      <Tips tips={tips} />
    </>
  );
}
