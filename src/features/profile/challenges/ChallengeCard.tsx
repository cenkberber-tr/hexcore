// One challenge's card, as in the client: cut corner with its points, the token in its progress
// ring, what it asks for, and at the foot the title it leads to. It leans toward the pointer.
import { useRef, type CSSProperties, type MouseEvent } from "react";
import { HoverTip } from "@/components/HoverTip";
import { useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { artLevel, isRetired, ofNext, retiresIn, type CollectionChallenge } from "@/lib/challengeCollection";
import { challengeIcon, challengeMap } from "@/lib/progression";
import { CollectionTip, Points, RewardFooter } from "./CollectionTips";
import { art, Rich, useCollection } from "./parts";

const CUT = "polygon(29% 0, 100% 0, 100% 100%, 0 100%, 0 21%)";
const fill = "absolute inset-0 h-full w-full";

/** The ring around a token: 270° from the lower left, filled up to the share of the next level. */
function Ring({ share }: { share: number }) {
  const mask = `conic-gradient(from 225deg, #000 ${share * 270}deg, transparent 0)`;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      <span className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("radial-bg-outlined.png")})` }} />
      <span className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("radial-fill-outlined.png")})`, maskImage: mask, WebkitMaskImage: mask }} />
    </span>
  );
}

export function ChallengeCard({ c }: { c: CollectionChallenge }) {
  const { text, reward, openRequirements } = useCollection();
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const still = useReduceMotion();
  const tx = text(c);
  const next = reward(c);
  const started = c.currentLevel !== "NONE";
  const gone = isRetired(c);
  const map = challengeMap(c.gameModes);
  const corner = gone ? "icon-lock" : c.isCapstone ? "icon-capstone" : map ? `icon-map-${map}` : "";
  // Legacy challenges give no points: a plain frame instead of the cut corner.
  const boxed = gone || c.category === "LEGACY";
  const cut: CSSProperties | undefined = boxed ? undefined : { clipPath: CUT };
  const picture = challengeIcon(c);
  const collects = !!c.idListType && c.idListType !== "NONE";

  const lean = (e: MouseEvent) => {
    if (still) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (clientX - r.left) / r.width;
      const y = (clientY - r.top) / r.height;
      el.style.transform = `perspective(500px) rotateX(${(5 - 10 * y).toFixed(2)}deg) rotateY(${(10 * x - 5).toFixed(2)}deg) scale3d(1.035,1.035,1.035)`;
    });
  };
  const settle = () => {
    cancelAnimationFrame(frame.current);
    if (box.current) box.current.style.transform = "none";
  };

  return (
    <HoverTip side="right" tip={<CollectionTip c={c} />} className="block h-full w-[185px]">
      <div
        ref={box}
        onMouseMove={lean}
        onMouseLeave={settle}
        onClick={collects ? () => openRequirements(c) : undefined}
        onKeyDown={collects ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openRequirements(c)) : undefined}
        role={collects ? "button" : undefined}
        tabIndex={collects ? 0 : undefined}
        className={`group/card relative h-full w-[185px] transition-transform duration-100 ease-out ${collects ? "cursor-pointer" : ""}`}
      >
        <div className={`relative top-[4px] h-[calc(100%-12px)] w-[185px] transition-[filter,border-color] duration-200 group-hover/card:brightness-125 ${boxed ? "border border-[#3c3c41] group-hover/card:border-[#62615e]" : ""}`}>
          <span aria-hidden className={`${fill} bg-[linear-gradient(180deg,#1a1c21,#090c14)]`} style={cut} />
          <span aria-hidden className={`${fill} bg-[length:100%_100%] ${started ? "" : "opacity-30"}`} style={{ ...cut, backgroundImage: `url(${art(`challenge-card-background-${artLevel(c)}.png`)})` }} />
          {started && <span aria-hidden className="challenge-card-light absolute inset-0 opacity-0 transition-opacity duration-200 group-hover/card:opacity-100" style={cut} />}
          {!boxed && (
            <>
              <span aria-hidden className={`${fill} bg-[length:100%_100%] transition-opacity duration-200 group-hover/card:opacity-0`} style={{ backgroundImage: `url(${art("challenge-card-border.png")})` }} />
              <span aria-hidden className={`${fill} bg-[length:100%_100%] opacity-0 transition-opacity duration-200 group-hover/card:opacity-100`} style={{ backgroundImage: `url(${art("challenge-card-border-hover.png")})` }} />
            </>
          )}
          <div className="relative flex h-full w-full flex-col items-center">
            {(corner || retiresIn(c) !== null) && (
              <span className="absolute inset-x-[5%] top-[8px] flex flex-col items-end">
                {corner && <img src={art(`${corner}.svg`)} alt="" className={gone ? "h-[16px] w-[10px]" : "h-[20px] w-[20px]"} />}
                {retiresIn(c) !== null && <img src={art("icon-clock.svg")} alt="" className="mt-[2px] h-[20px] w-[20px]" />}
              </span>
            )}
            <div className={`relative mt-[12px] flex shrink-0 items-center justify-center ${c.isCapstone ? "h-[114px] w-[114px]" : "h-[96px] w-[96px]"}`}>
              {!c.isApex && !!c.nextLevel && <Ring share={ofNext(c)} />}
              <span className={`relative ${started ? "" : "opacity-30"} [filter:drop-shadow(0_4px_8px_rgba(0,0,0,0.65))] ${c.isCapstone ? "h-[104px] w-[96px]" : "h-[80px] w-[80px]"}`}>
                <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className="h-full w-full object-contain" />
              </span>
              {!started && <span aria-hidden className={`absolute bg-[length:100%_100%] ${c.isCapstone ? "top-[4px] h-[104px] w-[98px]" : "top-[7px] h-[80px] w-[80px]"}`} style={{ backgroundImage: `url(${art(c.isCapstone ? "challenge-card-token-capstone-mask.png" : "challenge-card-token-mask.png")})` }} />}
            </div>
            <div className={`mx-[10px] text-center font-body text-[14px] font-medium leading-[17px] tracking-[0.025em] text-[#ccc4b3] transition-colors duration-200 group-hover/card:text-[#f0e6d2] ${c.isCapstone ? "mt-[10px]" : ""} ${next ? "line-clamp-1" : "line-clamp-2"}`}>{tx.name}</div>
            {!c.isCapstone && (
              <div className={`mx-[10px] my-[4px] text-center text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c] ${next ? "line-clamp-3" : "line-clamp-4"}`}>
                <Rich text={tx.short} className={collects ? "text-[#c89b3c] underline" : ""} />
              </div>
            )}
            {next && (
              <div className="mt-auto w-full">
                <RewardFooter reward={next} />
              </div>
            )}
          </div>
        </div>
        {!boxed && <Points c={c} dim />}
      </div>
    </HoverTip>
  );
}
