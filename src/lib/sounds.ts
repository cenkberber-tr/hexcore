// The client's own sounds for what is pressed in Hexcore. Inside the client, the plugin around
// the frame (pengu/hexcore-bridge) plays them through the client's audio, so its files, channels
// and volume settings are used and nothing of Riot's is shipped. The client's buttons play these
// themselves, and they are never pressed while Hexcore lies over them. In Hexcore's own window
// nothing plays: the client can't be reached there.
import { CLIENT_HOST } from "@/host/clientHost";

const STATIC = "/fe/lol-static-assets/sounds";
const PARTIES = "/fe/lol-parties";
const CS = "/fe/lol-champ-select/sounds";
const UIKIT = "/fe/lol-uikit";
const PERKS = "/fe/lol-collections/perks/audio";
const SOCIAL = "/fe/lol-social/sounds";
const HONOR = `${STATIC}/honor`;
const GAME_DATA = "/lol-game-data/assets/v1";

/** name: [the client's audio channel, its file] */
const SOUNDS = {
  // What lib/interfaceSounds.ts plays for the app's controls.
  tab: ["sfx-ui", `${UIKIT}/sfx-nav-button-text-click.ogg`],
  textClick: ["sfx-ui", `${UIKIT}/sfx-uikit-text-click-small.ogg`],
  buttonHover: ["sfx-ui", `${UIKIT}/sfx-uikit-button-gold-hover.ogg`],
  button: ["sfx-ui", `${UIKIT}/sfx-uikit-button-gold-click.ogg`],
  closeHover: ["sfx-ui", `${UIKIT}/sfx-uikit-button-circlegold-hover.ogg`],
  close: ["sfx-ui", `${UIKIT}/sfx-uikit-button-circlex-click.ogg`],
  dropdown: ["sfx-ui", `${UIKIT}/sfx-uikit-dropdown-click.ogg`],
  option: ["sfx-ui", `${UIKIT}/sfx-uikit-dropdown-select.ogg`],
  check: ["sfx-ui", `${UIKIT}/sfx-uikit-checkbox-click.ogg`],
  radio: ["sfx-ui", `${UIKIT}/sfx-uikit-radio-click.ogg`],
  menuItem: ["sfx-ui", `${UIKIT}/sfx-uikit-click-generic.ogg`],
  focus: ["sfx-ui", `${UIKIT}/sfx-uikit-generic-click-small.ogg`],
  social: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-click-generic.ogg`],
  chatOpen: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-chatwindow-open.ogg`],
  chatClose: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-chatwindow-close.ogg`],
  statusMenu: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-statuswindow-open.ogg`],
  statusOpen: ["sfx-ui", "/fe/lol-navigation/sfx-servicestatus-button-click-on.ogg"],
  statusClose: ["sfx-ui", "/fe/lol-navigation/sfx-servicestatus-button-click-off.ogg"],
  acceptInvite: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-gameinvite-accept-click.ogg`],
  playHover: ["sfx-ui", `${STATIC}/sfx-nav-button-play-hover.ogg`],
  play: ["sfx-ui", `${STATIC}/sfx-nav-button-play-click.ogg`],
  partyHover: ["sfx-ui", `${STATIC}/sfx-nav-button-lobby-hover.ogg`],
  party: ["sfx-ui", `${STATIC}/sfx-nav-button-lobby-click.ogg`],
  matchFound: ["sfx-notifications", `${STATIC}/sfx-readycheck-lowspec-intro.ogg`],
  acceptHover: ["sfx-ui", `${STATIC}/sfx-readycheck-accept-button-hover.ogg`],
  accept: ["sfx-ui", `${STATIC}/sfx-readycheck-accept-button-click.ogg`],
  decline: ["sfx-ui", `${STATIC}/sfx-readycheck-decline-button-click.ogg`],
  findMatchHover: ["sfx-ui", `${PARTIES}/sfx-lobby-button-find-match-hover.ogg`],
  findMatch: ["sfx-ui", `${PARTIES}/sfx-lobby-button-find-match-click.ogg`],
  quitHover: ["sfx-ui", `${PARTIES}/sfx-lobby-button-quit-hover.ogg`],
  quit: ["sfx-ui", `${PARTIES}/sfx-lobby-button-quit-click.ogg`],
  confirmHover: ["sfx-ui", `${PARTIES}/sfx-gameselect-button-confirm-hover.ogg`],
  confirm: ["sfx-ui", `${PARTIES}/sfx-gameselect-button-confirm-click.ogg`],
  mapClick: ["sfx-ui", `${PARTIES}/sfx-gameselect-button-map-click.ogg`],
  gridHover: ["sfx-ui", `${CS}/sfx-uikit-grid-hover.ogg`],
  gridClick: ["sfx-ui", `${CS}/sfx-uikit-grid-click.ogg`],
  // Item sets: an item taken up and put down.
  identityHover: ["sfx-ui", `${STATIC}/sfx-summoner-icons-grid-hover.ogg`],
  identitySelect: ["sfx-ui", `${STATIC}/sfx-summoner-icons-select.ogg`],
  drag: ["sfx-ui", "/fe/lol-collections/audio/sfx-uikit-drag.ogg"],
  drop: ["sfx-ui", "/fe/lol-collections/audio/sfx-uikit-drop.ogg"],
  // Emotes taken up, put on the wheel and taken off, and a wheel with no empty place.
  emotePickup: ["sfx-ui", "/fe/lol-collections/audio/sfx-emotes-pickup.ogg"],
  emotePlace: ["sfx-ui", "/fe/lol-collections/audio/sfx-emotes-place.ogg"],
  emoteRemove: ["sfx-ui", "/fe/lol-collections/audio/sfx-emotes-remove.ogg"],
  emoteFull: ["sfx-ui", "/fe/lol-collections/audio/sfx-emotes-full.ogg"],
  lockInHover: ["sfx-ui", `${CS}/sfx-cs-lockin-button-hover.ogg`],
  lockIn: ["sfx-ui", `${CS}/sfx-cs-lockin-button-click.ogg`],
  banHover: ["sfx-ui", `${CS}/sfx-cs-draft-ban-button-hover.ogg`],
  ban: ["sfx-ui", `${CS}/sfx-cs-draft-ban-button-click.ogg`],
  gridOpen: ["sfx-ui", `${CS}/sfx-cs-champgrid-button-open.ogg`],
  gridClose: ["sfx-ui", `${CS}/sfx-cs-champgrid-button-close.ogg`],
  // Champion select's lower half: the spell box and the ward list opening, skins and chromas.
  spellsOpen: ["sfx-ui", `${CS}/sfx-cs-spells-open.ogg`],
  wardSelect: ["sfx-ui", `${CS}/sfx-cs-ward-select.ogg`],
  skinForward: ["sfx-ui", `${CS}/sfx-cs-splash-forward.ogg`],
  skinBack: ["sfx-ui", `${CS}/sfx-cs-splash-back.ogg`],
  skinTile: ["sfx-ui", `${CS}/sfx-cs-button-thumbnail-click.ogg`],
  skinDot: ["sfx-ui", `${CS}/sfx-uikit-button-pip-click.ogg`],
  chromasOpen: ["sfx-ui", `${CS}/sfx-cs-button-chromas-open.ogg`],
  chromaPick: ["sfx-ui", `${CS}/sfx-cs-button-chromas-click.ogg`],
  // The rune editor.
  runeHover: ["sfx-ui", `${PERKS}/sfx-uikit-grid-hover.ogg`],
  runePick: ["sfx-ui", `${PERKS}/sfx-perks-grid-select-default.ogg`],
  runePath: ["sfx-ui", `${PERKS}/sfx-perks-lightsaber.ogg`],
  // For the sample draft: in a real one the client plays these itself.
  bansLocked: ["sfx-notifications", `${CS}/sfx-cs-draft-10ban-team-bans-locked.ogg`],
  enemyBan: ["sfx-notifications", `${CS}/sfx-cs-draft-10ban-enemy-ban.ogg`],
  tick: ["sfx-notifications", `${CS}/sfx-cs-timer-tick.ogg`],
  tickSmall: ["sfx-notifications", `${CS}/sfx-cs-timer-tick-small.ogg`],
  pinMe: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-player.ogg`],
  pinAlly0: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-ally-0.ogg`],
  pinAlly1: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-ally-1.ogg`],
  pinAlly2: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-ally-2.ogg`],
  pinAlly3: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-ally-3.ogg`],
  pinAlly4: ["sfx-notifications", `${CS}/sfx-cs-draft-posassign-ally-4.ogg`],
  cardHover: ["sfx-ui", `${CS}/sfx-cs-aram-card-hover.ogg`],
  cardSelect: ["sfx-ui", `${CS}/sfx-cs-aram-card-select.ogg`],
  honorVote: ["sfx-ui", `${HONOR}/sfx-honor-vote-cast.ogg`],
  /** With Reduce motion, as in the client's low spec mode. */
  honorVoteShort: ["sfx-ui", `${HONOR}/sfx-honor-vote-cast-low-spec.ogg`],
  // For the sample vote: in a real one the client plays it as its own screen opens.
  honorIntro: ["sfx-ui", `${HONOR}/sfx-honor-voting-intro.ogg`],
} as const satisfies Record<string, readonly [string, string]>;

export type SoundName = keyof typeof SOUNDS;

/** Sounds the client plays itself at an event; only loaded ahead, so they start at once. */
const EVENT_SOUNDS = [
  `${STATIC}/sfx-readycheck-ringmagic-countdown.ogg`,
  `${STATIC}/sfx-readycheck-ringmagic-accepted-loop.ogg`,
  `${STATIC}/sfx-readycheck-lowspec-outro-accepted.ogg`,
  `${STATIC}/sfx-readycheck-outro-declined.ogg`,
  ...["notif-yourban", "notif-yourpick", "10ban-your-ban", "10ban-ally-ban", "10ban-your-pick-denied", "left-pick-single", "right-pick-single", "left-first-pick", "right-first-pick", "ban-your-team", "ban-enemy-team"].map(
    (n) => `${CS}/sfx-cs-draft-${n}.ogg`,
  ),
];

export interface SoundMessage {
  type: "hexcore-sound";
  /** Play now: channel and file. */
  play?: readonly [string, string];
  /** Load and keep, so a later play starts at once. */
  load?: string[];
  /** When the UI asked (epoch ms), for the plugin's timing log. */
  at: number;
}

function post(message: Omit<SoundMessage, "type" | "at">) {
  if (!CLIENT_HOST || window.parent === window) return;
  window.parent.postMessage({ type: "hexcore-sound", at: Date.now(), ...message } satisfies SoundMessage, "*");
}

let last: { name: SoundName; at: number } | null = null;

export function playSound(name: SoundName) {
  // One press or one screen, one sound: React's development mode runs an effect twice.
  const now = performance.now();
  if (last?.name === name && now - last.at < 40) return;
  last = { name, at: now };
  post({ play: SOUNDS[name] });
}

/** One of the loot page's own sounds, by the client's file name ("reveal-acknowledge"). */
export function playLootSound(name: string) {
  post({ play: ["sfx-ui", `/fe/lol-loot/assets/audio/sfx-loot-${name}.ogg`] });
}

/** A summoner spell chosen: each has its own sound. */
export function playSpellSound(id: number) {
  post({ play: ["sfx-ui", `${CS}/sfx-spellchoose-${id}.ogg`] });
}

/** One of the client's shared sounds, by its file name ("sfx-exalted-hub-summon-x1-click"). */
export function playStaticSound(name: string) {
  post({ play: ["sfx-ui", `${STATIC}/${name}.ogg`] });
}

/** Once at start: everything above is loaded and decoded before it is needed. */
export function loadSounds() {
  post({ load: [...Object.values(SOUNDS).map(([, url]) => url), ...EVENT_SOUNDS] });
}

/**
 * You locked a champion in: its voice line. The client waits about 0.9 s before it (its lock-in
 * animation runs meanwhile); Hexcore shows the champion at once, so the line comes at once too
 * and the plugin skips the client's later one.
 */
export function playChampionVoice(id: number) {
  if (id > 0) post({ play: ["vo-pick-champion", `${GAME_DATA}/champion-choose-vo/${id}.ogg`] });
}

/** A champion about to be locked or banned: its voice line and sound, loaded ahead. */
export function loadChampionSounds(id: number, ban: boolean) {
  if (id <= 0) return;
  post({ load: ban ? [`${GAME_DATA}/champion-ban-vo/${id}.ogg`] : [`${GAME_DATA}/champion-choose-vo/${id}.ogg`, `${GAME_DATA}/champion-sfx-audios/${id}.ogg`] });
}
