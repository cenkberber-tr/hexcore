// Icon and background galleries shared by Profile Studio and Customization.
// Both list everything in the game, not just what you own: unowned skins work
// as profile backgrounds, unowned icons show in chat and the friends list.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Clapperboard, Lock, Search, Star } from "lucide-react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useNear } from "@/hooks/useNear";
import { clientCopyUrl, lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { useGameData, useSkinNames } from "@/lib/gameData";
import { isRealChampionId } from "@/lib/champions";
import type { CurrentSummoner, InventoryItem, SkinMinimal } from "@/lib/types";
import { useFavorites } from "@/stores/favorites";
import { useSessionState } from "@/stores/sessionState";
import { useChampions } from "@/hooks/useGameData";
import { firstOf, groupSkins, type SkinGrouping } from "@/lib/skinGroups";
import { GameImage, InlineError, Select, Spinner } from "./ui";
import { RoundChampionIcon } from "./league";
import { useReduceMotion } from "./motion";
import { useAnimatedSkins, type AnimatedSkin } from "@/lib/animatedSkins";
import { COLOR_FAMILIES, FAMILY_SWATCH, colorSortKey, familyOf, useIconColors, useSkinColors, type ColorFamily, type Hsv } from "@/lib/iconColors";
import { localeTag, t, tk } from "@/i18n";

const PAGE = 120;

/** Icon metadata from the client's own game data (localized titles and descriptions). */
export interface IconInfo {
  id: number;
  title: string;
  descriptions?: { description: string }[];
  yearReleased?: number;
}

export function useOwnedIcons() {
  return useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/SUMMONER_ICON");
}

/**
 * Set of owned icon ids, or null while loading; counted as the Collection does (useOwned): only
 * rentals are left out, and the starter icons (0 to 28) are everyone's.
 */
export function useOwnedIconIds(): Set<number> | null {
  const { data } = useOwnedIcons();
  return useMemo(() => (data ? new Set([...Array.from({ length: 29 }, (_, id) => id), ...data.filter((i) => i.owned || !i.rental).map((i) => i.itemId)]) : null), [data]);
}

/** Every icon with its title and description in the app language (not the client's). */
export function useIconCatalog() {
  return useGameData<IconInfo[]>("summoner-icons.json");
}

/** All skins (owned and unowned): ownership from the client, names in the app language. */
export function useAllSkins() {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const q = useLcuQuery<SkinMinimal[]>(me ? `/lol-champions/v1/inventories/${me.summonerId}/skins-minimal` : null, { keep: true });
  const names = useSkinNames();
  // Classic-mode variants ("Klasik Annie", 60001301) aren't skins of a real champion: never list them.
  const data = useMemo(() => {
    const real = q.data?.filter((s) => isRealChampionId(Math.floor(s.id / 1000)));
    return real && names ? real.map((s) => ({ ...s, name: names.get(s.id) ?? s.name })) : real;
  }, [q.data, names]);
  return { ...q, data };
}

type Scope = "all" | "owned" | "favorites";

function FavStar({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <span
      role="button"
      tabIndex={-1}
      aria-label={on ? t("Remove from favorites") : t("Add to favorites")}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`absolute right-0.5 top-0.5 z-10 bg-hex-black/70 p-0.5 ${on ? "text-gold-2" : "text-grey-2 opacity-0 group-hover:opacity-100"}`}
    >
      <Star size={11} fill={on ? "currentColor" : "none"} />
    </span>
  );
}

function LockBadge() {
  return (
    <span className="absolute bottom-0.5 left-0.5 z-10 bg-hex-black/75 p-0.5 text-grey-1" title={t("Not owned")}>
      <Lock size={10} />
    </span>
  );
}

function ScopeSwitch({ value, onChange, favCount }: { value: Scope; onChange: (s: Scope) => void; favCount: number }) {
  const items: { id: Scope; label: string }[] = [
    { id: "all", label: t("All") },
    { id: "owned", label: t("Mine") },
    { id: "favorites", label: `★ ${favCount}` },
  ];
  return (
    <div className="flex shrink-0">
      {items.map((i) => (
        <button
          key={i.id}
          onClick={() => onChange(i.id)}
          className={`-ml-px h-9 border px-3 font-display tabular-nums ${i.id === "favorites" ? "min-w-[56px]" : ""} text-[11px] font-semibold uppercase tracking-client first:ml-0 ${
            value === i.id ? "z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
          }`}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

// Case-folding that works for both languages (Turkish İ/ı and English I/i).
const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

const FAMILY_LABEL: Record<ColorFamily, string> = {
  red: tk("Red"),
  orange: tk("Orange"),
  yellow: tk("Yellow"),
  green: tk("Green"),
  cyan: tk("Turquoise"),
  blue: tk("Blue"),
  purple: tk("Purple"),
  pink: tk("Pink"),
  white: tk("White"),
  grey: tk("Grey"),
  black: tk("Black"),
};

const CHIP = "flex h-[26px] items-center gap-[6px] border px-[10px] font-display text-[11px] font-semibold uppercase tracking-client transition-colors";
const chip = (on: boolean) => `${CHIP} ${on ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"}`;

/** A gallery's colour choice: a family to keep, and/or the rainbow order. Both need each picture's colour. */
interface ColorChoice {
  family: ColorFamily | null;
  sorted: boolean;
  on: boolean;
  set: (next: { family?: ColorFamily | null; sorted?: boolean }) => void;
}

function useColorChoice(): ColorChoice {
  const [choice, setChoice] = useState<{ family: ColorFamily | null; sorted: boolean }>({ family: null, sorted: false });
  const set = useCallback<ColorChoice["set"]>((next) => setChoice((c) => ({ ...c, ...next })), []);
  return useMemo(() => ({ ...choice, on: choice.sorted || choice.family !== null, set }), [choice, set]);
}

/** The list as the colour choice has it; pictures whose colour isn't known yet go last. */
function inColor<T extends { id: number }>(list: T[], colors: Record<number, Hsv>, { family, sorted }: ColorChoice): T[] {
  const kept = family ? list.filter((i) => colors[i.id] && familyOf(colors[i.id]!) === family) : list;
  if (!sorted) return kept;
  const key = (id: number) => (colors[id] ? colorSortKey(colors[id]!) : Number.MAX_SAFE_INTEGER);
  return kept
    .map((item, i) => ({ item, i, k: key(item.id) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.item);
}

/** "Sort by colour" and the colour filter; `children` go before them. */
function ColorBar({ color, onChange, missing, children }: { color: ColorChoice; onChange: () => void; missing: number; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-[6px]">
      {children}
      <button type="button" onClick={() => (color.set({ sorted: !color.sorted }), onChange())} aria-pressed={color.sorted} className={chip(color.sorted)}>
        {t("Sort by colour")}
      </button>
      <span className="mx-[4px] h-[18px] w-px bg-grey-3" />
      {COLOR_FAMILIES.map((f) => (
        <button
          key={f}
          type="button"
          onClick={() => (color.set({ family: color.family === f ? null : f }), onChange())}
          aria-pressed={color.family === f}
          title={t(FAMILY_LABEL[f])}
          aria-label={t(FAMILY_LABEL[f])}
          className={`h-[22px] w-[22px] rounded-full border-2 transition-[transform,border-color] duration-150 hover:scale-110 ${
            color.family === f ? "scale-110 border-gold-1" : "border-grey-3"
          }`}
          style={{ backgroundColor: FAMILY_SWATCH[f] }}
        />
      ))}
      {color.family && (
        <button type="button" onClick={() => color.set({ family: null })} className="ml-[2px] text-[11px] text-grey-2 underline-offset-2 hover:text-gold-1 hover:underline">
          {t("Clear")}
        </button>
      )}
      {color.on && missing > 0 && (
        <span className="ml-auto flex items-center gap-[6px] text-[11px] tabular-nums text-grey-faint">
          <Spinner size={11} />
          {t("Reading colours… {n} left", { n: missing })}
        </span>
      )}
    </div>
  );
}

export function IconPicker({ value, onPick, banner }: { value: number; onPick: (id: number) => void; banner?: ReactNode }) {
  const catalog = useIconCatalog();
  const owned = useOwnedIconIds();
  const { icons: favs, toggleIcon } = useFavorites();
  const [query, setQuery] = useState("");
  // Opens on what you own, as the maintainer asked; "All" is one click away.
  const [scope, setScope] = useState<Scope>("owned");
  const [limit, setLimit] = useState(PAGE);
  const color = useColorChoice();

  const matching = useMemo(() => {
    const list = (catalog.data ?? []).filter((i) => i.id >= 0);
    const q = norm(query.trim());
    return list
      .filter((i) => scope === "all" || (scope === "owned" ? owned?.has(i.id) : favs.includes(i.id)))
      .filter(
        (i) =>
          !q ||
          String(i.id) === q ||
          norm(i.title).includes(q) ||
          (i.descriptions ?? []).some((d) => norm(d.description).includes(q)),
      )
      .sort((a, b) => b.id - a.id);
  }, [catalog.data, owned, favs, scope, query]);
  const matchingIds = useMemo(() => matching.map((i) => i.id), [matching]);
  const { colors, missing } = useIconColors(matchingIds, profileIconUrl, color.on);
  const icons = useMemo(() => inColor(matching, colors, color), [matching, colors, color]);

  if (catalog.error) return <InlineError message={catalog.error} />;
  if (!catalog.data)
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
          <input
            className="lol-input pl-9"
            placeholder={t("Search by name, description or ID")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </div>
        <ScopeSwitch value={scope} onChange={(s) => (setScope(s), setLimit(PAGE))} favCount={favs.length} />
        <span className="w-24 shrink-0 text-right text-[12px] tabular-nums text-grey-faint">{t("{n} icons", { n: icons.length })}</span>
      </div>
      <ColorBar color={color} onChange={() => setLimit(PAGE)} missing={missing} />
      {banner}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-2">
        {icons.slice(0, limit).map((i) => (
          <button
            key={i.id}
            className="lol-card pic-wait group aspect-square p-0.5"
            data-selected={i.id === value}
            onClick={() => onPick(i.id)}
            title={`${i.title} (#${i.id})${i.descriptions?.[0]?.description ? `\n${i.descriptions[0].description}` : ""}`}
          >
            <FavStar on={favs.includes(i.id)} onToggle={() => toggleIcon(i.id)} />
            {owned && !owned.has(i.id) && <LockBadge />}
            <GameImage src={profileIconUrl(i.id)} alt={i.title} className="h-full w-full" />
          </button>
        ))}
      </div>
      <MoreButtons total={icons.length} limit={limit} step={PAGE} onLimit={setLimit} />
    </div>
  );
}

/** "Show 120 more" adds one page; "Show all" shows every remaining item. */
function MoreButtons({ total, limit, step, onLimit }: { total: number; limit: number; step: number; onLimit: (n: number) => void }) {
  if (total <= limit) return null;
  const remaining = total - limit;
  const next = Math.min(step, remaining);
  return (
    <div className="mt-4 flex flex-wrap justify-center gap-2">
      <button className="lol-btn-ghost lol-btn-sm" onClick={() => onLimit(limit + next)}>
        {t("Show {n} more", { n: next })}
      </button>
      {remaining > next && (
        <button className="lol-btn-ghost lol-btn-sm" onClick={() => onLimit(total)} title={t("Showing thousands of images at once can be slow.")}>
          {t("Show all ({n})", { n: remaining })}
        </button>
      )}
    </div>
  );
}

const TILES = 120;
const TILE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-[6px]";

/** A skin as the backgrounds list it; `moving` when its splash is animated. */
interface Background {
  id: number;
  name: string;
  tilePath: string;
  owned: boolean;
  moving?: AnimatedSkin;
  /** The skin an animated stage belongs to. */
  skinId?: number;
}

const GROUPINGS: { value: SkinGrouping | "name"; label: string }[] = [
  { value: "tier", label: tk("Tier") },
  { value: "set", label: tk("Set") },
  { value: "champion", label: tk("Champion") },
  { value: "name", label: tk("Name") },
];

export function BackgroundPicker({ value, onPick }: { value: number; onPick: (id: number) => void }) {
  const { data, error } = useAllSkins();
  const animated = useAnimatedSkins();
  const { backgrounds: favs, toggleBackground } = useFavorites();
  const [query, setQuery] = useState("");
  // Opens on what you own, as the maintainer asked; "All" is one click away.
  const [scope, setScope] = useState<Scope>("owned");
  const [moving, setMoving] = useState(false);
  const [limit, setLimit] = useState(TILES);
  // Under headings by tier, set or champion, as in the client; "Name" is one plain list.
  const [by, setBy] = useSessionState<SkinGrouping | "name">("backgrounds.by", "tier");
  const { data: skinData } = useGameData<Record<string, { rarity?: string; skinLines?: { id: number }[] | null }>>("skins.json");
  const { data: lines } = useGameData<{ id: number; name: string }[]>("skinlines.json");
  const champions = useChampions();
  const color = useColorChoice();
  const restart = () => setLimit(TILES);

  // The client's skins, then the animated stages it leaves out of its list.
  const all = useMemo<Background[]>(() => {
    const list = (data ?? []).filter((s) => !s.disabled);
    const owned = new Set(list.filter((s) => s.ownership.owned).map((s) => s.id));
    const known = new Set(list.map((s) => s.id));
    return [
      ...list.map((s) => ({ id: s.id, name: s.name, tilePath: s.tilePath, owned: owned.has(s.id), moving: animated.get(s.id) })),
      ...(list.length ? [...animated.values()] : []).filter((a) => !known.has(a.id)).map((a) => ({ id: a.id, name: a.name, tilePath: a.tilePath, owned: owned.has(a.skinId), moving: a, skinId: a.skinId })),
    ];
  }, [data, animated]);
  const matching = useMemo(() => {
    const q = norm(query.trim());
    return all
      .filter((s) => scope === "all" || (scope === "owned" ? s.owned : favs.includes(s.id)))
      .filter((s) => !moving || s.moving)
      .filter((s) => !q || norm(s.name).includes(q) || String(s.id) === q)
      .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  }, [all, query, scope, favs, moving]);
  const ids = useMemo(() => matching.map((s) => s.id), [matching]);
  const tiles = useMemo(() => new Map(all.map((s) => [s.id, s.tilePath])), [all]);
  const { colors, missing } = useSkinColors(ids, (id) => lcuAssetUrl(tiles.get(id)), color.on);
  const skins = useMemo(() => inColor(matching, colors, color), [matching, colors, color]);
  const groups = useMemo(() => {
    if (by === "name" || !skinData || !lines || !champions) return null;
    return groupSkins(skins, by, { skins: skinData, lines: new Map(lines.map((l) => [l.id, l.name])), champions }, localeTag());
  }, [skins, by, skinData, lines, champions]);

  if (error) return <InlineError message={error} />;
  // The headings come with the first picture, not after it.
  if (!data || (by !== "name" && !groups))
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );

  const tile = (s: Background) => <BackgroundTile key={s.id} s={s} chosen={s.id === value} fav={favs.includes(s.id)} onFav={() => toggleBackground(s.id)} onPick={() => onPick(s.id)} />;
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
          <input
            className="lol-input pl-9"
            placeholder={t("Search skin or champion")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              restart();
            }}
          />
        </div>
        <Select className="w-[132px] shrink-0" value={by} onChange={(v) => (setBy(v as SkinGrouping | "name"), restart())} options={GROUPINGS.map((g) => ({ value: g.value, label: t(g.label) }))} aria-label={t("Group by")} />
        <ScopeSwitch value={scope} onChange={(s) => (setScope(s), restart())} favCount={favs.length} />
      </div>
      <ColorBar color={color} onChange={restart} missing={missing}>
        <button
          type="button"
          aria-pressed={moving}
          className={chip(moving)}
          title={t("Skins whose splash art moves")}
          onClick={() => {
            // Few own one, and an unowned skin works as a background: all of them show.
            if (!moving) setScope("all");
            setMoving(!moving);
            restart();
          }}
        >
          <Clapperboard size={12} /> {t("Animated")}
        </button>
      </ColorBar>
      {!skins.length && missing === 0 && <p className="py-6 text-center text-[12px] text-grey-faint">{t("No skins found")}</p>}
      {groups ? (
        <div className="flex flex-col gap-[16px]">
          {firstOf(groups, limit).map((g) => (
            <section key={g.key}>
              <h4 className="mb-[8px] flex h-[24px] items-center gap-[8px] font-display text-[14px] font-bold uppercase tracking-[0.04em] text-gold-1">
                {g.gem && <GameImage src={g.gem} alt="" className="h-[18px] w-[18px] object-contain" />}
                {g.championId !== undefined && <RoundChampionIcon id={g.championId} size={22} />}
                {g.title}
                <span className="text-[12px] tabular-nums text-gold-3">{g.owned === g.total ? g.total : `${g.owned} / ${g.total}`}</span>
              </h4>
              <div className={TILE_GRID}>{g.items.map(tile)}</div>
            </section>
          ))}
        </div>
      ) : (
        <div className={TILE_GRID}>{skins.slice(0, limit).map(tile)}</div>
      )}
      <MoreButtons total={skins.length} limit={limit} step={TILES} onLimit={setLimit} />
    </div>
  );
}

/** How many backgrounds are on the first screen. */
const FIRST = 24;

/** Draws nothing: fetches the backgrounds' list and first pictures ahead, so their tab opens with them there. */
export function WarmBackgrounds() {
  const { data } = useAllSkins();
  const { data: skinData } = useGameData<Record<string, { rarity?: string }>>("skins.json");
  const champions = useChampions();
  useEffect(() => {
    if (!data || !skinData || !champions) return;
    const owned = data.filter((s) => !s.disabled && s.ownership.owned).map((s) => ({ id: s.id, name: s.name, tilePath: s.tilePath, owned: true }));
    owned.sort((a, b) => a.name.localeCompare(b.name, "tr"));
    const first = groupSkins(owned, "tier", { skins: skinData, lines: new Map(), champions }, localeTag()).flatMap((g) => g.items);
    for (const s of first.slice(0, FIRST)) {
      const src = lcuAssetUrl(s.tilePath);
      if (src) new Image().src = clientCopyUrl(src) ?? src;
    }
  }, [data, skinData, champions]);
  return null;
}

/** One background; an animated one plays while the pointer is on it. */
function BackgroundTile({ s, chosen, fav, onFav, onPick }: { s: Background; chosen: boolean; fav: boolean; onFav: () => void; onPick: () => void }) {
  const [hover, setHover] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const still = useReduceMotion();
  // The pictures on screen load first; a moment later the next two screens' do, so scrolling meets no empty tiles.
  const [ref, near] = useNear<HTMLButtonElement>(false);
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    if (!near) return;
    const id = setTimeout(() => setAhead(true), 900);
    return () => clearTimeout(id);
  }, [near]);
  return (
    <button
      ref={ref}
      className="lol-card group relative text-left"
      data-selected={chosen}
      onClick={onPick}
      title={s.name}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => (setHover(false), setDrawn(false))}
    >
      <FavStar on={fav} onToggle={onFav} />
      <div className="pic-wait overflow-hidden">
        {!s.owned && <LockBadge />}
        <GameImage src={lcuAssetUrl(s.tilePath)} eager={ahead} alt={s.name} className="aspect-[16/11] w-full object-cover object-top" />
        {s.moving && hover && !still && (
          <video
            src={s.moving.video}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            onPlaying={() => setDrawn(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${drawn ? "opacity-100" : "opacity-0"}`}
          />
        )}
        {s.moving && (
          <span className="absolute bottom-0.5 right-0.5 z-10 bg-hex-black/75 p-0.5 text-gold-2">
            <Clapperboard size={10} />
          </span>
        )}
      </div>
      <div className="truncate px-[6px] py-[3px] text-[11px] text-grey-muted group-hover:text-gold-1">{s.name}</div>
    </button>
  );
}
