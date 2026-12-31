import { useEffect, useId, useMemo, useRef, useState } from "react";
import { TOP_H } from "@/shell/metrics";
import { createPortal } from "react-dom";
import { motion, PresenceContext, useIsPresent } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Download, FlaskConical, History, Play, ScrollText, Star, X } from "lucide-react";
import { openInScenario, openMyMatchesWith, openPatchNotesFor } from "@/lib/links";
import { withEnglishName } from "@/components/EnglishWords";
import { ABILITY_VIDEOS, useAbilities } from "@/features/champselect/AbilityPreviews";
import { forms, type LaneTables } from "@/lib/championGuide";
import { ChampionGuide } from "./ChampionGuide";
import { ChampionProgress } from "./ChampionProgress";
import { ChampionStats } from "./ChampionStats";
import { MyChampion } from "./MyChampion";
import { ChromaViewer, type ChromaInfo } from "./ChromaViewer";
import { GameImage, InlineError, Spinner } from "@/components/ui";
import { useDialogEscape } from "@/components/Modal";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import {
  formatLeveling,
  getMerakiAbilities,
  getMerakiRelease,
  getSpellNumbers,
  localizeAttribute,
  shownSeries,
  type MerakiAbility,
  type SpellNumbers,
} from "@/lib/abilityData";
import { ddImg, getChampionDetail, stripTags, type DDChampion, type DDChampionDetail, type DDContext } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import type { CurrentSummoner, SkinMinimal } from "@/lib/types";
import { useFavorites } from "@/stores/favorites";
import { useSettings } from "@/stores/settings";
import { useSaveSplash } from "@/hooks/useSaveSplash";
import { loadGameData, useGameData } from "@/lib/gameData";

/** The client's skin list (CommunityDragon skins.json): rarity, legacy and chromas per skin id. */
interface SkinMeta {
  rarity?: string;
  isLegacy?: boolean;
  chromas?: ChromaInfo[];
}
/** The plain rarity gems the client's collection shows (the gem-borders art sits in a banner). */
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";
const RARITY: Record<string, { label: string; gem: string }> = {
  kEpic: { label: tk("Epic"), gem: "epic.png" },
  kLegendary: { label: tk("Legendary"), gem: "legendary.png" },
  kMythic: { label: tk("Mythic"), gem: "mythic.png" },
  kUltimate: { label: tk("Ultimate"), gem: "ultimate.png" },
  kExalted: { label: tk("Exalted"), gem: "exalted.png" },
  kTranscendent: { label: tk("Transcendent"), gem: "transcendent.png" },
};
import { findHdSplash, openCredit } from "@/lib/hdSplash";
import { localeTag, t, tk, useLang } from "@/i18n";
import { Collapse, EASE, FadeSwitch, SIZE_DURATION } from "@/components/motion";
import { catalogDate, fallbackChampionRelease, patchForDate, patchLabel, type Release } from "@/lib/releaseDates";
import { listPatches, type PatchEntry } from "@/lib/patchNotes";
import type { CatalogItem } from "@/lib/store";

type Tab = "guide" | "abilities" | "stats" | "progress" | "skins";

const ROLE_LABELS: Record<string, string> = {
  Assassin: tk("Assassin"),
  Fighter: tk("Fighter"),
  Mage: tk("Mage"),
  Marksman: tk("Marksman"),
  Support: tk("Support"),
  Tank: tk("Tank"),
};
const roleLabel = (r: string) => (ROLE_LABELS[r] ? t(ROLE_LABELS[r]!) : r);

/**
 * The client's own champion ratings (CommunityDragon champions/{id}.json):
 * damage, toughness, crowd control, mobility and utility on a 0–3 scale, and
 * difficulty 1–3. Data Dragon's 0–10 "info" is empty for some champions
 * (Akshan, Rell, Seraphine, Vex on patch 16.23), so it isn't used here.
 */
export interface Playstyle {
  damage: number;
  durability: number;
  crowdControl: number;
  mobility: number;
  utility: number;
  difficulty: number;
}

export function usePlaystyle(key: string): Playstyle | null {
  const lang = useLang();
  const [data, setData] = useState<Playstyle | null>(null);
  useEffect(() => {
    let alive = true;
    setData(null);
    loadGameData<{ playstyleInfo?: Omit<Playstyle, "difficulty">; tacticalInfo?: { difficulty?: number } }>(`champions/${key}.json`, lang)
      .then((c) => alive && c.playstyleInfo && setData({ ...c.playstyleInfo, difficulty: c.tacticalInfo?.difficulty ?? 0 }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, lang]);
  return data;
}

/** A rating as the client draws it: three segments, filled up to the value. */
function RatingBar({ label, value, max = 3, tooltip }: { label: string; value: number; max?: number; tooltip: string }) {
  return (
    <div className="min-w-0" title={tooltip}>
      <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-gold-1/80">{label}</div>
      <div className="flex gap-1">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 skew-x-[-20deg] ${i < value ? "bg-gradient-to-r from-gold-4 to-gold-1 shadow-[0_0_6px_rgb(var(--gold-2)/0.45)]" : "bg-white/10"}`} />
        ))}
      </div>
    </div>
  );
}

/** Owned skin ids, only when the client is connected. */
function useOwnedSkins(): Set<number> | null {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data } = useLcuQuery<SkinMinimal[]>(me ? `/lol-champions/v1/inventories/${me.summonerId}/skins-minimal` : null);
  return useMemo(() => (data ? new Set(data.filter((s) => s.ownership.owned).map((s) => s.id)) : null), [data]);
}

/** When the champion (skin 0) or the skin shown came out, with its patch when known. */
function useRelease(champ: DDChampion, skinNum: number): Release | null {
  const lang = useLang();
  const [meraki, setMeraki] = useState<{ alias: string; data: Awaited<ReturnType<typeof getMerakiRelease>> | null } | null>(null);
  useEffect(() => {
    let alive = true;
    getMerakiRelease(champ.id)
      .then((data) => alive && setMeraki({ alias: champ.id, data }))
      .catch(() => alive && setMeraki({ alias: champ.id, data: null }));
    return () => {
      alive = false;
    };
  }, [champ.id]);
  const m = meraki?.alias === champ.id ? meraki : null;
  const skinId = Number(champ.key) * 1000 + skinNum;
  const fromMeraki: Release | null =
    skinNum === 0 ? (m?.data?.date ? { date: m.data.date, patch: m.data.patch } : null) : m?.data?.skins[skinId] ? { date: m.data.skins[skinId]!, patch: null } : null;
  // Newer than Meraki's data: the client's catalog, when it's running.
  const needCatalog = !!m && !fromMeraki;
  const champCat = useLcuQuery<CatalogItem[]>(needCatalog && skinNum === 0 ? "/lol-catalog/v1/items/CHAMPION" : null);
  const skinCat = useLcuQuery<CatalogItem[]>(needCatalog && skinNum > 0 ? "/lol-catalog/v1/items/CHAMPION_SKIN" : null);
  const fromCatalog = catalogDate((skinNum === 0 ? champCat.data?.find((i) => i.itemId === Number(champ.key)) : skinCat.data?.find((i) => i.itemId === skinId))?.releaseDate);
  const fallback = skinNum === 0 ? fallbackChampionRelease(champ.id) : null;
  const base: Release | null = fromMeraki
    ? { date: fromMeraki.date, patch: fromMeraki.patch ?? fallback?.patch ?? null }
    : fromCatalog
      ? { date: fromCatalog, patch: fallback?.patch ?? null }
      : fallback;
  const needPatch = !!base && !base.patch;
  const [patches, setPatches] = useState<PatchEntry[] | null>(null);
  useEffect(() => {
    if (!needPatch || patches) return;
    let alive = true;
    listPatches(lang)
      .catch(() => (lang === "en" ? [] : listPatches("en")))
      .then((p) => alive && p.length > 0 && setPatches(p))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [needPatch, patches, lang]);
  if (!base) return null;
  return { date: base.date, patch: base.patch ?? (patches ? patchForDate(base.date, patches) : null) };
}

const fullDate = (d: string) => {
  const [y, mo, day] = d.split("-").map(Number);
  return new Date(y!, (mo ?? 1) - 1, day ?? 1).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" });
};

const KEYS = ["P", "Q", "W", "E", "R"] as const;

function AbilityRow({
  keyLabel,
  name,
  description,
  img,
  numbers,
  meraki,
  resource,
  video,
  playing,
  onPlay,
}: {
  keyLabel: string;
  name: string;
  description: string;
  img: string;
  numbers?: SpellNumbers;
  meraki?: MerakiAbility[];
  resource: string;
  /** The client's film of the ability. */
  video?: string;
  playing: boolean;
  onPlay: () => void;
}) {
  const lang = useLang();
  const parts = forms(meraki, name);
  const costShown = numbers && numbers.cost.some((c) => c > 0);
  return (
    // Fixed grid: icon column never moves, whatever the text length.
    <div className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 border-b border-hex-line pb-4 last:border-b-0">
      <button type="button" disabled={!video} onClick={onPlay} aria-pressed={playing} title={video ? (playing ? t("Hide the video") : t("Watch the ability")) : undefined} className="group flex w-14 flex-col items-center gap-1 self-start">
        <span className="relative block h-12 w-12">
          <GameImage src={img} alt={name} className={`h-12 w-12 border transition-colors duration-150 ${playing ? "border-gold-2" : "border-gold-5 group-enabled:group-hover:border-gold-2"}`} />
          {video && (
            <span aria-hidden className="absolute bottom-0 right-0 flex h-[18px] w-[18px] items-center justify-center bg-hex-black/85 text-gold-2 transition-colors group-hover:text-gold-1">
              {playing ? <X size={11} strokeWidth={3} /> : <Play size={10} fill="currentColor" />}
            </span>
          )}
        </span>
        <span className="font-display text-[11px] font-bold text-gold-2">{keyLabel}</span>
      </button>
      <div className="min-w-0">
        <div className="text-[14px] font-semibold text-gold-1">{name}</div>
        <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-grey-muted">{stripTags(description)}</p>

        {numbers && (
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
            {numbers.cooldown.some((c) => c > 0) && (
              <span>
                <span className="text-grey-faint">{t("Cooldown")}: </span>
                <span className="text-gold-1">{t("{v} s", { v: shownSeries(numbers.cooldown) })}</span>
              </span>
            )}
            {costShown && (
              <span>
                <span className="text-grey-faint">{t("Cost")}: </span>
                <span className="text-gold-1">
                  {shownSeries(numbers.cost)} {resource}
                </span>
              </span>
            )}
            {numbers.range.some((r) => r >= 100 && r < 25000) && (
              <span>
                <span className="text-grey-faint">{t("Range")}: </span>
                <span className="text-gold-1">{shownSeries(numbers.range)}</span>
              </span>
            )}
          </div>
        )}

        {parts.map((f, n) => (
          <div key={n} className="mt-2 border-l-2 border-gold-5 pl-3">
            {/* A key that is two abilities (Nidalee, Jayce…): whose numbers these are. */}
            {f.name && <div className="text-[12px] font-semibold leading-relaxed text-gold-2">{f.name}</div>}
            {f.leveling.map((l, i) => (
              <div key={i} className="text-[12px] leading-relaxed">
                <span className="text-grey-faint">{localizeAttribute(l.attribute, lang)}: </span>
                <span className="text-teal-1">{formatLeveling(l, lang)}</span>
              </div>
            ))}
          </div>
        ))}
        <Collapse open={!!video && playing}>{video && <video key={video} src={video} autoPlay muted loop playsInline disablePictureInPicture className="mt-3 aspect-video w-full border border-hex-line bg-hex-black object-cover" />}</Collapse>
      </div>
    </div>
  );
}

function Abilities({ ctx, detail }: { ctx: DDContext; detail: DDChampionDetail }) {
  const lang = useLang();
  const [numbers, setNumbers] = useState<SpellNumbers[] | null>(null);
  const [meraki, setMeraki] = useState<Record<string, MerakiAbility[]> | null>(null);
  const [failed, setFailed] = useState(false);
  const films = useAbilities(Number(detail.key));
  // One at a time.
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getSpellNumbers(detail.key, lang)
      .then((n) => alive && setNumbers(n))
      .catch(() => alive && setFailed(true));
    getMerakiAbilities(detail.id)
      .then((m) => alive && setMeraki(m))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [detail.key, detail.id, lang]);

  const resource = detail.partype || "";
  const rows = [
    { key: "P", name: detail.passive.name, description: detail.passive.description, img: ddImg.passive(ctx, detail.passive.image.full) },
    ...detail.spells.map((s, i) => ({ key: KEYS[i + 1]!, name: s.name, description: s.description, img: ddImg.spell(ctx, s.image.full), idx: i })),
  ];

  return (
    <div className="flex flex-col gap-4">
      {rows.map((r, i) => (
        <AbilityRow
          key={r.key}
          video={films?.[i]?.abilityVideoPath ? ABILITY_VIDEOS + films[i]!.abilityVideoPath : undefined}
          playing={playing === r.key}
          onPlay={() => setPlaying(playing === r.key ? null : r.key)}
          keyLabel={r.key}
          name={r.name}
          description={r.description}
          img={r.img}
          numbers={"idx" in r ? numbers?.[r.idx as number] : undefined}
          meraki={meraki?.[r.key]}
          resource={resource}
        />
      ))}
      <p className="text-[11px] text-grey-2">
        {failed
          ? t("Some detailed values couldn't be loaded. Check your internet connection.")
          : t("Cooldown, cost and range come from the current game data; per-rank values and scalings from Meraki Analytics.")}
      </p>
    </div>
  );
}

/** The page opens under the top bar, which stays usable as in the client. */
const TITLE_BAR = TOP_H;
/** The tabs panel on the right; the sharp splash fills the space left of it. */
const PANEL_WIDTH = "max(520px, min(820px, 46vw))";

/**
 * A champion's card over the whole window under the title bar: it fades in, then the splash and the
 * content. In a portal, so no page's animation pins it.
 */
export function ChampionDetail({
  ctx,
  champ,
  onClose,
  prev = null,
  next = null,
  onGo,
  initialSkinNum,
  tables,
}: {
  ctx: DDContext;
  champ: DDChampion;
  onClose: () => void;
  /** This patch's lane tables (OP.GG); null while they load. */
  tables: LaneTables | null;
  /** Open on this skin (Skins tab, splash behind), e.g. from an account's skin list. */
  initialSkinNum?: number;
  /** The champions before and after this one by name, for the arrows and the ← → keys. */
  prev?: DDChampion | null;
  next?: DDChampion | null;
  onGo?: (c: DDChampion) => void;
}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  // Kept with the champion it is of: right after a switch the last one's abilities never show.
  const [loaded, setDetail] = useState<DDChampionDetail | null>(null);
  const detail = loaded?.id === champ.id ? loaded : null;
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(initialSkinNum ? "skins" : "guide");
  // The skin whose splash is behind everything (picked in the Skins tab).
  const [skinNum, setSkinNum] = useState(initialSkinNum ?? 0);
  const scrolledToSkin = useRef(false);
  const [story, setStory] = useState(false);
  // The skin whose chromas are shown (its "N chromas" badge was clicked).
  const [chromaSkin, setChromaSkin] = useState<number | null>(null);
  // The panel slides off to the right so the whole splash can be seen.
  const [panelHidden, setPanelHidden] = useState(false);
  const owned = useOwnedSkins();
  const { data: skinMeta } = useGameData<Record<string, SkinMeta>>("skins.json");
  const release = useRelease(champ, skinNum);
  const playstyle = usePlaystyle(champ.key);
  const { champions: favs, toggleChampion, skins: favSkins, toggleSkin } = useFavorites();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const reduceMotion = useSettings((x) => x.reduceMotion);
  // Closing: clicks go through to the page while the card shrinks away.
  const present = useIsPresent();
  // HD: the 4K splash from Nerfplz for the skin shown, Riot's splash meanwhile or when there's none.
  const hd = useSettings((x) => x.hdSplash);
  const setSetting = useSettings((x) => x.set);
  const { save: savePicture, saving } = useSaveSplash();
  // The result is kept with the skin it is for: right after a switch to another champion or skin
  // the previous one's 4K art never shows for a frame.
  const hdKey = Number(champ.key) * 1000 + skinNum;
  const [hdResult, setHdResult] = useState<{ key: number; url: string | null } | null>(null);
  const hdUrl = hdResult?.key === hdKey ? hdResult.url : null;
  const hdState: "loading" | "ready" | "missing" = hdResult?.key !== hdKey ? "loading" : hdUrl ? "ready" : "missing";
  useEffect(() => {
    if (!hd) return;
    let alive = true;
    void findHdSplash(hdKey).then((url) => {
      if (alive) setHdResult({ key: hdKey, url });
    });
    return () => {
      alive = false;
    };
  }, [hd, hdKey]);

  useEffect(() => {
    let alive = true;
    setDetail(null);
    setError(null);
    getChampionDetail(ctx, champ.id)
      .then((d) => alive && setDetail(d))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [ctx, champ.id]);

  useDialogEscape(rail, present, onClose);
  // Another champion in the same card: back to its base skin, panel shown.
  const [shownFor, setShownFor] = useState(champ.id);
  if (shownFor !== champ.id) {
    setShownFor(champ.id);
    setSkinNum(0);
    setStory(false);
    setChromaSkin(null);
    setPanelHidden(false);
  }
  const fav = favs.includes(champ.id);
  const tabLabel = (id: Tab) =>
    id === "skins"
      ? detail
        ? t("Skins ({n})", { n: detail.skins.length })
        : t("Skins")
      : id === "abilities"
        ? t("Abilities")
        : id === "stats"
          ? t("Stats")
          : id === "progress"
            ? t("Progression")
            : t("Guide##champion");

  // Opened from a dialog (the accounts, a skin's viewer) it lies over that one; else under the
  // screens that cover the window, such as champion select.
  const [overDialog] = useState(() => !!document.querySelector('[role="dialog"]'));
  const late = (delay: number) => (reduceMotion ? { duration: 0 } : { duration: 0.3, delay });
  const skinName = detail?.skins.find((x) => x.num === skinNum)?.name;
  const fadeOut = (duration: number) => ({ opacity: 0, transition: reduceMotion ? { duration: 0 } : { duration } });

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={fadeOut(0.24)}
      transition={{ duration: reduceMotion ? 0 : 0.24 }}
      style={{ top: TITLE_BAR }}
      className={`fixed inset-x-0 bottom-0 ${overDialog ? "z-[120]" : "z-40"} overflow-clip border border-gold-4/60 bg-hex-black ${present ? "" : "pointer-events-none"}`}
      role="dialog"
      aria-label={champ.name}
    >
      {/*
        Backdrop, like YouTube's ambient mode: the splash blurred over the
        whole window gives the colour (it's what shows behind the panel), and
        the sharp splash fills only the space left of the panel, fading into
        it, so the champion isn't hidden behind the panel. Nothing is drawn
        while the card grows: a stretched tile portrait looked blurry.
      */}
      <motion.div key={`${champ.id}-${skinNum}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={fadeOut(0.32)} transition={late(skinNum === 0 ? 0.2 : 0)} className="absolute inset-0">
        <GameImage src={ddImg.splash(champ.id, skinNum)} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-[70px] saturate-150" />
        <div className="absolute inset-0 bg-hex-black/45" />
        <div
          className="absolute inset-y-0 left-0 transition-[right] duration-500 ease-out motion-reduce:transition-none"
          style={{
            // With the panel hidden the art takes the whole window.
            right: panelHidden ? "0px" : `calc(${PANEL_WIDTH} - 4rem)`,
            maskImage: panelHidden ? "none" : "linear-gradient(to right, black 72%, transparent)",
            WebkitMaskImage: panelHidden ? "none" : "linear-gradient(to right, black 72%, transparent)",
          }}
        >
          {/* With 4K on, the sharp art waits for the 4K file (already downloaded when it is found)
              instead of showing Riot's splash first and jumping to the 4K crop; Riot's splash only
              when the skin has no 4K version. The blurred backdrop fills the wait. */}
          {(!hd || hdState !== "loading") && (
            <GameImage src={(hd && hdUrl) || ddImg.splash(champ.id, skinNum)} alt="" className="h-full w-full object-cover object-[center_20%]" />
          )}
        </div>
      </motion.div>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={fadeOut(0.15)} transition={late(0.2)} className="pointer-events-none absolute inset-0">
        {/* Dark behind the text on the left and along the bottom. */}
        <div className="absolute inset-y-0 left-0 w-[34%] bg-gradient-to-r from-hex-black via-hex-black/70 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-hex-black/80 to-transparent" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={fadeOut(0.12)}
        transition={late(0.28)}
        className="relative flex h-full gap-10 overflow-clip px-12 pb-8 pt-10"
      >
        <button
          className="absolute right-5 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/80 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1"
          onClick={onClose}
          aria-label={t("Close")}
        >
          <X size={16} strokeWidth={2.5} />
        </button>
        {/* 4K splash from Nerfplz: on/off, remembered between cards. */}
        <div className="absolute right-16 top-5 z-10 flex items-center gap-2">
          {onGo && (prev || next) && (
            <div className="mr-1 flex items-center gap-1.5">
              {(
                [
                  [prev, ChevronLeft, t("Previous: {name}", { name: prev?.name ?? "" })],
                  [next, ChevronRight, t("Next: {name}", { name: next?.name ?? "" })],
                ] as const
              ).map(([c, Icon, label], i) => (
                <button
                  key={i}
                  type="button"
                  data-sound={i ? "arrowForward" : "arrowBack"}
                  disabled={!c}
                  onClick={() => c && onGo(c)}
                  title={c ? label : undefined}
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/80 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1 disabled:opacity-30 disabled:hover:border-gold-4"
                >
                  <Icon size={17} strokeWidth={2.5} />
                </button>
              ))}
            </div>
          )}
          {hd && hdState === "missing" && <span className="rounded bg-hex-black/80 px-2 py-1 text-[11px] text-grey-1">{t("No 4K version of this skin")}</span>}
          <button
            onClick={() => setSetting("hdSplash", !hd)}
            aria-pressed={hd}
            title={hd ? t("Back to Riot's splash (1215×717)") : t("Load 4K splash art from Nerfplz, an unofficial fan site")}
            className={`flex h-9 items-center gap-1.5 rounded-full border-2 bg-hex-black/80 px-3 font-display text-[12px] font-bold tracking-wider transition-colors ${
              hd ? "border-gold-2 text-gold-1" : "border-gold-4 text-grey-1 hover:border-gold-2 hover:text-gold-1"
            }`}
          >
            {hd && hdState === "loading" ? <Spinner size={12} /> : null}
            {hd && hdState === "ready" ? "4K" : "HD"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void savePicture(hdKey, skinNum > 0 && skinName ? skinName : champ.name, ddImg.splash(champ.id, skinNum))}
            title={t("Save the picture to this computer (4K from Nerfplz if there is one)")}
            aria-label={t("Save the picture")}
            className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/80 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1"
          >
            {saving ? <Spinner size={14} /> : <Download size={16} strokeWidth={2.5} />}
          </button>
        </div>
        {hd && hdState === "ready" && (
          <button onClick={() => void openCredit(Number(champ.key))} className="absolute bottom-2 right-12 z-10 text-[11px] text-grey-2 hover:text-gold-1">
            {t("4K art: Nerfplz")}
          </button>
        )}

        {/* Left: who the champion is. */}
        <FadeSwitch id={champ.id} className="flex w-[380px] shrink-0 flex-col">
          <div className="lol-eyebrow text-gold-3">{champ.title}</div>
          <div className="mt-1 flex items-center gap-3">
            <h2 lang="en" className={`whitespace-nowrap font-display font-bold uppercase leading-[54px] tracking-wide text-gold-1 ${champ.name.length > 12 ? "text-[32px]" : champ.name.length > 9 ? "text-[40px]" : "text-[54px]"} drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]`}>{champ.name}</h2>
            <button onClick={() => toggleChampion(champ.id)} aria-label={t("Favorite")} className={fav ? "text-gold-2" : "text-grey-1 hover:text-gold-3"}>
              <Star size={22} fill={fav ? "currentColor" : "none"} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {champ.tags.map((r) => (
              <span key={r} className="lol-chip">
                {roleLabel(r)}
              </span>
            ))}
            <span className="lol-chip">{champ.partype || t("No resource")}</span>
          </div>

          {/* The whole story takes the ratings' place, so the column never grows. */}
          <Collapse open={!story}>
            <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5">
              {playstyle ? (
                <>
                  <RatingBar label={t("Damage")} value={playstyle.damage} tooltip={t("The champion's ability to deal damage to enemy champions")} />
                  <RatingBar label={t("Toughness")} value={playstyle.durability} tooltip={t("The champion's ability to absorb damage from enemy champions")} />
                  <RatingBar label={t("Crowd Control")} value={playstyle.crowdControl} tooltip={t("The champion's ability to apply harmful effects like slows and stuns to enemy champions")} />
                  <RatingBar label={t("Mobility")} value={playstyle.mobility} tooltip={t("The champion's ability to move quickly around the map using blinks or dashes")} />
                  <RatingBar label={t("Utility")} value={playstyle.utility} tooltip={t("The champion's ability to grant beneficial effects like shields, healing, or movement speed to allied champions")} />
                  <RatingBar label={t("Difficulty")} value={playstyle.difficulty} tooltip={t("The champion's difficulty")} />
                </>
              ) : (
                <div className="col-span-2 h-[124px]" />
              )}
            </div>
          </Collapse>

          <p className={`mt-8 text-[13px] leading-relaxed text-grey-1 ${story ? "max-h-[240px] overflow-y-auto pr-2" : "line-clamp-4"}`}>{stripTags(story && detail ? detail.lore : champ.blurb)}</p>
          {detail && (
            <button type="button" aria-expanded={story} onClick={() => setStory(!story)} className="mb-3 mt-1.5 self-start text-[12px] text-gold-3 transition-colors hover:text-gold-1">
              {story ? t("Show less") : t("Read the story")}
            </button>
          )}

          <div className="mt-auto">
            {skinNum > 0 && skinName && <div className="mb-3 text-[12px] text-gold-2">{skinName}</div>}
            {/* Into the rest of the app: your games with this champion, and what the latest patch did to it. */}
            <div className="flex flex-wrap gap-2">
              {me?.puuid && me.gameName && (
                <button className="lol-btn-ghost lol-btn-sm" onClick={() => openMyMatchesWith(me, Number(champ.key))}>
                  <History size={12} /> <span>{withEnglishName(t("My matches with {name}", { name: champ.name }), champ.name)}</span>
                </button>
              )}
              <button className="lol-btn-ghost lol-btn-sm" onClick={() => openPatchNotesFor(champ.name)}>
                <ScrollText size={12} /> {t("Open in patch notes")}
              </button>
              <button className="lol-btn-ghost lol-btn-sm" onClick={() => openInScenario(champ.id)}>
                <FlaskConical size={12} /> {t("Open in Scenario builder")}
              </button>
            </div>
            {release && (
              <div className="mt-4 text-[12px] text-gold-2 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                <span className="text-grey-1">{skinNum > 0 ? t("Skin released") : t("Released")}:</span> {fullDate(release.date)}
                {/* Only numbered patches (4.20, 14.1). Early ones are builds like V1.0.0.131 or names like "July 10, 2009 Patch": the date says it better. */}
                {release.patch && /^\d+\.\d+(\.\d+)?$/.test(release.patch) && (
                  <span className="text-grey-1"> · {t("patch {patch}", { patch: patchLabel(release.patch) })}</span>
                )}
              </div>
            )}
            <div className={`${release ? "mt-1" : "mt-3"} text-[11px] text-grey-2`}>{t("Champion ID {id}", { id: champ.key })}</div>
          </div>
        </FadeSwitch>

        {/* Right: abilities, stats, skins and story on a glass panel. */}
        <div
          className={`relative ml-auto flex flex-col border border-gold-5/60 bg-hex-black/55 backdrop-blur-md transition-transform duration-500 ease-out motion-reduce:transition-none ${reduceMotion ? "transition-none" : ""}`}
          // Hidden: moved right by its own width plus the page's 3rem margin, so only the tab stays on screen.
          style={{ width: PANEL_WIDTH, flexShrink: 0, transform: panelHidden ? "translateX(calc(100% + 3rem))" : "none" }}
        >
          {/* Tab on the panel's left edge, halfway down: hides the panel or brings it back. */}
          <button
            onClick={() => setPanelHidden((v) => !v)}
            className="absolute -left-[29px] top-1/2 flex h-20 w-7 -translate-y-1/2 items-center justify-center border border-r-0 border-gold-5/60 bg-hex-black/80 text-gold-2 backdrop-blur-md transition-colors hover:border-gold-3 hover:text-gold-1"
            aria-label={panelHidden ? t("Show the details") : t("Hide the details")}
            title={panelHidden ? t("Show the details") : t("Hide the details")}
            aria-expanded={!panelHidden}
          >
            {panelHidden ? <ChevronLeft size={18} strokeWidth={2.5} /> : <ChevronRight size={18} strokeWidth={2.5} />}
          </button>
          {/*
            The sliding underline is kept out of the card's exit: framer-motion
            never forgets a layout element that unmounted (every tab switch
            leaves one behind), so the close animation waited for it forever
            and the card stayed on screen, covering the champion tiles.
          */}
          <PresenceContext.Provider value={null}>
          <div className="lol-tabs shrink-0 px-6" data-slide>
            {(["guide", "abilities", "stats", "progress", "skins"] as const).map((id) => (
              <button key={id} className="lol-tab pt-[18px]" data-active={tab === id} onClick={() => setTab(id)}>
                {tabLabel(id)}
                {tab === id && <motion.span layoutId={`champion-tab-${rail}`} className="absolute inset-x-0 bottom-0 h-[2px] bg-gold-2" transition={{ duration: SIZE_DURATION, ease: EASE }} />}
              </button>
            ))}
          </div>
          </PresenceContext.Provider>
          <div key={`${champ.id}-${tab}`} className="min-h-0 flex-1 overflow-y-auto px-6 py-5 [scrollbar-gutter:stable]">
            <FadeSwitch id={`${champ.id}-${tab}`}>
            {error && <InlineError message={error} />}
            {!detail && !error && tab !== "progress" && tab !== "guide" && (
              <div className="flex h-40 items-center justify-center">
                <Spinner />
              </div>
            )}
            {tab === "guide" && <ChampionGuide championId={Number(champ.key)} detail={detail} ctx={ctx} tables={tables} />}
            {detail && tab === "abilities" && <Abilities ctx={ctx} detail={detail} />}
            {detail && tab === "stats" && <ChampionStats ctx={ctx} detail={detail} />}
            {tab === "progress" && (
              <div className="flex flex-col gap-6">
                <MyChampion championId={Number(champ.key)} name={champ.name} />
                <ChampionProgress championId={Number(champ.key)} name={champ.name} />
              </div>
            )}
            {detail && tab === "skins" && (
              <>
                <p className="mb-3 text-[11px] text-grey-2">{t("Click a skin to show it in the background.")}</p>
                {chromaSkin !== null && skinMeta?.[String(chromaSkin)]?.chromas?.length ? (
                  <ChromaViewer
                    key={chromaSkin}
                    skinName={(() => {
                      const sk = detail.skins.find((x) => Number(x.id) === chromaSkin);
                      return sk ? (sk.num === 0 ? champ.name : sk.name) : "";
                    })()}
                    chromas={skinMeta[String(chromaSkin)]!.chromas!}
                    owned={owned}
                    onClose={() => setChromaSkin(null)}
                  />
                ) : null}
                <div
                  className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3"
                  // Opened on a skin (from another page): its tile scrolled into view.
                  ref={(el) => {
                    if (!el || !initialSkinNum || scrolledToSkin.current) return;
                    scrolledToSkin.current = true;
                    requestAnimationFrame(() => el.querySelector("[data-selected=\"true\"]")?.scrollIntoView({ block: "center" }));
                  }}
                >
                  {detail.skins.map((x) => {
                    const id = Number(x.id);
                    const meta = skinMeta?.[String(id)];
                    const rarity = meta?.rarity ? RARITY[meta.rarity] : undefined;
                    const chromas = meta?.chromas?.length ?? 0;
                    return (
                      <button key={x.id} onClick={() => setSkinNum(x.num)} className="lol-card relative text-left" data-selected={x.num === skinNum}>
                        <GameImage src={ddImg.loading(champ.id, x.num)} alt={x.name} className="aspect-[308/560] w-full object-cover" />
                        {/* Rarity gem, legacy and chromas over the art, like the client's collection. */}
                        {(rarity || meta?.isLegacy || chromas > 0) && (
                          <div className="absolute inset-x-1.5 top-1.5 flex items-start justify-between gap-1">
                            {rarity ? (
                              <span title={t(rarity.label)} className="flex h-6 w-6 items-center justify-center bg-hex-black/70">
                                <GameImage src={`${GEMS}/${rarity.gem}`} alt={t(rarity.label)} className="h-5 w-5 object-contain" />
                              </span>
                            ) : (
                              <span />
                            )}
                            <span className="flex flex-col items-end gap-1">
                              {meta?.isLegacy && <span className="bg-hex-black/80 px-1.5 py-0.5 text-[9.5px] uppercase tracking-wider text-gold-2">{t("Legacy")}</span>}
                              {chromas > 0 && (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setChromaSkin(chromaSkin === id ? null : id);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key !== "Enter" && e.key !== " ") return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    setChromaSkin(chromaSkin === id ? null : id);
                                  }}
                                  title={t("Show the chromas")}
                                  className={`border px-1.5 py-0.5 text-[9.5px] transition-colors ${
                                    chromaSkin === id ? "border-gold-2 bg-gold-6/80 text-gold-1" : "border-transparent bg-hex-black/80 text-grey-1 hover:border-gold-4 hover:text-gold-1"
                                  }`}
                                >
                                  {t("{n} chromas", { n: chromas })}
                                </span>
                              )}
                            </span>
                          </div>
                        )}
                        <div className="px-2 py-1.5">
                          <div className="flex items-center gap-1">
                            <div className="min-w-0 flex-1 truncate text-[12px] text-gold-1">{x.num === 0 ? champ.name : x.name}</div>
                            {/* Star a skin: it is listed under Favorites on the champions page. */}
                            <span
                              role="button"
                              tabIndex={0}
                              aria-pressed={favSkins.includes(id)}
                              aria-label={favSkins.includes(id) ? t("Remove from favorites") : t("Add to favorites")}
                              title={favSkins.includes(id) ? t("Remove from favorites") : t("Add to favorites")}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSkin(id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key !== "Enter" && e.key !== " ") return;
                                e.preventDefault();
                                e.stopPropagation();
                                toggleSkin(id);
                              }}
                              className={`shrink-0 p-0.5 transition-colors ${favSkins.includes(id) ? "text-gold-2" : "text-grey-2 hover:text-gold-2"}`}
                            >
                              <Star size={12} fill={favSkins.includes(id) ? "currentColor" : "none"} />
                            </span>
                          </div>
                          <div className="flex justify-between text-[10px] text-grey-faint">
                            <span>ID {id}</span>
                            {owned?.has(id) && (
                              <span className="flex items-center gap-0.5 uppercase tracking-wider text-teal-soft">
                                <Check size={10} strokeWidth={3} /> {t("Owned")}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            </FadeSwitch>
          </div>
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
