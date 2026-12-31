// Settings › In-game: the game's settings as the client's Settings window shows them (Hotkeys,
// Sound, Interface, Game) and where replays and highlights are kept. What is on each page:
// lib/clientSettings.ts.
import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createPracticeTool } from "@/features/client-tools/CustomGame";
import { useGameSettings, usePrefs, type GamePrefs } from "@/hooks/useClientSettings";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import {
  CAMERA_LOCK,
  CONTROL_CHECKS,
  CONTROL_SLIDERS,
  DISABLE_SOUND,
  GAME_PAGE_KEYS,
  GAME_VOLUMES,
  GAMEPLAY_CHECKS,
  INTERFACE_GROUPS,
  INTERFACE_SCALES,
  THEME_MUSIC,
  VOICE_CHAT_VOLUME,
  type GameCheck,
  type GameDrop,
  type GameKey,
  type GameSlider,
} from "@/lib/clientSettings";
import { AUTO_REPLAY, type AutoReplay } from "@/lib/autoReplay";
import { errorMessage } from "@/lib/format";
import type { GameQueue } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { Check, Drop, Line, Section, SETTINGS_ART, Slide, useReset, withValue } from "./clientParts";
import { goTo } from "./parts";
import { gameRowId } from "./settingsIndex";

function useGamePage(keys: GameKey[]): GamePrefs {
  const game = useGameSettings();
  const { reset } = game;
  useReset(useCallback(() => reset(keys), [reset, keys]));
  return game;
}

function GameCheckRow({ game, row, className }: { game: GamePrefs; row: GameCheck; className?: string }) {
  const on = !!game.get(row) !== !!row.reverse;
  return <Check id={gameRowId(row)} label={t(row.label)} checked={on} onChange={(v) => game.set(row, v !== !!row.reverse)} className={className} />;
}

/** Checkboxes in the client's two columns. */
function Columns({ game, rows }: { game: GamePrefs; rows: GameCheck[] }) {
  return (
    <div className="flex">
      {[false, true].map((right) => (
        <div key={String(right)} className="w-1/2 pr-[12px]">
          {rows
            .filter((r) => !!r.right === right)
            .map((r) => (
              <GameCheckRow key={r.key} game={game} row={r} className="mb-[13px]" />
            ))}
        </div>
      ))}
    </div>
  );
}

function GameDropRow({ game, row, className }: { game: GamePrefs; row: GameDrop; className?: string }) {
  return (
    <Drop
      id={gameRowId(row)}
      label={t(row.label)}
      value={String(Number(game.get(row) ?? 0))}
      options={row.options.map((o, i) => ({ value: String(i), label: t(o) }))}
      onChange={(v) => game.set(row, Number(v))}
      className={className}
    />
  );
}

function GameSlide({ game, row }: { game: GamePrefs; row: GameSlider }) {
  const { mute } = row;
  const muted = !!mute && !!game.get(mute);
  return (
    <Slide
      id={gameRowId(row)}
      value={row.show(Number(game.get(row) ?? 0))}
      label={withValue(row.label)}
      step={row.step}
      onSave={(n) => game.set(row, row.store(n))}
      after={
        mute && (
          <button
            type="button"
            aria-pressed={muted}
            aria-label={t("Mute {name}", { name: t(row.label) })}
            title={muted ? t("Unmute") : t("Mute")}
            onClick={() => game.set(mute, !muted)}
            className="-my-[8px] h-[30px] w-[30px] shrink-0 bg-cover opacity-80 transition-opacity duration-150 hover:opacity-100"
            style={{ backgroundImage: `url(${SETTINGS_ART}/${muted ? "audiooff" : "audioon"}.png)` }}
          />
        )
      }
    />
  );
}

export function GameSoundPage() {
  const game = useGamePage(GAME_PAGE_KEYS.gameSound);
  return (
    <>
      <Section title={t("Voice Chat")} first>
        <GameSlide game={game} row={VOICE_CHAT_VOLUME} />
      </Section>
      <Section title={t("Game Audio")}>
        {GAME_VOLUMES.map((v) => (
          <GameSlide key={v.key} game={game} row={v} />
        ))}
        <GameDropRow game={game} row={THEME_MUSIC} />
        <GameCheckRow game={game} row={DISABLE_SOUND} className="mb-[4px]" />
        <p className="text-[12px] text-grey-2">{t("Disabling all sound may improve performance")}</p>
      </Section>
    </>
  );
}

export function InterfacePage() {
  const game = useGamePage(GAME_PAGE_KEYS.interface);
  return (
    <>
      <Section title={t("Interface Size")} first>
        {INTERFACE_SCALES.map((s) => (
          <GameSlide key={s.key} game={game} row={s} />
        ))}
      </Section>
      {INTERFACE_GROUPS.map((g) => (
        <Section key={g.title} title={t(g.title)}>
          {g.checks && <Columns game={game} rows={g.checks} />}
          {g.drops?.map((d) => (
            <GameDropRow key={d.key} game={game} row={d} />
          ))}
        </Section>
      ))}
    </>
  );
}

export function GameplayPage() {
  const game = useGamePage(GAME_PAGE_KEYS.gameplay);
  return (
    <>
      <Section title={t("Controls")} first>
        {CONTROL_SLIDERS.map((s) => (
          <GameSlide key={s.key} game={game} row={s} />
        ))}
        <Columns game={game} rows={CONTROL_CHECKS} />
        <GameDropRow game={game} row={CAMERA_LOCK} />
      </Section>
      <Section title={t("Gameplay")}>
        <Columns game={game} rows={GAMEPLAY_CHECKS} />
      </Section>
    </>
  );
}

/** The keys are set in the game now; the client only says so and offers the Practice Tool. */
export function HotkeysPage() {
  const { phase } = useGameflow();
  const { data: queues } = useLcuQuery<GameQueue[]>("/lol-game-queues/v1/queues", { keep: true });
  const [busy, setBusy] = useState(false);
  const free = !phase || phase === "None" || phase === "Lobby";
  async function practice() {
    setBusy(true);
    try {
      await createPracticeTool(queues);
      goTo("lobby");
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Line id="hotkeys" className="p-[10px] text-center">
      <div className="mb-[12px] font-display text-[30px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1">{t("Hotkeys")}</div>
      <p className="mb-[36px] text-[12px] leading-[16px] text-grey-1">
        {t("Hotkeys are set in the game's own options menu now. Open the Practice Tool or play a game on Summoner's Rift to get to them.")}
      </p>
      <button type="button" className="lol-btn-ghost min-w-[155px]" disabled={!free || busy} onClick={() => void practice()}>
        {free ? t("Practice Tool") : t("Unavailable")}
      </button>
    </Line>
  );
}

const REPLAYS = "replays-folder-path";
const HIGHLIGHTS = "highlights-folder-path";

export function ReplaysPage() {
  const { values, save } = usePrefs<Record<string, string>>("local", "lol-replays", 1);
  const { data: replays } = useLcuQuery<string>("/lol-replays/v1/rofls/path/default", { retry: false, keep: true });
  const { data: highlights } = useLcuQuery<string>("/lol-highlights/v1/highlights-folder-path/default", { retry: false, keep: true });
  const auto = useSettings((s) => s.autoReplay);
  const set = useSettings((s) => s.set);
  useReset(
    useCallback(() => {
      set("autoReplay", "off");
      if (replays && highlights) return save({ [REPLAYS]: replays, [HIGHLIGHTS]: highlights });
    }, [set, save, replays, highlights]),
  );

  async function choose(key: string, now: string | undefined) {
    try {
      const picked = await invoke<string | null>("folder_pick", { title: t("Choose a new folder"), start: now ?? null });
      if (picked) await save({ [key]: picked.replace(/\\/g, "/") });
    } catch (e) {
      notify.error(t("Could not open folder"), errorMessage(e));
    }
  }
  const folder = (id: string, label: string, key: string, normal: string | undefined) => {
    const path = values[key] ?? normal;
    return (
      <Line id={id} className="mb-[13px]">
        <div className="mb-[5px] text-[12px] text-grey-1">{label}</div>
        <div className="flex items-center gap-[8px]">
          <div title={path} className="h-[24px] w-[380px] select-text truncate border border-grey-1/40 px-[6px] text-[12px] leading-[22px] text-grey-1">
            {path}
          </div>
          <button type="button" aria-label={t("Change folder")} title={t("Change folder")} onClick={() => void choose(key, path)} className="group relative h-[24px] w-[24px]">
            <img src={`${SETTINGS_ART}/icon-edit.png`} alt="" className="h-full w-full transition-opacity duration-150 group-hover:opacity-0" />
            <img src={`${SETTINGS_ART}/icon-edit-hover.png`} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
          </button>
        </div>
      </Line>
    );
  };
  return (
    <>
    <Section title={t("Replays")} first>
      <Drop id="autoReplay" label={t("Download my replays by themselves")} value={auto} options={AUTO_REPLAY.map((o) => ({ value: o.value, label: t(o.label) }))} onChange={(v) => set("autoReplay", v as AutoReplay)} className="mb-[6px]" />
      <p className="max-w-[420px] text-[12px] leading-[16px] text-grey-2">{t("The replay is downloaded a little after the game, once Riot has it ready. Replays play only until the next patch.")}</p>
    </Section>
    <Section title={t("Folder Locations")}>
      <p className="mb-[30px] text-[12px] italic text-grey-1">{t("Where would you like to save your Replays and Highlights?")}</p>
      {folder("replaysFolder", t("Replays Location"), REPLAYS, replays)}
      {folder("highlightsFolder", t("Highlights Location"), HIGHLIGHTS, highlights)}
      <div className="mt-[10px] max-w-[400px] text-[12px] leading-[16px] text-grey-1">
        <div className="mb-[5px]">{t("Pro Tip:")}</div>
        <p className="italic">{t("Changing the Highlights Location doesn't move the highlights you already have. Copy the ones you want to see in your Highlights tab to the new folder.")}</p>
      </div>
    </Section>
    </>
  );
}

