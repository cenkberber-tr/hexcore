// ARAM: Mayhem's champion cards, as the client deals them: "Pick your champion" over two cards
// (three when a Blessing pulls an extra one, the third marked with the Blessing badge), each the
// champion's splash in a gold frame with its class and name. The cards rise in one after
// another (or, as chosen in Settings, are dealt and turned over with the client's videos), grow on hover, and a click locks that champion in (the client's own call: the
// pick action completed with it). Bravery (-3) is the client's random-champion card.
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { useSettings } from "@/stores/settings";
import { errorMessage } from "@/lib/format";
import { playChampionVoice, playSound } from "@/lib/sounds";
import { skinSplashUrl } from "@/lib/assets";
import type { ChampionSummary } from "@/lib/types";
import { BRAVERY_ID } from "@/lib/champSelectLogic";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { CS_ART } from "./art";
import type { ChampSelectCalls, DraftView } from "./model";

const CS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default";
const CARD = `${CS}/images/card-select`;
const FILM = `${CS}/video/card-select`;

/** The client's own dealing (champion-card-component), in seconds: the back turns, the champion shows; a Blessing's card comes once the others made room. */
const TURN = { duration: 0.5, delay: 1.533, ease: [1, 0, 0, 1] as [number, number, number, number] };
const SHOWS = 1.803;
const LUCKY_LATER = 1.8;
/** The cards already dealt: coming back to champion select doesn't deal them again. */
let dealtLast = "";

/** The client puts a Bravery card last (subset-champion-list handler). */
export function orderCards(ids: number[]): number[] {
  const i = ids.indexOf(BRAVERY_ID);
  if (i < 0 || i === ids.length - 1) return ids;
  const out = ids.slice();
  out.splice(i, 1);
  out.push(BRAVERY_ID);
  return out;
}

export function CardSelect({ ids, view, champs, calls }: { ids: number[]; view: DraftView; champs: Map<number, ChampionSummary> | null; calls: ChampSelectCalls }) {
  const cards = orderCards(ids);
  const lucky = cards.length === 3;
  const still = useSettings((s) => s.stillMayhemCards);
  const reduceMotion = useReduceMotion();
  const key = cards.join();
  const [films] = useState(!still && !reduceMotion);
  const [deal] = useState(films && key !== dealtLast);
  useEffect(() => {
    if (deal) playSound(lucky ? "cardsAppear3" : "cardsAppear2");
    dealtLast = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [chosen, setChosen] = useState<number | null>(null);
  const pick = async (id: number) => {
    const action = view.myPick;
    if (chosen !== null || !action) return;
    setChosen(id);
    playSound("cardSelect");
    try {
      await calls.lock(action, id);
      if (id > 0) playChampionVoice(id);
    } catch (e) {
      setChosen(null);
      notify.error(t("Could not lock in"), errorMessage(e));
    }
  };
  return (
    // Measured on the client at 1280 x 720: the header's middle at 123, the cards from 179.
    <div className="absolute inset-y-0 left-[304px] right-[304px]">
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE }}
        className="absolute inset-x-0 top-[107px] text-center font-display text-[30px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1"
      >
        {t("Pick your champion")}
      </motion.div>
      <div className="absolute inset-x-0 top-[179px] flex justify-center gap-[29px]">
        {cards.map((id, i) => (
          <Card
            key={id}
            id={id}
            index={i}
            lucky={lucky && i === 2}
            films={films}
            deal={deal}
            makesRoom={deal && lucky && i < 2}
            champ={id > 0 ? champs?.get(id) : undefined}
            state={chosen === null ? "open" : chosen === id ? "chosen" : "gone"}
            disabled={!view.myPick}
            onPick={() => void pick(id)}
          />
        ))}
      </div>
    </div>
  );
}

function Card({ id, index, lucky, films, deal, makesRoom, champ, state, disabled, onPick }: { id: number; index: number; lucky: boolean; films: boolean; deal: boolean; makesRoom: boolean; champ?: ChampionSummary; state: "open" | "chosen" | "gone"; disabled: boolean; onPick: () => void }) {
  const [hover, setHover] = useState(false);
  const bravery = id === BRAVERY_ID;
  const name = bravery ? t("Bravery") : (champ?.name ?? "");
  const role = champ?.roles?.[0];
  const splash = bravery ? CS_ART.bravery : skinSplashUrl(id * 1000);
  // A card is there to be chosen once its champion is seen.
  const later = lucky ? LUCKY_LATER : 0;
  const [seen, setSeen] = useState(!deal);
  useEffect(() => {
    if (seen) return;
    const timer = window.setTimeout(() => setSeen(true), (later + SHOWS + 0.1) * 1000);
    return () => window.clearTimeout(timer);
  }, [seen, later]);
  const live = state === "open" && !disabled && seen;
  // The chosen card answers the click at once (lifted and lit) while the client locks it in.
  const lift = (hover && live) || state === "chosen";
  return (
    <motion.div
      // A short rise in, one after another; the chosen card stays, the others fade.
      initial={films ? { opacity: deal ? 1 : 0, y: 0, x: makesRoom ? 107 : 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: state === "gone" ? 0 : 1, y: 0, x: 0, scale: lift ? (films ? 1.09 : 1.05) : 1 }}
      transition={{
        opacity: { duration: 0.2, delay: state === "open" ? index * 0.06 : 0 },
        x: { duration: 0.433, ease: [0.17, 0.17, 0, 1], delay: LUCKY_LATER },
        y: { duration: 0.25, ease: EASE, delay: index * 0.06 },
        scale: { duration: 0.167, ease: [0.17, 0.17, 0, 1] },
      }}
      className={`relative h-[299px] w-[186px] ${live ? "cursor-pointer" : "pointer-events-none"}`}
      onMouseEnter={() => {
        setHover(true);
        if (live) playSound("cardHover");
      }}
      onMouseLeave={() => setHover(false)}
      // On press, not release: the pick goes out a click's length sooner, and a press that
      // slides a little while the card grows still counts.
      onPointerDown={live ? (e) => e.button === 0 && onPick() : undefined}
      role="button"
      aria-label={name}
    >
      {films ? (
        <FilmCard splash={splash} bravery={bravery} lucky={lucky} deal={deal} later={later} hover={hover && live} chosen={state === "chosen"} />
      ) : (
      <>
      {/* The frame: gold edge, a lighter one on hover; the Blessing card gets a brighter gold. */}
      <div
        className={`absolute inset-0 overflow-hidden rounded-[4px] border-[3px] bg-hex-black transition-[border-color,box-shadow] duration-150 ${
          lift ? "border-gold-1 shadow-[0_0_18px_rgb(var(--gold-1)/0.35)]" : lucky ? "border-gold-2 shadow-[0_0_12px_rgb(var(--gold-2)/0.3)]" : "border-grey-1"
        }`}
        style={{ backgroundImage: `url(${splash})`, backgroundSize: bravery ? "cover" : "auto 100%", backgroundPosition: "center" }}
      >
        <span aria-hidden className="absolute inset-[2px] rounded-[2px] border border-hex-black/80" />
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[150px] bg-gradient-to-t from-hex-black via-hex-black/70 to-transparent" />
      </div>
      </>
      )}
      {lucky && seen && (
        <span
          title={`${t("Blessing")}: ${t("You pulled an extra champion!")}`}
          className="absolute left-[10px] top-[10px] h-[28px] w-[28px] bg-contain bg-no-repeat"
          style={{ backgroundImage: `url(${CARD}/${lift ? "card-blessing-icon-hover.svg" : "card-blessing-icon.svg"})` }}
        />
      )}
      <motion.div initial={{ opacity: seen ? 1 : 0 }} animate={{ opacity: seen ? 1 : 0 }} transition={{ duration: 0.15 }} className="absolute inset-x-[12px] bottom-[41px] flex flex-col items-center">
        {role && <img src={`${CARD}/class-icon-${role}.png`} alt="" draggable={false} className="mb-[6px] h-[40px] w-[40px] object-contain" />}
        <span className="text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">{name}</span>
      </motion.div>
    </motion.div>
  );
}

/** The client's own card: its films (the deal, then the idle frame; a glow under the pointer and on the choice) over the champion, who turns up with the card. */
function FilmCard({ splash, bravery, lucky, deal, later, hover, chosen }: { splash: string; bravery: boolean; lucky: boolean; deal: boolean; later: number; hover: boolean; chosen: boolean }) {
  const [stage, setStage] = useState<"wait" | "intro" | "idle">(!deal ? "idle" : later ? "wait" : "intro");
  useEffect(() => {
    if (stage !== "wait") return;
    const timer = window.setTimeout(() => setStage("intro"), later * 1000);
    return () => window.clearTimeout(timer);
  }, [stage, later]);
  const film = "pointer-events-none absolute max-w-none";
  const intro = bravery ? "champ_select_bravery_card_intro" : lucky ? "champ_select_lucky_card_intro" : "champ_select_default_card_intro";
  return (
    <span aria-hidden className="absolute inset-0 [perspective:1500px]">
      <motion.span
        initial={deal ? { rotateY: 180, opacity: 0 } : false}
        animate={{ rotateY: 0, opacity: 1 }}
        transition={{ rotateY: { ...TURN, delay: later + TURN.delay }, opacity: { duration: 0.1, delay: later + SHOWS } }}
        className="absolute left-[5px] top-[6px] h-[288px] w-[176px] bg-center"
        style={{ backgroundImage: `url(${splash})`, backgroundSize: bravery ? "cover" : "auto 100%" }}
      />
      {/* A film that can't play gives way to the next. */}
      {stage === "intro" && <video src={`${FILM}/${intro}.webm`} autoPlay muted playsInline onEnded={() => setStage("idle")} onError={() => setStage("idle")} className={`${film} left-[-105px] top-[-194px] h-[720px] w-[400px]`} />}
      {stage === "idle" && <video src={`${FILM}/champ_select_${bravery ? "bravery_card" : "card"}_idle_loop.webm`} autoPlay muted playsInline loop className={`${film} left-[-105px] top-[-84px] h-[500px] w-[400px]`} />}
      {hover && !chosen && <video src={`${FILM}/champ_select_hover_state_idle_loop.webm`} autoPlay muted playsInline loop className={`${film} left-[-107px] top-[-101px] h-[500px] w-[400px] scale-[0.917]`} />}
      {chosen && <video src={`${FILM}/champ_select_selected_state.webm`} autoPlay muted playsInline className={`${film} left-[-107px] top-[-101px] h-[500px] w-[400px] scale-[0.917]`} />}
    </span>
  );
}
