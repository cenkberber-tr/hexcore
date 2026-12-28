// The skins' view turned over to your champion's abilities, as the client's "View Abilities" does
// (rcp-fe-lol-champ-select 16.24, ability-previews-component): the film of the chosen ability in the
// splash's place, the five icons, the ability's name and text, and the same button to go back.
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { useGameData } from "@/lib/gameData";
import { t } from "@/i18n";

/** Where the client takes the films from. */
export const ABILITY_VIDEOS = "https://lol.dyn.riotcdn.net/x/videos/";

interface Ability {
  name: string;
  description: string;
  abilityIconPath?: string;
  abilityVideoPath?: string;
}

const KEYS = ["P", "Q", "W", "E", "R"] as const;
type Key = (typeof KEYS)[number];

/** Your champion's abilities, passive first; null until they are here. */
export function useAbilities(championId: number): Ability[] | null {
  const { data } = useGameData<{ passive?: Ability; spells?: Ability[] }>(championId > 0 ? `champions/${championId}.json` : null);
  return data?.passive && data.spells && data.spells.length >= 4 ? [data.passive, ...data.spells.slice(0, 4)] : null;
}

export function AbilityPreviews({ abilities }: { abilities: Ability[] }) {
  // The client opens on Q.
  const [key, setKey] = useState<Key>("Q");
  const shown = abilities[KEYS.indexOf(key)]!;
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  // How far the film is, under the chosen icon; written straight to the bar, nothing redraws for it.
  useEffect(() => {
    const id = window.setInterval(() => {
      const v = video.current;
      if (bar.current) bar.current.style.width = v && v.duration > 0 ? `${(v.currentTime / v.duration) * 100}%` : "0%";
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  return (
    <>
      {shown.abilityVideoPath && <Film key={shown.abilityVideoPath} src={ABILITY_VIDEOS + shown.abilityVideoPath} video={video} />}
      <div className="absolute left-[420px] top-[443px] flex w-[440px] flex-col items-center">
        <div className="mb-[15px] flex h-[56px] w-[320px] justify-between">
          {KEYS.map((k, i) => (
            <span key={k} className="contents">
              <button
                type="button"
                title={abilities[i]!.name}
                aria-label={abilities[i]!.name}
                aria-pressed={k === key}
                onClick={() => setKey(k)}
                className={`h-[50px] w-[50px] border border-black bg-gradient-to-br from-gold-3 to-gold-5 p-px transition-[filter] duration-150 ${k === key ? "" : "brightness-75 hover:brightness-110"}`}
              >
                <GameImage src={lcuAssetUrl(abilities[i]!.abilityIconPath)} alt="" className="block h-[46px] w-[46px]" />
                {k === key && (
                  <span aria-hidden className="mt-[2px] block h-[4px] w-[48px] overflow-hidden bg-black/60 text-left">
                    <span ref={bar} className="block h-full bg-gradient-to-r from-teal-4 to-teal-1" style={{ width: 0 }} />
                  </span>
                )}
              </button>
              {i === 0 && <span aria-hidden className="mt-[10px] h-[35px] w-[2px] bg-gold-5" />}
            </span>
          ))}
        </div>
        <div className="mb-[7px] flex w-[400px] items-center">
          <span className="mr-[8px] rounded-[2px] bg-gold-5 px-[4px] pb-[3px] pt-[2px] font-display text-[18px] font-bold leading-[17px] text-gold-1">{key === "P" ? t("Passive") : key}</span>
          <span className="min-w-0 truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{shown.name}</span>
        </div>
        {/* Keyed, so a new ability's text starts at its top. */}
        <p key={key} className="h-[60px] w-full overflow-y-auto whitespace-pre-line px-[20px] text-[12px] leading-[16px] tracking-[0.02em] text-grey-1 [scrollbar-gutter:stable]">
          {stripTags(shown.description).replace(/\n{2,}/g, "\n")}
        </p>
      </div>
    </>
  );
}

/** The ability's film over the splash; it comes once it can play, and the splash stays if it can't. */
function Film({ src, video }: { src: string; video: React.RefObject<HTMLVideoElement> }) {
  const [ready, setReady] = useState(false);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: ready ? 1 : 0 }}
      transition={{ duration: 0.3, ease: EASE }}
      className="pointer-events-none absolute left-[330px] top-[90px] h-[349px] w-[620px]"
      style={{ WebkitMaskImage: "radial-gradient(ellipse 50% 50% at 50% 50%, #000 72%, transparent 100%)" }}
    >
      <video ref={video} src={src} autoPlay muted loop playsInline disablePictureInPicture onPlaying={() => setReady(true)} className="h-full w-full object-cover" />
    </motion.div>
  );
}

/** "View Abilities" and, while they show, "Return": in the same place under the skins, between the client's fine lines. */
export function AbilitiesButton({ viewing, onClick }: { viewing: boolean; onClick: () => void }) {
  const line = "relative h-[2px] flex-1 bg-grey-4 before:absolute before:h-[5px] before:w-[2px] before:bg-grey-4";
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, ease: EASE }} className="absolute left-[440px] top-[615px] flex w-[400px] items-end">
      <span aria-hidden className={`${line} before:-top-[3px] before:left-0`} />
      <button type="button" aria-pressed={viewing} onClick={onClick} className="lol-btn mx-[5px] h-[32px] w-[194px] !px-0">
        {viewing ? t("Return") : t("View Abilities")}
      </button>
      <span aria-hidden className={`${line} before:-top-[3px] before:right-0`} />
    </motion.div>
  );
}
