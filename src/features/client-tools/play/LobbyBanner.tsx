// A party member's banner in the lobby: its art, crest, and how it comes and goes.
import { ArtBack } from "@/components/ArtBack";
import { useEffect, useRef, useState } from "react";
import { Crown, UserMinus, UserPlus } from "lucide-react";
import { CREST_ICON_SHARE, RankedCrest } from "@/components/league";
import { GameImage, shownImages, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl, lcuAssetUrl, levelFrameUrl, profileIconUrl } from "@/lib/assets";
import { errorMessage, isRanked } from "@/lib/format";
import { useChallengeTexts, useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { LobbyMember, RankedStats } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { QuickPicks } from "@/features/client-tools/QuickPlaySlots";
import { useMemberHover, type MemberMenu } from "@/features/client-tools/lobbyParts";
import { t } from "@/i18n";
import { AnimatePresence, motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { PARTIES } from "@/features/client-tools/play/queueInfo";
import { POSITION_LABEL } from "@/features/client-tools/play/queueInfo";
import { STATIC_VIDEOS } from "@/features/client-tools/play/FindMatchButton";

/** The banner of a player who chose none. */
const PLAIN_BANNER = lcuAssetUrl("/lol-game-data/assets/ASSETS/Regalia/BannerSkins/default.png")!;
/** The round slot behind a challenge token. */
const TOKEN_RING = challengeArtUrl("challenges-shared/icon_background.png");
/** The ring of a player with neither a rank nor a level frame to show. */
const PLAIN_RING = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/eog-solid-ring.png";
type CrestLook = { kind: "ranked"; tier: string; division?: string } | { kind: "prestige"; level: number } | null;
interface MemberLook {
  crest: CrestLook;
  /** Their challenge level's crystal, under the crest. */
  crystal: string | null;
  title: string;
  tokens: { name: string; icon: string | null }[];
  /** The banner skin's picture (the client's plain banner is one too). */
  banner: string;
}
interface RegaliaEntry {
  id: string;
  idSecondary: string;
  assetPath: string;
  regaliaType: string;
}
/**
 * How a member looks on their banner, as the client draws it: in a ranked lobby the crest is
 * that queue's rank, elsewhere the crest the player chose (their best rank or the level frame);
 * the title and three tokens they show; and their banner skin (challenge summary's bannerId:
 * 1 plain, 2 last season's rank, 3 and up an event's).
 */
export function useMemberLook(member: LobbyMember, rankQueue: string | null): MemberLook {
  const human = !member.isBot && member.summonerId > 0;
  const { data: regalia } = useLcuQuery<{
    crestType?: string;
    highestRankedEntry?: { tier?: string; division?: string } | null;
    lastSeasonHighestRank?: string;
    summonerLevel?: number;
  }>(human ? `/lol-regalia/v2/summoners/${member.summonerId}/regalia` : null, {
    retry: false,
    keep: true,
    // Followed live: right after sign-in the client reports the default crest for a moment.
    refetchOn: [`/lol-regalia/v2/summoners/${member.summonerId}/regalia`],
  });
  const { data: summary } = useLcuQuery<{
    bannerId?: string;
    prestigeCrestBorderLevel?: number;
    overallChallengeLevel?: string;
    title?: { itemId: number; name?: string };
    topChallenges?: { id?: number; name?: string; currentLevel?: string; levelToIconPath?: Record<string, string> }[];
  }>(human && member.puuid ? `/lol-challenges/v1/summary-player-data/player/${member.puuid}` : null, { retry: false, keep: true });
  const { data: ranked } = useLcuQuery<RankedStats>(human && rankQueue && member.puuid ? `/lol-ranked/v1/ranked-stats/${member.puuid}` : null, { retry: false, keep: true });
  const { data: entries } = useGameData<RegaliaEntry[]>("regalia.json");
  const texts = useChallengeTexts();

  let crest: CrestLook = null;
  if (rankQueue) {
    const q = ranked?.queues?.find((x) => x.queueType === rankQueue);
    if (q && isRanked(q.tier)) crest = { kind: "ranked", tier: q.tier, division: q.division };
  } else if (regalia?.crestType === "ranked" && isRanked(regalia.highestRankedEntry?.tier)) {
    crest = { kind: "ranked", tier: regalia.highestRankedEntry!.tier!, division: regalia.highestRankedEntry!.division };
  } else if (regalia?.crestType === "prestige") {
    crest = { kind: "prestige", level: summary?.prestigeCrestBorderLevel || regalia.summonerLevel || member.summonerLevel || 1 };
  }

  const bannerId = summary?.bannerId || "1";
  const skins = (entries ?? []).filter((r) => r.regaliaType === "kBanner" && r.id === bannerId);
  const last = regalia?.lastSeasonHighestRank;
  const skin = bannerId === "2" ? skins.find((r) => r.idSecondary === (last && last !== "NONE" ? last : "UNRANKED")) : skins[0];

  const titleId = summary?.title?.itemId;
  const level = summary?.overallChallengeLevel;
  return {
    crest,
    crystal: level && level !== "NONE" ? challengeArtUrl(`challenges-shared/crystal_${level.toLowerCase()}.png`) : null,
    title: titleId !== undefined && titleId !== -1 ? texts.title(titleId) || summary?.title?.name || "" : "",
    tokens: (summary?.topChallenges ?? []).slice(0, 3).map((c) => ({
      name: (c.id && texts.challenge(c.id)?.name) || c.name || "",
      icon: c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null,
    })),
    banner: (skin && lcuAssetUrl(skin.assetPath)) || PLAIN_BANNER,
  };
}
/**
 * The member's icon in their crest, the client's sizes (lol-regalia-parties-v2): a 100px box on
 * your own banner, 88px on the others; the icon fills 78 % of it, and a level frame is twice the
 * box, 49 % out to the left and 43 % above.
 */
function MemberCrest({ iconId, crest, box, still, unfold }: { iconId: number; crest: CrestLook; box: number; still?: boolean; unfold?: "wait" | "play" }) {
  const icon = <GameImage src={profileIconUrl(iconId)} alt={t("Summoner icon")} className="h-full w-full rounded-full bg-hex-black" />;
  if (crest?.kind === "ranked")
    return (
      <RankedCrest box={box} tier={crest.tier} division={crest.division} still={still} unfold={unfold}>
        {icon}
      </RankedCrest>
    );
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: box, height: box }}>
      <div style={{ width: box * CREST_ICON_SHARE, height: box * CREST_ICON_SHARE }}>{icon}</div>
      {/* Not on a banner that is only coming: what its player shows may not be known yet. */}
      {!crest && unfold !== "wait" && <img src={PLAIN_RING} alt="" draggable={false} className="pointer-events-none absolute left-[2.5%] top-[2.5%] h-[95%] w-[95%]" />}
      {crest?.kind === "prestige" && (
        <img
          src={levelFrameUrl(crest.level)}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ width: box * 2, height: box * 2, left: box * -0.49, top: box * -0.43 }}
        />
      )}
    </div>
  );
}
/**
 * The client's banner geometry (lol-regalia-parties-v2 and lol-parties' v2-banner), with its 592px
 * banner box starting 82px above this page. The art is 580x1480: drawn 148 % of the 196px column
 * on your own banner, 132 % on the others, its tip 1399px down the art.
 */
const BANNER_LAYOUT = {
  local: { height: 511, art: { width: 290, top: -189 }, crest: { box: 100, top: 158 }, name: 288, title: 312, tokens: { top: 346, ring: 46, icon: 40 }, positions: 442 },
  other: { height: 489, art: { width: 259, top: -135 }, crest: { box: 88, top: 162 }, name: 273, title: 297, tokens: { top: 331, ring: 38, icon: 32 }, positions: 405 },
} as const;
/** The banner behind a member: their banner skin, or the client's plain one. */
function BannerBack({ art, layout }: { art: string; layout: { width: number; top: number } }) {
  const [loaded, setLoaded] = useState(() => shownImages.has(art));
  return (
    <img
      src={art}
      alt=""
      draggable={false}
      onLoad={() => {
        shownImages.add(art);
        setLoaded(true);
      }}
      className={`pointer-events-none absolute left-1/2 max-w-none -translate-x-1/2 transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
      style={{ width: layout.width, height: (layout.width * 1480) / 580, top: layout.top }}
    />
  );
}
/**
 * The challenge crystal hanging from a crest, 58px under its middle: 70 % of the box on your own
 * banner; on the others 67 % and 11px higher (the client's medium crest).
 */
function CrestCrystal({ src, box, local }: { src: string; box: number; local: boolean }) {
  const size = box * (local ? 0.7 : 0.67);
  const edge = (box - size) / 2;
  return (
    <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ width: size, height: size, left: local ? edge + 1 : edge, top: edge + (local ? 58 : 47) }} />
  );
}
/** The client's light over a banner whose player joins, or comes back from the last game. */
const RETURN_VIDEO = "challenges/lobby-banner-intro.webm";
const RETURN_CREST_VIDEO = "lobby-crystal-intro-member.webm";
/**
 * True while the banner's light falls after its player came back to the lobby. A timer, not the
 * video's end: a video that can't load must not leave it on.
 */
function useReturned(away: boolean): boolean {
  const before = useRef(away);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const back = before.current && !away;
    before.current = away;
    setReturned(back);
    if (!back) return;
    const id = window.setTimeout(() => setReturned(false), LIGHT_MS);
    return () => window.clearTimeout(id);
  }, [away]);
  return returned;
}
/** How long the light falls, and when a crest's wings unfold: on the others the light on the crest is over first. */
const LIGHT_MS = 1300;
const WINGS_MS = { local: 400, other: 1300 };
/**
 * A member who has just joined, or a party just opened (`arriving` as the banner appears): the light
 * falls, then the wings unfold, as in the client. `unfold` is undefined for a banner that was there.
 */
function useArrival(arriving: boolean, local: boolean): { light: boolean; unfold?: "wait" | "play" } {
  const [arrival] = useState(arriving);
  const [light, setLight] = useState(arriving);
  const [unfold, setUnfold] = useState<"wait" | "play">("wait");
  useEffect(() => {
    if (!arrival) return;
    const ids = [window.setTimeout(() => setLight(false), LIGHT_MS), window.setTimeout(() => setUnfold("play"), local ? WINGS_MS.local : WINGS_MS.other)];
    return () => ids.forEach((id) => window.clearTimeout(id));
    // Whose banner it is doesn't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival]);
  return { light, unfold: arrival ? unfold : undefined };
}
/** A party member's banner: crest (their rank or chosen crest), name with the leader's crown, title, tokens, positions. */
export function LobbyBanner({
  member,
  name,
  local,
  canManage,
  showPositions,
  oneRole,
  rankQueue,
  rankedLobby,
  quickPlay,
  arriving,
  onOpenPicks,
  menu,
}: {
  member: LobbyMember;
  name?: string;
  local: boolean;
  canManage: boolean;
  showPositions: boolean;
  /** Only their first position counts (`hidesSecond`). */
  oneRole: boolean;
  rankQueue: string;
  rankedLobby: boolean;
  /** Swiftplay: the member's two picks go under the banner. */
  quickPlay: boolean;
  /** Read as the banner appears: the player has just joined, not merely come into view. */
  arriving: boolean;
  /** The local player's picks open the picker. */
  onOpenPicks?: (index: 0 | 1) => void;
  menu: MemberMenu;
}) {
  const box = useRef<HTMLDivElement>(null);
  const hover = useMemberHover(member, box);
  const look = useMemberLook(member, rankedLobby ? rankQueue : null);
  const [busyAction, setBusyAction] = useState(false);
  async function act(path: string, failTitle: string) {
    setBusyAction(true);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${member.summonerId}/${path}`);
    } catch (e) {
      notify.error(failTitle, errorMessage(e));
    } finally {
      setBusyAction(false);
    }
  }
  const positions = [member.firstPositionPreference, oneRole ? "" : member.secondPositionPreference].filter((p) => p && p !== "UNSELECTED");
  const at = BANNER_LAYOUT[local ? "local" : "other"];
  const reduceMotion = useReduceMotion();
  // Not back from the last game yet: as in the client no banner and a dim crest, until they return.
  const away = !!member.showGhostedBanner;
  const returned = useReturned(away) && !reduceMotion;
  const arrival = useArrival(arriving && !away && !reduceMotion, local);
  const light = returned || arrival.light;
  // Swiftplay lifts everything 25px to make room for the two picks.
  const up = quickPlay ? 25 : 0;
  return (
    <div
      className="group relative"
      style={{ height: at.height }}
      onContextMenu={(e) => {
        hover.close();
        menu.open(e, member);
      }}
    >
      {/* The banner itself comes 0.2 s into the light. */}
      <motion.div initial={arrival.light ? { opacity: 0 } : false} animate={{ opacity: away ? 0 : 1 }} transition={{ duration: 0.3, ease: EASE, delay: light ? 0.2 : 0 }} className="absolute inset-0">
        <BannerBack key={look.banner} art={look.banner} layout={at.art} />
      </motion.div>
      <AnimatePresence initial={false}>
        {light && (
          <motion.video
            key="light"
            src={`${STATIC_VIDEOS}/${RETURN_VIDEO}`}
            autoPlay
            muted
            playsInline
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute left-1/2 top-[-142px] z-[1] w-[316px] max-w-none"
            style={{ x: "-50%" }}
          />
        )}
      </AnimatePresence>
      {!local && canManage && (
        <div className="absolute inset-x-0 top-[62px] z-10 flex justify-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act(member.allowedInviteOthers ? "revoke-invite" : "grant-invite", t("Could not update invite permission"))}
            title={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-label={member.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")}
            aria-pressed={member.allowedInviteOthers}
            className={`flex h-[26px] w-[26px] items-center justify-center border transition-colors disabled:opacity-40 ${
              member.allowedInviteOthers ? "border-gold-3/80 bg-gold-6/40 text-gold-1 hover:border-gold-2" : "border-hex-line bg-hex-black/80 text-grey-2 hover:border-gold-3 hover:text-gold-1"
            }`}
          >
            <UserPlus size={12} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act("promote", t("Could not transfer leadership"))}
            title={t("Transfer leadership")}
            aria-label={t("Transfer leadership")}
            className="flex h-[26px] w-[26px] items-center justify-center border border-hex-line bg-hex-black/80 text-grey-2 transition-colors hover:border-gold-3 hover:text-gold-1 disabled:opacity-40"
          >
            <Crown size={12} />
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void act("kick", t("Could not remove player"))}
            title={t("Kick player")}
            aria-label={t("Kick player")}
            className="flex h-[26px] w-[26px] items-center justify-center border border-hex-line bg-hex-black/80 text-grey-2 transition-colors hover:border-loss hover:text-loss disabled:opacity-40"
          >
            {busyAction ? <Spinner size={10} /> : <UserMinus size={12} />}
          </button>
        </div>
      )}
      {/* The player's card opens from their crest and name, not from the whole banner. */}
      <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: at.crest.top - up }}>
        <div ref={box} onMouseEnter={hover.onMouseEnter} onMouseLeave={hover.onMouseLeave} className="pointer-events-auto relative" style={{ width: at.crest.box, height: at.crest.box }}>
          <motion.div initial={false} animate={{ opacity: away ? 0.5 : 1 }} transition={{ duration: 0.3, ease: EASE }} className="absolute inset-0">
            <MemberCrest iconId={member.summonerIconId} crest={look.crest} box={at.crest.box} still={away || returned} unfold={arrival.unfold} />
            {look.crystal && <CrestCrystal src={look.crystal} box={at.crest.box} local={local} />}
          </motion.div>
          {(returned || (arrival.light && !local)) && (
            <video src={`${STATIC_VIDEOS}/${RETURN_CREST_VIDEO}`} autoPlay muted playsInline className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 mix-blend-screen" />
          )}
        </div>
      </div>
      <div onMouseEnter={hover.onMouseEnter} onMouseLeave={hover.onMouseLeave} className="absolute inset-x-[18px] flex h-[20px] items-center justify-center gap-[5px]" style={{ top: at.name - up }}>
        {member.isLeader && <img src={`${PARTIES}/icon-crown.png`} alt={t("Party leader")} draggable={false} className="h-[16px] w-[16px] shrink-0" />}
        <span className="truncate font-display text-[16px] font-bold leading-[18px] tracking-[0.025em] text-gold-1">{member.isBot ? t("Bot player") : (name ?? "…")}</span>
      </div>
      {/* Under the name the player's title, then their three challenge tokens (empty rings when unset). */}
      <div className="absolute inset-x-[10px] truncate text-center text-[14px] leading-[24px] tracking-[0.025em] text-grey-1" style={{ top: at.title - up }}>
        {look.title}
      </div>
      {away && !local && (
        <div role="img" aria-label={t("Not back in the lobby yet")} title={t("Not back in the lobby yet")} className="absolute inset-x-0 flex justify-center gap-[5px]" style={{ top: 320 - up }}>
          {[0, 1, 2].map((i) => (
            <span key={i} className="lobby-wait-dot h-[4px] w-[4px] rounded-[2px] bg-gold-1" style={{ animationDelay: `${(i - 2) * 0.1}s` }} />
          ))}
        </div>
      )}
      {!member.isBot && (
        <div className={`absolute inset-x-0 flex justify-center gap-[4px] transition-opacity duration-300 ${away ? "pointer-events-none opacity-0" : ""}`} style={{ top: at.tokens.top - up }}>
          {[0, 1, 2].map((i) => {
            const tok = look.tokens[i];
            return (
              <span
                key={i}
                title={tok?.name}
                className="relative isolate flex items-center justify-center"
                style={{ width: at.tokens.ring, height: at.tokens.ring }}
              >
                <ArtBack src={TOKEN_RING} className="bg-contain" />
                {tok?.icon && (
                  <span style={{ width: at.tokens.icon, height: at.tokens.icon }}>
                    <GameImage src={tok.icon} alt={tok.name} className="h-full w-full object-contain" />
                  </span>
                )}
              </span>
            );
          })}
        </div>
      )}
      {quickPlay && !member.isBot && (
        <div className="absolute inset-x-0 top-[376px] z-10">
          <QuickPicks member={member} onOpen={local ? onOpenPicks : undefined} />
        </div>
      )}
      {showPositions && positions.length > 0 && (
        <div className={`absolute inset-x-0 flex justify-center gap-[14px] transition-opacity duration-300 ${away ? "pointer-events-none opacity-0" : ""}`} style={{ top: at.positions }}>
          {positions.map((p, i) => (
            <span key={p} title={t(POSITION_LABEL[p] ?? p)} className="flex">
              <img src={`${PARTIES}/icon-position-banner-${i ? "secondary" : "primary"}-${p.toLowerCase()}.png`} alt="" draggable={false} className="h-[24px] w-[24px]" />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
/**
 * An open place, as the client's banner-placeholder draws it: its invite button, or while searching
 * an empty banner (a looping video; its still picture with Reduce motion). Someone invited gets no
 * banner: the client's code means to draw one too, but in its lobby none ever shows.
 */
export function EmptyBanner({ searching, canInvite, onInvite }: { searching: boolean; canInvite: boolean; onInvite: () => void }) {
  const reduceMotion = useReduceMotion();
  return (
    <div className="relative" style={{ height: BANNER_LAYOUT.other.height }}>
      <AnimatePresence initial={false}>
        {searching ? (
          <motion.span key="banner" className="pointer-events-none absolute inset-x-0 top-[-82px] h-[592px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {reduceMotion ? (
              <span className="block h-full w-full bg-contain bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/invited-banner.png)`, backgroundPositionY: -1 }} />
            ) : (
              <video src={`${PARTIES}/parties-v2/invited-banner.webm`} autoPlay muted loop playsInline className="h-full w-full" />
            )}
          </motion.span>
        ) : (
          <motion.button
            key="plus"
            type="button"
            onClick={onInvite}
            disabled={!canInvite}
            title={t("Invite friends")}
            aria-label={t("Invite friends")}
            className="group absolute left-[58px] top-[174px] h-[80px] w-[80px] rounded-full disabled:pointer-events-none disabled:opacity-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            <img src={`${PARTIES}/banner-invite.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
            <img src={`${PARTIES}/banner-invite-hover.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-active:opacity-0" />
            <img src={`${PARTIES}/banner-invite-click.png`} alt="" draggable={false} className="absolute inset-0 h-full w-full opacity-0 group-active:opacity-100" />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
