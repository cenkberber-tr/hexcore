// Automation: what Hexcore does by itself in the queue and in champion select. Hexcore Settings and
// champion select's assistant window show the same switches.
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { AlertTriangle, Ban, Bell, CircleCheckBig, Crosshair, DoorOpen, Flag, MessageSquareText, Route, Shirt, ShoppingBag, Sparkles, Swords, Wand2, X, type LucideIcon } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Collapse } from "@/components/motion";
import { LANES, type Lane } from "@/lib/laneMeta";
import { Checkbox, GameImage, Panel, Select, Toggle } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { useAutomation } from "@/stores/automation";
import { useQueueTimer } from "@/stores/queueTimer";
import { Box, Choice, Option } from "../panel/ui";
import { AutomationProfiles } from "./AutomationProfiles";
import { NumberField } from "./NumberField";
import { POSITION_LABEL, PositionIcon } from "./PlayScreen";
import { QueueTimers } from "./QueueTimers";
import { t, tk } from "@/i18n";

export const AUTOMATION_RISK_TEXT = tk(
  "Automation acts in the client for you. Riot may treat this as breaking its rules, and your account could be penalized. Use it at your own risk. Everything here is off until you turn it on.",
);

interface SpellInfo {
  id: number;
  name: string;
  gameModes: string[];
  iconPath?: string;
}

/** Three ordered champion choices, side by side where there is room; the first available one is used. */
function ChampionSlots({ value, onChange, wide }: { value: number[]; onChange: (ids: number[]) => void; wide: boolean }) {
  const champs = useChampions();
  const options = useMemo(
    () => [...(champs?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name, "tr")),
    [champs],
  );
  const champOptions = useMemo(
    () => options.map((c) => ({ value: String(c.id), label: c.name })),
    [options],
  );
  return (
    <div className={wide ? "grid grid-cols-3 gap-3" : "flex flex-col gap-2"}>
      {[0, 1, 2].map((i) => {
        const id = value[i] ?? 0;
        const placeholderLabel = i === 0 ? t("First choice") : t("Backup {n}", { n: i });
        return (
          <div key={i} className={wide ? "relative flex flex-col items-center gap-2 border border-hex-line bg-hex-black/40 px-2 pb-2 pt-3" : "flex items-center gap-2"}>
            <ChampionIcon id={id} size={wide ? 48 : 32} />
            <Select
              size="sm"
              className={wide ? "w-full" : "min-w-0 flex-1"}
              aria-label={placeholderLabel}
              value={String(id)}
              onChange={(v) => {
                const next = [...value];
                next[i] = Number(v);
                // Keep the list compact: empty slots are dropped, order is preserved.
                onChange(next.filter((x) => x > 0));
              }}
              options={[{ value: "0", label: placeholderLabel }, ...champOptions]}
            />
            {id > 0 && (
              <button
                type="button"
                onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                title={t("Clear")}
                aria-label={t("Clear")}
                className={`inline-flex shrink-0 items-center justify-center text-grey-2 transition-colors hover:text-loss ${wide ? "absolute right-1 top-1 h-6 w-6" : "h-8 w-8 border border-hex-line bg-hex-black/70 hover:border-loss"}`}
              >
                <X size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The pick or ban list, with one for each lane beside the general one while those are on. */
function LaneSlots({ kind, wide }: { kind: "pick" | "ban"; wide: boolean }) {
  const a = useAutomation();
  const lanes = a.laneLists;
  const [chosen, setLane] = useState<Lane | null>(null);
  const lane = lanes ? chosen : null;
  const [general, own] = kind === "pick" ? (["pickChampions", "lanePicks"] as const) : (["banChampions", "laneBans"] as const);
  const list = lane ? (a[own][lane] ?? []) : a[general];
  return (
    <div className="flex flex-col">
      <Collapse open={lanes}>
        <div className="flex pb-2" role="group" aria-label={t("Lane")}>
          {[null, ...LANES].map((x) => {
            const label = x ? t(POSITION_LABEL[x.toUpperCase()]!) : t("Every lane");
            return (
              <button
                key={x ?? "all"}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={lane === x}
                onClick={() => setLane(x)}
                className={`relative -ml-px flex h-[28px] flex-1 items-center justify-center border text-[11px] transition-colors duration-150 first:ml-0 ${lane === x ? "z-[1] border-gold-3 bg-gold-6/60 text-gold-1" : "border-hex-line2 text-grey-1 hover:text-gold-1"}`}
              >
                {x ? <PositionIcon position={x.toUpperCase()} size={16} light={lane === x} /> : t("General")}
                {x && !!a[own][x]?.length && <span aria-hidden className="absolute right-[4px] top-[4px] h-[4px] w-[4px] rotate-45 bg-gold-3" />}
              </button>
            );
          })}
        </div>
      </Collapse>
      <ChampionSlots wide={wide} value={list} onChange={(ids) => a.set(lane ? { [own]: { ...a[own], [lane]: ids } } : { [general]: ids })} />
      <Collapse open={!!lane && list.length === 0}>
        <p className="pt-2 text-[12px] text-grey-faint">{t("Empty: the general list is used on this lane.")}</p>
      </Collapse>
    </div>
  );
}

function ChatSettings() {
  const a = useAutomation();
  return (
    <div className="flex flex-col gap-2">
      <textarea
        className="lol-input min-h-[64px] w-full px-2 py-1.5 text-[12px]"
        placeholder={t("One message per line")}
        value={a.chatLines}
        onChange={(e) => a.set({ chatLines: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-2">
        <NumberField label={t("Wait before the first message")} unit={t("ms")} value={a.chatDelay} min={0} max={60000} step={100} onChange={(chatDelay) => a.set({ chatDelay })} />
        <NumberField label={t("Wait between messages")} unit={t("ms")} value={a.chatInterval} min={0} max={60000} step={100} onChange={(chatInterval) => a.set({ chatInterval })} />
        <NumberField label={t("Send the lines")} unit={t("times")} value={a.chatRepeat} min={1} max={20} onChange={(chatRepeat) => a.set({ chatRepeat })} />
        <NumberField label={t("Typing speed (0 = instant)")} unit={t("chars/s")} value={a.chatCps} min={0} max={50} onChange={(chatCps) => a.set({ chatCps })} />
      </div>
    </div>
  );
}

/** Which of your skins the automatic choice takes; shared with champion select's small window. */
export function SkinSource() {
  const from = useAutomation((a) => a.autoSkinFrom);
  return (
    <>
      <Choice
        label={t("Auto skin")}
        value={from}
        onChange={(autoSkinFrom) => useAutomation.getState().set({ autoSkinFrom })}
        options={[
          { id: "favorites", label: t("Favorites") },
          { id: "random", label: t("Random") },
        ]}
      />
      <p className="pt-[6px] text-[12px] leading-[16px] text-grey-faint">
        {from === "favorites" ? t("One of the skins you starred. A champion without one keeps the client's choice.") : t("Any skin you own for the champion, a new one each game.")}
      </p>
    </>
  );
}

/** A switch: with its icon on the panel's page, plain in the narrow columns of champion select. */
const Switchable = ({ wide, icon, ...row }: { wide: boolean; icon: LucideIcon } & ComponentProps<typeof Toggle>) => (wide ? <Option icon={icon} label={row.label} detail={row.detail} checked={row.checked} onChange={row.onChange} /> : <Toggle {...row} />);

/** Every switch with its own options under it, for the page's panels and the drawer's list. */
function useAutomationParts(wide: boolean) {
  const a = useAutomation();
  const { data: spells } = useGameData<SpellInfo[]>("summoner-spells.json");
  const srSpells = useMemo(
    () => (spells ?? []).filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC")).sort((x, y) => x.name.localeCompare(y.name, "tr")),
    [spells],
  );
  const spellById = useMemo(() => new Map((spells ?? []).map((s) => [s.id, s])), [spells]);

  const under = wide ? "pb-[14px] pl-[66px] pr-[16px]" : "pb-3";

  return {
    accept: (
      <div>
        <Switchable
          wide={wide}
          icon={CircleCheckBig}
          label={t("Auto-accept matches")}
          detail={t("Accepts the match-found prompt after a short delay.")}
          checked={a.autoAccept}
          onChange={(v) => a.set({ autoAccept: v })}
        />
        <Collapse open={a.autoAccept}>
          <div className={`flex items-center gap-2 text-[12px] text-grey-muted ${under}`}>
            {t("Delay")}
            <Select
              size="sm"
              className="w-24"
              aria-label={t("Delay")}
              value={String(a.acceptDelay)}
              onChange={(v) => a.set({ acceptDelay: Number(v) })}
              options={[0, 1, 2, 3, 5, 8].map((s) => ({ value: String(s), label: t("{n} s", { n: s }) }))}
            />
          </div>
        </Collapse>
      </div>
    ),
    ban: (
      <div>
        <Switchable
          wide={wide}
          icon={Ban}
          label={t("Auto-ban")}
          detail={t("Bans the first champion from your list that isn't banned, picked or wanted by a teammate.")}
          checked={a.autoBan}
          // Turning it on (again) starts from the defaults: an empty list.
          onChange={(v) => a.set(v ? { autoBan: true, banChampions: [], laneBans: {} } : { autoBan: false })}
        />
        <Collapse open={a.autoBan}>
          <div className={under}>
            <LaneSlots wide={wide} kind="ban" />
          </div>
        </Collapse>
      </div>
    ),
    pick: (
      <div>
        <Switchable
          wide={wide}
          icon={Crosshair}
          label={t("Auto-pick")}
          detail={t("Picks the first champion from your list that you own and is still available.")}
          checked={a.autoPick}
          // Turning auto-pick on (again) starts from the defaults: empty list, lock in ticked, no dodge.
          onChange={(v) => a.set(v ? { autoPick: true, pickChampions: [], lanePicks: {}, lockIn: true, dodgeIfPickBanned: false } : { autoPick: false })}
        />
        <Collapse open={a.autoPick}>
          <div className={`flex flex-col gap-2.5 ${under}`}>
            <LaneSlots wide={wide} kind="pick" />
            <Checkbox
              checked={a.lockIn}
              onChange={(lockIn) => a.set({ lockIn })}
              label={t("Lock in immediately (otherwise only hover)")}
            />
            <Checkbox
              alignTop
              checked={a.dodgeIfPickBanned}
              onChange={(dodgeIfPickBanned) => a.set({ dodgeIfPickBanned })}
              label={t("Dodge if my first choice gets banned")}
              detail={t("Leaves champion select right away, with the usual dodge penalty. In modes without a quit button (e.g. ARAM) the client is closed to leave, and Hexcore's sign-in screen opens.")}
            />
          </div>
        </Collapse>
      </div>
    ),
    lanes: (
      <Collapse open={a.autoBan || a.autoPick}>
        <Switchable
          wide={wide}
          icon={Route}
          label={t("Lists for each lane")}
          detail={t("The pick and ban lists get one of their own for each lane. A lane without one uses the general list.")}
          checked={a.laneLists}
          onChange={(laneLists) => a.set({ laneLists })}
        />
      </Collapse>
    ),
    spells: (
      <div>
        <Switchable
          wide={wide}
          icon={Wand2}
          label={t("Auto summoner spells")}
          detail={t("Sets your summoner spells when champion select starts.")}
          checked={a.autoSpells}
          onChange={(v) => a.set({ autoSpells: v })}
        />
        <Collapse open={a.autoSpells}>
          <div className={`grid grid-cols-2 gap-2 ${under}`}>
            {(["spell1", "spell2"] as const).map((k, idx) => {
              const sp = spellById.get(a[k]);
              return (
                <div key={k} className="flex items-center gap-1.5">
                  <div className="h-7 w-7 shrink-0 overflow-hidden border border-gold-5 bg-hex-black">
                    {sp?.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)} alt={sp.name} className="h-full w-full" />}
                  </div>
                  <Select
                    size="sm"
                    className="min-w-0 flex-1"
                    aria-label={`${t("Auto summoner spells")} ${idx + 1}`}
                    value={String(a[k])}
                    onChange={(val) => {
                      const v = Number(val);
                      const other = k === "spell1" ? "spell2" : "spell1";
                      // Picking the other slot's spell swaps them, like the client does.
                      a.set(v === a[other] ? { [k]: v, [other]: a[k] } : { [k]: v });
                    }}
                    options={srSpells.map((s) => ({ value: String(s.id), label: s.name }))}
                  />
                </div>
              );
            })}
          </div>
        </Collapse>
      </div>
    ),
    runes: (
      <Switchable
        wide={wide}
        icon={Sparkles}
        label={t("Auto runes")}
        detail={t("Puts on the runes that suit your champion, your lane opponent and both teams best, and follows the picks as they show. Your own pages are never changed. Runes you choose or edit yourself stay.")}
        checked={a.autoRunes}
        onChange={(v) => a.set({ autoRunes: v })}
      />
    ),
    items: (
      <Switchable
        wide={wide}
        icon={ShoppingBag}
        label={t("Auto item set")}
        detail={t("After you lock in, writes the suggested items (against your lane opponent and the enemy team) as an item set named \"Hexcore\", shown in the in-game shop. Your own item sets stay as they are.")}
        checked={a.autoItemSet}
        onChange={(v) => a.set({ autoItemSet: v })}
      />
    ),
    skin: (
      <div>
        <Switchable
          wide={wide}
          icon={Shirt}
          label={t("Auto skin")}
          detail={t("Once a champion is yours, puts on one of the skins you own for it. One you choose yourself stays. While Rose is connected it does nothing.")}
          checked={a.autoSkin}
          onChange={(v) => a.set({ autoSkin: v })}
        />
        <Collapse open={a.autoSkin}>
          <div className={under}>
            <SkinSource />
          </div>
        </Collapse>
      </div>
    ),
    chat: (
      <div>
        <Switchable
          wide={wide}
          icon={MessageSquareText}
          label={t("Auto chat message")}
          detail={t("Writes your lines in the champion select chat when it starts. Teammates see them; spamming can get you reported and chat-restricted.")}
          checked={a.autoChat}
          onChange={(v) => a.set({ autoChat: v })}
        />
        <Collapse open={a.autoChat}>
          <div className={under}>
            <ChatSettings />
          </div>
        </Collapse>
      </div>
    ),
  };
}

/** Which of the panel's switches count as on. */
const SWITCHES = ["autoAccept", "autoBan", "autoPick", "autoSpells", "autoRunes", "autoItemSet", "autoSkin", "autoChat"] as const;

/** How many of them work now. */
export const useAutomationsOn = () => useAutomation((a) => SWITCHES.filter((k) => a[k]).length);

/** By the moment they act, for champion select's assistant window. */
export function AutomationPanel() {
  const parts = useAutomationParts(false);
  return (
    <div className="grid grid-cols-2 items-start gap-[18px]">
      <div className="flex min-w-0 flex-col gap-[18px]">
        <Panel title={t("Bans and picks")} bodyClassName="divide-y divide-hex-line px-4 py-1">
          {parts.ban}
          {parts.pick}
          {parts.lanes}
        </Panel>
        <Panel title={t("Queue and chat")} bodyClassName="divide-y divide-hex-line px-4 py-1">
          {parts.accept}
          {parts.chat}
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-[18px]">
        <Panel title={t("Once you have a champion")} bodyClassName="divide-y divide-hex-line px-4 py-1">
          {parts.runes}
          {parts.spells}
          {parts.items}
          {parts.skin}
        </Panel>
      </div>
    </div>
  );
}

/** Turns off everything that works by itself, a running timer too; at the page's head. */
export function TurnAllOff() {
  const a = useAutomation();
  const timing = useQueueTimer((s) => !!s.run);
  const any = timing || SWITCHES.some((k) => a[k]);
  return (
    <button
      type="button"
      className="lol-btn-ghost lol-btn-sm shrink-0"
      disabled={!any}
      onClick={() => {
        a.set(Object.fromEntries(SWITCHES.map((k) => [k, false])));
        useQueueTimer.getState().stop();
      }}
    >
      {t("Turn all off")}
    </button>
  );
}

/** One moment of a game's start: its place on the line, lit while something works then. */
function Step({ icon: Icon, title, on, last = false, children }: { icon: LucideIcon; title: string; on: boolean; last?: boolean; children: ReactNode }) {
  return (
    <section className={`relative pl-[54px] ${last ? "" : "pb-[22px]"}`}>
      {!last && <span aria-hidden className="absolute bottom-0 left-[17px] top-[40px] w-px bg-gradient-to-b from-gold-5 to-gold-5/40" />}
      <span aria-hidden className={`absolute left-0 top-0 flex h-[35px] w-[35px] items-center justify-center rounded-full border transition-colors duration-200 ${on ? "border-gold-2 bg-gold-6 text-gold-1" : "border-gold-5 bg-hex-black text-grey-1"}`}>
        <Icon size={16} strokeWidth={1.9} />
      </span>
      <h3 className={`mb-[8px] flex h-[35px] items-center font-display text-[15px] font-bold tracking-[0.03em] transition-colors duration-200 ${on ? "text-gold-1" : "text-gold-soft"}`}>{title}</h3>
      <Box>{children}</Box>
    </section>
  );
}

/** The Automation page: profiles, then what works by itself along a line, in the order it happens. */
export function AutomationPage() {
  const a = useAutomation();
  const parts = useAutomationParts(true);
  return (
    <div className="flex flex-col gap-[22px]">
      <p className="flex items-start gap-[10px] border border-loss/40 bg-loss/[0.07] px-[14px] py-[10px] text-[12px] leading-[17px] text-[#e8b4b4]">
        <AlertTriangle size={15} className="mt-[1px] shrink-0 text-loss" />
        {t(AUTOMATION_RISK_TEXT)}
      </p>
      <AutomationProfiles />
      <div>
        <Step icon={Bell} title={t("A match is found")} on={a.autoAccept}>
          {parts.accept}
        </Step>
        <Step icon={DoorOpen} title={t("Champion select opens")} on={a.autoSpells || a.autoChat}>
          {parts.spells}
          {parts.chat}
        </Step>
        <Step icon={Swords} title={t("Your ban and your pick")} on={a.autoBan || a.autoPick}>
          {parts.ban}
          {parts.pick}
          {parts.lanes}
        </Step>
        <Step icon={Flag} title={t("You have a champion")} on={a.autoRunes || a.autoItemSet || a.autoSkin} last>
          {parts.runes}
          {parts.items}
          {parts.skin}
        </Step>
      </div>
      <QueueTimers />
    </div>
  );
}
