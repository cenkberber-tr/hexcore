// The ward skin and emote buttons after the summoner spells, where the client has them. Both open
// once your champion is locked in. Wards rise in a list over the button; emotes open the
// Collection's own emote wheel in a dialog.
import { playSound } from "@/lib/sounds";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pop } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { useOwned } from "@/features/collection/parts";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { CS_ART } from "./art";

const EmotesTab = lazy(() => import("@/features/collection/EmotesTab").then((m) => ({ default: m.EmotesTab })));

/** The maps where the client lets you choose a ward skin. */
const WARD_MAPS = [11, 21, 453];
const SLOT = "WARD_SKIN_SLOT";
const FRAME = "relative block h-[37px] w-[37px] overflow-hidden border bg-hex-black transition-colors duration-200 border-gold-4 enabled:hover:border-gold-2 disabled:cursor-default disabled:border-[#3c3c41]";

export function Cosmetics({ left, mapId, ready, sample }: { left: number; mapId?: number; /** Your champion is locked in and the game isn't starting yet. */ ready: boolean; sample: boolean }) {
  return (
    <div className="absolute top-[664px] flex gap-[10px]" style={{ left }}>
      <span aria-hidden className="absolute left-[-13px] top-[5px] h-[27px] w-px bg-gold-4/70" />
      {WARD_MAPS.includes(mapId ?? 0) && <WardButton ready={ready} sample={sample} />}
      <EmotesButton ready={ready && !sample} />
    </div>
  );
}

function WardButton({ ready, sample }: { ready: boolean; sample: boolean }) {
  const { data: catalog } = useGameData<{ id: number; name: string; wardImagePath?: string }[]>("ward-skins.json");
  const owned = useOwned("WARD_SKIN");
  const { data: loadouts, refetch } = useLcuQuery<{ id: string; loadout: Record<string, { itemId: number }> }[]>("/lol-loadouts/v4/loadouts/scope/account");
  const loadout = loadouts?.[0];
  const [chosen, setChosen] = useState<number | null>(null);
  const current = chosen ?? loadout?.loadout[SLOT]?.itemId ?? 0;
  const wards = (catalog ?? []).filter((w) => w.id === 0 || owned.map.has(w.id));
  const shown = catalog?.find((w) => w.id === current);

  const [open, setOpen] = useState(false);
  if (open && !ready) setOpen(false);
  const box = useRef<HTMLDivElement>(null);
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

  async function pick(id: number) {
    setOpen(false);
    if (id === current || (!sample && !loadout)) return;
    setChosen(id);
    if (sample) return;
    try {
      await lcu.patch(`/lol-loadouts/v4/loadouts/${loadout!.id}`, { id: loadout!.id, loadout: { [SLOT]: { inventoryType: "WARD_SKIN", itemId: id } } });
      await refetch();
    } catch (e) {
      notify.error(t("Could not change the ward skin"), errorMessage(e));
    } finally {
      setChosen(null);
    }
  }

  return (
    <div ref={box} data-sound="none" className="relative">
      {/* The tip sits on the frame: a disabled button hears no pointer. */}
      <span className="block" title={ready ? (shown?.name ?? t("Ward skin")) : t("Ward skin selection is disabled until you have locked in a champion.")}>
        <button type="button" aria-label={t("Ward skin")} aria-expanded={open} disabled={!ready} onClick={() => (open || playSound("spellsOpen"), setOpen(!open))} className={FRAME}>
          {shown && <GameImage src={lcuAssetUrl(shown.wardImagePath)} alt="" className={`pointer-events-none h-full w-full object-contain p-[2px] transition-[filter] duration-200 ${ready ? "" : "brightness-50 grayscale"}`} />}
        </button>
      </span>
      <Pop show={open} className="absolute bottom-[46px] left-1/2 z-[150] -ml-[169px]">
        <div className="w-[338px] border border-gold-4 bg-hex-black/95 p-[10px] shadow-[0_0_24px_rgba(0,0,0,.6)]">
          <div className="mb-[8px] font-display text-[13px] font-bold tracking-[0.05em] text-gold-1">{t("Ward skin")}</div>
          <div className="grid max-h-[238px] grid-cols-5 gap-[6px] overflow-y-auto [scrollbar-gutter:stable]">
            {wards.map((w) => (
              <button key={w.id} type="button" title={w.name} aria-pressed={w.id === current} onMouseEnter={() => playSound("gridHover")} onClick={() => (playSound("wardSelect"), void pick(w.id))} className={`h-[54px] border transition-[border-color,filter] duration-150 hover:brightness-125 ${w.id === current ? "border-gold-1" : "border-[#3c3c41]"}`}>
                <GameImage src={lcuAssetUrl(w.wardImagePath)} alt="" className="h-full w-full object-contain p-[3px]" />
              </button>
            ))}
          </div>
        </div>
      </Pop>
    </div>
  );
}

function EmotesButton({ ready }: { ready: boolean }) {
  const [open, setOpen] = useState(false);
  if (open && !ready) setOpen(false);
  const label = t("Edit Emotes");
  return (
    <>
      <span className="block" title={ready ? label : t("Emote selection is disabled until you lock in your pick.")}>
        <button type="button" aria-label={label} disabled={!ready} onClick={() => setOpen(true)} className="group relative block h-[37px] w-[37px] disabled:cursor-default">
          {/* The client's own button, frame included. */}
          <img src={CS_ART.emotes(ready ? "normal" : "disabled")} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
          {ready && <img src={CS_ART.emotes("hover")} alt="" className="pointer-events-none absolute inset-0 h-full w-full opacity-0 transition-opacity duration-200 group-hover:opacity-100" />}
        </button>
      </span>
      <Modal open={open} onClose={() => setOpen(false)} label={label} className="w-[980px] max-w-[calc(100vw-32px)]">
        <button type="button" onClick={() => setOpen(false)} aria-label={t("Close")} className="absolute right-[12px] top-[12px] z-20 text-[#a09b8c] transition-colors hover:text-gold-1">
          <X size={18} />
        </button>
        <div className="h-[620px] overflow-hidden pt-[18px]">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Spinner size={24} />
              </div>
            }
          >
            <EmotesTab />
          </Suspense>
        </div>
      </Modal>
    </>
  );
}
