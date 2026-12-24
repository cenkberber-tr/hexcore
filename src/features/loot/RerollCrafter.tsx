// The client's reroll crafter: a gold ring with a sealed orb in the middle and
// a shelf of three slots under it. Three shards of one kind go in; when all
// three are in, the ring lights up and the orb opens into the craft button.
// It is drawn with the client's own animations (see-through videos from its
// loot plugin, served by CommunityDragon like the rest of the loot art), each
// placed so its centre sits on the ring's centre. With Reduce motion the
// videos stand still on their first frame and the one-off clips are skipped.
import { ArtBack } from "@/components/ArtBack";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { t } from "@/i18n";

const ASSETS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets";

/** A clip: its size, and the point in it that sits on the ring's centre (measured from the visible art). */
interface Clip {
  name: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
}
const clip = (name: string, w: number, h: number, cx: number, cy: number): Clip => ({ name, w, h, cx, cy });
const C = {
  ringsIn: clip("loot_reroll_1_rings_in", 450, 500, 225, 215),
  rings: clip("loot_reroll_1_rings_loop", 420, 500, 210, 215),
  ringsFullIn: clip("loot_reroll_1_rings_full_in", 420, 500, 210, 215),
  ringsFull: clip("loot_reroll_1_rings_full_loop", 420, 500, 210, 215),
  plateIn: clip("loot_reroll_2_innerplate_in", 430, 430, 215, 215),
  plate: clip("loot_reroll_2_innerplate_loop", 156, 158, 78, 78),
  platePulse: clip("loot_reroll_2_innerplate_pulse", 175, 175, 88, 87),
  closedIn: clip("loot_reroll_3_btn_closed_in", 130, 200, 65, 70),
  closed: clip("loot_reroll_3_btn_closed_loop", 125, 200, 62, 70),
  activeIn: clip("loot_reroll_3_btn_active_in", 125, 200, 62, 70),
  active: clip("loot_reroll_3_btn_active_loop", 125, 200, 62, 70),
  hover: clip("loot_reroll_3_btn_hover_loop", 150, 200, 75, 69),
  pressed: clip("loot_reroll_3_btn_depressed_loop", 125, 200, 62, 70),
  deactivate: clip("loot_reroll_3_btn_deactivate", 130, 200, 65, 70),
  pulse: clip("loot_reroll_4_magic_pulse", 425, 500, 212, 215),
  whirlIn: clip("loot_reroll_5_whirlpool_in", 620, 500, 310, 215),
  whirl: clip("loot_reroll_5_whirlpool_loop", 620, 500, 310, 215),
  // Crafting: everything winds down while the reroll runs.
  ringsOut: clip("loot_reroll_1_rings_out", 420, 500, 210, 215),
  plateOut: clip("loot_reroll_2_innerplate_out", 175, 175, 88, 87),
  buttonOut: clip("loot_reroll_3_btn_out", 125, 200, 62, 70),
  whirlOut: clip("loot_reroll_5_whirlpool_out", 620, 500, 310, 215),
};

/** Where the ring's centre is in the stage, and where the shelf's raised line is (client, 1280×720). */
const STAGE_W = 520;
const STAGE_H = 560;
const RING_X = STAGE_W / 2;
const RING_Y = 194;
const SHELF_Y = 450;

/**
 * Plays clips one after another and loops the last (unless `once`). Mounted
 * per state, so a change of state cross-fades from the old clips to the new.
 */
function Anim({ seq, once = false, onDone }: { seq: Clip[]; once?: boolean; onDone?: () => void }) {
  const reduce = useReduceMotion();
  // With Reduce motion: only the resting (last) clip, standing still.
  const [mounted] = useState(seq);
  const list = reduce ? mounted.slice(-1) : mounted;
  const [n, setN] = useState(0);
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  useEffect(() => {
    if (reduce) return;
    const v = refs.current[n];
    if (v) {
      v.currentTime = 0;
      void v.play().catch(() => {});
    }
  }, [n, reduce]);
  if (reduce && once) return null;
  return (
    <>
      {list.map((c, i) => {
        const last = i === list.length - 1;
        return (
          <video
            key={c.name}
            ref={(el) => {
              refs.current[i] = el;
            }}
            src={`${ASSETS}/reroll_crafter/${c.name}.webm`}
            muted
            playsInline
            preload="auto"
            loop={last && !once}
            onEnded={() => (last ? onDone?.() : setN(i + 1))}
            className="pointer-events-none absolute max-w-none select-none"
            style={{ left: RING_X - c.cx, top: RING_Y - c.cy, width: c.w, height: c.h, opacity: i === n ? 1 : 0 }}
          />
        );
      })}
    </>
  );
}

/** One layer of the crafter: the clips for its current state, cross-fading when the state changes. */
function Layer({ id, seq, once, onDone, slow }: { id: string; seq: Clip[]; once?: boolean; onDone?: () => void; slow?: boolean }) {
  // The button's glow fades in and out over a moment (hover); the rest switch quickly.
  const fade = useTransition(slow ? DURATION.size : DURATION.micro);
  return (
    <AnimatePresence initial={false}>
      <motion.div key={id} className="pointer-events-none absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
        <Anim seq={seq} once={once} onDone={onDone} />
      </motion.div>
    </AnimatePresence>
  );
}

export interface CrafterSlot {
  id: string;
  name: string;
  tile: string | null;
}

export function RerollCrafter({
  slots,
  ready,
  busy,
  onRemove,
  onClose,
  onCraft,
}: {
  slots: CrafterSlot[];
  ready: boolean;
  busy: boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
  onCraft: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  // The ring's opening clips play once, when the crafter opens.
  const reduce = useReduceMotion();
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setOpened(true), reduce ? 0 : 2000);
    return () => window.clearTimeout(id);
  }, [reduce]);
  // A short pulse each time a shard goes in.
  const [pulse, setPulse] = useState<number | null>(null);
  const count = useRef(slots.length);
  useEffect(() => {
    if (slots.length > count.current) setPulse(Date.now());
    count.current = slots.length;
  }, [slots.length]);
  // Whether the button was ready before, so losing a shard plays its closing clip.
  const wasReady = useRef(ready);
  const [closing, setClosing] = useState(false);
  // Whether the orb's opening clip has played since the third shard went in.
  const [shownOpen, setShownOpen] = useState(false);
  useEffect(() => {
    if (wasReady.current && !ready) setClosing(true);
    wasReady.current = ready;
    if (!ready) return setShownOpen(false);
    const id = window.setTimeout(() => setShownOpen(true), 2000);
    return () => window.clearTimeout(id);
  }, [ready]);

  // As in the client's state machine: the swirl inside the ring always turns; crafting winds it all down.
  const whirl = busy ? { id: "out", seq: [C.whirlOut] } : !opened ? { id: "in", seq: [C.whirlIn, C.whirl] } : { id: "idle", seq: [C.whirl] };
  const rings = busy ? { id: "out", seq: [C.ringsOut] } : !opened ? { id: "in", seq: [C.ringsIn, C.rings] } : ready ? { id: "full", seq: [C.ringsFullIn, C.ringsFull] } : { id: "idle", seq: [C.rings] };
  const plate = busy ? { id: "out", seq: [C.plateOut] } : !opened ? { id: "in", seq: [C.plateIn, C.plate] } : { id: "idle", seq: [C.plate] };
  // The orb opens once when the third shard goes in; after that hover and press only swap its glow.
  const button = busy
    ? { id: "out", seq: [C.buttonOut] }
    : ready
      ? down
        ? { id: "down", seq: [C.pressed] }
        : hover
          ? { id: "hover", seq: [C.hover] }
          : { id: "active", seq: shownOpen ? [C.active] : [C.activeIn, C.active] }
      : closing
        ? { id: "deactivate", seq: [C.deactivate, C.closed] }
        : !opened
          ? { id: "in", seq: [C.closedIn, C.closed] }
          : { id: "closed", seq: [C.closed] };

  return (
    <div className="relative shrink-0" style={{ width: STAGE_W, height: STAGE_H }}>
      <Layer id={whirl.id} seq={whirl.seq} once={busy} />
      <Layer id={rings.id} seq={rings.seq} once={busy} />
      {/* The inner plate turns slowly, once every 12 seconds (the client's inner-plate-spin). */}
      <div className="reroll-plate-spin pointer-events-none absolute inset-0" style={{ transformOrigin: `${RING_X}px ${RING_Y}px` }}>
        <Layer id={plate.id} seq={plate.seq} once={busy} />
        {pulse !== null && <Layer id={`pp${pulse}`} seq={[C.platePulse]} once />}
      </div>
      {pulse !== null && <Layer id={`p${pulse}`} seq={[C.pulse]} once onDone={() => setPulse(null)} />}
      <Layer id={button.id} seq={button.seq} once={busy} slow onDone={button.id === "deactivate" ? () => setClosing(false) : undefined} />

      {/* The orb: the craft button once three shards are in. */}
      <button
        type="button"
        aria-label={t("Reroll")}
        title={ready ? t("Reroll") : t("Put in three skin or champion shards of the same kind.")}
        disabled={!ready || busy}
        onClick={onCraft}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => {
          setHover(false);
          setDown(false);
        }}
        onMouseDown={() => setDown(true)}
        onMouseUp={() => setDown(false)}
        className="absolute rounded-full enabled:cursor-pointer disabled:cursor-default"
        style={{ left: RING_X - 56, top: RING_Y - 56, width: 112, height: 112 }}
      />

      {/* The shelf: "?", three slots, "×". */}
      <div className="absolute left-0 right-0" style={{ top: SHELF_Y - 22, height: 60 }}>
        <div
          aria-hidden
          className="absolute inset-x-[10px] top-0 h-[60px]"
          style={{ background: `url(${ASSETS}/flexible_crafter/slots-container-frame-3.png) center -488px / 500px 620px no-repeat` }}
        />
      </div>
      <button
        type="button"
        aria-label={t("How rerolling works")}
        title={t("Three shards of the same kind go in; one random permanent item of that kind comes out. You never get one you already own.")}
        className="absolute h-[30px] w-[30px] bg-[length:30px_30px] transition-[background-image] duration-150"
        style={{ left: 96, top: SHELF_Y + 10, backgroundImage: `url(${ASSETS}/flexible_crafter/button-crafter-tooltip.png)` }}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundImage = `url(${ASSETS}/flexible_crafter/button-crafter-tooltip-hover.png)`)}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundImage = `url(${ASSETS}/flexible_crafter/button-crafter-tooltip.png)`)}
      />
      <button
        type="button"
        aria-label={t("Close the reroll crafter")}
        title={t("Close the reroll crafter")}
        disabled={busy}
        onClick={onClose}
        className="absolute h-[30px] w-[30px] bg-[length:30px_30px]"
        style={{ right: 96, top: SHELF_Y + 10, backgroundImage: `url(${ASSETS}/flexible_crafter/button-close.png)` }}
        onMouseEnter={(e) => (e.currentTarget.style.backgroundImage = `url(${ASSETS}/flexible_crafter/button-close-hover.png)`)}
        onMouseLeave={(e) => (e.currentTarget.style.backgroundImage = `url(${ASSETS}/flexible_crafter/button-close.png)`)}
      />
      <div className="absolute flex gap-[17px]" style={{ left: RING_X - (3 * 66 + 2 * 17) / 2, top: SHELF_Y + 2 }}>
        {[0, 1, 2].map((n) => (
          <Slot key={n} slot={slots[n]} busy={busy} onRemove={onRemove} />
        ))}
      </div>
    </div>
  );
}

function Slot({ slot, busy, onRemove }: { slot: CrafterSlot | undefined; busy: boolean; onRemove: (id: string) => void }) {
  const pop = useTransition(DURATION.fade);
  return (
    <div className="flex w-[66px] flex-col items-center gap-[7px]">
      <button
        type="button"
        disabled={!slot || busy}
        onClick={() => slot && onRemove(slot.id)}
        title={slot ? `${slot.name} · ${t("Click to take it out")}` : t("Empty slot")}
        className="relative isolate h-[66px] w-[66px]"
      >
        <ArtBack src={`${ASSETS}/flexible_crafter/socket_champ_shard.png`} className="bg-[length:66px_66px]" />
        <AnimatePresence initial={false}>
          {slot && (
            <motion.span
              key={slot.id}
              className="absolute inset-0 border-2 border-teal-3 bg-hex-black p-[2px] transition-colors hover:border-teal-1"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={pop}
            >
              <GameImage src={slot.tile} alt={slot.name} className="h-full w-full object-cover object-top" />
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <span className="text-[12px] font-bold tabular-nums text-gold-1">
        <span className={slot ? "" : "text-[#e84057]"}>{slot ? 1 : 0}</span> / 1
      </span>
    </div>
  );
}
