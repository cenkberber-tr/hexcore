// Automation: what Hexcore does by itself in the queue and in champion select. Settings and
// champion select's assistant window show the same switches.
import { useMemo, useState, type ComponentProps } from "react";
import { AlertTriangle, Ban, CircleCheckBig, Crosshair, Layers, MessageSquareText, Route, ShoppingBag, Sparkles, Star, Wand2, X, type LucideIcon } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Collapse } from "@/components/motion";
import { LANES, type Lane } from "@/lib/laneMeta";
import { Checkbox, GameImage, Panel, Select, Toggle } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { useAutomation } from "@/stores/automation";
import { useQueueTimer } from "@/stores/queueTimer";
import { Box, Option } from "../panel/ui";
import { AramList, AramMost } from "./AramTake";
import { NumberField } from "./NumberField";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { AutomationTimer } from "./AutomationTimer";
import { t, tk } from "@/i18n";

export const AUTOMATION_RISK_TEXT = tk(
  "Riot may treat automation as breaking its rules and penalize your account. Use it at your own risk.",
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

/** A switch: with its icon on the panel's page, plain in the narrow columns of champion select. */
const Switchable = ({ wide, icon, ...row }: { wide: boolean; icon: LucideIcon } & ComponentProps<typeof Toggle>) => (wide ? <Option icon={icon} label={row.label} detail={row.detail} checked={row.checked} onChange={row.onChange} /> : <Toggle {...row} />);

/** Every switch with its own options under it, for the page's panels and the drawer's list. */
function useAutomationParts(wide: boolean, bans = true) {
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
          detail={t("Bans the first champion on your list that nobody has banned, picked or wants.")}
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
            {bans && (
              <Checkbox
                alignTop
                checked={a.dodgeIfPickBanned}
                onChange={(dodgeIfPickBanned) => a.set({ dodgeIfPickBanned })}
                label={t("Dodge if my first choice gets banned")}
                detail={t("Leaves champion select right away, with the usual dodge penalty. In modes without a quit button (e.g. ARAM) the client is closed to leave, and Hexcore's sign-in screen opens.")}
              />
            )}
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
        detail={t("Puts on the best runes for your champion and both teams. While it is on, runes can't be edited in champion select.")}
        checked={a.autoRunes}
        onChange={(v) => a.set({ autoRunes: v })}
      />
    ),
    items: (
      <Switchable
        wide={wide}
        icon={ShoppingBag}
        label={t("Auto item set")}
        detail={t("Writes the suggested items as the set \"Hexcore\" in the in-game shop. Your own sets stay as they are.")}
        checked={a.autoItemSet}
        onChange={(v) => a.set({ autoItemSet: v })}
      />
    ),
    aram: (
      <div>
        <Switchable
          wide={wide}
          icon={Layers}
          label={t("Take my champions in ARAM")}
          detail={t("Takes a champion on your list as soon as it is dealt to you or lies on the bench. The first on the list goes first.")}
          checked={a.aramTake}
          onChange={(aramTake) => a.set({ aramTake })}
        />
        <Collapse open={a.aramTake}>
          <div className={under}>
            <AramList />
          </div>
        </Collapse>
      </div>
    ),
    aramMost: (
      <div>
        <Switchable
          wide={wide}
          icon={Star}
          label={t("Take my most played in ARAM")}
          detail={t("Takes the champion you have the most mastery points on. With your own list on, that goes first.")}
          checked={a.aramMost}
          onChange={(aramMost) => a.set({ aramMost })}
        />
        <Collapse open={a.aramMost}>
          <div className={under}>
            <AramMost />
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
          detail={t("Writes your lines in the chat when champion select starts. Spamming can get you reported.")}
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
const SWITCHES = ["autoAccept", "autoBan", "autoPick", "autoSpells", "autoRunes", "autoItemSet", "autoChat", "aramTake", "aramMost"] as const;

/** How many of them work in champion select now; a match is accepted before it. */
export const useAutomationsOn = () => useAutomation((a) => SWITCHES.filter((k) => k !== "autoAccept" && a[k]).length);

/** What the mode of a champion select has: what it hasn't isn't offered there. */
export interface DraftHas {
  bans: boolean;
  picks: boolean;
  lanes: boolean;
  runes: boolean;
  items: boolean;
  /** Champions lie on a bench (ARAM). */
  bench: boolean;
}

/** For champion select's assistant window: only what the mode has and what still can act in a draft. */
export function AutomationPanel({ has }: { has: DraftHas }) {
  const parts = useAutomationParts(false, has.bans);
  // In ARAM the two switches of its own do this; shown while it is on, or it would act unseen.
  const picking = useAutomation((a) => a.autoPick);
  const list = "divide-y divide-hex-line px-4 py-1";
  return (
    <div className="grid grid-cols-2 items-start gap-[18px]">
      <Panel bodyClassName={list}>
        {has.bench && parts.aram}
        {has.bench && parts.aramMost}
        {has.bans && parts.ban}
        {has.picks && (!has.bench || picking) && parts.pick}
        {has.lanes && parts.lanes}
      </Panel>
      <Panel bodyClassName={list}>
        {parts.spells}
        {has.runes && parts.runes}
        {has.items && parts.items}
        {parts.chat}
      </Panel>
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

const Risk = () => (
  <p className="flex items-center gap-[8px] text-[12px] leading-[17px] text-grey-muted">
    <AlertTriangle size={14} className="shrink-0 text-loss" />
    {t(AUTOMATION_RISK_TEXT)}
  </p>
);

/** Settings › Automation: every switch in one list, its options under it, and the timer. */
export function AutomationPage() {
  const parts = useAutomationParts(true);
  return (
    <div className="flex flex-col gap-[14px]">
      <Risk />
      <Box>
        {parts.accept}
        {parts.ban}
        {parts.pick}
        {parts.lanes}
        {parts.aram}
        {parts.aramMost}
        {parts.spells}
        {parts.runes}
        {parts.items}
        {parts.chat}
      </Box>
      <AutomationTimer />
    </div>
  );
}

/** Tools › Automation: the same on a whole page, champions on the left and what goes with them on the right. */
export function AutomationBoard() {
  const parts = useAutomationParts(true);
  return (
    <div className="flex flex-col gap-[14px]">
      <Risk />
      <div className="grid grid-cols-2 items-start gap-[14px]">
        <Box>
          {parts.ban}
          {parts.pick}
          {parts.lanes}
          {parts.aram}
          {parts.aramMost}
        </Box>
        <Box>
          {parts.accept}
          {parts.spells}
          {parts.runes}
          {parts.items}
          {parts.chat}
        </Box>
      </div>
      <AutomationTimer />
    </div>
  );
}
