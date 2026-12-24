// Hexcore Panel › Look: what stands behind the pages, the Hextech smoke or one of the player's own
// photos and videos (the same files as on the sign-in screen).
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Smoke } from "@/components/layout/BackgroundSmoke";
import { Collapse } from "@/components/motion";
import { Panel, Spinner } from "@/components/ui";
import { t } from "@/i18n";
import { isTauri } from "@/lib/lcu";
import { ownStillUrl, useOwnMedia } from "@/lib/ownMedia";
import { PAGE_DIM_MAX, useSettings } from "@/stores/settings";

/** The player's own files as tiles after the built-in choice, with adding and removing. */
export function OwnMediaTiles({ chosen, onChoose, only, builtIn }: { chosen: string | null; onChoose: (id: string | null) => void; /** Videos only. */ only?: "video"; builtIn: { name: string; picture: ReactNode } }) {
  const { items, adding, load, add, remove } = useOwnMedia();
  useEffect(() => void load(), [load]);
  const [removing, setRemoving] = useState<string | null>(null);
  const shown = only ? items.filter((m) => m.video) : items;
  const own = shown.some((m) => m.id === chosen);
  const addNew = async () => {
    const first = (await add()).find((m) => m.video || !only);
    if (first) onChoose(first.id);
  };
  const removeOne = async (id: string) => {
    setRemoving(null);
    await remove(id);
    if (chosen === id && !useOwnMedia.getState().items.some((m) => m.id === id)) onChoose(null);
  };
  return (
      <div className="grid grid-cols-4 gap-[12px]">
        <Tile name={builtIn.name} selected={!own} onClick={() => onChoose(null)}>
          {builtIn.picture}
        </Tile>
        {[...shown].reverse().map((m) => (
          <div key={m.id} className="group relative min-w-0">
            <Tile name={m.name} selected={chosen === m.id} onClick={() => onChoose(m.id)}>
              <img src={ownStillUrl(m)} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
            </Tile>
            <button
              className={`absolute right-[6px] top-[6px] flex h-[24px] items-center justify-center border text-[12px] transition-[opacity,color,border-color,background-color] focus-visible:opacity-100 group-hover:opacity-100 ${removing === m.id ? "border-[#7a3238] bg-[#2a1216] px-[8px] text-[#f2c4c4] opacity-100 hover:border-[#b0474f]" : "w-[24px] border-hex-line bg-hex-black/80 text-grey-1 opacity-0 hover:text-gold-1"}`}
              onClick={() => (removing === m.id ? void removeOne(m.id) : setRemoving(m.id))}
              onPointerLeave={() => setRemoving(null)}
              onBlur={() => setRemoving(null)}
              aria-label={removing === m.id ? undefined : t("Remove {name}", { name: m.name })}
              title={removing === m.id ? t("It also leaves the sign-in screen and anywhere else it is used. Your original file stays where it is.") : t("Remove")}
            >
              {removing === m.id ? t("Remove") : <Trash2 size={13} />}
            </button>
          </div>
        ))}
        <Tile name={adding ? t("Adding…") : only ? t("Add a video") : t("Add your own")} disabled={adding || !isTauri()} onClick={() => void addNew()}>
          <span className="absolute inset-0 flex items-center justify-center text-gold-3">{adding ? <Spinner size={20} /> : <ImagePlus size={22} />}</span>
        </Tile>
      </div>
  );
}

export function PageBackgroundPanel() {
  const chosen = useSettings((s) => s.pageBackground);
  const dim = useSettings((s) => s.pageBackgroundDim);
  const moving = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  const set = useSettings((s) => s.set);
  const own = useOwnMedia((s) => s.items.some((m) => m.id === chosen));
  return (
    <Panel title={t("Background behind the pages")} bodyClassName="px-5 py-4">
      <OwnMediaTiles
        chosen={chosen}
        onChoose={(id) => set("pageBackground", id)}
        builtIn={{ name: t("Hextech smoke"), picture: moving ? <Smoke /> : <span className="absolute inset-0 bg-[radial-gradient(60%_50%_at_60%_100%,rgb(var(--smoke))_0%,transparent_100%)]" /> }}
      />
      <Collapse open={own}>
        <div className="flex items-center gap-[12px] pt-[14px]">
          <span className="shrink-0 text-[13px] text-gold-1">{t("Darkness")}</span>
          <input
            type="range"
            min={0}
            max={PAGE_DIM_MAX}
            step={5}
            value={dim}
            onChange={(e) => set("pageBackgroundDim", Number(e.target.value))}
            aria-label={t("Darkness")}
            className="lol-range min-w-0 flex-1"
            style={{ "--fill": `${(dim / PAGE_DIM_MAX) * 100}%` } as CSSProperties}
          />
          <span className="w-[36px] text-right text-[12px] tabular-nums text-grey-1">{t("{n}%", { n: dim })}</span>
        </div>
      </Collapse>
      <p className="pt-[12px] text-[12px] leading-[17px] text-grey-faint">{t("Photos and videos you add here also play on the sign-in screen. Pictures that belong to something, such as a profile or an event, stay.")}</p>
    </Panel>
  );
}

export function Tile({ name, selected = false, disabled = false, onClick, children }: { name: string; selected?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className="lol-card block w-full min-w-0 text-left" data-selected={selected} data-disabled={disabled} disabled={disabled} aria-pressed={selected} onClick={onClick}>
      <span className="relative block aspect-video overflow-hidden bg-hex-black">{children}</span>
      <span className={`block truncate px-[8px] py-[6px] text-[12px] ${selected ? "text-gold-1" : "text-grey-1"}`}>{name}</span>
    </button>
  );
}
