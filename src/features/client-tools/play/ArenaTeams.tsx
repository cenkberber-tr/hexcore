// The client's Arena lobby (rcp-fe-lol-parties, multiteam-lobby): the season journey's card, then a
// box per team, wrapping in rows of three with the last row centred. A filled place shows the
// player (icon, the leader's crown, name, title); an open one the "+" to invite and, on the right,
// the swap that moves you there (subteamData).
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { t } from "@/i18n";
import { GameImage, Spinner } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { profileIconUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { Lobby, LobbyMember } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useMemberHover, type MemberMenu } from "../lobbyParts";
import { ArenaJourneyCard } from "./ArenaJourney";
import { useMemberLook } from "./LobbyBanner";
import { PARTIES } from "./queueInfo";

const RING = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/eog-solid-ring.png";
const SWAP = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default/images/summoner/up-down.svg";

/** Players per team and teams per lobby (3x6 is 18 players in threes, the duo Arena 16 in twos). */
function arenaShape(lobby: Lobby) {
  const total = Math.max(lobby.gameConfig.maxLobbySize, lobby.members.length);
  const perTeam = total % 3 === 0 ? 3 : 2;
  return { perTeam, teams: Math.ceil(total / perTeam) };
}

/** The client's round button on a place: a bronze ring around a dark face, its sign cut from a mask. */
function RoundSign({ label, art, size, busy, disabled, onClick, className }: { label: string; art: string; size: 40 | 30; busy?: boolean; disabled: boolean; onClick: () => void; className: string }) {
  const sign = size === 40 ? 36 : 28;
  const mask = `url(${art}) center / 70% 70% no-repeat`;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`group/sign absolute z-10 rounded-full border border-hex-black/90 bg-gradient-to-b from-gold-4 to-gold-5 transition-opacity hover:from-gold-2 hover:to-gold-4 disabled:pointer-events-none disabled:opacity-40 ${className}`}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="absolute inset-[2px] rounded-full border border-hex-black/50 bg-grey-4 transition-[filter] duration-100 group-hover/sign:brightness-110" />
      {busy ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={11} />
        </span>
      ) : (
        <span aria-hidden className="absolute left-1/2 top-1/2 bg-gold-soft group-hover/sign:bg-gold-1" style={{ width: sign, height: sign, marginLeft: -sign / 2, marginTop: -sign / 2, WebkitMask: mask, mask }} />
      )}
    </button>
  );
}

export function ArenaTeams({ lobby, nameOf, searching, onInvite, menu }: { lobby: Lobby; nameOf: (m: LobbyMember) => string | undefined; searching: boolean; onInvite: () => void; menu: MemberMenu }) {
  const { perTeam, teams } = arenaShape(lobby);
  const [moving, setMoving] = useState<string | null>(null);
  const at = (team: number, place: number) => lobby.members.find((m) => m.subteamIndex === team && m.intraSubteamPosition === place);
  async function moveTo(team: number, place: number) {
    const key = `${team}:${place}`;
    setMoving(key);
    try {
      await lcu.put("/lol-lobby/v2/lobby/subteamData", { subteamIndex: team, intraSubteamPosition: place });
    } catch (e) {
      notify.error(t("Could not change your team"), errorMessage(e));
    } finally {
      setMoving(null);
    }
  }
  return (
    // Its own scroll box between the header and the footer; the boxes fade in one by one.
    <div className="absolute left-[32px] top-[69px] h-[462px] w-[991px] overflow-y-auto [overflow-x:clip] [scrollbar-gutter:stable]">
      <div className="flex flex-wrap items-start justify-center gap-[24px] pb-[8px] pt-[1px]">
        <ArenaJourneyCard />
        {Array.from({ length: teams }, (_, i) => i + 1).map((team, i) => {
          const empty = !lobby.members.some((m) => m.subteamIndex === team);
          return (
            <motion.div
              key={team}
              initial={{ opacity: 0 }}
              animate={{ opacity: searching && empty ? 0.5 : 1 }}
              transition={{ duration: 0.3, ease: EASE, delay: i * 0.04 }}
              className={`relative w-[306px] border-[3px] border-gold-4 bg-[rgba(16,21,32,.85)] ${searching ? "" : "hover:[border-image:linear-gradient(rgb(var(--gold-1)),rgb(var(--gold-3)))_1]"}`}
            >
              {/* The frame's dark edges, outside and in. */}
              <span aria-hidden className="pointer-events-none absolute -inset-[3px] border border-black/50" />
              <span aria-hidden className="pointer-events-none absolute -inset-px border border-black/50" />
              {Array.from({ length: perTeam }, (_, j) => j + 1).map((place) => {
                const m = at(team, place);
                return (
                  <div key={place}>
                    {place > 1 && <span aria-hidden className="block h-[2px] bg-gradient-to-r from-transparent via-grey-3 to-transparent" />}
                    <div className="group/place relative h-[62px] overflow-hidden">
                    <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgb(var(--gold-2)/0)_25%,rgb(var(--gold-2)/.2))] opacity-0 transition-opacity duration-150 group-hover/place:opacity-100" />
                    {m ? (
                      <ArenaMember member={m} name={nameOf(m)} local={m.summonerId === lobby.localMember.summonerId} menu={menu} />
                    ) : (
                      <>
                        <RoundSign label={t("Invite friends")} art={`${PARTIES}/icon-add.png`} size={40} disabled={searching || !lobby.localMember.allowedInviteOthers} onClick={onInvite} className="left-[130px] top-[11px]" />
                        <RoundSign label={t("Move here")} art={SWAP} size={30} busy={moving === `${team}:${place}`} disabled={searching || moving !== null} onClick={() => void moveTo(team, place)} className="left-[255px] top-[16px]" />
                      </>
                    )}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/** A filled place: icon, the leader's crown, the name (gold and lit for you), the title under it. */
function ArenaMember({ member, name, local, menu }: { member: LobbyMember; name?: string; local: boolean; menu: MemberMenu }) {
  const box = useRef<HTMLDivElement>(null);
  const hover = useMemberHover(member, box);
  const look = useMemberLook(member, null);
  const reduceMotion = useReduceMotion();
  return (
    // Moving to another place slides the row there.
    <motion.div
      ref={box}
      onMouseEnter={hover.onMouseEnter}
      onMouseLeave={hover.onMouseLeave}
      onContextMenu={(e) => {
        hover.close();
        menu.open(e, member);
      }}
      layoutId={reduceMotion ? undefined : `arena-member-${member.summonerId}`}
      transition={{ duration: 0.35, ease: EASE }}
      className={`relative flex h-full items-center pl-[15px] pr-[12px] transition-opacity duration-300 ${member.showGhostedBanner ? "opacity-50" : ""}`}
    >
      {local && <span aria-hidden className="pointer-events-none absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/local-player-highlight.png)` }} />}
      <span className="relative mr-[4px] h-[48px] w-[48px] shrink-0">
        <GameImage src={profileIconUrl(member.summonerIconId)} alt="" className="absolute left-[5px] top-[5px] h-[38px] w-[38px] rounded-full bg-hex-black" />
        <span aria-hidden className="absolute left-[1px] top-[1px] h-[46px] w-[46px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${RING})` }} />
      </span>
      <div className="relative min-w-0">
        <div className="flex items-center gap-[5px]">
          {member.isLeader && <img src={`${PARTIES}/icon-crown.png`} alt={t("Party leader")} draggable={false} className="h-[16px] w-[16px] shrink-0" />}
          <span className={`truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] ${local ? "text-[#fabe0a]" : "text-gold-1"}`}>{member.isBot ? t("Bot player") : (name ?? "…")}</span>
        </div>
        {look.title && <div className="truncate text-[12px] leading-[16px] text-grey-1">{look.title}</div>}
      </div>
    </motion.div>
  );
}
