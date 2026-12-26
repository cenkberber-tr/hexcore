// A player's loadout in a finished game: summoner spells, keystone rune and
// secondary tree, and the seven item slots. Icons and names come from the
// localized game data (items.json, perks.json, perkstyles.json,
// summoner-spells.json) in the app language.
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Hexagon, Sword } from "lucide-react";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { useGameData } from "@/lib/gameData";
import type { ShopId } from "@/lib/modeItems";
import type { MatchParticipantStats } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";
import { t } from "@/i18n";

interface Named {
  id: number;
  name: string;
  iconPath: string;
  shortDesc?: string;
  longDesc?: string;
}

export function formatEntryTooltip(entry: Named | undefined): string | undefined {
  if (!entry) return undefined;
  const rawDesc = entry.shortDesc || entry.longDesc || "";
  const desc = rawDesc ? stripTags(rawDesc).replace(/\s+/g, " ").trim() : "";
  return desc && desc.toLowerCase() !== entry.name.trim().toLowerCase()
    ? `${entry.name}\n${desc}`
    : entry.name;
}

export function matchQueueToShopId(queueId?: number, gameMode?: string): ShopId {
  const mode = (gameMode || "").toUpperCase();
  if (queueId === 2400 || queueId === 3270 || mode === "KIWI") return "mayhem";
  if (queueId === 1700 || mode === "CHERRY") return "arena";
  if (queueId === 450 || mode === "ARAM") return "aram";
  return "sr";
}

export function openItemInCatalog(itemId: number, shopId: ShopId = "sr"): void {
  setSessionValue("items.map", shopId);
  setSessionValue("items.tab", "catalog");
  setSessionValue("items.selected", String(itemId));
  setSessionValue("items.query", "");
  setSessionValue("items.category", "all");
  setSessionValue("items.tags", []);
  useNav.getState().go("item-info");
}

export function openRuneInCollection(runeId: number): void {
  setSessionValue("runes.focusId", runeId);
  useNav.getState().go("runes");
}

export interface LoadoutMenuState {
  x: number;
  y: number;
  title: string;
  actionLabel: string;
  kind: "item" | "rune";
  onAction: () => void;
}

export function LoadoutContextMenu({
  menu,
  onClose,
}: {
  menu: LoadoutMenuState | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!menu) return;
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;
  const Icon = menu.kind === "item" ? Sword : Hexagon;
  return createPortal(
    <div
      className="lol-panel-gold fixed z-[110] w-56 py-1 shadow-xl shadow-black/70"
      style={{ left: menu.x, top: menu.y }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="truncate border-b border-hex-line px-3 pb-1.5 pt-1 text-[11px] text-grey-faint">
        {menu.title}
      </div>
      <button
        type="button"
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 hover:bg-gold-6/60 hover:text-gold-1"
        onClick={() => {
          onClose();
          menu.onAction();
        }}
      >
        <Icon size={14} className="shrink-0 text-gold-3" />
        <span className="truncate">{menu.actionLabel}</span>
      </button>
    </div>,
    document.body,
  );
}

export function useLookup(file: string): Map<number, Named> | null {
  const { data } = useGameData<Named[] | { styles: Named[] }>(file);
  return useMemo(() => {
    if (!data) return null;
    const list = Array.isArray(data) ? data : data.styles;
    return new Map(list.map((x) => [x.id, x]));
  }, [data]);
}

export function Slot({
  entry,
  size,
  round = false,
  onContextMenu,
}: {
  entry: Named | undefined;
  size: number;
  round?: boolean;
  onContextMenu?: (e: MouseEvent) => void;
}) {
  const tip = formatEntryTooltip(entry);
  return entry ? (
    <span
      title={tip}
      onContextMenu={onContextMenu}
      className={`block shrink-0 ${onContextMenu ? "cursor-context-menu" : ""}`}
      style={{ width: size, height: size }}
    >
      <GameImage src={lcuAssetUrl(entry.iconPath)} alt={entry.name} className={`h-full w-full border border-hex-line ${round ? "rounded-full" : ""}`} />
    </span>
  ) : (
    <span className={`block shrink-0 border border-hex-line bg-hex-black/60 ${round ? "rounded-full" : ""}`} style={{ width: size, height: size }} />
  );
}

/** Spells on top, keystone and secondary tree below: a 2×2 block next to the champion. Without `runes` (modes that have none) the spells stand one above the other, as high as before. */
export function SpellsRunes({ stats, spell1Id, spell2Id, size = 16, runes = true }: { runes?: boolean; stats: MatchParticipantStats; spell1Id?: number; spell2Id?: number; size?: number }) {
  const perks = useLookup("perks.json");
  const styles = useLookup("perkstyles.json");
  const spells = useLookup("summoner-spells.json");
  const [menu, setMenu] = useState<LoadoutMenuState | null>(null);

  const openRuneMenu = (e: MouseEvent, entry: Named | undefined) => {
    if (!entry) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 230),
      y: Math.min(e.clientY, window.innerHeight - 90),
      title: entry.name,
      actionLabel: t("View in Collection"),
      kind: "rune",
      onAction: () => openRuneInCollection(entry.id),
    });
  };

  const keystone = stats.perk0 ? perks?.get(stats.perk0) : undefined;
  const subTree = stats.perkSubStyle ? styles?.get(stats.perkSubStyle) : undefined;

  return (
    <>
      <div className={`grid shrink-0 gap-0.5 ${runes ? "grid-cols-2" : ""}`}>
        <Slot entry={spell1Id ? spells?.get(spell1Id) : undefined} size={size} />
        <Slot entry={spell2Id ? spells?.get(spell2Id) : undefined} size={size} />
        {runes && (
          <>
            <Slot entry={keystone} size={size} round onContextMenu={keystone ? (e) => openRuneMenu(e, keystone) : undefined} />
            <Slot entry={subTree} size={size} round onContextMenu={subTree ? (e) => openRuneMenu(e, subTree) : undefined} />
          </>
        )}
      </div>
      <LoadoutContextMenu menu={menu} onClose={() => setMenu(null)} />
    </>
  );
}

/** The six item slots and the trinket (right-click opens in Item Info for the match's mode). */
export function Items({ stats, size = 22, shopId = "sr" }: { stats: MatchParticipantStats; size?: number; shopId?: ShopId }) {
  const items = useLookup("items.json");
  const [menu, setMenu] = useState<LoadoutMenuState | null>(null);
  const slots = [stats.item0, stats.item1, stats.item2, stats.item3, stats.item4, stats.item5];

  const openItemMenu = (e: MouseEvent, itemId: number | undefined, entry: Named | undefined) => {
    if (!itemId) return;
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - 230),
      y: Math.min(e.clientY, window.innerHeight - 90),
      title: entry?.name || `#${itemId}`,
      actionLabel: t("View in Item Info"),
      kind: "item",
      onAction: () => openItemInCatalog(itemId, shopId),
    });
  };

  const trinket = stats.item6 ? items?.get(stats.item6) : undefined;

  return (
    <>
      <div className="flex items-center gap-0.5">
        {slots.map((id, i) => {
          const entry = id ? items?.get(id) : undefined;
          return (
            <Slot
              key={i}
              entry={entry}
              size={size}
              onContextMenu={id ? (e) => openItemMenu(e, id, entry) : undefined}
            />
          );
        })}
        <span className="ml-1 inline-flex shrink-0">
          <Slot
            entry={trinket}
            size={size}
            round
            onContextMenu={stats.item6 ? (e) => openItemMenu(e, stats.item6, trinket) : undefined}
          />
        </span>
      </div>
      <LoadoutContextMenu menu={menu} onClose={() => setMenu(null)} />
    </>
  );
}
