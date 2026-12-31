// The identity window's titles: from challenges, events and champion mastery.
import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Collapse } from "@/components/motion";
import { Checkbox, Notice, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { useChallengeTexts } from "@/lib/gameData";
import { groupTitles, isStarterTitle, titleItems, type IdentityTitle, type TitleHeading, type TitleItem, type TitleOrder, type TitleSource } from "@/lib/identity";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { CollectionTip } from "../challenges/CollectionTips";
import { LevelIcon, levelName, useCollection } from "../challenges/parts";
import { art, Controls, EmptySearch, HeadingRow, isNew, List, matches, Pip, SearchBox, SELECT, SELECT_BUTTON, Tips, useOnLeave, useTips } from "./parts";

const SOURCES: { value: TitleSource; label: string }[] = [
  { value: "ALL", label: tk("All") },
  { value: "CHALLENGE", label: tk("Challenges") },
  { value: "EVENT", label: tk("Events") },
  { value: "CHAMPION_MASTERY", label: tk("Champion Mastery") },
];
const ORDERS: { value: TitleOrder; label: string }[] = [
  { value: "NAME", label: tk("Alphabetical") },
  { value: "RARITY", label: tk("Rarity") },
  { value: "SOURCE", label: tk("System") },
  { value: "LEVEL", label: tk("Tier") },
  { value: "ACQUIRED", label: tk("Time earned") },
];
const MARK: Record<string, string> = { CHALLENGE: "challenge", EVENT: "event", CHAMPION_MASTERY: "mastery" };

const headingText = (h: Exclude<TitleHeading, null>) => {
  switch (h.by) {
    case "top":
      return t("Top {n}%", { n: h.percent });
    case "level":
      return levelName(h.level);
    case "year":
      return t("Earned in {year}", { year: h.year });
    case "source":
      return t(SOURCES.find((s) => s.value === h.source)?.label ?? "Other");
    case "unowned":
      return t("Not earned yet");
    default:
      return t("Other");
  }
};

export function TitlesTab({ owned, value, borrowed, seen: [seen, markSeen], onPick, onReset }: { owned: IdentityTitle[] | undefined; /** By content id; "": none. */ value: string; /** The one worn isn't yours: only chat shows it. */ borrowed: boolean; seen: [number | null, () => void]; onPick: (title: IdentityTitle | null, owned: boolean) => void; onReset: () => void }) {
  const { data: all } = useLcuQuery<Record<string, IdentityTitle>>("/lol-challenges/v2/titles/all");
  const { byId, text } = useCollection();
  const texts = useChallengeTexts();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<TitleSource>("ALL");
  const [order, setOrder] = useSessionState<TitleOrder>("identity.titles.order", "RARITY");
  const [unowned, setUnowned] = useSessionState("identity.titles.unowned", true);
  const tips = useTips("right");
  useOnLeave(markSeen);

  const items = useMemo(() => {
    if (!all || !owned || !byId.size) return null;
    const nameOf = (x: IdentityTitle) => texts.title(x.itemId) || x.name;
    const list = titleItems(Object.values(all), owned, byId, nameOf);
    // The few the client leaves out because nothing says where they come from can be shown in chat all the same.
    const known = new Set(list.map((i) => i.title.contentId));
    return [...list, ...Object.values(all).filter((x) => x.contentId && x.name && !known.has(x.contentId)).map((title): TitleItem => ({ title, name: nameOf(title), owned: false, acquired: 0 }))];
  }, [all, owned, byId, texts.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => {
    const from = (i: TitleItem) => (i.challenge ? text(i.challenge).name : i.title.titleAcquisitionName);
    const shown = (items ?? []).filter((i) => (unowned || i.owned) && (source === "ALL" || i.title.titleAcquisitionType === source) && matches(query, i.name, from(i)));
    return groupTitles(shown, order);
  }, [items, unowned, source, query, order, text]);
  const none = matches(query, t("No title"));

  return (
    <>
      <Controls>
        <SearchBox value={query} onChange={setQuery} />
        <span className="w-[140px] leading-[13px]">
          <Checkbox checked={unowned} onChange={setUnowned} label={t("Show unowned")} />
        </span>
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={source} onChange={(v) => setSource(v as TitleSource)} options={SOURCES.map((o) => ({ value: o.value, label: t(o.label) }))} aria-label={t("Show")} />
        <Select className={SELECT} buttonClassName={SELECT_BUTTON} size="sm" value={order} onChange={(v) => setOrder(v as TitleOrder)} options={ORDERS.map((o) => ({ value: o.value, label: t(o.label) }))} aria-label={t("Sort by")} />
      </Controls>
      <Collapse open={borrowed}>
        <div className="mr-[20px] pt-[10px]">
          <Notice>
            <div>{t("You don't own this title. Friends see it on your chat and hover card until the client restarts; your profile keeps your real title. Using titles you haven't earned is outside Riot's rules; use it at your own risk.")}</div>
            <button type="button" className="lol-btn-ghost lol-btn-sm mt-2" onClick={onReset}>
              <RotateCcw size={12} /> {t("Reset to real profile")}
            </button>
          </Notice>
        </div>
      </Collapse>
      <List>
        {!items ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : !groups.length && !none ? (
          <EmptySearch onClear={() => setQuery("")} />
        ) : (
          <>
            {none && (
              <div className="py-[8px]">
                <button type="button" data-sound="identitySelect" aria-pressed={value === ""} onClick={() => value !== "" && onPick(null, true)} className={`${CARD} ${look(value === "", true)}`}>
                  <span className="flex flex-1 items-center">{t("No title")}</span>
                </button>
              </div>
            )}
            {groups.map((g) => (
              <section key={g.key}>
                {g.heading && <HeadingRow height={34}>{headingText(g.heading)}</HeadingRow>}
                <div className="flex flex-wrap gap-x-[16px] gap-y-[16px] py-[8px]">
                  {g.items.map((i) => (
                    <TitleCard key={i.title.contentId} item={i} selected={i.title.contentId === value} fresh={i.owned && isNew(i.acquired, seen)} onPick={onPick} over={tips.over} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </List>
      <Tips tips={tips} />
    </>
  );
}

const CARD = "relative flex h-[97px] w-[214px] flex-col items-center border font-body text-[14px] leading-[20px] tracking-[0.025em]";
const look = (selected: boolean, owned: boolean) =>
  !owned
    ? `bg-[#090c14] text-grey-2 transition-colors ${selected ? "border-gold-1" : "border-[rgba(60,60,65,0.4)] hover:border-gold-5 hover:text-grey-1"}`
    : `bg-[linear-gradient(180deg,#1a1c21,#090c14)] text-grey-1 transition-colors ${selected ? "border-gold-1" : "border-[rgba(91,90,86,0.8)] hover:border-gold-3 hover:text-gold-1"}`;

function TitleCard({ item, selected, fresh, onPick, over }: { item: TitleItem; selected: boolean; fresh: boolean; onPick: (title: IdentityTitle, owned: boolean) => void; over: ReturnType<typeof useTips>["over"] }) {
  const { text } = useCollection();
  const { title, owned, challenge } = item;
  const mark = MARK[title.titleAcquisitionType];
  const starter = isStarterTitle(title);
  return (
    <button
      type="button"
      data-sound="identitySelect"
      aria-pressed={selected}
      onClick={() => !selected && onPick(title, owned)}
      {...over(() => (challenge ? <CollectionTip c={challenge} /> : <TitleTip item={item} />))}
      className={`${CARD} ${look(selected, owned)}`}
    >
      {mark && !starter && (
        <img src={art(`player-titles-shared/title-icon-${mark}.svg`)} alt="" draggable={false} className={`absolute left-[4px] top-[4px] h-[20px] w-[20px] ${mark === "mastery" ? "brightness-50 grayscale" : ""} ${owned ? "" : "opacity-50"}`} />
      )}
      {fresh && <Pip className="right-[8px] top-[8px]" />}
      <span className="flex min-h-0 flex-1 items-center px-[19px] text-center">{item.name}</span>
      {!starter && (
        <span className={`flex h-[30px] w-full shrink-0 items-center justify-center border-t border-grey-3 bg-[rgba(30,35,40,0.75)] px-[6px] text-[12px] leading-[16px] text-grey-1 ${owned ? "" : "opacity-50"}`}>
          {challenge ? <LevelIcon level={title.challengeTitleData!.level} /> : title.iconPath ? <img src={lcuAssetUrl(title.iconPath) ?? ""} alt="" className="h-[20px] w-[20px]" /> : null}
          <span className="ml-[3px] truncate">{challenge ? text(challenge).name : title.titleAcquisitionName}</span>
        </span>
      )}
    </button>
  );
}

function TitleTip({ item: { title, name, owned, acquired } }: { item: TitleItem }) {
  return (
    <div className="flex w-[266px] flex-col gap-[8px] p-[15px] font-body text-[12px] leading-[16px] tracking-[0.025em]">
      <span className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{name}</span>
      {isStarterTitle(title) && <span>{t("Everyone starts with this title.")}</span>}
      {title.titleAcquisitionName && <span className="font-bold text-gold-soft">{title.titleAcquisitionName}</span>}
      {title.titleRequirementDescription && <span>{title.titleRequirementDescription}</span>}
      {owned && acquired > 0 ? <span className="text-gold-3">{t("Acquired on {date}", { date: new Date(acquired).toLocaleDateString(localeTag()) })}</span> : !owned && <span className="text-grey-2">{t("Not earned yet")}</span>}
    </div>
  );
}
