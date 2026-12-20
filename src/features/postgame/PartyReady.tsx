// How many of the party are ready for another game, right of the Play Again button; resting on it
// lists them, as the client does: a tick for who is back in the lobby, dots for who is still on
// this screen, dimmed for who left.
//
// Motion: the icon pops when someone gets ready, and the dots bounce in turn.
import { useEffect, useRef, useState } from "react";
import { motion, useAnimationControls } from "framer-motion";
import { HoverTip } from "@/components/HoverTip";
import { useReduceMotion } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { profileIconUrl } from "@/lib/assets";
import { lcu } from "@/lib/lcu";
import { playersOf, type PostGame } from "@/lib/postGame";
import type { EogStatus } from "@/stores/postGame";
import { t } from "@/i18n";
import { PG } from "./art";

type State = "ready" | "waiting" | "left";
interface Who {
  name: string;
  icon?: number;
}
const named = (name = "", tag?: string) => (name && tag ? `${name} #${tag}` : name);

/** Names and icons of the party, by PUUID; the game's own players fill in until they arrive. */
function useWho(puuids: string[], game: PostGame): (puuid: string) => Who {
  const [who, setWho] = useState<Map<string, Who>>(new Map());
  const asked = useRef(new Set<string>());
  const key = puuids.join();
  useEffect(() => {
    for (const id of key.split(",")) {
      if (!id || asked.current.has(id)) continue;
      asked.current.add(id);
      lcu
        .get<{ profileIconId?: number; gameName?: string; tagLine?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(id)}`)
        .then((s) => setWho((m) => new Map(m).set(id, { name: named(s.gameName, s.tagLine), icon: s.profileIconId })))
        .catch(() => asked.current.delete(id));
    }
  }, [key]);
  return (id) => {
    const p = playersOf(game).find((x) => x.puuid === id);
    return who.get(id) ?? { name: named(p?.name, p?.tag) };
  };
}

function Waiting() {
  const still = useReduceMotion();
  return (
    <span className="flex w-[16px] shrink-0 justify-center gap-[2px]">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="block h-[4px] w-[4px] rounded-full bg-[#a09b8c]"
          animate={still ? undefined : { y: [0, -3, 0] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.1, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

function Member({ who, state }: { who: Who; state: State }) {
  return (
    <div className={`flex items-center ${state === "left" ? "opacity-40" : ""}`}>
      <span className="relative h-[30px] w-[30px] shrink-0">
        <GameImage src={who.icon ? profileIconUrl(who.icon) : null} alt="" className="absolute inset-[1px] h-[28px] w-[28px] rounded-full bg-[#010a13]" />
        <span aria-hidden className="absolute inset-0 bg-contain" style={{ backgroundImage: `url(${PG}/party-status-ring-${state === "ready" ? "ready" : "default"}.svg)` }} />
      </span>
      <span className={`min-w-0 flex-1 truncate pl-[10px] pr-[16px] text-[14px] leading-[18px] tracking-[0.025em] ${state === "ready" ? "text-[#f0e6d2]" : state === "waiting" ? "text-[#a09b8c]" : "text-[#5b5a56]"}`}>
        {who.name}
      </span>
      {state === "waiting" ? <Waiting /> : <img src={`${PG}/${state === "ready" ? "party-status-icon-ready" : "party-status-player-left"}.svg`} alt="" className="h-[16px] w-[16px]" />}
    </div>
  );
}

export function PartyReady({ status, game }: { status: EogStatus | undefined; game: PostGame }) {
  const ready = status?.readyPlayers ?? [];
  const as = (ids: string[] | undefined, state: State) => (ids ?? []).map((id) => ({ id, state }));
  const rows = [...as(ready, "ready"), ...as(status?.eogPlayers, "waiting"), ...as(status?.leftPlayers, "left")];
  const who = useWho(
    rows.map((r) => r.id),
    game,
  );
  const pop = useAnimationControls();
  const last = useRef(ready.length);
  useEffect(() => {
    if (ready.length > last.current) void pop.start({ scale: [1, 1.8, 1], transition: { duration: 0.4 } });
    last.current = ready.length;
  }, [ready.length, pop]);
  const total = Math.max(rows.length, status?.partySize ?? 0);
  if (total < 2) return null;
  const mask = `url(${PG}/party-status-icon.svg) center / contain no-repeat`;
  return (
    <HoverTip
      className="group flex h-[24px] cursor-default items-center gap-[8px] font-display text-[12px] font-bold tabular-nums tracking-[0.05em] text-[#a09b8c] transition-colors duration-150 hover:text-[#f0e6d2]"
      tip={
        <div className="w-[270px] px-[10px] pb-[10px]">
          <div className="uppercase border-b border-[#1e2328] py-[10px] font-display text-[12px] font-bold tracking-[0.1em] text-[#a09b8c]">{t("Ready to play")}</div>
          <div className="mt-[12px] flex flex-col gap-[10px]">
            {rows.map((r) => (
              <Member key={r.id} who={who(r.id)} state={r.state} />
            ))}
          </div>
        </div>
      }
    >
      <motion.span animate={pop} aria-hidden className="block h-[12px] w-[14px]">
        <span className="block h-full w-full bg-[#1e825a] opacity-60 transition-opacity duration-150 group-hover:opacity-100" style={{ mask, WebkitMask: mask }} />
      </motion.span>
      <span aria-label={`${t("Ready to play")}: ${ready.length}/${total}`}>
        {ready.length}/{total}
      </span>
    </HoverTip>
  );
}
