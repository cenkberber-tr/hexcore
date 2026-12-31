// A small window for automation in champion select, over the corner's buttons: auto-ban and auto-pick with
// their champions, spells, runes and items. The same switches as in Hexcore Settings › Automation
// (stores/automation); everything else about them is there and in the draft assistant, one press away.
//
// The lists are those that count now: your lane's own while lists for each lane are on, else the general ones.
// Unlike there, turning a switch on keeps the list: in a draft there is no time to fill it again.
//
// Motion: the window fades in (Pop) and follows its content's height; the champion list and the switches crossfade.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Plus, Search, SlidersHorizontal, Trash2, Zap } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { AutoHeight, Collapse, FadeSwitch, Pop } from "@/components/motion";
import { Checkbox, Switch } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useNear } from "@/hooks/useNear";
import type { Lane } from "@/lib/laneMeta";
import { listInUse, putInList } from "@/lib/automationRules";
import { fold } from "@/lib/searchText";
import { playSound } from "@/lib/sounds";
import { useAutomation } from "@/stores/automation";
import { localeTag, t } from "@/i18n";
import { AUTOMATION_RISK_TEXT, SkinSource, useAutomationsOn } from "../client-tools/AutomationPanel";
import { laneName } from "./TeamColumn";

type Kind = "ban" | "pick";
const SLOTS = [0, 1, 2];

export function QuickAutomation({ lane, bans, onAll }: { lane: Lane | null; /** The mode has bans. */ bans: boolean; /** Opens every setting. */ onAll: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const on = useAutomationsOn();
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
  return (
    <div ref={box} data-sound="none" className="absolute right-[214px] top-[622px] z-20">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) playSound("spellsOpen");
          setOpen(!open);
        }}
        title={on > 0 ? t("{n} on", { n: on }) : undefined}
        className={`lol-btn relative h-[32px] w-[124px] justify-center !gap-[6px] !px-0 !py-0 font-display text-[13px] font-bold tracking-[0.05em] ${on > 0 ? "!text-gold-1" : ""}`}
      >
        <Zap size={12} className={on > 0 ? "fill-current text-teal-2" : ""} />
        {t("Automation")}
      </button>
      <Pop show={open} className="absolute bottom-[40px] right-[-192px] z-[150]">
        <Window
          lane={lane}
          bans={bans}
          onAll={() => {
            setOpen(false);
            onAll();
          }}
        />
      </Pop>
    </div>
  );
}

function Window({ lane, bans, onAll }: { lane: Lane | null; bans: boolean; onAll: () => void }) {
  const [choosing, setChoosing] = useState<{ kind: Kind; slot: number } | null>(null);
  return (
    <div className="w-[300px] border border-gold-4 bg-hex-black shadow-[0_0_24px_rgba(0,0,0,.6)]">
      <AutoHeight>
        <FadeSwitch id={choosing ? "list" : "switches"}>
          {choosing ? <Champions {...choosing} lane={lane} onBack={() => setChoosing(null)} /> : <Switches lane={lane} bans={bans} onAll={onAll} onChoose={(kind, slot) => setChoosing({ kind, slot })} />}
        </FadeSwitch>
      </AutoHeight>
    </div>
  );
}

function Row({ label, checked, onChange, children }: { label: string; checked: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="border-t border-hex-line px-[12px] py-[8px]">
      <label className="flex cursor-pointer items-center justify-between gap-[10px]">
        <span className={`text-[13px] leading-[20px] transition-colors duration-150 ${checked ? "text-gold-1" : "text-[#a09b8c]"}`}>{label}</span>
        <Switch checked={checked} onChange={onChange} />
      </label>
      {children && <Collapse open={checked}>{children}</Collapse>}
    </div>
  );
}

function Switches({ lane, bans, onAll, onChoose }: { lane: Lane | null; bans: boolean; onAll: () => void; onChoose: (kind: Kind, slot: number) => void }) {
  const a = useAutomation();
  return (
    <>
      <header className="flex h-[36px] items-center justify-between pl-[12px] pr-[8px]">
        <h3 className="flex items-center gap-[6px] font-display text-[14px] font-bold tracking-[0.03em] text-gold-1">
          {t("Automation")}
          <span title={t(AUTOMATION_RISK_TEXT)} className="flex text-[#c8553d]">
            <AlertTriangle size={12} aria-label={t(AUTOMATION_RISK_TEXT)} />
          </span>
        </h3>
        <button type="button" onClick={onAll} className="flex h-[24px] items-center gap-[5px] px-[5px] text-[12px] text-[#a09b8c] transition-colors duration-150 hover:text-gold-1">
          <SlidersHorizontal size={12} /> {t("All settings")}
        </button>
      </header>
      {bans && (
        <Row label={t("Auto-ban")} checked={a.autoBan} onChange={(autoBan) => a.set({ autoBan })}>
          <Slots kind="ban" lane={lane} onChoose={(slot) => onChoose("ban", slot)} />
        </Row>
      )}
      <Row label={t("Auto-pick")} checked={a.autoPick} onChange={(autoPick) => a.set({ autoPick })}>
        <Slots kind="pick" lane={lane} onChoose={(slot) => onChoose("pick", slot)} />
        <div className="pt-[8px]">
          <Checkbox checked={a.lockIn} onChange={(lockIn) => a.set({ lockIn })} label={t("Lock in immediately (otherwise only hover)")} />
        </div>
      </Row>
      <Row label={t("Auto summoner spells")} checked={a.autoSpells} onChange={(autoSpells) => a.set({ autoSpells })} />
      <Row label={t("Auto runes")} checked={a.autoRunes} onChange={(autoRunes) => a.set({ autoRunes })} />
      <Row label={t("Auto item set")} checked={a.autoItemSet} onChange={(autoItemSet) => a.set({ autoItemSet })} />
      <Row label={t("Auto skin")} checked={a.autoSkin} onChange={(autoSkin) => a.set({ autoSkin })}>
        <div className="pt-[8px]">
          <SkinSource />
        </div>
      </Row>
    </>
  );
}

/** The three choices in order; a press changes one. */
function Slots({ kind, lane, onChoose }: { kind: Kind; lane: Lane | null; onChoose: (slot: number) => void }) {
  const a = useAutomation();
  const champs = useChampions();
  const { ids, own } = listInUse(a, kind, lane);
  return (
    <div className="flex items-center gap-[8px] pt-[8px]">
      {SLOTS.map((i) => {
        const id = ids[i] ?? 0;
        const place = i === 0 ? t("First choice") : t("Backup {n}", { n: i });
        const label = id ? `${place}: ${champs?.get(id)?.name ?? ""}` : place;
        return (
          <button
            key={i}
            type="button"
            // The next free place takes the next champion: no gaps in the list.
            onClick={() => onChoose(Math.min(i, ids.length))}
            title={label}
            aria-label={label}
            className={`relative flex h-[38px] w-[38px] items-center justify-center border transition-colors duration-150 ${id ? "border-gold-4 hover:border-gold-2" : "border-dashed border-[#3c3c41] text-[#5b5a56] hover:border-gold-4 hover:text-gold-1"}`}
          >
            {id ? <ChampionIcon id={id} size={36} className={`!border-0 ${kind === "ban" ? "grayscale-[.6]" : ""}`} /> : <Plus size={14} />}
          </button>
        );
      })}
      <span className="min-w-0 flex-1 text-[11px] leading-[14px] text-[#a09b8c]">{ids.length === 0 ? t("Add a champion, or nothing happens.") : own && lane ? t("{lane} list", { lane: laneName(lane) }) : ""}</span>
    </div>
  );
}

function Champions({ kind, slot, lane, onBack }: { kind: Kind; slot: number; lane: Lane | null; onBack: () => void }) {
  const a = useAutomation();
  const champs = useChampions();
  const [query, setQuery] = useState("");
  const { ids } = listInUse(a, kind, lane);
  const all = useMemo(() => [...(champs?.values() ?? [])].filter((c) => c.id > 0).sort((x, y) => x.name.localeCompare(y.name, localeTag())), [champs]);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? all.filter((c) => fold(c.name).includes(q)) : all;
  }, [all, query]);
  const choose = (id: number) => {
    a.set(putInList(a, kind, lane, slot, id));
    onBack();
  };
  return (
    <>
      <header className="flex h-[36px] items-center gap-[8px] pl-[6px] pr-[8px]">
        <button type="button" onClick={onBack} aria-label={t("Back")} title={t("Back")} className="flex h-[24px] w-[24px] items-center justify-center text-[#a09b8c] transition-colors duration-150 hover:text-gold-1">
          <ArrowLeft size={14} />
        </button>
        <h3 className="min-w-0 flex-1 truncate font-display text-[14px] font-bold tracking-[0.03em] text-gold-1">
          {kind === "ban" ? t("Auto-ban") : t("Auto-pick")} · {slot === 0 ? t("First choice") : t("Backup {n}", { n: slot })}
        </h3>
        {ids[slot] ? (
          <button type="button" onClick={() => choose(0)} aria-label={t("Clear")} title={t("Clear")} className="flex h-[24px] w-[24px] items-center justify-center text-[#a09b8c] transition-colors duration-150 hover:text-[#e84057]">
            <Trash2 size={13} />
          </button>
        ) : null}
      </header>
      <div className="border-t border-hex-line p-[10px]">
        <label className="relative block">
          <Search size={12} className="absolute left-[9px] top-[8px] text-[#5b5a56]" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && shown[0] && choose(shown[0].id)}
            placeholder={t("Search")}
            aria-label={t("Search")}
            className="lol-input !h-[28px] w-full !pl-[28px] text-[12px]"
          />
        </label>
        <div className="mt-[8px] h-[212px] overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
          {shown.length === 0 && <p className="pt-[80px] text-center text-[12px] text-[#5b5a56]">{t("No champion found.")}</p>}
          <div className="grid grid-cols-6 gap-[4px]">
            {shown.map((c) => (
              <Tile key={c.id} id={c.id} name={c.name} at={ids.indexOf(c.id)} onClick={() => choose(c.id)} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function Tile({ id, name, at, onClick }: { id: number; name: string; /** Its place in the list, -1 when it isn't there. */ at: number; onClick: () => void }) {
  const [ref, near] = useNear<HTMLButtonElement>(at >= 0);
  return (
    <button ref={ref} type="button" onClick={onClick} title={name} aria-label={name} className={`relative aspect-square border transition-colors duration-150 ${at >= 0 ? "border-gold-2" : "border-transparent hover:border-gold-4"}`}>
      {near && <ChampionIcon id={id} size={39} className="!h-full !w-full !border-0" />}
      {at >= 0 && <span className="absolute bottom-0 right-0 bg-hex-black px-[3px] text-[10px] font-bold leading-[12px] text-gold-1">{at + 1}</span>}
    </button>
  );
}
