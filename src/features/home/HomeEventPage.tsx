// One of the client's LoL home pages (events, skins, ranked…), drawn like the
// client: the page's picture behind everything, supertitle, time left, title,
// description at the top left, its picture cards and buttons at the bottom right.
// Skin pages show the skins one by one (turning every 3 seconds) with a carousel
// of them; the eye shows the splash art alone, the speaker is the client's own
// home page music.
// Buttons do what they do in the client, in Hexcore: "Play Ranked" opens the
// lobby screen with ranked chosen, skin buttons open the skin in the Store,
// links open in the browser. Buttons to TFT, which Hexcore
// doesn't have, are left out.
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Clock, Eye, EyeOff } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { RequiresClient } from "@/components/RequiresClient";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { usePageActive } from "@/components/PageActive";
import { RankedPanel } from "./RankedPanel";
import { GameImage, InlineError, PageHeader, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { skinFullSplashUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { timeLeftParts, toHomePage, type HomeCardGroup, type HomeLink, type HomePageContent, type HomeSkin } from "@/lib/homeContent";
import { lcu } from "@/lib/lcu";
import { openChampion } from "@/lib/links";
import { itemKey, type CatalogItem } from "@/lib/store";
import { useHomeBackdrop } from "@/stores/homeBackdrop";
import { useHomeSeen } from "@/stores/homeSeen";
import { useLobbySetup } from "@/stores/lobbySetup";
import { useNav, usePageView } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { useObjectives } from "@/stores/objectives";
import { setSessionValue } from "@/stores/sessionState";
import { openSettings } from "@/stores/settingsDialog";
import { CURRENCY_ICON } from "@/shell/StoreSubNav";
import { errorMessage } from "@/lib/format";
import { localeTag, t } from "@/i18n";
import { useHomeNav } from "./HomeRail";

const NAV_FILES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default/activity-center";
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";
const GEM: Record<string, string> = {
  kTranscendent: "transcendent.png",
  kExalted: "exalted.png",
  kUltimate: "ultimate.png",
  kMythic: "mythic.png",
  kLegendary: "legendary.png",
  kEpic: "epic.png",
};

/** Opens a skin's purchase window in the Store. */
function openInStore(skinId: number) {
  const nav = useNav.getState();
  nav.go("store");
  nav.setView("storeTab", "SKINS", false);
  nav.setView("storeItem", itemKey("CHAMPION_SKIN", skinId), false);
}

/** What a button does in Hexcore, or null when it has no place here. The names are the client's own (rcp-fe-lol-navigation). */
function actionOf(link: HomeLink, skin: HomeSkin | undefined): (() => void) | null {
  const a = link.action;
  if (!a) return skin ? () => openInStore(skin.id) : null;
  const p = a.payload ?? {};
  switch (a.type) {
    case "weblink":
      return typeof p.url === "string" ? () => void openUrl(p.url as string) : null;
    case "lc_open_lobby":
      return () => {
        if (typeof p.queueId === "number") useLobbySetup.getState().setPlay({ category: "kPvP", group: null, queueId: p.queueId });
        useNav.getState().go("lobby");
      };
    case "lc_store_paw": {
      const id = Number(p.itemId);
      return p.inventoryType === "CHAMPION_SKIN" && id > 0 ? () => openInStore(id) : () => useNav.getState().go("store");
    }
    case "store_deeplink":
      return () => {
        useNav.getState().go("store");
        useNav.getState().setView("storeTab", String(p.page ?? "").startsWith("emporium") ? "EMPORIUM" : "SKINS", false);
      };
    case "lc_loot":
      return () => {
        // "moon-skin" is the client's name for the Sanctum; what is chosen there is a banner.
        if (p.page === "moon-skin") {
          if (typeof p.selectedLootId === "string" && p.selectedLootId) setSessionValue("sanctum.banner", p.selectedLootId);
          useNav.getState().go("sanctum");
        } else useNav.getState().go(p.page === "mythic-shoppefront" ? "mythic-shop" : "loot");
      };
    case "lc_clash":
      return () => useNav.getState().go("clash");
    case "lc_open_your_shop":
      return () => useNav.getState().go("yourshop");
    case "open_campaign":
      return () => useObjectives.getState().show();
    case "lc_open_settings":
      return () => openSettings();
    case "lc_champion_details_page": {
      const id = Number(p.championId);
      return id > 0 ? () => openChampion(id) : null;
    }
    case "lc_home_tab":
      return typeof p.tabId === "string" ? () => useNav.getState().setView("homeTab", p.tabId) : null;
    default:
      return null;
  }
}

function TimeLeft({ iso }: { iso: string | undefined }) {
  const left = timeLeftParts(iso);
  if (!left) return null;
  // Written as the client writes it on these pages: "1g. 22sa.", no space before the unit.
  const text = left.days > 0 ? (left.hours > 0 && left.days < 7 ? `${t("{n}d.", { n: left.days })} ${t("{n}h.", { n: left.hours })}` : t("{n}d.", { n: left.days })) : t("{n}h.", { n: Math.max(1, left.hours) });
  return (
    <span className="inline-flex items-center gap-[5px] px-[2px] text-[12px] font-bold text-gold-1 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
      <Clock size={13} /> {text}
    </span>
  );
}

export default function HomeEventPage() {
  const tab = usePageView<string>("homeTab");
  const { items: nav, loading, error } = useHomeNav();
  const item = nav.find((i) => i.navigationItemID === tab) ?? nav[0];
  const q = useLcuQuery<HomePageContent>(item ? `/lol-activity-center/v1/content/${item.navigationItemID}` : null, { keep: true });
  const page = useMemo(() => toHomePage(q.data), [q.data]);
  const markSeen = useHomeSeen((s) => s.markSeen);
  const setBackdrop = useHomeBackdrop((s) => s.set);
  const fade = useTransition(DURATION.size);
  const active = usePageActive();
  // Counts on past the ends (the carousel goes round), so it may be negative or past the last skin.
  const [skinIndex, setSkinIndex] = useState(0);
  const [preview, setPreview] = useState(false);
  const skin = page.skins[wrap(skinIndex, page.skins.length)];

  useEffect(() => {
    if (item) markSeen(item.navigationItemID);
  }, [item, markSeen]);
  const itemId = item?.navigationItemID;
  useEffect(() => {
    setSkinIndex(0);
    setPreview(false);
  }, [itemId]);
  // The picture behind the page and the menu: the page's own, or the shown skin's splash.
  const backdrop = page.backdrop ?? (skin ? (skin.picture ?? skinFullSplashUrl(skin.id)) : null);
  const isSkinPage = !page.backdrop && page.skins.length > 0;
  useEffect(() => {
    if (active) setBackdrop(backdrop, page.backdropVideo, isSkinPage ? (preview ? "preview" : "skin") : "full");
    else setBackdrop(null);
  }, [active, backdrop, page.backdropVideo, isSkinPage, preview, setBackdrop]);
  useEffect(() => () => setBackdrop(null), [setBackdrop]);

  if (!item)
    return (
      <div className="h-full overflow-y-auto px-6 py-5">
        <PageHeader title={t("Events")} />
        <RequiresClient>
          {error ? (
            <InlineError message={error} />
          ) : (
            <div className="flex h-60 items-center justify-center text-[13px] text-grey-1">{loading ? <Spinner size={26} /> : t("The client has no event pages right now.")}</div>
          )}
        </RequiresClient>
      </div>
    );
  // A client that is busy for a moment doesn't take away what is already there.
  if (q.error && !q.data) return <div className="p-6"><InlineError message={q.error} /></div>;
  if (!q.data) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={26} />
      </div>
    );
  }
  const buttons = page.buttons.flatMap((b) => {
    const run = actionOf(b, skin);
    return run ? [{ title: b.title, run }] : [];
  });
  const help = page.help && actionOf(page.help, undefined);
  const title = page.title || (page.skins.length ? "" : item.title);
  return (
    // Clipped: the page's 8px rise when the tab changes must not flash the area's scrollbar.
    <div className="relative flex h-full min-h-[460px] flex-col overflow-hidden">
      <h1 className="sr-only">{item.title}</h1>
      <div className="absolute right-[16px] top-[16px] z-10 flex items-center gap-[8px]">
        {!preview && (
          <div className={isSkinPage ? "" : "mr-[16px]"}>
            <MusicButton />
          </div>
        )}
        {isSkinPage && (
          <button
            type="button"
            aria-label={preview ? t("Back to the page") : t("Show only the splash art")}
            title={preview ? t("Back to the page") : t("Show only the splash art")}
            onClick={() => setPreview((v) => !v)}
            className="flex h-[28px] w-[28px] items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1"
          >
            {preview ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {!preview && (
          <motion.div key={item.navigationItemID} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className={`flex min-h-0 flex-1 flex-col pt-[30px] ${isSkinPage ? "" : "px-[32px] pb-[32px]"}`}>
            {(page.supertitle || title || page.titleImage) && (
              <div className="max-w-[320px]">
                {(page.supertitle || item.endsAt || help) && (
                  <div className="mb-[6px] flex min-h-[24px] items-center text-[14px] font-bold text-gold-soft [text-shadow:0_0_16px_#000]">
                    {page.supertitle && <span className="tracking-[0.04em]">{page.supertitle}</span>}
                    {help && (
                      <button type="button" aria-label={page.help!.title} title={page.help!.title} onClick={help} className="group relative ml-[8px] h-[20px] w-[20px] shrink-0">
                        <img src={`${NAV_FILES}/pss_icon_rest.svg`} alt="" className="h-full w-full" />
                        <img src={`${NAV_FILES}/pss_icon_hover.svg`} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                      </button>
                    )}
                    <span className={page.supertitle || help ? "ml-[18px]" : ""}>
                      <TimeLeft iso={item.endsAt} />
                    </span>
                  </div>
                )}
                {page.titleImage ? (
                  <GameImage src={page.titleImage} alt={title} className="my-[4px] block h-[63px] max-w-full object-contain object-left [filter:drop-shadow(0_0_16px_rgba(0,0,0,0.8))]" />
                ) : (
                  title && <h2 className="font-display text-[30px] font-bold leading-[34px] tracking-[0.05em] text-gold-1 [text-shadow:0_0_16px_#000]">{title}</h2>
                )}
                {page.subtitle && <h3 className="mt-[6px] whitespace-pre-line font-display text-[17px] font-bold leading-[24px] tracking-[0.05em] text-[#ccc4b3] [text-shadow:0_0_16px_#000]">{page.subtitle}</h3>}
                {page.description && <p className="mt-[6px] text-[14px] leading-[24px] tracking-[0.025em] text-gold-1 [text-shadow:0_0_16px_#000]">{page.description}</p>}
              </div>
            )}
            <div className="flex-1" />
            {isSkinPage ? (
              <SkinGallery skins={page.skins} index={skinIndex} onIndex={setSkinIndex} buttons={buttons} paused={!active} />
            ) : (
              <div className="flex flex-col items-end gap-[10px]">
                {page.cardGroups.length > 0 && <CardGroups groups={page.cardGroups} />}
                {page.ranked && <RankedPanel {...page.ranked} actionOf={(b) => actionOf(b, undefined)} />}
                {buttons.length > 0 && (
                  <div className="flex gap-[8px]">
                    {buttons.map((b) => (
                      <button key={b.title} type="button" className="home-cta" onClick={b.run}>
                        {b.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const wrap = (i: number, n: number) => (n > 0 ? ((i % n) + n) % n : 0);

const AUDIO = "/lol-settings/v1/local/lol-audio";
interface AudioSettings {
  schemaVersion?: number;
  data?: { masterSoundEnabled?: boolean; musicEnabled?: boolean; clientAmbienceMusicEnabled?: boolean };
}

/** The client's home page music, on or off: its own setting, so it stays in step with the client. */
function MusicButton() {
  const q = useLcuQuery<AudioSettings>(AUDIO, { refetchOn: [AUDIO] });
  const [wanted, setWanted] = useState<boolean | null>(null);
  const d = q.data?.data;
  useEffect(() => setWanted(null), [d]);
  if (!d) return null;
  const muted = wanted === null ? !d.masterSoundEnabled || !d.musicEnabled || !d.clientAmbienceMusicEnabled : !wanted;
  const toggle = async () => {
    setWanted(muted);
    try {
      await lcu.patch(AUDIO, { schemaVersion: q.data?.schemaVersion, data: { masterSoundEnabled: true, musicEnabled: true, clientAmbienceMusicEnabled: muted } });
    } catch (e) {
      setWanted(null);
      notify.error(errorMessage(e));
    }
  };
  const name = muted ? "muted" : "unmuted";
  const label = muted ? t("Turn on the client's music") : t("Turn off the client's music");
  return (
    <button type="button" aria-label={label} title={label} onClick={() => void toggle()} className="group relative block h-[24px] w-[24px]">
      <img src={`${NAV_FILES}/activity-utils/ac-${name}-btn-rest.png`} alt="" className="h-full w-full" />
      <img src={`${NAV_FILES}/activity-utils/ac-${name}-btn-hover.png`} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
    </button>
  );
}

/** The next Clash day's start, for the schedule card; null when there is none. */
function useNextClash(wanted: boolean): string | null {
  const q = useLcuQuery<{ phases?: { startTime?: number; cancelled?: boolean }[] }[]>(wanted ? "/lol-clash/v1/all-tournaments" : null);
  const next = (q.data ?? [])
    .flatMap((x) => x.phases ?? [])
    .filter((x) => !x.cancelled && (x.startTime ?? 0) > Date.now())
    .map((x) => x.startTime!)
    .sort((a, b) => a - b)[0];
  return next ? new Date(next).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : null;
}

/** The picture cards above the page's button, in tabs when there is more than one group. */
function CardGroups({ groups }: { groups: HomeCardGroup[] }) {
  const [index, setIndex] = useState(0);
  const fade = useTransition(DURATION.size);
  const group = groups[index] ?? groups[0]!;
  const clash = useNextClash(groups.some((g) => g.cards.some((c) => c.action?.type === "lc_clash")));
  return (
    <div className="flex flex-col items-end">
      {groups.length > 1 && (
        <div className="mb-[14px] flex gap-[24px]">
          {groups.map((g, i) => (
            <button key={g.label} type="button" onClick={() => setIndex(i)} className={`relative pb-[3px] font-display text-[13px] font-bold tracking-[0.05em] transition-colors duration-150 [text-shadow:0_0_8px_#000] ${g === group ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}>
              {g.label}
              {/* Fades, no layoutId: a sliding one keeps the closing page from ever being removed. */}
              <span className={`absolute inset-x-0 bottom-0 h-px bg-gold-soft transition-opacity duration-200 ${g === group ? "opacity-100" : "opacity-0"}`} />
            </button>
          ))}
        </div>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={group.label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="mb-[14px] flex gap-[8px]">
          {group.cards.map((c) => (
            <MediaCard key={c.title} card={c} detail={c.action?.type === "lc_clash" ? clash : null} />
          ))}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function MediaCard({ card, detail }: { card: HomeLink; detail: string | null }) {
  const run = actionOf(card, undefined);
  const body = (
    <>
      <GameImage eager src={card.media!.url!} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <span className={`absolute inset-0 bg-hex-black opacity-20 transition-opacity duration-200 ${run ? "group-hover:opacity-0" : ""}`} />
      <span className="absolute inset-x-0 bottom-0 flex min-h-[48%] flex-col justify-end bg-[linear-gradient(180deg,rgb(var(--hex-black)/0),rgb(var(--hex-black)/0.72)_50%,rgb(var(--hex-black)/0.9))] px-[16px] pb-[12px] pt-[16px] text-left">
        <span className="text-[14px] leading-[20px] text-gold-1">{card.title}</span>
        {detail && <span className="text-[12px] leading-[16px] text-gold-2">{detail}</span>}
      </span>
    </>
  );
  const box = "relative block h-[144px] w-[176px] overflow-hidden border border-gold-4 bg-hex-black/80";
  if (!run) return <div className={box}>{body}</div>;
  return (
    <button type="button" onClick={run} className={`group ${box} transition-[border-color,box-shadow] duration-150 hover:border-gold-2 hover:shadow-[0_0_24px_0_rgb(var(--gold-3)/0.6)]`}>
      {body}
    </button>
  );
}

const TILE = { w: 106, h: 60 };
const TILE_ON = { w: 160, h: 92 };
const TILE_GAP = 8;
/** How long a skin stays, as in the client. */
const TURN_MS = 3000;

/** Skin pages: the shown skin's rarity, name, price and buy button, dots, and a carousel of the skins that goes round by itself. */
function SkinGallery({ skins, index, onIndex, buttons, paused }: { skins: HomeSkin[]; index: number; onIndex: (n: number) => void; buttons: { title: string; run: () => void }[]; paused: boolean }) {
  const { data: info } = useGameData<Record<string, { name: string; rarity: string }>>("skins.json");
  const catalogQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/CHAMPION_SKIN");
  const swap = useTransition(DURATION.fade);
  const slide = useTransition(0.4);
  const reduceMotion = useReduceMotion();
  const [hover, setHover] = useState(false);
  const count = skins.length;
  const n = wrap(index, count);
  const skin = skins[n]!;
  const turning = !hover && !paused && count > 1;
  useEffect(() => {
    if (!turning) return;
    const id = window.setTimeout(() => onIndex(index + 1), TURN_MS);
    return () => window.clearTimeout(id);
  }, [index, turning, onIndex]);
  const owned = new Set((catalogQ.data ?? []).filter((c) => c.owned).map((c) => c.itemId));
  const rp = catalogQ.data?.find((c) => c.itemId === skin.id)?.prices?.find((p) => p.currency === "RP")?.cost;
  const gem = GEM[info?.[String(skin.id)]?.rarity ?? ""];
  // Two skins on each side of the shown one; with fewer skins, as many as there are without repeating one.
  const side = Math.min(2, Math.floor((count - 1) / 2));
  const places = count === 2 ? [index, index + 1] : Array.from({ length: side * 2 + 1 }, (_, i) => index - side + i);
  const step = (TILE.w + TILE_ON.w) / 2 + TILE_GAP;
  const xOf = (place: number) => {
    const d = place - index;
    return d === 0 ? 0 : Math.sign(d) * (step + (Math.abs(d) - 1) * (TILE.w + TILE_GAP));
  };
  const arrow = "flex h-[40px] w-[28px] items-center justify-center text-gold-2 transition-colors duration-150 hover:text-gold-1";
  return (
    <div className="flex flex-col items-center" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={skin.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={swap} className="flex flex-col items-center [text-shadow:0_0_12px_#000]">
          <div className="relative flex h-[22px] items-end justify-center">
            {gem && (
              <>
                <img src={`${NAV_FILES}/ac-skin-template/skin-rarity-plate-bg.svg`} alt="" className="h-[20px] w-[50px]" />
                <GameImage src={`${GEMS}/${gem}`} alt="" className="absolute bottom-[4px] h-[18px] object-contain" />
              </>
            )}
          </div>
          <div className="mt-[6px] font-display text-[17px] font-bold leading-[24px] tracking-[0.025em] text-gold-1">{info?.[String(skin.id)]?.name ?? skin.fallbackName}</div>
          <div className="mt-[2px] flex h-[20px] items-center gap-[4px] text-[14px] tracking-[0.05em] text-gold-1">
            {owned.has(skin.id)
              ? t("Owned")
              : rp !== undefined && (
                  <>
                    <img src={CURRENCY_ICON.RP} alt="" className="h-[16px] w-[16px]" /> {rp}
                  </>
                )}
          </div>
        </motion.div>
      </AnimatePresence>
      {/* The line the button sits on. */}
      <div className="relative mt-[8px] flex h-[32px] w-full items-center justify-center gap-[10px]">
        <span className="absolute inset-x-[20px] top-[19px] h-px bg-gradient-to-r from-transparent via-gold-4 to-transparent" />
        {buttons.map((b) => (
          <button key={b.title} type="button" className="home-cta relative" onClick={b.run}>
            {b.title}
          </button>
        ))}
      </div>
      <div className="mt-[8px] flex gap-[4px]">
        {skins.map((s, i) => (
          <button key={s.id} type="button" aria-label={info?.[String(s.id)]?.name ?? s.fallbackName} onClick={() => onIndex(index + i - n)} className="group flex h-[10px] w-[10px] items-center justify-center">
            <span className={`h-[6px] w-[6px] rounded-full border transition-colors duration-150 ${i === n ? "border-gold-3 bg-gold-3" : "border-gold-4 group-hover:border-gold-2"}`} />
          </button>
        ))}
      </div>
      <div className="mb-[18px] mt-[8px] flex items-center gap-[10px]">
        {count > 2 && (
          <button type="button" aria-label={t("Previous")} className={arrow} onClick={() => onIndex(index - 1)}>
            <ChevronLeft size={30} strokeWidth={1.6} />
          </button>
        )}
        <div className="relative h-[106px] overflow-hidden" style={{ width: TILE_ON.w + 2 * Math.max(side, count === 2 ? 1 : 0) * (TILE.w + TILE_GAP) + 8 }}>
          <AnimatePresence initial={false}>
            {places.map((place) => {
              const s = skins[wrap(place, count)]!;
              const on = place === index;
              const size = on ? TILE_ON : TILE;
              const far = Math.sign(place - index) * (TILE.w + TILE_GAP);
              return (
                <motion.button
                  key={place}
                  type="button"
                  aria-label={info?.[String(s.id)]?.name ?? s.fallbackName}
                  onClick={() => onIndex(place)}
                  className="group absolute left-1/2 top-[46px]"
                  initial={{ x: xOf(place) + far - size.w / 2, y: -size.h / 2, width: size.w, height: size.h, opacity: 0 }}
                  animate={{ x: xOf(place) - size.w / 2, y: -size.h / 2, width: size.w, height: size.h, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={slide}
                >
                  <span className={`absolute inset-0 overflow-hidden border-2 transition-colors duration-150 ${owned.has(s.id) ? "border-grey-4 group-hover:border-grey-3" : on ? "border-[rgb(var(--edge-on))]" : "border-[rgb(var(--edge-off))] group-hover:border-gold-3"}`}>
                    <GameImage eager src={s.picture ?? skinFullSplashUrl(s.id)} alt="" className="h-full w-full object-cover" />
                    {owned.has(s.id) && !on && <span className="absolute inset-0 bg-black/50" />}
                  </span>
                  {on && count > 1 && (
                    <span className="absolute inset-x-0 -bottom-[8px] h-[3px] overflow-hidden bg-grey-4">
                      {turning && !reduceMotion && <motion.span className="block h-full origin-left bg-[#0a6c9c]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: TURN_MS / 1000, ease: "linear" }} />}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
        {count > 2 && (
          <button type="button" aria-label={t("Next")} className={arrow} onClick={() => onIndex(index + 1)}>
            <ChevronRight size={30} strokeWidth={1.6} />
          </button>
        )}
      </div>
    </div>
  );
}
