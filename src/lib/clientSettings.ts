// The client's own settings, as its Settings window lays them out: which entry each one is kept in,
// what it is called and how its value is written. Pure; read and saved by hooks/useClientSettings.ts.
import { tk } from "@/i18n";

/* ---------------------------------------------------------------- */
/* In-game settings (/lol-game-settings)                             */
/* ---------------------------------------------------------------- */

export type GameSettings = Record<string, Record<string, unknown> | undefined>;

export interface GameKey {
  section: string;
  key: string;
}

export interface GameCheck extends GameKey {
  label: string;
  /** Kept as its opposite. */
  reverse?: boolean;
  /** In the right column. */
  right?: boolean;
}

export interface GameDrop extends GameKey {
  label: string;
  /** The value is the option's place in the list. */
  options: string[];
}

export interface GameSlider extends GameKey {
  label: string;
  step?: number;
  /** The stored value as the 0 to 100 on the slider, and back. */
  show: (v: number) => number;
  store: (n: number) => number;
  /** Its mute button. */
  mute?: GameKey;
}

const percent = { show: (v: number) => Math.round(v * 100), store: (n: number) => n / 100 };
const whole = { show: (v: number) => Math.round(v), store: (n: number) => n };

/** The game's mouse speed is 1 to 20; the client's slider shows it over 0 to 100 in fives. */
const spread = (n: number, from: number, to: number) => Math.max(0, Math.floor(((n - 1) / (from - 1)) * (to - 1) + 1));
export const mouseSpeed = {
  show: (v: number) => Math.min(100, Math.ceil(spread(v, 20, 100) / 5) * 5),
  store: (n: number) => spread(n, 100, 20),
};

const volume = (name: string, label: string): GameSlider => ({
  section: "Volume",
  key: `${name}Volume`,
  label,
  ...percent,
  mute: { section: "Volume", key: `${name}Mute` },
});

export const VOICE_CHAT_VOLUME = volume("PlayerVoice", tk("Player Voice"));
export const GAME_VOLUMES: GameSlider[] = [
  volume("Master", tk("Main Volume")),
  volume("Music", tk("Music Volume")),
  volume("Announcer", tk("Announcer Volume")),
  volume("Voice", tk("Voice Volume")),
  volume("Sfx", tk("Sound FX Volume")),
  volume("Notifications", tk("Notifications and UI Volume")),
  volume("Ambience", tk("Ambience Volume")),
  volume("Pings", tk("Pings Volume")),
];
export const THEME_MUSIC: GameDrop = { section: "General", key: "ThemeMusic", label: tk("Summoner's Rift Theme Music"), options: [tk("New"), tk("Classic")] };
export const DISABLE_SOUND: GameCheck = { section: "General", key: "EnableAudio", label: tk("Disable All Sound"), reverse: true };

export const INTERFACE_SCALES: GameSlider[] = [
  { section: "HUD", key: "GlobalScale", label: tk("HUD Scale"), ...percent },
  { section: "HUD", key: "ChatScale", label: tk("Chat Scale"), ...whole },
  { section: "HUD", key: "MinimapScale", label: tk("Minimap Scale"), ...percent },
  { section: "HUD", key: "ObjectiveVoteScale", label: tk("Objective Planning Scale"), ...percent },
];

export interface InterfaceGroup {
  title: string;
  checks?: GameCheck[];
  drops?: GameDrop[];
}

const hud = (key: string, label: string, right = false): GameCheck => ({ section: "HUD", key, label, right });
const text = (key: string, label: string, right = false): GameCheck => ({ section: "FloatingText", key: `${key}_Enabled`, label, right });

export const INTERFACE_GROUPS: InterfaceGroup[] = [
  {
    title: tk("Health and Resource Bars"),
    checks: [
      hud("DrawHealthBars", tk("Show Health Bars")),
      { section: "LossOfControl", key: "LossOfControlEnabled", label: tk("Show Loss of Control UI"), right: true },
      { section: "Performance", key: "EnableHUDAnimations", label: tk("Enable HUD Animations") },
      hud("ShowHealthBarShake", tk("Show Health Bar Shake"), true),
    ],
    drops: [{ section: "HUD", key: "ShowSummonerNames", label: tk("Show Names Above Healthbar"), options: [tk("None"), tk("Player Name"), tk("Champion Name")] }],
  },
  {
    title: tk("Notifications"),
    checks: [
      hud("FlashScreenWhenDamaged", tk("Screen flash on damage")),
      hud("FlashScreenWhenStunned", tk("Show flash on loss of control")),
      { section: "General", key: "ShowGodray", label: tk("Champion Highlight on Camera Center"), right: true },
      hud("ShowOffScreenPointsOfInterest", tk("Show Off-Screen Points of Interest"), true),
    ],
  },
  {
    title: tk("Ability and Attack Display"),
    checks: [
      hud("AutoDisplayTarget", tk("Show Target Frame on attack")),
      hud("EnableLineMissileVis", tk("Enable line missile display"), true),
      hud("ShowAttackRadius", tk("Show Attack Range")),
      hud("DisableHudSpellClick", tk("Disable HUD spell click"), true),
      hud("ShowSpellCosts", tk("Show Spell Costs")),
      hud("ShowSpellRecommendations", tk("Show Spell Recommendations"), true),
    ],
    drops: [{ section: "HUD", key: "NumericCooldownFormat", label: tk("Ability Cooldown Display"), options: [tk("None"), tk("Seconds"), tk("Minutes + Seconds"), tk("Minutes")] }],
  },
  {
    title: tk("Minimap"),
    checks: [
      hud("ShowNeutralCamps", tk("Show Neutral Camps")),
      hud("FlipMiniMap", tk("Show Minimap on left"), true),
      hud("MinimapMoveSelf", tk("Allow Minimap Movement")),
      hud("MinimapEnableAllTimers", tk("Enable All Minimap Timers"), true),
    ],
  },
  {
    title: tk("Scoreboard"),
    checks: [hud("MirroredScoreboard", tk("Mirror Scoreboard Layout")), hud("ShowSummonerNamesInScoreboard", tk("Show Player Names"), true)],
  },
  { title: tk("Team Frames"), checks: [hud("ShowTeamFramesOnLeft", tk("Show Team Frames on Left"))] },
  {
    title: tk("Chat"),
    checks: [hud("ShowTimestamps", tk("Show timestamps"), true)],
    drops: [{ section: "HUD", key: "ChatChannelVisibility", label: tk("Change Chat Visibility"), options: [tk("Premade Only (Party)"), tk("Same Team (Party / Ally)"), tk("Everyone (Party / Ally / All)")] }],
  },
  {
    title: tk("Emotes"),
    checks: [hud("HideEnemySummonerEmotes", tk("Mute Enemy Emotes"))],
    drops: [
      { section: "HUD", key: "EmotePopupUIDisplayMode", label: tk("Emote Bubble Display"), options: [tk("On"), tk("Mute Sound"), tk("Off")] },
      { section: "HUD", key: "EmoteSize", label: tk("Emote Size"), options: [tk("Normal"), tk("Small")] },
    ],
  },
  { title: tk("Reactions (e.g. Fist Bump)"), checks: [hud("HideReciprocityFist", tk("Mute Reaction"), true)] },
  {
    title: tk("Eternals"),
    drops: [{ section: "HUD", key: "EternalsMilestoneDisplayMode", label: tk("Eternals Milestone Display"), options: [tk("All"), tk("Self and Team Only"), tk("None")] }],
  },
  {
    title: tk("Combat Text"),
    checks: [
      text("Damage", tk("Damage")),
      text("Heal", tk("Heal"), true),
      text("Gold", tk("Gold")),
      text("Invulnerable", tk("Status"), true),
      text("QuestReceived", tk("Quest")),
      text("ManaDamage", tk("Mana"), true),
      text("EnemyDamage", tk("Enemy Damage")),
      text("Dodge", tk("Dodged attacks"), true),
      text("Level", tk("Level")),
      text("Special", tk("Special"), true),
      text("Score", tk("Score")),
      text("Experience", tk("Experience"), true),
    ],
  },
];

const general = (key: string, label: string, right = false): GameCheck => ({ section: "General", key, label, right });

export const CONTROL_SLIDERS: GameSlider[] = [
  { section: "General", key: "GameMouseSpeed", label: tk("Mouse speed"), step: 5, ...mouseSpeed },
  { section: "HUD", key: "MapScrollSpeed", label: tk("Camera move speed (Mouse)"), ...percent },
  { section: "HUD", key: "KeyboardScrollSpeed", label: tk("Camera move speed (Keyboard)"), ...percent },
];
export const CONTROL_CHECKS: GameCheck[] = [
  general("SnapCameraOnRespawn", tk("Move camera on revive")),
  hud("ScrollSmoothingEnabled", tk("Enable smooth camera"), true),
  hud("MiddleClickDragScrollEnabled", tk("Mouse button drag scroll")),
];
export const CAMERA_LOCK: GameDrop = { section: "HUD", key: "CameraLockMode", label: tk("Camera Lock Mode"), options: [tk("Per-Side Offset"), tk("Fixed Offset"), tk("Semi-Locked")] };
export const GAMEPLAY_CHECKS: GameCheck[] = [
  general("AutoAcquireTarget", tk("Auto attack")),
  general("PredictMovement", tk("Use movement prediction"), true),
  general("ShowTurretRangeIndicators", tk("Show turret range indicators (Coop vs AI only)")),
  general("EnableTargetedAttackMove", tk("Attack move on cursor"), true),
  general("RecommendJunglePaths", tk("Display recommended jungle path")),
  general("TargetChampionsOnlyAsToggle", tk("Treat 'Target Champions Only' as a toggle"), true),
  general("ClampCastTargetLocationWithinMaxRange", tk("Clamp cast target location within max range")),
];

const sliderKeys = (s: GameSlider): GameKey[] => (s.mute ? [s, s.mute] : [s]);
/** What each in-game page's Restore Defaults puts back. */
export const GAME_PAGE_KEYS = {
  gameSound: [...[VOICE_CHAT_VOLUME, ...GAME_VOLUMES].flatMap(sliderKeys), THEME_MUSIC, DISABLE_SOUND],
  interface: [...INTERFACE_SCALES, ...INTERFACE_GROUPS.flatMap((g): GameKey[] => [...(g.checks ?? []), ...(g.drops ?? [])])],
  gameplay: [...CONTROL_SLIDERS, ...CONTROL_CHECKS, CAMERA_LOCK, ...GAMEPLAY_CHECKS],
} satisfies Record<string, GameKey[]>;

export type GameSchema = Record<string, Record<string, { default?: unknown } | undefined> | undefined>;

/** The defaults of `keys` as one change; what the client's schema doesn't know is left alone. */
export function gameDefaults(schema: GameSchema, keys: GameKey[]): GameSettings {
  const out: Record<string, Record<string, unknown>> = {};
  for (const { section, key } of keys) {
    const value = schema[section]?.[key]?.default;
    if (value !== undefined) (out[section] ??= {})[key] = value;
  }
  return out;
}

/** `change` over `base`, one level down. */
/** The changes the client doesn't hold yet; the same object when nothing was taken over. */
export function settleGame(draft: GameSettings, held: GameSettings): GameSettings {
  let taken = false;
  const out: GameSettings = {};
  for (const [section, values = {}] of Object.entries(draft)) {
    const left = Object.entries(values).filter(([k, v]) => JSON.stringify(held[section]?.[k]) !== JSON.stringify(v));
    if (left.length < Object.keys(values).length) taken = true;
    if (left.length) out[section] = Object.fromEntries(left);
  }
  return taken ? out : draft;
}

export function mergeGame(base: GameSettings, change: GameSettings): GameSettings {
  const out = { ...base };
  for (const [section, values] of Object.entries(change)) out[section] = { ...out[section], ...values };
  return out;
}

/* ---------------------------------------------------------------- */
/* Streamer mode                                                     */
/* ---------------------------------------------------------------- */

/** As the game keeps it: whether anything is hidden, and if it is only the name. */
export interface Anonymity {
  anonymityEnabled: boolean;
  nameOnlyAnonymityEnabled: boolean;
}

export const hidesName = (a: Anonymity | undefined) => !!a && (a.anonymityEnabled || a.nameOnlyAnonymityEnabled);
export const hidesEverything = (a: Anonymity | undefined) => !!a && a.anonymityEnabled && !a.nameOnlyAnonymityEnabled;

/** Hiding everything hides the name too; showing the name again shows everything. */
export function anonymity(name: boolean, everything: boolean): Anonymity {
  return { anonymityEnabled: name || everything, nameOnlyAnonymityEnabled: name && !everything };
}

/* ---------------------------------------------------------------- */
/* Push to talk keys                                                 */
/* ---------------------------------------------------------------- */

export const UNBOUND = "[<Unbound>]";

/** A key's name in the client's settings, where it isn't just the letter, digit or F key. */
const KEY_NAMES: Record<string, string> = {
  Escape: "Esc", Minus: "-", Equal: "=", Backspace: "Back", Tab: "Tab", BracketLeft: "[", BracketRight: "]", Enter: "Return",
  Semicolon: "Semicolon", Quote: "'", Backquote: "`", Backslash: "Backslash", Comma: ",", Period: ".", Slash: "/", NumpadMultiply: "*",
  Space: "Space", CapsLock: "CapsLock", NumLock: "NumLock", ScrollLock: "ScrollLock", NumpadSubtract: "Num-", NumpadAdd: "Num+",
  NumpadDecimal: "Num.", NumpadEnter: "NumEnter", NumpadDivide: "Num/", IntlYen: "jYen", Home: "Home", End: "End", PageUp: "PgUp",
  PageDown: "PgDn", ArrowUp: "Up Arrow", ArrowDown: "Down Arrow", ArrowLeft: "Left Arrow", ArrowRight: "Right Arrow", Delete: "Del",
  AudioVolumeMute: "Mute", AudioVolumeDown: "Vol-", AudioVolumeUp: "Vol+", MetaLeft: "L Win", MetaRight: "R Win",
};

type Modifiers = Pick<KeyboardEvent, "shiftKey" | "ctrlKey" | "altKey" | "metaKey">;
const modifiers = (e: Modifiers) => `${e.metaKey ? "[Win]" : ""}${e.shiftKey ? "[Shift]" : ""}${e.ctrlKey ? "[Ctrl]" : ""}${e.altKey ? "[Alt]" : ""}`;

/** The pressed key as the client saves it ("[Shift][q]"); null for one it doesn't take (Shift alone). */
export function savedKey(e: Modifiers & { code: string }): string | null {
  const plain = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2})|Numpad(\d))$/.exec(e.code);
  const name = plain ? (plain[1]?.toLowerCase() ?? plain[2] ?? plain[3] ?? `Num${plain[4]}`) : KEY_NAMES[e.code];
  return name ? `${modifiers(e)}[${name}]` : null;
}

/** Browser mouse buttons as the game counts them. The left one only counts with a modifier. */
const MOUSE: Record<number, number> = { 0: 1, 1: 3, 2: 2, 3: 4, 4: 5 };
export function savedButton(e: Modifiers & { button: number }): string | null {
  const held = modifiers(e);
  const button = MOUSE[e.button];
  return button === undefined || (e.button === 0 && !held) ? null : `${held}[Button ${button}]`;
}

const SHOWN: Record<string, string> = { Back: "Bk", Return: "Rtn", Semicolon: ";", Backslash: "\\", Space: "Spc", CapsLock: "Caps", "Up Arrow": "↑", "Down Arrow": "↓", "Left Arrow": "←", "Right Arrow": "→", "L Win": "Win", "R Win": "Win" };

/** A saved key to show: what is held with it, and the key. Null when none is set. */
export function shownKey(saved: string | undefined): { held: string; key: string } | null {
  // Of several ("[a],[b]") the first one counts.
  const first = (saved ?? "").split("],[")[0]!.replace(/[^\]]$/, "$&]");
  const parts = [...first.matchAll(/\[(\]|[^\]]+)\]/g)].map((m) => m[1]!);
  const main = parts.pop();
  if (!main || main === "<Unbound>") return null;
  const button = /^Button (\d)$/.exec(main);
  return { held: parts.join(" + "), key: button ? `MB${button[1]}` : (SHOWN[main] ?? main.toUpperCase()) };
}

/* ---------------------------------------------------------------- */
/* Microphone test                                                   */
/* ---------------------------------------------------------------- */

/** Where a well set microphone's level sits, of 100. */
export const MIC_ZONE = { low: 58, high: 70 };

/** The level ring's width: inside the target (14 to 32 px) while the level is in the zone. */
export function micRing(level: number): number {
  const { low, high } = MIC_ZONE;
  const between = (from: number, to: number, a: number, b: number) => a + Math.min(1, Math.max(0, (level - from) / (to - from))) * (b - a);
  if (level < low) return between(40, low, 4, 14);
  return level > high ? between(high, 100, 32, 52) : between(low, high, 14, 32);
}
