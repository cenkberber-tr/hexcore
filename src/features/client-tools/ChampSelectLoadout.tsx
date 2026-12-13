// "Your loadout" in a live champion select: summoner spells, rune page and skin, changed
// in the client from here. Spells can change all through champion select; the skin
// carousel only exists once your champion is locked in.
import { useEffect, useMemo, useState } from "react";
import { Check, PenLine, Sparkles, Wand2 } from "lucide-react";
import { MorphSource, useMorph } from "@/components/MorphDialog";
import { RuneEditDialog } from "./RuneEditDialog";
import { motion } from "framer-motion";
import { Collapse, EASE, useReduceMotion } from "@/components/motion";
import { GameImage, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { modeHasRunes } from "@/lib/champSelectLogic";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { applyBestRunes, setCurrentPage, type RunePage } from "@/lib/runes";
import type { ChampSelectPlayer } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";

interface SpellInfo {
  id: number;
  name: string;
  iconPath?: string;
  gameModes: string[];
}

interface CarouselSkin {
  id: number;
  name: string;
  unlocked: boolean;
  disabled?: boolean;
  isBase?: boolean;
  tilePath?: string;
  championId?: number;
  childSkins?: { id: number; name: string; unlocked: boolean; colors?: string[] }[];
}

const APP_PAGE = "Hexcore";

export function ChampSelectLoadout({
  me,
  championId,
  locked,
  queueId,
  gameMode,
  mapId,
  laneOpponentId,
}: {
  /** The enemy most likely in your lane: runes and items are made against it. */
  laneOpponentId?: number;
  me: ChampSelectPlayer;
  /** Your champion: locked in, or the one you are hovering. */
  championId: number;
  locked: boolean;
  queueId?: number;
  gameMode?: string;
  mapId?: number;
}) {
  const reduceMotion = useReduceMotion();
  const { data: spellData } = useGameData<SpellInfo[]>("summoner-spells.json");
  const hasRunes = modeHasRunes(queueId, gameMode, mapId);
  const { data: pages, refetch: refetchPages } = useLcuQuery<RunePage[]>(hasRunes ? "/lol-perks/v1/pages" : null, {
    refetchOn: ["/lol-perks/v1/pages", "/lol-perks/v1/currentpage"],
  });
  // The client doesn't always send an event for a new current page: show the choice at once and re-read.
  const [chosenPage, setChosenPage] = useState<number | null>(null);
  const { data: carousel, refetch: refetchCarousel } = useLcuQuery<CarouselSkin[]>(locked ? "/lol-champ-select/v1/skin-carousel-skins" : null, {
    refetchOn: ["/lol-champ-select/v1/skin-carousel-skins"],
  });
  // A new champion (ARAM bench swap, reroll, a trade) doesn't always come with a carousel event:
  // read it again a few times while the client builds the new list.
  useEffect(() => {
    if (!locked || !championId) return;
    const timers = [0, 600, 1500, 3000].map((ms) => window.setTimeout(() => void refetchCarousel(), ms));
    return () => timers.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [championId, locked]);
  const [openSlot, setOpenSlot] = useState<1 | 2 | null>(null);
  const runeMorph = useMorph();
  const [busy, setBusy] = useState<string | null>(null);

  const mode = (gameMode || "CLASSIC").toUpperCase();
  const spells = useMemo(
    () =>
      (spellData ?? [])
        .filter((s) => s.id > 0 && s.name && s.gameModes.includes(mode))
        .sort((a, b) => a.name.localeCompare(b.name, localeTag())),
    [spellData, mode],
  );
  const spellById = useMemo(() => new Map((spellData ?? []).map((s) => [s.id, s])), [spellData]);
  const s1 = me.spell1Id ?? 0;
  const s2 = me.spell2Id ?? 0;

  // Only the current champion's skins: a list still showing the previous champion is left out
  // until the new one arrives.
  const skins = useMemo(
    () => (carousel ?? []).filter((s) => s.unlocked && !s.disabled && (!s.championId || s.championId === championId)),
    [carousel, championId],
  );
  const selectedSkin = me.selectedSkinId ?? 0;
  const currentPage = (pages ?? []).find((p) => (chosenPage !== null ? p.id === chosenPage : p.current));

  async function run(key: string, fn: () => Promise<unknown>, failTitle: string) {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      notify.error(failTitle, errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const pickSpell = (slot: 1 | 2, id: number) => {
    setOpenSlot(null);
    const other = slot === 1 ? s2 : s1;
    // Choosing the spell that sits in the other slot swaps the two, as the client does.
    const next = slot === 1 ? { spell1Id: id, spell2Id: other === id ? s1 : s2 } : { spell1Id: other === id ? s2 : s1, spell2Id: id };
    void run(`spell${slot}`, () => lcu.patch("/lol-champ-select/v1/session/my-selection", next), t("Could not change summoner spells"));
  };

  const applyRunes = () =>
    run(
      "runes",
      async () => {
        const res = await applyBestRunes(championId, {
          position: me.assignedPosition?.toUpperCase() ?? "",
          mapId: mapId ?? 11,
          pageName: APP_PAGE,
          opponentId: laneOpponentId,
        });
        setChosenPage(null);
        await refetchPages();
        notify.success(res.opponentId ? t("Runes set against your lane opponent") : t("Recommended runes applied"));
      },
      t("Could not apply runes"),
    ).catch(() => undefined);

  // A render helper, not a component: a component declared in here would be a new type on every
  // render, remounting the button and reloading its icon each time champion select updates.
  const spellSlot = (slot: 1 | 2, id: number) => {
    const sp = spellById.get(id);
    const open = openSlot === slot;
    return (
      <button
        key={slot}
        type="button"
        onClick={() => setOpenSlot(open ? null : slot)}
        title={sp?.name ?? t("Choose a spell")}
        className={`relative flex h-11 w-11 items-center justify-center overflow-hidden border transition-colors ${
          open ? "border-gold-2 ring-1 ring-gold-2/50" : "border-hex-line hover:border-gold-4"
        }`}
      >
        {sp?.iconPath ? <GameImage src={lcuAssetUrl(sp.iconPath)} alt={sp.name} className="h-full w-full" /> : <span className="text-[10px] text-grey-faint">?</span>}
        {busy === `spell${slot}` && (
          <span className="absolute inset-0 flex items-center justify-center bg-hex-black/70">
            <Spinner size={12} />
          </span>
        )}
      </button>
    );
  };

  return (
    <>
    {hasRunes && (
      <RuneEditDialog
        morph={runeMorph}
        pages={pages ?? []}
        currentPage={currentPage}
        onSaved={() => {
          setChosenPage(null);
          void refetchPages();
        }}
      />
    )}
    <motion.section
      initial={reduceMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      className="lol-panel"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hex-line px-4 py-2.5">
        <span className="lol-eyebrow flex items-center gap-1.5">
          <Sparkles size={12} className="text-gold-3" /> {t("Your loadout")}
        </span>
        {!locked && <span className="text-[10.5px] text-grey-faint">{t("Skins become available once you lock in.")}</span>}
      </div>

      <Collapse open={locked && skins.length > 0}>
        <div className="border-b border-hex-line px-3.5 py-3">
          <div className="mb-2 text-[10px] uppercase tracking-client text-grey-faint">{t("Skin")}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {skins.map((sk) => {
              const active = selectedSkin === sk.id || (selectedSkin === 0 && sk.isBase);
              return (
                <button
                  key={sk.id}
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    void run("skin", () => lcu.patch("/lol-champ-select/v1/session/my-selection", { selectedSkinId: sk.id }), t("Could not change the skin"))
                  }
                  title={sk.name}
                  className={`group relative w-[84px] shrink-0 overflow-hidden border text-left transition-colors ${
                    active ? "border-gold-2" : "border-hex-line hover:border-gold-4"
                  }`}
                >
                  <div className="h-[84px] w-full overflow-hidden bg-hex-black">
                    {sk.tilePath && <GameImage src={lcuAssetUrl(sk.tilePath)} alt={sk.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />}
                  </div>
                  <div className={`truncate px-1.5 py-1 text-[10px] ${active ? "bg-gold-6/60 text-gold-1" : "text-grey-1"}`}>{sk.name}</div>
                  {active && <Check size={13} className="absolute right-1 top-1 text-gold-1 drop-shadow" />}
                </button>
              );
            })}
          </div>
        </div>
      </Collapse>

      <div className={hasRunes ? "grid grid-cols-1 gap-4 p-3.5 md:grid-cols-[auto_minmax(0,1fr)]" : "p-3.5"}>
        <div>
          <div className="mb-1.5 text-[10px] uppercase tracking-client text-grey-faint">{t("Summoner spells")}</div>
          <div className="flex gap-1.5">
            {spellSlot(1, s1)}
            {spellSlot(2, s2)}
          </div>
        </div>
        {hasRunes && (
          // The rune block grows into the rune editor and shrinks back.
          <MorphSource morph={runeMorph} className="min-w-0" frameClassName="min-w-0">
            <div className="mb-1.5 text-[10px] uppercase tracking-client text-grey-faint">{t("Rune page")}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                className="min-w-[180px] flex-1"
                value={currentPage ? String(currentPage.id) : ""}
                onChange={(v) => {
                  setChosenPage(Number(v));
                  void run(
                    "page",
                    async () => {
                      await setCurrentPage(Number(v));
                      await refetchPages();
                    },
                    t("Could not change the rune page"),
                  );
                }}
                options={(pages ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
              />
              <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!championId || busy !== null} onClick={() => void applyRunes()}>
                {busy === "runes" ? <Spinner size={11} /> : <Wand2 size={12} />} {t("Recommended runes")}
              </button>
              <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!pages || busy !== null} onClick={runeMorph.show}>
                <PenLine size={12} /> {t("Edit runes")}
              </button>
            </div>
          </MorphSource>
        )}
      </div>

      <Collapse open={openSlot !== null}>
        <div className="border-t border-hex-line px-3.5 py-3">
          <div className="mb-2 text-[10px] uppercase tracking-client text-grey-faint">
            {openSlot === 1 ? t("First spell") : t("Second spell")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {spells.map((sp) => {
              const current = (openSlot === 1 ? s1 : s2) === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  onClick={() => openSlot && pickSpell(openSlot, sp.id)}
                  title={sp.name}
                  className={`relative h-9 w-9 overflow-hidden border transition-transform hover:scale-105 ${current ? "border-gold-2" : "border-hex-line"}`}
                >
                  {sp.iconPath && <GameImage src={lcuAssetUrl(sp.iconPath)} alt={sp.name} className="h-full w-full" />}
                  {current && (
                    <span className="absolute inset-0 flex items-center justify-center bg-hex-black/50">
                      <Check size={14} className="text-gold-1" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Collapse>
    </motion.section>
    </>
  );
}
