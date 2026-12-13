// One of the client's LoL home pages (events, skins, ranked…), drawn like the
// client: the page's picture behind everything, supertitle, time left, title,
// description at the top left, its buttons at the bottom right. Skin pages show
// the skins one by one (turning every 8 seconds) with a strip of thumbnails.
// Buttons do what they do in the client, in Hexcore: "Play Ranked" opens the
// lobby screen with ranked chosen, skin buttons open the skin in the Store,
// links open in the browser. Buttons to the Sanctum are left out.
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Clock } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DURATION, useTransition } from "@/components/motion";
import { GameImage, InlineError, PageHeader, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { skinSplashUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { timeLeftParts, toHomePage, type HomeLink, type HomePageContent, type HomeSkin } from "@/lib/homeContent";
import { itemKey, type CatalogItem } from "@/lib/store";
import { useHomeBackdrop } from "@/stores/homeBackdrop";
import { useHomeSeen } from "@/stores/homeSeen";
import { useLobbySetup } from "@/stores/lobbySetup";
import { useNav } from "@/stores/navigation";
import { CURRENCY_ICON } from "@/shell/StoreSubNav";
import { formatNumber } from "@/lib/format";
import { t } from "@/i18n";
import { useHomeNav } from "./HomeRail";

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

/** What a button does in Hexcore, or null when it has no place here (the Sanctum). */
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
    <span className="inline-flex items-center gap-[6px] px-[2px] text-[12px] font-bold text-[#f0e6d2] [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
      <Clock size={13} /> {text}
    </span>
  );
}

export default function HomeEventPage() {
  const tab = useNav((s) => s.view.homeTab) as string | undefined;
  const nav = useHomeNav();
  const item = nav.find((i) => i.navigationItemID === tab) ?? nav[0];
  const q = useLcuQuery<HomePageContent>(item ? `/lol-activity-center/v1/content/${item.navigationItemID}` : null);
  const page = useMemo(() => toHomePage(q.data), [q.data]);
  const markSeen = useHomeSeen((s) => s.markSeen);
  const setBackdrop = useHomeBackdrop((s) => s.set);
  const fade = useTransition(DURATION.size);
  const [skinIndex, setSkinIndex] = useState(0);
  const skin = page.skins[skinIndex % Math.max(1, page.skins.length)];

  useEffect(() => {
    if (item) markSeen(item.navigationItemID);
    setSkinIndex(0);
  }, [item, markSeen]);
  // The picture behind the page and the menu: the page's own, or the shown skin's splash.
  const backdrop = page.backdrop ?? (skin ? skinSplashUrl(skin.id) : null);
  useEffect(() => {
    setBackdrop(backdrop, page.backdropVideo);
  }, [backdrop, page.backdropVideo, setBackdrop]);
  useEffect(() => () => setBackdrop(null), [setBackdrop]);

  if (!item) return <PageHeader title={t("Overview")} />;
  if (q.error) return <div className="p-6"><InlineError message={q.error} /></div>;
  if (!q.data) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={26} />
      </div>
    );
  }
  const buttons = page.buttons.map((b) => ({ b, run: actionOf(b, skin) })).filter((x) => x.run);
  const title = page.title || (page.skins.length ? "" : item.title);
  return (
    // Clipped: the page's 8px rise when the tab changes must not flash the area's scrollbar.
    <div className="relative flex h-full min-h-[460px] flex-col overflow-hidden">
      <h1 className="sr-only">{item.title}</h1>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={item.navigationItemID} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={fade} className="flex min-h-0 flex-1 flex-col px-[30px] pb-[31px] pt-[28px]">
          {(page.supertitle || title) && (
            <div className="max-w-[325px]">
              {(page.supertitle || item.endsAt) && (
                <div className="mb-[6px] flex items-center gap-[10px] text-[13px] font-bold text-[#cdbe91]">
                  {page.supertitle && <span>{page.supertitle}</span>}
                  <TimeLeft iso={item.endsAt} />
                </div>
              )}
              {title && <h2 className="font-display text-[30px] font-bold leading-[35px] tracking-[0.02em] text-[#f0e6d2] [text-shadow:0_2px_10px_rgba(0,0,0,0.8)]">{title}</h2>}
              {page.description && <p className="mt-[6px] text-[14px] leading-[24px] tracking-[0.01em] text-[#f0e6d2] [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">{page.description}</p>}
            </div>
          )}
          <div className="flex-1" />
          {page.skins.length > 0 ? (
            <SkinGallery skins={page.skins} index={skinIndex} onIndex={setSkinIndex} buttons={buttons.map(({ b, run }) => ({ title: b.title, run: run! }))} />
          ) : (
            <div className="flex items-end justify-between gap-4">
              {page.help ? (
                <button type="button" onClick={() => actionOf(page.help!, undefined)?.()} className="text-[12px] text-[#cdbe91] underline-offset-2 hover:text-gold-1 hover:underline">
                  {page.help.title}
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-[10px]">
                {buttons.map(({ b, run }) => (
                  <button key={b.title} type="button" className="lol-btn h-[32px] px-[18px] text-[14px] normal-case tracking-[0.02em]" onClick={run!}>
                    {b.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Skin pages: the shown skin's rarity, name, price and buy button, dots, and a strip of thumbnails; turns every 8 seconds. */
function SkinGallery({ skins, index, onIndex, buttons }: { skins: HomeSkin[]; index: number; onIndex: (n: number) => void; buttons: { title: string; run: () => void }[] }) {
  const { data: info } = useGameData<Record<string, { name: string; rarity: string }>>("skins.json");
  const catalogQ = useLcuQuery<CatalogItem[]>("/lol-catalog/v1/items/CHAMPION_SKIN");
  const swap = useTransition(DURATION.fade);
  const [hover, setHover] = useState(false);
  const n = index % skins.length;
  const skin = skins[n]!;
  useEffect(() => {
    if (hover || skins.length < 2) return;
    const id = window.setTimeout(() => onIndex((n + 1) % skins.length), 8000);
    return () => window.clearTimeout(id);
  }, [n, hover, skins.length, onIndex]);
  const price = catalogQ.data?.find((c) => c.itemId === skin.id);
  const rp = price?.prices?.find((p) => p.currency === "RP")?.cost;
  const gem = GEM[info?.[String(skin.id)]?.rarity ?? ""];
  return (
    <div className="flex flex-col items-center gap-[10px]" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={skin.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={swap} className="flex flex-col items-center gap-[4px] [text-shadow:0_1px_8px_rgba(0,0,0,0.9)]">
          {gem && <GameImage src={`${GEMS}/${gem}`} alt="" className="h-[20px] w-[20px] object-contain" />}
          <div className="font-display text-[17px] font-bold text-[#f0e6d2]">{info?.[String(skin.id)]?.name ?? skin.fallbackName}</div>
          {rp !== undefined && (
            <div className="flex items-center gap-[5px] text-[13px] text-[#f0e6d2]">
              <img src={CURRENCY_ICON.RP} alt="" className="h-[13px] w-[13px]" /> {price?.owned ? t("Owned") : formatNumber(rp)}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="flex gap-[10px]">
        {buttons.map((b) => (
          <button key={b.title} type="button" className="lol-btn h-[30px] normal-case tracking-[0.02em]" onClick={b.run}>
            {b.title}
          </button>
        ))}
      </div>
      <div className="mt-[2px] flex gap-[8px]">
        {skins.map((s, i) => (
          <button key={s.id} type="button" aria-label={String(i + 1)} onClick={() => onIndex(i)} className={`h-[6px] w-[6px] rounded-full border transition-colors duration-150 ${i === n ? "border-gold-1 bg-gold-1" : "border-[#a09b8c] hover:border-gold-1"}`} />
        ))}
      </div>
      <div className="mt-[6px] flex items-end gap-[10px]">
        {skins.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onIndex(i)}
            className={`relative overflow-hidden border-2 transition-[width,height,border-color] duration-300 ${i === n ? "h-[78px] w-[140px] border-gold-2" : "h-[54px] w-[96px] border-[#785a28] hover:border-gold-3"}`}
          >
            <GameImage src={skinSplashUrl(s.id)} alt="" className="h-full w-full object-cover" />
            {i === n && !hover && skins.length > 1 && (
              <motion.span key={`${s.id}-bar`} className="absolute bottom-0 left-0 h-[3px] bg-[#0ac8b9]" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: 8, ease: "linear" }} />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
