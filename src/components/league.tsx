// League-specific display components shared across modules.
import { LogIn } from "lucide-react";
import { t, tk } from "@/i18n";
import { challengeArtUrl, championIconUrl, profileIconUrl, rankEmblemUrl, rankedDivisionPlateUrl, rankedWingsMagicUrl, rankedWingsPlateUrl, rankedWingsUrl, LEVEL_FRAME, levelFrameThemeUrl } from "@/lib/assets";
import { formatRank, isRanked, winRate } from "@/lib/format";
import { baseChampionId } from "@/lib/champions";
import type { RankedQueue } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useQueueNames } from "@/lib/gameData";
import { GameImage, Spinner } from "./ui";
import { QuickSignInTiles } from "./QuickSignIn";
import { AppLogo } from "./layout/AppLogo";
import { openAccounts } from "@/stores/accountsDialog";
import { useAccountLogin } from "@/stores/accountLogin";
import { DURATION, useReduceMotion, useTransition } from "./motion";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { loadWingsUnfold, WingsUnfold } from "./WingsUnfold";

/** Share of the crest box the icon fills in the client's crest (lol-regalia-crest). */
export const CREST_ICON_SHARE = 0.78;

/** The challenge crystal at a crest's bottom, the same on a ranked crest and a level frame. */
export function Crystal({ src, box, top = box * 0.52 }: { src: string; box: number; top?: number }) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className="pointer-events-none absolute max-w-none"
      style={{ width: box * 0.7, height: box * 0.7, left: box * 0.15, top: top + box * 0.15 }}
    />
  );
}
export const crystalUrl = (crystal?: string) => (crystal && crystal !== "NONE" ? challengeArtUrl(`challenges-shared/crystal_${crystal.toLowerCase()}.png`) : null);

/**
 * The client's ranked crest (lol-regalia-crest), measured against it: in a square `box`,
 * the icon (`children`) fills 78 %; the wings are 228 % x 295 % of the box, centred 20 %
 * down (their ring then circles the icon); the looping glow-and-gem video, the same size
 * 21 % down, plays behind everything with screen blending (with Reduce motion the wings'
 * own glow picture stands in); the division sits on its 30x18 plate at the box's top edge;
 * the challenge crystal, 70 % of the box, 52px down (box 100: the client's spot).
 */
export function RankedCrest({
  box,
  tier,
  division,
  crystal,
  still = false,
  crystalTop,
  unfold,
  children,
}: {
  box: number;
  tier: string;
  division?: string;
  crystal?: string;
  /** The picture without the video: for a dimmed crest, where the video's black would show. */
  still?: boolean;
  /** How far down the crystal's box starts: 58px on the profile's banner. */
  crystalTop?: number;
  /** For a crest that has just come: its wings stay away ("wait"), then unfold ("play"). Without it they are there. */
  unfold?: "wait" | "play";
  children: React.ReactNode;
}) {
  const reduceMotion = useReduceMotion() || still;
  const [wings, setWings] = useState<"away" | "moving" | "there">(unfold && !reduceMotion ? "away" : "there");
  const folded = wings !== "there" && !reduceMotion;
  useEffect(() => {
    if (folded) void loadWingsUnfold(tier).catch(() => undefined);
  }, [folded, tier]);
  const w = box * 2.28;
  const h = box * 2.95;
  const plate = division ? rankedDivisionPlateUrl(tier) : null;
  const gem = crystalUrl(crystal);
  const scale = box / 100;
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: box, height: box }}>
      {!reduceMotion && wings !== "away" && (
        <video
          key={tier}
          src={rankedWingsMagicUrl(tier)}
          autoPlay
          muted
          loop
          playsInline
          className={`pointer-events-none absolute max-w-none mix-blend-screen ${unfold ? "wings-glow-in" : ""}`}
          style={{ width: w, height: h, left: box / 2 - w / 2, top: box * 0.21 - h / 2 }}
        />
      )}
      <div className="relative" style={{ width: box * CREST_ICON_SHARE, height: box * CREST_ICON_SHARE }}>
        {children}
      </div>
      <img
        src={reduceMotion ? rankedWingsUrl(tier) : rankedWingsPlateUrl(tier)}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none"
        style={{ width: w, height: h, left: box / 2 - w / 2, top: box * 0.2 - h / 2, opacity: folded ? 0 : 1 }}
      />
      {folded && unfold !== "wait" && (
        <WingsUnfold tier={tier} style={{ width: w, height: h, left: box / 2 - w / 2, top: box * 0.2 - h / 2 }} onStart={() => setWings("moving")} onDone={() => setWings("there")} />
      )}
      {plate && (
        <span
          className="pointer-events-none absolute left-1/2 top-0 flex h-[18px] w-[30px] items-center justify-center bg-cover pl-px font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-gold-1"
          style={{ backgroundImage: `url(${plate})`, transform: `translateX(-50%) scale(${Math.min(1, scale + 0.15)})`, transformOrigin: "top center" }}
        >
          {division}
        </span>
      )}
      {gem && <Crystal src={gem} box={box} top={crystalTop} />}
    </div>
  );
}

/**
 * `tier` draws the client's ranked crest round the icon (a player's highest rank, see
 * RankedCrest); the box then reserves the wings' visible width.
 */
export function SummonerIcon({
  id,
  size = 96,
  level,
  tier,
  division,
  crystal,
  prestige,
}: {
  id: number | undefined;
  size?: number;
  level?: number;
  tier?: string;
  division?: string;
  crystal?: string;
  /** Without a ranked crest: the level frame of this theme (regalia's selectedPrestigeCrest), in the ranked crest's box. */
  prestige?: number;
}) {
  if (tier && isRanked(tier)) {
    const box = size / CREST_ICON_SHARE;
    return (
      <div className="relative flex shrink-0 items-center justify-center" style={{ width: Math.round(size * 2.25), height: size + 36 }}>
        <div className="relative" style={{ width: size, height: size, marginTop: 10 }}>
          <div className="absolute" style={{ left: (size - box) / 2, top: (size - box) / 2 }}>
            <RankedCrest box={box} tier={tier} division={division} crystal={crystal}>
              <GameImage src={id !== undefined ? profileIconUrl(id) : null} alt={t("Summoner icon")} className="h-full w-full rounded-full bg-hex-black" />
            </RankedCrest>
          </div>
          {level !== undefined && (
            <div
              className="absolute left-1/2 z-10 -translate-x-1/2 border border-gold-4 bg-hex-black px-2 py-px font-display text-[11px] font-bold text-gold-1"
              style={{ top: size - 8 }}
            >
              {level}
            </div>
          )}
        </div>
      </div>
    );
  }
  if (prestige) {
    const frame = (size * 1.04) / LEVEL_FRAME.hole;
    const box = size / CREST_ICON_SHARE;
    const gem = crystalUrl(crystal);
    return (
      <div className="relative flex shrink-0 items-center justify-center" style={{ width: Math.round(size * 2.25), height: size + 36 }}>
        <div className="relative" style={{ width: size, height: size }}>
          <GameImage src={id !== undefined ? profileIconUrl(id) : null} alt={t("Summoner icon")} className="h-full w-full rounded-full bg-hex-black" />
          <img
            src={levelFrameThemeUrl(prestige)}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{ width: frame, height: frame, left: size / 2 - frame / 2, top: size / 2 - frame * LEVEL_FRAME.centerY }}
          />
          {gem && (
            <div className="absolute" style={{ left: (size - box) / 2, top: (size - box) / 2 }}>
              <Crystal src={gem} box={box} />
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div className="lol-icon-ring h-full w-full">
        <GameImage src={id !== undefined ? profileIconUrl(id) : null} alt={t("Summoner icon")} className="h-full w-full rounded-full" />
      </div>
      {level !== undefined && (
        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 border border-gold-4 bg-hex-black px-2 py-px font-display text-[11px] font-bold text-gold-1">
          {level}
        </div>
      )}
    </div>
  );
}

/**
 * A champion's portrait in a ring, the way the client draws them (profile mastery, match
 * history): the square art is clipped to the circle and zoomed past its own dark edge, so
 * nothing spills over the ring and no gap shows inside it; the ring is drawn on top.
 * Every round champion portrait in the app goes through this.
 */
export function RoundChampionIcon({ id, size, ring = 2, className = "" }: { id: number; size: number; ring?: number; className?: string }) {
  return (
    // Positioned by the caller when it passes absolute/fixed (Tailwind's "relative" would win).
    <span className={`${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} block shrink-0 rounded-full ${className}`} style={{ width: size, height: size }}>
      <span className="absolute inset-0 overflow-hidden rounded-full bg-hex-black">
        <GameImage src={id > 0 ? championIconUrl(baseChampionId(id)) : null} alt="" className="h-full w-full scale-[1.12] object-cover" />
      </span>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full border-gold-4" style={{ borderWidth: ring }} />
    </span>
  );
}

export function ChampionIcon({ id, size = 40, className = "" }: { id: number; size?: number; className?: string }) {
  return (
    <div className={`shrink-0 overflow-hidden border border-gold-5 ${className}`} style={{ width: size, height: size }}>
      <GameImage src={id > 0 ? championIconUrl(baseChampionId(id)) : null} alt={`#${id}`} className="h-full w-full scale-110" />
    </div>
  );
}

export function RankCard({ title, queue }: { title: string; queue: RankedQueue | undefined }) {
  const ranked = !!queue && isRanked(queue.tier);
  return (
    <div className={`flex w-full items-center ${ranked ? "gap-3.5" : "min-h-28 justify-center gap-5 py-2"}`}>
      {/* The emblem art fills only the middle of its image, so it is drawn larger than its box. */}
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden">
        {ranked ? (
          <GameImage src={rankEmblemUrl(queue.tier)} alt={queue.tier} className="pointer-events-none h-[210%] w-[210%] max-w-none select-none object-contain" />
        ) : (
          <div className="flex h-14 w-14 rotate-45 items-center justify-center border border-grey-3 bg-hex-black">
            <span className="-rotate-45 font-display text-[10px] uppercase tracking-wider text-grey-2">{t("None")}</span>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="lol-eyebrow">{title}</div>
        <div className="mt-1 whitespace-nowrap font-display text-[17px] font-bold uppercase tracking-wider text-gold-1">
          {queue ? formatRank(queue.tier, queue.division) : "—"}
        </div>
        {ranked && queue && (
          <div className="mt-1 whitespace-nowrap text-[11.5px] text-grey-muted">
            <span className="text-gold-1">{queue.leaguePoints} LP</span>
            <span className="mx-1.5 text-grey-3">|</span>
            {t("{w}W {l}L", { w: queue.wins, l: queue.losses })}
            <span className="mx-1.5 text-grey-3">|</span>
            {winRate(queue.wins, queue.losses)}
          </div>
        )}
        {!ranked && queue && (queue.wins > 0 || queue.losses > 0) && (
          <div className="mt-1 text-[12px] text-grey-faint">{t("{w}W {l}L this season", { w: queue.wins, l: queue.losses })}</div>
        )}
      </div>
    </div>
  );
}

// Status messages produced by the Rust connection manager.
const BACKEND_MESSAGES = [
  tk("The client is not running"),
  tk("Client found, waiting for lockfile…"),
  tk("Client is starting…"),
  tk("Client closed"),
  tk("Searching for the client…"),
  tk("Running outside Tauri (browser preview)"),
];
export const backendMessage = (m: string | null | undefined) => (m ? (BACKEND_MESSAGES.includes(m) ? t(m) : m) : null);

/** Shown in place of a module when the League client isn't reachable. */
export function RequiresClient({ children, fallbackHeader }: { children: React.ReactNode; fallbackHeader?: React.ReactNode }) {
  const status = useConnection((s) => s.status);
  if (status.state === "connected") return <>{children}</>;
  return (
    <>
      {/* A page's own header (Profile Studio) comes first. */}
      {fallbackHeader}
      <ClientWelcome />
    </>
  );
}

/**
 * What every page that needs the client shows while it is closed: one centred
 * welcome with the Hexcore mark, what is going on, Open the client / Retry, and
 * the saved accounts that can sign in straight away. It fades and rises in.
 */
export function ClientWelcome() {
  const status = useConnection((s) => s.status);
  const connecting = status.state === "connecting";
  // A quick sign-in started from the tiles: the Accounts dialog works on it.
  const signingIn = useAccountLogin((s) => !!(s.busyId || s.pending));
  const rise = useTransition(DURATION.size);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={rise}
      className="flex min-h-[calc(100vh-230px)] flex-col items-center justify-center gap-[18px] py-[40px] text-center"
    >
      <div className="relative">
        <span aria-hidden className="absolute inset-[-18px] rounded-full bg-[radial-gradient(circle,rgba(58,168,255,0.18),transparent_70%)]" />
        <span className={connecting ? "block animate-pulse" : "block"}>
          <AppLogo size={64} />
        </span>
      </div>
      <div className="flex flex-col items-center gap-[6px]">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.08em] text-gold-1">
          {connecting ? t("Connecting to the client") : t("The client is closed")}
        </h2>
        <p className="max-w-[440px] text-[13px] leading-[19px] text-grey-muted">
          {backendMessage(status.message) ??
            (connecting
              ? t("Hexcore found the client and is connecting to it.")
              : t("Start the client and sign in. Hexcore finds it by itself and connects through the client's local API."))}
        </p>
      </div>
      {connecting || signingIn ? (
        <div className="flex flex-col items-center gap-[10px]">
          <Spinner size={22} />
          {signingIn && !connecting && <span className="text-[12px] text-grey-muted">{t("Signing in and starting the client…")}</span>}
        </div>
      ) : (
        // Signing in (and so starting the client) happens in the Accounts dialog. No Retry:
        // Hexcore finds the client by itself.
        <button className="lol-btn" onClick={() => openAccounts()}>
          <LogIn size={14} /> {t("Sign in")}
        </button>
      )}
      {!connecting && !signingIn && <QuickSignInTiles />}
    </motion.div>
  );
}

const QUEUES: Record<number, string> = {
  400: tk("Normal Draft"),
  420: tk("Ranked Solo/Duo"),
  430: tk("Normal Blind"),
  440: tk("Ranked Flex"),
  450: tk("ARAM"),
  480: tk("Swiftplay"),
  490: tk("Quickplay"),
  700: tk("Clash"),
  900: tk("ARURF"),
  1700: tk("Arena"),
  1900: tk("URF"),
  2400: tk("ARAM: Mayhem"),
};

// Fallback by game mode when the queue id isn't known (custom games have queue 0).
const MODES: Record<string, string> = {
  PRACTICETOOL: tk("Practice Tool"),
  CLASSIC: tk("Custom Game"),
  ARAM: tk("ARAM"),
  TUTORIAL: tk("Tutorial"),
};

/**
 * A queue's name without game data: known ids, then the mode. Never the raw
 * mode code ("KIWI", "CHERRY"): an unknown one is just "Game".
 */
export const queueName = (id: number, gameMode: string) =>
  QUEUES[id] ? t(QUEUES[id]!) : MODES[gameMode] ? t(MODES[gameMode]!) : t("Game");

/**
 * Queue names as the client shows them: our short names for the common
 * queues, else the client's own queue list in the app's language
 * (queues.json: "ARAM: Şamata" for queue 3270 instead of the mode code KIWI).
 */
export function useQueueName(): (id: number, gameMode: string, gameType?: string) => string {
  const names = useQueueNames();
  const base = (id: number, gameMode: string) => {
    if (QUEUES[id]) return t(QUEUES[id]!);
    const q = names?.get(id);
    const fromData = q?.description || q?.name;
    // Queue 0 is "Custom" in the list; the mode says more there.
    if (fromData && id !== 0) return fromData;
    return queueName(id, gameMode);
  };
  // A custom lobby keeps the queue id of its mode (3270 "ARAM: Mayhem"), so
  // the match's game type marks it: "ARAM: Mayhem (Custom)".
  return (id, gameMode, gameType) => {
    const name = base(id, gameMode);
    return gameType === "CUSTOM_GAME" && name !== t("Custom Game") ? t("{queue} (Custom)", { queue: name }) : name;
  };
}
