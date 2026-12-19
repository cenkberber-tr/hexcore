// Pieces the item set list and editor share: the client's round buttons and their menus, the map
// marks, and the champion picker.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Search, Trash2 } from "lucide-react";
import { RoundChampionIcon } from "@/components/league";
import { ToolbarPopover } from "@/components/Popover";
import { Checkbox, GameImage } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { SET_MAPS } from "@/lib/itemSets";
import { useOwned } from "@/features/collection/parts";
import { localeTag, t, tk } from "@/i18n";

export const COLLECTIONS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default";

/** The client's round gold-ringed button. */
export function RoundButton({ icon, title, disabled, onClick, buttonRef }: { icon: ReactNode; title: string; disabled?: boolean; onClick?: () => void; buttonRef?: React.Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full border-2 border-[#785a28] bg-[#1e2328] text-[#cdbe91] transition-colors duration-150 hover:border-[#c8aa6e] hover:text-[#f0e6d2] disabled:cursor-default disabled:border-[#3c3c41] disabled:text-[#5c5b57]"
    >
      {icon}
    </button>
  );
}

export interface MenuItem {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

export function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  return (
    <div role="menu" className="py-[4px]">
      {items.map((i) => (
        <button
          key={i.label}
          type="button"
          role="menuitem"
          data-sound="menuItem"
          disabled={i.disabled}
          onClick={() => {
            onDone();
            i.onClick();
          }}
          className="block h-[32px] w-full truncate px-[16px] text-left text-[13px] text-[#a09b8c] transition-colors duration-100 hover:bg-[#1e2328] hover:text-[#f0e6d2] disabled:pointer-events-none disabled:text-[#5c5b57]"
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function MenuButton({ items, ...button }: { icon: ReactNode; title: string; disabled?: boolean; items: MenuItem[] }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <RoundButton {...button} buttonRef={anchor} onClick={() => setOpen((o) => !o)} />
      <ToolbarPopover open={open} anchorRef={anchor} onClose={() => setOpen(false)} className="w-[180px]">
        <MenuList items={items} onDone={() => setOpen(false)} />
      </ToolbarPopover>
    </>
  );
}

const MAP_NAME: Record<number, string> = { 11: tk("Summoner's Rift"), 12: tk("Howling Abyss") };

/** The two maps, lit when the set is for them; buttons when `onToggle` is given. */
export function MapMarks({ isOn, size, gap, onToggle }: { isOn: (map: number) => boolean; size: number; gap: number; onToggle?: (map: number) => void }) {
  return (
    <div className="flex items-center" style={{ gap }}>
      {SET_MAPS.map((m) => {
        const mark = <GameImage src={`${COLLECTIONS}/map_${m}_${isOn(m) ? "on" : "off"}.png`} alt={t(MAP_NAME[m]!)} className="h-full w-full object-contain" />;
        return onToggle ? (
          <button key={m} type="button" title={t(MAP_NAME[m]!)} aria-pressed={isOn(m)} data-sound="gridClick" onClick={() => onToggle(m)} className="transition-[filter] duration-150 hover:brightness-125" style={{ width: size, height: size }}>
            {mark}
          </button>
        ) : (
          <span key={m} title={t(MAP_NAME[m]!)} style={{ width: size, height: size }}>
            {mark}
          </span>
        );
      })}
    </div>
  );
}

const ROLES: { id: string; label: string }[] = [
  { id: "fighter", label: tk("Fighter") },
  { id: "tank", label: tk("Tank") },
  { id: "mage", label: tk("Mage") },
  { id: "assassin", label: tk("Assassin") },
  { id: "support", label: tk("Support") },
  { id: "marksman", label: tk("Marksman") },
];

/**
 * The client's champion picker for item sets: the chosen ones, role, owned and name filters, every
 * champion, and the ones you played last. `single`: one press picks and is done.
 */
export function ChampionPicker({ selected, onToggle, onClear, single }: { selected: number[]; onToggle: (id: number) => void; onClear?: () => void; single?: boolean }) {
  const champions = useChampions();
  const owned = useOwned("CHAMPION");
  const { data: mastery } = useLcuQuery<{ championId: number; lastPlayTime?: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const [roles, setRoles] = useState<string[]>([]);
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const all = useMemo(() => [...(champions?.values() ?? [])].filter((c) => c.id > 0 && c.id < 66600).sort((a, b) => a.name.localeCompare(b.name, localeTag())), [champions]);
  const q = query.trim().toLocaleLowerCase(localeTag());
  const shown = all.filter((c) => (!roles.length || roles.some((r) => c.roles.includes(r))) && (!ownedOnly || owned.map.has(c.id)) && (!q || c.name.toLocaleLowerCase(localeTag()).includes(q)));
  const recent = useMemo(
    () =>
      [...(mastery ?? [])]
        .sort((a, b) => (b.lastPlayTime ?? 0) - (a.lastPlayTime ?? 0))
        .map((m) => m.championId)
        .filter((id) => champions?.has(id))
        .slice(0, 7),
    [mastery, champions],
  );
  const icon = (id: number) => (
    <span className={`block rounded-full transition-shadow duration-150 ${selected.includes(id) ? "shadow-[0_0_0_2px_#c8aa6e]" : "shadow-[0_0_0_2px_#1e2328]"}`}>
      <RoundChampionIcon id={id} size={25} ring={0} />
    </span>
  );
  return (
    <div className="p-[12px]">
      {!single && (
        <div className="mb-[10px] flex h-[36px] items-center gap-[8px] border-b border-[#3c3c41] pb-[8px] text-[12px] text-[#a09b8c]">
          {selected.length ? (
            <>
              <span className="shrink-0">{t("Selected:")}</span>
              {selected.slice(0, 8).map((id) => (
                <button key={id} type="button" title={champions?.get(id)?.name} data-sound="gridClick" onClick={() => onToggle(id)}>
                  {icon(id)}
                </button>
              ))}
              {selected.length > 8 && <span>+{selected.length - 8}</span>}
              <button type="button" title={t("Remove all selections")} aria-label={t("Remove all selections")} onClick={onClear} className="ml-auto text-[#cdbe91] transition-colors hover:text-[#f0e6d2]">
                <Trash2 size={15} />
              </button>
            </>
          ) : (
            t("For all champions")
          )}
        </div>
      )}
      <div className="flex items-center gap-[7px]">
        {ROLES.map((r, i) => {
          const on = roles.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              title={t(r.label)}
              aria-label={t(r.label)}
              aria-pressed={on}
              data-sound="check"
              onClick={() => setRoles((v) => (on ? v.filter((x) => x !== r.id) : [...v, r.id]))}
              className="h-[25px] w-[25px] bg-no-repeat transition-[filter] duration-150 hover:brightness-125"
              style={{ backgroundImage: `url(${COLLECTIONS}/role-filter-${on ? "enabled" : "disabled"}.png)`, backgroundSize: "180px", backgroundPosition: `${-32 * i}px 0` }}
            />
          );
        })}
        <div className="ml-[8px] whitespace-nowrap">
          <Checkbox checked={ownedOnly} onChange={setOwnedOnly} label={t("Owned only")} />
        </div>
        <div className="relative ml-auto w-[150px]">
          <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
          <input className="lol-input h-[28px] pl-[26px] text-[12px]" autoFocus placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <div className="mt-[12px] h-[205px] overflow-y-auto border-b border-[#785a28]" style={{ scrollbarGutter: "stable" }}>
        <div className="grid grid-cols-4">
          {shown.map((c) => (
            <button key={c.id} type="button" data-sound="gridClick" aria-pressed={selected.includes(c.id)} onClick={() => onToggle(c.id)} className="group flex h-[41px] min-w-0 items-center gap-[8px] pl-[3px] text-left">
              {icon(c.id)}
              <span className={`truncate text-[12px] transition-colors duration-100 group-hover:text-[#cdbe91] ${selected.includes(c.id) ? "text-[#cdbe91]" : "text-[#a09b8c]"}`}>{c.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mt-[10px] flex h-[29px] items-center gap-[9px] text-[12px] text-[#a09b8c]">
        {recent.length > 0 && <span>{t("Recently played:")}</span>}
        {recent.map((id) => (
          <button key={id} type="button" title={champions?.get(id)?.name} data-sound="gridClick" onClick={() => onToggle(id)}>
            {icon(id)}
          </button>
        ))}
      </div>
    </div>
  );
}
