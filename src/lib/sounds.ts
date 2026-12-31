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
const VOICE = "/fe/lol-premade-voice";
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
  arenaHover: ["sfx-ui", `${STATIC}/sfx-uikit-arena-modal-hover.ogg`],
  arenaClick: ["sfx-ui", `${STATIC}/sfx-uikit-arena-modal-click.ogg`],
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
  cardsAppear2: ["sfx-ui", `${CS}/sfx-cs-aram-card-2-appear.ogg`],
  cardsAppear3: ["sfx-ui", `${CS}/sfx-cs-aram-card-3-appear.ogg`],
  cardSelect: ["sfx-ui", `${CS}/sfx-cs-aram-card-select.ogg`],
  honorVote: ["sfx-ui", `${HONOR}/sfx-honor-vote-cast.ogg`],
  /** With Reduce motion, as in the client's low spec mode. */
  honorVoteShort: ["sfx-ui", `${HONOR}/sfx-honor-vote-cast-low-spec.ogg`],
  // Your Shop: over a card, a card turned over (the press and its reveal), the offer's Buy button, bought.
  shopCardHover: ["sfx-ui", `${STATIC}/po-sfx-uikit-button-gold-hover.ogg`],
  shopReveal: ["sfx-ui", `${STATIC}/sfx-yourshop-reveal-click.ogg`],
  shopRevealIntro: ["sfx-ui", `${STATIC}/po-sfx-card-activate.ogg`],
  shopBuyHover: ["sfx-ui", `${STATIC}/sfx-yourshop-store-purchase-modal-button-hover.ogg`],
  shopBuy: ["sfx-ui", `${STATIC}/sfx-yourshop-uikit-button-gold-click.ogg`],
  shopBought: ["sfx-ui", `${STATIC}/sfx-yourshop-stinger.ogg`],
  // The lobby's position picks: the menu, its positions, and the one that lands in its slot.
  rolesOpen: ["sfx-ui", `${PARTIES}/sfx-radialmenu-open.ogg`],
  roleHover: ["sfx-ui", `${PARTIES}/sfx-radialmenu-role-hover.ogg`],
  roleSelect: ["sfx-ui", `${PARTIES}/sfx-radialmenu-role-select.ogg`],
  rolePrimary: ["sfx-ui", `${PARTIES}/sfx-radialmenu-role-primary.ogg`],
  roleSecondary: ["sfx-ui", `${PARTIES}/sfx-radialmenu-role-secondary.ogg`],
  // Champion select: the reroll die and a swap asked for.
  rerollHover: ["sfx-ui", `${CS}/sfx-cs-button-reroll-hover.ogg`],
  reroll: ["sfx-ui", `${CS}/sfx-cs-button-reroll-click.ogg`],
  swapAsk: ["sfx-ui", `${CS}/sfx-cs-button-swap-click.ogg`],
  // A price that buys.
  purchaseHover: ["sfx-ui", `${UIKIT}/sfx-purchase-button-hover.ogg`],
  purchase: ["sfx-ui", `${UIKIT}/sfx-purchase-button-click.ogg`],
  // Objectives: one of several rewards.
  rewardHover: ["sfx-ui", "/fe/lol-navigation/sfx-uikit-button-generic-hover.ogg"],
  rewardPick: ["sfx-ui", "/fe/lol-navigation/sfx-missions-receive-key.ogg"],
  // The skin viewer: to the sides, its panels, only the picture. The champion card's arrows.
  browseLeft: ["sfx-ui", "/fe/lol-collections/audio/sfx-collection-browse-left-click.ogg"],
  browseRight: ["sfx-ui", "/fe/lol-collections/audio/sfx-collection-browse-right-click.ogg"],
  flyoutOpen: ["sfx-ui", "/fe/lol-collections/audio/sfx-uikit-button-flyout-open-click.ogg"],
  flyoutClose: ["sfx-ui", "/fe/lol-collections/audio/sfx-uikit-button-flyout-close-click.ogg"],
  enlarge: ["sfx-ui", "/fe/lol-collections/audio/sfx-collection-browse-enlarge-click.ogg"],
  arrowBack: ["sfx-ui", "/fe/lol-champion-details/audio/sfx-champselect-button-arrowback-click.ogg"],
  arrowForward: ["sfx-ui", "/fe/lol-champion-details/audio/sfx-champselect-button-arrowfwd-click.ogg"],
  // The profile: its crest pressed, the flash over what was chosen for it, "What is Ranked?" turned.
  crest: ["sfx-ui", `${STATIC}/sfx-profile-summoner-big-click.ogg`],
  identityFlash: ["sfx-ui", `${STATIC}/challenges/sfx-identity-customizer-preview-selection.ogg`],
  slideHover: ["sfx-ui", `${UIKIT}/sfx-uikit-arrow-button-hover.ogg`],
  slide: ["sfx-ui", `${UIKIT}/sfx-uikit-click-and-slide.ogg`],
  clashLockInHover: ["sfx-ui", "/fe/lol-clash/assets/audio/sfx-clash-action-button-forward-hover.ogg"],
  clashLockIn: ["sfx-ui", "/fe/lol-clash/assets/audio/sfx-clash-player-lockin.ogg"],
  // Voice chat: your microphone, and in or out of the channel.
  voiceMute: ["sfx-ui", `${VOICE}/sfx-vc-mute-button-click.ogg`],
  voiceUnmute: ["sfx-ui", `${VOICE}/sfx-vc-unmute-button-click.ogg`],
  voiceOn: ["sfx-ui", `${VOICE}/sfx-vc-channel-toggle-on-click.ogg`],
  voiceOff: ["sfx-ui", `${VOICE}/sfx-vc-channel-toggle-off-click.ogg`],
  // A friend taken up and put into a folder, a folder's new name saved.
  friendDrag: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-drag.ogg`],
  friendDrop: ["sfx-ui", `${SOCIAL}/sfx-soc-ui-drop.ogg`],
  socialSaved: ["sfx-ui", `${SOCIAL}/sfx-soc-notif-success.ogg`],
  // For the sample vote: in a real one the client plays it as its own screen opens.
  honorIntro: ["sfx-ui", `${HONOR}/sfx-honor-voting-intro.ogg`],
} as const satisfies Record<string, readonly [string, string]>;

export type SoundName = keyof typeof SOUNDS;
export const SOUND_NAMES: ReadonlySet<string> = new Set(Object.keys(SOUNDS));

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

let wingsAt = -1000;
/** A ranked crest's wings unfolding, by tier. Of several at once only the first is heard, as in the client. */
export function playWingsSound(tier: string) {
  const now = performance.now();
  if (now - wingsAt < 1000) return;
  wingsAt = now;
  post({ play: ["sfx-ui", `${STATIC}/challenges/sfx-mini-wings-${tier.toLowerCase()}.ogg`] });
}

/** A summoner spell chosen: each has its own sound. */
export function playSpellSound(id: number) {
  post({ play: ["sfx-ui", `${CS}/sfx-spellchoose-${id}.ogg`] });
}

/** The runes with a sound of their own (rcp-fe-lol-collections, its perks' audio); the rest share one. */
const RUNES: Record<number, string> = {
  8005: "prec-keystone-pta", 8008: "prec-keystone-lt", 8010: "prec-keystone-con", 8021: "prec-keystone-ff",
  8112: "dom-keystone-elec", 8124: "dom-keystone-pred", 8128: "dom-keystone-dh", 9923: "dom-keystone-hob",
  8214: "sorc-keystone-sk", 8229: "sorc-keystone-ac", 8230: "sorc-keystone-pr", 8992: "lockin-keystone-8992",
  8437: "res-keystone-gotu", 8439: "res-keystone-a", 8465: "res-keystone-g",
  8351: "insp-keystone-ga", 8360: "insp-keystone-ss", 8369: "insp-keystone-vp",
  8120: "runes-gp", 8136: "runes-zw", 8224: "runes-No", 8306: "runes-cb", 8313: "runes-pt", 8316: "runes-ma", 8321: "runes-sc", 8345: "runes-bd", 8446: "runes-d", 8473: "runes-Bp",
};
const PATHS: Record<number, string> = { 8000: "prec", 8100: "dom", 8200: "sorc", 8300: "insp", 8400: "res" };
export const runeSound = (id: number) => `${PERKS}/sfx-perks-${RUNES[id] ?? "runes-default"}.ogg`;
export const pathSound = (id: number, primary: boolean) => `${PERKS}/sfx-perks-${PATHS[id] ?? "default"}-${primary ? "primary" : "secondary"}-intro.ogg`;

/** A rune chosen in the editor. */
export function playRuneSound(id: number) {
  post({ play: ["sfx-ui", runeSound(id)] });
}

/** A path chosen there, as the first or the second one. */
export function playPathSound(id: number, primary: boolean) {
  post({ play: ["sfx-ui", pathSound(id, primary)] });
}

/** As the rune editor opens: its own sounds, too many to keep from the start. */
export function loadRuneSounds() {
  post({ load: [...Object.keys(RUNES), 0].map((id) => runeSound(Number(id))).concat(Object.keys(PATHS).flatMap((id) => [pathSound(Number(id), true), pathSound(Number(id), false)])) });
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
