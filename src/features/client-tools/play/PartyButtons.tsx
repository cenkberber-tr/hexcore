// The party lobby's round buttons top right, with the client's own pictures (rcp-fe-lol-parties):
// the lobby's invite link and the open/closed switch.
import { useState } from "react";
import { HoverTip } from "@/components/HoverTip";
import { t, tk } from "@/i18n";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";
import { PARTIES } from "@/features/client-tools/play/queueInfo";

/** Pictures stacked and faded over each other: at rest, under the pointer, pressed, disabled. */
function Faces({ name, disabled }: { name: string; disabled: boolean }) {
  const face = "absolute inset-0 bg-contain bg-center bg-no-repeat transition-opacity duration-150";
  const art = (state: string) => ({ backgroundImage: `url(${PARTIES}/${name}${state}.png)` });
  if (disabled) return <span aria-hidden className={face} style={art("-disabled")} />;
  return (
    <>
      <span aria-hidden className={face} style={art("")} />
      <span aria-hidden className={`${face} opacity-0 group-hover:opacity-100`} style={art("-hover")} />
      <span aria-hidden className={`${face} opacity-0 group-active:opacity-100`} style={art("-click")} />
    </>
  );
}

const LINK_TEXT = {
  copy: tk("Click to copy##link"),
  copied: tk("Copied!"),
  error: tk("Something went wrong, please try again later!"),
  notLeader: tk("Party leader must click first to activate"),
} as const;

interface JoinCode {
  isActive?: boolean;
  smartUrl?: string;
}

/** Copies the lobby's invite link: asks the client for the one there is, and makes one if there is none. */
export function CopyLinkButton({ leader }: { leader: boolean }) {
  // The client's own switch for it: not every region has these links.
  const { data: on } = useLcuQuery<boolean>("/lol-client-config/v3/client-config/lol.client_settings.oogij.enabled", { retry: false });
  const [state, setState] = useState<keyof typeof LINK_TEXT>("copy");
  if (on !== true) return null;
  async function copy() {
    playSound("button");
    try {
      const path = `/lol-lobby/v2/ags/${encodeURIComponent(await lcu.get<string>("/lol-lobby/v2/ags/agsActivityId"))}/joinCode`;
      const code = (await lcu.get<JoinCode | null>(path).catch(() => null)) ?? (await lcu.post<JoinCode | null>(path).catch(() => null));
      if (!code?.isActive || !code.smartUrl) return setState(leader ? "error" : "notLeader");
      await navigator.clipboard.writeText(code.smartUrl);
      setState("copied");
    } catch {
      setState("error");
    }
  }
  return (
    <span onMouseEnter={() => setState("copy")}>
      <HoverTip
        side="bottom"
        tip={
          <div className="max-w-[220px] px-[14px] py-[10px] text-center">
            <div className="font-bold text-gold-1">{t("Lobby Invite Link")}</div>
            <div className="mt-[4px]">{t(LINK_TEXT[state])}</div>
          </div>
        }
        className="flex"
      >
        <button type="button" data-sound="none" onClick={() => void copy()} aria-label={t("Lobby Invite Link")} className="group relative block h-[34px] w-[34px]">
          <Faces name="copy-button" disabled={false} />
        </button>
      </HoverTip>
    </span>
  );
}

/** Open to friends or by invitation only: the knob slides over the client's green or dark track. */
export function PartySwitch({ open, leader, disabled, onToggle }: { open: boolean; leader: boolean; disabled: boolean; onToggle: () => void }) {
  const track = "absolute inset-0 bg-contain bg-center bg-no-repeat";
  const off = disabled || !leader;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={open}
      disabled={off}
      onClick={onToggle}
      title={!leader ? t("Only the owner may open or close the party") : open ? t("Make party invite-only") : t("Open party to friends")}
      aria-label={open ? t("Open party") : t("Closed party")}
      className="group relative block h-[29px] w-[70px]"
    >
      <span aria-hidden className={track} style={{ backgroundImage: `url(${PARTIES}/toggle-slider-${off ? "disabled" : "closed"}.png)` }} />
      <span aria-hidden className={`${track} transition-opacity duration-500 ${open ? "opacity-100" : "opacity-0"}`} style={{ backgroundImage: `url(${PARTIES}/toggle-slider-open.png)` }} />
      <span aria-hidden className={`absolute left-0 top-[-2px] h-[34px] w-[34px] transition-transform duration-300 ease-out ${open ? "translate-x-[34px]" : ""}`}>
        <Faces name="toggle-button" disabled={off} />
      </span>
    </button>
  );
}

/** Ranked lobbies: you and your friends by rank, on Profile › Ranked. */
export function FriendRanksButton({ queue }: { queue: string }) {
  return (
    <button
      type="button"
      title={t("Friends Leaderboard")}
      aria-label={t("Friends Leaderboard")}
      onClick={() => {
        setSessionValue("profile.ranked.queue", queue);
        setSessionValue("profile.ranked.view", "friends");
        useNav.getState().go("profile-ranked");
      }}
      className="group mx-[3px] flex h-[32px] w-[37px] items-center justify-center border-2 border-solid bg-grey-4 [border-image:linear-gradient(to_top,rgb(var(--gold-4)),rgb(var(--gold-3))_55%,rgb(var(--gold-2)))_1]"
    >
      <span aria-hidden className="h-[22px] w-[33px] bg-center bg-no-repeat transition-[filter] duration-150 group-hover:brightness-125 group-active:brightness-90" style={{ backgroundImage: `url(${PARTIES}/button-icon.svg)` }} />
    </button>
  );
}
