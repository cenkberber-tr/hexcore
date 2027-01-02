// The client's rune window in champion select: "Recommended" shows three pages as cards beside the
// champion's splash, "Editor" is the Collection's rune editor. Along the bottom, the lane the pages
// are for, and the summoner spells that come with them. Sizes are the client's at 1280 x 720.
// Hexcore adds up to three pages for this very draft next to the client's own: this patch's best, the
// one against the lane opponent and the one for both teams (lib/runeScenarios.ts).
//
// A page picked here goes on Hexcore's own rune page (see writeRunes in lib/runes.ts), and it stays: auto
// runes then leaves this champion alone.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sparkles, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { withEnglishName } from "@/components/EnglishWords";
import { ConfirmDialog, GameImage, Spinner } from "@/components/ui";
import { RuneEditor, orderStyles, pathColor, type LeaveGuard } from "@/features/runes/RuneInventory";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { formatDecimal, errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { LANES, type Lane } from "@/lib/laneMeta";
import { APP_RUNE_PAGE, defaultPerks, deletePage, markRunesByHand, runeOptions, runesByHand, setCurrentPage, writeRunes, type Perk, type PerkStyle, type RuneInventory, type RuneOption, type RunePage, type RuneTarget } from "@/lib/runes";
import type { ReasonCode } from "@/lib/runeScenarios";
import { useAutomation } from "@/stores/automation";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";
import { CS_ART } from "./art";
import { laneName } from "./TeamColumn";
import type { SpellInfo } from "./SpellTip";

export type RuneTab = "recommended" | "editor";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/perks/images/rune-recommender";
const LANE_ICON: Record<Lane, string> = { top: "top", jungle: "jungle", middle: "middle", bottom: "bottom", utility: "utility" };
/** What a page is built for, in the client's words. */
const ATTRIBUTE: Record<string, string> = {
  kHealing: tk("Healing"),
  kMana: tk("Mana"),
  kBurstDamage: tk("Burst Damage"),
  kDamagePerSecond: tk("DPS"),
  kUtility: tk("Utility"),
  kGold: tk("Gold"),
  kCooldown: tk("Cooldown"),
  kMoveSpeed: tk("Move Speed"),
  kDurability: tk("Durability"),
};
const SMITE = 11;
const FLASH = 4;

/** A choice of this window, remembered on this computer. */
function useChoice<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      return (localStorage.getItem(`hexcore.rune-window.${key}`) as T | null) ?? initial;
    } catch {
      return initial;
    }
  });
  return [
    value,
    (v) => {
      setValue(v);
      try {
        localStorage.setItem(`hexcore.rune-window.${key}`, v);
      } catch {
        /* storage unavailable: keep it for this session */
      }
    },
  ];
}

/** The spells that come with a page, as the client gives them: Smite for the jungle and only there. */
export function spellsFor(spells: number[] | undefined, lane: string, allowed: (id: number) => boolean, swapped: boolean): [number, number] | null {
  if (!spells || spells.length !== 2) return null;
  let [a, b] = spells as [number, number];
  if (lane === "jungle" && a !== SMITE && b !== SMITE) {
    if (a === FLASH) b = SMITE;
    else a = SMITE;
  }
  if (!allowed(a) || !allowed(b) || a === b) return null;
  return swapped ? [b, a] : [a, b];
}

export function RuneWindow({
  open,
  tab,
  onTab,
  onClose,
  championId,
  target,
  pages,
  current,
  refetch,
  spellById,
  spellAllowed,
  onSpells,
  sample,
  keep,
}: {
  open: boolean;
  tab: RuneTab;
  onTab: (tab: RuneTab) => void;
  onClose: () => void;
  /** Locked in or hovered; 0 when there is none yet. */
  championId: number;
  target: RuneTarget;
  pages: RunePage[];
  current: RunePage | undefined;
  refetch: () => Promise<unknown>;
  spellById: Map<number, SpellInfo>;
  spellAllowed: (id: number) => boolean;
  onSpells: (spell1Id: number, spell2Id: number) => Promise<unknown>;
  sample: boolean;
  /** The runes go here instead of on a rune page (a Swiftplay pick has its own), with the spells when they are wanted too. */
  keep?: (runes: { primaryStyleId: number; subStyleId: number; perkIds: number[] }, spells: [number, number] | null) => Promise<void>;
}) {
  const guard: LeaveGuard = useRef(null);
  // Leaving the editor with changes asks first.
  const leave = (go: () => void) => (guard.current ? guard.current(go) : go());
  return (
    // Down to the window's bottom edge, as in the client: the timer stays in sight.
    <Modal open={open} onClose={() => leave(onClose)} label={t("Runes")} className="top-[41px] h-[637px] w-[1058px] !max-w-none">
      <Body
        {...{ tab, onTab, onClose, championId, target, pages, current, refetch, spellById, spellAllowed, onSpells, sample, keep, guard, leave }}
      />
      {/* On the frame's corner, as in the client. */}
      <button
        type="button"
        onClick={() => leave(onClose)}
        title={t("Close")}
        aria-label={t("Close")}
        className="absolute right-[-19px] top-[-19px] z-30 flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 text-gold-soft shadow-[0_0_0_3px_rgb(var(--hex-black))] transition-colors hover:border-gold-2 hover:text-gold-1"
      >
        <X size={15} strokeWidth={2.5} />
      </button>
    </Modal>
  );
}

function Body({
  tab,
  onTab,
  onClose,
  championId,
  target,
  pages,
  current,
  refetch,
  spellById,
  spellAllowed,
  onSpells,
  sample,
  keep,
  guard,
  leave,
}: Omit<Parameters<typeof RuneWindow>[0], "open"> & { guard: LeaveGuard; leave: (go: () => void) => void }) {
  const { data: perkList } = useGameData<Perk[]>("perks.json");
  const { data: styleData } = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const { data: inventory } = useLcuQuery<RuneInventory>(sample ? null : "/lol-perks/v1/inventory", { refetchOn: ["/lol-perks/v1/pages"] });
  const { data: champions } = useGameData<{ id: number; name: string }[]>("champion-summary.json");
  const nameOf = (id: number) => champions?.find((c) => c.id === id)?.name ?? "";
  const perks = useMemo(() => new Map((perkList ?? []).map((p) => [p.id, p])), [perkList]);
  const styles = useMemo(() => orderStyles(styleData?.styles ?? []), [styleData]);

  const [lane, setLane] = useState<Lane | "">((target.position.toLowerCase() as Lane) || "");
  const [source, setSource] = useChoice<"opgg" | "client">("source", "opgg");
  const [withSpells, setWithSpells] = useChoice<"1" | "0">("spells", "0");
  const [swapped, setSwapped] = useChoice<"1" | "0">("swapped", "0");
  const [editAfter, setEditAfter] = useChoice<"1" | "0">("edit-after", "0");
  // Automatic runes are champion select's; runes kept elsewhere are none of theirs.
  const autoRunes = useAutomation((s) => s.autoRunes) && !keep;
  const setAutomation = useAutomation((s) => s.set);

  // The pages follow the champion, the lane and the lane opponent.
  const [options, setOptions] = useState<RuneOption[] | null>(null);
  const { mapId, position, opponentId } = target;
  const allies = [...(target.allies ?? [])].sort().join();
  const enemies = [...(target.enemies ?? [])].sort().join();
  const asList = (s: string) => s.split(",").map(Number).filter(Boolean);
  const subject = `${championId}:${lane}:${mapId}`;
  const askedFor = useRef("");
  const ready = styles.length > 0;
  useEffect(() => {
    if (!championId || (sample && !ready)) return;
    let alive = true;
    // Another champion or lane starts over; the draft going on keeps the pages until the new ones are in.
    if (askedFor.current !== subject) setOptions(null);
    askedFor.current = subject;
    const asked = lane.toUpperCase();
    // The lane opponent is only the opponent in your own lane.
    const work = runeOptions(championId, { position: asked, mapId, opponentId: asked === position.toUpperCase() ? opponentId : undefined, allies: asList(allies), enemies: asList(enemies), prepare: true })
      .catch(() => [] as RuneOption[])
      .then((list) => (list.length || !sample ? list : sampleOptions(styles)));
    void work.then((list) => alive && setOptions(list));
    return () => {
      alive = false;
    };
  }, [championId, lane, mapId, position, opponentId, allies, enemies, subject, sample, ready, styles]);

  const has = (s: "opgg" | "client") => !!options?.some((o) => o.source === s);
  // One source without an answer: the other's pages, instead of an empty window.
  const from = options && !has(source) ? (source === "opgg" ? "client" : "opgg") : source;
  const cards = (options ?? []).filter((o) => o.source === from).slice(0, 3);
  // OP.GG has no spells with its pages: the client's for this champion and lane.
  const clientSpells = options?.find((o) => o.spellIds)?.spellIds;
  const spellsOf = (o: RuneOption) => spellsFor(o.spellIds ?? clientSpells, lane, spellAllowed, swapped === "1");

  const [busy, setBusy] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ n: number; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] }>();
  const onNow = current?.selectedPerkIds?.join();
  /** Runs what puts runes on for the player: auto runes keep off from before it starts, unless it fails. */
  const byHand = useCallback(
    async <T,>(write: () => Promise<T>): Promise<T> => {
      const before = runesByHand();
      if (!sample) markRunesByHand(championId);
      try {
        return await write();
      } catch (e) {
        if (!sample) markRunesByHand(before);
        throw e;
      }
    },
    [championId, sample],
  );
  async function choose(o: RuneOption) {
    if (busy !== null || sample) return;
    setBusy(o.perkIds.join());
    setChosen((c) => ({ n: (c?.n ?? 0) + 1, primaryStyleId: o.primaryStyleId, subStyleId: o.subStyleId, selectedPerkIds: o.perkIds }));
    try {
      const spells = withSpells === "1" ? spellsOf(o) : null;
      if (keep) await keep(o, spells);
      else await byHand(() => writeRunes(o, championId));
      if (spells && !keep) await onSpells(...spells).catch((e) => notify.error(t("Could not change summoner spells"), errorMessage(e)));
      await refetch();
      notify.success(o.scenario?.kinds.includes("teams") ? t("Runes set for both teams") : o.opponentId && !o.scenario?.likely ? t("Runes set against your lane opponent") : o.source === "client" ? t("The client's runes applied") : t("Hexcore's runes applied"));
      if (tab === "recommended") {
        if (editAfter === "1") onTab("editor");
        else onClose();
      }
    } catch (e) {
      notify.error(
        t("Could not apply runes"),
        errorMessage(e) === "NO_FREE_PAGE" ? t("The client refused a temporary page and all your rune page slots are used. Free one and try again.") : errorMessage(e),
      );
    } finally {
      setBusy(null);
    }
  }

  // ——— The editor ———
  const editable = useMemo(() => pages.filter((p) => p.isEditable), [pages]);
  const [picked, setPicked] = useState<number | "new" | null>(null);
  // The page in use, unless another was opened here; one that can't be edited starts a new page like it.
  const pageId = picked !== null && (picked === "new" || editable.some((p) => p.id === picked)) ? picked : current?.isEditable ? current.id : "new";
  const [deleting, setDeleting] = useState<RunePage | null>(null);
  const [working, setWorking] = useState(false);
  useEffect(() => {
    if (tab !== "editor") setPicked(null);
  }, [tab]);
  const canAdd = !!inventory?.canAddCustomPage;
  const create = useCallback(
    async (draft: { primaryStyleId: number; subStyleId: number; selectedPerkIds: number[] }) => {
      if (sample) return;
      // `after` writes them; without a free slot no page of your own is made.
      if (keep) return;
      await byHand(() => writeRunes({ primaryStyleId: draft.primaryStyleId, subStyleId: draft.subStyleId, perkIds: draft.selectedPerkIds }, championId));
    },
    [sample, championId, byHand, keep],
  );
  /** Another page chosen for runes that are kept elsewhere: they get its runes. */
  const copyPage = (id: number | "new") => {
    setPicked(id);
    const p = editable.find((x) => x.id === id);
    if (!p || !keep) return;
    setChosen((c) => ({ n: (c?.n ?? 0) + 1, primaryStyleId: p.primaryStyleId, subStyleId: p.subStyleId, selectedPerkIds: p.selectedPerkIds }));
    void keep({ primaryStyleId: p.primaryStyleId, subStyleId: p.subStyleId, perkIds: p.selectedPerkIds }, null).catch((e) => notify.error(t("Could not apply runes"), errorMessage(e)));
  };

  // The editor's row starts after the tab, as wide as its word is in the app's language ("Öneriler", "Recommended").
  const [tabWidth, setTabWidth] = useState(0);
  const tabWatch = useRef<ResizeObserver | null>(null);
  const tabRef = useCallback((el: HTMLDivElement | null) => {
    tabWatch.current?.disconnect();
    if (!el) return;
    setTabWidth(el.offsetWidth);
    tabWatch.current = new ResizeObserver(() => setTabWidth(el.offsetWidth));
    tabWatch.current.observe(el);
  }, []);

  const header = (
    <div className="absolute left-[35px] top-[38px] z-10 flex h-[30px] items-center">
      {!(keep && tab === "editor") && (
        <div ref={tabRef} className="shrink-0">
          <Tab on={tab === "recommended"} icon={`${ART}/runes-recommender-icon.png`} label={t("Recommended")} onClick={() => tab !== "recommended" && leave(() => onTab("recommended"))} />
        </div>
      )}
      {tab === "recommended" && <Tab on={false} icon={`${ART}/edit-page-icon.svg`} label={t("Editor")} onClick={() => onTab("editor")} className="ml-[24px]" />}
    </div>
  );

  return (
    <div className="absolute inset-0 overflow-hidden bg-hex-black">
      <FadeSwitch id={tab} className="h-full">
        {tab === "recommended" ? (
          <div className="relative h-full">
            {championId > 0 && (
              <div aria-hidden className="absolute inset-y-0 left-0 w-[390px] overflow-hidden [mask-image:linear-gradient(90deg,#000_35%,transparent)]">
                <GameImage key={championId} src={skinSplashUrl(championId * 1000)} alt="" className="absolute left-1/2 top-[-60px] h-[820px] w-[1458px] max-w-none -translate-x-1/2 object-cover" />
              </div>
            )}
            {/* Hexcore's own: whose pages these are. */}
            {has("opgg") && (
              <div className="absolute right-[40px] top-[38px] z-10 flex h-[30px] items-center gap-[20px]">
                {(["opgg", "client"] as const).filter(has).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={from === s}
                    onClick={() => setSource(s)}
                    className={`h-[28px] border-b-2 text-[13px] font-bold transition-colors duration-200 ${from === s ? "border-gold-2 text-gold-1" : "border-transparent text-grey-1 hover:text-gold-1"}`}
                  >
                    {s === "opgg" ? t("Hexcore's picks") : t("The client's picks")}
                  </button>
                ))}
              </div>
            )}
            {!championId ? (
              <Note>{t("Please select or lock in a champion to view.")}</Note>
            ) : !options || !perks.size ? (
              <div className="absolute left-[330px] right-0 top-[270px] flex justify-center">
                <Spinner size={26} />
              </div>
            ) : cards.length === 0 ? (
              <Note>{t("No recommended rune page found")}</Note>
            ) : (
              cards.map((o, i) => (
                <Card
                  key={`${from}-${i}-${o.perkIds.join()}`}
                  left={327 + i * 241 + (3 - cards.length) * 120}
                  option={o}
                  perks={perks}
                  nameOf={nameOf}
                  on={o.perkIds.join() === onNow}
                  busy={busy === o.perkIds.join()}
                  spells={withSpells === "1" ? spellsOf(o)?.map((id) => spellById.get(id)) : undefined}
                  onClick={() => void choose(o)}
                />
              ))
            )}
          </div>
        ) : !styles.length || !perks.size ? (
          <div className="flex h-full items-center justify-center">
            <Spinner size={26} />
          </div>
        ) : (
          <RuneEditor
            pages={editable}
            pageId={pageId}
            styles={styles}
            perks={perks}
            canAdd={canAdd}
            busy={working || busy !== null}
            onSwitch={(id) => {
              if (keep) return copyPage(id);
              setPicked(id);
              // As in the client, opening one of your pages here puts it on.
              if (id !== "new" && !sample) void byHand(() => setCurrentPage(id)).then(refetch).catch((e) => notify.error(t("Could not change the active page"), errorMessage(e)));
            }}
            onClose={onClose}
            onDelete={setDeleting}
            onSaved={async () => {
              await refetch();
              setPicked(null);
            }}
            refetch={async () => void (await refetch())}
            inWindow={{ guard, left: keep ? undefined : 35 + tabWidth + 20, locked: false, save: keep ? undefined : byHand, chosen, seed: current, newName: keep ? t("New rune page") : APP_RUNE_PAGE, create: canAdd ? undefined : create, keep: keep ? undefined : create, after: keep && ((d) => keep({ primaryStyleId: d.primaryStyleId, subStyleId: d.subStyleId, perkIds: d.selectedPerkIds }, null)) }}
          />
        )}
      </FadeSwitch>
      {header}

      {/* The bottom row, the same on both tabs. */}
      <div className="absolute left-[33px] top-[588px] z-10 flex h-[32px] items-center">
        {mapId === 11 &&
          LANES.map((l) => (
            <button
              key={l}
              type="button"
              title={laneName(l)}
              aria-label={laneName(l)}
              aria-pressed={lane === l}
              onClick={() => setLane(l)}
              className={`flex h-[32px] w-[38px] items-center justify-center transition-colors duration-150 ${lane === l ? "text-gold-1" : "text-gold-4 hover:text-gold-2"}`}
            >
              <span aria-hidden className="block h-[18px] w-[18px] bg-current" style={maskOf(CS_ART.position(LANE_ICON[l]))} />
            </button>
          ))}
        {tab === "recommended" ? (
          <>
            {mapId === 11 && <Divider />}
            <button
              type="button"
              role="switch"
              aria-checked={withSpells === "1"}
              title={t("Use the recommended summoner spells")}
              aria-label={t("Use the recommended summoner spells")}
              onClick={() => setWithSpells(withSpells === "1" ? "0" : "1")}
              className={`relative h-[30px] w-[55px] rounded-full border transition-colors duration-200 ${withSpells === "1" ? "border-teal-2 bg-teal-5" : "border-gold-4 bg-hex-black"}`}
            >
              <span className={`absolute left-[-1px] top-[-1px] flex h-[30px] w-[30px] items-center justify-center rounded-full border bg-grey-4 transition-transform duration-200 ${withSpells === "1" ? "translate-x-[25px] border-teal-2" : "border-gold-2"}`}>
                <img src={`${ART}/summoner-spell-icon.png`} alt="" className="h-[16px] w-[16px] object-contain" />
              </span>
            </button>
            <button
              type="button"
              disabled={withSpells !== "1"}
              title={t("Swap summoner spell positions")}
              aria-label={t("Swap summoner spell positions")}
              onClick={() => setSwapped(swapped === "1" ? "0" : "1")}
              className="ml-[10px] flex h-[30px] w-[30px] items-center justify-center rounded-full border border-gold-4 bg-grey-4 transition-[border-color,opacity] duration-200 enabled:hover:border-gold-1 disabled:opacity-40"
            >
              <img src={`${ART}/swap-summoner-spells-icon.png`} alt="" className="h-[16px] w-[16px] object-contain" />
            </button>
          </>
        ) : (
          cards.length > 0 && (
            <>
              {mapId === 11 && <Divider />}
              <span className="flex gap-[14px]">
                {cards.map((o) => {
                  const keystone = perks.get(o.perkIds[0]!);
                  const on = o.perkIds.join() === onNow;
                  return (
                    <button
                      key={o.perkIds.join()}
                      type="button"
                      disabled={busy !== null || sample}
                      title={titleOf(o, perks)}
                      aria-label={titleOf(o, perks)}
                      onClick={() => leave(() => (setPicked(null), void choose(o)))}
                      className={`h-[32px] w-[32px] overflow-hidden rounded-full border transition-[border-color,opacity] duration-200 ${on ? "" : "border-grey-3 opacity-60 hover:opacity-100"}`}
                      style={on ? { borderColor: pathColor(o.primaryStyleId) } : undefined}
                    >
                      <GameImage src={lcuAssetUrl(keystone?.iconPath)} alt="" className="h-full w-full" />
                    </button>
                  );
                })}
              </span>
            </>
          )
        )}
      </div>
      {autoRunes && (
        <div className={`absolute top-[554px] z-10 flex h-[28px] items-center gap-[10px] border border-gold-4 bg-hex-black/85 px-[12px] text-[12px] text-grey-1 ${tab === "recommended" ? "right-[33px]" : "left-[33px]"}`}>
          <Sparkles size={13} className="shrink-0 text-gold-2" />
          {t("Runes are set by themselves. Those you choose or edit stay.")}
          {tab === "editor" && (
            <button type="button" className="font-bold text-gold-2 transition-colors hover:text-gold-1" onClick={() => setAutomation({ autoRunes: false })}>
              {t("Turn off")}
            </button>
          )}
        </div>
      )}
      {tab === "recommended" && (
        <div className="absolute right-[33px] top-[588px] flex h-[32px] items-center gap-[24px]">
          {!keep && <Check checked={autoRunes} onChange={(v) => setAutomation({ autoRunes: v })} label={t("Set Hexcore's runes by itself")} />}
          <Check checked={editAfter === "1"} onChange={(v) => setEditAfter(v ? "1" : "0")} label={t("Open the editor after choosing a page")} />
        </div>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={t("Delete page")}
        confirmLabel={t("Delete")}
        danger
        busy={working}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const page = deleting;
          if (!page) return;
          setWorking(true);
          void deletePage(page.id)
            .then(async () => {
              notify.success(t("Rune page deleted"), page.name);
              setPicked(null);
              await refetch();
              // The pick's runes go on standing on a page: without one the client changes them.
              if (keep && current) await keep({ primaryStyleId: current.primaryStyleId, subStyleId: current.subStyleId, perkIds: current.selectedPerkIds }, null);
            })
            .catch((e) => notify.error(t("Could not delete the rune page"), errorMessage(e)))
            .finally(() => {
              setWorking(false);
              setDeleting(null);
            });
        }}
      >
        {deleting?.name}
      </ConfirmDialog>
    </div>
  );
}

const maskOf = (url: string) => ({ mask: `url(${url}) center / contain no-repeat`, WebkitMask: `url(${url}) center / contain no-repeat` });

const Divider = () => <span aria-hidden className="mx-[17px] block h-[32px] w-px bg-grey-3" />;

function Note({ children }: { children: ReactNode }) {
  return <p className="absolute left-[330px] right-[40px] top-[270px] text-center text-[14px] text-grey-1">{children}</p>;
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-[8px] text-[12px] tracking-[0.03em] text-grey-1 transition-colors hover:text-gold-1">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Tab({ on, icon, label, onClick, className = "" }: { on: boolean; icon: string; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-[30px] items-center gap-[10px] font-display text-[14px] font-bold tracking-[0.05em] transition-[color,opacity] duration-200 ${on ? "text-gold-1" : "text-grey-1 opacity-80 hover:text-gold-1 hover:opacity-100"} ${className}`}
    >
      <img src={icon} alt="" className={`h-[20px] w-[20px] object-contain transition-opacity duration-200 ${on ? "" : "opacity-60"}`} />
      {label}
    </button>
  );
}

/** The client's name for a page, "Team Shield + Utility"; OP.GG's go by their keystone. */
function titleOf(o: RuneOption, perks: Map<number, Perk>): string {
  const keystone = perks.get(o.perkIds[0]!);
  const attribute = o.attribute && ATTRIBUTE[o.attribute] ? t(ATTRIBUTE[o.attribute]!) : "";
  if (o.source === "client" && o.descriptor) return attribute ? `${o.descriptor} + ${attribute}` : o.descriptor;
  return keystone?.name ?? "";
}

const SHARD_COLOR = "#dbb062";

/** What a page is for in this draft, a line for each. */
function scenarioLabels(o: RuneOption, nameOf: (id: number) => string): string[] {
  const { kinds, likely } = o.scenario ?? { kinds: [] };
  const against = o.opponentId ? nameOf(o.opponentId) : "";
  const names = kinds.map((k) => (k === "meta" ? t("Meta") : k === "teams" ? t("For both teams") : likely ? t("If you face {name}", { name: against }) : t("Against {name}", { name: against })));
  if (names.length) return names;
  return [!against ? t("Also played") : likely ? t("If you face {name}", { name: against }) : t("Also against {name}", { name: against })];
}

const REASON: Record<ReasonCode, string> = {
  tanks: tk("{n} tanks against you"),
  squishy: tk("{n} soft targets, no tank"),
  burst: tk("{n} burst champions against you"),
  poke: tk("{n} long-range champions against you"),
  cc: tk("{n} champions with crowd control against you"),
  allyCc: tk("{n} teammates with crowd control"),
};

function Card({ left, option, perks, nameOf, on, busy, spells, onClick }: { left: number; option: RuneOption; perks: Map<number, Perk>; nameOf: (id: number) => string; on: boolean; busy: boolean; spells?: (SpellInfo | undefined)[]; onClick: () => void }) {
  const main = pathColor(option.primaryStyleId);
  const sub = pathColor(option.subStyleId);
  const small = (id: number, color: string, className = "", size = "h-[32px] w-[32px]") => {
    const p = perks.get(id);
    const about = stripTags(p?.shortDesc ?? "").trim();
    return (
      <span key={id} title={p ? `${p.name}${about ? `\n${about}` : ""}` : undefined} className={`block overflow-hidden rounded-full border-2 bg-grey-4 ${size} ${className}`} style={{ borderColor: color }}>
        <GameImage src={lcuAssetUrl(p?.iconPath)} alt={p?.name ?? ""} className="h-full w-full" />
      </span>
    );
  };
  const keystone = perks.get(option.perkIds[0]!);
  const scenario = option.scenario;
  // One line per reason, with the runes taken for it.
  const reasons = [...new Set(scenario?.reasons.map((r) => r.code))].map((code) => {
    const all = scenario!.reasons.filter((r) => r.code === code);
    return { code, n: all[0]!.n, runes: [...new Set(all.map((r) => perks.get(r.perkId)?.name))].filter(Boolean).join(", ") };
  });
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`group absolute top-[60px] w-[237px] outline-none transition-opacity duration-200 ${scenario ? "h-[520px]" : "h-[450px]"}`} style={{ left }}>
      {/* The client's light and corners round the page under the pointer; round the one in use they stay. */}
      <span aria-hidden className={`pointer-events-none absolute inset-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 ${on ? "opacity-100" : "opacity-0"}`}>
        <span className="absolute inset-x-[-40px] top-[-60px] h-[320px]" style={{ background: `radial-gradient(closest-side, ${main}55, transparent)` }} />
        {[
          "left-0 top-[62px] h-[180px] w-[28px] border-l border-t",
          "right-0 top-[62px] h-[180px] w-[28px] border-r border-t",
          "left-0 bottom-0 h-[180px] w-[70px] border-b border-l",
          "right-0 bottom-0 h-[180px] w-[70px] border-b border-r",
        ].map((c) => (
          <span key={c} className={`absolute ${c}`} style={{ borderColor: on ? "rgb(var(--gold-2))" : "rgb(var(--gold-soft))" }} />
        ))}
      </span>
      <span className="absolute left-1/2 top-[18px] block h-[96px] w-[96px] -translate-x-1/2 transition-transform duration-300 group-hover:scale-105" title={keystone?.name}>
        <GameImage src={lcuAssetUrl(keystone?.iconPath)} alt={keystone?.name ?? ""} className="h-full w-full object-contain" />
      </span>
      <span className="absolute inset-x-0 top-[125px] flex justify-center gap-[12px]">{option.perkIds.slice(1, 4).map((id, i) => small(id, main, i === 1 ? "mt-[13px]" : ""))}</span>
      <span className="absolute inset-x-[4px] top-[188px] flex h-[84px] items-center justify-center text-center font-display text-[20px] font-bold leading-[28px] tracking-[0.03em] text-gold-1">
        {scenario ? (
          <span className="flex flex-col items-center">
            {scenarioLabels(option, nameOf).map((l) => (
              <span key={l} className={`max-w-[225px] truncate text-[12px] uppercase leading-[15px] tracking-[0.06em] ${scenario.best ? "text-[rgb(var(--cool-lit))]" : "text-gold-2"}`}>
                {withEnglishName(l, option.opponentId ? nameOf(option.opponentId) : "")}
              </span>
            ))}
            <span className="mt-[3px] line-clamp-2 leading-[22px]">{titleOf(option, perks)}</span>
          </span>
        ) : (
          <span className="line-clamp-3">{titleOf(option, perks)}</span>
        )}
      </span>
      <span className="absolute inset-x-0 top-[281px] flex justify-center gap-[6px]">{option.perkIds.slice(4, 6).map((id) => small(id, sub))}</span>
      {/* The small runes too: two of them may be the same. */}
      <span className="absolute inset-x-0 top-[320px] flex justify-center gap-[7px]">
        {option.perkIds.slice(6, 9).map((id, i) => (
          <span key={i}>{small(id, SHARD_COLOR, "", "h-[22px] w-[22px]")}</span>
        ))}
      </span>
      <span className="absolute inset-x-0 top-[350px] flex h-[34px] flex-col items-center text-[12px] leading-[16px] text-grey-1">
        {busy ? (
          <Spinner size={18} />
        ) : scenario && option.winRate === undefined ? (
          <span className="mt-[8px]">{t("Adjusted for this draft")}</span>
        ) : (
          option.winRate !== undefined && (
            <>
              <span className="text-[14px] font-bold text-win">{t("{n}% wins", { n: formatDecimal(option.winRate * 100, 1) })}</span>
              {t("{n} games", { n: formatNumber(option.play ?? 0) })}
            </>
          )
        )}
      </span>
      <span className={`absolute inset-x-0 top-[393px] flex justify-center gap-[8px] transition-opacity duration-200 ${spells ? "" : "opacity-0"}`}>
        {spells?.map((s, i) => (
          <span key={i} title={s?.name} className="block h-[34px] w-[34px] border border-gold-4 bg-hex-black">
            <GameImage src={lcuAssetUrl(s?.iconPath)} alt={s?.name ?? ""} className="h-full w-full" />
          </span>
        ))}
      </span>
      {scenario && (
        <span className={`absolute inset-x-[8px] flex flex-col items-center gap-[4px] text-center text-[11px] leading-[14px] text-grey-1 transition-[top] duration-200 ${spells ? "top-[434px]" : "top-[394px]"}`}>
          {scenario.best && <span className="font-display text-[11px] font-bold uppercase tracking-[0.06em] text-[rgb(var(--cool-lit))]">{t("Hexcore's top pick")}</span>}
          {reasons.slice(0, 2).map((r) => (
            <span key={r.code} className="line-clamp-2">
              {t(REASON[r.code], { n: r.n })}: <span className="text-gold-1">{r.runes}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

/** Pages for the sample of champion select, where there is no client to ask. */
function sampleOptions(styles: PerkStyle[]): RuneOption[] {
  const page = (i: number, source: "opgg" | "client"): RuneOption => {
    const a = styles[i % styles.length]!;
    const b = styles[(i + 1) % styles.length]!;
    return {
      source,
      primaryStyleId: a.id,
      subStyleId: b.id,
      perkIds: defaultPerks(a, b),
      ...(source === "opgg" ? { play: 4200 - i * 1100, winRate: 0.532 - i * 0.008 } : { spellIds: [4, 14] }),
    };
  };
  return [0, 1, 2].map((i) => page(i, "opgg")).concat([2, 3, 4].map((i) => page(i, "client")));
}
