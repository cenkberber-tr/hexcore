// The two Swiftplay (Tam Gaz) picks under a player's banner, as in the client: two squares, their
// position in a shield below. Hovering one shows its splash and spells; the local player's open the
// "Choose your champions" window (SwiftplayPicker.tsx).
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChampionIcon } from "@/components/league";
import { Slot, useLookup } from "@/components/Loadout";
import { DURATION, EASE } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { skinSplashUrl } from "@/lib/assets";
import { useChromaParents, useSkinNames } from "@/lib/gameData";
import type { LobbyMember, QuickPlaySlot } from "@/lib/types";
import { t } from "@/i18n";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";

export type Pair = [QuickPlaySlot, QuickPlaySlot];


const EMPTY_SLOT: QuickPlaySlot = {
  championId: -1,
  positionPreference: "UNSELECTED",
  skinId: 0,
  spell1: 4,
  spell2: 14,
  perks: "",
};

export const slotsOf = (member: LobbyMember): Pair => pairOf(member.playerSlots ?? []);
export function pairOf(raw: QuickPlaySlot[]): Pair {
  return [
    { ...EMPTY_SLOT, ...(raw[0] ?? {}) },
    { ...EMPTY_SLOT, ...(raw[1] ?? {}) },
  ];
}

/* ------------------------------------------------------------------ */
/* Under the banner                                                    */
/* ------------------------------------------------------------------ */

/**
 * A member's two picks under their banner: 52px squares, the position under each. Hovering one
 * shows its card; the local player's open the picker.
 */
export function QuickPicks({ member, onOpen }: { member: LobbyMember; onOpen?: (index: 0 | 1) => void }) {
  const slots = slotsOf(member);
  const [hover, setHover] = useState<0 | 1 | null>(null);
  return (
    <div className="relative flex justify-center gap-[5px]" onMouseLeave={() => setHover(null)}>
      {([0, 1] as const).map((i) => {
        const s = slots[i];
        const picked = s.championId > 0;
        const pos = s.positionPreference !== "UNSELECTED" ? s.positionPreference : "";
        return (
          <button
            key={i}
            type="button"
            disabled={!onOpen}
            onClick={() => onOpen?.(i)}
            onMouseEnter={() => setHover(picked ? i : null)}
            aria-label={i === 0 ? t("Primary pick") : t("Secondary pick")}
            title={pos && !picked ? t(POSITION_LABEL[pos] ?? pos) : undefined}
            className="group/pick block w-[48px] disabled:cursor-default"
          >
            <span className={`flex h-[48px] w-[48px] items-center justify-center border-2 bg-hex-black transition-colors duration-150 ${picked ? "border-gold-4" : "border-grey-3"} ${onOpen ? "group-hover/pick:border-gold-2" : ""}`}>
              {picked ? <ChampionIcon id={s.championId} size={44} /> : <span className="font-display text-[20px] font-bold text-grey-2 transition-colors group-hover/pick:text-gold-2">?</span>}
            </span>
            {/* The client's shield; the second pick's sign is dimmer. */}
            <span className="relative flex h-[39px] w-[48px] justify-center pt-[6px]">
              <svg aria-hidden viewBox="0 0 48 39" className="absolute inset-0 h-full w-full" fill="none">
                <path d="M1 1V30L24 38L47 30V1" stroke="rgb(var(--teal-3))" strokeOpacity=".35" strokeWidth="1.5" />
              </svg>
              {pos ? (
                <span className={i === 0 ? "" : "opacity-50"}>
                  <PositionIcon position={pos} size={24} light />
                </span>
              ) : (
                <span className="mt-[8px] h-[7px] w-[7px] rotate-45 border border-grey-2" />
              )}
            </span>
          </button>
        );
      })}
      <AnimatePresence>
        {hover !== null && (
          <motion.div
            key={hover}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: DURATION.micro, ease: EASE }}
            className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-30 w-[230px] -translate-x-1/2"
          >
            <PickCard slot={slots[hover]} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The hover card: the pick's splash with its name, skin, position and spells over it. */
function PickCard({ slot }: { slot: QuickPlaySlot }) {
  const champions = useChampions();
  const skinNames = useSkinNames();
  const spells = useLookup("summoner-spells.json");
  const skinId = slot.skinId || slot.championId * 1000;
  const skinName = skinNames?.get(skinId);
  const parents = useChromaParents();
  const pos = slot.positionPreference;
  return (
    <div className="relative h-[136px] overflow-hidden border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.85)]">
      <GameImage src={skinSplashUrl(parents?.get(skinId) ?? skinId)} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
      <div className="absolute inset-0 bg-gradient-to-t from-hex-black via-hex-black/50 to-transparent" />
      <div className="absolute inset-x-[12px] bottom-[10px] flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-display text-[15px] font-bold text-gold-1">{champions?.get(slot.championId)?.name ?? ""}</div>
          {skinName && skinId % 1000 !== 0 && <div className="truncate text-[12px] text-grey-1">{skinName}</div>}
          {POSITION_LABEL[pos] && (
            <div className="mt-[2px] flex items-center gap-[5px] text-[12px] text-grey-1">
              <PositionIcon position={pos} size={13} /> {t(POSITION_LABEL[pos]!)}
            </div>
          )}
        </div>
        <div className="flex shrink-0 gap-[3px]">
          <Slot entry={spells?.get(slot.spell1)} size={24} />
          <Slot entry={spells?.get(slot.spell2)} size={24} />
        </div>
      </div>
    </div>
  );
}
