// Champion select › Custom mods, when Rose runs (src/lib/rose.ts): the mods Rose has for the skin you
// chose, and a map, font and announcer mod. Rose applies them as the draft ends; Hexcore only tells
// it which. Mods are chosen on top of a skin you own: Riot's own skins are never offered here.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { EASE, Pop } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { modKey, modName, ONE_MOD, roseAsk, roseError, roseSend, useRose, useRoseStatus, type OneModCategory, type RoseMessage, type RoseMod } from "@/lib/rose";
import { playSound } from "@/lib/sounds";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";

type Tab = "skin" | OneModCategory;
const TABS: { id: Tab; label: string }[] = [
  { id: "skin", label: tk("Skin") },
  { id: "maps", label: tk("Map") },
  { id: "fonts", label: tk("Font") },
  { id: "announcers", label: tk("Announcer") },
];

let nextRequest = 1;

/**
 * Where Rose's own button stands in the client: over the bottom bar's right end, through the whole
 * draft, with how many mods Rose has for the skin on in its corner.
 */
export function RoseMods({ championId, skinId }: { championId: number; skinId: number }) {
  const status = useRoseStatus();
  const phase = useRose((s) => s.phase);
  const chosen = useRose((s) => s.mod);
  const version = useRose((s) => s.modsVersion);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const skin = useSkinMods(status.connected ? championId : 0, skinId, version);
  // Rose writes the mods as the draft ends: past that, nothing can be changed.
  const late = phase === "GameStart" || phase === "InProgress";
  const usable = status.connected && championId > 0 && !late;
  if (open && !usable) setOpen(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const on = !!chosen && chosen.championId === championId;
  return (
    <AnimatePresence>
      {status.connected && (
        <motion.div key="rose" ref={box} data-sound="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease: EASE }} className="absolute right-[22px] top-[622px] z-20">
          <button
            type="button"
            aria-expanded={open}
            disabled={!usable}
            onClick={() => (open || playSound("spellsOpen"), setOpen(!open))}
            title={on ? (chosen?.displayName ?? chosen?.modName) : undefined}
            className={`lol-btn relative h-[32px] w-[124px] justify-center !py-0 font-display text-[13px] font-bold tracking-[0.05em] ${on ? "!text-gold-1" : ""}`}
          >
            {t("Custom mods")}
          </button>
          {/* How many mods Rose has for this skin, in the button's corner as Rose shows it. */}
          <span aria-hidden className="pointer-events-none absolute -right-[7px] -top-[9px] flex h-[17px] min-w-[17px] items-center justify-center border border-gold-2 bg-gold-3 px-[3px] text-[11px] font-bold leading-none text-hex-black">
            {skin.mods?.length ?? 0}
          </span>
          <Pop show={open} className="absolute bottom-[40px] right-0 z-[150]">
            <ModsMenu championId={championId} skinId={skinId} skinMods={skin.mods} />
          </Pop>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The mods Rose has for this skin; asked again when Rose's mods change. */
function useSkinMods(championId: number, skinId: number, version: number) {
  const [mods, setMods] = useState<RoseMod[] | null>(null);
  useEffect(() => {
    setMods(null);
    if (!championId) return;
    let alive = true;
    const requestId = `hexcore-${nextRequest++}`;
    roseAsk<RoseMessage>({ type: "request-skin-mods", championId, skinId, requestId }, "skin-mods-response", (m) => m.requestId === requestId)
      .then((r) => alive && setMods((Array.isArray(r.mods) ? (r.mods as RoseMod[]) : []).filter((m) => m.availableForRequestedSkin !== false)))
      .catch(() => alive && setMods([]));
    return () => {
      alive = false;
    };
  }, [championId, skinId, version]);
  return { mods };
}

function ModsMenu({ championId, skinId, skinMods }: { championId: number; skinId: number; skinMods: RoseMod[] | null }) {
  const [tab, setTab] = useState<Tab>("skin");
  return (
    <div className="w-[320px] border border-gold-4 bg-hex-black/95 p-[10px] shadow-[0_0_24px_rgba(0,0,0,.6)]">
      <div className="mb-[8px] flex">
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={tab === x.id}
            onClick={() => setTab(x.id)}
            className={`relative -ml-px h-[28px] min-w-0 flex-1 truncate border px-[6px] text-[12px] transition-colors duration-150 first:ml-0 ${tab === x.id ? "z-[1] border-gold-3 bg-gold-6/70 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 hover:text-gold-1"}`}
          >
            {t(x.label)}
          </button>
        ))}
      </div>
      <div className="h-[220px] overflow-y-auto [scrollbar-gutter:stable]">{tab === "skin" ? <SkinMods championId={championId} skinId={skinId} mods={skinMods} /> : <OneMods category={tab} />}</div>
      <p className="mt-[8px] text-[11px] leading-[15px] text-grey-faint">{t("Rose applies the chosen mods as champion select ends.")}</p>
    </div>
  );
}

function Rows({ mods, current, onPick }: { mods: RoseMod[] | null; current: string | null; onPick: (m: RoseMod | null) => void }) {
  if (mods === null)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={16} />
      </div>
    );
  const row = (key: string, label: string, on: boolean, pick: () => void, note?: string) => (
    <button key={key} type="button" aria-pressed={on} onMouseEnter={() => playSound("gridHover")} onClick={pick} className={`flex h-[34px] w-full items-center gap-[8px] px-[8px] text-left text-[13px] transition-colors duration-150 ${on ? "bg-gold-6/60 text-gold-1" : "text-grey-1 hover:bg-gold-1/[0.05] hover:text-gold-1"}`}>
      <span className="flex w-[14px] shrink-0 justify-center">{on && <Check size={13} />}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {note && <span className="shrink-0 text-[11px] text-gold-3">{note}</span>}
    </button>
  );
  return (
    <div>
      {row("none", t("None"), !current, () => onPick(null))}
      {mods.map((m) => row(modKey(m), modName(m), current === modKey(m), () => onPick(m), m.needsRefresh ? t("Needs refreshing") : undefined))}
      {mods.length === 0 && <p className="px-[8px] py-[10px] text-[12px] text-grey-muted">{t("Rose has no mods of this kind. Add them in the Hexcore Panel › Rose.")}</p>}
    </div>
  );
}

function SkinMods({ championId, skinId, mods }: { championId: number; skinId: number; mods: RoseMod[] | null }) {
  const chosen = useRose((s) => s.mod);
  const current = chosen && chosen.championId === championId ? (chosen.relativePath ?? null) : null;
  const pick = (m: RoseMod | null) => {
    const requestId = `hexcore-${nextRequest++}`;
    const modId = m ? modKey(m) : null;
    void roseAsk<RoseMessage>({ type: "select-skin-mod", championId, skinId, modId, expectedModId: m ? undefined : current, requestId }, "custom-mod-selection-result", (r) => r.requestId === requestId)
      .then((r) => {
        if (r.success === false) notify.error(t("Rose did not choose the mod"), typeof r.error === "string" ? r.error : undefined);
        else useRose.setState({ mod: m ? { active: true, championId, skinId, relativePath: modId ?? undefined, displayName: modName(m) } : null });
      })
      .catch((e: unknown) => notify.error(t("Rose did not choose the mod"), roseError(e)));
  };
  return <Rows mods={mods} current={current} onPick={pick} />;
}

function OneMods({ category }: { category: OneModCategory }) {
  const kind = ONE_MOD[category];
  const [mods, setMods] = useState<RoseMod[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [gameMapId, setGameMapId] = useState<number | undefined>();
  const load = () =>
    roseAsk<RoseMessage>({ type: kind.request }, kind.reply)
      .then((r) => {
        setMods(Array.isArray(r[kind.list]) ? (r[kind.list] as RoseMod[]) : []);
        const map = typeof r.gameMapId === "number" ? r.gameMapId : undefined;
        setGameMapId(map);
        // Maps: what is chosen for each map; the others: the one chosen.
        const selected = category === "maps" ? (r.selected as Record<string, string | null> | undefined)?.[String(map)] : r.historicMod;
        setCurrent(typeof selected === "string" ? selected : null);
      })
      .catch(() => setMods([]));
  useEffect(() => {
    setMods(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);
  const pick = (m: RoseMod | null) => {
    setCurrent(m ? modKey(m) : null);
    roseSend({ type: kind.select, [kind.idKey]: m ? modKey(m) : null, [kind.dataKey]: m, ...(category === "maps" ? { gameMapId } : {}) })
      .then(() => load())
      .catch((e: unknown) => notify.error(t("Rose did not choose the mod"), roseError(e)));
  };
  return <Rows mods={mods} current={current} onPick={pick} />;
}
