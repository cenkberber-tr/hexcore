// Collection, laid out like the client's. The sub-tab row (shell/CollectionSubNav) picks the tab;
// each tab is a file of its own. Spells, here, shows the summoner spells. Runes and Items are pages
// of their own.
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RequiresClient } from "@/components/RequiresClient";
import { GameImage, PageHeader } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { useNavState } from "@/stores/navigation";
import { localeTag, t, tk } from "@/i18n";
import { DURATION, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { PageBackdrop } from "@/components/PageBackdrop";
import { useSessionState } from "@/stores/sessionState";
import { collectionTabOf } from "./collectionTabs";
import { ChampionsTab } from "./ChampionsTab";
import { ChromasTab, FinishersTab, IconsTab, SkinsTab, WardsTab } from "./CollectibleTab";
import { EmotesTab } from "./EmotesTab";
import { CollectionBackdrop, Loading } from "./parts";

/** The spells the client's Spells tab lists, in its order. */
const SPELL_ORDER = [6, 7, 11, 21, 3, 13, 32, 12, 4, 1, 14];
/** Game modes the client names under a spell. */
const SPELL_MODES: Record<string, string> = { ARAM: "ARAM", TUTORIAL: tk("Tutorial"), CLASSIC: tk("Classic") };

interface Spell {
  id: number;
  name: string;
  description: string;
  summonerLevel: number;
  cooldown: number;
  gameModes: string[];
  iconPath: string;
}

const COLLECTIONS_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default";

/**
 * Summoner spells, laid out like the client's (rcp-fe-lol-collections .summoner-spells-root-component):
 * 57px icons in rows of four, a line, the picked spell's name, level, modes, text and cooldown, and
 * the spell's own video behind the whole page column (it plays once; the button by the name replays it).
 */
function SpellsTab() {
  const { data, error } = useGameData<Spell[]>("summoner-spells.json");
  const { data: me } = useLcuQuery<{ summonerLevel: number }>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const [picked, setPicked] = useSessionState<number>("collection.spells.picked", SPELL_ORDER[0]!);
  const swap = useTransition(DURATION.fade);
  const reduce = useReduceMotion();
  const [playing, setPlaying] = useState(false);
  const [run, setRun] = useState(0);
  const spells = useMemo(() => (data ? SPELL_ORDER.map((id) => data.find((s) => s.id === id)).filter((s): s is Spell => !!s) : null), [data]);
  if (!spells) return <Loading error={error} />;
  const spell = spells.find((s) => s.id === picked) ?? spells[0]!;
  const modes = Object.keys(SPELL_MODES)
    .filter((m) => spell.gameModes.includes(m))
    .map((m) => t(SPELL_MODES[m]!))
    .sort((a, b) => a.localeCompare(b, localeTag()));
  const locked = (s: Spell) => !!me && s.summonerLevel > me.summonerLevel;
  return (
    <div className="ml-[12px] mt-[3px] select-none">
      {/* The spell's video, 1055 x 720 from the column's top-left like the client's, under its mask. */}
      <PageBackdrop>
        <AnimatePresence initial={false}>
          <motion.div key={`${spell.id}-${run}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : 0.5 }} className="absolute left-0 top-0 h-[720px] w-[1055px]">
            <video
              src={`${COLLECTIONS_ART}/video/spells/spells_${spell.id}.webm`}
              autoPlay={!reduce}
              muted
              playsInline
              onPlay={() => setPlaying(true)}
              onEnded={() => setPlaying(false)}
              onError={() => setPlaying(false)}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-cover bg-no-repeat" style={{ backgroundImage: "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champion-details/global/default/cdp-backdrop-mask.png)" }} />
          </motion.div>
        </AnimatePresence>
      </PageBackdrop>

      <div className="-ml-[3px] mt-[1px] flex w-[442px] flex-wrap">
        {spells.map((s, n) => (
          <SpellButton key={s.id} spell={s} index={n} active={s.id === spell.id} locked={locked(s)} onClick={() => s.id !== spell.id && (setPicked(s.id), setPlaying(false))} />
        ))}
      </div>
      <div className="mt-[17px] h-px w-[400px] bg-gold-1 opacity-25" />
      <motion.div key={spell.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={swap}>
        <div className="flex">
          <div className="w-[352px]">
            <div className="relative h-[45px]">
              <h2 className="absolute bottom-0 font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-gold-1">{spell.name}</h2>
            </div>
            <div className="mt-[1px] h-[18px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-grey-1">{t("Summoner level {n}##spell", { n: spell.summonerLevel })}</div>
          </div>
          <button
            type="button"
            disabled={playing}
            onClick={() => (setRun((r) => r + 1), setPlaying(true))}
            aria-label={t("Replay")}
            title={t("Replay")}
            className="relative left-[4px] top-[18px] h-[50px] w-[50px] bg-[length:100%] bg-center bg-no-repeat transition-[filter] disabled:cursor-default enabled:hover:brightness-125"
            style={{ backgroundImage: `url(${COLLECTIONS_ART}/images/spells/button-replay-${playing ? "disabled" : "normal"}.png)` }}
          />
        </div>
        <div className="relative h-[33px]">
          <span className="absolute bottom-0 text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{modes.join(", ")}</span>
        </div>
        <div className="mt-[16px] w-[319px] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
          <p>{spell.description}</p>
          <p className="mt-[12px]">{t("Cooldown: {n} seconds", { n: spell.cooldown })}</p>
        </div>
      </motion.div>
    </div>
  );
}

/** .collection-spell-icon-container: the icon in a 2px frame (gold when picked), the name under it. */
function SpellButton({ spell, index, active, locked, onClick }: { spell: Spell; index: number; active: boolean; locked: boolean; onClick: () => void }) {
  const enter = useTransition(DURATION.fade, { delay: index * 0.02 });
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={enter} className="relative mr-[45px]">
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        title={locked ? t("Unlocks at summoner level {n}", { n: spell.summonerLevel }) : spell.name}
        className="group block border-2 border-transparent"
        style={active ? { borderImage: "linear-gradient(0deg,rgb(var(--gold-2)) 0,rgb(var(--gold-3)) 44%,rgb(var(--gold-ring)) 59%,rgb(var(--gold-4))) 1" } : undefined}
      >
        <GameImage
          src={lcuAssetUrl(spell.iconPath)}
          alt={spell.name}
          className={`block h-[61px] w-[61px] border border-grey-3 p-[1px] transition-[opacity,filter] duration-150 group-hover:brightness-[1.3] ${
            locked ? "opacity-30 group-hover:opacity-40" : active ? "opacity-100" : "opacity-80 group-hover:opacity-100"
          }`}
        />
      </button>
      {locked && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-[20px] top-[-12px] h-[25px] w-[25px] bg-[length:25px] bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${COLLECTIONS_ART}/images/spells/icon-lock-small.png)` }}
        />
      )}
      <div className={`relative h-[34px] w-full text-[12px] leading-[16px] tracking-[0.1em] transition-colors duration-150 ${active ? "text-gold-1" : "text-grey-1"}`}>
        <span className="absolute left-1/2 top-[10px] min-w-[90px] -translate-x-1/2 text-center">{spell.name}</span>
      </div>
    </motion.div>
  );
}

function Collection() {
  const [stored, setTab] = useNavState<string>("collectionTab", "champions");
  const tab = collectionTabOf(stored);
  return (
    <>
    <CollectionBackdrop />
    <FadeSwitch id={tab}>
      {tab === "champions" && <ChampionsTab />}
      {tab === "skins" && <SkinsTab onOpenChromas={() => setTab("chromas")} />}
      {tab === "emotes" && <EmotesTab />}
      {tab === "spells" && <SpellsTab />}
      {tab === "icons" && <IconsTab />}
      {tab === "wards" && <WardsTab />}
      {tab === "chromas" && <ChromasTab />}
      {tab === "finishers" && <FinishersTab />}
    </FadeSwitch>
    </>
  );
}

export default function CollectionPage() {
  return (
    <>
      <PageHeader title={t("Collection")} />
      <RequiresClient>
        <Collection />
      </RequiresClient>
    </>
  );
}
