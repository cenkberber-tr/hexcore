// "Choose your champions": the client's window for the two Swiftplay picks (rcp-fe-lol-parties
// quick-play-loadout-selector, 1032 x 560). Left: the two picks as splash rows with position, spells and
// runes, a diamond that swaps them, and the lobby's rules. Right: the champion grid or the cosmetics, and
// below it the runes (recommended, editor, page) and the ward. Picks are saved by lib/swiftplaySlots.ts.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flame, Search, X } from "lucide-react";
import { HoverTip } from "@/components/HoverTip";
import { ChampionIcon } from "@/components/league";
import { useLookup } from "@/components/Loadout";
import { Modal } from "@/components/Modal";
import { DURATION, EASE, FadeSwitch, Pop } from "@/components/motion";
import { GameImage, Select, Spinner } from "@/components/ui";
import { CS_ART } from "@/features/champselect/art";
import { WardButton } from "@/features/champselect/Cosmetics";
import { RuneWindow, type RuneTab } from "@/features/champselect/RuneWindow";
import { SpellPicker } from "@/features/champselect/SpellPicker";
import type { SpellInfo } from "@/features/champselect/SpellTip";
import { PathGlyph } from "@/features/runes/RuneInventory";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { isRealChampionId } from "@/lib/champions";
import { errorMessage } from "@/lib/format";
import { useChromaParents, useGameData, useSkinNames } from "@/lib/gameData";
import { aliasFitsLane, type Lane } from "@/lib/laneMeta";
import { swiftplayRules } from "@/lib/lobbyRules";
import type { Perk, RunePage } from "@/lib/runes";
import { fold } from "@/lib/searchText";
import { fitSmite, hasRunes, lastRunesOf, readRunes, SMITE, writeSlots } from "@/lib/swiftplaySlots";
import type { Lobby, QuickPlaySlot, SkinMinimal } from "@/lib/types";
import { useFavorites } from "@/stores/favorites";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { pairOf, slotsOf, type Pair } from "./QuickPlaySlots";

const PARTIES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default";
const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images";
const CS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default/images";

interface OwnedChamp {
  id: number;
  name: string;
  ownership: { owned: boolean };
  freeToPlay: boolean;
}

/** What Swiftplay lets you choose: no Fill, as in the client. */
const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
const LANE_OF: Record<string, Lane> = { TOP: "top", JUNGLE: "jungle", MIDDLE: "middle", BOTTOM: "bottom", UTILITY: "utility" };
const NUMERAL = ["I", "II"] as const;

function encodePerks(perkIds: number[], perkStyle: number, perkSubStyle: number): string {
  return JSON.stringify({ perkIds, perkStyle, perkSubStyle });
}

/** A pick's runes in the shape of a rune page, for the rune window; nothing while it has none. */
function pageOf(raw: string): RunePage | undefined {
  const r = readRunes(raw);
  return r ? { id: 0, name: "", current: true, isEditable: false, isDeletable: false, primaryStyleId: r.perkStyle, subStyleId: r.perkSubStyle, selectedPerkIds: r.perkIds } : undefined;
}

function useQuickPlay(lobby: Lobby) {
  const summonerId = lobby.localMember.summonerId;
  const mapId = lobby.gameConfig.mapId || 11;
  // This queue's own list: what it doesn't let in (a champion turned off for the mode) isn't there.
  const perQueue = useLcuQuery<OwnedChamp[]>(summonerId ? `/lol-champions/v1/inventories/${summonerId}/${lobby.gameConfig.queueId}/champions-minimal-per-queue` : null, { retry: false });
  const { data: owned } = useLcuQuery<OwnedChamp[]>("/lol-champions/v1/owned-champions-minimal");
  const { data: pages, refetch: refetchPages } = useLcuQuery<RunePage[]>("/lol-perks/v1/pages", { refetchOn: ["/lol-perks/v1/pages"] });
  const { data: allSkins } = useLcuQuery<SkinMinimal[]>(summonerId ? `/lol-champions/v1/inventories/${summonerId}/skins-minimal` : null);
  const { data: mastery } = useLcuQuery<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const { data: spellData } = useGameData<SpellInfo[]>("summoner-spells.json");
  const champById = useChampions();
  const [busy, setBusy] = useState(false);
  const slots = useMemo(() => slotsOf(lobby.localMember), [lobby.localMember]);

  const playable = useMemo(() => {
    const points = new Map((mastery ?? []).map((m) => [m.championId, m.championPoints]));
    // The client's list can name a champion twice (owned and in the free rotation): once each here.
    const seen = new Set<number>();
    const open = Array.isArray(perQueue.data) && perQueue.data.length ? new Set(perQueue.data.map((c) => c.id)) : null;
    return (owned ?? [])
      .filter((c) => isRealChampionId(c.id) && (c.ownership?.owned || c.freeToPlay) && !seen.has(c.id) && !!seen.add(c.id))
      .map((c) => {
        const info = champById?.get(c.id);
        return { id: c.id, off: !!open && !open.has(c.id), free: c.freeToPlay && !c.ownership?.owned, name: info?.name ?? c.name, alias: info?.alias, roles: info?.roles, points: points.get(c.id) ?? 0 };
      });
  }, [owned, champById, mastery, perQueue.data]);

  const spells = useMemo(() => {
    const loc = localeTag();
    return (spellData ?? []).filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC")).sort((a, b) => a.name.localeCompare(b.name, loc));
  }, [spellData]);

  async function change(next: Pair, index: 0 | 1, patch: Partial<QuickPlaySlot>): Promise<Pair> {
    const cur = { ...next[index], ...patch };
    const other = { ...next[index === 0 ? 1 : 0] };
    if (patch.championId !== undefined && patch.championId !== next[index].championId) {
      cur.skinId = patch.championId > 0 ? patch.championId * 1000 : 0;
      // As in the client, another champion comes with the runes last used on it.
      if (patch.championId > 0) cur.perks = (await lastRunesOf(patch.championId, cur.positionPreference)) ?? cur.perks;
    }
    if (patch.positionPreference) {
      // The other pick's position: the two change places.
      if (patch.positionPreference === other.positionPreference) other.positionPreference = next[index].positionPreference;
      for (const s of [cur, other]) fitSmite(s);
    }
    return index === 0 ? [cur, other] : [other, cur];
  }

  const write = (index: 0 | 1, patch: Partial<QuickPlaySlot>) => writeSlots((now) => change(pairOf(now), index, patch));

  async function save(index: 0 | 1, patch: Partial<QuickPlaySlot>) {
    setBusy(true);
    try {
      await write(index, patch);
    } catch (e) {
      notify.error(t("Could not update Swiftplay slots"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** Throws what the client refuses: the rune window says it. */
  async function keepRunes(index: 0 | 1, r: { primaryStyleId: number; subStyleId: number; perkIds: number[] }, pair: [number, number] | null) {
    const patch: Partial<QuickPlaySlot> = { perks: encodePerks(r.perkIds, r.primaryStyleId, r.subStyleId) };
    if (pair) [patch.spell1, patch.spell2] = pair;
    await write(index, patch);
  }

  async function swap() {
    setBusy(true);
    try {
      await writeSlots((now) => [...now].reverse());
    } catch (e) {
      notify.error(t("Could not update Swiftplay slots"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return {
    keepRunes,
    swap: () => void swap(),
    mapId,
    refetchPages,
    slots,
    playable,
    pages: pages ?? [],
    allSkins: allSkins ?? [],
    spells,
    busy,
    update: (index: 0 | 1, patch: Partial<QuickPlaySlot>) => void save(index, patch),
  };
}

/** The client's window for the two Swiftplay picks. */
export function QuickPlayPicker({ lobby, open, start, onClose }: { lobby: Lobby; open: boolean; start: 0 | 1; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("Choose your champions")} className="h-[562px] w-[1034px] !max-w-none">
      {open && <PickerBody lobby={lobby} start={start} onClose={onClose} />}
    </Modal>
  );
}

function PickerBody({ lobby, start, onClose }: { lobby: Lobby; start: 0 | 1; onClose: () => void }) {
  const q = useQuickPlay(lobby);
  const [active, setActive] = useState<0 | 1>(start);
  const [tab, setTab] = useState<"champions" | "cosmetics">("champions");
  const size = lobby.members.filter((m) => !m.isBot).length;
  const rules = swiftplayRules(size);
  const slot = q.slots[active];
  const [runeTab, setRuneTab] = useState<RuneTab>("editor");
  const [runesOpen, setRunesOpen] = useState(false);
  const openRunes = (at: RuneTab) => (setRuneTab(at), setRunesOpen(true));
  const spellById = useMemo(() => new Map(q.spells.map((s) => [s.id, s])), [q.spells]);
  /** The page the pick's runes stand on; the runes alone while it is on its way. */
  const page = useMemo(() => {
    const r = readRunes(slot.perks);
    return (r && q.pages.find((p) => hasRunes(p, r))) || pageOf(slot.perks);
  }, [slot.perks, q.pages]);
  // One box at a time over the rows: a pick's position or one of its spells.
  const [box, setBox] = useState<{ row: 0 | 1; kind: "position" | "spell1" | "spell2" } | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  // In the jungle Smite can change keys, not go: its box offers only the two spells the pick has.
  const boxed = box && box.kind !== "position" ? q.slots[box.row] : null;
  const boxSpells = boxed && boxed.positionPreference === "JUNGLE" && boxed[box!.kind as "spell1" | "spell2"] === SMITE ? q.spells.filter((s) => s.id === boxed.spell1 || s.id === boxed.spell2) : q.spells;
  useClickOutside(rows, box !== null, () => setBox(null));
  const toggle = (row: 0 | 1, kind: "position" | "spell1" | "spell2") => {
    setActive(row);
    setBox((b) => (b?.row === row && b.kind === kind ? null : { row, kind }));
  };

  return (
    <div className="flex h-full">
      <div className="flex w-[414px] shrink-0 flex-col justify-between bg-hex-black bg-no-repeat p-[20px] [background-size:100%_100%]" style={{ backgroundImage: `url(${PARTIES}/champion-modal-bg.png)` }}>
        <div>
          <h2 className="mb-[15px] flex items-center gap-[10px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">
            {t("Choose your champions")}
            {q.busy && <Spinner size={14} />}
          </h2>
          <div ref={rows} className="relative flex flex-col gap-[5px]">
            {([0, 1] as const).map((i) => (
              <PickRow
                key={i}
                index={i}
                slot={q.slots[i]}
                active={active === i}
                scarce={(lobby.scarcePositions ?? []).includes(q.slots[i].positionPreference)}
                spellById={spellById}
                onSelect={() => setActive(i)}
                onPosition={() => toggle(i, "position")}
                onSpell={(n) => toggle(i, n)}
                onRunes={() => (setActive(i), openRunes("editor"))}
              />
            ))}
            <button
              type="button"
              disabled={q.busy}
              onClick={() => (setBox(null), q.swap())}
              title={t("Swap the two picks")}
              aria-label={t("Swap the two picks")}
              className="group/swap absolute right-[21px] top-[71px] z-10 flex h-[31px] w-[31px] rotate-45 items-center justify-center border border-gold-4 bg-grey-4 transition-colors duration-150 enabled:hover:border-gold-1"
            >
              <img src={`${STATIC}/left-right-arrows.svg`} alt="" className="h-[18px] w-[18px] rotate-45 transition-[filter] group-hover/swap:brightness-125" />
            </button>
            <PositionBox row={box?.kind === "position" ? box.row : null} current={q.slots[box?.row ?? active].positionPreference} scarce={lobby.scarcePositions ?? []} onPick={(pos) => (setBox(null), q.update(box!.row, { positionPreference: pos }))} />
            <SpellPicker
              slot={box?.kind === "spell1" ? 1 : box?.kind === "spell2" ? 2 : null}
              spells={boxSpells}
              current={box && box.kind !== "position" ? q.slots[box.row][box.kind] : 0}
              className="left-[334px] top-[-36px]"
              pointer={box?.row === 1 ? 162 : 73}
              onPick={(id) => {
                if (!box || box.kind === "position") return;
                const s = q.slots[box.row];
                const otherKey = box.kind === "spell1" ? "spell2" : "spell1";
                setBox(null);
                q.update(box.row, { [box.kind]: id, ...(id === s[otherKey] ? { [otherKey]: s[box.kind] } : {}) });
              }}
            />
          </div>
        </div>
        <HoverTip
          side="top"
          className="block"
          tip={
            <div className="w-[300px] p-[20px] text-left text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
              <div className="pb-[10px] font-display text-[18px] font-bold leading-[22px] text-gold-1">{t("Swiftplay selection rules")}</div>
              <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{rules.heading}</div>
              <ul className="mt-[7px] list-disc pl-[18px]">
                {rules.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          }
        >
          <span className="flex h-[38px] items-center gap-[5px] border border-grey-4 bg-[#111318] px-[8px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-grey-1 transition-colors duration-200 hover:border-grey-3 hover:text-[#ccc4b3]">
            <img src={`${STATIC}/flag.svg`} alt="" className="h-[20px] w-[20px]" />
            {t("Lobby rules")}
          </span>
        </HoverTip>
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col p-[20px]">
        <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-[linear-gradient(180deg,transparent,rgb(var(--gold-6)),rgb(var(--gold-6)),transparent)]" />
        <button type="button" onClick={onClose} aria-label={t("Close")} className="absolute right-[12px] top-[12px] z-10 flex h-[20px] w-[20px] items-center justify-center text-gold-1 transition-colors hover:text-white">
          <X size={16} strokeWidth={2.6} />
        </button>
        <Tabs tab={tab} onTab={setTab} />
        <FadeSwitch id={tab} className="mt-[20px] flex min-h-0 flex-1 flex-col">
          {tab === "champions" ? (
            <Champions q={q} lobby={lobby} active={active} size={size} />
          ) : (
            <SkinGrid summonerId={lobby.localMember.summonerId} slot={slot} allSkins={q.allSkins} busy={q.busy} onChange={(skinId) => q.update(active, { skinId })} />
          )}
        </FadeSwitch>
        <div className="mt-[12px] flex h-[38px] shrink-0 items-center justify-center gap-[5px]">
          <RoundButton label={t("Recommended runes")} icon={`${CS}/perks/rune-recommender-icon.png`} disabled={slot.championId <= 0} onClick={() => openRunes("recommended")} />
          <RoundButton label={t("Edit runes")} icon={`${CS}/config/edit-perks-button.png`} disabled={slot.championId <= 0} onClick={() => openRunes("editor")} />
          <Select
            className="w-[333px]"
            aria-label={t("Rune page")}
            disabled={q.busy}
            value={page?.id ? String(page.id) : ""}
            onChange={(v) => {
              const p = q.pages.find((x) => String(x.id) === v);
              if (p) q.update(active, { perks: encodePerks(p.selectedPerkIds, p.primaryStyleId, p.subStyleId) });
            }}
            options={[...(page?.id ? [] : [{ value: "", label: page ? t("Recommended / Custom") : t("Choose rune page") }]), ...q.pages.map((p) => ({ value: String(p.id), label: p.name }))]}
          />
          <WardButton ready sample={false} />
        </div>
      </div>
      <RuneWindow
        open={runesOpen}
        tab={runeTab}
        onTab={setRuneTab}
        onClose={() => setRunesOpen(false)}
        championId={Math.max(0, slot.championId)}
        target={{ position: LANE_OF[slot.positionPreference] ? slot.positionPreference : "", mapId: q.mapId }}
        pages={q.pages}
        current={page}
        refetch={q.refetchPages}
        spellById={spellById}
        spellAllowed={(id) => spellById.has(id)}
        onSpells={async () => undefined}
        sample={false}
        keep={(r, pair) => q.keepRunes(active, r, pair)}
      />
    </div>
  );
}

function useClickOutside(ref: RefObject<HTMLElement>, on: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!on) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && latest.current();
    // Before the dialog hears of it: Escape closes the box alone.
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), latest.current());
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [on, ref]);
}

function Tabs({ tab, onTab }: { tab: "champions" | "cosmetics"; onTab: (t: "champions" | "cosmetics") => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  return (
    <div className="flex h-[24px] shrink-0 gap-[24px] pl-[12px]">
      {(["champions", "cosmetics"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={tab === k} onClick={() => onTab(k)} className={`relative h-full pb-[4px] font-display text-[13px] font-bold tracking-[0.05em] transition-colors duration-150 ${tab === k ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}>
          {k === "champions" ? t("Champion") : t("Cosmetics")}
          {tab === k && <motion.span layoutDependency={0} layoutId={`qp-tab-${rail}`} className="absolute inset-x-[-10px] bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgb(var(--gold-2)),transparent)]" />}
        </button>
      ))}
    </div>
  );
}

function RoundButton({ label, icon, disabled, onClick }: { label: string; icon: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className="group/rb flex h-[31px] w-[31px] shrink-0 items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 transition-[border-color,opacity] duration-150 enabled:hover:border-gold-1 disabled:opacity-40">
      <img src={icon} alt="" className="h-[18px] w-[18px] object-contain transition-[filter] group-hover/rb:brightness-125" />
    </button>
  );
}

/** One pick: its splash fading into the dark, position, spells and runes on it. Sizes are the client's (374 x 84). */
function PickRow({ index, slot, active, scarce, spellById, onSelect, onPosition, onSpell, onRunes }: { index: 0 | 1; slot: QuickPlaySlot; active: boolean; scarce: boolean; spellById: Map<number, SpellInfo>; onSelect: () => void; onPosition: () => void; onSpell: (which: "spell1" | "spell2") => void; onRunes: () => void }) {
  const champions = useChampions();
  const parents = useChromaParents();
  const perks = useLookup("perks.json") as Map<number, Perk> | undefined;
  const runes = readRunes(slot.perks);
  const skin = slot.skinId || slot.championId * 1000;
  const pos = slot.positionPreference;
  const label = index === 0 ? t("Primary pick") : t("Secondary pick");
  const name = slot.championId > 0 ? (champions?.get(slot.championId)?.name ?? "") : t("Choose champion");
  return (
    <div className={`group/row relative h-[84px] w-[374px] border transition-colors duration-150 ${active ? "border-gold-3" : "border-grey-4 hover:border-gold-3"}`}>
      <button type="button" onClick={onSelect} aria-pressed={active} aria-label={`${label}: ${name}`} title={name} className="absolute inset-0 overflow-hidden bg-[#111318]">
        {slot.championId > 0 && <GameImage key={skin} src={skinSplashUrl(parents?.get(skin) ?? skin)} alt="" className="absolute left-[-195px] top-[-64px] h-[327px] w-[582px] max-w-none object-cover" />}
        <span aria-hidden className="absolute inset-0 bg-[linear-gradient(91deg,#111318_4%,rgba(17,19,24,.16)_35%,#111318_71%)]" />
      </button>
      <span aria-hidden className={`pointer-events-none absolute inset-y-[-1px] left-[-5px] w-[4px] bg-[linear-gradient(180deg,rgb(var(--gold-4)),rgb(var(--gold-2)))] transition-opacity duration-150 ${active ? "" : "opacity-0"}`} />
      <span className="pointer-events-none absolute left-[-1px] top-[-1px] flex h-[24px] w-[24px] items-center justify-center border border-grey-4 bg-[#111318] font-display text-[14px] font-bold leading-[18px] text-grey-1">{NUMERAL[index]}</span>
      <button
        type="button"
        onClick={onPosition}
        title={POSITION_LABEL[pos] ? t(POSITION_LABEL[pos]!) : t("Choose a position")}
        aria-label={`${label}: ${t("Position")}`}
        className="absolute left-[187px] top-[24px] flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-teal-3 bg-grey-4 transition-[filter] duration-150 hover:brightness-150"
      >
        <PositionIcon position={pos} size={20} light />
        {scarce && <img src={`${PARTIES}/priority-position-diamond-indicator.svg`} alt="" className="pointer-events-none absolute right-[-17px] top-[-20px] h-[30px] w-[30px] max-w-none" />}
      </button>
      {(["spell1", "spell2"] as const).map((k, n) => {
        const spell = spellById.get(slot[k]);
        return (
          <button key={k} type="button" onClick={() => onSpell(k)} title={spell?.name} aria-label={`${t("Summoner spells")} ${n + 1}`} className="absolute top-[21px] h-[40px] w-[40px] border border-gold-4 bg-hex-black transition-[border-color,filter] duration-150 hover:border-gold-1 hover:brightness-125" style={{ left: 233 + n * 47 }}>
            {spell?.iconPath && <GameImage src={lcuAssetUrl(spell.iconPath)} alt="" className="h-full w-full" />}
          </button>
        );
      })}
      <button type="button" disabled={slot.championId <= 0} onClick={onRunes} title={runes ? perks?.get(runes.perkIds[0]!)?.name : t("Edit runes")} aria-label={`${label}: ${t("Edit runes")}`} className="absolute left-[328px] top-[23px] h-[38px] w-[37px] transition-[filter] duration-150 hover:brightness-125">
        {runes && (
          <>
            <GameImage src={lcuAssetUrl(perks?.get(runes.perkIds[0]!)?.iconPath)} alt="" className="absolute left-0 top-[1px] h-[32px] w-[32px]" />
            <span className="absolute bottom-0 right-0 flex h-[16px] w-[16px] items-center justify-center rounded-full bg-grey-4">
              <PathGlyph id={runes.perkSubStyle} size={14} small />
            </span>
          </>
        )}
      </button>
    </div>
  );
}

/** The client's position box, under the pick it is for: the name of the one under the pointer over the five signs. */
function PositionBox({ row, current, scarce, onPick }: { row: 0 | 1 | null; current: string; scarce: string[]; onPick: (pos: string) => void }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [last, setLast] = useState<0 | 1>(0);
  useEffect(() => {
    if (row !== null) setLast(row);
    else setHovered(null);
  }, [row]);
  const shown = hovered ?? current;
  return (
    <Pop show={row !== null} className={`absolute left-[73px] z-[150] ${last === 0 ? "top-[72px]" : "top-[161px]"}`}>
      <div className="relative h-[116px] w-[262px] border border-gold-5 bg-[#1a1c21] pt-[14px] text-center shadow-[0_8px_24px_rgba(0,0,0,.7)]">
        <span aria-hidden className="absolute left-1/2 top-[-6px] -ml-[6px] h-[11px] w-[11px] rotate-45 border-l border-t border-gold-5 bg-[#1a1c21]" />
        <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{t(POSITION_LABEL[shown] ?? "Choose a position")}</div>
        <div className="mt-[2px] h-[16px] text-[12px] leading-[16px] text-grey-1">{scarce.includes(shown) ? t("Priority position") : ""}</div>
        <div className="mt-[12px] flex justify-center">
          {POSITIONS.map((p) => (
            <button key={p} type="button" aria-label={t(POSITION_LABEL[p]!)} aria-pressed={p === current} onMouseEnter={() => setHovered(p)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(p)} onClick={() => onPick(p)} className={`relative flex h-[36px] w-[46px] items-center justify-center transition-[filter,opacity] duration-150 hover:opacity-100 hover:brightness-125 ${p === current ? "bg-[radial-gradient(ellipse_at_center,rgba(240,244,245,.4),transparent_65%)]" : "opacity-70"}`}>
              <PositionIcon position={p} size={24} />
              {scarce.includes(p) && <img src={`${PARTIES}/priority-position-diamond-indicator.svg`} alt="" className="pointer-events-none absolute right-[-1px] top-[-8px] h-[24px] w-[24px]" />}
            </button>
          ))}
        </div>
      </div>
    </Pop>
  );
}

function Champions({ q, lobby, active, size }: { q: ReturnType<typeof useQuickPlay>; lobby: Lobby; active: 0 | 1; size: number }) {
  const [lane, setLane] = useState<Lane | null>(null);
  const [sort, setSort] = useState<"name" | "mastery" | "favorite">("name");
  const [query, setQuery] = useState("");
  const favorites = useFavorites((s) => s.champions);
  const popular = new Set(lobby.popularChampions ?? []);
  // Swiftplay lets both picks be one champion, unless it is in demand or the party is full.
  const sameAllowed = (id: number) => lobby.gameConfig.queueId === 480 && size < 5 && !popular.has(id);
  const slot = q.slots[active];
  const other = q.slots[active === 0 ? 1 : 0];
  const list = useMemo(() => {
    const needle = fold(query.trim());
    const loc = localeTag();
    const liked = (alias?: string) => (alias && favorites.includes(alias) ? 1 : 0);
    return q.playable
      .filter((c) => (!lane || aliasFitsLane(c.alias, lane, c.roles)) && (!needle || fold(c.name).includes(needle)))
      .sort((a, b) => (sort === "mastery" ? b.points - a.points : sort === "favorite" ? liked(b.alias) - liked(a.alias) : 0) || a.name.localeCompare(b.name, loc));
  }, [q.playable, lane, sort, query, favorites]);
  return (
    <>
      <div className="mb-[10px] flex h-[35px] shrink-0 items-start border-b border-grey-4">
        <div className="ml-[4px] mr-auto flex w-[230px] justify-between">
          {POSITIONS.map((p) => {
            const on = lane === LANE_OF[p];
            return (
              <button key={p} type="button" onClick={() => setLane(on ? null : LANE_OF[p]!)} title={t(POSITION_LABEL[p]!)} aria-label={t(POSITION_LABEL[p]!)} aria-pressed={on} className="group/f relative flex h-[34px] w-[24px] items-start justify-center">
                <span className={`mt-[1px] block h-[24px] w-[24px] transition-[background-color,opacity] duration-150 ${on ? "bg-gold-1" : "bg-grey-1 opacity-50 group-hover/f:bg-gold-2 group-hover/f:opacity-80"}`} style={maskOf(CS_ART.position(LANE_OF[p]!))} />
                <span aria-hidden className={`absolute bottom-0 left-[-4px] h-[3px] w-[32px] bg-gold-4 transition-opacity duration-150 ${on ? "" : "opacity-0"}`} />
              </button>
            );
          })}
        </div>
        <Select
          size="sm"
          className="mr-[10px] w-[120px]"
          aria-label={t("Sort")}
          value={sort}
          onChange={(v) => setSort(v as typeof sort)}
          options={[
            { value: "name", label: t("By name") },
            { value: "mastery", label: t("By mastery") },
            { value: "favorite", label: t("By favorites") },
          ]}
        />
        <label className="relative flex h-[30px] w-[156px] items-center">
          <Search size={13} className="pointer-events-none absolute left-[9px] text-gold-1" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search")} aria-label={t("Search")} className="lol-input h-full w-full pl-[28px] pr-[8px] text-[12px]" />
        </label>
      </div>
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-y-0 left-0 right-[-8px] overflow-y-auto overflow-x-hidden pb-[20px] [scrollbar-gutter:stable]">
          <div className="grid grid-cols-6 gap-x-[11px] gap-y-[14px] pt-[4px]" style={{ width: 565 }}>
            {list.map((c) => {
              const on = c.id === slot.championId;
              const taken = c.id === other.championId;
              const wanted = popular.has(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={q.busy || c.off}
                  aria-pressed={on}
                  // The other pick's champion where both can't be the same: the two change places, as in the client.
                  onClick={() => (on ? undefined : taken && !sameAllowed(c.id) ? q.swap() : q.update(active, { championId: c.id }))}
                  title={c.off ? t("{champion} is off in this mode for now", { champion: c.name }) : wanted ? t("{champion}: in demand, your other pick has to differ and the queue may take longer", { champion: c.name }) : c.name}
                  className={`group/c flex w-[85px] flex-col items-center gap-[8px] ${c.off ? "opacity-60 grayscale" : ""}`}
                >
                  <span className={`relative block h-[85px] w-[85px] border outline outline-1 outline-hex-black/75 transition-[border-color] duration-150 ${on ? "border-gold-2" : "border-grey-3 group-enabled/c:group-hover/c:border-gold-1"}`}>
                    <span className={`block transition-[filter] duration-150 ${on ? "grayscale-[.65]" : "group-enabled/c:group-hover/c:brightness-125"}`}>
                      <ChampionIcon id={c.id} size={83} />
                    </span>
                    {on && <span aria-hidden className="absolute inset-[3px] border border-gold-2/80" />}
                    {taken && !on && <span className="absolute left-[-1px] top-[-1px] flex h-[24px] w-[24px] items-center justify-center border border-grey-4 bg-[#111318] font-display text-[14px] font-bold text-grey-1">{NUMERAL[active === 0 ? 1 : 0]}</span>}
                    {c.free && <img src={CS_ART.freeToPlay} alt="" title={t("Free to play")} className="absolute right-[-5px] top-[-5px] h-[20px] w-[20px]" />}
                    {wanted && (
                      <span aria-hidden className="absolute bottom-0 right-0 flex h-[20px] w-[20px] items-center justify-center bg-hex-black/85 text-gold-2">
                        <Flame size={13} />
                      </span>
                    )}
                  </span>
                  <span className={`w-[96px] truncate text-center text-[12px] leading-[16px] tracking-[0.025em] ${on ? "text-gold-1" : "text-grey-1"}`}>{c.name}</span>
                </button>
              );
            })}
          </div>
          {list.length === 0 && q.playable.length > 0 && <Empty>{t("No champions found")}</Empty>}
        </div>
        <span aria-hidden className="pointer-events-none absolute bottom-0 left-0 right-[14px] h-[50px] bg-[linear-gradient(180deg,transparent_20%,rgb(var(--hex-black))_92%)]" />
      </div>
    </>
  );
}

const maskOf = (url: string) => ({ mask: `url(${url}) center / contain no-repeat`, WebkitMask: `url(${url}) center / contain no-repeat` });
const Empty = ({ children }: { children: ReactNode }) => <p className="pt-[120px] text-center text-[13px] text-grey-1">{children}</p>;

interface OwnedSkin {
  id: number;
  chromas?: { id: number; name: string; colors?: string[]; ownership?: { owned: boolean } }[];
}

/** The pick's owned skins as splash cards; the colours owned for one are dots on its card. */
function SkinGrid({ summonerId, slot, allSkins, busy, onChange }: { summonerId: number; slot: QuickPlaySlot; allSkins: SkinMinimal[]; busy: boolean; onChange: (skinId: number) => void }) {
  const skinNames = useSkinNames();
  const { data: full } = useLcuQuery<OwnedSkin[]>(summonerId && slot.championId > 0 ? `/lol-champions/v1/inventories/${summonerId}/champions/${slot.championId}/skins` : null);
  const skins = useMemo(() => {
    if (slot.championId <= 0) return [];
    const baseId = slot.championId * 1000;
    const list = allSkins
      .filter((s) => s.championId === slot.championId && (s.isBase || s.id === baseId || s.ownership?.owned))
      .map((s) => ({ id: s.id, name: skinNames?.get(s.id) ?? s.name }));
    if (!list.some((s) => s.id === baseId)) list.unshift({ id: baseId, name: skinNames?.get(baseId) ?? t("Default") });
    return list.map((s) => ({ ...s, chromas: (full?.find((f) => f.id === s.id)?.chromas ?? []).filter((c) => c.ownership?.owned) }));
  }, [allSkins, full, slot.championId, skinNames]);
  const current = slot.skinId || slot.championId * 1000;
  if (slot.championId <= 0) {
    return <div className="flex flex-1 items-center justify-center text-[13px] text-grey-1">{t("Choose champion")}</div>;
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-[20px] pb-[16px] pt-[2px] [scrollbar-gutter:stable]">
      <div className="grid grid-cols-3 gap-[12px]">
        {skins.map((s) => {
          const chroma = s.chromas.find((c) => c.id === current);
          const on = current === s.id || !!chroma;
          const name = chroma ? (skinNames?.get(chroma.id) ?? chroma.name) : s.name;
          return (
            <div
              key={s.id}
              className={`group/s relative h-[120px] overflow-hidden border-2 transition-[border-color,box-shadow] duration-150 ${
                on ? "border-gold-2 shadow-[0_0_10px_rgb(var(--gold-2)/0.55)]" : "border-grey-3 hover:border-grey-1"
              }`}
            >
              <button type="button" disabled={busy} onClick={() => !on && onChange(s.id)} aria-label={s.name} aria-pressed={on} className="absolute inset-0 text-left">
                <GameImage
                  src={skinSplashUrl(s.id)}
                  alt=""
                  className={`absolute inset-0 h-full w-full object-cover object-top transition-[transform,filter] duration-300 group-hover/s:scale-[1.04] group-hover/s:brightness-100 ${on ? "" : "brightness-[0.7]"}`}
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-hex-black to-transparent px-[8px] pb-[6px] pt-[24px] text-[12px] text-gold-1">{name}</span>
              </button>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.span
                    aria-hidden
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.6 }}
                    transition={{ duration: DURATION.micro, ease: EASE }}
                    className="pointer-events-none absolute right-[6px] top-[6px] flex h-[20px] w-[20px] items-center justify-center rounded-full bg-gold-2 text-hex-black"
                  >
                    <Check size={13} strokeWidth={3.5} />
                  </motion.span>
                )}
              </AnimatePresence>
              {s.chromas.length > 0 && (
                <div className="pointer-events-none absolute inset-x-[7px] bottom-[26px] flex flex-wrap gap-[4px]">
                  {/* The skin's own look first, then its colours. */}
                  <ChromaDot label={s.name} on={current === s.id} busy={busy} onPick={() => onChange(s.id)} />
                  {s.chromas.map((c) => (
                    <ChromaDot key={c.id} label={skinNames?.get(c.id) ?? c.name} colors={c.colors} on={c.id === current} busy={busy} onPick={() => onChange(c.id)} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One colour of a skin; without colours, the skin as it is (a struck-out dot, as in the client). */
function ChromaDot({ label, colors, on, busy, onPick }: { label: string; colors?: string[]; on: boolean; busy: boolean; onPick: () => void }) {
  const [a, b] = [colors?.[0], colors?.[1] ?? colors?.[0]];
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => !on && onPick()}
      title={label}
      aria-label={label}
      aria-pressed={on}
      className={`pointer-events-auto h-[16px] w-[16px] rounded-full border-2 transition-[border-color,transform] duration-150 hover:scale-[1.15] ${on ? "border-gold-1" : "border-hex-black hover:border-gold-3"}`}
      style={{ background: a ? `linear-gradient(135deg,${a} 50%,${b} 50%)` : "linear-gradient(135deg,#1e2328 44%,rgb(var(--gold-2)) 44%,rgb(var(--gold-2)) 56%,#1e2328 56%)" }}
    />
  );
}
