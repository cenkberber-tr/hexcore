// The client's skin viewer over the whole page column: the skin's whole splash, its story, when you
// got it, a carousel of the champion's skins, and at the right its forms, chromas, the other skins
// of its set and a button that leaves only the picture. Sizes come from the client's stylesheet
// (rcp-fe-lol-collections: .showcase-view-root-component) at 1280 x 720. Ours: the star, the way to
// the champion's card, the arrow keys and the wheel.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, ChevronLeft, ChevronRight, Download, Star, X } from "lucide-react";
import { DURATION, Pop, useReduceMotion, useTransition } from "@/components/motion";
import { PageCover } from "@/components/PageCover";
import { GameImage, Spinner } from "@/components/ui";
import { useSaveSplash } from "@/hooks/useSaveSplash";
import { usePageActive } from "@/components/PageActive";
import { chromaLabel } from "@/features/champions/ChromaViewer";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { carouselBox, carouselSlots, CAROUSEL_SEEN } from "@/lib/skinCarousel";
import { stripTags } from "@/lib/ddragon";
import { useNav } from "@/stores/navigation";
import { CHAMPION_CARD, openSkin } from "@/lib/links";
import { playSound } from "@/lib/sounds";
import { useFavorites } from "@/stores/favorites";
import { localeTag, t } from "@/i18n";
import type { SkinRow } from "./CollectibleTab";
import { LEGACY_ICON } from "./parts";
import { openPurchase } from "./PurchaseHost";

const VIEWER = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer";
const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images";
const ICONS = `${STATIC}/skin-viewer`;

/** What the account has of a skin or chroma. */
export interface SkinState {
  owned: boolean;
  bought: number;
  /** Sold now. */
  sold: boolean;
  /** Can be had some way: sold, in a bundle, in loot. */
  available: boolean;
}

const date = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "2-digit", month: "2-digit", year: "numeric" });
/** The story and features come with simple markup. */
const plain = (html: string) => stripTags(html.replace(/<br\s*\/?>/gi, "\n"));

type Panel = "forms" | "chromas" | "set" | null;

export function SkinViewer({
  id,
  onSkin,
  onClose,
  catalog,
  lines,
  gem,
  stateOf,
}: {
  id: number;
  onSkin: (id: number) => void;
  onClose: () => void;
  catalog: Record<string, SkinRow>;
  lines: { id: number; name: string }[];
  gem: (rarity: string) => string | null;
  stateOf: (id: number) => SkinState;
}) {
  const champions = useChampions();
  const skin = catalog[String(id)];
  const fade = useTransition(DURATION.fade);
  const slow = useTransition(DURATION.morph);
  const reduce = useReduceMotion();
  const active = usePageActive();
  const [panel, setPanel] = useState<Panel>(null);
  const lastPanel = useRef(panel);
  useEffect(() => {
    if (panel !== lastPanel.current) playSound(panel ? "flyoutOpen" : "flyoutClose");
    lastPanel.current = panel;
  }, [panel]);
  const [bare, setBare] = useState(false);
  // The champion's card opened from here lies over the viewer: keys and the round X are the card's then.
  const covered = useNav((n) => !!n.view[CHAMPION_CARD]);
  const { skins: starred, toggleSkin } = useFavorites();
  const { save: savePicture, saving } = useSaveSplash();

  const siblings = useMemo(() => {
    const champ = Math.floor(id / 1000);
    return Object.values(catalog)
      .filter((s) => Math.floor(s.id / 1000) === champ)
      .sort((a, b) => a.id - b.id);
  }, [catalog, Math.floor(id / 1000)]);
  const at = Math.max(0, siblings.findIndex((s) => s.id === id));

  // Forms of a skin that has several: the furthest one you have, until another is picked or pointed at.
  const forms = skin?.questSkinInfo?.tiers ?? [];
  const formOwned = useCallback((form: number) => stateOf(form).owned, [stateOf]);
  const best = forms.reduce((n, f, i) => (formOwned(f.id) ? i : n), 0);
  const [form, setForm] = useState<number | null>(null);
  const [formOver, setFormOver] = useState<number | null>(null);
  useEffect(() => {
    setForm(null);
    setFormOver(null);
    setPanel(null);
  }, [id]);
  const shown = forms.length ? forms[formOver ?? form ?? best]! : skin;

  const go = useCallback(
    (step: number) => {
      const n = siblings.length;
      if (n > 1) onSkin(siblings[(((at + step) % n) + n) % n]!.id);
    },
    [siblings, at, onSkin],
  );
  useEffect(() => {
    if (!active || covered) return;
    const onKey = (e: KeyboardEvent) => {
      // A window over the viewer (a purchase) answers first.
      if (document.querySelector('[aria-modal="true"]') || (e.target as HTMLElement | null)?.closest?.("input,textarea")) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const d = e.key === "ArrowLeft" ? -1 : 1;
        playSound(d < 0 ? "browseLeft" : "browseRight");
        go(d);
      }
      else if (e.key === "Escape") {
        if (bare) setBare(false);
        else if (panel) setPanel(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, covered, bare, panel, go, onClose]);

  if (!skin) return null;
  const base = id % 1000 === 0;
  const state = stateOf(id);
  const nameOf = (s: SkinRow) => (s.id % 1000 === 0 ? (champions?.get(Math.floor(s.id / 1000))?.name ?? s.name) : s.questSkinInfo?.name || s.name);
  const name = forms.length ? shown!.name : nameOf(skin);
  const splash = lcuAssetUrl(shown?.uncenteredSplashPath) ?? lcuAssetUrl(skin.uncenteredSplashPath);
  const film = reduce ? null : lcuAssetUrl(shown?.collectionSplashVideoPath);
  const story = plain(shown?.description || skin.questSkinInfo?.collectionDescription || skin.description || "").trim();
  const features = (skin.featuresText?.match(/<li>[\s\S]*?<\/li>/gi) ?? []).map((x) => plain(x).trim()).filter(Boolean);
  const chromas = skin.chromas ?? [];
  const line = skin.skinLines?.[0] && lines.find((l) => l.id === skin.skinLines![0]!.id);
  const buy = (s: SkinRow) => {
    const isBase = s.id % 1000 === 0;
    openPurchase({ category: isBase ? "CHAMPION" : "CHAMPION_SKIN", itemId: isBase ? s.id / 1000 : s.id, name: nameOf(s), art: { src: skinSplashUrl(s.id), cover: true } });
  };

  return (
    <PageCover>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="pointer-events-auto absolute inset-0 select-none">
        <div className="absolute inset-0 overflow-hidden bg-hex-black" onClick={() => (bare ? setBare(false) : setPanel(null))}>
        <AnimatePresence initial={false}>
          <motion.div key={splash ?? id} aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={slow} className="absolute inset-0">
            <GameImage src={splash} alt="" className="h-full w-full object-cover" />
            {film && <video src={film} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />}
          </motion.div>
        </AnimatePresence>

        <div className={`absolute inset-0 transition-opacity duration-200 ${bare ? "pointer-events-none opacity-0" : ""}`} aria-hidden={bare}>
          <div className="pointer-events-none absolute inset-0 bg-cover bg-no-repeat" style={{ backgroundImage: `url(${VIEWER}/showcase/screen-shader.png)` }} />
          {(story || features.length > 0) && <div className="pointer-events-none absolute inset-0 bg-repeat-y" style={{ backgroundImage: `url(${VIEWER}/showcase/description-screen-shader.png)` }} />}

          {/* .top-part */}
          <div className="absolute inset-x-0 top-0 flex h-[calc(100%-104px)] flex-col">
            <div className="ml-[35px] mt-[15px] flex h-[43px] items-start pr-[15px]">
              {gem(skin.rarity) && <img src={gem(skin.rarity)!} alt="" className="mr-[10px] mt-[2px] h-[24px] w-[24px] object-contain" />}
              <h2 className="font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-1">{name}</h2>
              {!base && (
                <button
                  type="button"
                  aria-pressed={starred.includes(id)}
                  title={starred.includes(id) ? t("Remove from favorites") : t("Add to favorites")}
                  aria-label={starred.includes(id) ? t("Remove from favorites") : t("Add to favorites")}
                  onClick={() => toggleSkin(id)}
                  className={`ml-[10px] flex h-[28px] w-[28px] items-center justify-center transition-colors ${starred.includes(id) ? "text-gold-3" : "text-grey-1 hover:text-gold-1"}`}
                >
                  <Star size={16} fill={starred.includes(id) ? "currentColor" : "none"} />
                </button>
              )}
            </div>
            <div className="ml-[35px] min-h-0 w-[320px] flex-1 border-t border-[rgb(var(--line-1)/0.5)]">
              <AnimatePresence initial={false} mode="wait">
                <motion.div key={shown?.id ?? id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="flex h-full flex-col gap-[22px] pt-[22px]">
                  {story && <p className={`w-full whitespace-pre-line pr-[12px] text-[12px] leading-[20px] tracking-[0.025em] text-grey-1 [scrollbar-gutter:stable] ${features.length ? "max-h-[160px]" : "max-h-[390px]"} overflow-y-auto`}>{story}</p>}
                  {features.length > 0 && (
                    <div className="min-h-0 overflow-y-auto pr-[12px]">
                      <h4 className="mb-[12px] font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">{t("Theme features")}</h4>
                      <ul className="list-disc pl-[13px] text-[12px] leading-[20px] tracking-[0.025em] text-grey-1">
                        {features.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
            {/* .skin-info-bottom */}
            <div className="mb-[10px] flex h-[20px] items-center justify-between px-[30px]">
              <span className="font-display text-[11px] font-bold tracking-[0.0375em] text-gold-1">
                {state.owned ? !base && state.bought > 0 && t("Acquired {date}", { date: date(state.bought) }) : !base && !state.sold && `* ${t("You can't buy this skin right now")}`}
              </span>
              <span className="flex items-center gap-[30px] text-[11px] tracking-[0.1em] text-grey-1">
                {skin.isLegacy && <Mark icon={LEGACY_ICON}>{t("Legacy Skin")}</Mark>}
                {!base && !state.owned && !state.available && <Mark icon={`${VIEWER}/icon-limited.png`}>{t("Limited Skin")}</Mark>}
              </span>
            </div>
          </div>

          {/* .bottom-part */}
          <div className="absolute inset-x-0 bottom-0 h-[104px] border-t border-gold-4">
            <button type="button" disabled={state.owned || !state.sold} onClick={() => buy(skin)} className="lol-btn absolute bottom-[42px] left-[30px] h-[32px] min-w-[135px] justify-center">
              {state.owned ? t("Owned") : state.sold ? t("Unlock") : t("Unavailable")}
            </button>
            <Carousel skins={siblings} at={at} onGo={go} stateOf={stateOf} nameOf={nameOf} />
            <div className="absolute bottom-[42px] right-[27px] flex h-[32px] items-center gap-[14px]" onClick={(e) => e.stopPropagation()}>
              {forms.length > 0 && <Tool icon={`${ICONS}/icon-three-masks-default.svg`} label={t("Forms")} sound="none" on={panel === "forms"} onClick={() => setPanel(panel === "forms" ? null : "forms")} />}
              {chromas.length > 0 && <Tool icon={`${ICONS}/icon-chroma-default.png`} round label={t("Chromas")} sound="none" on={panel === "chromas"} onClick={() => setPanel(panel === "chromas" ? null : "chromas")} />}
              {line && <Tool icon={`${ICONS}/icon-themes-default.svg`} label={line.name} sound="none" on={panel === "set"} onClick={() => setPanel(panel === "set" ? null : "set")} />}
              <Tool label={t("Champion card")} onClick={() => openSkin(id)}>
                <BookOpen size={17} />
              </Tool>
              {splash && (
                <Tool label={t("Save the picture to this computer (4K from Nerfplz if there is one)")} onClick={() => void savePicture(shown?.id ?? id, name, splash)}>
                  {saving ? <Spinner size={14} /> : <Download size={17} />}
                </Tool>
              )}
              <Tool
                icon={`${ICONS}/magnifier.svg`}
                label={t("Only the picture")}
                sound="enlarge"
                onClick={() => {
                  setPanel(null);
                  setBare(true);
                }}
              />
            </div>
          </div>

          <Flyout show={panel === "forms"} title={skin.questSkinInfo?.name || nameOf(skin)}>
            <div className="py-[4px]">
              {forms.map((f, i) => {
                const has = formOwned(f.id);
                const on = i === (form ?? best);
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-sound="gridClick"
                    onClick={() => setForm(i)}
                    onMouseEnter={() => setFormOver(i)}
                    onMouseLeave={() => setFormOver(null)}
                    className={`relative flex h-[38px] w-full min-w-[270px] items-center justify-between gap-[10px] px-[16px] font-display text-[12px] font-bold tracking-[0.075em] transition-colors duration-150 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-grey-4 ${on ? "text-gold-3" : has ? "text-gold-1" : "text-grey-2 hover:text-gold-1"}`}
                  >
                    {on && <span aria-hidden className="absolute left-[3px] top-[7px] h-[24px] w-[2px] bg-gold-3" />}
                    {f.name}
                    {!has && <img src={`${STATIC}/npe-rewards-lock-grey.png`} alt="" className="h-[13px] w-[8px] object-contain" />}
                  </button>
                );
              })}
            </div>
          </Flyout>

          <Flyout show={panel === "chromas"} title={t("Chromas")}>
            <div className="flex max-h-[262px] w-[485px] flex-wrap gap-x-[5px] gap-y-[18px] overflow-y-auto px-[14px] pb-[18px] pt-[14px] [scrollbar-gutter:stable]">
              {chromas.map((c) => {
                const s = stateOf(c.id);
                const label = chromaLabel(c.name, skin.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-sound="gridClick"
                    disabled={s.owned || !s.sold}
                    title={s.owned ? `${label} · ${t("Owned")}` : s.sold ? t("Unlock {name}", { name: label }) : label}
                    onClick={() => openPurchase({ category: "RECOLOR", itemId: c.id, name: c.name, art: { src: lcuAssetUrl(c.chromaPath), cover: false, large: true } })}
                    className="group relative block h-[106px] w-[106px] border border-grey-3 bg-cover transition-colors duration-150 hover:border-gold-3"
                    style={{ backgroundImage: `url(${VIEWER}/chroma-popup/bg-chroma-card.jpg)` }}
                  >
                    <GameImage src={lcuAssetUrl(c.chromaPath)} alt={label} className={`h-full w-full object-contain transition-[filter,opacity] duration-150 group-hover:brightness-125 ${s.owned || s.sold ? "" : "opacity-40 grayscale"}`} />
                    {!s.owned && <img src={`${VIEWER}/purchase/icon-lock-large.png`} alt="" className={`absolute bottom-[-12px] left-[40px] h-[25px] w-[25px] ${s.sold ? "" : "grayscale"}`} />}
                  </button>
                );
              })}
            </div>
          </Flyout>

          {line && (
            <Flyout show={panel === "set"} title={line.name}>
              <SetSkins line={line.id} catalog={catalog} current={id} stateOf={stateOf} nameOf={nameOf} onSkin={onSkin} />
            </Flyout>
          )}

        </div>
        </div>
        {/* On the top bar's edge, like the client's. */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t("Close")}
          title={t("Close")}
          className={`absolute right-[17px] top-[-21px] flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 text-gold-soft shadow-[0_0_8px_rgba(0,0,0,0.8)] transition-[color,border-color,opacity] duration-200 hover:border-gold-2 hover:text-gold-1 ${bare || covered ? "pointer-events-none opacity-0" : ""}`}
        >
          <X size={16} strokeWidth={2.5} />
        </button>
      </motion.div>
    </PageCover>
  );
}

function Mark({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-[5px]">
      <img src={icon} alt="" className="h-[20px] w-[20px] object-contain" />
      {children}
    </span>
  );
}

/** One of the round buttons at the right end. */
function Tool({ icon, round, label, on, sound, onClick, children }: { /** Its press sound, when not the usual one (lib/interfaceSounds). */ sound?: string; icon?: string; round?: boolean; label: string; on?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      data-sound={sound}
      onClick={onClick}
      className={`flex h-[32px] items-center justify-center text-gold-soft transition-[filter,border-color,color] duration-150 hover:text-gold-1 hover:brightness-125 ${round ? "w-[28px]" : `w-[40px] border bg-grey-4 ${on ? "border-gold-1" : "border-gold-4 hover:border-gold-2"}`}`}
    >
      {icon ? <img src={icon} alt="" className={`object-contain ${round ? "h-[28px] w-[28px]" : "h-[20px] w-[20px]"}`} /> : children}
    </button>
  );
}

/** A panel over the buttons it belongs to. */
function Flyout({ show, title, children }: { show: boolean; title: string; children: ReactNode }) {
  return (
    <Pop show={show} className="absolute bottom-[88px] right-[27px] z-10 border-2 border-gold-4 bg-hex-black shadow-[0_0_20px_rgba(0,0,0,0.7)]">
      <div onClick={(e) => e.stopPropagation()}>
        <div className="flex h-[32px] items-center justify-center border-b border-gold-5 px-[10px] font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-1">{title}</div>
        {children}
      </div>
    </Pop>
  );
}

/** Every skin of the set, on any champion. */
function SetSkins({ line, catalog, current, stateOf, nameOf, onSkin }: { line: number; catalog: Record<string, SkinRow>; current: number; stateOf: (id: number) => SkinState; nameOf: (s: SkinRow) => string; onSkin: (id: number) => void }) {
  const skins = useMemo(
    () => Object.values(catalog).filter((s) => s.id % 1000 !== 0 && s.skinLines?.some((l) => l.id === line)).sort((a, b) => a.name.localeCompare(b.name, localeTag())),
    [catalog, line],
  );
  return (
    <div className="flex max-h-[290px] w-[354px] flex-wrap gap-[20px] overflow-y-auto p-[20px] pr-[12px] [scrollbar-gutter:stable]">
      {skins.map((s) => {
        const has = stateOf(s.id).owned;
        return (
          <button
            key={s.id}
            type="button"
            data-sound="gridClick"
            title={nameOf(s)}
            aria-label={nameOf(s)}
            aria-pressed={s.id === current}
            onClick={() => onSkin(s.id)}
            className={`group relative block h-[63px] w-[63px] border transition-colors duration-150 ${s.id === current ? "border-gold-1" : "border-grey-3 hover:border-gold-3"}`}
          >
            <GameImage src={lcuAssetUrl(s.tilePath)} alt="" className={`h-full w-full object-cover transition-[filter] duration-150 group-hover:brightness-100 ${has ? "" : "brightness-[0.3]"}`} />
            {!has && <img src={`${VIEWER}/purchase/icon-lock-large.png`} alt="" className="absolute bottom-[-7px] left-[20px] h-[20px] w-[20px]" />}
          </button>
        );
      })}
    </div>
  );
}

const TRACK_H = 77;

function Carousel({ skins, at, onGo, stateOf, nameOf }: { skins: SkinRow[]; at: number; onGo: (step: number) => void; stateOf: (id: number) => SkinState; nameOf: (s: SkinRow) => string }) {
  const move = useTransition(0.4, { ease: [0, 0, 0, 1] });
  const n = skins.length;
  const long = n > CAROUSEL_SEEN;
  // Counts on past the ends, so a turn from the last skin to the first keeps its direction.
  const [turn, setTurn] = useState(at);
  const same = ((turn % n) + n) % n === at;
  if (!same) {
    const now = ((turn % n) + n) % n;
    const ahead = (((at - now) % n) + n) % n;
    setTurn(long && ahead > n / 2 ? turn + ahead - n : long ? turn + ahead : at);
  }
  const wheeled = useRef(0);
  const step = (d: number) => {
    playSound("gridClick");
    onGo(d);
  };
  /** To the side: the arrows and the wheel. */
  const turnBy = (d: number) => {
    playSound(d < 0 ? "browseLeft" : "browseRight");
    onGo(d);
  };
  if (n < 2) return null;
  const width = carouselBox(n);
  return (
    <div className="absolute bottom-[14px] left-1/2 flex h-[77px] -translate-x-1/2 items-center" onClick={(e) => e.stopPropagation()} onWheel={(e) => {
        // A touchpad sends many of these for one stroke.
        if (Math.abs(e.deltaY) < 4 || e.timeStamp - wheeled.current < 140) return;
        wheeled.current = e.timeStamp;
        turnBy(e.deltaY > 0 ? 1 : -1);
      }}>
      {long && <Arrow back onClick={() => turnBy(-1)} />}
      <div className="relative overflow-hidden" style={{ width, height: TRACK_H + 10 }}>
        {carouselSlots(n, turn).map(({ index, key, x, big }) => {
          const s = skins[index]!;
          const state = stateOf(s.id);
          const tiers = s.questSkinInfo?.tiers;
          const tile = lcuAssetUrl(tiers?.length ? s.questSkinInfo?.tilePath || s.tilePath : s.tilePath);
          const d = key - turn;
          return (
            <motion.button
              key={key}
              type="button"
              data-sound="none"
              title={nameOf(s)}
              aria-label={nameOf(s)}
              aria-pressed={big}
              initial={false}
              animate={{ x: x + width / 2 - (big ? 57.5 : 43.5), width: big ? 115 : 87, height: big ? 65 : 49, y: big ? 6 : 14 }}
              transition={move}
              onClick={() => !big && step(long ? d : index - at)}
              className={`group absolute left-0 top-0 block p-[3px] ${state.owned || state.sold ? "bg-grey-3 hover:bg-gradient-to-t hover:from-gold-3 hover:to-gold-1" : "bg-grey-3"} ${big ? "!bg-gradient-to-t !from-gold-2 !to-gold-4" : ""}`}
            >
              <GameImage src={tile} alt="" className={`h-full w-full object-cover object-[50%_40%] outline outline-1 -outline-offset-1 outline-black transition-[filter] duration-200 ${state.owned ? "group-hover:brightness-125" : state.sold ? "grayscale-[0.5] group-hover:brightness-125" : "brightness-[0.4] grayscale-[0.5] group-hover:brightness-100"}`} />
              {!state.owned && <img src={`${VIEWER}/skin-carousel/skin-carousel-locked.png`} alt="" className={`pointer-events-none absolute bottom-[-12px] left-1/2 h-[30px] w-[30px] -translate-x-1/2 ${state.sold ? "" : "brightness-50 grayscale"}`} />}
            </motion.button>
          );
        })}
      </div>
      {long && <Arrow onClick={() => turnBy(1)} />}
    </div>
  );
}

function Arrow({ back, onClick }: { back?: boolean; onClick: () => void }) {
  const Icon = back ? ChevronLeft : ChevronRight;
  return (
    <button type="button" data-sound="none" onClick={onClick} aria-label={back ? t("Previous skin") : t("Next skin")} className="mx-[5px] flex h-[36px] w-[24px] items-center justify-center text-gold-2 transition-colors hover:text-gold-1">
      <Icon size={26} />
    </button>
  );
}
