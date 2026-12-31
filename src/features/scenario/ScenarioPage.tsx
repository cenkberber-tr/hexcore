// Scenario builder: pick a champion, level, items, runes and situations
// (stacks, toggles, custom bonuses) and see the resulting stats, ability
// damage, a combo against a target, and how two scenarios compare.
// Math: src/lib/scenario.ts. Data: game files (CommunityDragon), Data Dragon.
import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Copy, Crosshair, FlaskConical, Plus, RotateCcw, Swords, Trash2, X } from "lucide-react";
import { EmptyState, GameImage, InlineError, PageHeader, Panel, Select, Spinner, Tabs } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { useItems, useTooltipPack } from "@/hooks/useItems";
import { useGameData, loadGameData } from "@/lib/gameData";
import { ddImg, type DDChampion } from "@/lib/ddragon";
import { lcuAssetUrl } from "@/lib/assets";
import { loadChampionBin, splitName, type ChampionBin } from "@/lib/championBin";
import { calcLabelTr } from "@/lib/calcNames";
import { autoCount, itemProcs, RUNE_TRIGGERS, triggerText, type ItemProc, type Trigger } from "@/lib/comboProcs";
import type { TooltipPack } from "@/lib/itemTooltips";
import { loadItems, type Item, type StatKey } from "@/lib/items";
import { abilityRows, afterResist, autoAttack, compute, cooldownAt, orderSequence, ranksAt, setLevelUp, type AbilityRow, type DamageType, type LevelUpSlot, type ScenarioResult, type Slot } from "@/lib/scenario";
import { defaultPerks, type Perk, type PerkStyle } from "@/lib/runes";
import { formatPercent, formatStat, statLabel, STAT_ORDER } from "@/lib/statNames";
import { formatDecimal, errorMessage, formatNumber } from "@/lib/format";
import { getSessionValue, setSessionValue, useSessionState } from "@/stores/sessionState";
import { useItemBuilds } from "@/stores/itemBuilds";
import { t, tk, useLang, type Lang } from "@/i18n";
import { BuildSlots, ItemIcon } from "@/features/items/ItemParts";
import { ChampionPickerDialog, DUMMY_ICON, RunePicker, Section, Stepper } from "./ScenarioParts";
import { AugmentList, augmentDynamicIds, augmentStats, ModePicker, type GameMode, type ScnAugment } from "./AugmentParts";
import { SupportPanel } from "./SupportPanel";
import { DurabilityPanel } from "./DurabilityPanel";
import { loadAugments, type Augment, type AugmentStat } from "@/lib/augments";
import { hitPlan, simulateCombo, type HitPlan } from "@/lib/abilityRules";

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

interface Scn {
  /** Game mode: the item shop and, for ARAM: Mayhem and Arena, augments. */
  mode?: GameMode;
  augments?: ScnAugment[];
  champ: string | null;
  level: number;
  items: string[];
  primary: number;
  sub: number;
  perks: number[];
  values: Record<string, number>;
  stacks: Record<string, number>;
  custom: { stat: StatKey; value: number }[];
  order: string;
  /** Which ability gets the point at each level (18); unset: from the order preset. */
  levelUps?: LevelUpSlot[];
  /** Damage row used for each ability in the combo. */
  pick: Partial<Record<Slot, string>>;
  types: Record<string, DamageType>;
  combo: Record<string, number>;
  target: { champ: string | null; level: number; hp: number; armor: number; mr: number };
  /** The target's health when the combo starts, in percent (default 100). */
  targetStart?: number;
}

const EMPTY: Scn = {
  champ: null,
  level: 11,
  items: [],
  primary: 8000,
  sub: 8400,
  perks: [],
  values: {},
  stacks: {},
  custom: [],
  order: "QWE",
  pick: {},
  types: {},
  combo: { Q: 1, W: 1, E: 1, R: 1, AA: 2 },
  target: { champ: null, level: 11, hp: 1500, armor: 60, mr: 45 },
};

interface Store {
  active: 0 | 1;
  list: [Scn, Scn | null];
}

const ORDERS = ["QWE", "QEW", "WQE", "WEQ", "EQW", "EWQ"];
const levelUpsOf = (scn: Scn) => (scn.levelUps?.length === 18 ? scn.levelUps : orderSequence(scn.order));
const TYPE_STYLE: Record<DamageType, { bar: string; text: string; label: string }> = {
  physical: { bar: "bg-[#f3a15a]", text: "text-[#f3a15a]", label: tk("Physical") },
  magic: { bar: "bg-[#7da6ff]", text: "text-[#7da6ff]", label: tk("Magic") },
  true: { bar: "bg-white", text: "text-white", label: tk("True") },
};

/* ------------------------------------------------------------------ */
/* Data                                                                */
/* ------------------------------------------------------------------ */

function useAsync<T>(key: string | null, load: () => Promise<T>) {
  const [s, setS] = useState<{ key: string | null; data?: T; error: string | null }>({ key: null, error: null });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    setS({ key, error: null });
    load()
      .then((data) => alive && setS({ key, data, error: null }))
      .catch((e) => alive && setS({ key, error: errorMessage(e) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return s.key === key ? s : { key, data: undefined, error: null };
}

interface SpellInfo {
  name: string;
  icon: string | null;
}

/** Localized ability names and icons (P, Q, W, E, R) from the client's game data. */
function useSpellInfo(champ: DDChampion | undefined, lang: Lang) {
  return useAsync(champ ? `${champ.key}.${lang}` : null, async () => {
    const d = await loadGameData<{ passive: { name: string; abilityIconPath: string }; spells: { spellKey: string; name: string; abilityIconPath: string }[] }>(`champions/${champ!.key}.json`, lang);
    const out: Record<string, SpellInfo> = { P: { name: d.passive.name, icon: lcuAssetUrl(d.passive.abilityIconPath) } };
    for (const s of d.spells) out[s.spellKey.toUpperCase()] = { name: s.name, icon: lcuAssetUrl(s.abilityIconPath) };
    return out;
  }).data;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ScenarioPage() {
  const lang = useLang();
  const { ctx, champions, error: champError } = useDDragonChampions();
  const [store, setStore] = useSessionState<Store>("scenario.state", { active: 0, list: [EMPTY, null] });
  const scn = store.list[store.active] ?? EMPTY;
  const mode: GameMode = scn.mode ?? "sr";
  const items = useItems(mode);
  const pack = useTooltipPack(items.version, items.locale);
  const needAugments = store.list.some((x) => x && (x.mode === "mayhem" || x.mode === "arena" || x.augments?.length));
  const augmentsQ = useAsync(needAugments ? `augments.${items.locale}` : null, () => loadAugments(items.locale));
  const update = (patch: Partial<Scn> | ((s: Scn) => Partial<Scn>)) =>
    setStore((st) => {
      const list = [...st.list] as Store["list"];
      const cur = list[st.active] ?? EMPTY;
      list[st.active] = { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) };
      return { ...st, list };
    });

  // A build sent from the Items page, or a champion from the champion's card.
  useEffect(() => {
    const sent = getSessionValue<string[]>("scenario.items");
    if (sent?.length) {
      update({ items: sent });
      setSessionValue("scenario.items", undefined);
    }
    const champ = getSessionValue<string>("scenario.champion");
    if (champ) {
      update({ champ, stacks: {}, pick: {}, types: {}, levelUps: undefined });
      setSessionValue("scenario.champion", undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");
  const perkText = useAsync("perks.en", async () => new Map((await loadGameData<Perk[]>("perks.json", "en")).map((p) => [p.id, p.longDesc ?? ""]))).data;
  const itemText = useAsync(items.version ? `items.en.${items.version}` : null, async () => new Map(Object.entries(await loadItems(items.version!, "en_US")).map(([id, i]) => [id, i.description]))).data;

  // Fill a default rune page once the rune data is in.
  useEffect(() => {
    const styles = stylesQ.data?.styles;
    if (!styles || scn.perks.length) return;
    const p = styles.find((s) => s.id === scn.primary);
    const s = styles.find((x) => x.id === scn.sub);
    if (p && s) update({ perks: defaultPerks(p, s) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stylesQ.data, scn.perks.length]);

  const champ = champions?.find((c) => c.id === scn.champ);
  const targetChamp = champions?.find((c) => c.id === scn.target.champ);
  const binQ = useAsync(scn.champ ? `bin.${scn.champ}` : null, () => loadChampionBin(scn.champ!));
  const targetBinQ = useAsync(scn.target.champ ? `bin.${scn.target.champ}` : null, () => loadChampionBin(scn.target.champ!));
  const spells = useSpellInfo(champ, lang);

  const ready = !!(binQ.data && items.byId && itemText && perkText);
  const result = useMemo(() => (ready ? run(scn, binQ.data!, targetBinQ.data ?? null, items.byId!, itemText!, perkText!, pack, augmentsQ.data) : null), [ready, scn, binQ.data, targetBinQ.data, items.byId, itemText, perkText, pack, augmentsQ.data]);

  // The other scenario, for comparing.
  const otherScn = store.list[store.active === 0 ? 1 : 0];
  const otherMode: GameMode = otherScn ? (otherScn.mode ?? "sr") : mode;
  const otherItems = useItems(otherMode);
  const otherBinQ = useAsync(otherScn?.champ ? `bin.${otherScn.champ}` : null, () => loadChampionBin(otherScn!.champ!));
  const otherTargetQ = useAsync(otherScn?.target.champ ? `bin.${otherScn.target.champ}` : null, () => loadChampionBin(otherScn!.target.champ!));
  const other = useMemo(
    () => (otherScn && otherBinQ.data && otherItems.byId && itemText && perkText ? run(otherScn, otherBinQ.data, otherTargetQ.data ?? null, otherItems.byId, itemText, perkText, pack, augmentsQ.data) : null),
    [otherScn, otherBinQ.data, otherTargetQ.data, otherItems.byId, itemText, perkText, pack, augmentsQ.data],
  );

  const [picking, setPicking] = useState<"champ" | "target" | null>(null);
  const [resultTab, setResultTab] = useSessionState<"damage" | "support" | "durability">("scenario.resultTab", "damage");
  const error = champError || items.error || binQ.error || stylesQ.error || perksQ.error;

  return (
    <>
      <PageHeader
        title={t("Scenario Builder")}
        badge={t("Beta")}
        subtitle={t("Champion, level, runes and items: see what they add up to, with current game data.")}
        actions={<ScenarioTabs store={store} setStore={setStore} />}
      />
      <div className="mb-5 flex items-start gap-2.5 border border-gold-2/40 bg-gold-2/5 px-3 py-2 text-[12px] text-grey-1">
        <FlaskConical size={14} className="mt-0.5 shrink-0 text-[#f0b232]" />
        <span>{t("The Scenario builder is in beta. Some abilities, items and runes are not counted yet or are counted roughly, so results can differ from the game. More features and fixes are on the way.")}</span>
      </div>
      {error && <InlineError message={error} />}
      {!ctx || !champions || !items.shop || !items.byId || !items.version ? (
        !error && (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={26} />
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,500px)_minmax(0,1fr)]">
          {/* ------------------------- Setup ------------------------- */}
          <div className="flex flex-col gap-5">
            <ChampionCard champ={champ} level={scn.level} onLevel={(level) => update({ level })} onPick={() => setPicking("champ")} />
            {champ && (
              <>
                <Section title={t("Game mode")}>
                  <ModePicker mode={mode} onChange={(m) => update({ mode: m })} />
                </Section>
                {(mode === "mayhem" || mode === "arena") && (
                  <Section title={t("Augments")}>
                    <AugmentList
                      mode={mode}
                      chosen={(scn.augments ?? []).filter((c) => !augmentsQ.data || augmentsQ.data.find((a) => a.id === c.id)?.mode === mode)}
                      augments={augmentsQ.data ?? null}
                      strings={pack?.strings}
                      spells={spells}
                      champId={scn.champ ?? undefined}
                      champLevel={scn.level}
                      champRange={binQ.data?.stats.range}
                      loading={!augmentsQ.data && !augmentsQ.error}
                      onChange={(next) =>
                        update((s) => {
                          // Keep the other mode's augments when switching back and forth.
                          const other = (s.augments ?? []).filter((c) => augmentsQ.data?.find((a) => a.id === c.id)?.mode !== mode);
                          return { augments: [...other, ...next] };
                        })
                      }
                    />
                    {augmentsQ.error && <InlineError message={augmentsQ.error} />}
                  </Section>
                )}
                <Section
                  title={t("Items")}
                  actions={<SavedBuildSelect version={items.version} byId={items.byId} onLoad={(ids) => update({ items: ids })} />}
                >
                  <BuildSlots items={scn.items} byId={items.byId} shop={items.shop} version={items.version} onChange={(ids) => update({ items: ids })} size={54} />
                </Section>
                <Section title={t("Runes")}>
                  {stylesQ.data && perksQ.data ? (
                    <RunePicker styles={stylesQ.data.styles} perks={perksQ.data} primary={scn.primary} sub={scn.sub} selected={scn.perks} onChange={(primary, sub, perks) => update({ primary, sub, perks })} />
                  ) : (
                    <Spinner size={18} />
                  )}
                </Section>
                {result && binQ.data && (
                  <Conditions
                    scn={scn}
                    update={update}
                    result={result}
                    byId={items.byId}
                    version={items.version}
                    perks={perksQ.data ?? []}
                    spells={spells}
                  />
                )}
                <TargetCard
                  scn={scn}
                  update={update}
                  champ={targetChamp}
                  ctx={ctx}
                  result={result}
                  onPick={() => setPicking("target")}
                />
              </>
            )}
          </div>

          {/* ------------------------- Results ------------------------ */}
          <div className="flex min-w-0 flex-col gap-5">
            {!champ && (
              <Panel>
                <EmptyState
                  icon={<FlaskConical size={30} />}
                  title={t("Pick a champion to start")}
                  detail={t("Then add items, runes and the situation you want to test.")}
                  action={
                    <button className="lol-btn" onClick={() => setPicking("champ")}>
                      {t("Choose champion")}
                    </button>
                  }
                />
              </Panel>
            )}
            {champ && !result && !binQ.error && (
              <div className="flex h-60 items-center justify-center">
                <Spinner size={24} />
              </div>
            )}
            {champ && result && binQ.data && (
              <>
                <Tabs
                  tabs={[
                    { id: "damage", label: t("Damage") },
                    { id: "support", label: t("Support & healing") },
                    { id: "durability", label: t("Durability") },
                  ]}
                  value={resultTab}
                  onChange={(id) => setResultTab(id as "damage" | "support" | "durability")}
                />
                {other && otherScn && <CompareStrip a={store.active === 0 ? result : other} b={store.active === 0 ? other : result} />}
                <StatSheet r={result} />
                {resultTab === "damage" ? (
                  <>
                    <Abilities scn={scn} update={update} bin={binQ.data} r={result} spells={spells} />
                    <Combo scn={scn} update={update} bin={binQ.data} r={result} spells={spells} perks={perksQ.data ?? []} byId={items.byId} version={items.version} />
                  </>
                ) : resultTab === "support" ? (
                  <SupportPanel
                    bin={binQ.data}
                    base={result}
                    ranks={result.ranks}
                    itemIds={scn.items}
                    perks={scn.perks}
                    stacks={scn.stacks}
                    spells={spells ?? null}
                    perkList={perksQ.data ?? []}
                    byId={items.byId}
                    version={items.version}
                    abilitiesActions={
                      <label className="flex items-center gap-2 text-[11px] text-grey-faint">
                        {t("Skill order")}
                        <Select
                          className="w-28"
                          size="xs"
                          value={scn.order}
                          onChange={(v) => update({ order: v, levelUps: undefined })}
                          options={ORDERS.map((o) => ({ value: o, label: o.split("").join(" > ") }))}
                        />
                      </label>
                    }
                    levelUpGrid={<LevelUpGrid scn={scn} update={update} spells={spells} />}
                  />
                ) : (
                  <DurabilityPanel
                    bin={binQ.data}
                    alias={scn.champ ?? ""}
                    base={result}
                    ranks={result.ranks}
                    itemIds={scn.items}
                    perks={scn.perks}
                    stacks={scn.stacks}
                    spells={spells ?? null}
                    perkList={perksQ.data ?? []}
                    byId={items.byId}
                    version={items.version}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}
      {ctx && champions && (
        <>
          <ChampionPickerDialog
            open={picking === "champ"}
            champions={champions}
            ctx={ctx}
            title={t("Choose champion")}
            onClose={() => setPicking(null)}
            onPick={(c) => {
              if (c) update({ champ: c.id, stacks: {}, pick: {}, types: {}, levelUps: undefined });
              setPicking(null);
            }}
          />
          <ChampionPickerDialog
            open={picking === "target"}
            champions={champions}
            ctx={ctx}
            title={t("Choose target")}
            allowNone={t("Training dummy")}
            onClose={() => setPicking(null)}
            onPick={(c) => {
              update((s) => ({ target: c ? { ...s.target, champ: c.id, hp: 0, armor: 0, mr: 0 } : { ...EMPTY.target, level: s.target.level } }));
              setPicking(null);
            }}
          />
        </>
      )}
    </>
  );
}

/** Augment stat gains and dynamic IDs count only in the modes that have augments. */
function scnAugments(scn: Scn, list: Augment[] | undefined): { stats: AugmentStat[]; ids: string[] } {
  if (scn.mode !== "mayhem" && scn.mode !== "arena") return { stats: [], ids: [] };
  const chosen = (scn.augments ?? []).filter((c) => !list || list.find((a) => a.id === c.id)?.mode === scn.mode);
  return {
    stats: augmentStats(chosen, list, scn.level),
    ids: augmentDynamicIds(chosen, list),
  };
}

function run(scn: Scn, bin: ChampionBin, targetBin: ChampionBin | null, byId: Map<string, Item>, itemText: Map<string, string>, perkText: Map<number, string>, pack: TooltipPack | null, augments: Augment[] | undefined) {
  const ranks = ranksAt(levelUpsOf(scn), scn.level);
  const aug = scnAugments(scn, augments);
  const r = compute({
    bin,
    alias: scn.champ ?? "",
    level: scn.level,
    ranks,
    items: scn.items.map((id) => byId.get(id)).filter((i): i is Item => !!i),
    itemText,
    perks: scn.perks.filter(Boolean),
    perkText,
    values: scn.values,
    custom: scn.custom,
    augments: aug.stats,
    augmentIds: aug.ids,
    stacks: scn.stacks,
    target: { bin: targetBin, level: scn.target.level, hp: scn.target.hp, armor: scn.target.armor, mr: scn.target.mr },
  });
  const rows = abilityRows(bin, ranks, r.calc, scn.stacks);
  const itemDamage = pack ? itemProcs(scn.items, pack.items, bin.stats.range > 300, r.calc, r.target.hp) : [];
  return { ...r, ranks, rows, combo: combo(scn, r, rows, bin, itemDamage, ranks) };
}
type Run = ReturnType<typeof run>;

/* ------------------------------------------------------------------ */
/* Scenario A / B                                                      */
/* ------------------------------------------------------------------ */

function ScenarioTabs({ store, setStore }: { store: Store; setStore: (v: Store | ((s: Store) => Store)) => void }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex">
        {([0, 1] as const).map((i) => {
          const exists = !!store.list[i];
          return (
            <button
              key={i}
              onClick={() => setStore((s) => ({ active: i, list: s.list[i] ? s.list : [s.list[0], { ...s.list[0] }] }))}
              className={`-ml-px h-9 border px-4 font-display text-[11px] font-bold uppercase tracking-client first:ml-0 ${
                store.active === i ? "z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
              }`}
              title={!exists ? t("Start scenario B as a copy of A") : undefined}
            >
              {i === 0 ? t("Scenario A") : exists ? t("Scenario B") : `+ ${t("Scenario B")}`}
            </button>
          );
        })}
      </div>
      {store.list[1] && (
        <>
          <button className="lol-btn-ghost lol-btn-sm" title={t("Copy this scenario over the other one")} onClick={() => setStore((s) => ({ ...s, list: s.active === 0 ? [s.list[0], { ...s.list[0] }] : [{ ...s.list[1]! }, s.list[1]] }))}>
            <Copy size={12} /> {t("Copy to the other")}
          </button>
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => setStore((s) => ({ active: 0, list: [s.list[0], null] }))}>
            <X size={12} /> {t("Remove B")}
          </button>
        </>
      )}
      <button className="lol-btn-ghost lol-btn-sm" title={t("Start this scenario over")} onClick={() => setStore((s) => ({ ...s, list: (s.active === 0 ? [{ ...EMPTY }, s.list[1]] : [s.list[0], { ...EMPTY }]) as Store["list"] }))}>
        <RotateCcw size={12} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Setup cards                                                         */
/* ------------------------------------------------------------------ */

function ChampionCard({ champ, level, onLevel, onPick }: { champ: DDChampion | undefined; level: number; onLevel: (l: number) => void; onPick: () => void }) {
  return (
    <div className="lol-panel relative overflow-hidden">
      {champ && <GameImage src={ddImg.splash(champ.id, 0)} alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_20%] opacity-40" />}
      <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/75 to-hex-black/20" />
      <div className="relative flex flex-col gap-4 p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="lol-eyebrow">{t("Champion")}</div>
            <div className="mt-1 font-display text-[26px] font-bold leading-none text-gold-1">{champ?.name ?? "—"}</div>
            {champ && <div className="mt-1 text-[12px] text-grey-1">{champ.title}</div>}
          </div>
          <button className="lol-btn lol-btn-sm" onClick={onPick}>
            <Swords size={12} /> {champ ? t("Change") : t("Choose champion")}
          </button>
        </div>
        {/* The level comes after the champion: it means nothing before one is picked. */}
        {champ && (
          <div className="flex items-center gap-4">
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-[0.08em] text-grey-faint">{t("Level")}</div>
              <div className="font-display text-[30px] font-bold leading-none tabular-nums text-gold-2">{level}</div>
            </div>
            <input type="range" aria-label={t("Level")} min={1} max={18} value={level} onChange={(e) => onLevel(Number(e.target.value))} className="h-1 flex-1 accent-gold-3" />
          </div>
        )}
      </div>
    </div>
  );
}

function SavedBuildSelect({ byId, onLoad }: { version?: string; byId: Map<string, Item>; onLoad: (ids: string[]) => void }) {
  const builds = useItemBuilds((s) => s.builds);
  if (!builds.length) return null;
  return (
    <Select
      className="w-44"
      size="xs"
      aria-label={t("Load a saved build")}
      placeholder={t("Load a saved build")}
      value=""
      onChange={(id) => onLoad(builds.find((b) => b.id === id)?.items ?? [])}
      options={builds.map((b) => ({
        value: b.id,
        label: `${b.name} (${b.items.filter((id) => byId.has(id)).length})`,
      }))}
    />
  );
}

// Labels for effects (English in the engine → translated here).
const EFFECT_LABELS: Record<string, string> = {
  "Void Corruption at full strength": tk("Void Corruption at full strength"),
  "After 5 s of champion combat": tk("After 5 s of champion combat"),
  "Glory stacks": tk("Glory stacks"),
  "Timeless stacks": tk("Timeless stacks"),
  "Takedown stacks": tk("Takedown stacks"),
  "Above half health": tk("Above half health"),
  "Carve stacks on the target": tk("Carve stacks on the target"),
  "Vile Decay stacks on the target": tk("Vile Decay stacks on the target"),
  "Focused Will stacks": tk("Focused Will stacks"),
  "Targets burning": tk("Targets burning"),
  "Seething Strike stacks": tk("Seething Strike stacks"),
  "Conqueror stacks": tk("Conqueror stacks"),
  "Lethal Tempo stacks": tk("Lethal Tempo stacks"),
  "Target exposed": tk("Target exposed"),
  "Dark Harvest souls": tk("Dark Harvest souls"),
  "Permanent health gained": tk("Permanent health gained"),
  "Above 70% health": tk("Above 70% health"),
  "Game time (10-minute steps)": tk("Game time (10-minute steps)"),
  Eyeballs: tk("Eyeballs"),
  "Legend stacks": tk("Legend stacks"),
  "After 12 minutes": tk("After 12 minutes"),
  "Target below 40% health": tk("Target below 40% health"),
  "Target above 60% health": tk("Target above 60% health"),
  "You at 30% health or less": tk("You at 30% health or less"),
};

function Conditions({
  scn,
  update,
  result,
  byId,
  version,
  perks,
  spells,
}: {
  scn: Scn;
  update: (p: Partial<Scn> | ((s: Scn) => Partial<Scn>)) => void;
  result: Run;
  byId: Map<string, Item>;
  version: string;
  perks: Perk[];
  spells: Record<string, SpellInfo> | undefined;
}) {
  const perkById = new Map(perks.map((p) => [String(p.id), p]));
  const icon = (source: string, ref: string) => {
    if (source === "item") return <ItemIcon version={version} id={ref} item={byId.get(ref)} size={22} />;
    if (source === "champion") {
      const sp = spells?.[ref];
      return sp?.icon ? (
        <GameImage src={sp.icon} alt="" className="h-[22px] w-[22px] border border-gold-5" />
      ) : (
        <span className="flex h-[22px] w-[22px] items-center justify-center border border-gold-5 bg-hex-black font-display text-[10px] font-bold text-gold-1">
          {ref}
        </span>
      );
    }
    return <GameImage src={lcuAssetUrl(perkById.get(ref)?.iconPath)} alt="" className="h-[22px] w-[22px] rounded-full" />;
  };
  const setValue = (id: string, v: number) => update((s) => ({ values: { ...s.values, [id]: v } }));
  const [stat, setStat] = useState<StatKey>("ad");
  const [amount, setAmount] = useState("");

  return (
    <Section title={t("Situation")}>
      <div className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
        {result.champStacks.map((cs) => {
          const sp = spells?.[cs.slot];
          const per = Object.entries(cs.perStack) as [StatKey, number][];
          return (
            <Row key={cs.buff} icon={sp?.icon ? <GameImage src={sp.icon} alt="" className="h-[22px] w-[22px] border border-gold-5" /> : null}>
              <span className="min-w-0 flex-1 text-[12px] text-grey-1">
                {t("{ability} stacks", { ability: sp?.name ?? cs.slot })}
                {per.length > 0 && <span className="ml-1 text-grey-faint">({per.map(([k, v]) => `+${formatStat(k, v, 2)} ${statLabel(k)}`).join(", ")} {t("each")})</span>}
              </span>
              <Stepper value={scn.stacks[cs.buff] ?? 0} min={0} max={9999} width="w-14" onChange={(v) => update((s) => ({ stacks: { ...s.stacks, [cs.buff]: v } }))} />
            </Row>
          );
        })}
        {result.effects.map((e) => {
          const v = scn.values[e.id] ?? e.initial;
          const name =
            e.source === "item"
              ? byId.get(e.ref)?.name
              : e.source === "champion"
                ? (spells?.[e.ref]?.name ?? e.ref)
                : perkById.get(e.ref)?.name;
          return (
            <Row key={e.id} icon={icon(e.source, e.ref)}>
              <span className="min-w-0 flex-1 text-[12px] text-grey-1">
                <span className="text-gold-1">{name}</span> · {t(EFFECT_LABELS[e.label] ?? e.label)}
              </span>
              {e.kind === "toggle" ? (
                <button className={`h-7 w-14 border text-[11px] ${v ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-2"}`} onClick={() => setValue(e.id, v ? 0 : 1)}>
                  {v ? t("On") : t("Off")}
                </button>
              ) : (
                <Stepper value={v} min={0} max={e.max} onChange={(x) => setValue(e.id, x)} />
              )}
            </Row>
          );
        })}
        {result.unread.length > 0 && (
          <p className="col-span-full text-[11px] text-grey-faint">
            {t("Not calculated (the text changed this patch): {names}", {
              names: result.unread.map((u) => (u.source === "item" ? byId.get(u.ref)?.name : perkById.get(u.ref)?.name) ?? u.ref).join(", "),
            })}
          </p>
        )}
        <div className="col-span-full mt-2 border-t border-hex-line pt-3">
          <div className="mb-2 text-[11px] uppercase tracking-[0.08em] text-grey-faint">{t("Custom bonuses")}</div>
          {scn.custom.map((c, i) => (
            <Row key={i} icon={null}>
              <span className="flex-1 text-[12px] text-gold-1">
                +{formatStat(c.stat, c.value)} {statLabel(c.stat)}
              </span>
              <button className="text-grey-2 hover:text-loss" onClick={() => update((s) => ({ custom: s.custom.filter((_, k) => k !== i) }))} aria-label={t("Remove")}>
                <Trash2 size={13} />
              </button>
            </Row>
          ))}
          <form
            className="flex max-w-[560px] items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = Number(amount.replace(",", "."));
              if (!v) return;
              update((s) => ({ custom: [...s.custom, { stat, value: v }] }));
              setAmount("");
            }}
          >
            <Select
              className="min-w-0 flex-1"
              size="sm"
              aria-label={t("Stats")}
              value={stat}
              onChange={(v) => setStat(v as StatKey)}
              options={STAT_ORDER.filter((k) => !["gp10", "cdr", "hpRegen", "manaRegen"].includes(k)).map((k) => ({
                value: k,
                label: statLabel(k),
              }))}
            />
            <input className="lol-input h-8 w-20" placeholder="+0" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button className="lol-btn-ghost h-8 px-3 text-[11px]" type="submit" disabled={!Number(amount.replace(",", "."))}>
              <Plus size={12} /> {t("Add")}
            </button>
          </form>
          <p className="mt-1.5 text-[11px] text-grey-faint">{t("For anything not listed: a buff, a champion's passive, an elixir.")}</p>
        </div>
      </div>
    </Section>
  );
}

function Row({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </div>
  );
}

function TargetCard({
  scn,
  update,
  champ,
  ctx,
  result,
  onPick,
}: {
  scn: Scn;
  update: (p: Partial<Scn> | ((s: Scn) => Partial<Scn>)) => void;
  champ: DDChampion | undefined;
  ctx: NonNullable<ReturnType<typeof useDDragonChampions>["ctx"]>;
  result: Run | null;
  onPick: () => void;
}) {
  const set = (k: "level" | "hp" | "armor" | "mr", v: number) => update((s) => ({ target: { ...s.target, [k]: v } }));
  return (
    <Section
      title={t("Target")}
      actions={
        <button className="lol-btn-ghost lol-btn-sm" onClick={onPick}>
          <Crosshair size={12} /> {champ ? t("Change") : t("Choose target")}
        </button>
      }
    >
      <div className="flex items-center gap-3">
        {champ ? <GameImage src={ddImg.square(ctx, champ.id)} alt="" className="h-12 w-12 border border-loss/60" /> : <GameImage src={DUMMY_ICON} alt="" className="h-12 w-12 border border-grey-3" />}
        <div className="min-w-0 flex-1">
          <div className="text-[14px] text-gold-1">{champ?.name ?? t("Training dummy")}</div>
          {result && (
            <div className="text-[11px] text-grey-faint">
              {formatNumber(Math.round(result.target.hp))} {t("health")} · {Math.round(result.target.armor)} {t("armor")} · {Math.round(result.target.mr)} {t("MR")}
            </div>
          )}
        </div>
        {champ && (
          <label className="flex items-center gap-2 text-[11px] text-grey-faint">
            {t("Level")}
            <Stepper value={scn.target.level} min={1} max={18} onChange={(v) => set("level", v)} />
          </label>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(["hp", "armor", "mr"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1 text-[11px] text-grey-faint">
            {champ ? (k === "hp" ? t("Bonus health") : k === "armor" ? t("Bonus armor") : t("Bonus MR")) : k === "hp" ? t("Health") : k === "armor" ? t("Armor") : t("Magic Resist")}
            <input className="lol-input h-8" value={scn.target[k]} onChange={(e) => set(k, Number(e.target.value.replace(/[^\d]/g, "")) || 0)} />
          </label>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

const PART_COLORS = { base: "bg-grey-2", items: "bg-gold-3", runes: "bg-teal-3", other: "bg-[#c58ef5]" };

function StatSheet({ r }: { r: ScenarioResult }) {
  const s = r.stats;
  const big: { k: "hp" | "ad" | "ap" | "armor" | "mr"; label: string; value: number; scale: number }[] = [
    { k: "hp", label: t("Health"), value: s.hp, scale: 5000 },
    { k: "ad", label: t("Attack Damage"), value: s.ad, scale: 500 },
    { k: "ap", label: t("Ability Power"), value: s.ap, scale: 1000 },
    { k: "armor", label: t("Armor"), value: s.armor, scale: 350 },
    { k: "mr", label: t("Magic Resist"), value: s.mr, scale: 250 },
  ];
  const small: [string, string][] = [
    [t("Attack Speed"), formatDecimal(s.attackSpeed, 3)],
    [t("Critical Strike Chance"), formatPercent(s.crit)],
    [t("Critical Strike Damage"), formatPercent(s.critDamage * 100)],
    [t("Ability Haste"), formatNumber(Math.round(s.ah))],
    [t("Move Speed"), formatNumber(Math.round(s.ms))],
    [t("Lethality"), formatNumber(Math.round(s.lethality))],
    [t("Armor Penetration"), formatPercent(s.armorPen)],
    [t("Magic Penetration"), `${Math.round(s.magicPenFlat)} · ${formatPercent(s.magicPen)}`],
    [t("Life Steal"), formatPercent(s.lifesteal)],
    [t("Omnivamp"), formatPercent(s.omnivamp)],
    [t("Heal and Shield Power"), formatPercent(s.hsp)],
    [t("Tenacity"), formatPercent(s.tenacity)],
  ];
  const ehpPhys = s.hp * (1 + s.armor / 100);
  const ehpMagic = s.hp * (1 + s.mr / 100);
  return (
    <Panel title={t("Stats at level {level}", { level: s.level })}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
        {big.map((b) => {
          const p = s.parts[b.k] ?? { base: b.value, items: 0, runes: 0, other: 0 };
          const total = Math.max(b.value, b.scale);
          return (
            <div key={b.k}>
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-grey-1">{b.label}</span>
                <span className="font-display text-[18px] font-bold tabular-nums text-gold-1">{formatNumber(Math.round(b.value))}</span>
              </div>
              <div className="mt-1 flex h-1.5 bg-hex-black">
                {(Object.keys(PART_COLORS) as (keyof typeof PART_COLORS)[]).map((k) =>
                  p[k] > 0 ? <div key={k} className={PART_COLORS[k]} style={{ width: `${(p[k] / total) * 100}%` }} title={`${t(PART_NAMES[k])}: ${formatNumber(Math.round(p[k]))}`} /> : null,
                )}
              </div>
            </div>
          );
        })}
        <div className="flex items-end gap-4 text-[11px] text-grey-faint">
          {(Object.keys(PART_COLORS) as (keyof typeof PART_COLORS)[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 ${PART_COLORS[k]}`} /> {t(PART_NAMES[k])}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-hex-line pt-3 sm:grid-cols-3 lg:grid-cols-4">
        {small.map(([l, v]) => (
          <div key={l} className="flex justify-between gap-2 text-[12px]">
            <span className="truncate text-grey-faint">{l}</span>
            <span className="tabular-nums text-gold-1">{v}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-hex-line pt-3">
        <Tile label={t("Effective health vs physical")} value={formatNumber(Math.round(ehpPhys))} />
        <Tile label={t("Effective health vs magic")} value={formatNumber(Math.round(ehpMagic))} />
      </div>
    </Panel>
  );
}
const PART_NAMES = { base: tk("Base"), items: tk("Items"), runes: tk("Runes"), other: tk("Situation") };

function Tile({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.08em] text-grey-faint">{label}</div>
      <div className={`mt-1 font-display text-[20px] font-bold tabular-nums ${accent ?? "text-gold-1"}`}>{value}</div>
      {sub && <div className="text-[11px] text-grey-faint">{sub}</div>}
    </div>
  );
}

// Calculation names from the game files, in Turkish when every word is known.
function calcLabel(name: string, lang: Lang) {
  const english = splitName(name);
  return (lang === "tr" && calcLabelTr(name)) || english;
}

function inferType(row: AbilityRow, bin: ChampionBin): DamageType {
  const n = row.calc.toLowerCase();
  if (n.includes("magic")) return "magic";
  if (n.includes("physical")) return "physical";
  if (n.includes("true")) return "true";
  // Formulas that read AD are physical, else magic; champions with no
  // scaling at all fall back to their adaptive type.
  const [path, name] = row.key.split("|");
  const spell = bin.abilities.flatMap((a) => a.spells).find((s) => s.path === path);
  const text = JSON.stringify(spell?.calcs[name!] ?? {});
  if (/"mStat":2/.test(text)) return "physical";
  if (/StatBy/.test(text)) return "magic";
  return bin.stats.adaptiveToAp >= 0.5 ? "magic" : "physical";
}

function rowDamage(row: AbilityRow, scn: Scn, bin: ChampionBin, r: ScenarioResult) {
  const type = scn.types[row.key] ?? inferType(row, bin);
  const amp = (1 + r.amp) * (1 + r.abilityAmp);
  return { type, final: afterResist(row.raw * amp, type, r.target) };
}

/**
 * Which ability gets the point at each level, as in the client's skill-order
 * tables. A click puts that level's point there (when the game allows it);
 * a level number sets the scenario's level.
 */
function LevelUpGrid({ scn, update, spells }: { scn: Scn; update: (p: Partial<Scn> | ((s: Scn) => Partial<Scn>)) => void; spells: Record<string, SpellInfo> | undefined }) {
  const ups = levelUpsOf(scn);
  const levels = Array.from({ length: 18 }, (_, i) => i + 1);
  return (
    <div className="overflow-x-auto border-b border-hex-line px-4 py-3">
      <div className="grid min-w-[560px] grid-cols-[28px_repeat(18,minmax(0,1fr))] gap-[3px]">
        <span />
        {levels.map((l) => (
          <button
            key={l}
            className={`h-5 text-center text-[10px] tabular-nums ${l === scn.level ? "font-bold text-gold-1" : l < scn.level ? "text-grey-1" : "text-grey-faint"} hover:text-gold-1`}
            title={t("Level {n}", { n: l })}
            onClick={() => update({ level: l })}
          >
            {l}
          </button>
        ))}
        {(["Q", "W", "E", "R"] as const).map((slot) => (
          <Fragment key={slot}>
            <span className="relative h-6 w-6">
              {spells?.[slot]?.icon ? <GameImage src={spells[slot]!.icon!} alt="" className="h-6 w-6 border border-gold-5" /> : <span className="flex h-6 w-6 items-center justify-center border border-gold-5 text-[10px] text-gold-2">{slot}</span>}
            </span>
            {levels.map((l) => {
              const on = ups[l - 1] === slot;
              const next = on ? null : setLevelUp(ups, l, slot, scn.order);
              return (
                <button
                  key={l}
                  disabled={!on && !next}
                  className={`h-6 border text-[10px] font-bold tabular-nums ${
                    on ? "border-gold-3 bg-gold-6 text-gold-1" : next ? "border-hex-line2 bg-hex-black hover:border-gold-4" : "cursor-default border-hex-line bg-hex-black/40"
                  } ${l > scn.level ? "opacity-45" : ""}`}
                  title={t("Level {n}: {slot}", { n: l, slot })}
                  onClick={() => next && update({ levelUps: next })}
                >
                  {on ? slot : ""}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function Abilities({ scn, update, bin, r, spells }: { scn: Scn; update: (p: Partial<Scn> | ((s: Scn) => Partial<Scn>)) => void; bin: ChampionBin; r: Run; spells: Record<string, SpellInfo> | undefined }) {
  const lang = useLang();
  const slots: Slot[] = ["P", "Q", "W", "E", "R"];
  return (
    <Panel
      title={t("Abilities")}
      actions={
        <label className="flex items-center gap-2 text-[11px] text-grey-faint">
          {t("Skill order")}
          <Select
            className="w-28"
            size="xs"
            value={scn.order}
            onChange={(v) => update({ order: v, levelUps: undefined })}
            options={ORDERS.map((o) => ({ value: o, label: o.split("").join(" > ") }))}
          />
        </label>
      }
      bodyClassName="p-0"
    >
      <LevelUpGrid scn={scn} update={update} spells={spells} />
      {slots.map((slot) => {
        const rows = r.rows.filter((x) => x.slot === slot);
        const sp = spells?.[slot];
        const rank = slot === "P" ? null : r.ranks[slot];
        const cd = slot === "P" ? null : cooldownAt(bin, slot, rank ?? 0, r.stats.ah + (r.slotAh[slot] ?? 0));
        const max = slot === "R" ? 3 : 5;
        return (
          <div key={slot} className="flex gap-3 border-b border-hex-line px-4 py-3 last:border-0">
            <div className="relative h-11 w-11 shrink-0 self-start">
              {sp?.icon ? <GameImage src={sp.icon} alt="" className="h-11 w-11 border border-gold-4" /> : <div className="h-11 w-11 border border-grey-3" />}
              <span className="absolute -bottom-1 -right-1 border border-gold-4 bg-hex-black px-1 font-display text-[10px] font-bold text-gold-1">{slot}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-[13px] font-semibold text-gold-1">{sp?.name ?? slot}</span>
                {rank !== null && (
                  <span className="flex items-center gap-1" title={t("Rank {n}", { n: rank ?? 0 })}>
                    {Array.from({ length: max }, (_, i) => (
                      <span key={i} className={`h-2.5 w-4 border ${i < (rank ?? 0) ? "border-gold-3 bg-gold-3" : "border-grey-3 bg-hex-black"}`} />
                    ))}
                  </span>
                )}
                {cd !== null && cd !== undefined && <span className="text-[11px] tabular-nums text-grey-faint">{t("{s} s cooldown", { s: formatNumber(Math.round(cd * 10) / 10) })}</span>}
              </div>
              {rows.length === 0 && <div className="mt-1 text-[11px] text-grey-faint">{rank === 0 ? t("Not learned at this level.") : t("No damage numbers in the game data.")}</div>}
              <div className="mt-1.5 flex max-w-[620px] flex-col gap-1">
                {rows.map((row) => {
                  const d = rowDamage(row, scn, bin, r);
                  const picked = (scn.pick[slot] ?? rows[0]?.key) === row.key;
                  return (
                    <div key={row.key} className={`flex items-center gap-2 text-[12px] ${picked ? "" : "opacity-70"}`}>
                      <button
                        className={`h-3 w-3 shrink-0 rounded-full border ${picked ? "border-gold-2 bg-gold-3" : "border-grey-3"}`}
                        title={t("Use in the combo")}
                        onClick={() => update((s) => ({ pick: { ...s.pick, [slot]: row.key } }))}
                      />
                      <span className="min-w-0 flex-1 truncate text-grey-1" title={calcLabel(row.calc, lang)}>
                        {calcLabel(row.calc, lang)}
                        {row.partial && <span className="ml-1 text-grey-faint" title={t("Part of this formula isn't calculated; the number may be low.")}>*</span>}
                      </span>
                      <button
                        className={`border border-current px-1 text-[9px] font-bold uppercase tracking-client ${TYPE_STYLE[d.type].text}`}
                        title={t("Damage type (click to change)")}
                        onClick={() => update((s) => ({ types: { ...s.types, [row.key]: d.type === "physical" ? "magic" : d.type === "magic" ? "true" : "physical" } }))}
                      >
                        {t(TYPE_STYLE[d.type].label)}
                      </button>
                      <span className="w-14 text-right tabular-nums text-grey-faint">{formatNumber(Math.round(row.raw))}</span>
                      <span className="text-grey-2">→</span>
                      <span className={`w-14 text-right font-semibold tabular-nums ${TYPE_STYLE[d.type].text}`}>{formatNumber(Math.round(d.final))}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
      <div className="border-t border-hex-line px-4 py-2 text-[11px] text-grey-faint">{t("Numbers from this patch's game files: before → after the target's resistances and your damage bonuses.")}</div>
    </Panel>
  );
}

interface ComboPart {
  id: string;
  per: number;
  type: DamageType;
  count: number;
  /** For item and rune effects: the count worked out from the combo, and its rule. */
  auto?: number;
  trigger?: Trigger;
  /** Item id, for the name and icon. */
  item?: string;
  /** Abilities with several hits or more damage to wounded targets (see abilityRules.ts). */
  plan?: HitPlan | null;
  /** Damage over the whole combo, and the first cast's hits. */
  total: number;
  hits?: number[];
}

function combo(scn: Scn, r: ScenarioResult, rows: AbilityRow[], bin: ChampionBin, items: ItemProc[], ranks: Record<string, number>) {
  const parts: ComboPart[] = [];
  const spells = bin.abilities.flatMap((a) => a.spells);
  for (const slot of ["P", "Q", "W", "E", "R"] as Slot[]) {
    const list = rows.filter((x) => x.slot === slot);
    const row = list.find((x) => x.key === scn.pick[slot]) ?? list[0];
    if (!row) continue;
    const d = rowDamage(row, scn, bin, r);
    const spell = spells.find((sp) => sp.path === row.key.slice(0, row.key.lastIndexOf("|")));
    const plan = spell ? hitPlan(spell, row.calc, slot === "P" ? 1 : (ranks[slot] ?? 1)) : null;
    parts.push({ id: slot, per: d.final, type: d.type, count: scn.combo[slot] ?? (slot === "P" ? 0 : 1), plan, total: 0 });
  }
  const aaRaw = autoAttack(r.stats) * (1 + r.amp);
  const aa = afterResist(aaRaw, "physical", r.target) + afterResist(r.onHitMagic * (1 + r.amp), "magic", r.target);
  const attacks = scn.combo.AA ?? 2;
  parts.push({ id: "AA", per: aa, type: "physical", count: attacks, total: 0 });
  const shape = { attacks, abilities: parts.filter((p) => p.id !== "P" && p.id !== "AA").reduce((s, p) => s + p.count, 0) };
  const effect = (id: string, raw: number, type: DamageType, trigger: Trigger | undefined, item?: string) => {
    const auto = trigger ? autoCount(trigger, shape) : 1;
    parts.push({ id, per: afterResist(raw * (1 + r.amp), type, r.target), type, count: scn.combo[id] ?? auto, auto, trigger, item, total: 0 });
  };
  for (const p of r.procs) {
    const type: DamageType = p.type === "adaptive" ? (r.stats.bonusAd > r.stats.ap ? "physical" : "magic") : p.type;
    effect(p.id, p.amount(r.stats, r.target), type, RUNE_TRIGGERS[p.ref]);
  }
  for (const p of items) effect(p.id, p.amount(r.calc, r.target.hp), p.type, p.trigger, p.itemId);
  // In order against the target's health (abilities that hit wounded targets harder go last).
  const start = Math.min(100, Math.max(1, scn.targetStart ?? 100));
  const sim = simulateCombo(parts, r.target.hp, 1 - start / 100);
  parts.forEach((p, k) => {
    p.total = sim.totals[k] ?? 0;
    if (p.plan) p.hits = sim.hits[k];
  });
  const total = parts.reduce((s, p) => s + p.total, 0);
  const dps = aa * r.stats.attackSpeed;
  // Health left to take when the combo starts.
  const hp = (r.target.hp * start) / 100;
  return { parts, total, aa, dps, hp, start, ttk: dps > 0 ? hp / dps : Infinity };
}

function Combo({
  scn,
  update,
  r,
  spells,
  perks,
  byId,
  version,
}: {
  scn: Scn;
  update: (p: Partial<Scn> | ((s: Scn) => Partial<Scn>)) => void;
  bin: ChampionBin;
  r: Run;
  spells: Record<string, SpellInfo> | undefined;
  perks: Perk[];
  byId: Map<string, Item>;
  version: string;
}) {
  const perkById = new Map(perks.map((p) => [`rune:${p.id}`, p]));
  const c = r.combo;
  const hp = c.hp;
  const pct = hp > 0 ? (c.total / hp) * 100 : 0;
  const kills = c.total >= hp && hp > 0;
  const byType = (["physical", "magic", "true"] as DamageType[]).map((ty) => ({ ty, v: c.parts.filter((p) => p.type === ty).reduce((s, p) => s + p.total, 0) }));
  // One cast of an ability with several hits or a finisher: its first cast in this combo.
  const perCast = (p: ComboPart) => (p.hits?.length ? p.hits.reduce((a, b) => a + b, 0) : p.per);
  const planText = (p: ComboPart) =>
    p.plan && p.hits
      ? [...p.plan.notes.map((n) => t(n.text, n.vars)), p.hits.length > 1 ? t("Hits: {list}", { list: p.hits.map((h) => formatNumber(Math.round(h))).join(" · ") }) : "", p.count > 1 ? t("All casts: {n}", { n: formatNumber(Math.round(p.total)) }) : ""].filter(Boolean).join(String.fromCharCode(10))
      : undefined;
  const label = (p: ComboPart) => (p.id === "AA" ? t("Basic attack") : p.item ? byId.get(p.item)?.name ?? p.item : spells?.[p.id]?.name ?? perkById.get(p.id)?.name ?? p.id);
  const icon = (p: ComboPart) => {
    const id = p.id;
    if (p.item) return <ItemIcon version={version} id={p.item} size={32} />;
    const src = id === "AA" ? null : spells?.[id]?.icon ?? lcuAssetUrl(perkById.get(id)?.iconPath);
    return src ? <GameImage src={src} alt="" className="h-8 w-8 border border-gold-5" /> : <div className="flex h-8 w-8 items-center justify-center border border-gold-5 text-[10px] text-gold-2">{t("AA")}</div>;
  };
  return (
    <Panel
      title={t("Combo against the target")}
      actions={
        <label className="flex items-center gap-2 text-[11px] text-grey-1" title={t("Health the target has when the combo starts. Abilities that deal more to wounded targets use it.")}>
          {t("Target health at the start (%)")}
          <Stepper value={c.start} min={1} max={100} width="w-10" onChange={(v) => update({ targetStart: v })} />
        </label>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
        {c.parts.map((p) => {
          const manual = p.auto !== undefined && scn.combo[p.id] !== undefined && scn.combo[p.id] !== p.auto;
          const name = label(p);
          return (
            <div key={p.id} className={`flex items-center gap-2 border bg-hex-black p-1.5 ${p.count ? "border-gold-5" : "border-grey-3 opacity-60"}`}>
              {icon(p)}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] text-grey-1" title={name}>
                  {name}
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-[12px] font-semibold tabular-nums ${TYPE_STYLE[p.type].text}`} title={planText(p)}>
                    {formatNumber(Math.round(perCast(p)))}
                  </span>
                  {p.plan && (
                    <span className="truncate text-[10px] text-gold-3" title={planText(p)}>
                      {p.plan.hits > 1 ? t("{n} hits", { n: p.plan.hits }) : t("finisher")}
                    </span>
                  )}
                  {p.trigger && (
                    <span className="truncate text-[10px] text-grey-faint" title={triggerText(p.trigger)}>
                      {manual ? t("set by hand") : t("auto")}
                    </span>
                  )}
                </div>
              </div>
              {manual && (
                <button
                  className="text-grey-faint hover:text-gold-1"
                  title={t("Back to the automatic count ({n})", { n: p.auto ?? 0 })}
                  onClick={() =>
                    update((s) => {
                      const next = { ...s.combo };
                      delete next[p.id];
                      return { combo: next };
                    })
                  }
                >
                  <RotateCcw size={12} />
                </button>
              )}
              <Stepper value={p.count} min={0} max={20} width="w-8" onChange={(v) => update((s) => ({ combo: { ...s.combo, [p.id]: v } }))} />
            </div>
          );
        })}
      </div>
      {c.parts.some((p) => p.trigger) && <div className="mt-2 text-[11px] text-grey-faint">{t("Item and rune effects count themselves from the attacks and abilities above; hover \"auto\" for the rule.")}</div>}

      <div className="mt-5">
        <div className="flex items-baseline justify-between">
          <span className="text-[12px] text-grey-1">{t("Total damage")}</span>
          <span className={`font-display text-[24px] font-bold tabular-nums ${kills ? "text-[#7fe39a]" : "text-gold-1"}`}>
            {formatNumber(Math.round(c.total))} <span className="text-[13px] text-grey-faint">/ {formatNumber(Math.round(hp))}</span>
          </span>
        </div>
        <div className="relative mt-2 h-5 overflow-hidden border border-hex-line2 bg-hex-black">
          <div className="absolute inset-y-0 left-0 flex" style={{ width: `${Math.min(100, pct)}%` }}>
            {byType.map(({ ty, v }) => (v > 0 ? <div key={ty} className={`${TYPE_STYLE[ty].bar} opacity-80`} style={{ width: `${(v / Math.max(1, c.total)) * 100}%` }} /> : null))}
          </div>
          <div className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-hex-black mix-blend-screen">
            <span className="text-gold-1 mix-blend-normal">{formatPercent(pct)}</span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          {byType.map(({ ty, v }) =>
            v > 0 ? (
              <span key={ty} className="flex items-center gap-1.5 text-grey-faint">
                <span className={`h-2 w-2 ${TYPE_STYLE[ty].bar}`} /> {t(TYPE_STYLE[ty].label)} {formatNumber(Math.round(v))}
              </span>
            ) : null,
          )}
          <span className={`ml-auto font-semibold ${kills ? "text-[#7fe39a]" : "text-grey-1"}`}>
            {kills ? t("Kills the target") : t("{hp} health left", { hp: formatNumber(Math.round(hp - c.total)) })}
          </span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-4 border-t border-hex-line pt-4 md:grid-cols-4">
        <Tile label={t("Basic attack")} value={formatNumber(Math.round(c.aa))} sub={t("average, with crits")} />
        <Tile label={t("Attack DPS")} value={formatNumber(Math.round(c.dps))} sub={t("{as} attacks/s", { as: formatDecimal(r.stats.attackSpeed, 2) })} />
        <Tile label={t("Time to kill")} value={Number.isFinite(c.ttk) ? t("{s} s", { s: formatDecimal(c.ttk, 1) }) : "—"} sub={t("with basic attacks only")} />
        <Tile label={t("Target resists")} value={`${Math.round(r.target.effArmor)} / ${Math.round(r.target.effMr)}`} sub={t("armor / MR after penetration")} />
      </div>
      {(r.amp > 0 || r.abilityAmp > 0) && (
        <p className="mt-3 text-[11px] text-grey-faint">
          {t("Damage bonuses: {all} all damage, {ab} abilities.", { all: formatPercent(r.amp * 100), ab: formatPercent(r.abilityAmp * 100) })}
        </p>
      )}
    </Panel>
  );
}

function CompareStrip({ a, b }: { a: Run; b: Run }) {
  const rows: { label: string; a: number; b: number; fmt?: (n: number) => string }[] = [
    { label: t("Combo damage"), a: a.combo.total, b: b.combo.total },
    { label: t("Attack DPS"), a: a.combo.dps, b: b.combo.dps },
    { label: t("Health"), a: a.stats.hp, b: b.stats.hp },
    { label: t("Attack Damage"), a: a.stats.ad, b: b.stats.ad },
    { label: t("Ability Power"), a: a.stats.ap, b: b.stats.ap },
    { label: t("Armor"), a: a.stats.armor, b: b.stats.armor },
    { label: t("Magic Resist"), a: a.stats.mr, b: b.stats.mr },
    { label: t("Ability Haste"), a: a.stats.ah, b: b.stats.ah },
  ];
  return (
    <Panel title={t("Scenario A vs B")} actions={<ArrowLeftRight size={14} className="text-gold-3" />}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rows.map((x) => {
          const d = x.b - x.a;
          const rel = x.a ? (d / x.a) * 100 : 0;
          return (
            <div key={x.label} className="border border-hex-line bg-hex-black/40 p-2.5">
              <div className="truncate text-[10px] uppercase tracking-[0.08em] text-grey-faint">{x.label}</div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-[13px] text-grey-1">{formatNumber(Math.round(x.a))}</span>
                <span className="text-grey-2">→</span>
                <span className="text-[14px] font-semibold text-gold-1">{formatNumber(Math.round(x.b))}</span>
              </div>
              {Math.round(d) !== 0 && (
                <div className={`text-[11px] tabular-nums ${d > 0 ? "text-[#7fe39a]" : "text-loss"}`}>
                  {d > 0 ? "+" : ""}
                  {formatNumber(Math.round(d))} ({rel > 0 ? "+" : ""}
                  {formatPercent(rel)})
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
