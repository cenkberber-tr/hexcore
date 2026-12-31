// Pieces both lobbies (party and custom) and the game select share: a member's right-click menu
// and hover card, the notes over Find Match, a penalty's clock, which modes are locked, and what
// a mode gives. The words and rules are in lib/lobbyRules.
import { lcuAssetUrl } from "@/lib/assets";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, Clock, Crown, MicOff, ShieldCheck, Shuffle, TriangleAlert, UserMinus, UserPlus, UserRound, UsersRound } from "lucide-react";
import { analyseItem } from "@/components/PlayerMenu";
import { ContextMenu, type MenuAt, type MenuItem } from "@/components/ContextMenu";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, useTransition } from "@/components/motion";
import { ConfirmDialog } from "@/components/ui";
import { useSummoners, useSummonersByPuuid } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import { openProfile } from "@/lib/openProfile";
import type { Eligibility } from "@/lib/lobbyRules";
import type { Friend, Lobby, LobbyInvitation, LobbyMember } from "@/lib/types";
import { useQuickActions } from "@/features/postgame/PlayerActions";
import { usePlayerHover } from "@/shell/PlayerHover";
import { CARD_W, type CardPlayer } from "@/shell/PlayerHoverCard";
import { useConnection, useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/* A member's menu */

/** The client's menu on a lobby member. Put `open` on onContextMenu and render `node` once. */
export function useMemberMenu(lobby: Lobby) {
  const [at, setAt] = useState<MenuAt | null>(null);
  const [blocking, setBlocking] = useState<{ puuid: string; summonerId: number; name: string; tag: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const names = useSummoners(lobby.members.map((m) => m.summonerId));
  const quick = useQuickActions();
  const me = lobby.localMember;

  const act = async (m: LobbyMember, path: string, failed: string) => {
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${m.summonerId}/${path}`);
    } catch (e) {
      notify.error(failed, errorMessage(e));
    }
  };

  function open(e: MouseEvent, m: LobbyMember) {
    if (m.isBot || m.summonerId <= 0) return;
    e.preventDefault();
    const who = names.get(m.summonerId);
    const local = m.summonerId === me.summonerId;
    const p = { puuid: m.puuid, summonerId: m.summonerId, name: who?.gameName ?? "", tag: who?.tagLine ?? "", local };
    const items: MenuItem[] = [
      {
        key: "profile",
        label: t("View Profile"),
        icon: <UserRound size={15} />,
        disabled: !p.puuid,
        onPick: () => void openProfile(local ? undefined : { puuid: p.puuid, riotId: `${p.name}#${p.tag}` }),
      },
      analyseItem({ gameName: p.name, tagLine: p.tag, puuid: p.puuid }),
    ];
    if (!local) {
      items.push({ key: "add", label: t("Add Friend"), icon: <UserPlus size={15} />, disabled: !quick.canAdd(p), onPick: () => quick.add(p) });
      if (me.isLeader)
        items.push(
          { key: "promote", label: t("Promote to party owner"), icon: <Crown size={15} />, onPick: () => void act(m, "promote", t("Could not transfer leadership")) },
          {
            key: "invite",
            label: m.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission"),
            icon: <UsersRound size={15} />,
            onPick: () => void act(m, m.allowedInviteOthers ? "revoke-invite" : "grant-invite", t("Could not update invite permission")),
          },
          { key: "kick", label: t("Kick player"), icon: <UserMinus size={15} />, danger: true, onPick: () => void act(m, "kick", t("Could not remove player")) },
        );
      items.push({ key: "block", label: t("Block"), icon: <Ban size={15} />, danger: true, disabled: !p.name, onPick: () => setBlocking(p) });
    }
    setAt({ x: e.clientX, y: e.clientY, title: p.name || undefined, items });
  }

  async function block() {
    if (!blocking) return;
    setBusy(true);
    try {
      await lcu.post("/lol-chat/v1/blocked-players", { puuid: blocking.puuid, summonerId: blocking.summonerId, gameName: blocking.name, gameTag: blocking.tag });
      notify.success(t("Player blocked"), `${blocking.name}#${blocking.tag}`);
      setBlocking(null);
    } catch (e) {
      notify.error(t("Could not block the player"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  // The name stays in the dialog while it fades out.
  const last = useRef("");
  if (blocking) last.current = `${blocking.name}#${blocking.tag}`;
  const node = (
    <>
      <ContextMenu at={at} onClose={() => setAt(null)} />
      <ConfirmDialog open={!!blocking} title={t("Block {name}?", { name: last.current })} name={last.current} confirmLabel={t("Block")} danger busy={busy} onCancel={() => setBlocking(null)} onConfirm={() => void block()}>
        <p className="text-[13px] text-grey-1">{t("They can't message you or invite you.")}</p>
      </ConfirmDialog>
    </>
  );
  return { open, node };
}
export type MemberMenu = ReturnType<typeof useMemberMenu>;

/**
 * Who the party's invitations are for. The client sends them without names, and a waiting one with
 * a summoner id that is nobody's (1), so they go by PUUID.
 */
export function useInvited(invitations: LobbyInvitation[]) {
  const byPuuid = useSummonersByPuuid(invitations.map((i) => i.toPuuid));
  const byId = useSummoners(invitations.map((i) => (i.toPuuid ? 0 : (i.toSummonerId ?? 0))));
  const who = (i: LobbyInvitation) => (i.toPuuid ? byPuuid.get(i.toPuuid) : byId.get(i.toSummonerId ?? 0));
  return {
    nameOf: (i: LobbyInvitation) => i.toSummonerName || who(i)?.gameName || t("Invited player"),
    /** Their real summoner ids, as far as known. */
    ids: new Set(invitations.flatMap((i) => [who(i)?.summonerId ?? i.toSummonerId ?? 0]).filter((id) => id > 0)),
  };
}

/* A member's hover card */

/**
 * The player card on a lobby member: beside `target`, on the side with room. A friend's card
 * shows what they are doing; anyone else is simply here, in the lobby.
 */
export function useMemberHover(member: LobbyMember, target: RefObject<HTMLElement>) {
  const names = useSummoners([member.summonerId]);
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const who = names.get(member.summonerId);
  const friend = friends?.find((f) => f.puuid === member.puuid);
  const card = useMemo<CardPlayer>(
    () => friend ?? { puuid: member.puuid, gameName: who?.gameName ?? "", gameTag: who?.tagLine ?? "", icon: member.summonerIconId, availability: "chat" },
    [friend, member.puuid, member.summonerIconId, who],
  );
  const hover = usePlayerHover(`lobby-${member.puuid}`, card, (h) => {
    const r = target.current?.getBoundingClientRect();
    if (!r) return { right: 0, top: 0, notch: 0 };
    const mid = r.top + r.height / 2;
    const top = Math.round(Math.max(8, Math.min(mid - h / 2, window.innerHeight - h - 8)));
    const flip = r.left < CARD_W + 13;
    return { right: Math.round(flip ? window.innerWidth - r.right - 5 - CARD_W : window.innerWidth - r.left + 5), top, notch: mid - top, flip };
  });
  const able = !member.isBot && !!member.puuid && !!who;
  return able ? { onMouseEnter: hover.onMouseEnter, onMouseLeave: hover.onMouseLeave, close: hover.close } : { onMouseEnter: undefined, onMouseLeave: undefined, close: hover.close };
}

/* Notes over Find Match */

export interface LobbyNote {
  key: string;
  /** Ranked: the client's emblem of the guaranteed role after the words. */
  emblem?: boolean;
  icon: "warn" | "voice" | "shield" | "fill" | "clock";
  title: string;
  /** What the hover says; without it the title says it all. */
  text?: string;
}
const NOTE_ICON: Record<LobbyNote["icon"], ReactNode> = {
  warn: <TriangleAlert size={15} className="text-gold-3" />,
  voice: <MicOff size={15} className="text-gold-3" />,
  shield: <ShieldCheck size={15} className="text-teal-2" />,
  fill: <Shuffle size={15} className="text-gold-3" />,
  clock: <Clock size={15} className="text-gold-3" />,
};

/** A row of the client's 30px pills: the first says its name, the others are round marks to hover. */
export function LobbyNotes({ notes }: { notes: LobbyNote[] }) {
  const fade = useTransition(DURATION.micro);
  return (
    // 400px is the room between the chat box and the invite panel.
    <div className="flex h-[26px] w-[400px] items-center justify-center gap-[6px]">
      <AnimatePresence initial={false} mode="popLayout">
        {notes.map((n, i) => (
          <motion.div key={n.key} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className={`pointer-events-auto ${i === 0 ? "min-w-0" : "shrink-0"}`}>
            <HoverTip
              tip={
                n.text || i > 0 ? (
                  <div className="max-w-[300px] whitespace-pre-line px-[14px] py-[10px]">
                    <div className="font-bold text-gold-1">{n.title}</div>
                    {n.text && <div className="mt-[4px]">{n.text}</div>}
                  </div>
                ) : null
              }
              className={`flex h-[26px] items-center justify-center rounded-full border border-[rgba(161,156,140,.1)] bg-grey-4 text-[12px] leading-[16px] tracking-[0.025em] text-teal-1 ${i === 0 ? "max-w-full px-[8px]" : "w-[26px]"}`}
            >
              {/* The client shows "Autofill Protected" as words alone. */}
              {(i > 0 || n.icon !== "shield") && (
                <span role="img" aria-label={n.title} className={`shrink-0 ${i === 0 ? "mr-[4px]" : ""}`}>
                  {NOTE_ICON[n.icon]}
                </span>
              )}
              {i === 0 && <span className="truncate">{n.title}</span>}
              {i === 0 && n.emblem && <img src={lcuAssetUrl("/lol-game-data/assets/ASSETS/LeagueClient/LolRanked/2026Season1/autofill-valor-icon.svg") ?? ""} alt="" draggable={false} className="h-[17px] w-[24px] shrink-0" />}
            </HoverTip>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Seconds left of `seconds` as last told by the client, counted down here. */
export function useCountdown(seconds: number | undefined): number {
  const [left, setLeft] = useState(Math.max(0, seconds ?? 0));
  useEffect(() => {
    const end = Date.now() + Math.max(0, seconds ?? 0) * 1000;
    const tick = () => setLeft(Math.max(0, (end - Date.now()) / 1000));
    tick();
    if (!seconds || seconds <= 0) return;
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [seconds]);
  return left;
}

/* Game select */

/** Whether you (or your party) can play each queue, asked again whenever the client says it changed. */
export function useEligibility(party: boolean, active: boolean): Map<number, Eligibility> {
  const [map, setMap] = useState<Map<number, Eligibility>>(new Map());
  const connected = useIsConnected();
  useEffect(() => {
    if (!active || !connected) return;
    let alive = true;
    let timer: number | undefined;
    if (isTauri()) void subscribe(["/lol-lobby/v2/eligibility"]).catch(() => undefined);
    const load = () =>
      void lcu
        .post<Eligibility[]>(`/lol-lobby/v2/eligibility/${party ? "party" : "self"}`)
        // Without an answer nothing is locked: the client refuses on its own what can't be played.
        .then((list) => alive && setMap(new Map((Array.isArray(list) ? list : []).map((e) => [e.queueId, e]))))
        .catch(() => undefined);
    load();
    const off = useConnection.getState().addListener((e) => {
      if (!e.uri.startsWith("/lol-lobby/v2/eligibility")) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 300);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      off();
    };
  }, [party, active, connected]);
  return map;
}

const REWARD_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default";

/** What a queue gives, as the client's three marks: XP, champion mastery, Eternals. Those it doesn't give are dimmed. */
export function ModeRewards({ queueId, rewards, large = false }: { /** The custom lobby's size. */ large?: boolean; queueId: number; rewards: { isXpEnabled?: boolean; isChampionPointsEnabled?: boolean } | undefined }) {
  const { data: eternals } = useLcuQuery<number[]>("/lol-statstones/v1/statstones-enabled-queue-ids", { retry: false, keep: true });
  if (!rewards) return null;
  const list = [
    { key: "xp", art: "icon-xp", label: t("XP"), on: !!rewards.isXpEnabled },
    { key: "mastery", art: "icon-lcm-mastery", label: t("Champion mastery"), on: !!rewards.isChampionPointsEnabled },
    { key: "eternals", art: "icon-eternals", label: t("Eternals"), on: Array.isArray(eternals) && eternals.includes(queueId) },
  ];
  return (
    <span className={`inline-flex shrink-0 items-center ${large ? "gap-[12px]" : "gap-[2px]"}`}>
      {list.map((r) => {
        const label = r.on ? t("Gives: {what}", { what: r.label }) : t("Doesn't give: {what}", { what: r.label });
        return <img key={r.key} src={`${REWARD_ART}/${r.art}${r.on ? "" : "-disabled"}.png`} alt={label} title={label} draggable={false} className={`object-contain ${large ? "h-[23px] w-[23px]" : `h-[16px] w-[16px] ${r.on ? "" : "opacity-40"}`}`} />;
      })}
    </span>
  );
}
