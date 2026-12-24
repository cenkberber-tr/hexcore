// Automation: what Hexcore does by itself in the queue and in champion select. The Hexcore Panel and
// the tools drawer in champion select show the same switches.
import { useMemo, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Collapse } from "@/components/motion";
import { PremiumOnly } from "@/components/Premium";
import { LANES, type Lane } from "@/lib/laneMeta";
import { useFeature } from "@/stores/premium";
import { Checkbox, GameImage, Panel, Select, Toggle } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { useAutomation } from "@/stores/automation";
import { useQueueTimer } from "@/stores/queueTimer";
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
  const lanes = useFeature("laneLists") && a.laneLists;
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
    <div className="flex flex-col gap-2 pb-3">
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

/** Every switch with its own options under it, for the page's panels and the drawer's list. */
function useAutomationParts(wide: boolean) {
  const a = useAutomation();
  const { data: spells } = useGameData<SpellInfo[]>("summoner-spells.json");
  const srSpells = useMemo(
    () => (spells ?? []).filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC")).sort((x, y) => x.name.localeCompare(y.name, "tr")),
    [spells],
  );
  const spellById = useMemo(() => new Map((spells ?? []).map((s) => [s.id, s])), [spells]);

  const open = { laneLists: useFeature("laneLists"), autoItemSet: useFeature("autoItemSet"), autoChat: useFeature("autoChat") };

  return {
    accept: (
      <div>
        <Toggle
          label={t("Auto-accept matches")}
          detail={t("Accepts the match-found prompt after a short delay.")}
          checked={a.autoAccept}
          onChange={(v) => a.set({ autoAccept: v })}
        />
        <Collapse open={a.autoAccept}>
          <div className="flex items-center gap-2 pb-3 text-[12px] text-grey-muted">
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
        <Toggle
          label={t("Auto-ban")}
          detail={t("Bans the first champion from your list that isn't banned, picked or wanted by a teammate.")}
          checked={a.autoBan}
          // Turning it on (again) starts from the defaults: an empty list.
          onChange={(v) => a.set(v ? { autoBan: true, banChampions: [], laneBans: {} } : { autoBan: false })}
        />
        <Collapse open={a.autoBan}>
          <div className="pb-3">
            <LaneSlots wide={wide} kind="ban" />
          </div>
        </Collapse>
      </div>
    ),
    pick: (
      <div>
        <Toggle
          label={t("Auto-pick")}
          detail={t("Picks the first champion from your list that you own and is still available.")}
          checked={a.autoPick}
          // Turning auto-pick on (again) starts from the defaults: empty list, lock in ticked, no dodge.
          onChange={(v) => a.set(v ? { autoPick: true, pickChampions: [], lanePicks: {}, lockIn: true, dodgeIfPickBanned: false } : { autoPick: false })}
        />
        <Collapse open={a.autoPick}>
          <div className="flex flex-col gap-2.5 pb-3">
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
              detail={t("Leaves champion select right away, with the usual dodge penalty. In modes without a quit button (e.g. ARAM) the client is closed and reopened to leave.")}
            />
          </div>
        </Collapse>
      </div>
    ),
    lanes: (
      <Collapse open={a.autoBan || a.autoPick}>
        <PremiumOnly id="laneLists">
          <Toggle
            label={t("Lists for each lane")}
            detail={t("The pick and ban lists get one of their own for each lane. A lane without one uses the general list.")}
            checked={a.laneLists && open.laneLists}
            onChange={(laneLists) => a.set({ laneLists })}
          />
        </PremiumOnly>
      </Collapse>
    ),
    spells: (
      <div>
        <Toggle
          label={t("Auto summoner spells")}
          detail={t("Sets your summoner spells when champion select starts.")}
          checked={a.autoSpells}
          onChange={(v) => a.set({ autoSpells: v })}
        />
        <Collapse open={a.autoSpells}>
          <div className="grid grid-cols-2 gap-2 pb-3">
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
      <Toggle
        label={t("Auto runes")}
        detail={t("After you lock in, writes this patch's best runes for your champion (most played pages, best win rate) to a page named \"Hexcore\", and updates them against your lane opponent once it is picked. It never overwrites your own pages.")}
        checked={a.autoRunes}
        onChange={(v) => a.set({ autoRunes: v })}
      />
    ),
    items: (
      <PremiumOnly id="autoItemSet"><Toggle
        label={t("Auto item set")}
        detail={t("After you lock in, writes the suggested items (against your lane opponent and the enemy team) as an item set named \"Hexcore\", shown in the in-game shop. Your own item sets stay as they are.")}
        checked={a.autoItemSet && open.autoItemSet}
        onChange={(v) => a.set({ autoItemSet: v })}
      /></PremiumOnly>
    ),
    chat: (
      <PremiumOnly id="autoChat">
        <Toggle
          label={t("Auto chat message")}
          detail={t("Writes your lines in the champion select chat when it starts. Teammates see them; spamming can get you reported and chat-restricted.")}
          checked={a.autoChat && open.autoChat}
          onChange={(v) => a.set({ autoChat: v })}
        />
        <Collapse open={a.autoChat && open.autoChat}>
          <ChatSettings />
        </Collapse>
      </PremiumOnly>
    ),
  };
}

/** One list, for champion select's tools drawer. */
export function AutomationPanel() {
  const parts = useAutomationParts(false);
  return (
    <div className="divide-y divide-hex-line px-4 py-1.5">
      {Object.entries(parts).map(([key, part]) => (
        <div key={key}>{part}</div>
      ))}
    </div>
  );
}

/** Which of the panel's switches count as on. */
const SWITCHES = ["autoAccept", "autoBan", "autoPick", "autoSpells", "autoRunes", "autoItemSet", "autoChat"] as const;

/** The Automation page: what happens in the queue and the draft on the left, what is set up for the game on the right. */
export function AutomationPage() {
  const a = useAutomation();
  const parts = useAutomationParts(true);
  const timing = useQueueTimer((s) => !!s.run);
  const on = SWITCHES.filter((k) => a[k]).length + (timing ? 1 : 0);
  const allOff = () => {
    a.set(Object.fromEntries(SWITCHES.map((k) => [k, false])));
    useQueueTimer.getState().stop();
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 border border-loss/50 bg-loss/10 px-4 py-2.5 text-[12px] leading-[17px] text-[#f2c4c4]">
        <AlertTriangle size={16} className="shrink-0 text-loss" />
        <p className="min-w-0 flex-1">{t(AUTOMATION_RISK_TEXT)}</p>
        <button type="button" className="lol-btn-ghost lol-btn-sm shrink-0" disabled={on === 0} onClick={allOff}>
          {t("Turn all off")}
        </button>
      </div>
      <AutomationProfiles />
      <div className="grid grid-cols-2 items-start gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={t("Queue and draft")} bodyClassName="divide-y divide-hex-line px-4 py-1">
            {parts.accept}
            {parts.ban}
            {parts.pick}
            {parts.lanes}
          </Panel>
          <Panel title={t("Chat")} bodyClassName="px-4 py-1">
            {parts.chat}
          </Panel>
        </div>
        <Panel title={t("Spells, runes and items")} bodyClassName="divide-y divide-hex-line px-4 py-1">
          {parts.spells}
          {parts.runes}
          {parts.items}
        </Panel>
      </div>
      <PremiumOnly id="queueTimers">
        <QueueTimers />
      </PremiumOnly>
    </div>
  );
}
