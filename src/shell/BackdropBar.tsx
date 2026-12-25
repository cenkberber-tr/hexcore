// Bottom right of the sign-in screen: the video's name (it opens the whole video), a ring that
// counts down to the next one (a click skips ahead), its sound (a click opens how loud), and a gear to choose what plays.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ChevronRight, ExternalLink, ImagePlus, Search, Settings as Gear, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { Collapse, DURATION, useTransition } from "@/components/motion";
import { ToolbarPopover } from "@/components/Popover";
import { Checkbox, Spinner, Toggle } from "@/components/ui";
import { t, tk } from "@/i18n";
import { isTauri } from "@/lib/lcu";
import { useOwnMedia } from "@/lib/ownMedia";
import { searchBackdrops, useLoginMoves, type Backdrop, type LoginBackdrop } from "@/lib/loginBackdrop";
import { BACKDROP_KINDS, useSettings, type BackdropKind } from "@/stores/settings";

const KIND_LABEL: Record<BackdropKind, string> = {
  own: tk("Your own"),
  logins: tk("Old login screens"),
  skins: tk("Animated skins"),
  champions: tk("Champion trailers"),
  worlds: tk("Worlds"),
  cinematics: tk("Cinematics and music"),
};

const open = (url: string) => void (isTauri() ? openUrl(url) : window.open(url, "_blank", "noopener"));

export function BackdropBar({ login, onShow: seen }: { login: LoginBackdrop; onShow: Backdrop }) {
  // Until the new one plays, the name is that of the one you see.
  const onShow = login.loading ? seen : (login.backdrop ?? seen);
  const [menu, setMenu] = useState(false);
  const gear = useRef<HTMLButtonElement>(null);
  const sound = useSettings((s) => s.loginSound);
  const moving = useLoginMoves();
  const coming = useComing(login.loading ? login.backdrop : null);
  const [volume, setVolume] = useState(false);
  const speaker = useRef<HTMLButtonElement>(null);
  const closeVolume = useCallback(() => setVolume(false), []);
  return (
    <div className="absolute bottom-[12px] right-[16px] z-10 flex h-[28px] items-center gap-[6px] text-[12px] text-grey-1 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]">
      {coming ? (
        <span className="max-w-[420px] truncate px-[4px]" role="status">
          {t("Loading: {name}", { name: coming.name })}
        </span>
      ) : onShow.link ? (
        <button className="flex items-center gap-[6px] px-[4px] transition-colors hover:text-gold-1" onClick={() => open(onShow.link!)} title={t("Watch the whole video in your browser")}>
          <span className="max-w-[420px] truncate">{onShow.name}</span>
          <ExternalLink size={12} className="shrink-0" />
        </button>
      ) : (
        <span className="max-w-[420px] truncate px-[4px]">{onShow.name}</span>
      )}
      <NextButton login={login} waiting={!!coming} />
      {moving && (
        <button
          ref={speaker}
          className={`flex h-[28px] w-[28px] items-center justify-center transition-colors hover:text-gold-1 ${volume ? "text-gold-1" : ""}`}
          onClick={() => setVolume((v) => !v)}
          aria-label={t("Video sound")}
          aria-expanded={volume}
          title={volume ? "" : t("Video sound")}
        >
          {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
      )}
      <ToolbarPopover open={volume && moving} anchorRef={speaker} onClose={closeVolume} className="w-[232px]">
        <VolumeSlider />
      </ToolbarPopover>
      <button
        ref={gear}
        className={`flex h-[28px] w-[28px] items-center justify-center transition-colors hover:text-gold-1 ${menu ? "text-gold-1" : ""}`}
        onClick={() => setMenu((m) => !m)}
        aria-label={t("Choose what plays")}
        aria-expanded={menu}
        title={menu ? "" : t("Choose what plays")}
      >
        <Gear size={16} />
      </button>
      <ToolbarPopover open={menu} anchorRef={gear} onClose={() => setMenu(false)} className="w-[340px]">
        <BackdropMenu login={login} onShow={onShow} coming={coming} moving={moving} />
      </ToolbarPopover>
    </div>
  );
}

/** How loud the videos are: all the way down is off, and the speaker turns it off and on again as loud as before. */
function VolumeSlider() {
  const on = useSettings((s) => s.loginSound);
  const loud = useSettings((s) => s.loginVolume);
  const set = useSettings((s) => s.set);
  const fade = useTransition(DURATION.micro);
  // Pulled down to nothing: it comes back as loud as it was before the pull.
  const before = useRef(loud);
  const value = on ? loud : 0;
  const label = on ? t("Turn the sound off") : t("Turn the sound on");
  const change = (v: number) => {
    set("loginVolume", v || before.current);
    set("loginSound", v > 0);
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="flex h-[44px] items-center gap-[10px] px-[10px] text-grey-1">
      <button type="button" className="flex h-[28px] w-[28px] shrink-0 items-center justify-center transition-colors hover:text-gold-1" onClick={() => set("loginSound", !on)} aria-label={label} title={label}>
        {on ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onPointerDown={() => (before.current = loud)}
        onChange={(e) => change(Number(e.target.value))}
        aria-label={t("Video volume")}
        className="lol-range min-w-0 flex-1"
        style={{ "--fill": `${value}%` } as CSSProperties}
      />
      <span className="w-[26px] shrink-0 text-right text-[12px] tabular-nums">{value}</span>
    </motion.div>
  );
}

/** The video asked for, while it loads; not for one that comes at once. */
function useComing(loading: Backdrop | null): Backdrop | null {
  const [late, setLate] = useState<string | null>(null);
  const key = loading?.key ?? null;
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(key), key ? 400 : 0);
    return () => window.clearTimeout(timer);
  }, [key]);
  return loading && late === key ? loading : null;
}

/**
 * The seconds, centred by their ink: a digit's own box has more room on one side ("1"), which shows
 * at this size.
 */
function RingNumber({ value }: { value: number }) {
  const { x, y } = useMemo(() => {
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) return { x: 5, y: 12 };
    pen.font = `80px ${getComputedStyle(document.body).fontFamily}`;
    const ink = pen.measureText(String(value));
    // Measured at ten times its size.
    return { x: 9 + (ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 20, y: 9 + (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 20 };
  }, [value]);
  return (
    <svg viewBox="0 0 18 18" className="absolute inset-0 fill-grey-1">
      <text x={x} y={y} fontSize="8" textRendering="geometricPrecision">
        {value}
      </text>
    </svg>
  );
}

/** The countdown ring; without a countdown (this video stays) a plain ring. It turns while a chosen video loads. */
function NextButton({ login: { turn, next, hint }, waiting }: { login: LoginBackdrop; waiting: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const counting = !!turn;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [counting]);
  // A new video restarts the count at once, not on the next tick.
  useEffect(() => setNow(Date.now()), [turn]);
  const total = turn ? turn.total / 1000 : 1;
  const left = turn ? Math.min(Math.ceil(total), Math.max(0, Math.ceil((turn.endsAt - now) / 1000))) : 0;
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <button className="flex h-[28px] w-[28px] items-center justify-center transition-colors hover:text-gold-1" onClick={next} onPointerEnter={() => hint("next")} onPointerLeave={() => hint(null)} title={t("Show another video")} aria-label={turn ? t("Next video in {n} s", { n: left }) : t("Show another video")}>
      <span className="relative flex h-[18px] w-[18px] items-center justify-center">
        {/* The turning is the wrapper's: on the ring, its own quarter turn would make every round jump back. */}
        <span className={`absolute inset-0 ${waiting ? "animate-spin" : ""}`}>
          <svg viewBox="0 0 18 18" className="-rotate-90">
            <circle cx="9" cy="9" r={r} fill="none" stroke="rgba(160,155,140,0.25)" strokeWidth="1.5" />
            {waiting && <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={`${c / 3} ${c}`} className="text-gold-3" />}
            {turn && !waiting && (
              <circle
                cx="9"
                cy="9"
                r={r}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray={c}
                strokeDashoffset={c * Math.min(1, left / total)}
                className="text-gold-3 transition-[stroke-dashoffset] duration-1000 ease-linear"
              />
            )}
          </svg>
        </span>
        {!waiting && (turn ? <RingNumber value={left} /> : <ChevronRight size={11} strokeWidth={2.5} className="translate-x-[0.5px]" />)}
      </span>
    </button>
  );
}

function BackdropMenu({ login, onShow, coming, moving }: { login: LoginBackdrop; onShow: Backdrop; coming: Backdrop | null; moving: boolean }) {
  const s = useSettings();
  const fade = useTransition(DURATION.fade);
  const [typed, setTyped] = useState("");
  // A search goes through everything, the kinds that are off too.
  const list = useMemo(() => {
    const found = searchBackdrops(login.all, typed);
    return BACKDROP_KINDS.flatMap((k) => (typed.trim() || !s.loginKindsOff.includes(k) ? found.filter((b) => b.kind === k) : []));
  }, [login.all, s.loginKindsOff, typed]);
  const picked = login.backdrop?.key ?? onShow.key;
  // Opens at the one that plays.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = box.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (box.current && row) box.current.scrollTop = row.offsetTop - box.current.offsetTop - 100;
  }, []);
  // One the pointer rests on gets ready already.
  const { hint } = login;
  const resting = useRef(0);
  const rest = (b: Backdrop | null) => {
    window.clearTimeout(resting.current);
    resting.current = window.setTimeout(() => hint(b), b ? 150 : 1000);
  };
  useEffect(
    () => () => {
      window.clearTimeout(resting.current);
      hint(null);
    },
    [hint],
  );
  const own = useOwnMedia();
  const { load } = own;
  useEffect(() => void load(), [load]);
  const hasOwn = own.items.length > 0;
  // The player's own are a kind to choose only once there are some.
  const kinds = BACKDROP_KINDS.filter((k) => k !== "own" || hasOwn);
  const toggle = (kind: BackdropKind, on: boolean) => {
    const off = BACKDROP_KINDS.filter((k) => (k === kind ? !on : s.loginKindsOff.includes(k)));
    // One kind always stays: with none there is nothing to play.
    if (kinds.some((k) => !off.includes(k))) s.set("loginKindsOff", off);
  };
  const others = BACKDROP_KINDS.filter((k) => k !== "own");
  const onlyOwn = hasOwn && !s.loginKindsOff.includes("own") && others.every((k) => s.loginKindsOff.includes(k));
  const setOnlyOwn = (only: boolean) => {
    s.set("loginKindsOff", only ? others : []);
    // Without a change by itself, the one on show would stay.
    const first = login.all.find((b) => b.kind === "own");
    if (only && !s.loginRotate && onShow.kind !== "own" && first) login.choose(first);
  };
  const add = async () => {
    const [first] = await own.add();
    // The new one shows at once.
    if (first) pending.current = `own:${first.id}`;
    setAsked((n) => n + 1);
  };
  const pending = useRef<string | null>(null);
  const [, setAsked] = useState(0);
  useEffect(() => {
    const fresh = pending.current && login.all.find((b) => b.key === pending.current);
    if (!fresh) return;
    pending.current = null;
    login.choose(fresh);
    setTyped("");
    box.current?.scrollTo({ top: 0 });
  });
  const remove = async (b: Backdrop) => {
    rest(null);
    hint(null);
    await own.remove(b.key.slice(4));
    // Nothing of their own is left to play alone.
    if (!useOwnMedia.getState().items.length && onlyOwn) s.set("loginKindsOff", []);
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="flex max-h-[calc(100vh-62px)] flex-col">
      <div className="flex flex-col gap-[10px] px-[16px] pt-[14px]">
        <span className="lol-eyebrow">{t("Background videos")}</span>
        <div className="grid grid-cols-2 gap-x-[12px] gap-y-[8px]">
          {kinds.map((k) => (
            <Checkbox key={k} label={t(KIND_LABEL[k])} checked={!s.loginKindsOff.includes(k)} onChange={(on) => toggle(k, on)} />
          ))}
        </div>
        <button className="lol-btn-ghost w-full justify-center" disabled={own.adding || !isTauri()} onClick={() => void add()}>
          {own.adding ? <Spinner size={14} /> : <ImagePlus size={14} />} {own.adding ? t("Adding…") : t("Add photo or video")}
        </button>
      </div>
      <div className="mx-[16px] mt-[8px] border-t border-hex-line">
        <Collapse open={hasOwn}>
          <div className="border-b border-hex-line">
            <Toggle label={t("Show only my own")} checked={onlyOwn} onChange={setOnlyOwn} />
          </div>
        </Collapse>
        <Toggle label={t("Change automatically")} detail={t("When this is off, the current video plays again and again.")} checked={s.loginRotate} onChange={(v) => s.set("loginRotate", v)} />
        {s.reduceMotion ? (
          <p className="border-t border-hex-line py-[10px] text-[12px] leading-[17px] text-grey-faint">{t("Only still pictures show while Reduce motion is on in Settings.")}</p>
        ) : (
          <div className="border-t border-hex-line pb-[4px]">
            <Toggle label={t("Play the videos")} detail={t("When this is off, only their still pictures show.")} checked={s.loginVideo} onChange={(v) => s.set("loginVideo", v)} />
            <Collapse open={s.loginVideo}>
              <div className="border-t border-hex-line">
                <Toggle label={t("Video sound")} checked={s.loginSound} onChange={(v) => s.set("loginSound", v)} />
                <Collapse open={s.loginSound}>
                  <div className="flex items-center gap-[10px] pb-[10px] text-grey-muted">
                    <Volume2 size={14} className="shrink-0" />
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={s.loginVolume}
                      onChange={(e) => s.set("loginVolume", Number(e.target.value))}
                      aria-label={t("Video volume")}
                      className="lol-range min-w-0 flex-1"
                      style={{ "--fill": `${((s.loginVolume - 5) / 95) * 100}%` } as CSSProperties}
                    />
                    <span className="w-[30px] text-right text-[12px] tabular-nums">{s.loginVolume}</span>
                  </div>
                </Collapse>
                <div className="border-t border-hex-line">
                  <Toggle
                    label={t("Best video quality")}
                    detail={t("Videos are shown in the highest quality possible.")}
                    checked={s.loginBestQuality}
                    onChange={(v) => s.set("loginBestQuality", v)}
                  />
                </div>
              </div>
            </Collapse>
          </div>
        )}
      </div>
      <label className="mx-[16px] mb-[10px] flex h-[30px] shrink-0 items-center gap-[8px] border border-grey-3 bg-hex-black/60 px-[8px] text-grey-muted transition-colors focus-within:border-gold-3 hover:border-gold-5">
        <Search size={14} className="shrink-0" />
        <input
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            if (box.current) box.current.scrollTop = 0;
          }}
          placeholder={t("Search videos")}
          aria-label={t("Search videos")}
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-[12px] text-grey-1 outline-none placeholder:text-grey-faint"
        />
        {typed && (
          <button type="button" className="shrink-0 transition-colors hover:text-gold-1" onClick={() => setTyped("")} aria-label={t("Clear")}>
            <X size={14} />
          </button>
        )}
      </label>
      <div ref={box} className="h-[212px] min-h-[96px] shrink overflow-y-auto border-t border-hex-line py-[6px] [scrollbar-gutter:stable]">
        {!list.length && <p className="px-[16px] py-[10px] text-[12px] text-grey-faint">{t("No videos found")}</p>}
        {list.map((b, i) => (
          <div key={b.key} className="group relative">
            {list[i - 1]?.kind !== b.kind && <div className="lol-eyebrow px-[16px] pb-[4px] pt-[8px]">{t(KIND_LABEL[b.kind])}</div>}
            <button
              className={`flex h-[44px] w-full items-center gap-[10px] px-[16px] text-left text-[12px] transition-colors hover:bg-gold-5/20 hover:text-gold-1 ${b.key === picked ? "bg-gold-5/25 text-gold-1" : "text-grey-1"}`}
              onClick={() => login.choose(b)}
              onPointerEnter={() => moving && rest(b)}
              onPointerLeave={() => rest(null)}
              aria-pressed={b.key === picked}
            >
              <img src={b.thumb} alt="" loading="lazy" draggable={false} className={`h-[36px] w-[64px] shrink-0 border object-cover transition-colors ${b.key === picked ? "border-gold-3" : "border-hex-line"}`} />
              <span className="line-clamp-2 min-w-0 flex-1 leading-[15px]">{b.name}</span>
              {coming?.key === b.key && <Spinner size={14} />}
              {/* Room for the button that lies over the row's end. */}
              {b.kind === "own" && <span className="w-[24px] shrink-0" />}
            </button>
            {b.kind === "own" && (
              <button
                className="absolute bottom-[8px] right-[12px] flex h-[28px] w-[28px] items-center justify-center text-grey-muted transition-colors hover:text-gold-1"
                onClick={() => void remove(b)}
                aria-label={t("Remove {name}", { name: b.name })}
                title={`${t("Remove")}\n${t("Your original file stays where it is.")}`}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}
