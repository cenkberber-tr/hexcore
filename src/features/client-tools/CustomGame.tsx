// Custom games: create a lobby in any custom mode the client offers, add and
// remove bots, and start the game. Request shapes tested on patch 16.23:
//  - create: POST /lol-lobby/v2/lobby { queueId: <custom queue>, isCustom: true,
//    customGameLobby: { lobbyName, lobbyPassword, configuration: { gameMode,
//    mapId, mutators: { id: <that queue's gameTypeConfig.id> }, spectatorPolicy,
//    teamSize } } } — CLASSIC, KIWI, JADE and PRACTICETOOL all accepted.
//  - add bot: POST /lol-lobby/v1/lobby/custom/bots needs a real position and a
//    botUuid, or it answers BAD_JSON_FORMAT.
//  - remove bot: DELETE …/custom/bots/bot/{botUuid}/{teamId}.
//  - switching teams or becoming a spectator: POST /lol-lobby/v2/lobby/team/{TEAM1|TEAM2|SPECTATOR}
//    (patch 16.24; "100" and "200" are refused with 400).
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Bookmark, Bot, Check, Compass, Crown, Lock, Play, SlidersHorizontal, Trash2, TriangleAlert, Unlock, UserMinus, UserPlus, Users } from "lucide-react";
import { ChampionIcon, queueName } from "@/components/league";
import { motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { Modal } from "@/components/Modal";
import { ArrowFooter } from "@/components/ArrowFooter";
import { LobbyChat } from "./LobbyChat";
import { LobbyNotes, useMemberHover, useMemberMenu, type LobbyNote, type MemberMenu } from "./lobbyParts";
import { profileIconUrl } from "@/lib/assets";
import { Checkbox, ConfirmDialog, EmptyState, GameImage, Select, Spinner } from "@/components/ui";
import { useChampions, useSummoners } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage, formatRank, isRanked } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import { botWarnings, customStartError, restrictionText, trimRestrictions } from "@/lib/lobbyRules";
import { useGameData, useQueueNames } from "@/lib/gameData";
import { planBotsByLane } from "@/lib/laneMeta";
import type { CustomGameModes, GameQueue, Lobby, LobbyMember } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useLobbySetup, type CustomGameSetup } from "@/stores/lobbySetup";
import { useSavedLobbies, type SavedLobby, type SavedLobbyBot } from "@/stores/savedLobbies";
import { localeTag, t, tk } from "@/i18n";
import { GameTypeCard, PARTIES, POSITION_LABEL, PositionIcon } from "./PlayScreen";

// The client's spectator options, in its order.
const SPECTATORS: Record<string, string> = {
  LobbyAllowed: tk("Lobby only"),
  FriendsAllowed: tk("Friends only"),
  AllAllowed: tk("All spectators"),
  NotAllowed: tk("No spectators"),
};

const DIFFICULTY: Record<string, string> = {
  RSINTRO: tk("Intro"),
  RSBEGINNER: tk("Beginner"),
  RSINTERMEDIATE: tk("Intermediate"),
  EASY: tk("Easy"),
  MEDIUM: tk("Medium"),
  HARD: tk("Hard"),
  UBER: tk("Very hard"),
};

const BOT_POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const MY_CUSTOM_POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Practice Tool lobby from its custom queue. Tested on patch 16.23: queue 3140
 * with mutators.id = its gameTypeConfig.id (19) works; without a queueId the
 * client answers INVALID_LOBBY.
 */
export function practiceToolOption(queues: GameQueue[] | undefined): ModeOption | null {
  const q = (queues ?? []).find((x) => x.gameMode === "PRACTICETOOL" && x.isCustom && x.gameTypeConfig && x.queueAvailability === "Available");
  if (!q?.gameTypeConfig) return null;
  return { key: `PRACTICETOOL-${q.id}`, label: t("Practice Tool"), queueId: q.id, gameTypeId: q.gameTypeConfig.id, gameMode: "PRACTICETOOL", mapId: q.mapId ?? 11, teamSize: 5 };
}

/** Create a private Practice Tool lobby in one step. */
/** How long Create waits for the new lobby to replace its screen before ending its busy state. */
export const LOBBY_WAIT_MS = 5000;

export async function createPracticeTool(queues: GameQueue[] | undefined) {
  const pt = practiceToolOption(queues);
  if (!pt) throw new Error(t("Practice Tool isn't available right now."));
  await lcu.post("/lol-lobby/v2/lobby", {
    queueId: pt.queueId,
    isCustom: true,
    customGameLobby: {
      lobbyName: t("Practice Tool"),
      lobbyPassword: Math.random().toString(36).slice(2, 10),
      configuration: { gameMode: pt.gameMode, mapId: pt.mapId, mutators: { id: pt.gameTypeId }, spectatorPolicy: "NotAllowed", teamSize: pt.teamSize },
    },
  });
}

interface ModeOption {
  key: string;
  label: string;
  queueId: number;
  gameTypeId: number;
  gameMode: string;
  mapId: number;
  teamSize: number;
}

function useModeOptions(): { options: ModeOption[]; policies: string[]; loading: boolean } {
  const main = useLcuQuery<CustomGameModes>("/lol-game-queues/v1/custom");
  const extra = useLcuQuery<CustomGameModes>("/lol-game-queues/v1/custom-non-default");
  const queues = useLcuQuery<GameQueue[]>("/lol-game-queues/v1/queues");
  const names = useQueueNames();

  const options = useMemo(() => {
    const byId = new Map((queues.data ?? []).map((q) => [q.id, q]));
    const out: ModeOption[] = [];
    for (const sub of [...(main.data?.subcategories ?? []), ...(extra.data?.subcategories ?? [])]) {
      // The Classic (JADE) mode isn't offered anywhere in the app.
      if (sub.queueAvailability !== "Available" || sub.gameMode === "JADE") continue;
      // A mode without mutators (e.g. Practice Tool) uses its own custom queue.
      const ids = sub.mutators.length
        ? sub.mutators.map((m) => m.id)
        : (queues.data ?? []).filter((q) => q.gameMode === sub.gameMode && q.isCustom).map((q) => q.id);
      for (const id of ids) {
        const q = byId.get(id);
        if (!q?.gameTypeConfig) continue;
        out.push({
          key: `${sub.gameMode}-${id}`,
          label: names?.get(id)?.description || names?.get(id)?.name || q.description || q.name || `${sub.gameMode} ${id}`,
          queueId: id,
          gameTypeId: q.gameTypeConfig.id,
          gameMode: sub.gameMode,
          mapId: sub.mapId,
          teamSize: sub.numPlayersPerTeam || 5,
        });
      }
    }
    const unique = out.filter((o, i) => out.findIndex((x) => x.queueId === o.queueId) === i);
    // Practice Tool is listed under custom-non-default; if that list is
    // missing, fall back to its custom queue (3140 on patch 16.23).
    if (main.data && !unique.some((o) => o.gameMode === "PRACTICETOOL")) {
      const pt = practiceToolOption(queues.data);
      if (pt) unique.push(pt);
    }
    // Practice Tool first: it's the mode people create most often.
    return unique.sort((a, b) => Number(b.gameMode === "PRACTICETOOL") - Number(a.gameMode === "PRACTICETOOL"));
  }, [main.data, extra.data, queues.data, names]);

  return { options, policies: main.data?.spectatorPolicies ?? Object.keys(SPECTATORS), loading: !main.data || !queues.data };
}

interface MapInfo {
  id: number;
  name: string;
  gameMode?: string;
  gameMutator?: string;
  assets?: Record<string, string>;
}

/** Map id → localized name and the client's game-select art. */
export function useMaps(): Map<number, MapInfo> {
  const { data } = useLcuQuery<MapInfo[]>("/lol-maps/v2/maps");
  const { data: named } = useGameData<{ id: number; name: string }[]>("maps.json");
  return useMemo(() => {
    const m = new Map<number, MapInfo>();
    // The client calls its Howling Abyss entries "Random map" (the ARAM look
    // picker), so that map gets its own name until maps.json has loaded.
    // Each map's own art: its plain Classic / ARAM entry, not Practice Tool's or a map look's.
    const main = (x: MapInfo) => (x.gameMode === "CLASSIC" || x.gameMode === "ARAM") && !x.gameMutator;
    for (const x of data ?? []) if (!m.has(x.id) || (main(x) && !main(m.get(x.id)!))) m.set(x.id, x.id === 12 ? { ...x, name: t("Howling Abyss") } : x);
    // maps.json names Howling Abyss "Random map" in Turkish too: keep the map's own name.
    for (const x of named ?? []) m.set(x.id, { ...m.get(x.id), id: x.id, name: x.id === 12 ? t("Howling Abyss") : x.name });
    return m;
  }, [data, named]);
}

/**
 * Howling Abyss looks for ARAM custom games, like the client's "Map Selection".
 * They're the map-12 ARAM entries of /lol-maps/v2/maps, sent as
 * configuration.aramMapMutator (checked in the client's log, 2026-12-03):
 * - the entry with no gameMutator ("NONE", the client's default) is the random
 *   map: the server picks the look;
 * - MapSkin_HA_Crepe is the plain Howling Abyss (its Turkish name in the data
 *   is "Random map" too, so it's named after the map here);
 * - the others are named looks (16.23: MapSkin_Map12_Bloom = Koeshin's Pass,
 *   MapSkin_HA_Bilgewater = Butcher's Bridge).
 */
function useAramMapChoices(plainName: string): { id: string; name: string }[] {
  const { data } = useLcuQuery<{ id: number; gameMode: string; gameMutator?: string; name: string }[]>("/lol-maps/v2/maps");
  return useMemo(() => {
    const aram = (data ?? []).filter((m) => m.id === 12 && m.gameMode === "ARAM");
    const random = aram.find((m) => !m.gameMutator);
    const skins = aram.filter((m) => m.gameMutator?.startsWith("MapSkin_"));
    if (!random || skins.length === 0) return [];
    // A look named like the random entry has no name of its own: the plain map.
    const named = (m: (typeof skins)[number]) => !!m.name && m.name !== random.name;
    return [
      ...skins.filter((m) => !named(m)).map((m) => ({ id: m.gameMutator!, name: plainName })),
      ...skins.filter(named).map((m) => ({ id: m.gameMutator!, name: m.name })),
      { id: "NONE", name: random.name || t("Random map") },
    ];
  }, [data, plainName]);
}

// Outside the form: a component made during render is a new type every time,
// so React would rebuild its input on each keystroke and the cursor would leave it.
/**
 * The client keeps only the first 30 characters of a custom lobby's name, which cut mode names
 * like "Sihirdar Vadisi Özel Sıralı Seçim" mid-word. Long default names drop the leading map
 * name (shown elsewhere anyway) and are cut at a word boundary.
 */
export function shortLobbyName(name: string, max = 30): string {
  const n = name.trim();
  if (n.length <= max) return n;
  const withoutMap = n.replace(new RegExp(`^(${t("Summoner's Rift")}|${t("Howling Abyss")}|Summoner's Rift|Howling Abyss)\\s+`, "i"), "");
  if (withoutMap.length <= max) return withoutMap;
  const cut = withoutMap.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > 12 ? cut.slice(0, space) : cut).trim();
}

function Field({ label, children, asLabel = true }: { label: string; children: ReactNode; asLabel?: boolean }) {
  const Tag = asLabel ? "label" : "div";
  return (
    <Tag className="block">
      <span className="mb-1.5 block text-[15px] font-bold text-gold-1">{label}</span>
      {children}
    </Tag>
  );
}

function Diamond({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-2.5 text-[14px] text-grey-1 hover:text-gold-1">
      <span className={`h-3 w-3 rotate-45 border ${on ? "border-gold-2 bg-gold-2 shadow-[inset_0_0_0_2px_rgb(var(--hex-black))]" : "border-gold-2"}`} />
      {label}
    </button>
  );
}

/**
 * Create Custom's state and its create call. Held by the game select screen, whose footer
 * (Confirm and save) acts on it; the form below only shows it.
 */
export function useCustomGame() {
  const modes = useModeOptions();
  // The Practice Tool has its own card under Training, as in the client.
  const options = useMemo(() => modes.options.filter((o) => o.gameMode !== "PRACTICETOOL"), [modes.options]);
  const aramChoices = useAramMapChoices(t("Howling Abyss"));
  // Kept for this session, so the same setup is ready again after the game ends.
  const { custom, setCustom } = useLobbySetup();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const mapIds = useMemo(() => [...new Set(options.map((o) => o.mapId))], [options]);
  /** Map, game type and ARAM look a setup comes to with what the client offers today. */
  const resolve = (s: CustomGameSetup) => {
    const map = s.mapId !== null && mapIds.includes(s.mapId) ? s.mapId : (mapIds[0] ?? null);
    const forMap = options.filter((o) => o.mapId === map);
    const mode = forMap.find((o) => o.key === s.modeKey) ?? forMap[0];
    // Map choice on Howling Abyss (ARAM modes), when the client has other looks.
    const showAramMap = mode?.mapId === 12 && aramChoices.length > 1;
    const aramMap = aramChoices.some((c) => c.id === s.aramMap) ? s.aramMap : "NONE";
    return { map, forMap, mode, showAramMap, aramMap };
  };
  const resolved = resolve(custom);

  async function create(setup: CustomGameSetup = custom) {
    const r = resolve(setup);
    const m = r.mode;
    if (!m) return;
    setBusy(true);
    try {
      const body = {
        queueId: m.queueId,
        isCustom: true,
        customGameLobby: {
          lobbyName: setup.name.trim() || shortLobbyName(m.label),
          lobbyPassword: setup.password,
          configuration: {
            gameMode: m.gameMode,
            mapId: m.mapId,
            mutators: { id: m.gameTypeId },
            spectatorPolicy: setup.spectators,
            teamSize: Math.min(setup.teamSize, m.teamSize),
            spectatorDelayEnabled: setup.spectatorDelay,
            hidePublicly: setup.hidden,
            ...(r.showAramMap ? { aramMapMutator: r.aramMap } : {}),
          },
        },
      };
      await lcu.post("/lol-lobby/v2/lobby", body);
      useLobbySetup.getState().setLastLobby({ label: setup.name.trim() || m.label, body });
      notify.success(t("Custom game created"), m.label);
      // Stay busy until the lobby replaces this screen (the client takes a moment to report
      // it), so the screen doesn't come back to life in between; a fallback ends it.
      window.setTimeout(() => setBusy(false), LOBBY_WAIT_MS);
    } catch (e) {
      notify.error(t("Could not create the custom game"), errorMessage(e));
      setBusy(false);
    }
  }

  return { ...resolved, mapIds, aramChoices, policies: modes.policies, loading: modes.loading, custom, setCustom, busy, saving, setSaving, create };
}

/**
 * The client's Create Custom screen: the maps as game type cards over a line, then name, team
 * size, password and "hide" on the left, game type (and the ARAM map) and the spectator options
 * on the right. Confirm and save are the game select footer's.
 */
export function CustomGameForm({ game, upper }: { game: ReturnType<typeof useCustomGame>; upper: boolean }) {
  const maps = useMaps();
  const { map, forMap, mode, showAramMap, aramMap, mapIds, aramChoices, policies, loading, custom, setCustom } = game;
  const { name, password, teamSize, spectators, spectatorDelay, hidden } = custom;

  if (loading)
    return (
      <div className="flex h-60 items-center justify-center">
        <Spinner />
      </div>
    );
  return (
    <div className="flex flex-col px-[17px]">
      <div className="flex justify-center gap-[90px]">
        {mapIds.map((id) => {
          const info = maps.get(id);
          return (
            <GameTypeCard
              key={id}
              list={[]}
              active={id === map}
              selected={undefined}
              map={undefined}
              icons={info ? { id, gameMode: info.gameMode ?? "", name: info.name, assets: info.assets } : undefined}
              compact={false}
              upper={upper}
              title={info?.name ?? t("Map {id}", { id })}
              label={() => ""}
              lower={false}
              onPick={() => setCustom({ mapId: id, modeKey: null })}
              onQueue={() => undefined}
            />
          );
        })}
      </div>
      <hr className="m-0 border-0 border-t border-[hsla(40,50%,88%,.35)]" />
      <div className="grid grid-cols-2 gap-x-16 px-[24px] pt-[22px]">
        <div className="flex flex-col gap-5">
          <Field label={t("Name")}>
            <input className="lol-input w-full max-w-[323px] border-gold-4" maxLength={40} placeholder={mode?.label} value={name} onChange={(e) => setCustom({ name: e.target.value })} />
          </Field>
          <Field label={t("Team Size")} asLabel={false}>
            <Select
              size="md"
              className="w-full max-w-[323px]"
              aria-label={t("Team Size")}
              value={String(Math.min(teamSize, mode?.teamSize ?? 5))}
              onChange={(v) => setCustom({ teamSize: Number(v) })}
              options={Array.from({ length: mode?.teamSize ?? 5 }, (_, i) => i + 1).map((n) => ({
                value: String(n),
                label: String(n),
              }))}
            />
          </Field>
          <Field label={t("Password (optional)")}>
            <input className="lol-input w-full max-w-[323px] border-gold-4" maxLength={40} value={password} onChange={(e) => setCustom({ password: e.target.value })} />
          </Field>
          <Checkbox checked={hidden} onChange={(v) => setCustom({ hidden: v })} label={t("Hide from the open lobby list")} />
        </div>
        <div className="flex flex-col gap-5">
          {/* Game type, and next to it the map choice for ARAM, like the client. */}
          <div className="grid grid-cols-2 gap-[12px]">
            <div className={showAramMap ? "" : "col-span-2"}>
              <Field label={t("Game type")} asLabel={false}>
                <Select
                  size="md"
                  className="w-full"
                  aria-label={t("Game type")}
                  value={mode?.key ?? ""}
                  onChange={(v) => setCustom({ modeKey: v })}
                  options={forMap.map((o) => ({ value: o.key, label: o.label }))}
                />
              </Field>
            </div>
            {showAramMap && (
              <Field label={t("Map selection")} asLabel={false}>
                <Select
                  size="md"
                  className="w-full"
                  aria-label={t("Map selection")}
                  value={aramMap}
                  onChange={(v) => setCustom({ aramMap: v })}
                  options={aramChoices.map((c) => ({ value: c.id, label: c.name }))}
                />
              </Field>
            )}
          </div>
          <div>
            <span className="mb-2.5 block text-[15px] font-bold text-gold-1">{t("Allow spectators")}</span>
            <div className="grid max-w-[420px] grid-cols-2 gap-x-8 gap-y-3">
              {[...policies].sort((x, y) => Object.keys(SPECTATORS).indexOf(x) - Object.keys(SPECTATORS).indexOf(y)).map((p) => (
                <Diamond key={p} on={spectators === p} label={SPECTATORS[p] ? t(SPECTATORS[p]!) : p} onClick={() => setCustom({ spectators: p })} />
              ))}
            </div>
          </div>
          <div>
            <span className="mb-2.5 block text-[15px] font-bold text-gold-1">{t("Spectator delay")}</span>
            <div className="grid max-w-[420px] grid-cols-2 gap-x-8">
              <Diamond on={spectatorDelay} label={t("Add delay")} onClick={() => setCustom({ spectatorDelay: true })} />
              <Diamond on={!spectatorDelay} label={t("No delay")} onClick={() => setCustom({ spectatorDelay: false })} />
            </div>
          </div>
        </div>
      </div>
      <SaveSetupDialog
        open={game.saving}
        initial={name.trim() || mode?.label || ""}
        onClose={() => game.setSaving(false)}
        setup={custom}
        mode={mode}
        aramMap={showAramMap ? aramMap : undefined}
      />
    </div>
  );
}

function SaveSetupDialog({
  open,
  initial,
  setup,
  mode,
  aramMap,
  onClose,
}: {
  open: boolean;
  initial: string;
  setup: CustomGameSetup;
  mode?: ModeOption;
  aramMap?: string;
  onClose: () => void;
}) {
  const { lobbies, save } = useSavedLobbies();
  const [name, setName] = useState(initial);
  const [shownFor, setShownFor] = useState(false);
  if (open && !shownFor) {
    setShownFor(true);
    setName(initial);
  }
  if (!open && shownFor) setShownFor(false);
  const clean = name.trim();
  const replaces = lobbies.some((l) => l.presetName.toLowerCase() === clean.toLowerCase());
  const done = () => {
    if (!clean || !mode) return;
    save({
      kind: "custom",
      presetName: clean,
      lobbyName: setup.name.trim() || shortLobbyName(clean),
      password: setup.password,
      mapId: mode.mapId,
      gameMode: mode.gameMode,
      queueId: mode.queueId,
      mutatorId: mode.gameTypeId,
      mutatorName: mode.label,
      teamSize: Math.min(setup.teamSize, mode.teamSize),
      spectatorPolicy: setup.spectators,
      spectatorDelayEnabled: setup.spectatorDelay,
      hidePublicly: setup.hidden,
      ...(aramMap && aramMap !== "NONE" ? { aramMapMutator: aramMap } : {}),
      bots: [],
    });
    notify.success(t("Lobby saved"), clean);
    onClose();
  };
  return (
    <ConfirmDialog open={open} title={t("Save lobby")} confirmLabel={t("Save")} confirmDisabled={!clean || !mode} onCancel={onClose} onConfirm={done}>
      <input className="lol-input" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Preset name")} autoFocus onKeyDown={(e) => e.key === "Enter" && clean && done()} />
      <p className="mt-2 text-[11px] text-grey-faint">
        {replaces ? t("A saved lobby with this name will be replaced.") : t("Saved to the Saved lobbies tab for one-click creation.")}
      </p>
    </ConfirmDialog>
  );
}

interface AvailableBot {
  id: number;
  active: boolean;
  botDifficulties: string[];
}

interface BotOption extends AvailableBot {
  name: string;
}

function TeamColumn({
  team,
  members,
  size,
  names,
  isLeader,
  localSummonerId,
  showPositionSelector,
  availableBots,
  lobbyBotChampions,
  offRole,
  menu,
  joining,
  onJoin,
}: {
  /** Bots (uuid) in a position the game doesn't recommend for their champion. */
  offRole: Set<string>;
  menu: MemberMenu;
  /** The team being joined, if any. */
  joining: string | null;
  onJoin: () => void;
  team: "100" | "200";
  lobbyBotChampions: Set<number>;
  members: LobbyMember[];
  size: number;
  names: (m: LobbyMember) => string | undefined;
  isLeader: boolean;
  localSummonerId: number;
  showPositionSelector: boolean;
  availableBots: BotOption[];
}) {
  const champions = useChampions();
  const reduceMotion = useReduceMotion();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const empty = Math.max(0, size - members.length);
  const takenPositions = useMemo(
    () => new Set(members.map((m) => m.botPosition).filter((p): p is string => !!p)),
    [members],
  );
  const botById = useMemo(() => new Map(availableBots.map((b) => [b.id, b])), [availableBots]);
  const botChampOptions = useMemo(
    () => availableBots.map((b) => ({ value: String(b.id), label: b.name })),
    [availableBots],
  );

  async function remove(m: LobbyMember) {
    if (!m.botUuid) return;
    setBusyKey(m.botUuid);
    try {
      await lcu.del(`/lol-lobby/v1/lobby/custom/bots/bot/${m.botUuid}/${team}`);
    } catch (e) {
      notify.error(t("Could not remove the bot"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function updateBot(
    m: LobbyMember,
    patch: { championId?: number; position?: string; difficulty?: string },
  ) {
    if (!m.botUuid) return;
    const nextChampId = patch.championId ?? m.botChampionId ?? 0;
    if (!nextChampId) return;
    const nextPos = patch.position ?? m.botPosition ?? "MIDDLE";
    const supportedDiffs = botById.get(nextChampId)?.botDifficulties ?? [];
    const desiredDiff = patch.difficulty ?? m.botDifficulty ?? "";
    const nextDiff =
      supportedDiffs.length === 0
        ? desiredDiff || "MEDIUM"
        : supportedDiffs.includes(desiredDiff)
          ? desiredDiff
          : (supportedDiffs[supportedDiffs.length - 1] ?? "MEDIUM");

    if (
      nextChampId === (m.botChampionId ?? 0) &&
      nextPos === (m.botPosition ?? "MIDDLE") &&
      nextDiff === (m.botDifficulty ?? "")
    ) {
      return;
    }

    setBusyKey(m.botUuid);
    try {
      await lcu.del(`/lol-lobby/v1/lobby/custom/bots/bot/${m.botUuid}/${team}`);
      await lcu.post("/lol-lobby/v1/lobby/custom/bots", {
        championId: nextChampId,
        botDifficulty: nextDiff,
        teamId: team,
        position: nextPos,
        botUuid: crypto.randomUUID(),
      });
    } catch (e) {
      notify.error(t("Could not update bot"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function setMyPosition(m: LobbyMember, pos: string) {
    setBusyKey(`pos-${m.summonerId}`);
    try {
      const prevSecond = m.secondPositionPreference;
      const secondPreference =
        pos === "FILL"
          ? "UNSELECTED"
          : prevSecond && prevSecond !== "UNSELECTED" && prevSecond !== pos
            ? prevSecond
            : "FILL";
      await lcu.put("/lol-lobby/v2/lobby/members/localMember/position-preferences", {
        firstPreference: pos,
        secondPreference,
      });
    } catch (e) {
      notify.error(t("Could not change your positions"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function promoteMember(m: LobbyMember) {
    setBusyKey(`member-${m.summonerId}`);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${m.summonerId}/promote`);
    } catch (e) {
      notify.error(t("Could not transfer leadership"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function kickMember(m: LobbyMember) {
    setBusyKey(`member-${m.summonerId}`);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${m.summonerId}/kick`);
    } catch (e) {
      notify.error(t("Could not remove player"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleInvitePerm(m: LobbyMember) {
    setBusyKey(`member-${m.summonerId}`);
    const action = m.allowedInviteOthers ? "revoke-invite" : "grant-invite";
    try {
      await lcu.post(`/lol-lobby/v2/lobby/members/${m.summonerId}/${action}`);
    } catch (e) {
      notify.error(t("Could not update invite permission"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  async function addBot() {
    const free = availableBots.filter((b) => !lobbyBotChampions.has(b.id));
    const pool = free.length ? free : availableBots;
    const bot = pool[Math.floor(Math.random() * pool.length)];
    if (!bot) return;
    const diffs = bot.botDifficulties ?? [];
    setBusyKey("add");
    try {
      await lcu.post("/lol-lobby/v1/lobby/custom/bots", {
        championId: bot.id,
        botDifficulty: diffs.includes("MEDIUM") ? "MEDIUM" : (diffs[diffs.length - 1] ?? "MEDIUM"),
        teamId: team,
        position: BOT_POSITIONS.find((p) => !takenPositions.has(p)) ?? "MIDDLE",
        botUuid: crypto.randomUUID(),
      });
    } catch (e) {
      notify.error(t("Could not add the bot"), errorMessage(e));
    } finally {
      setBusyKey(null);
    }
  }

  const mine = members.some((m) => !m.isBot && m.summonerId === localSummonerId);
  return (
    // The client's team column: "TEAM 1" over a row per place, each 52px with a line under it.
    <div className="flex min-w-0 flex-col">
      <div className="mb-[6px] flex h-[24px] items-center pl-[22px] font-display text-[16px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">
        {team === "100" ? t("Team 1") : t("Team 2")}
      </div>
      {members.map((m) => {
        const botDiffs = m.botChampionId ? (botById.get(m.botChampionId)?.botDifficulties ?? []) : [];
        const activeDiff = m.botDifficulty ?? "";
        const champOptions =
          m.botChampionId && !botById.has(m.botChampionId)
            ? [{ value: String(m.botChampionId), label: champions?.get(m.botChampionId)?.name ?? String(m.botChampionId) }, ...botChampOptions]
            : botChampOptions;
        const isLocalHuman = !m.isBot && m.summonerId === localSummonerId;
        const firstPos = MY_CUSTOM_POSITIONS.includes(m.firstPositionPreference) ? m.firstPositionPreference : "";
        return (
          <motion.div
            key={m.botUuid ?? m.summonerId}
            layout={reduceMotion ? false : "position"}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.25, ease: EASE, layout: { duration: 0.3, ease: EASE } }}
            onContextMenu={(e) => menu.open(e, m)}
            className="group relative flex h-[52px] shrink-0 items-center gap-[10px] border-b border-[#3c3c41]/80 px-[22px]"
          >
            {m.isBot ? (
              <ChampionIcon id={m.botChampionId ?? 0} size={36} />
            ) : (
              <>
                <MemberTarget member={m} />
                <span className="w-[24px] shrink-0 text-right text-[16px] tabular-nums text-[#a09b8c]">{m.summonerLevel}</span>
                <GameImage src={profileIconUrl(m.summonerIconId)} alt="" className="h-[36px] w-[36px] shrink-0 rounded-full border border-gold-4 bg-hex-black" />
              </>
            )}
            {m.isBot && isLeader ? (
              <>
                {champOptions.length > 0 ? (
                  <Select size="xs" className="min-w-[110px] flex-1" disabled={busyKey !== null} value={String(m.botChampionId ?? "")} onChange={(v) => void updateBot(m, { championId: Number(v) })} aria-label={t("Champion")} options={champOptions} />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-[14px] text-gold-1">{champions?.get(m.botChampionId ?? 0)?.name ?? t("Bot player")}</span>
                )}
                <Select
                  size="xs"
                  className="w-[92px] shrink-0"
                  disabled={busyKey !== null}
                  value={m.botPosition && BOT_POSITIONS.includes(m.botPosition) ? m.botPosition : "MIDDLE"}
                  onChange={(v) => void updateBot(m, { position: v })}
                  aria-label={t("Position")}
                  options={BOT_POSITIONS.map((p) => ({ value: p, label: POSITION_LABEL[p] ? t(POSITION_LABEL[p]!) : p }))}
                />
                {botDiffs.length > 1 && (
                  <Select
                    size="xs"
                    className="w-[104px] shrink-0"
                    disabled={busyKey !== null}
                    value={botDiffs.includes(activeDiff) ? activeDiff : botDiffs[botDiffs.length - 1]!}
                    onChange={(v) => void updateBot(m, { difficulty: v })}
                    aria-label={t("Difficulty")}
                    options={botDiffs.map((d) => ({ value: d, label: DIFFICULTY[d] ? t(DIFFICULTY[d]!) : d }))}
                  />
                )}
                {/* The mark's place is kept on every row, so the boxes line up. */}
                <span className="flex h-6 w-4 shrink-0 items-center justify-center text-gold-3">
                  {m.botUuid && offRole.has(m.botUuid) && (
                    <span role="img" aria-label={t("Not a recommended position for this champion")} title={t("Not a recommended position for this champion")}>
                      <TriangleAlert size={14} />
                    </span>
                  )}
                </span>
                <button type="button" className="flex h-6 w-6 shrink-0 items-center justify-center text-grey-2 transition-colors hover:text-loss" disabled={busyKey !== null} onClick={() => void remove(m)} aria-label={t("Remove bot")} title={t("Remove bot")}>
                  {busyKey === m.botUuid ? <Spinner size={12} /> : <Trash2 size={14} />}
                </button>
              </>
            ) : (
              <>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[6px]">
                    {m.isLeader && <Crown size={14} className="shrink-0 fill-current text-gold-2" aria-label={t("Party leader")} />}
                    <span className={`truncate text-[16px] ${isLocalHuman ? "text-gold-1" : "text-gold-1"}`}>
                      {m.isBot ? (champions?.get(m.botChampionId ?? 0)?.name ?? t("Bot player")) : (names(m) ?? "…")}
                    </span>
                  </div>
                  {m.isBot && (
                    <div className="text-[12px] text-[#a09b8c]">
                      {t("Bot · {difficulty}", { difficulty: m.botDifficulty && DIFFICULTY[m.botDifficulty] ? t(DIFFICULTY[m.botDifficulty]!) : (m.botDifficulty ?? "") })}
                    </div>
                  )}
                </div>
                {isLocalHuman && showPositionSelector && (
                  <Select
                    size="xs"
                    className="w-[112px] shrink-0"
                    disabled={busyKey !== null}
                    value={firstPos}
                    placeholder={t("Choose a position")}
                    onChange={(p) => void setMyPosition(m, p)}
                    aria-label={t("Position")}
                    options={MY_CUSTOM_POSITIONS.map((p) => ({ value: p, label: POSITION_LABEL[p] ? t(POSITION_LABEL[p]!) : p }))}
                  />
                )}
                {!m.isBot && !isLocalHuman && isLeader && (
                  <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                    <button type="button" disabled={busyKey !== null} onClick={() => void toggleInvitePerm(m)} title={m.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")} aria-label={m.allowedInviteOthers ? t("Revoke invite permission") : t("Grant invite permission")} aria-pressed={m.allowedInviteOthers} className={`p-1 transition-colors disabled:opacity-40 ${m.allowedInviteOthers ? "text-gold-2 hover:text-gold-1" : "text-grey-2 hover:text-gold-1"}`}>
                      <UserPlus size={14} />
                    </button>
                    <button type="button" disabled={busyKey !== null} onClick={() => void promoteMember(m)} title={t("Transfer leadership")} aria-label={t("Transfer leadership")} className="p-1 text-grey-2 transition-colors hover:text-gold-1 disabled:opacity-40">
                      <Crown size={14} />
                    </button>
                    <button type="button" disabled={busyKey !== null} onClick={() => void kickMember(m)} title={t("Kick player")} aria-label={t("Kick player")} className="p-1 text-grey-2 transition-colors hover:text-loss disabled:opacity-40">
                      {busyKey === `member-${m.summonerId}` ? <Spinner size={12} /> : <UserMinus size={14} />}
                    </button>
                  </div>
                )}
                {!m.isBot && <MemberRankText summonerId={m.summonerId} />}
              </>
            )}
          </motion.div>
        );
      })}
      {Array.from({ length: empty }, (_, i) => (
        <motion.div
          key={`open-${members.length + i}`}
          layout={reduceMotion ? false : "position"}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease: EASE, layout: { duration: 0.3, ease: EASE } }}
          className="flex h-[52px] shrink-0 items-center gap-[10px] border-b border-[#3c3c41]/80 px-[22px]"
        >
          <span className="min-w-0 flex-1 text-[16px] text-[#5b5a56]">{t("Empty")}</span>
          {/* The first open place offers Join (the other team) and Add Bot, as in the client. */}
          {i === 0 && !mine && (
            <button type="button" disabled={joining !== null} onClick={onJoin} className="lol-btn-ghost h-[32px] w-[150px] shrink-0 justify-center text-[13px]">
              {joining === team ? <Spinner size={12} /> : t("Join")}
            </button>
          )}
          {i === 0 && isLeader && availableBots.length > 0 && (
            <button type="button" disabled={busyKey !== null} onClick={() => void addBot()} className="lol-btn-ghost h-[32px] w-[150px] shrink-0 justify-center text-[13px]">
              {busyKey === "add" ? <Spinner size={12} /> : t("Add bot")}
            </button>
          )}
        </motion.div>
      ))}
    </div>
  );
}

/** Over a member's row, under its buttons: hovering it opens the player's card. */
function MemberTarget({ member }: { member: LobbyMember }) {
  const box = useRef<HTMLSpanElement>(null);
  const hover = useMemberHover(member, box);
  return <span ref={box} aria-hidden onMouseEnter={hover.onMouseEnter} onMouseLeave={hover.onMouseLeave} onContextMenu={hover.close} className="absolute inset-y-0 left-0 w-[260px]" />;
}

/** A player's best rank, right-aligned on their row (as the client shows it). */
function MemberRankText({ summonerId }: { summonerId: number }) {
  const { data } = useLcuQuery<{ highestRankedEntry?: { tier?: string; division?: string } | null }>(`/lol-regalia/v2/summoners/${summonerId}/regalia`, { retry: false });
  const e = data?.highestRankedEntry;
  if (!e?.tier || !isRanked(e.tier)) return null;
  return <span className="shrink-0 text-right text-[14px] text-gold-2">{formatRank(e.tier, e.division ?? "")}</span>;
}
/** The custom lobby page as the client lays it out (see the return below), with Hexcore's bot tools and settings. */
export function CustomLobbyTeams({
  lobby,
  names,
  title,
  subtitle,
  mapArt,
  onLeave,
  onRefresh,
  onInvite,
  onChooseMode,
}: {
  lobby: Lobby;
  names: (m: LobbyMember) => string | undefined;
  title: string;
  /** "Summoner's Rift · 5v5 · Draft Pick". */
  subtitle?: ReactNode;
  mapArt: string | null;
  onLeave: () => void;
  onRefresh?: () => Promise<void>;
  onInvite: () => void;
  onChooseMode: () => void;
}) {
  const [starting, setStarting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [clearingBots, setClearingBots] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);

  const champions = useChampions();
  const queueNames = useQueueNames();
  const { data: bots } = useLcuQuery<AvailableBot[]>("/lol-lobby/v2/lobby/custom/available-bots");
  const { data: queues } = useLcuQuery<GameQueue[]>("/lol-game-queues/v1/queues");
  const { custom, setCustom } = useLobbySetup();

  const availableBots = useMemo<BotOption[]>(
    () =>
      (bots ?? [])
        .filter((b) => b.active)
        .map((b) => ({ ...b, name: champions?.get(b.id)?.name ?? String(b.id) }))
        .sort((a, b) => a.name.localeCompare(b.name, localeTag())),
    [bots, champions],
  );

  const team100 = lobby.gameConfig.customTeam100 ?? [];
  const team200 = lobby.gameConfig.customTeam200 ?? [];
  const { data: botLanes } = useLcuQuery<Record<string, { recommendedPositions?: string[] }>>("/lol-perks/v1/recommended-champion-positions", { retry: false, keep: true });
  const botNotes = { "100": botWarnings(team100, botLanes), "200": botWarnings(team200, botLanes) };
  const menu = useMemberMenu(lobby);
  const [joining, setJoining] = useState<string | null>(null);
  /** Moves you to a team, or to the spectators. */
  async function join(where: "100" | "200" | "spectator") {
    setJoining(where);
    try {
      await lcu.post(`/lol-lobby/v2/lobby/team/${{ "100": "TEAM1", "200": "TEAM2", spectator: "SPECTATOR" }[where]}`);
    } catch (e) {
      notify.error(where === "spectator" ? t("Could not join the spectators") : t("Could not change your team"), errorMessage(e));
    } finally {
      setJoining(null);
    }
  }
  const lobbyBotChampions = useMemo(
    () => new Set([...team100, ...team200].filter((m) => m.isBot && m.botChampionId).map((m) => m.botChampionId!)),
    [team100, team200],
  );
  const size = lobby.gameConfig.maxTeamSize ?? 5;
  const isLeader = lobby.localMember.isLeader;
  const showPositionSelector =
    lobby.gameConfig.showPositionSelector ||
    (lobby.gameConfig.mapId === 11 &&
      (lobby.gameConfig.gameMode === "CLASSIC" || lobby.gameConfig.gameMode === "SWIFTPLAY"));

  const [editName, setEditName] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editSpectators, setEditSpectators] = useState("AllAllowed");
  const [editTeamSize, setEditTeamSize] = useState(5);
  const [editDelay, setEditDelay] = useState(true);
  const [editHidden, setEditHidden] = useState(false);

  function openSettingsEditor() {
    if (!settingsOpen) {
      setEditName(lobby.gameConfig.customLobbyName ?? custom.name ?? "");
      setEditPassword(lobby.gameConfig.customLobbyPassword ?? custom.password ?? "");
      setEditSpectators(lobby.gameConfig.customSpectatorPolicy ?? custom.spectators ?? "AllAllowed");
      setEditTeamSize(lobby.gameConfig.maxTeamSize ?? 5);
      setEditDelay(lobby.gameConfig.spectatorDelayEnabled ?? custom.spectatorDelay);
      setEditHidden(lobby.gameConfig.hidePublicly ?? custom.hidden);
    }
    setSettingsOpen(true);
  }

  const allBots = [...team100.filter((m) => m.isBot), ...team200.filter((m) => m.isBot)];
  const emptySlots = Math.max(0, size - team100.length) + Math.max(0, size - team200.length);
  const [fillingMode, setFillingMode] = useState<"random" | "by-lane" | null>(null);

  /**
   * Every empty slot of both teams gets a bot: either a random champion or one matched to that
   * slot's lane, avoiding duplicates already in the lobby, at medium difficulty.
   * Paces requests slightly and runs a verification pass so LCU never leaves a slot empty.
   */
  async function fillWithBots(mode: "random" | "by-lane") {
    if (fillingMode !== null || !availableBots.length) return;
    setFillingMode(mode);
    try {
      for (let pass = 0; pass < 2; pass++) {
        const curLobby = pass === 0 ? lobby : await lcu.get<Lobby>("/lol-lobby/v2/lobby").catch(() => null);
        if (!curLobby) break;

        const curTeam100 = curLobby.gameConfig.customTeam100 ?? [];
        const curTeam200 = curLobby.gameConfig.customTeam200 ?? [];
        const curSize = curLobby.gameConfig.maxTeamSize ?? size;
        const taken = new Set(
          [...curTeam100, ...curTeam200].filter((m) => m.isBot && m.botChampionId).map((m) => m.botChampionId!),
        );

        const slots: { teamId: "100" | "200"; position: string }[] = [];
        for (const [teamId, members] of [["100", curTeam100], ["200", curTeam200]] as const) {
          const lanes = new Set(
            members.map((m) => (m.isBot ? m.botPosition : m.firstPositionPreference)).filter((p): p is string => !!p),
          );
          for (let i = members.length; i < curSize; i++) {
            const lane = BOT_POSITIONS.find((p) => !lanes.has(p)) ?? "MIDDLE";
            lanes.add(lane);
            slots.push({ teamId, position: lane });
          }
        }
        if (slots.length === 0) break;

        const assignments =
          mode === "by-lane"
            ? planBotsByLane(
                slots.map((s) => s.position),
                availableBots.map((b) => {
                  const c = champions?.get(b.id);
                  return { ...b, alias: c?.alias, roles: c?.roles };
                }),
                taken,
              ).map((p, i) => ({ teamId: slots[i]!.teamId, position: p.position, bot: p.bot }))
            : slots.map((s) => {
                const free = availableBots.filter((b) => !taken.has(b.id));
                const bot = (free.length ? free : availableBots)[Math.floor(Math.random() * (free.length || availableBots.length))]!;
                taken.add(bot.id);
                return { teamId: s.teamId, position: s.position, bot };
              });

        for (let i = 0; i < assignments.length; i++) {
          if (i > 0) await sleep(60);
          const { teamId, position, bot } = assignments[i]!;
          const diffs = bot.botDifficulties ?? [];
          await lcu.post("/lol-lobby/v1/lobby/custom/bots", {
            championId: bot.id,
            botDifficulty: diffs.includes("MEDIUM") ? "MEDIUM" : (diffs[diffs.length - 1] ?? "MEDIUM"),
            teamId,
            position,
            botUuid: crypto.randomUUID(),
          });
        }

        await sleep(250);
      }
      await onRefresh?.();
    } catch (e) {
      notify.error(t("Could not add the bot"), errorMessage(e));
    } finally {
      setFillingMode(null);
    }
  }

  async function clearAllBots() {
    if (!allBots.length || clearingBots) return;
    setClearingBots(true);
    try {
      for (let pass = 0; pass < 2; pass++) {
        const curLobby = await lcu.get<Lobby>("/lol-lobby/v2/lobby").catch(() => lobby);
        const targets = [
          ...(curLobby.gameConfig.customTeam100 ?? [])
            .filter((m) => m.isBot && m.botUuid)
            .map((m) => ({ uuid: m.botUuid!, team: "100" })),
          ...(curLobby.gameConfig.customTeam200 ?? [])
            .filter((m) => m.isBot && m.botUuid)
            .map((m) => ({ uuid: m.botUuid!, team: "200" })),
        ];
        if (targets.length === 0) break;
        for (let i = 0; i < targets.length; i++) {
          if (i > 0) await sleep(50);
          const { uuid, team } = targets[i]!;
          await lcu.del(`/lol-lobby/v1/lobby/custom/bots/bot/${uuid}/${team}`);
        }
        await sleep(200);
      }
      await onRefresh?.();
    } catch (e) {
      notify.error(t("Could not remove the bot"), errorMessage(e));
    } finally {
      setClearingBots(false);
    }
  }

  async function applySettings() {
    setSavingSettings(true);
    const trimmedName = (editName.trim() || lobby.gameConfig.customLobbyName || t("Custom Game")).slice(0, 30);
    const botSnapshot = [
      ...team100
        .filter((m) => m.isBot && m.botChampionId)
        .slice(0, editTeamSize)
        .map((m) => ({
          championId: m.botChampionId!,
          botDifficulty: m.botDifficulty ?? "MEDIUM",
          teamId: "100",
          position: m.botPosition ?? "MIDDLE",
        })),
      ...team200
        .filter((m) => m.isBot && m.botChampionId)
        .slice(0, editTeamSize)
        .map((m) => ({
          championId: m.botChampionId!,
          botDifficulty: m.botDifficulty ?? "MEDIUM",
          teamId: "200",
          position: m.botPosition ?? "MIDDLE",
        })),
    ];
    const myFirstPos = lobby.localMember.firstPositionPreference;
    const mySecondPos = lobby.localMember.secondPositionPreference;

    setCustom({
      name: trimmedName,
      password: editPassword,
      spectators: editSpectators,
      teamSize: editTeamSize,
      spectatorDelay: editDelay,
      hidden: editHidden,
    });

    try {
      const q = (queues ?? []).find((x) => x.id === lobby.gameConfig.queueId);
      const lastBody = useLobbySetup.getState().lastLobby?.body as
        | { customGameLobby?: { configuration?: { mutators?: { id?: number } } } }
        | undefined;
      const mutatorId =
        q?.gameTypeConfig?.id ??
        lastBody?.customGameLobby?.configuration?.mutators?.id ??
        1;

      const body = {
        queueId: lobby.gameConfig.queueId,
        isCustom: true,
        customGameLobby: {
          lobbyName: trimmedName,
          lobbyPassword: editPassword,
          configuration: {
            gameMode: lobby.gameConfig.gameMode,
            mapId: lobby.gameConfig.mapId,
            mutators: { id: mutatorId },
            spectatorPolicy: editSpectators,
            teamSize: editTeamSize,
            spectatorDelayEnabled: editDelay,
            hidePublicly: editHidden,
            ...(lobby.gameConfig.mapId === 12 && custom.aramMap !== "NONE"
              ? { aramMapMutator: custom.aramMap }
              : {}),
          },
        },
      };

      // /lol-lobby/v2/lobby only allows GET/POST/DELETE in LCU; recreate cleanly.
      await lcu.del("/lol-lobby/v2/lobby").catch(() => undefined);
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const stillThere = await lcu.get("/lol-lobby/v2/lobby").catch(() => null);
        if (!stillThere) break;
      }

      await lcu.post("/lol-lobby/v2/lobby", body);
      useLobbySetup.getState().setLastLobby({ label: trimmedName, body });

      if (botSnapshot.length > 0 || (myFirstPos && myFirstPos !== "UNSELECTED")) {
        await new Promise((r) => setTimeout(r, 250));
        if (myFirstPos && myFirstPos !== "UNSELECTED") {
          await lcu
            .put("/lol-lobby/v2/lobby/members/localMember/position-preferences", {
              firstPreference: myFirstPos,
              secondPreference: mySecondPos && mySecondPos !== "UNSELECTED" ? mySecondPos : "FILL",
            })
            .catch(() => undefined);
        }
        for (const b of botSnapshot) {
          await lcu
            .post("/lol-lobby/v1/lobby/custom/bots", {
              ...b,
              botUuid: crypto.randomUUID(),
            })
            .catch(() => undefined);
        }
      }

      notify.success(t("Lobby settings updated"), trimmedName);
      setSettingsOpen(false);
    } catch (e) {
      notify.error(t("Could not update lobby settings"), errorMessage(e));
    } finally {
      setSavingSettings(false);
    }
  }

  async function start() {
    setStarting(true);
    try {
      await lcu.post("/lol-lobby/v1/lobby/custom/start-champ-select");
    } catch (e) {
      notify.error(t("Could not start the game"), (e instanceof LcuError && customStartError(e.body, team100.length + team200.length)) || errorMessage(e));
    } finally {
      setStarting(false);
    }
  }

  // The lobby's own owner shows up as an accepted invitation; the client leaves them out.
  const pending = lobby.invitations.filter((i) => (i.state === "Pending" || i.state === "Accepted") && i.toSummonerId !== lobby.localMember.summonerId);
  // The client often sends invitations without the name: it is looked up by summoner id.
  const inviteeNames = useSummoners(pending.map((i) => i.toSummonerId ?? 0));
  const spectators = lobby.gameConfig.customSpectators ?? [];
  const maxSpectators = lobby.gameConfig.maxLobbySpectatorCount ?? 4;
  const watching = spectators.some((s) => s.summonerId === lobby.localMember.summonerId);
  const othersPlay = [...team100, ...team200].some((m) => m.summonerId !== lobby.localMember.summonerId && !m.isBot);
  // The client's reasons for a Spectate button that can't be pressed.
  const cantWatch = watching
    ? t("You are spectating")
    : lobby.gameConfig.customSpectatorPolicy === "NotAllowed"
      ? t("Spectating is off for this game")
      : spectators.length >= maxSpectators
        ? t("All spectator places are taken")
        : !othersPlay
          ? t("You can't spectate a custom game without players")
          : "";
  // Over Start Game: why it can't be pressed, then what the client only warns about.
  const nameById = (id: number) => names(lobby.members.find((m) => m.summonerId === id) ?? ({ summonerId: id } as LobbyMember));
  const notes: LobbyNote[] = [];
  const held = lobby.canStartActivity ? [] : trimRestrictions(lobby.restrictions).map((r) => restrictionText(r, nameById, lobby.localMember.summonerId));
  if (held.length) notes.push({ key: "why", icon: "warn", title: held[0]!, text: held.length > 1 ? held.slice(1).join("\n") : undefined });
  if (botNotes["100"].duplicates || botNotes["200"].duplicates) notes.push({ key: "twins", icon: "warn", title: t("Same bot twice on a team"), text: t("The game may not start with the same bot champion twice on one team.") });
  const roundBtn =
    "flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-gold-4 bg-hex-black/80 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1 disabled:opacity-40";

  return (
    // The client's custom lobby, full page: title top left, Invite top right, the two teams,
    // then the invited list and the spectators, the chat bottom left and Start Game in the footer.
    <div className="relative h-full min-h-[600px]">
      <div className="absolute left-0 top-[14px] flex items-start">
        <button
          type="button"
          onClick={onChooseMode}
          disabled={!isLeader || starting}
          title={t("Choose another mode")}
          aria-label={t("Choose another mode")}
          className="group relative mt-[6px] flex h-[50px] w-[60px] items-center justify-center disabled:pointer-events-none disabled:opacity-35"
        >
          <span aria-hidden className="absolute h-[32px] w-[32px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/button-back-arrow.png)` }} />
          <span aria-hidden className="absolute h-[32px] w-[32px] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ backgroundImage: `url(${PARTIES}/button-back-arrow-over.png)` }} />
        </button>
        <span className="mt-[16px] h-[30px] border-l border-gold-5/60" />
        {mapArt && <img src={mapArt} alt="" draggable={false} className="ml-[20px] mt-[10px] h-[40px] w-[40px] object-contain" />}
        <div className="ml-[12px] min-w-0">
          <div className="truncate font-display text-[26px] font-bold leading-[34px] tracking-[0.025em] text-gold-1">{title}</div>
          {subtitle && <div className="mt-[2px] flex items-center gap-[8px] text-[13px] tracking-[0.05em] text-[#a09b8c]">{subtitle}</div>}
        </div>
      </div>

      {/* Top right: Invite, then Hexcore's tools as round buttons, and the save. */}
      <div className="absolute right-[36px] top-[22px] flex items-center gap-[10px]">
        {isLeader && availableBots.length > 0 && emptySlots > 0 && (
          <>
            <button type="button" disabled={fillingMode !== null || clearingBots} onClick={() => void fillWithBots("random")} className={roundBtn} title={t("Fill with bots ({n})", { n: emptySlots })} aria-label={t("Fill with bots ({n})", { n: emptySlots })}>
              {fillingMode === "random" ? <Spinner size={12} /> : <Bot size={15} />}
            </button>
            <button type="button" disabled={fillingMode !== null || clearingBots} onClick={() => void fillWithBots("by-lane")} className={roundBtn} title={t("Fill by lane ({n})", { n: emptySlots })} aria-label={t("Fill by lane ({n})", { n: emptySlots })}>
              {fillingMode === "by-lane" ? <Spinner size={12} /> : <Compass size={15} />}
            </button>
          </>
        )}
        {isLeader && allBots.length > 0 && (
          <button type="button" disabled={clearingBots || fillingMode !== null} onClick={() => void clearAllBots()} className={`${roundBtn} hover:!border-loss hover:!text-loss`} title={t("Clear bots ({n})", { n: allBots.length })} aria-label={t("Clear bots ({n})", { n: allBots.length })}>
            {clearingBots ? <Spinner size={12} /> : <Trash2 size={14} />}
          </button>
        )}
        {isLeader && (
          <button type="button" onClick={openSettingsEditor} className={roundBtn} title={t("Lobby settings")} aria-label={t("Lobby settings")}>
            <SlidersHorizontal size={14} />
          </button>
        )}
        <button type="button" onClick={() => setSaveDialogOpen(true)} className={roundBtn} title={t("Save this lobby configuration, position, and bots as a reusable preset")} aria-label={t("Save lobby")}>
          <Bookmark size={14} />
        </button>
        <button type="button" onClick={onInvite} disabled={!lobby.localMember.allowedInviteOthers} className="lol-btn ml-[6px] h-[38px] w-[180px] justify-center text-[14px]">
          {t("Invite")}
        </button>
      </div>

      <SaveActiveLobbyDialog open={saveDialogOpen} lobby={lobby} queues={queues} queueNames={queueNames} fallbackCustom={custom} onClose={() => setSaveDialogOpen(false)} />

      {/* The two teams side by side. */}
      <div className="absolute inset-x-[36px] top-[86px] grid grid-cols-2 gap-[20px]">
        <TeamColumn team="100" members={team100} size={size} names={names} isLeader={isLeader} localSummonerId={lobby.localMember.summonerId} showPositionSelector={showPositionSelector} availableBots={availableBots} lobbyBotChampions={lobbyBotChampions} offRole={botNotes["100"].offRole} menu={menu} joining={joining} onJoin={() => void join("100")} />
        <TeamColumn team="200" members={team200} size={size} names={names} isLeader={isLeader} localSummonerId={lobby.localMember.summonerId} showPositionSelector={showPositionSelector} availableBots={availableBots} lobbyBotChampions={lobbyBotChampions} offRole={botNotes["200"].offRole} menu={menu} joining={joining} onJoin={() => void join("200")} />
      </div>
      {menu.node}

      {/* Under the teams: who was invited (middle) and the spectators (right). */}
      <div className="absolute bottom-[84px] left-[366px] flex w-[318px] flex-col border border-[#1e2328] bg-hex-black/75" style={{ height: 136 }}>
        <div className="flex h-[32px] shrink-0 items-center justify-center border-b border-[#1e2328] text-[13px] font-bold text-gold-1">{t("Invited ({n})", { n: pending.length })}</div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {pending.map((i) => (
            <div key={i.invitationId ?? i.toSummonerId} className="flex h-[30px] items-center gap-[10px] px-[14px] text-[14px] text-gold-1">
              {i.state === "Accepted" ? <Check size={15} className="shrink-0" /> : <Spinner size={12} />}
              <span className="truncate">{i.toSummonerName || inviteeNames.get(i.toSummonerId ?? 0)?.gameName || t("Summoner {id}", { id: i.toSummonerId ?? "?" })}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute bottom-[84px] right-[36px] w-[318px]" style={{ height: 136 }}>
        <div className="flex h-[32px] items-center justify-between">
          <span className="font-display text-[14px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">{t("Spectators ({n}/{max})", { n: spectators.length, max: maxSpectators })}</span>
          <span title={cantWatch || undefined}>
            <button type="button" disabled={!!cantWatch || joining !== null} onClick={() => void join("spectator")} className="lol-btn-ghost h-[30px] w-[120px] justify-center text-[13px] disabled:pointer-events-none disabled:opacity-45">
              {joining === "spectator" ? <Spinner size={12} /> : t("Spectate")}
            </button>
          </span>
        </div>
        <div className="mt-[8px] h-[96px] overflow-y-auto text-[14px] text-[#a09b8c]">
          {spectators.length === 0 ? t("No spectators") : spectators.map((s) => (
                <div key={s.summonerId} onContextMenu={(e) => menu.open(e, s)} className="truncate leading-[22px]">
                  {names(s) ?? "…"}
                </div>
              ))}
        </div>
      </div>

      <LobbyChat lobby={lobby} nameOf={names} />

      {/* In the band between the teams and the boxes under them. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[226px] flex justify-center">
        <LobbyNotes notes={notes} />
      </div>

      {/* The client's arrow footer: X leaves, Start Game starts champion select (leader). */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[18px] flex h-[44px] justify-center [&_button]:pointer-events-auto">
        <ArrowFooter
          label={t("Start game")}
          disabled={!isLeader || !lobby.canStartActivity}
          busy={starting}
          onConfirm={() => void start()}
          onClose={onLeave}
          closeLabel={t("Leave lobby")}
          closeDisabled={starting}
        />
      </div>

      {isLeader && (
        <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} label={t("Lobby settings")} dismissible={!savingSettings} className="w-[560px]">
          <div className="p-6">
            <h2 className="mb-4 font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{t("Lobby settings")}</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-[12px] text-grey-muted">
                <span>{t("Name")}</span>
                <input className="lol-input h-9 px-2.5 text-[13px]" maxLength={40} value={editName} onChange={(e) => setEditName(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1 text-[12px] text-grey-muted">
                <span>{t("Password (optional)")}</span>
                <input className="lol-input h-9 px-2.5 text-[13px]" maxLength={40} value={editPassword} onChange={(e) => setEditPassword(e.target.value)} />
              </label>
              <div className="flex flex-col gap-1 text-[12px] text-grey-muted">
                <span>{t("Allow spectators")}</span>
                <Select size="sm" aria-label={t("Allow spectators")} value={editSpectators} onChange={setEditSpectators} options={Object.entries(SPECTATORS).map(([k, labelKey]) => ({ value: k, label: t(labelKey) }))} />
              </div>
              <div className="flex flex-col gap-1 text-[12px] text-grey-muted">
                <span>{t("Team Size")}</span>
                <Select size="sm" aria-label={t("Team Size")} value={String(editTeamSize)} onChange={(v) => setEditTeamSize(Number(v))} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Checkbox checked={editDelay} onChange={setEditDelay} label={t("Add delay")} />
              <Checkbox checked={editHidden} onChange={setEditHidden} label={t("Hide from the open lobby list")} />
            </div>
            {lobby.members.filter((m) => !m.isBot).length > 1 && <p className="mt-3 text-[12px] text-grey-faint">{t("Note: Applying settings recreates the custom lobby while keeping bots.")}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={savingSettings} onClick={() => setSettingsOpen(false)} className="lol-btn-ghost">
                {t("Cancel")}
              </button>
              <button type="button" disabled={savingSettings} onClick={() => void applySettings()} className="lol-btn">
                {savingSettings ? <Spinner size={12} /> : t("Apply changes")}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Dialog to save the active custom lobby (config, password, local position, and all bots). */
function SaveActiveLobbyDialog({
  open,
  lobby,
  queues,
  queueNames,
  fallbackCustom,
  onClose,
}: {
  open: boolean;
  lobby: Lobby;
  queues: GameQueue[] | undefined;
  queueNames: Map<number, { name: string; description: string }> | null | undefined;
  fallbackCustom: CustomGameSetup;
  onClose: () => void;
}) {
  const { lobbies, save } = useSavedLobbies();
  const defaultName =
    lobby.gameConfig.customLobbyName?.trim() ||
    queueNames?.get(lobby.gameConfig.queueId)?.description ||
    queueName(lobby.gameConfig.queueId, lobby.gameConfig.gameMode);
  const defaultPassword = lobby.gameConfig.customLobbyPassword ?? fallbackCustom.password ?? "";

  const [presetName, setPresetName] = useState(defaultName);
  const [password, setPassword] = useState(defaultPassword);
  const [shown, setShown] = useState(false);

  if (open && !shown) {
    setShown(true);
    setPresetName(defaultName);
    setPassword(defaultPassword);
  }
  if (!open && shown) setShown(false);

  const clean = presetName.trim();
  const replaces = lobbies.some((l) => l.presetName.toLowerCase() === clean.toLowerCase());

  const team100Bots: SavedLobbyBot[] = (lobby.gameConfig.customTeam100 ?? [])
    .filter((m) => m.isBot && m.botChampionId)
    .map((m) => ({
      teamId: "100",
      championId: m.botChampionId!,
      difficulty: m.botDifficulty ?? "MEDIUM",
      position: m.botPosition ?? "MIDDLE",
    }));
  const team200Bots: SavedLobbyBot[] = (lobby.gameConfig.customTeam200 ?? [])
    .filter((m) => m.isBot && m.botChampionId)
    .map((m) => ({
      teamId: "200",
      championId: m.botChampionId!,
      difficulty: m.botDifficulty ?? "MEDIUM",
      position: m.botPosition ?? "MIDDLE",
    }));
  const savedBots = [...team100Bots, ...team200Bots];
  const localPos =
    lobby.localMember.firstPositionPreference && lobby.localMember.firstPositionPreference !== "UNSELECTED"
      ? lobby.localMember.firstPositionPreference
      : undefined;
  const localSecondPos =
    lobby.localMember.secondPositionPreference && lobby.localMember.secondPositionPreference !== "UNSELECTED"
      ? lobby.localMember.secondPositionPreference
      : undefined;

  function confirmSave() {
    if (!clean) return;
    const q = (queues ?? []).find((x) => x.id === lobby.gameConfig.queueId);
    const lastBody = useLobbySetup.getState().lastLobby?.body as
      | { customGameLobby?: { configuration?: { mutators?: { id?: number } } } }
      | undefined;
    const mutatorId =
      q?.gameTypeConfig?.id ??
      lastBody?.customGameLobby?.configuration?.mutators?.id;
    const mutatorName =
      lobby.gameConfig.customMutatorName ||
      queueNames?.get(lobby.gameConfig.queueId)?.description ||
      q?.description ||
      q?.name ||
      undefined;

    save({
      presetName: clean,
      lobbyName: lobby.gameConfig.customLobbyName?.trim() || clean,
      password,
      mapId: lobby.gameConfig.mapId,
      gameMode: lobby.gameConfig.gameMode,
      queueId: lobby.gameConfig.queueId,
      mutatorId,
      mutatorName,
      teamSize: lobby.gameConfig.maxTeamSize ?? 5,
      spectatorPolicy: lobby.gameConfig.customSpectatorPolicy ?? fallbackCustom.spectators ?? "AllAllowed",
      spectatorDelayEnabled: lobby.gameConfig.spectatorDelayEnabled ?? fallbackCustom.spectatorDelay,
      hidePublicly: lobby.gameConfig.hidePublicly ?? fallbackCustom.hidden,
      aramMapMutator: lobby.gameConfig.mapId === 12 && fallbackCustom.aramMap !== "NONE" ? fallbackCustom.aramMap : undefined,
      localPosition: localPos,
      localSecondPosition: localSecondPos,
      bots: savedBots,
    });
    notify.success(t("Lobby saved"), clean);
    onClose();
  }

  const teamSize = lobby.gameConfig.maxTeamSize ?? 5;
  const specPolicy = lobby.gameConfig.customSpectatorPolicy ?? "AllAllowed";

  return (
    <ConfirmDialog
      open={open}
      title={t("Save lobby")}
      confirmLabel={t("Save")}
      confirmDisabled={!clean}
      onCancel={onClose}
      onConfirm={confirmSave}
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[11px] text-grey-muted">
          <span>{t("Preset name")}</span>
          <input
            className="lol-input"
            maxLength={40}
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={t("Preset name")}
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && clean && confirmSave()}
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-grey-muted">
          <span>{t("Password (optional)")}</span>
          <input
            className="lol-input"
            maxLength={40}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("Leave empty for no password")}
          />
        </label>
        <div className="flex flex-wrap gap-1.5 border border-hex-line bg-hex-black/50 p-2.5 text-[11px] text-grey-muted">
          <span className="border border-gold-5/50 bg-gold-6/20 px-2 py-0.5 text-gold-1">
            {teamSize}v{teamSize}
          </span>
          <span className="border border-hex-line px-2 py-0.5">
            {SPECTATORS[specPolicy] ? t(SPECTATORS[specPolicy]!) : specPolicy}
          </span>
          <span className="border border-hex-line px-2 py-0.5">
            {t("{n} bots", { n: savedBots.length })}
          </span>
          {localPos && (
            <span className="border border-hex-line px-2 py-0.5">
              {POSITION_LABEL[localPos] ? t(POSITION_LABEL[localPos]!) : localPos}
            </span>
          )}
        </div>
        <p className="text-[11px] text-grey-faint">
          {replaces
            ? t("A saved lobby with this name will be replaced.")
            : t("Saves lobby name, password, map, mode, team size, spectator policy, your position, and all bots.")}
        </p>
      </div>
    </ConfirmDialog>
  );
}

/** Card grid of full saved custom lobbies with one-click recreate (including bots & local position). */
export function SavedLobbiesPanel() {
  const { lobbies, remove } = useSavedLobbies();
  const maps = useMaps();
  const champions = useChampions();
  const queueNames = useQueueNames();
  const { data: queues } = useLcuQuery<GameQueue[]>("/lol-game-queues/v1/queues");
  const [creatingId, setCreatingId] = useState<string | null>(null);

  async function createFromSaved(saved: SavedLobby) {
    if (creatingId) return;
    setCreatingId(saved.id);
    try {
      const liveQueues = queues ?? [];

      if (saved.kind === "matchmade") {
        const queueId = saved.queueId ?? 0;
        if (!queueId) throw new Error(t("Missing Queue ID"));
        const body = { queueId };
        await lcu.post("/lol-lobby/v2/lobby", body);
        useLobbySetup.getState().setLastLobby({ label: saved.lobbyName || saved.presetName, body });

        await new Promise((r) => setTimeout(r, 250));

        if (saved.partyType) {
          const attempts = [
            () => lcu.put("/lol-lobby/v2/lobby/partyType", saved.partyType),
            () => lcu.put("/lol-lobby/v2/lobby/partyType", { partyType: saved.partyType }),
            () => lcu.post("/lol-lobby/v2/lobby/partyType", saved.partyType),
          ];
          for (const fn of attempts) {
            try {
              await fn();
              break;
            } catch {
              /* try next partyType format */
            }
          }
        }

        if (saved.localPosition && saved.localPosition !== "UNSELECTED") {
          const secondPref =
            saved.localPosition === "FILL"
              ? "UNSELECTED"
              : saved.localSecondPosition && saved.localSecondPosition !== "UNSELECTED" && saved.localSecondPosition !== saved.localPosition
                ? saved.localSecondPosition
                : "FILL";
          await lcu
            .put("/lol-lobby/v2/lobby/members/localMember/position-preferences", {
              firstPreference: saved.localPosition,
              secondPreference: secondPref,
            })
            .catch(() => undefined);
        }

        if (saved.invitedMembers && saved.invitedMembers.length > 0) {
          await lcu
            .post(
              "/lol-lobby/v2/lobby/invitations",
              saved.invitedMembers.map((m) => ({ toSummonerId: m.summonerId })),
            )
            .catch(() => undefined);
        }

        notify.success(t("Lobby created"), saved.presetName);
        return;
      }

      const exactQueue = saved.queueId ? liveQueues.find((q) => q.id === saved.queueId) : undefined;
      const matchedQueue =
        exactQueue ??
        liveQueues.find(
          (q) =>
            q.isCustom &&
            q.gameMode === saved.gameMode &&
            (q.mapId === saved.mapId || saved.mapId === 0) &&
            (!saved.mutatorId || q.gameTypeConfig?.id === saved.mutatorId),
        ) ??
        liveQueues.find((q) => q.isCustom && q.gameMode === saved.gameMode);

      const queueId = matchedQueue?.id ?? saved.queueId ?? 0;
      const mutatorId = matchedQueue?.gameTypeConfig?.id ?? saved.mutatorId ?? 1;
      const lobbyName = saved.lobbyName.trim() || saved.presetName;

      const body = {
        queueId,
        isCustom: true,
        customGameLobby: {
          lobbyName,
          lobbyPassword: saved.password ?? "",
          configuration: {
            gameMode: saved.gameMode,
            mapId: saved.mapId,
            mutators: { id: mutatorId },
            spectatorPolicy: saved.spectatorPolicy || "AllAllowed",
            teamSize: saved.teamSize || 5,
            ...(saved.spectatorDelayEnabled !== undefined ? { spectatorDelayEnabled: saved.spectatorDelayEnabled } : {}),
            ...(saved.hidePublicly !== undefined ? { hidePublicly: saved.hidePublicly } : {}),
            ...(saved.aramMapMutator && saved.aramMapMutator !== "NONE" ? { aramMapMutator: saved.aramMapMutator } : {}),
          },
        },
      };

      await lcu.post("/lol-lobby/v2/lobby", body);
      useLobbySetup.getState().setLastLobby({ label: lobbyName, body });

      if (saved.bots.length > 0 || (saved.localPosition && saved.localPosition !== "UNSELECTED")) {
        await new Promise((r) => setTimeout(r, 250));
        if (saved.localPosition && saved.localPosition !== "UNSELECTED") {
          const secondPref =
            saved.localPosition === "FILL"
              ? "UNSELECTED"
              : saved.localSecondPosition && saved.localSecondPosition !== "UNSELECTED" && saved.localSecondPosition !== saved.localPosition
                ? saved.localSecondPosition
                : "FILL";
          await lcu
            .put("/lol-lobby/v2/lobby/members/localMember/position-preferences", {
              firstPreference: saved.localPosition,
              secondPreference: secondPref,
            })
            .catch(() => undefined);
        }
        for (const b of saved.bots) {
          await lcu
            .post("/lol-lobby/v1/lobby/custom/bots", {
              championId: b.championId,
              botDifficulty: b.difficulty || "MEDIUM",
              teamId: b.teamId,
              position: b.position || "MIDDLE",
              botUuid: crypto.randomUUID(),
            })
            .catch(() => undefined);
        }
      }

      notify.success(t("Lobby created"), saved.presetName);
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
    } finally {
      setCreatingId(null);
    }
  }

  if (lobbies.length === 0) {
    return (
      <div className="p-8">
        <EmptyState
          icon={<Bookmark size={28} />}
          title={t("No saved lobbies yet")}
          detail={t("Create a custom lobby, add bots or configure settings, then click Save lobby to keep it here.")}
          action={
            <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => useLobbySetup.getState().setPlay({ category: "custom", group: null, queueId: null })}>
              <SlidersHorizontal size={12} /> {t("Set up a custom lobby")}
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 p-6 md:grid-cols-2">
      {lobbies.map((saved) => {
        const mapName = maps.get(saved.mapId)?.name ?? t("Map {id}", { id: saved.mapId });
        const isMatchmade = saved.kind === "matchmade";
        const modeLabel =
          saved.mutatorName ||
          (saved.queueId ? queueNames?.get(saved.queueId)?.description : undefined) ||
          saved.gameMode;
        const specLabel = SPECTATORS[saved.spectatorPolicy] ? t(SPECTATORS[saved.spectatorPolicy]!) : saved.spectatorPolicy;
        const blueBots = saved.bots.filter((b) => b.teamId === "100");
        const redBots = saved.bots.filter((b) => b.teamId === "200");
        const invited = saved.invitedMembers ?? [];
        const isCreating = creatingId === saved.id;

        const botTooltip = (b: SavedLobbyBot) => {
          const champ = champions?.get(b.championId)?.name ?? `#${b.championId}`;
          const pos = POSITION_LABEL[b.position] ? t(POSITION_LABEL[b.position]!) : b.position;
          const diff = DIFFICULTY[b.difficulty] ? t(DIFFICULTY[b.difficulty]!) : b.difficulty;
          return `${champ} · ${pos} · ${diff}`;
        };

        return (
          <div
            key={saved.id}
            className="flex flex-col justify-between gap-3 border border-hex-line2 bg-hex-black/45 p-4 transition-colors hover:border-gold-4"
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-display text-[14px] font-bold uppercase tracking-client text-gold-1">
                      {saved.presetName}
                    </span>
                    {saved.password && (
                      <span title={t("Password protected")} className="text-gold-3">
                        <Lock size={12} />
                      </span>
                    )}
                  </div>
                  {saved.lobbyName && saved.lobbyName !== saved.presetName && (
                    <div className="truncate text-[12px] text-grey-muted">{saved.lobbyName}</div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={creatingId !== null}
                  onClick={() => {
                    remove(saved.id);
                    notify.info(t("Saved lobby deleted"), saved.presetName);
                  }}
                  aria-label={t("Delete")}
                  title={t("Delete")}
                  className="flex h-7 w-7 shrink-0 items-center justify-center border border-transparent text-grey-2 transition-colors hover:border-loss/50 hover:text-loss disabled:opacity-40"
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {isMatchmade ? (
                  <>
                    <span className="border border-gold-5/50 bg-gold-6/20 px-2 py-0.5 font-semibold text-gold-1">
                      {modeLabel}
                    </span>
                    <span className="border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-grey-1">
                      {mapName}
                    </span>
                    {saved.partyType && (
                      <span className="inline-flex items-center gap-1 border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-grey-muted">
                        {saved.partyType === "open" ? <Unlock size={10} className="text-[#7fe39a]" /> : <Lock size={10} className="text-gold-2" />}
                        {saved.partyType === "open" ? t("Open party") : t("Closed party")}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="border border-gold-5/50 bg-gold-6/20 px-2 py-0.5 font-semibold text-gold-1">
                      {saved.teamSize}v{saved.teamSize}
                    </span>
                    <span className="border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-grey-1">
                      {mapName} · {modeLabel}
                    </span>
                    <span className="border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-grey-muted">
                      {specLabel}
                    </span>
                  </>
                )}
                {saved.localPosition && (
                  <span className="inline-flex items-center gap-1 border border-teal-4/40 bg-teal-5/20 px-2 py-0.5 text-teal-1">
                    <PositionIcon position={saved.localPosition} size={13} />
                    {POSITION_LABEL[saved.localPosition] ? t(POSITION_LABEL[saved.localPosition]!) : saved.localPosition}
                  </span>
                )}
                {isMatchmade && saved.localSecondPosition && saved.localSecondPosition !== "UNSELECTED" && saved.localPosition !== "FILL" && (
                  <span className="inline-flex items-center gap-1 border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-grey-1">
                    <PositionIcon position={saved.localSecondPosition} size={13} />
                    {POSITION_LABEL[saved.localSecondPosition] ? t(POSITION_LABEL[saved.localSecondPosition]!) : saved.localSecondPosition}
                  </span>
                )}
              </div>

              {isMatchmade ? (
                <div className="border-t border-hex-line pt-2.5">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-grey-faint">
                    <span className="flex items-center gap-1">
                      <Users size={11} className="text-gold-3" /> {t("Auto-invited friends")}
                    </span>
                    <span>{invited.length}</span>
                  </div>
                  {invited.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {invited.map((m) => (
                        <span key={m.summonerId} className="border border-hex-line bg-hex-panel/70 px-2 py-0.5 text-[11px] text-gold-1">
                          {m.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-grey-faint">{t("Solo queue (no auto-invites)")}</span>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 border-t border-hex-line pt-2.5">
                  <div className="border-l-2 border-l-teal-3 pl-2">
                    <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-teal-1/80">
                      <span>{t("Blue team")}</span>
                      <span>{blueBots.length}</span>
                    </div>
                    {blueBots.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {blueBots.map((b, idx) => (
                          <div key={`100-${b.championId}-${idx}`} title={botTooltip(b)}>
                            <ChampionIcon id={b.championId} size={26} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-grey-faint">—</span>
                    )}
                  </div>
                  <div className="border-l-2 border-l-loss pl-2">
                    <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-loss/90">
                      <span>{t("Red team")}</span>
                      <span>{redBots.length}</span>
                    </div>
                    {redBots.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {redBots.map((b, idx) => (
                          <div key={`200-${b.championId}-${idx}`} title={botTooltip(b)}>
                            <ChampionIcon id={b.championId} size={26} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-grey-faint">—</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={creatingId !== null}
              onClick={() => void createFromSaved(saved)}
              className="lol-btn-play h-9 w-full text-[12px]"
            >
              {isCreating ? (
                <Spinner size={13} />
              ) : (
                <>
                  <Play size={12} /> {t("Create lobby")}
                </>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
