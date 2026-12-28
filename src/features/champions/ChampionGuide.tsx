// The champion's card › Guide: how the champion is played this patch, lane by lane, from OP.GG's games
// (the tables champion select uses): its tier, runes, items, skill order, and who it does well or
// badly against. Runes go to the client on Hexcore's own page, items as Hexcore's item set.
import { useEffect, useState, type ReactNode } from "react";
import { BookmarkPlus, ChevronRight, ShoppingBag } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { useLookup } from "@/components/Loadout";
import { FadeSwitch } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { PositionIcon } from "@/features/client-tools/play/queueInfo";
import { itemSetLabels } from "@/features/client-tools/ItemAdvicePanel";
import { laneName } from "@/features/champselect/TeamColumn";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { bestFirst, fetchChampionBuild, pickBest, type BuildOption, type ChampBuild } from "@/lib/champBuild";
import { maxOrder, playedLanes, rivals, type LaneTables, type PlayedLane, type Rival } from "@/lib/championGuide";
import { ddImg, stripTags, type DDChampionDetail, type DDContext } from "@/lib/ddragon";
import { fetchCounters, type CounterData } from "@/lib/draftMeta";
import { errorMessage, formatNumber } from "@/lib/format";
import { writeItemSet } from "@/lib/itemAdvice";
import type { Lane } from "@/lib/laneMeta";
import { openChampion } from "@/lib/links";
import { writeRunes } from "@/lib/runes";
import { formatPercent } from "@/lib/statNames";
import type { CurrentSummoner } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const pct = (v: number, digits = 1) => formatPercent(Number((v * 100).toFixed(digits)), digits);
const rate = (o: BuildOption<unknown>) => (o.play ? o.win / o.play : 0);

export function Block({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="border border-hex-line bg-hex-black/60">
      <div className="flex h-[42px] items-center justify-between gap-3 border-b border-hex-line px-4">
        <h3 className="lol-eyebrow">{title}</h3>
        {actions}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Asked({ o }: { o: BuildOption<unknown> }) {
  return (
    <span className="shrink-0 text-right text-[12px] leading-[16px] tabular-nums">
      <span className={`block font-semibold ${rate(o) >= 0.5 ? "text-win" : "text-loss"}`}>{pct(rate(o))}</span>
      <span className="block text-[11px] text-grey-faint">{t("{n}% pick rate", { n: Math.round(o.pickRate * 100) })}</span>
    </span>
  );
}

/** A picture with its name and text on hover, from the game's data. */
function Art({ entry, size, round = false, dim = false }: { entry?: { name: string; iconPath?: string; shortDesc?: string; description?: string }; size: number; round?: boolean; dim?: boolean }) {
  const text = stripTags(entry?.shortDesc ?? "").replace(/\s+/g, " ").trim();
  return (
    <span title={entry ? (text ? `${entry.name}\n${text}` : entry.name) : undefined} className={`block shrink-0 overflow-hidden ${round ? "rounded-full" : "border border-hex-line2"} ${dim ? "opacity-80" : ""}`} style={{ width: size, height: size }}>
      {entry?.iconPath && <GameImage src={lcuAssetUrl(entry.iconPath)} alt={entry.name} className="h-full w-full object-contain" />}
    </span>
  );
}

function Runes({ build, championId, connected }: { build: ChampBuild; championId: number; connected: boolean }) {
  const perks = useLookup("perks.json");
  const styles = useLookup("perkstyles.json");
  const [saving, setSaving] = useState(false);
  const best = pickBest(build.runes);
  if (!best) return null;
  const { primaryStyleId, subStyleId, perkIds } = best.value;
  const keystone = perks?.get(perkIds[0]!);
  const save = () => {
    setSaving(true);
    writeRunes(best.value, championId)
      .then(() => notify.success(t("Runes saved"), t("They are on the page \"Hexcore\" and in use.")))
      .catch((e: unknown) => notify.error(t("Could not save the runes"), errorMessage(e) === "NO_FREE_PAGE" ? t("Every rune page is taken. Delete one in Collection, Runes.") : errorMessage(e)))
      .finally(() => setSaving(false));
  };
  return (
    <Block
      title={t("Runes")}
      actions={
        <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!connected || saving} title={connected ? undefined : t("Opens once you're signed in to the client.")} onClick={save}>
          {saving ? <Spinner size={12} /> : <BookmarkPlus size={13} />} {t("Save to the client")}
        </button>
      }
    >
      <div className="flex items-center gap-4">
        <Art entry={keystone} size={52} round />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-gold-1">{keystone?.name}</div>
          <div className="mt-2 flex items-center gap-2">
            <Art entry={styles?.get(primaryStyleId)} size={20} round dim />
            {perkIds.slice(1, 4).map((id) => (
              <Art key={id} entry={perks?.get(id)} size={30} round />
            ))}
            <span aria-hidden className="mx-1 h-[26px] w-px bg-hex-line2" />
            <Art entry={styles?.get(subStyleId)} size={20} round dim />
            {perkIds.slice(4, 6).map((id) => (
              <Art key={id} entry={perks?.get(id)} size={30} round />
            ))}
            <span aria-hidden className="mx-1 h-[26px] w-px bg-hex-line2" />
            {perkIds.slice(6).map((id, i) => (
              <Art key={i} entry={perks?.get(id)} size={22} round />
            ))}
          </div>
        </div>
        <Asked o={best} />
      </div>
    </Block>
  );
}

function Items({ build, championId, summonerId }: { build: ChampBuild; championId: number; summonerId?: number }) {
  const items = useLookup("items.json");
  const [saving, setSaving] = useState(false);
  const starter = pickBest(build.starter);
  const boots = pickBest(build.boots);
  const cores = bestFirst(build.core, 0.03).slice(0, 2);
  const used = new Set(cores[0]?.value ?? []);
  const late = bestFirst(build.lastItems.filter((o) => o.value.length === 1 && !used.has(o.value[0]!)), 0.03).slice(0, 6);
  const row = (label: string, o: BuildOption<number[]> | null | undefined, arrows = false) =>
    o && (
      <div className="flex min-h-[44px] items-center gap-3">
        <span className="w-[92px] shrink-0 text-[12px] text-grey-faint">{label}</span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {o.value.map((id, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {arrows && i > 0 && <ChevronRight size={13} className="text-grey-2" />}
              <Art entry={items?.get(id)} size={34} />
            </span>
          ))}
        </span>
        <Asked o={o} />
      </div>
    );
  const save = () => {
    if (!summonerId) return;
    setSaving(true);
    writeItemSet(summonerId, championId, 11, { starter: starter?.value ?? [], core: cores[0]?.value ?? [], boots: boots?.value[0] ?? null, situational: [] }, itemSetLabels())
      .then(() => notify.success(t("Item set written"), t("It is in the in-game shop as \"Hexcore\".")))
      .catch((e: unknown) => notify.error(t("Could not write the item set"), errorMessage(e)))
      .finally(() => setSaving(false));
  };
  return (
    <Block
      title={t("Items")}
      actions={
        <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!summonerId || saving} title={summonerId ? undefined : t("Opens once you're signed in to the client.")} onClick={save}>
          {saving ? <Spinner size={12} /> : <ShoppingBag size={13} />} {t("Write as item set")}
        </button>
      }
    >
      <div className="-my-1 divide-y divide-hex-line/60">
        {row(t("Starter"), starter)}
        {row(t("Boots"), boots)}
        {cores.map((c, i) => (
          <div key={i}>{row(i === 0 ? t("Core items") : t("Or"), c, true)}</div>
        ))}
        {late.length > 0 && (
          <div className="flex min-h-[44px] items-center gap-3">
            <span className="w-[92px] shrink-0 text-[12px] text-grey-faint">{t("Late items")}</span>
            <span className="flex gap-1.5">
              {late.map((o) => (
                <Art key={o.value[0]} entry={items?.get(o.value[0]!)} size={34} />
              ))}
            </span>
          </div>
        )}
      </div>
    </Block>
  );
}

const KEYS = ["Q", "W", "E", "R"] as const;

function Skills({ build, detail, ctx }: { build: ChampBuild; detail: DDChampionDetail; ctx: DDContext }) {
  const best = pickBest(build.skills);
  if (!best) return null;
  const order = best.value;
  const first = maxOrder(order);
  const art = (k: string) => {
    const s = detail.spells[KEYS.indexOf(k as (typeof KEYS)[number])];
    return s ? <GameImage src={ddImg.spell(ctx, s.image.full)} alt={s.name} className="h-full w-full" /> : null;
  };
  return (
    <Block title={t("Skill order")} actions={<span className="text-[12px] text-grey-1">{t("Max first: {order}", { order: first.join(" › ") })}</span>}>
      <div className="flex flex-col gap-[3px]">
        {KEYS.map((k) => (
          <div key={k} className="flex items-center gap-[3px]">
            <span className="mr-2 h-[26px] w-[26px] shrink-0 overflow-hidden border border-hex-line2">{art(k)}</span>
            {order.map((x, i) => (
              <span key={i} className={`flex h-[26px] min-w-0 flex-1 items-center justify-center text-[11px] font-bold tabular-nums ${x !== k ? "bg-white/[0.04] text-transparent" : k === "R" ? "bg-gold-3 text-hex-black" : "bg-gold-5 text-gold-1"}`}>{i + 1}</span>
            ))}
          </div>
        ))}
      </div>
    </Block>
  );
}

export function Rivals({ title, list, good, digits = 1 }: { title: string; list: Rival[]; good: boolean; /** 0 where a handful of games stand behind it. */ digits?: number }) {
  const champs = useChampions();
  return (
    <Block title={title}>
      {list.length === 0 ? (
        <p className="py-2 text-[12px] text-grey-faint">{t("Too few games to say.")}</p>
      ) : (
        <div className="-my-1.5">
          {list.map((r) => (
            <button key={r.championId} type="button" onClick={() => openChampion(r.championId)} title={t("{n} games", { n: formatNumber(r.games) })} className="-mx-4 flex h-[38px] w-[calc(100%+32px)] items-center gap-3 px-4 text-left transition-colors hover:bg-gold-1/[0.05]">
              <ChampionIcon id={r.championId} size={28} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-gold-1">{champs?.get(r.championId)?.name}</span>
              <span className={`text-[13px] font-semibold tabular-nums ${good ? "text-win" : "text-loss"}`}>{pct(r.winRate, digits)}</span>
            </button>
          ))}
        </div>
      )}
    </Block>
  );
}

function Lane({ x, active, onClick }: { x: PlayedLane; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`flex h-[44px] items-center gap-2.5 border px-3 text-left transition-colors duration-150 ${active ? "border-gold-3 bg-gold-6/70" : "border-hex-line2 bg-hex-black/50 hover:border-gold-4"}`}>
      <PositionIcon light={active} position={x.lane.toUpperCase()} size={20} />
      <span className="leading-[15px]">
        <span className={`block text-[13px] ${active ? "text-gold-1" : "text-grey-1"}`}>{laneName(x.lane)}</span>
        <span className="block text-[11px] tabular-nums text-grey-faint">{t("{n}% of its games", { n: Math.round(x.meta.roleRate * 100) })}</span>
      </span>
    </button>
  );
}

function Figure({ label, value, tone = "text-gold-1" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0 border-l-2 border-gold-5 bg-hex-black/60 px-3 py-2">
      <div className="truncate text-[11px] text-grey-faint">{label}</div>
      <div className={`font-display text-[18px] font-bold leading-[24px] tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

export function ChampionGuide({ championId, detail, ctx, tables }: { championId: number; detail: DDChampionDetail | null; ctx: DDContext; /** Null while they load; empty when OP.GG has nothing. */ tables: LaneTables | null }) {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { retry: false });
  const lanes = tables ? playedLanes(tables, championId) : [];
  const [picked, setPicked] = useState<Lane | null>(null);
  const at = lanes.find((x) => x.lane === picked) ?? lanes[0];
  const lane = at?.lane ?? null;
  const [state, setState] = useState<{ key: string; build: ChampBuild | null; counters: CounterData | null } | null>(null);
  const key = `${championId}:${lane}`;
  useEffect(() => {
    if (!lane) return;
    let alive = true;
    void Promise.all([fetchChampionBuild(championId, lane, "ranked").catch(() => null), fetchCounters(championId, lane).catch(() => null)]).then(([build, counters]) => alive && setState({ key: `${championId}:${lane}`, build, counters }));
    return () => {
      alive = false;
    };
  }, [championId, lane]);
  const here = state?.key === key ? state : null;
  const sides = here?.counters ? rivals(here.counters) : null;

  if (!tables || (at && !detail))
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );
  if (!at) return <p className="py-8 text-center text-[13px] leading-[19px] text-grey-faint">{t("OP.GG has no games of this champion this patch, or can't be reached.")}</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {lanes.map((x) => (
          <Lane key={x.lane} x={x} active={x.lane === lane} onClick={() => setPicked(x.lane)} />
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Figure label={t("Tier##meta")} value={t("Tier {n}##meta", { n: at.meta.tier })} tone={at.meta.tier <= 2 ? "text-gold-2" : "text-gold-1"} />
        <Figure label={t("Win rate")} value={pct(at.meta.winRate)} tone={at.meta.winRate >= 0.5 ? "text-win" : "text-loss"} />
        <Figure label={t("Pick rate")} value={pct(at.meta.pickRate)} />
        <Figure label={t("Games")} value={formatNumber(at.meta.games)} />
      </div>
      <FadeSwitch id={here ? key : "wait"} className="flex flex-col gap-3">
        {!here ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <>
            {here.build ? (
              <>
                <Runes build={here.build} championId={championId} connected={!!me} />
                <Items build={here.build} championId={championId} summonerId={me?.summonerId} />
                {detail && <Skills build={here.build} detail={detail} ctx={ctx} />}
              </>
            ) : (
              <p className="py-6 text-center text-[13px] text-grey-faint">{t("The build couldn't be loaded.")}</p>
            )}
            {sides && (
              <div className="grid grid-cols-2 gap-3">
                <Rivals title={t("Good against")} list={sides.good} good />
                <Rivals title={t("Struggles against")} list={sides.bad} good={false} />
              </div>
            )}
            <p className="text-[11px] text-grey-2">{t("From OP.GG's ranked games of this patch. A choice few games stand behind is weighed towards the average.")}</p>
          </>
        )}
      </FadeSwitch>
    </div>
  );
}
