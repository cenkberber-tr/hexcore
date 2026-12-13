// Swiftplay / Quickplay (Tam Gaz) 2-slot champion, position, skin, spell & rune picker.
import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { english } from "@/components/EnglishWords";
import { ChampionIcon } from "@/components/league";
import { Select } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { useGameData, useSkinNames } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { RecommendedPage, RunePage } from "@/lib/runes";
import type { Lobby, QuickPlaySlot, SkinMinimal } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { POSITION_LABEL, PositionIcon } from "./PlayScreen";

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

const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"] as const;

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

export function QuickPlaySlots({ lobby }: { lobby: Lobby }) {
  const summonerId = lobby.localMember.summonerId;
  const mapId = lobby.gameConfig.mapId || 11;
  const { data: owned } = useLcuQuery<OwnedChamp[]>("/lol-champions/v1/owned-champions-minimal");
  const { data: pages } = useLcuQuery<RunePage[]>("/lol-perks/v1/pages", { refetchOn: ["/lol-perks/v1/pages"] });
  const { data: allSkins } = useLcuQuery<SkinMinimal[]>(
    summonerId ? `/lol-champions/v1/inventories/${summonerId}/skins-minimal` : null,
  );
  const { data: spellData } = useGameData<SpellInfo[]>("summoner-spells.json");
  const skinNames = useSkinNames();
  const champById = useChampions();
  const [busy, setBusy] = useState(false);

  const slots: [QuickPlaySlot, QuickPlaySlot] = useMemo(() => {
    const raw = lobby.localMember.playerSlots ?? [];
    return [
      { ...EMPTY_SLOT, ...(raw[0] ?? {}) },
      { ...EMPTY_SLOT, ...(raw[1] ?? {}) },
    ];
  }, [lobby.localMember.playerSlots]);

  const playable = useMemo(() => {
    const list = (owned ?? []).filter((c) => c.id > 0 && (c.ownership?.owned || c.freeToPlay));
    const loc = localeTag();
    return list
      .map((c) => ({ id: c.id, name: champById?.get(c.id)?.name ?? c.name }))
      .sort((a, b) => a.name.localeCompare(b.name, loc));
  }, [owned, champById]);

  const spells = useMemo(() => {
    const loc = localeTag();
    return (spellData ?? [])
      .filter((s) => s.id > 0 && s.name && s.gameModes.includes("CLASSIC"))
      .sort((a, b) => a.name.localeCompare(b.name, loc));
  }, [spellData]);

  async function save(next: [QuickPlaySlot, QuickPlaySlot]) {
    setBusy(true);
    try {
      await lcu.put("/lol-lobby/v1/lobby/members/localMember/player-slots", next);
    } catch (e) {
      notify.error(t("Could not update Swiftplay slots"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function buildNext(index: 0 | 1, patch: Partial<QuickPlaySlot>): [QuickPlaySlot, QuickPlaySlot] {
    const next: [QuickPlaySlot, QuickPlaySlot] = [{ ...slots[0] }, { ...slots[1] }];
    const cur = { ...next[index], ...patch };
    if (patch.championId !== undefined && patch.championId !== slots[index].championId) {
      cur.skinId = patch.championId > 0 ? patch.championId * 1000 : 0;
    }
    if (patch.positionPreference === "JUNGLE" && cur.spell1 !== 11 && cur.spell2 !== 11) {
      cur.spell2 = 11;
    }
    next[index] = cur;
    return next;
  }

  function updateSlot(index: 0 | 1, patch: Partial<QuickPlaySlot>) {
    void save(buildNext(index, patch));
  }

  async function applyRecommendedRunes(index: 0 | 1) {
    const s = slots[index];
    if (s.championId <= 0) return;
    setBusy(true);
    try {
      const pos = s.positionPreference && s.positionPreference !== "UNSELECTED" && s.positionPreference !== "FILL" ? s.positionPreference : "NONE";
      let recs = await lcu
        .get<RecommendedPage[]>(`/lol-perks/v1/recommended-pages/champion/${s.championId}/position/${pos}/map/${mapId}`)
        .catch(() => [] as RecommendedPage[]);
      if (!recs.length && pos !== "NONE") {
        recs = await lcu
          .get<RecommendedPage[]>(`/lol-perks/v1/recommended-pages/champion/${s.championId}/position/NONE/map/${mapId}`)
          .catch(() => [] as RecommendedPage[]);
      }
      const first = recs[0];
      const ids = first?.perks?.map((p) => p.id) ?? [];
      if (!first || !ids.length) {
        notify.info(t("No recommended rune page found"));
        return;
      }
      const perks = encodePerks(ids, first.primaryPerkStyleId, first.secondaryPerkStyleId);
      const patch: Partial<QuickPlaySlot> = { perks };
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

  return (
    <div className="border-t border-hex-line bg-hex-black/40 px-5 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="lol-eyebrow">{english(t("Swiftplay loadout"))}</div>
        <div className="text-[11px] text-grey-faint">{t("Pick two champions and positions to enable Find match.")}</div>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {([0, 1] as const).map((idx) => (
          <SlotEditor
            key={idx}
            index={idx}
            slot={slots[idx]}
            otherChampionId={slots[idx === 0 ? 1 : 0].championId}
            otherPosition={slots[idx === 0 ? 1 : 0].positionPreference}
            playable={playable}
            pages={pages ?? []}
            allSkins={allSkins ?? []}
            skinNames={skinNames}
            spells={spells}
            busy={busy}
            onChange={(patch) => updateSlot(idx, patch)}
            onRecommended={() => void applyRecommendedRunes(idx)}
          />
        ))}
      </div>
    </div>
  );
}

function SlotEditor({
  index,
  slot,
  otherChampionId,
  otherPosition,
  playable,
  pages,
  allSkins,
  skinNames,
  spells,
  busy,
  onChange,
  onRecommended,
}: {
  index: 0 | 1;
  slot: QuickPlaySlot;
  otherChampionId: number;
  otherPosition: string;
  playable: { id: number; name: string }[];
  pages: RunePage[];
  allSkins: SkinMinimal[];
  skinNames: Map<number, string> | null;
  spells: SpellInfo[];
  busy: boolean;
  onChange: (patch: Partial<QuickPlaySlot>) => void;
  onRecommended: () => void;
}) {
  const ownedSkins = useMemo(() => {
    if (slot.championId <= 0) return [];
    const baseId = slot.championId * 1000;
    const list = allSkins
      .filter((s) => s.championId === slot.championId && (s.isBase || s.id === baseId || s.ownership?.owned))
      .map((s) => ({ id: s.id, name: skinNames?.get(s.id) ?? s.name }));
    if (!list.some((s) => s.id === baseId)) {
      list.unshift({ id: baseId, name: skinNames?.get(baseId) ?? t("Default") });
    }
    return list;
  }, [allSkins, slot.championId, skinNames]);

  const selectedPageId = useMemo(() => {
    if (!slot.perks) return "";
    const match = pages.find((p) => samePerks(slot.perks, p));
    return match ? String(match.id) : "__custom__";
  }, [slot.perks, pages]);

  const posLabel = POSITION_LABEL[slot.positionPreference] ? t(POSITION_LABEL[slot.positionPreference]!) : t("Choose a position");

  return (
    <div className="flex flex-col gap-3 border border-hex-line2 bg-hex-panel/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {slot.championId > 0 ? (
            <ChampionIcon id={slot.championId} size={36} />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-dashed border-grey-3 text-[11px] text-grey-2">{index + 1}</div>
          )}
          <div className="min-w-0">
            <div className="truncate font-display text-[12px] font-semibold uppercase tracking-client text-gold-1">
              {index === 0 ? t("Primary pick") : t("Secondary pick")}
            </div>
            <div className="truncate text-[11px] text-grey-faint">{posLabel}</div>
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          {POSITIONS.map((pos) => {
            const active = slot.positionPreference === pos;
            const disabled = busy || (pos !== "FILL" && pos === otherPosition);
            const label = t(POSITION_LABEL[pos] ?? pos);
            return (
              <button
                key={pos}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ positionPreference: pos })}
                title={label}
                aria-label={label}
                className={`flex h-7 w-7 items-center justify-center border transition-colors disabled:opacity-35 ${
                  active ? "border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-2 hover:text-gold-1"
                }`}
              >
                <PositionIcon position={pos} size={14} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 1: Champion + Skin */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1 text-[10px] font-display uppercase tracking-client text-grey-faint">
          {t("Champion")}
          <Select
            size="sm"
            className="min-w-0 w-full"
            aria-label={t("Champion")}
            disabled={busy}
            value={slot.championId > 0 ? String(slot.championId) : ""}
            onChange={(v) => onChange({ championId: Number(v) || -1 })}
            options={[
              { value: "", label: t("Choose champion") },
              ...playable
                .filter((c) => c.id !== otherChampionId)
                .map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[10px] font-display uppercase tracking-client text-grey-faint">
          {t("Skin")}
          <Select
            size="sm"
            className="min-w-0 w-full"
            aria-label={t("Skin")}
            disabled={busy || slot.championId <= 0}
            value={slot.championId > 0 ? String(slot.skinId || slot.championId * 1000) : ""}
            onChange={(v) => onChange({ skinId: Number(v) })}
            options={
              slot.championId <= 0
                ? [{ value: "", label: "—" }]
                : ownedSkins.map((s) => ({ value: String(s.id), label: s.name }))
            }
          />
        </div>
      </div>

      {/* Row 2: Rune page + Summoner Spells (full comfortable widths) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1 text-[10px] font-display uppercase tracking-client text-grey-faint">
          {t("Rune page")}
          <div className="flex min-w-0 gap-1.5">
            <Select
              size="sm"
              className="min-w-0 flex-1"
              aria-label={t("Rune page")}
              disabled={busy}
              value={selectedPageId}
              onChange={(v) => {
                const p = pages.find((x) => String(x.id) === v);
                if (p) onChange({ perks: encodePerks(p.selectedPerkIds, p.primaryStyleId, p.subStyleId) });
              }}
              options={[
                { value: "", label: t("Choose rune page") },
                ...(selectedPageId === "__custom__" ? [{ value: "__custom__", label: t("Recommended / Custom") }] : []),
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
        </div>

        <div className="flex min-w-0 flex-col gap-1 text-[10px] font-display uppercase tracking-client text-grey-faint">
          {t("Summoner spells")}
          <div className="grid grid-cols-2 gap-1.5">
            <Select
              size="sm"
              className="min-w-0"
              disabled={busy || !spells.length}
              aria-label={`${t("Summoner spells")} 1`}
              value={String(slot.spell1)}
              onChange={(val) => {
                const v = Number(val);
                onChange({ spell1: v, ...(v === slot.spell2 ? { spell2: slot.spell1 } : {}) });
              }}
              options={spells.map((sp) => ({ value: String(sp.id), label: sp.name }))}
            />
            <Select
              size="sm"
              className="min-w-0"
              disabled={busy || !spells.length}
              aria-label={`${t("Summoner spells")} 2`}
              value={String(slot.spell2)}
              onChange={(val) => {
                const v = Number(val);
                onChange({ spell2: v, ...(v === slot.spell1 ? { spell1: slot.spell2 } : {}) });
              }}
              options={spells.map((sp) => ({ value: String(sp.id), label: sp.name }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
