// A roll's ceremony over the whole window: the client's clip for the best tier in it, the banner's
// own reward by itself when it came, then a card for everything. The client's card frames aren't
// on CommunityDragon, so these are Hexcore's, in the tiers' colours.
import { ClientBackground } from "@/components/layout/ClientBackground";
import { useEffect, useId, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { DialogBackdrop, useDialogEscape } from "@/components/Modal";
import { GameImage, Spinner } from "@/components/ui";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { bestTier, introKey, sanctumPath, type SanctumBanner, type SanctumReward } from "@/lib/sanctum";
import { playStaticSound } from "@/lib/sounds";
import { clientText } from "../names";
import { LootClip } from "../clips";
import { ESSENCE_ART, rarityOf, rewardArt, rewardName, STATIC_ART } from "./parts";

const TIER = {
  1: { edge: "#f0c674", dim: "#7a4a12", glow: "rgba(255,170,60,.55)", back: "#2b1a08" },
  2: { edge: "#b693d3", dim: "#4d3568", glow: "rgba(182,147,211,.45)", back: "#1a1026" },
  3: { edge: "#5b7f8c", dim: "#1e2f38", glow: "rgba(10,150,170,.25)", back: "#08161d" },
} as Record<number, { edge: string; dim: string; glow: string; back: string }>;

function Card({ card, order, small, gem }: { card: SanctumReward; order: number; small: boolean; gem: string }) {
  const reduce = useReduceMotion();
  const look = TIER[card.tier] ?? TIER[3]!;
  const scene = card.kind === "skin";
  const row = Math.floor(order / 5);
  const delay = row * 0.3 + (order % 5) * 0.1;
  const art = rewardArt(card);
  // The card leans towards the pointer, as in the client.
  const lean = (e: MouseEvent<HTMLElement>) => {
    if (reduce) return;
    const box = e.currentTarget.getBoundingClientRect();
    const face = e.currentTarget.firstElementChild as HTMLElement;
    face.style.transform = `rotateX(${20 * (0.5 - (e.clientY - box.top) / box.height)}deg) rotateY(${20 * ((e.clientX - box.left) / box.width - 0.5)}deg)`;
  };
  const rest = (e: MouseEvent<HTMLElement>) => ((e.currentTarget.firstElementChild as HTMLElement).style.transform = "none");
  const name = rewardName(card);
  return (
    <motion.li
      className={small ? "h-[250px] w-[158px] [perspective:800px]" : "h-[412px] w-[261px] [perspective:2000px]"}
      initial={reduce ? { opacity: 0 } : { opacity: 0, rotateY: -90 }}
      animate={{ opacity: 1, rotateY: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.5, delay, ease: EASE }}
      onMouseMove={lean}
      onMouseLeave={rest}
    >
      <div
        className="relative h-full w-full rounded-[4px] p-px transition-transform duration-150 ease-out"
        style={{ background: `linear-gradient(${look.edge}, ${look.dim} 45%, ${look.edge})`, boxShadow: `0 0 ${small ? 18 : 34}px ${look.glow}` }}
      >
        <div className="relative flex h-full flex-col overflow-hidden rounded-[3px]" style={{ background: `linear-gradient(rgb(var(--hex-black)), ${look.back})` }}>
          <div className={`relative overflow-hidden ${small ? "m-[7px] mb-0 h-[172px]" : "m-[12px] mb-0 h-[296px]"}`}>
            {art && <GameImage src={art} alt="" className={scene ? "h-full w-full object-cover" : `absolute inset-0 m-auto object-contain ${card.kind === "icon" ? "h-[66%] w-[78%]" : "h-[86%] w-[92%]"}`} />}
            {card.bonus > 0 && <img src={ESSENCE_ART} alt="" className={`absolute bottom-0 right-0 ${small ? "h-[56px]" : "h-[96px]"}`} />}
            {/* The rest of a bundle stands in the corner. */}
            {card.bundled.map((b) => (
              <img key={b.key} src={rewardArt(b) ?? ""} alt="" title={b.name} className={`absolute bottom-[4px] right-[4px] border border-gold-2 object-cover ${small ? "h-[36px] w-[36px]" : "h-[62px] w-[62px]"}`} />
            ))}
          </div>
          <div className={`flex min-h-0 flex-1 items-center justify-center text-center font-display font-bold uppercase text-gold-1 ${small ? "px-[8px] pb-[10px] text-[11px] leading-[14px] tracking-[0.05em]" : "px-[14px] pb-[18px] text-[17px] leading-[22px] tracking-[0.08em]"}`}>
            <span className="line-clamp-3" title={name}>
              {name}
            </span>
          </div>
          {card.chase && card.kind === "skin" && <img src={gem} alt="" className={`absolute bottom-[4px] left-1/2 -translate-x-1/2 ${small ? "h-[16px]" : "h-[24px]"}`} />}
          {card.kind === "chroma" && <img src={`${STATIC_ART}/images/icons/chroma-icon.png`} alt="" className={`absolute bottom-[4px] left-1/2 -translate-x-1/2 ${small ? "h-[14px]" : "h-[20px]"}`} />}
        </div>
      </div>
    </motion.li>
  );
}

type Phase = "intro" | "prize" | "cards";

export function RollResults({ banner, cards, many, onClose }: { banner: SanctumBanner; cards: SanctumReward[]; many: boolean; onClose: () => void }) {
  const id = useId();
  const reduce = useReduceMotion();
  const fade = useTransition(DURATION.fade);
  const clip = lcuAssetUrl(sanctumPath(banner.sanctumRollVideos?.[introKey(cards, many)], ".webm"));
  // The banner's own reward: shown by itself first, unless it was a repeat paid in essence.
  const prize = cards.find((c) => c.chase && c.kind === "skin" && !c.owned);
  const [phase, setPhase] = useState<Phase>(clip && !reduce ? "intro" : prize ? "prize" : "cards");
  const [ready, setReady] = useState(phase === "cards");
  const next = () => (phase === "intro" && prize ? setPhase("prize") : phase !== "cards" ? setPhase("cards") : onClose());
  useDialogEscape(id, true, next);
  const gem = rarityOf(banner.bannerSkin.rarity).gem;
  const gold = bestTier(cards) === 1;

  useEffect(() => {
    if (phase === "intro") playStaticSound(`sfx-exalted-rolling-ceremony-${many ? "multi" : "single"}${gold ? "-gold" : ""}-anim`);
    if (phase === "prize") playStaticSound("sfx-exalted-chase-reward-celebration-anim");
    if (phase === "cards") {
      playStaticSound(many ? "sfx-exalted-chase-10x-roll-rewards-appear-anim" : "sfx-exalted-chase-1x-roll-reward-appear-anim");
      if (gold) playStaticSound("sfx-exalted-chase-s-tier-card-vfx");
      const timer = window.setTimeout(() => setReady(true), reduce ? 0 : many ? 1100 : 500);
      return () => window.clearTimeout(timer);
    }
  }, [phase, many, gold, reduce]);

  return createPortal(
    <DialogBackdrop duration={DURATION.modal} className="items-center justify-center bg-hex-black">
      <div role="dialog" aria-modal="true" aria-label={clientText("banner_drop_rates")} className="absolute inset-0 overflow-hidden">
        <ClientBackground covering>
          <span aria-hidden className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${STATIC_ART}/images/backgrounds/roll-vignette-background.jpg)` }} />
        </ClientBackground>
        {phase === "intro" && clip && (
          <div className="absolute inset-0 bg-black">
            <span className="absolute inset-0 flex items-center justify-center">
              <Spinner size={28} />
            </span>
            <LootClip src={clip} onEnd={next} guard={14_000} className="absolute inset-0 h-full w-full object-cover" />
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...fade, delay: 0.8 }} onClick={next} className="lol-btn-ghost absolute right-[30px] top-[30px]">
              {clientText("banner_skip_animation_button")}
            </motion.button>
          </div>
        )}
        {phase === "prize" && prize && (
          <motion.button type="button" autoFocus initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} onClick={next} className="absolute inset-0 h-full w-full cursor-pointer outline-none">
            <img src={skinSplashUrl(prize.id)} alt="" className="h-full w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 flex h-[190px] flex-col items-center justify-center gap-[8px] bg-[linear-gradient(transparent,rgb(var(--hex-black)/.92)_55%)] pt-[50px]">
              <img src={gem} alt="" className="h-[48px] w-[48px]" />
              <span className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1 [text-shadow:0_0_10px_rgb(var(--hex-black))]">{prize.name}</span>
            </span>
          </motion.button>
        )}
        {phase === "cards" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60">
            <ul className={`flex flex-wrap justify-center ${many ? "w-[900px] gap-[18px]" : ""}`}>
              {cards.map((c, n) => (
                <Card key={n} card={c} order={n} small={many} gem={gem} />
              ))}
            </ul>
            <motion.button
              type="button"
              className="lol-btn mt-[34px] min-w-[150px] justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: ready ? 1 : 0 }}
              transition={fade}
              disabled={!ready}
              data-sound="none"
              onClick={() => {
                playStaticSound("sfx-exalted-chase-sweet-button-click");
                onClose();
              }}
            >
              {clientText("banner_summary_vignette_close_button")}
            </motion.button>
          </div>
        )}
      </div>
    </DialogBackdrop>,
    document.body,
  );
}
