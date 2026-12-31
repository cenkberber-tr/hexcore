// Your Shop ("Sana Özel"), the client's personalized discounts: six face-down cards,
// each revealing a skin at a mystery discount, until the event ends. Laid out from the
// client's own yourshop plugin: its card art, reveal videos, sizes and colours.
//
// Opened from its icon left of Collection in the top bar (YourShopTab), which is lit only
// while the client says the shop is open (/lol-yourshop/v1/status). In the dev app the
// greyed icon still opens sample offers so the page can be worked on; they reveal
// locally and can't be bought.
import { ArtBack } from "@/components/ArtBack";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/stores/settings";
import { AnimatePresence, motion } from "framer-motion";
import { Modal } from "@/components/Modal";
import { XButton } from "@/components/XButton";
import { ConfirmDialog, GameImage, InlineError, Spinner } from "@/components/ui";
import { RequiresClient } from "@/components/RequiresClient";
import { RoundChampionIcon } from "@/components/league";
import { DURATION, useReduceMotion } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { ESSENCE_ICON, lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { SAMPLE_END, YOUR_SHOP_ICON, useYourShop } from "@/lib/yourShop";

const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";
const ART = {
  rule: `${STATIC}/images/po-main-rule.png`,
  back: `${STATIC}/images/po-unrevealed-back-card.png`,
  mask: `${STATIC}/images/po-offer-card-back.png`,
  front: `${STATIC}/images/po-offer-card-front.png`,
  frontBundle: `${STATIC}/images/po-offer-card-front-bundle.png`,
  corner: `${STATIC}/images/po-card-corner.png`,
  legacy: `${STATIC}/images/po-legacy-icon.png`,
  badge: `${STATIC}/images/po-offer-details-sale-badge.png`,
  loop: `${STATIC}/videos/po-unrevealed-loop.webm`,
  intro: `${STATIC}/videos/po-reveal-intro.webm`,
  outro: `${STATIC}/videos/po-reveal-outro.webm`,
} as const;

/** The client's card size and spacing (rcp-fe-lol-yourshop: 122 × 259.25, 23px each side). */
const CARD_W = 122;
const CARD_H = 259;

export interface YourShopOffer {
  id: string;
  originalPrice: number;
  discountPrice: number;
  type: string;
  skinName: string;
  championId: number;
  skinId: number;
  owned: boolean;
  revealed: boolean;
  purchasing: boolean;
  expirationDate: string;
}

const OFFERS = "/lol-yourshop/v1/offers";
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";
/** What the cards read of a skin: its rarity (the gem under the card) and whether it is legacy. */
interface ShopSkin {
  name: string;
  splashPath?: string;
  rarity?: string;
  isLegacy?: boolean;
}
/** "kEpic" → its gem; skins without one (kNoRarity, kRare) show none. */
const gemOf = (rarity?: string) => {
  const name = rarity?.replace(/^k/, "").toLowerCase();
  return name && ["epic", "legendary", "mythic", "ultimate", "exalted", "transcendent"].includes(name) ? `${GEMS}/${name}.png` : null;
};

export default function YourShopPage() {
  return (
    <RequiresClient>
      <YourShopGate />
    </RequiresClient>
  );
}

/** The shop, or the client's "inactive" message when it closed while the page was open. */
function YourShopGate() {
  const shop = useYourShop();
  if (shop.live || shop.sample) return <YourShop />;
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center gap-[10px] text-center">
      <span aria-hidden className="block h-[42px] w-[32px] bg-grey-2" style={{ mask: `url(${YOUR_SHOP_ICON}) center / contain no-repeat`, WebkitMask: `url(${YOUR_SHOP_ICON}) center / contain no-repeat` }} />
      <p className="text-[13px] text-grey-1">{t("Your Shop is currently inactive.")}</p>
    </div>
  );
}

const SAMPLE: YourShopOffer[] = [103001, 157001, 222001, 64001, 51001, 412001].map((skinId, n) => ({
  id: `sample-${n}`,
  originalPrice: n % 2 ? 1350 : 975,
  discountPrice: Math.round(((n % 2 ? 1350 : 975) * (100 - [30, 45, 60, 25, 50, 40][n]!)) / 100),
  type: "SKIN",
  skinName: "",
  championId: Math.floor(skinId / 1000),
  skinId,
  owned: n === 4,
  revealed: false,
  purchasing: false,
  expirationDate: SAMPLE_END,
}));

const off = (o: YourShopOffer) => (o.originalPrice > 0 ? Math.round((1 - o.discountPrice / o.originalPrice) * 100) : 0);

export function YourShop() {
  const shop = useYourShop();
  const live = useLcuQuery<YourShopOffer[]>(shop.sample ? null : OFFERS, { refetchOn: ["/lol-yourshop/"], retry: false });
  const walletQ = useLcuQuery<{ RP?: number }>('/lol-inventory/v1/wallet?currencyTypes=["RP"]', { refetchOn: ["/lol-inventory/v1/wallet"] });
  const [sample, setSample] = useState(SAMPLE);
  const offers = shop.sample ? sample : live.data;
  const { data: skins } = useGameData<Record<string, ShopSkin>>("skins.json");
  const [details, setDetails] = useState<YourShopOffer | null>(null);
  const lastDetails = useRef<YourShopOffer | null>(null);
  if (details) lastDetails.current = details;

  const nameOf = (o: YourShopOffer) => o.skinName || skins?.[o.skinId]?.name || "";
  // The client fills the card with the centred splash, not the closer-cropped square tile.
  const artOf = (o: YourShopOffer) => lcuAssetUrl(skins?.[o.skinId]?.splashPath) ?? skinSplashUrl(o.skinId);

  async function reveal(o: YourShopOffer): Promise<boolean> {
    if (shop.sample) {
      setSample((list) => list.map((x) => (x.id === o.id ? { ...x, revealed: true } : x)));
      return true;
    }
    try {
      await lcu.post(`${OFFERS}/${encodeURIComponent(o.id)}/reveal`);
      await live.refetch();
      return true;
    } catch (e) {
      notify.error(t("Could not reveal the offer"), errorMessage(e));
      return false;
    }
  }

  if (live.error && !shop.sample) return <InlineError message={live.error} />;
  const ends = shop.endTime ? new Date(shop.endTime) : null;
  const shown = details ?? lastDetails.current;

  return (
    <div className="relative mx-auto flex min-h-[593px] max-w-[1000px] flex-col items-center pb-[4px] -mt-[3px]">
      {/* The client's header: the title over its gold rule. */}
      <div className="relative isolate h-[40px] w-full text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">
        <ArtBack src={ART.rule} className="bg-bottom" />
        {t("YOUR SHOP")}
      </div>
      {shop.sample && <div className="mt-[6px] text-[11px] text-grey-2">{t("Sample offers (dev app only): the client's Your Shop is closed.")}</div>}

      {!offers ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner size={26} />
        </div>
      ) : offers.length === 0 ? (
        <p className="mt-[120px] max-w-[460px] text-center text-[13px] text-grey-1">{t("Your Shop has no offers for you right now.")}</p>
      ) : (
        <div className="mt-[81px] flex w-[calc(100%+48px)] justify-center overflow-x-clip">
          {offers.map((o, n) => (
            <OfferCard key={o.id} offer={o} index={n} name={nameOf(o)} art={artOf(o)} gem={gemOf(skins?.[o.skinId]?.rarity)} legacy={!!skins?.[o.skinId]?.isLegacy} onReveal={() => reveal(o)} onOpen={() => setDetails(o)} />
          ))}
        </div>
      )}

      {/* The client's footer: when the offers end, that they bring the champion, and what the shop is. */}
      <div className="mt-auto flex w-full flex-col items-center pt-[24px] text-center">
        {ends && (
          <div className="font-display text-[16px] leading-[24px] tracking-[0.05em] text-gold-2">
            {t("Offers expire {date} at {time}", {
              date: ends.toLocaleDateString(localeTag(), { day: "numeric", month: "long" }),
              time: ends.toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit", timeZoneName: "short" }),
            })}
          </div>
        )}
        <p className="text-[12px] leading-[16px] tracking-[0.025em] text-gold-3">{t("Offers include the champion if you don't own it.")}</p>
        <hr className="my-[8px] w-full border-0 border-t border-gold-3/70" />
        <p className="text-[12px] leading-[16px] tracking-[0.025em] text-gold-3">
          {t("Reveal mystery discounts on skins and champions. See something you like? Pick it up before time runs out: these discounts are only available here.")}
        </p>
        {offers && offers.length > 0 && offers.length < 6 && <p className="mt-[10px] text-[12px] leading-[16px] text-gold-3">{t("* Fewer than 6 offers are shown when most eligible content is already unlocked.")}</p>}
      </div>

      <OfferDetails
        offer={details}
        shown={shown}
        name={shown ? nameOf(shown) : ""}
        rp={walletQ.data?.RP ?? 0}
        sample={shop.sample}
        onClose={() => setDetails(null)}
        onBought={() => {
          setDetails(null);
          void live.refetch();
          void walletQ.refetch();
        }}
      />
    </div>
  );
}

type CardState = "hidden" | "intro" | "outro" | "shown";

/** One card: face down (the hextech back over its blue smoke), the reveal videos, then the skin. */
function OfferCard({ offer, index, name, art, gem, legacy, onReveal, onOpen }: { offer: YourShopOffer; index: number; name: string; art: string; gem: string | null; legacy: boolean; onReveal: () => Promise<boolean>; onOpen: () => void }) {
  const still = useSettings((s) => s.stillShopCards);
  const reduce = useReduceMotion() || still;
  const [state, setState] = useState<CardState>(offer.revealed ? "shown" : "hidden");
  // The reveal call and the intro video run together; the outro starts when both are done.
  const pending = useRef<{ video: boolean; result: boolean | null }>({ video: false, result: null });
  useEffect(() => {
    if (offer.revealed && state === "hidden") setState("shown");
  }, [offer.revealed, state]);

  const settle = () => {
    const p = pending.current;
    if (!p.video || p.result === null) return;
    setState(p.result ? (reduce ? "shown" : "outro") : "hidden");
  };
  async function start() {
    if (state !== "hidden") return;
    pending.current = { video: reduce, result: null };
    setState("intro");
    playSound("shopReveal");
    // The video's own sound.
    if (!reduce) playSound("shopRevealIntro");
    const ok = await onReveal();
    pending.current.result = ok;
    settle();
  }

  const faceUp = state === "outro" || state === "shown";
  const bundle = offer.type === "SkinWithChampion";
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.07, ease: [0.22, 1, 0.36, 1] }}
      // As in the client: every card sounds under the pointer, and pressing one only when it turns over.
      onMouseEnter={() => playSound("shopCardHover")}
      data-sound="none"
      className="mx-[23px] flex flex-col items-center"
    >
      <button
        type="button"
        aria-label={faceUp ? name : t("Reveal offer")}
        disabled={state === "intro" || state === "outro" || (faceUp && offer.owned)}
        onClick={() => (faceUp ? onOpen() : void start())}
        className={`relative block transition-[filter,opacity] duration-300 ease-out ${faceUp && offer.owned ? "cursor-default opacity-70" : "hover:brightness-[1.4]"}`}
        style={{ width: CARD_W, height: CARD_H }}
      >
        {/* Face down: the loop's blue smoke shows through the frame's open middle. */}
        {!faceUp && (
          <>
            {!reduce && <Video src={ART.loop} loop className="w-[300px]" />}
            <img src={ART.back} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
          </>
        )}
        {/* Face up: the skin's splash cut to the card's shape, the front frame over it. */}
        {faceUp && (
          <motion.span initial={{ opacity: reduce ? 0 : 1 }} animate={{ opacity: 1 }} transition={{ duration: DURATION.fade }} className="absolute inset-0">
            <span
              className="absolute inset-0"
              style={{ WebkitMaskImage: `url(${ART.mask})`, WebkitMaskSize: `${CARD_W}px 257px`, WebkitMaskRepeat: "no-repeat", WebkitMaskPosition: "center" }}
            >
              <GameImage src={art} alt={name} className="h-full w-full object-cover" />
            </span>
            {/* The champion is shown only when the offer brings it along. */}
            <img src={bundle ? ART.frontBundle : ART.front} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
            {bundle && <RoundChampionIcon id={offer.championId} size={50} ring={2} className="absolute left-[calc(50%-25px)] top-[160px]" />}
            {legacy && (
              <span className="theme-art absolute right-0 top-0 h-[35px] w-[35px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${ART.corner})` }} title={t("Legacy content")}>
                <span className="own-art absolute right-0 top-0 h-[25px] w-[25px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${ART.legacy})` }} />
              </span>
            )}
            {gem && <img src={gem} alt="" draggable={false} className="absolute bottom-0 left-0 h-[16px] w-full object-contain" />}
            {offer.owned ? (
              <span className="absolute inset-x-0 bottom-0 pb-[22px] text-center font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] text-gold-4">{t("Owned")}</span>
            ) : (
              <span className="absolute inset-x-0 bottom-0 pb-[18px] text-center font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-3">{t("-{n}%", { n: off(offer) })}</span>
            )}
          </motion.span>
        )}
        {state === "intro" && !reduce && (
          <Video
            src={ART.intro}
            className="z-10 w-[400px]"
            onEnded={() => {
              pending.current.video = true;
              settle();
            }}
          />
        )}
        {state === "outro" && <Video src={ART.outro} className="z-10 w-[400px]" onEnded={() => setState("shown")} />}
      </button>
      {/* The price under a revealed card. */}
      <div className="mt-[8px] flex h-[44px] flex-col items-center">
        <AnimatePresence>
          {state === "shown" && !offer.owned && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DURATION.fade }} className="flex flex-col items-center">
              <span className="text-[14px] leading-[20px] tracking-[0.025em] text-grey-2 line-through">{offer.originalPrice} RP</span>
              <span className="flex items-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">
                <img src={ESSENCE_ICON.rp} alt="" className="mr-[5px] h-[16px] w-[16px]" draggable={false} />
                {offer.discountPrice}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/** A transparent client video, centred on the card and larger than it (the smoke spills out). */
function Video({ src, loop, className, onEnded }: { src: string; loop?: boolean; className: string; onEnded?: () => void }) {
  return (
    <video
      src={src}
      autoPlay
      muted
      playsInline
      loop={loop}
      onEnded={onEnded}
      // A video that can't play mustn't leave the card stuck mid-reveal.
      onError={onEnded}
      className={`pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 ${className}`}
    />
  );
}

/** The client's offer window: the splash, the discount badge, the price and Buy. */
function OfferDetails({
  offer,
  shown,
  name,
  rp,
  sample,
  onClose,
  onBought,
}: {
  offer: YourShopOffer | null;
  shown: YourShopOffer | null;
  name: string;
  rp: number;
  sample: boolean;
  onClose: () => void;
  onBought: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const short = shown ? rp < shown.discountPrice : false;
  const left = useMemo(() => (shown ? rp - shown.discountPrice : 0), [rp, shown]);

  async function buy() {
    if (!shown) return;
    setConfirm(false);
    setBusy(true);
    try {
      await lcu.post(`${OFFERS}/${encodeURIComponent(shown.id)}/purchase`);
      playSound("shopBought");
      notify.success(t("Item unlocked!"), name);
      onBought();
    } catch (e) {
      notify.error(t("Could not buy {name}", { name }), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal open={!!offer} onClose={onClose} label={name} dismissible={!busy} className="w-[526px]">
        <div className="absolute right-[10px] top-[10px] z-10">
          <XButton label={t("Close")} size={28} disabled={busy} onClick={onClose} />
        </div>
        {shown && (
          <div className="flex flex-col">
            <div className="relative h-[294px] overflow-hidden">
              <GameImage src={skinSplashUrl(shown.skinId)} alt={name} className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute inset-0 bg-[linear-gradient(0deg,rgb(var(--hex-black))_0,rgb(var(--hex-black)/0)_55%)]" />
              {/* The client's sale badge in the top-left corner. */}
              <span
                className="absolute left-[8px] top-0 flex h-[60px] w-[60px] justify-center bg-contain bg-center bg-no-repeat pt-[12px] font-display text-[16px] font-bold tracking-[0.05em] text-gold-1"
                style={{ backgroundImage: `url(${ART.badge})` }}
              >
                {t("-{n}%", { n: off(shown) })}
              </span>
              <div className="absolute inset-x-0 bottom-[6px] text-center font-display text-[24px] font-bold uppercase leading-[40px] tracking-[0.05em] text-gold-1">{name}</div>
            </div>
            <div className="mx-[20px] flex h-[35px] items-center justify-center border-y border-gold-5 text-[12px] text-gold-4">
              {t("Take advantage of this personalized offer before time runs out!")}
            </div>
            <div className="flex flex-col items-center gap-[6px] px-[20px] pb-[22px] pt-[18px]">
              <span className="text-[13px] text-grey-2 line-through">{formatNumber(shown.originalPrice)} RP</span>
              <button type="button" data-sound="shopBuy" className="lol-btn h-[34px] min-w-[180px]" disabled={busy || short || sample || shown.owned} onClick={() => setConfirm(true)}>
                {busy ? <Spinner size={14} /> : <img src={ESSENCE_ICON.rp} alt="" className="h-[14px] w-[14px]" draggable={false} />}
                {formatNumber(shown.discountPrice)}
              </button>
              {sample ? (
                <span className="text-[11px] text-grey-2">{t("Sample offer: it can't be bought.")}</span>
              ) : short ? (
                <span className="text-[12px] text-[#be1e37]">{t("* Not enough RP")}</span>
              ) : (
                <span className="text-[12px] text-grey-2">{t("New balance: {n} RP", { n: formatNumber(left) })}</span>
              )}
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={confirm} title={t("Buy {name}?", { name })} confirmLabel={t("Buy")} onCancel={() => setConfirm(false)} onConfirm={() => void buy()}>
        <p>
          {shown && t("{cost} RP (left after: {left}). ", { cost: formatNumber(shown.discountPrice), left: formatNumber(left) })}
          {t("Some purchases can be refunded later from Purchase History.")}
        </p>
      </ConfirmDialog>
    </>
  );
}
