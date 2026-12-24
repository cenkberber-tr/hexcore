// Swiftplay (Tam Gaz): each player brings two picks (champion, position, skin, spells, runes).
// As in the client, the picks sit under the player's banner as two squares with their position
// below; hovering one shows its splash and spells, and the local player's open the
// "Choose your champions" window: the two picks on the left (position, runes, spells) and a
// champion grid with lane filters, sort and search on the right, its cosmetics on the last tab.
// Picks are saved with PUT /lol-lobby/v1/lobby/members/localMember/player-slots.
import { useId, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Flame, Search, Sparkles } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Slot, useLookup } from "@/components/Loadout";
import { Modal } from "@/components/Modal";
import { DURATION, EASE, FadeSwitch } from "@/components/motion";
import { GameImage, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { isRealChampionId } from "@/lib/champions";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { skinSplashUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { useChromaParents, useGameData, useSkinNames } from "@/lib/gameData";
import { aliasFitsLane, type Lane } from "@/lib/laneMeta";
import { lcu } from "@/lib/lcu";
import { swiftplayRules } from "@/lib/lobbyRules";
import type { RecommendedPage, RunePage } from "@/lib/runes";
import type { Lobby, LobbyMember, QuickPlaySlot, SkinMinimal } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { InfoMark, POSITION_LABEL, PositionIcon, PriorityMark } from "./PlayScreen";

interface OwnedChamp {
  id: number;
  name: string;
  ownership: { owned: boolean };
  freeToPlay: boolean;
}

interface SpellInfo {
  id: number;
  name: string;
  gameModes: string[];
}

type Pair = [QuickPlaySlot, QuickPlaySlot];

const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"] as const;
const LANE_OF: Record<string, Lane> = { TOP: "top", JUNGLE: "jungle", MIDDLE: "middle", BOTTOM: "bottom", UTILITY: "utility" };

const EMPTY_SLOT: QuickPlaySlot = {
  championId: -1,
  positionPreference: "UNSELECTED",
  skinId: 0,
  spell1: 4,
  spell2: 14,
  perks: "",
};

function encodePerks(perkIds: number[], perkStyle: number, perkSubStyle: number): string {
  return JSON.stringify({ perkIds, perkStyle, perkSubStyle });
}

function samePerks(raw: string, page: RunePage): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { perkIds?: number[]; perkStyle?: number; perkSubStyle?: number };
    if (parsed.perkStyle !== page.primaryStyleId || parsed.perkSubStyle !== page.subStyleId) return false;
    if (!Array.isArray(parsed.perkIds) || parsed.perkIds.length !== page.selectedPerkIds.length) return false;
    return parsed.perkIds.every((id, i) => id === page.selectedPerkIds[i]);
  } catch {
    return false;
  }
}

export function slotsOf(member: LobbyMember): Pair {
  const raw = member.playerSlots ?? [];
  return [
    { ...EMPTY_SLOT, ...(raw[0] ?? {}) },
    { ...EMPTY_SLOT, ...(raw[1] ?? {}) },
  ];
}

/* ------------------------------------------------------------------ */
/* Under the banner                                                    */
/* ------------------------------------------------------------------ */

/**
 * A member's two picks under their banner: 52px squares, the position under each. Hovering one
 * shows its card; the local player's open the picker.
 */
export function QuickPicks({ member, onOpen }: { member: LobbyMember; onOpen?: (index: 0 | 1) => void }) {
  const slots = slotsOf(member);
  const [hover, setHover] = useState<0 | 1 | null>(null);
  return (
    <div className="relative flex justify-center gap-[12px]" onMouseLeave={() => setHover(null)}>
      {([0, 1] as const).map((i) => {
        const s = slots[i];
        const picked = s.championId > 0;
        const pos = s.positionPreference !== "UNSELECTED" ? s.positionPreference : "";
        return (
          <div key={i} className="relative flex flex-col items-center pb-[12px]">
            <button
              type="button"
              disabled={!onOpen}
              onClick={() => onOpen?.(i)}
              onMouseEnter={() => setHover(picked ? i : null)}
              aria-label={i === 0 ? t("Primary pick") : t("Secondary pick")}
              className={`group/pick relative flex h-[52px] w-[52px] items-center justify-center border bg-hex-black/70 transition-colors duration-150 disabled:cursor-default ${
                picked ? "border-gold-4" : "border-[#3c3c41]"
              } ${onOpen ? "hover:border-gold-2" : ""}`}
            >
              {picked ? (
                <ChampionIcon id={s.championId} size={50} />
              ) : (
                <span className="font-display text-[20px] font-bold text-[#5b5a56] transition-colors group-hover/pick:text-gold-2">?</span>
              )}
            </button>
            {/* On a dark disc over the square's edge: banner art can be busy right under it. */}
            <span
              className="pointer-events-none absolute bottom-0 flex h-[24px] w-[24px] items-center justify-center rounded-full border border-gold-4 bg-hex-black"
              title={pos ? t(POSITION_LABEL[pos] ?? pos) : undefined}
            >
              {pos ? <PositionIcon position={pos} size={16} /> : <span className="h-[6px] w-[6px] rotate-45 border border-[#5b5a56]" />}
            </span>
          </div>
        );
      })}
      <AnimatePresence>
        {hover !== null && (
          <motion.div
            key={hover}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, pointerEvents: "none" }}
            transition={{ duration: DURATION.micro, ease: EASE }}
            className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-30 w-[230px] -translate-x-1/2"
          >
            <PickCard slot={slots[hover]} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The hover card: the pick's splash with its name, skin, position and spells over it. */
function PickCard({ slot }: { slot: QuickPlaySlot }) {
  const champions = useChampions();
  const skinNames = useSkinNames();
  const spells = useLookup("summoner-spells.json");
  const skinId = slot.skinId || slot.championId * 1000;
  const skinName = skinNames?.get(skinId);
  const parents = useChromaParents();
  const pos = slot.positionPreference;
  return (
    <div className="relative h-[136px] overflow-hidden border border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.85)]">
      <GameImage src={skinSplashUrl(parents?.get(skinId) ?? skinId)} alt="" className="absolute inset-0 h-full w-full object-cover object-top" />
      <div className="absolute inset-0 bg-gradient-to-t from-hex-black via-hex-black/50 to-transparent" />
      <div className="absolute inset-x-[12px] bottom-[10px] flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-display text-[15px] font-bold text-gold-1">{champions?.get(slot.championId)?.name ?? ""}</div>
          {skinName && skinId % 1000 !== 0 && <div className="truncate text-[12px] text-[#a09b8c]">{skinName}</div>}
          {POSITION_LABEL[pos] && (
            <div className="mt-[2px] flex items-center gap-[5px] text-[12px] text-[#a09b8c]">
              <PositionIcon position={pos} size={13} /> {t(POSITION_LABEL[pos]!)}
            </div>
          )}
        </div>
        <div className="flex shrink-0 gap-[3px]">
          <Slot entry={spells?.get(slot.spell1)} size={24} />
          <Slot entry={spells?.get(slot.spell2)} size={24} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The picker                                                          */
/* ------------------------------------------------------------------ */

function useQuickPlay(lobby: Lobby) {
  const summonerId = lobby.localMember.summonerId;
  const mapId = lobby.gameConfig.mapId || 11;
  // This queue's own list: what it doesn't let in (a champion turned off for the mode) isn't there.
  const perQueue = useLcuQuery<OwnedChamp[]>(summonerId ? `/lol-champions/v1/inventories/${summonerId}/${lobby.gameConfig.queueId}/champions-minimal-per-queue` : null, { retry: false });
  const { data: owned } = useLcuQuery<OwnedChamp[]>("/lol-champions/v1/owned-champions-minimal");
  const { data: pages } = useLcuQuery<RunePage[]>("/lol-perks/v1/pages", { refetchOn: ["/lol-perks/v1/pages"] });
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
        return { id: c.id, off: !!open && !open.has(c.id), name: info?.name ?? c.name, alias: info?.alias, roles: info?.roles, points: points.get(c.id) ?? 0 };
      });
  }, [owned, champById, mastery, perQueue.data]);

  const spells = useMemo(() => {
    const loc = localeTag();
    return (spellData ?? []).filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC")).sort((a, b) => a.name.localeCompare(b.name, loc));
  }, [spellData]);

  function buildNext(index: 0 | 1, patch: Partial<QuickPlaySlot>): Pair {
    const next: Pair = [{ ...slots[0] }, { ...slots[1] }];
    const cur = { ...next[index], ...patch };
    if (patch.championId !== undefined && patch.championId !== slots[index].championId) {
      cur.skinId = patch.championId > 0 ? patch.championId * 1000 : 0;
    }
    if (patch.positionPreference === "JUNGLE" && cur.spell1 !== 11 && cur.spell2 !== 11) cur.spell2 = 11;
    next[index] = cur;
    return next;
  }

  async function save(next: Pair) {
    setBusy(true);
    try {
      await lcu.put("/lol-lobby/v1/lobby/members/localMember/player-slots", next);
    } catch (e) {
      notify.error(t("Could not update Swiftplay slots"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function applyRecommended(index: 0 | 1) {
    const s = slots[index];
    if (s.championId <= 0) return;
    setBusy(true);
    try {
      const pos = s.positionPreference && s.positionPreference !== "UNSELECTED" && s.positionPreference !== "FILL" ? s.positionPreference : "NONE";
      const url = (p: string) => `/lol-perks/v1/recommended-pages/champion/${s.championId}/position/${p}/map/${mapId}`;
      let recs = await lcu.get<RecommendedPage[]>(url(pos)).catch(() => [] as RecommendedPage[]);
      if (!recs.length && pos !== "NONE") recs = await lcu.get<RecommendedPage[]>(url("NONE")).catch(() => [] as RecommendedPage[]);
      const first = recs[0];
      const ids = first?.perks?.map((p) => p.id) ?? [];
      if (!first || !ids.length) {
        notify.info(t("No recommended rune page found"));
        return;
      }
      const patch: Partial<QuickPlaySlot> = { perks: encodePerks(ids, first.primaryPerkStyleId, first.secondaryPerkStyleId) };
      if (first.summonerSpellIds && first.summonerSpellIds.length >= 2) {
        patch.spell1 = first.summonerSpellIds[0]!;
        patch.spell2 = first.summonerSpellIds[1]!;
      }
      await lcu.put("/lol-lobby/v1/lobby/members/localMember/player-slots", buildNext(index, patch));
    } catch (e) {
      notify.error(t("Could not load recommended runes"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return {
    slots,
    playable,
    pages: pages ?? [],
    allSkins: allSkins ?? [],
    spells,
    busy,
    update: (index: 0 | 1, patch: Partial<QuickPlaySlot>) => void save(buildNext(index, patch)),
    applyRecommended: (index: 0 | 1) => void applyRecommended(index),
  };
}

/** "Choose your champions": the client's window for the two Swiftplay picks. */
export function QuickPlayPicker({ lobby, open, start, onClose }: { lobby: Lobby; open: boolean; start: 0 | 1; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("Choose your champions")} className="h-[600px] w-[960px]">
      {open && <PickerBody lobby={lobby} start={start} onClose={onClose} />}
    </Modal>
  );
}

function PickerBody({ lobby, start, onClose }: { lobby: Lobby; start: 0 | 1; onClose: () => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const q = useQuickPlay(lobby);
  const [active, setActive] = useState<0 | 1>(start);
  const [tab, setTab] = useState<"champions" | "cosmetics">("champions");
  const [lane, setLane] = useState<Lane | null>(null);
  const [sort, setSort] = useState<"name" | "mastery">("name");
  const [query, setQuery] = useState("");
  const size = lobby.members.filter((m) => !m.isBot).length;
  const rules = swiftplayRules(size);
  const popular = new Set(lobby.popularChampions ?? []);
  const scarce = lobby.scarcePositions ?? [];
  // Swiftplay lets both picks be one champion, unless it is in demand or the party is full.
  const sameAllowed = (id: number) => lobby.gameConfig.queueId === 480 && size < 5 && !popular.has(id);
  const slot = q.slots[active];
  const other = q.slots[active === 0 ? 1 : 0];

  const list = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(localeTag());
    const loc = localeTag();
    return q.playable
      .filter((c) => (!lane || aliasFitsLane(c.alias, lane, c.roles)) && (!needle || c.name.toLocaleLowerCase(loc).includes(needle)))
      .sort((a, b) => (sort === "mastery" ? b.points - a.points : 0) || a.name.localeCompare(b.name, loc));
  }, [q.playable, lane, sort, query]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[58px] shrink-0 items-center justify-between border-b border-[#1e2328] px-[24px]">
        <div className="flex items-center gap-[10px]">
          <h2 className="font-display text-[20px] font-bold tracking-[0.05em] text-gold-1">{t("Choose your champions")}</h2>
          <InfoMark text={[rules.heading, ...rules.rules.map((r) => `• ${r}`)].join("\n")} />
        </div>
        {q.busy && <Spinner size={14} />}
      </div>
      <div className="flex min-h-0 flex-1">
        {/* Left: the two picks; the chosen one shows its position, runes and spells. */}
        <div className="flex w-[300px] shrink-0 flex-col gap-[10px] border-r border-[#1e2328] p-[16px]">
          {([0, 1] as const).map((i) => (
            <PickRow key={i} index={i} slot={q.slots[i]} active={active === i} onSelect={() => setActive(i)} />
          ))}
          <div className="mt-[6px] flex flex-col gap-[12px]">
            <div>
              <div className="mb-[6px] text-[12px] text-[#a09b8c]">{t("Position")}</div>
              <div className="flex gap-[4px]">
                {POSITIONS.map((pos) => {
                  const on = slot.positionPreference === pos;
                  const label = t(POSITION_LABEL[pos] ?? pos);
                  return (
                    <button
                      key={pos}
                      type="button"
                      disabled={q.busy || (pos !== "FILL" && pos === other.positionPreference)}
                      onClick={() => q.update(active, { positionPreference: pos })}
                      title={scarce.includes(pos) ? t("{position}: priority position, few players choose it", { position: label }) : label}
                      aria-label={label}
                      aria-pressed={on}
                      className={`relative flex h-[34px] w-[38px] items-center justify-center border transition-colors duration-150 disabled:opacity-35 ${
                        on ? "border-gold-3 bg-gold-6/60 text-gold-1" : "border-[#3c3c41] bg-hex-black text-grey-2 hover:border-gold-4 hover:text-gold-1"
                      }`}
                    >
                      <PositionIcon position={pos} size={18} />
                      {scarce.includes(pos) && <PriorityMark />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-[6px] text-[12px] text-[#a09b8c]">{t("Rune page")}</div>
              <RunePicker pages={q.pages} slot={slot} busy={q.busy} onChange={(perks) => q.update(active, { perks })} onRecommended={() => q.applyRecommended(active)} />
            </div>
            <div>
              <div className="mb-[6px] text-[12px] text-[#a09b8c]">{t("Summoner spells")}</div>
              <div className="grid grid-cols-2 gap-[6px]">
                {(["spell1", "spell2"] as const).map((key, n) => {
                  const otherKey = key === "spell1" ? "spell2" : "spell1";
                  return (
                    <Select
                      key={key}
                      size="sm"
                      className="min-w-0"
                      disabled={q.busy || !q.spells.length}
                      aria-label={`${t("Summoner spells")} ${n + 1}`}
                      value={String(slot[key])}
                      onChange={(val) => {
                        const v = Number(val);
                        q.update(active, { [key]: v, ...(v === slot[otherKey] ? { [otherKey]: slot[key] } : {}) });
                      }}
                      options={q.spells.map((sp) => ({ value: String(sp.id), label: sp.name }))}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: champions, then cosmetics (the client keeps that tab last). */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-[46px] shrink-0 items-center gap-[22px] px-[20px]">
            {(["champions", "cosmetics"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`relative h-full font-display text-[13px] font-bold uppercase tracking-[0.1em] transition-colors duration-150 ${tab === k ? "text-gold-1" : "text-[#a09b8c] hover:text-gold-1"}`}
              >
                {k === "champions" ? t("Champions") : t("Cosmetics")}
                {tab === k && <motion.span layoutId={`qp-tab-${rail}`} className="absolute inset-x-0 bottom-0 h-[2px] bg-gold-3" />}
              </button>
            ))}
          </div>
          <FadeSwitch id={tab} className="flex min-h-0 flex-1 flex-col">
            {tab === "champions" ? (
              <>
                <div className="flex shrink-0 items-center gap-[8px] px-[20px] pb-[10px]">
                  <div className="flex gap-[2px]">
                    <button
                      type="button"
                      onClick={() => setLane(null)}
                      className={`h-[30px] border px-[10px] text-[12px] transition-colors ${lane === null ? "border-gold-3 text-gold-1" : "border-[#3c3c41] text-[#a09b8c] hover:text-gold-1"}`}
                    >
                      {t("All")}
                    </button>
                    {(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setLane(lane === LANE_OF[p] ? null : LANE_OF[p]!)}
                        title={t(POSITION_LABEL[p]!)}
                        aria-label={t(POSITION_LABEL[p]!)}
                        aria-pressed={lane === LANE_OF[p]}
                        className={`flex h-[30px] w-[32px] items-center justify-center border transition-colors ${lane === LANE_OF[p] ? "border-gold-3 text-gold-1" : "border-[#3c3c41] text-grey-2 hover:text-gold-1"}`}
                      >
                        <PositionIcon position={p} size={16} />
                      </button>
                    ))}
                  </div>
                  <Select
                    size="sm"
                    className="w-[130px]"
                    aria-label={t("Sort")}
                    value={sort}
                    onChange={(v) => setSort(v as "name" | "mastery")}
                    options={[
                      { value: "name", label: t("Alphabetical") },
                      { value: "mastery", label: t("Mastery") },
                    ]}
                  />
                  <label className="relative ml-auto flex h-[30px] w-[190px] items-center">
                    <Search size={13} className="pointer-events-none absolute left-[9px] text-grey-2" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t("Search")}
                      aria-label={t("Search")}
                      className="lol-input h-full w-full pl-[28px] pr-[8px] text-[13px]"
                    />
                  </label>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-[20px] pb-[16px] [scrollbar-gutter:stable]">
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-[10px]">
                    {list.map((c) => {
                      const taken = c.id === other.championId && !sameAllowed(c.id);
                      const wanted = popular.has(c.id);
                      const on = c.id === slot.championId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={q.busy || taken || c.off}
                          onClick={() => q.update(active, { championId: c.id })}
                          title={c.off ? t("{champion} is off in this mode for now", { champion: c.name }) : wanted ? t("{champion}: in demand, your other pick has to differ and the queue may take longer", { champion: c.name }) : c.name}
                          className="group/c flex flex-col items-center gap-[4px] disabled:opacity-35"
                        >
                          <span className={`relative block border-2 transition-colors duration-150 ${on ? "border-gold-2" : "border-transparent group-hover/c:border-gold-4"}`}>
                            <ChampionIcon id={c.id} size={58} />
                            {wanted && (
                              <span aria-hidden className="absolute right-0 top-0 flex h-[18px] w-[18px] items-center justify-center bg-hex-black/85 text-gold-2">
                                <Flame size={12} />
                              </span>
                            )}
                          </span>
                          <span className={`w-full truncate text-center text-[11px] ${on ? "text-gold-1" : "text-[#a09b8c]"}`}>{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <SkinGrid summonerId={lobby.localMember.summonerId} slot={slot} allSkins={q.allSkins} busy={q.busy} onChange={(skinId) => q.update(active, { skinId })} />
            )}
          </FadeSwitch>
        </div>
      </div>
      <div className="flex h-[60px] shrink-0 items-center justify-end border-t border-[#1e2328] px-[24px]">
        <button type="button" onClick={onClose} className="lol-btn h-[36px] w-[160px] justify-center">
          {t("Done")}
        </button>
      </div>
    </div>
  );
}

function PickRow({ index, slot, active, onSelect }: { index: 0 | 1; slot: QuickPlaySlot; active: boolean; onSelect: () => void }) {
  const champions = useChampions();
  const pos = slot.positionPreference;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`flex h-[64px] items-center gap-[12px] border px-[8px] text-left transition-colors duration-150 ${
        active ? "border-gold-3 bg-gold-6/25" : "border-[#3c3c41] bg-hex-black/60 hover:border-gold-5"
      }`}
    >
      {slot.championId > 0 ? (
        <ChampionIcon id={slot.championId} size={46} />
      ) : (
        <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center border border-[#3c3c41] font-display text-[18px] font-bold text-[#5b5a56]">?</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">{index === 0 ? t("Primary pick") : t("Secondary pick")}</span>
        <span className="block truncate text-[14px] text-gold-1">{slot.championId > 0 ? (champions?.get(slot.championId)?.name ?? "") : t("Choose champion")}</span>
      </span>
      {POSITION_LABEL[pos] && <PositionIcon position={pos} size={20} />}
    </button>
  );
}

function RunePicker({
  pages,
  slot,
  busy,
  onChange,
  onRecommended,
}: {
  pages: RunePage[];
  slot: QuickPlaySlot;
  busy: boolean;
  onChange: (perks: string) => void;
  onRecommended: () => void;
}) {
  const selected = useMemo(() => {
    if (!slot.perks) return "";
    const match = pages.find((p) => samePerks(slot.perks, p));
    return match ? String(match.id) : "__custom__";
  }, [slot.perks, pages]);
  return (
    <div className="flex min-w-0 gap-[6px]">
      <Select
        size="sm"
        className="min-w-0 flex-1"
        aria-label={t("Rune page")}
        disabled={busy}
        value={selected}
        onChange={(v) => {
          const p = pages.find((x) => String(x.id) === v);
          if (p) onChange(encodePerks(p.selectedPerkIds, p.primaryStyleId, p.subStyleId));
        }}
        options={[
          { value: "", label: t("Choose rune page") },
          ...(selected === "__custom__" ? [{ value: "__custom__", label: t("Recommended / Custom") }] : []),
          ...pages.map((p) => ({ value: String(p.id), label: p.name })),
        ]}
      />
      <button
        type="button"
        disabled={busy || slot.championId <= 0}
        onClick={onRecommended}
        title={t("Apply recommended runes")}
        aria-label={t("Apply recommended runes")}
        className="lol-btn-ghost h-8 shrink-0 px-2.5"
      >
        <Sparkles size={13} />
      </button>
    </div>
  );
}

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
    return <div className="flex flex-1 items-center justify-center text-[13px] text-[#a09b8c]">{t("Choose champion")}</div>;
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
                on ? "border-gold-2 shadow-[0_0_10px_rgb(var(--gold-2)/0.55)]" : "border-[#3c3c41] hover:border-[#a09b8c]"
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
