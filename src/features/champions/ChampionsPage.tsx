import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { patchLabel } from "@/lib/items";
import { Search, Star } from "lucide-react";
import { GameImage, InlineError, PageHeader, Panel, Select, Spinner } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { ddImg, type DDChampion } from "@/lib/ddragon";
import { ChampionDetail, type Origin } from "./ChampionDetail";
import { loadGameData, useSkinNames } from "@/lib/gameData";
import { useFavorites } from "@/stores/favorites";
import { useNavState } from "@/stores/navigation";
import { returnFromChampion } from "@/lib/links";
import { t, tk, useLang } from "@/i18n";
import { fold } from "@/lib/searchText";
import { useSessionState } from "@/stores/sessionState";

const ROLES = ["Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"] as const;
const ROLE_LABELS: Record<string, string> = {
  Assassin: tk("Assassin"),
  Fighter: tk("Fighter"),
  Mage: tk("Mage"),
  Marksman: tk("Marksman"),
  Support: tk("Support"),
  Tank: tk("Tank"),
};
const roleLabel = (r: string) => (ROLE_LABELS[r] ? t(ROLE_LABELS[r]!) : r);
type Difficulty = "all" | "easy" | "medium" | "hard";

const difficultyOf = (d: number): Exclude<Difficulty, "all"> => (d <= 3 ? "easy" : d <= 7 ? "medium" : "hard");

/**
 * Data Dragon leaves the 0–10 ratings empty for a few champions (Akshan, Rell,
 * Seraphine, Vex on patch 16.23), which made them all "Low" difficulty. For
 * those, the client's own 1–3 difficulty is read and put on the same scale.
 */
function useDifficulty(champions: DDChampion[] | null | undefined) {
  const lang = useLang();
  const [fixed, setFixed] = useState<Record<string, number>>({});
  useEffect(() => {
    const empty = (champions ?? []).filter((c) => !c.info.attack && !c.info.magic && !c.info.defense && !c.info.difficulty);
    let alive = true;
    void Promise.all(
      empty.map((c) =>
        loadGameData<{ tacticalInfo?: { difficulty?: number } }>(`champions/${c.key}.json`, lang)
          .then((d) => [c.id, [0, 2, 5, 8][d.tacticalInfo?.difficulty ?? 0] ?? 0] as const)
          .catch(() => [c.id, 0] as const),
      ),
    ).then((pairs) => alive && setFixed(Object.fromEntries(pairs)));
    return () => {
      alive = false;
    };
  }, [champions, lang]);
  return useCallback((c: DDChampion) => fixed[c.id] || c.info.difficulty, [fixed]);
}
const DIFF_LABEL = { easy: tk("Low"), medium: tk("Moderate"), hard: tk("High") };


export default function ChampionsPage() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { ctx, champions, error } = useDDragonChampions();
  const { champions: favs, toggleChampion, skins: favSkins, toggleSkin } = useFavorites();
  const skinNames = useSkinNames();
  // The skin a card opens on (from a favorite skin, or another page). Kept with the selected
  // champion in navigation state, so the card never mounts a moment before it is known.
  const [initialSkin, setInitialSkinView] = useNavState<number | null>("championSkin", null);
  const setInitialSkinNum = (n: number | undefined) => setInitialSkinView(n ?? null, { push: false });
  const [query, setQuery] = useSessionState("champions.query", "");
  const [role, setRole] = useSessionState<string | null>("champions.role", null);
  const [difficulty, setDifficulty] = useSessionState<Difficulty>("champions.difficulty", "all");
  const [onlyFavs, setOnlyFavs] = useSessionState("champions.onlyFavs", false);
  const [selected, setSelected] = useNavState<DDChampion | null>("champion", null);
  // The tile the full-window card grows out of (and shrinks back into).
  const [origin, setOrigin] = useState<Origin>(null);
  const champDifficulty = useDifficulty(champions);
  const reduceMotion = useReduceMotion();
  // A new key every time a card opens, so reopening a champion whose card is
  // still closing starts fresh (default skin, first tab) instead of reviving it.
  const openSeq = useRef(0);
  // Moving to the previous/next champion keeps the same card (no close and reopen).
  const browsing = useRef(false);
  const lastKey = useRef("");
  const cardKey = useMemo(() => {
    if (browsing.current && selected) {
      browsing.current = false;
      return lastKey.current;
    }
    lastKey.current = `${selected?.id}-${++openSeq.current}`;
    return lastKey.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  // Opened from elsewhere (the Collection) with a champion id: show its card once the list is in.
  const [openKey, setOpenKey] = useNavState<number | null>("openChampionId", null);
  const [openSkin, setOpenSkin] = useNavState<number | null>("openSkinId", null);
  useEffect(() => {
    if (openKey === null || !champions) return;
    const c = champions.find((x) => x.key === String(openKey));
    setOpenKey(null, { push: false });
    const skin = openSkin !== null && Math.floor(openSkin / 1000) === openKey ? openSkin % 1000 : undefined;
    if (openSkin !== null) setOpenSkin(null, { push: false });
    if (c) {
      setOrigin(null);
      setInitialSkinNum(skin);
      // A new object: the card of this same champion, if it is open, opens anew on that skin.
      setSelected({ ...c }, { push: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey, champions]);
  /** Open a starred skin on its champion's card. */
  const showSkin = (skinId: number, from: DOMRect) => {
    const c = champions?.find((x) => x.key === String(Math.floor(skinId / 1000)));
    if (!c) return;
    setOrigin({ top: from.top, left: from.left, width: from.width, height: from.height });
    setInitialSkinNum(skinId % 1000);
    setSelected(c);
  };
  const favSkinList = useMemo(
    () =>
      favSkins
        .map((id) => ({ id, champ: champions?.find((x) => x.key === String(Math.floor(id / 1000))) }))
        .filter((x): x is { id: number; champ: DDChampion } => !!x.champ)
        .sort((a, b) => a.champ.name.localeCompare(b.champ.name, "tr") || a.id - b.id),
    [favSkins, champions],
  );

  const list = useMemo(() => {
    const q = fold(query.trim());
    return (champions ?? []).filter(
      (c) =>
        (!q || fold(c.name).includes(q) || c.id.toLowerCase().includes(q) || c.key === q) &&
        (!role || c.tags.includes(role)) &&
        (difficulty === "all" || difficultyOf(champDifficulty(c)) === difficulty) &&
        (!onlyFavs || favs.includes(c.id)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [champions, query, role, difficulty, onlyFavs, favs, champDifficulty]);

  // The champions either side of the open one, in the list as filtered now.
  const neighbours = useMemo(() => {
    const i = selected ? list.findIndex((c) => c.id === selected.id) : -1;
    return { prev: i > 0 ? list[i - 1]! : null, next: i >= 0 && i < list.length - 1 ? list[i + 1]! : null };
  }, [list, selected]);

  return (
    <>
      <PageHeader
        title={t("Champion Info")}
        subtitle={ctx ? t("{n} champions · patch {patch}", { n: champions?.length ?? 0, patch: patchLabel(ctx.version) }) : t("Loading Data Dragon…")}
      />
      {error && <InlineError message={error} />}

      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-hex-line p-3">
          <div className="relative min-w-[180px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input
              className="lol-input pl-9"
              placeholder={t("Search name or ID")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Enter opens the first champion that matches.
              onKeyDown={(e) => {
                if (e.key === "Enter" && list[0]) {
                  setOrigin(null);
                  setInitialSkinNum(undefined);
                  setSelected(list[0]);
                }
              }}
            />
          </div>
          <div className="flex">
            {[null, ...ROLES].map((r) => (
              <button
                key={r ?? "all"}
                onClick={() => setRole(r)}
                className={`relative -ml-px h-9 border border-grey-3 bg-hex-black px-3 font-display text-[11px] font-bold uppercase tracking-client transition-colors first:ml-0 ${
                  role === r ? "z-10 text-gold-1" : "text-grey-1 hover:text-gold-1"
                }`}
              >
                {role === r && (
                  <motion.span
                    layoutId={`champions-role-filter-${rail}`}
                    className="absolute -inset-px border border-gold-3 bg-gold-6"
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE }}
                  />
                )}
                <span className="relative">{r ? roleLabel(r) : t("All")}</span>
              </button>
            ))}
          </div>
          <Select
            className="w-40"
            size="md"
            aria-label={t("Difficulty")}
            value={difficulty}
            onChange={(v) => setDifficulty(v as Difficulty)}
            options={[
              { value: "all", label: t("Any difficulty") },
              { value: "easy", label: t("Low difficulty") },
              { value: "medium", label: t("Moderate") },
              { value: "hard", label: t("High difficulty") },
            ]}
          />
          <button
            className={onlyFavs ? "lol-btn px-3 text-[11px]" : "lol-btn-ghost px-3 text-[11px]"}
            aria-pressed={onlyFavs}
            title={t("Favorites ({n})", { n: favs.length + favSkins.length })}
            aria-label={t("Favorites ({n})", { n: favs.length + favSkins.length })}
            onClick={() => setOnlyFavs((v) => !v)}
          >
            <Star size={14} fill={onlyFavs ? "currentColor" : "none"} /> {favs.length + favSkins.length}
          </button>
        </div>

        {!champions && !error && (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={26} />
          </div>
        )}
        {/* Favorites: the starred skins first, then the starred champions. */}
        {ctx && onlyFavs && favSkinList.length > 0 && (
          <div className="border-b border-hex-line p-4">
            <div className="lol-eyebrow mb-2">{t("Favorite skins ({n})", { n: favSkinList.length })}</div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3">
              {favSkinList.map(({ id, champ }) => (
                <button
                  key={id}
                  className="lol-card group relative text-left"
                  onClick={(e) => showSkin(id, (e.currentTarget.querySelector("img") ?? e.currentTarget).getBoundingClientRect())}
                >
                  <GameImage src={ddImg.loading(champ.id, id % 1000)} alt="" className="aspect-[308/560] w-full object-cover" />
                  <div className="truncate px-1.5 py-1 text-[11px] text-grey-muted group-hover:text-gold-1">{(id % 1000 === 0 ? champ.name : skinNames?.get(id)) ?? champ.name}</div>
                  <span
                    role="button"
                    tabIndex={-1}
                    aria-label={t("Remove from favorites")}
                    title={t("Remove from favorites")}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSkin(id);
                    }}
                    className="absolute right-1 top-1 bg-hex-black/70 p-1 text-gold-2"
                  >
                    <Star size={12} fill="currentColor" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {champions && list.length === 0 && !(onlyFavs && favSkinList.length > 0) && (
          <div className="p-10 text-center text-[12px] text-grey-faint">{t("No champions match these filters.")}</div>
        )}
        {ctx && (
          <FadeSwitch id={`${role}|${difficulty}|${onlyFavs}`} className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-3 p-4">
            {list.map((c) => {
              const fav = favs.includes(c.id);
              return (
                <button key={c.id} className="lol-card group relative text-center" data-selected={selected?.id === c.id} onClick={(e) => {
                    const r = e.currentTarget.querySelector("img")?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect();
                    setOrigin({ top: r.top, left: r.left, width: r.width, height: r.height });
                    setInitialSkinNum(undefined);
                    setSelected(c);
                  }}>
                  <GameImage src={ddImg.square(ctx, c.id)} alt={c.name} className="aspect-square w-full" />
                  <div className="truncate px-1 py-1.5 text-[12px] text-grey-muted group-hover:text-gold-1">{c.name}</div>
                  <div className="pb-1.5 text-[9px] uppercase tracking-wider text-grey-2">{t(DIFF_LABEL[difficultyOf(champDifficulty(c))])}</div>
                  <span
                    role="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleChampion(c.id);
                    }}
                    className={`absolute right-1 top-1 bg-hex-black/70 p-1 ${fav ? "text-gold-2" : "text-grey-2 opacity-0 group-hover:opacity-100"}`}
                  >
                    <Star size={12} fill={fav ? "currentColor" : "none"} />
                  </span>
                </button>
              );
            })}
          </FadeSwitch>
        )}
      </Panel>

      <AnimatePresence>
        {selected && ctx && (
          <ChampionDetail
            key={cardKey}
            ctx={ctx}
            champ={selected}
            origin={origin}
            initialSkinNum={initialSkin ?? undefined}
            onClose={() => {
              // Opened from another page (Collection, Store, an account): back to it.
              if (returnFromChampion()) return;
              setSelected(null);
              setInitialSkinNum(undefined);
            }}
            prev={neighbours.prev}
            next={neighbours.next}
            onGo={(c) => {
              setInitialSkinNum(undefined);
              browsing.current = true;
              setOrigin(null);
              setSelected(c, { push: false });
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}
