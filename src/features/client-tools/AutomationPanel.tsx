import { useMemo } from "react";
import { X } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Checkbox, GameImage, Select, Toggle } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { useAutomation } from "@/stores/automation";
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

/** Three ordered champion choices; the first available one is used. */
function ChampionSlots({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) {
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
    <div className="flex flex-col gap-2">
      {[0, 1, 2].map((i) => {
        const id = value[i] ?? 0;
        const placeholderLabel = i === 0 ? t("First choice") : t("Backup {n}", { n: i });
        return (
          <div key={i} className="flex items-center gap-2">
            <ChampionIcon id={id} size={32} />
            <Select
              size="sm"
              className="min-w-0 flex-1"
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
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-hex-line bg-hex-black/70 text-grey-2 transition-colors hover:border-loss hover:text-loss"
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

/** A number field with a unit; empty or invalid input keeps the last value. */
function NumberField({ label, value, unit, min, max, step = 1, onChange }: { label: string; value: number; unit: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-grey-muted">
      {label}
      <span className="flex items-center gap-1.5">
        <input
          type="number"
          className="lol-input h-8 w-full min-w-0 px-2 text-[12px]"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
        />
        <span className="shrink-0 text-grey-faint">{unit}</span>
      </span>
    </label>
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

export function AutomationPanel() {
  const a = useAutomation();
  const { data: spells } = useGameData<SpellInfo[]>("summoner-spells.json");
  const srSpells = useMemo(
    () => (spells ?? []).filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC")).sort((x, y) => x.name.localeCompare(y.name, "tr")),
    [spells],
  );
  const spellById = useMemo(() => new Map((spells ?? []).map((s) => [s.id, s])), [spells]);

  return (
    <div className="flex flex-col gap-1 px-4 py-1.5">
      <div className="divide-y divide-hex-line">
        <div>
          <Toggle
            label={t("Auto-accept matches")}
            detail={t("Accepts the match-found prompt after a short delay.")}
            checked={a.autoAccept}
            onChange={(v) => a.set({ autoAccept: v })}
          />
          {a.autoAccept && (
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
          )}
        </div>

        <div>
          <Toggle
            label={t("Auto-ban")}
            detail={t("Bans the first champion from your list that isn't banned, picked or wanted by a teammate.")}
            checked={a.autoBan}
            // Turning it on (again) starts from the defaults: an empty list.
            onChange={(v) => a.set(v ? { autoBan: true, banChampions: [] } : { autoBan: false })}
          />
          {a.autoBan && (
            <div className="pb-3">
              <ChampionSlots value={a.banChampions} onChange={(banChampions) => a.set({ banChampions })} />
            </div>
          )}
        </div>

        <div>
          <Toggle
            label={t("Auto-pick")}
            detail={t("Picks the first champion from your list that you own and is still available.")}
            checked={a.autoPick}
            // Turning auto-pick on (again) starts from the defaults: empty list, lock in ticked, no dodge.
            onChange={(v) => a.set(v ? { autoPick: true, pickChampions: [], lockIn: true, dodgeIfPickBanned: false } : { autoPick: false })}
          />
          {a.autoPick && (
            <div className="flex flex-col gap-2.5 pb-3">
              <ChampionSlots value={a.pickChampions} onChange={(pickChampions) => a.set({ pickChampions })} />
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
          )}
        </div>

        <div>
          <Toggle
            label={t("Auto summoner spells")}
            detail={t("Sets your summoner spells when champion select starts.")}
            checked={a.autoSpells}
            onChange={(v) => a.set({ autoSpells: v })}
          />
          {a.autoSpells && (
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
          )}
        </div>

        <Toggle
          label={t("Auto runes")}
          detail={t("After you lock in, writes this patch's best runes for your champion (most played pages, best win rate) to a page named \"Hexcore\", and updates them against your lane opponent once it is picked. It never overwrites your own pages.")}
          checked={a.autoRunes}
          onChange={(v) => a.set({ autoRunes: v })}
        />

        <Toggle
          label={t("Auto item set")}
          detail={t("After you lock in, writes the suggested items (against your lane opponent and the enemy team) as an item set named \"Hexcore\", shown in the in-game shop. Your own item sets stay as they are.")}
          checked={a.autoItemSet}
          onChange={(v) => a.set({ autoItemSet: v })}
        />

        <div>
          <Toggle
            label={t("Auto chat message")}
            detail={t("Writes your lines in the champion select chat when it starts. Teammates see them; spamming can get you reported and chat-restricted.")}
            checked={a.autoChat}
            onChange={(v) => a.set({ autoChat: v })}
          />
          {a.autoChat && <ChatSettings />}
        </div>
      </div>
    </div>
  );
}
