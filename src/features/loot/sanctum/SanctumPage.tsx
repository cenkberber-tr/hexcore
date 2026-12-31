// Loot › The Sanctum: the banners on offer, each with its skin's art, how far its guaranteed
// reward is, and the two roll buttons. Laid out as the client's page at 1280×720.
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, List, Play } from "lucide-react";
import { PageBackdrop } from "@/components/PageBackdrop";
import { ResetTimer } from "@/components/ResetTimer";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { RequiresClient } from "@/components/RequiresClient";
import { DURATION, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { useEscape, GameImage, PageHeader, Spinner } from "@/components/ui";
import { useGameData } from "@/lib/gameData";
import { errorMessage } from "@/lib/format";
import { lcuAssetUrl } from "@/lib/assets";
import { pityLeft, rollCards, sanctumPath, type SanctumBanner, type SanctumReward } from "@/lib/sanctum";
import { playStaticSound } from "@/lib/sounds";
import { useSessionState } from "@/stores/sessionState";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { LootClip } from "../clips";
import { rotationLeft } from "@/lib/rotationLeft";
import { clientText } from "../names";
import { useClientTexts } from "../useClientTexts";
import { AboutDialog } from "./AboutDialog";
import { openSparks, rememberBanner, roll, StillPending, useBanners, useContents, useOdds, useOwned, usePity, useSelectedBanner, useSparks } from "./data";
import { DropTable } from "./DropTable";
import { essenceText, rarityOf, RoundButton, SANCTUM_BG, SPARK_ICON, STATIC_ART } from "./parts";
import { RollResults } from "./RollResults";
import { SkinPreview, type SkinFeature } from "./SkinPreview";
import { SparkDialog } from "./SparkDialog";

const FRAME = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets/border_images/frame.svg";

interface SkinRow {
  id: number;
  name: string;
  tilePath?: string;
  skinFeaturePreviewData?: SkinFeature[] | null;
}

/** The banner's picture or loop, which moves a little against the pointer. */
function Backdrop({ banner, shift }: { banner: SanctumBanner; shift: { x: number; y: number } }) {
  const loop = lcuAssetUrl(sanctumPath(banner.bannerBackgroundTexture, ".webm"));
  const front = lcuAssetUrl(sanctumPath(banner.bannerChaseAnimationWebmPath, ".webm"));
  const move = (parallax: string) => {
    const [x = 0, y = 0] = (parallax || "0").split(",").map(Number);
    return { transform: `translate(${(-shift.x * x) / 90}px, ${(-shift.y * y) / 90}px)`, transition: "transform 1s ease-out" };
  };
  return (
    <>
      {loop ? (
        <div className="absolute left-1/2 top-1/2 h-[126%] w-[126%] -translate-x-1/2 -translate-y-1/2" >
          <div className="h-full w-full" style={move(banner.bannerBackgroundParallax)}>
            <LootClip src={loop} loop className="h-full w-full object-cover" />
          </div>
        </div>
      ) : (
        <GameImage src={lcuAssetUrl(sanctumPath(banner.bannerBackgroundTexture))} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      <span aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,.8),transparent_25%,transparent_75%,rgba(0,0,0,.8))]" />
      {front && (
        <div className="absolute -bottom-[18px] -left-[115px] h-[660px] w-[1100px]" style={move(banner.bannerChaseAnimationParallax)}>
          <LootClip src={front} loop className="absolute -bottom-[13px] -right-[100px] max-w-full" />
        </div>
      )}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[191px] bg-[linear-gradient(transparent_9%,#000)]" />
    </>
  );
}

function RollButton({ count, busy, disabled, onClick }: { count: number; busy: boolean; disabled: boolean; onClick: () => void }) {
  return (
    // The halves have their own height: the client's browser doesn't stretch what is in a button.
    <button
      type="button"
      data-sound="none"
      disabled={disabled}
      onMouseEnter={() => !disabled && playStaticSound(`sfx-exalted-hub-summon-x${count}-hover`)}
      onClick={onClick}
      className="group relative flex h-[32px] rounded-full bg-[linear-gradient(rgb(var(--gold-2)),rgb(var(--gold-5)))] p-px font-display text-[12px] font-bold uppercase leading-[16px] tracking-[2px] text-gold-soft transition-[filter] duration-200 enabled:hover:text-gold-1 enabled:hover:brightness-125 enabled:active:brightness-75 disabled:cursor-default"
    >
      <span className="flex h-[30px] items-center gap-[3px] rounded-l-full bg-[linear-gradient(rgb(var(--pill-1)),rgb(var(--pill-2)))] px-[6px] text-[14px] tracking-[1px]">
        <img src={SPARK_ICON} alt="" className="h-[14px] w-[14px]" />
        {count}
      </span>
      <span className="flex h-[30px] items-center rounded-r-full bg-[linear-gradient(rgb(var(--pill-3)),rgb(var(--pill-4)))] px-[6px]">
        <span className={busy ? "opacity-0" : ""}>
          {clientText("sanctum_summon_purchase") || `${t("Summon")} x`}
          {count}
        </span>
      </span>
      {busy && (
        <span className="absolute inset-y-0 right-[34px] flex items-center">
          <Spinner size={16} />
        </span>
      )}
    </button>
  );
}

/** The gold line with the client's curled ends, over and under the banner. */
const Line = ({ at }: { at: string }) => (
  <span aria-hidden className={`absolute inset-x-0 h-px bg-gold-5 ${at}`}>
    <img src={`${STATIC_ART}/border-accent-left.svg`} alt="" className="absolute -left-[15px] -top-[15px] h-[31px] w-[21px]" />
    <img src={`${STATIC_ART}/border-accent-right.svg`} alt="" className="absolute -right-[15px] -top-[15px] h-[31px] w-[21px]" />
  </span>
);

function Sanctum() {
  const texts = useClientTexts();
  const { data: banners, error } = useBanners();
  const { data: remembered } = useSelectedBanner();
  const { data: skins } = useGameData<Record<string, SkinRow>>("skins.json");
  const [chosen, setChosen] = useSessionState<string>("sanctum.banner", "");
  const [layer, setLayer] = useState<"table" | "preview" | null>(null);
  const [about, setAbout] = useState(false);
  const [busy, setBusy] = useState(0);
  const [result, setResult] = useState<{ cards: SanctumReward[]; many: boolean } | null>(null);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [intro, setIntro] = useState(false);
  const rolling = useRef(false);
  const reduce = useReduceMotion();
  const fade = useTransition(DURATION.fade);
  const { look, ready } = useContents();
  const owns = useOwned();
  const { sparks } = useSparks();

  const list = [...(banners ?? [])].sort((a, b) => b.startDate - a.startDate);
  const banner = list.find((b) => b.id === chosen) ?? list.find((b) => b.id === remembered) ?? list[0];
  const { data: odds } = useOdds(banner?.id ?? null);
  const amount = usePity(banner?.chasePityCounter?.id) ?? banner?.pityCounter?.amount;
  useEscape(() => setLayer(null), layer !== null && !result);
  // Another banner starts without the last one's intro.
  useEffect(() => setIntro(false), [banner?.id]);

  if (error && !banners)
    return (
      <Empty>
        <p>{t("The client couldn't open The Sanctum. Try again in a moment.")}</p>
        <p className="mt-[6px] text-[11px] text-grey-2">{error}</p>
      </Empty>
    );
  if (!texts || !banners || !skins)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={30} />
      </div>
    );
  if (!banner) return <Empty>{clientText("no_active_banners")}</Empty>;

  const skin = skins[banner.bannerSkin.id];
  const name = skin?.name ?? banner.bannerSkin.name;
  const features = (skin?.skinFeaturePreviewData ?? []).filter((f) => f.videoPath);
  const introClip = lcuAssetUrl(sanctumPath(banner.skinIntroAnimationPath, ".webm"));
  const owned = owns({ kind: "skin", id: banner.bannerSkin.id, name });
  const rarity = rarityOf(banner.bannerSkin.rarity);
  const left = amount === undefined ? null : pityLeft(banner.chasePityThreshold, amount);
  const bundled = (odds?.sTierRewards.mainDrops.length ?? 0) > 1;
  const fallback = odds?.sTierRewards.fallbackDrops.find((d) => d.type === "CURRENCY");
  // What the counter runs to: the skin, or once it is owned what comes in its place.
  const goal = owned
    ? fallback
      ? essenceText(fallback.quantity)
      : clientText("banner_tier_s")
    : clientText({ kExalted: "banner_exalted_skin", kMythic: "banner_mythic_variant_skin" }[banner.bannerSkin.rarity] ? `${{ kExalted: "banner_exalted_skin", kMythic: "banner_mythic_variant_skin" }[banner.bannerSkin.rarity]}${bundled ? "_bundle" : ""}` : "banner_tier_s");

  const doRoll = async (count: number) => {
    if (rolling.current || !odds) return;
    rolling.current = true;
    setBusy(count);
    try {
      const nodes = await roll(banner.id, count, odds, banner.chasePityThreshold);
      setResult({ cards: rollCards(nodes, count, odds, look, owns), many: count > 1 });
    } catch (e) {
      if (e instanceof StillPending) notify.info(t("The Sanctum is taking its time"), t("Your roll was sent but its result hasn't come yet. Look at your sparks and collection before rolling again."));
      else notify.error(clientText("banner_roll_error_text"), errorMessage(e));
    } finally {
      rolling.current = false;
      setBusy(0);
    }
  };
  const press = (count: number) => {
    if (rolling.current || sparks === undefined) return;
    if (sparks < count) {
      playStaticSound("sfx-exalted-hub-button-currency-click");
      return openSparks(count - sparks, count);
    }
    playStaticSound(`sfx-exalted-hub-summon-x${count}-click`);
    void doRoll(count);
  };
  const follow = (e: MouseEvent<HTMLElement>) => {
    if (reduce) return;
    const box = e.currentTarget.getBoundingClientRect();
    setShift({ x: ((e.clientX - box.left) / box.width - 0.5) * 1280, y: ((e.clientY - box.top) / box.height - 0.5) * 720 });
  };

  const groups = ["kExalted", "kMythic"].map((r) => list.filter((b) => b.bannerSkin.rarity === r)).concat([list.filter((b) => !["kExalted", "kMythic"].includes(b.bannerSkin.rarity))]).filter((g) => g.length > 0);
  return (
    <>
      <SanctumBackdrop />
      <nav className="absolute left-[-6px] top-[44px] w-[100px]" aria-label={t("The Sanctum")}>
        {groups.map((g, k) => (
          <div key={g[0]!.id}>
            {k > 0 && <span aria-hidden className="mb-[18px] mt-[12px] block h-px w-full bg-[linear-gradient(90deg,rgb(var(--line-2)),transparent)]" />}
            <Counter banner={g[0]!} />
            {g.map((b) => (
              <button
                key={b.id}
                type="button"
                data-sound="none"
                aria-current={b.id === banner.id ? "true" : undefined}
                aria-label={skins[b.bannerSkin.id]?.name ?? b.bannerSkin.name}
                title={skins[b.bannerSkin.id]?.name ?? b.bannerSkin.name}
                onMouseEnter={() => b.id !== banner.id && playStaticSound("sfx-exalted-hub-banner-button-hover")}
                onClick={() => {
                  if (b.id === banner.id) return;
                  playStaticSound("sfx-exalted-hub-banner-button-click");
                  setChosen(b.id);
                  rememberBanner(b.id);
                }}
                className="group relative my-[5px] block h-[60px] w-full"
              >
                <span aria-hidden className={`absolute inset-0 transition-opacity duration-200 ${b.id === banner.id ? "bg-[linear-gradient(90deg,rgba(255,231,183,.25)_49%,transparent_95%)]" : "bg-[linear-gradient(transparent,hsla(45,37%,69%,.37))] opacity-0 group-hover:opacity-100"}`} />
                <span className={`absolute inset-0 transition-transform duration-200 ${b.id === banner.id ? "translate-x-[4px] translate-y-[3px]" : ""}`}>
                  <GameImage src={lcuAssetUrl(skins[b.bannerSkin.id]?.tilePath)} alt="" className="absolute left-0 top-0 h-[53px] w-[81px] border-2 border-gold-5 object-cover" />
                  <img src={FRAME} alt="" className="absolute left-[-4px] top-px h-[50px] w-[83px] max-w-none" />
                </span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <section className="absolute left-[94px] top-[44px] h-[526px] w-[932px] border border-gold-5 shadow-[2px_4px_4px_rgba(0,0,0,.25)]" onMouseMove={follow} onMouseLeave={() => setShift({ x: 0, y: 0 })}>
        <FadeSwitch id={banner.id} className="absolute inset-0 overflow-hidden">
          <Backdrop banner={banner} shift={shift} />
        </FadeSwitch>
        <Line at="top-[14px]" />
        <Line at="bottom-[18px]" />

        <div className="absolute left-[25px] top-[29px]">
          <div className="flex h-[28px] items-center gap-[8px]">
            {features.length > 0 && (
              <RoundButton aria-label={clientText("banner_preview_skin_btn_tooltip")} title={clientText("banner_preview_skin_btn_tooltip")} onClick={() => setLayer("preview")}>
                <Eye size={15} />
              </RoundButton>
            )}
            {introClip && (
              <RoundButton aria-label={clientText("banner_watch_intro_video_btn_tooltip")} title={clientText("banner_watch_intro_video_btn_tooltip")} disabled={intro} onClick={() => setIntro(true)}>
                <Play size={12} fill="currentColor" />
              </RoundButton>
            )}
            {banner.endDate > 0 && (
              <ResetTimer title={new Date(banner.endDate * 1000).toLocaleString(localeTag())} text={clientText("banner_reset_timer", { remainingTime: rotationLeft(Math.max(banner.endDate * 1000, Date.now())) ?? "" })} />
            )}
          </div>
          <h1 className="my-[10px] w-[275px] client-caps font-display text-[30px] font-bold leading-[32px] tracking-[0.05em] text-gold-1 [text-shadow:0_1px_6px_rgb(var(--hex-black)/.8)]">{name}</h1>
          {owned && !result && (
            <span className="-ml-[25px] flex h-[18px] w-[247px] items-center gap-[4px] bg-[linear-gradient(90deg,rgb(var(--gold-3))_40%,transparent)] pl-[25px] font-display text-[12px] font-bold uppercase tracking-[2px] text-teal-5">
              <img src={`${STATIC_ART}/images/checkmark.svg`} alt="" className="h-[14px] w-[18px]" />
              {clientText("banner_skin_obtained")}
            </span>
          )}
        </div>

        <div className="absolute left-0 top-[424px] flex w-[896px] flex-col items-center">
          <div className="flex gap-[10px]">
            {[1, 10].map((n) => (
              <RollButton key={n} count={n} busy={busy === n} disabled={busy > 0 || !odds || !ready || sparks === undefined} onClick={() => press(n)} />
            ))}
          </div>
          <p className="mt-[15px] flex h-[20px] gap-[4px] text-[14px] leading-[20px] tracking-[0.025em] text-grey-1">
            {left !== null && odds && (
              <>
                <b style={{ color: rarity.colour }}>{goal}</b>
                <span>{clientText("banner_pity_guarantee")}</span>
                <b style={{ color: rarity.colour }}>{left === 1 ? clientText("banner_pity_next") : `${left} ${clientText("banner_pity_summons")}`}</b>
              </>
            )}
          </p>
        </div>

        <div className="absolute left-[25px] top-[422px] text-[14px] tracking-[0.025em] text-grey-1">
          <button type="button" onClick={() => setLayer("table")} className="group flex h-[30px] items-center gap-[5px] transition-colors duration-150 hover:text-gold-1">
            <span className="relative flex h-[28px] w-[28px] items-center justify-center rounded-full bg-[linear-gradient(to_top,rgb(var(--gold-5))_4%,rgb(var(--gold-4))_23%,rgb(var(--gold-3))_90%,rgb(var(--gold-2)))] text-gold-soft group-hover:text-gold-1">
              <span aria-hidden className="absolute inset-[2px] rounded-full bg-grey-4" />
              <List size={15} className="relative" />
            </span>
            {clientText("banner_drop_rates")}
          </button>
          <button type="button" onClick={() => setAbout(true)} className="group mt-[9px] flex h-[26px] items-center gap-[8px] pl-[2px] transition-colors duration-150 hover:text-gold-1">
            <span aria-hidden className="flex h-[24px] w-[24px] items-center justify-center rounded-full bg-gold-3 font-display text-[17px] font-bold leading-none text-hex-black transition-colors duration-150 group-hover:bg-gold-1">?</span>
            {clientText("banner_about")}
          </button>
        </div>

        <AnimatePresence>
          {intro && introClip && (
            <motion.div key="intro" className="absolute inset-0 bg-black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
              <LootClip src={introClip} guard={40_000} onEnd={() => setIntro(false)} className="h-full w-full object-cover" />
              <button type="button" className="lol-btn-ghost absolute right-[18px] top-[18px]" onClick={() => setIntro(false)}>
                {clientText("banner_skip_animation_button")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <AnimatePresence>
        {layer === "table" && <DropTable key="table" banner={banner} name={name} odds={ready ? odds : undefined} look={look} owns={owns} onClose={() => setLayer(null)} />}
        {layer === "preview" && features.length > 0 && <SkinPreview key="preview" skinId={banner.bannerSkin.id} name={name} features={features} onClose={() => setLayer(null)} />}
      </AnimatePresence>
      <AnimatePresence>{result && <RollResults key="roll" banner={banner} cards={result.cards} many={result.many} onClose={() => setResult(null)} />}</AnimatePresence>
      <AboutDialog open={about} onClose={() => setAbout(false)} />
      <SparkDialog bannerId={banner.id} onBought={(count) => count !== null && void doRoll(count)} />
    </>
  );
}

/** The page's picture, behind the sub-tabs too: as wide as the window, cut off at the social panel. */
const SanctumBackdrop = () => (
  <PageBackdrop>
    <ClientBackground>
      <img src={SANCTUM_BG} alt="" className="absolute left-0 top-0 min-h-full w-[1280px] max-w-none object-cover" draggable={false} />
    </ClientBackground>
  </PageBackdrop>
);

/** Rolls until the guaranteed reward, over the banners that share the count. */
function Counter({ banner }: { banner: SanctumBanner }) {
  const amount = usePity(banner.chasePityCounter?.id) ?? banner.pityCounter?.amount;
  const { colour, gem } = rarityOf(banner.bannerSkin.rarity);
  return (
    <p title={clientText("sanctum_sidenav_pity_counter_tooltip")} className="mb-[5px] ml-[17px] flex h-[24px] w-[60px] items-center justify-center gap-[8px] font-display text-[14px] font-bold tabular-nums tracking-[1px]" style={{ color: colour }}>
      <img src={gem} alt="" className="h-[16px] w-[16px] object-contain" />
      {amount === undefined ? "–" : pityLeft(banner.chasePityThreshold, amount)}
    </p>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <>
    <SanctumBackdrop />
    <div className="relative flex h-full flex-col items-center justify-center text-center text-[14px] leading-[20px] text-grey-1">
      <img src={`${STATIC_ART}/images/empty_states/sleeping-poro.svg`} alt="" className="mb-[14px] w-[140px]" />
      {children}
    </div>
  </>
);

export default function SanctumPage() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("The Sanctum")} />}>
      <div className="relative isolate -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[600px] overflow-hidden">
        <Sanctum />
      </div>
    </RequiresClient>
  );
}
