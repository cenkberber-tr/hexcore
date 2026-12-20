// The client's own champion select art (rcp-fe-lol-champ-select), from CommunityDragon.
const CS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default";

const SRU = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/content/src/leagueclient/gamemodeassets/classic_sru/img";
/** The client names the map's sides by where they are: blue plays from the south. */
const SIDE = { blue: "south", red: "north" } as const;

export const CS_ART = {
  mute: `${CS}/images/summoner-object/button-mute.svg`,
  muteHover: `${CS}/images/summoner-object/button-mute-hover.svg`,
  unmute: `${CS}/images/summoner-object/button-unmute.svg`,
  unmuteHover: `${CS}/images/summoner-object/button-unmute-hover.svg`,
  linework: `${CS}/images/summoner-object/linework-horiz.png`,
  banGlow: `${CS}/images/team-bans/cs_banbg.png`,
  splashMask: `${CS}/images/background/center-splash-mask.png`,
  splashDarken: `${CS}/images/background/skin-splash-darken.png`,
  topDarken: `${CS}/images/top-darkening.png`,
  blueBacklight: `${CS}/images/background/blue-background-backlight-bg.png`,
  redBacklight: `${CS}/images/background/red-background-backlight-bg.png`,
  lockIn: `${CS}/images/action-button/button-lockin.png`,
  lockInHover: `${CS}/images/action-button/button-lockin-hover.png`,
  lockInDisabled: `${CS}/images/action-button/button-lockin-disable.png`,
  ban: `${CS}/images/action-button/button-ban.png`,
  banHover: `${CS}/images/action-button/button-ban-hover.png`,
  banPressed: `${CS}/images/action-button/button-ban-inactive.png`,
  random: `${CS}/images/champion-grid/random-champion.png`,
  ringDashed: `${CS}/images/champion-ring/ring-splash-dashed.png`,
  ringInner: `${CS}/images/champion-ring/ring-splash-inner-left.png`,
  ringOuter: `${CS}/images/champion-ring/ring-splash-outer-left.png`,
  lockInPressed: `${CS}/images/action-button/button-lockin-click.png`,
  buttonLines: `${CS}/images/config/linework-button.png`,
  buttonGlow: `${CS}/images/config/linework-button-glow.png`,
  banIcon: `${CS}/images/team-bans/icon-ban-small.png`,
  showcaseBan: `${CS}/images/ban-showcase/icon-ban.png`,
  showcaseBanRed: `${CS}/images/ban-showcase/icon-ban-red.png`,
  positionMap: (side: "blue" | "red") => `${SRU}/map-${SIDE[side]}.png`,
  mapIntro: (side: "blue" | "red") => `${CS}/video/position-assignment-intro/map-${SIDE[side]}-intro.webm`,
  lanePath: (side: "blue" | "red", lane: string) => `${CS}/video/position-assignment/path_${SIDE[side]}_${lane === "middle" ? "mid" : lane === "bottom" ? "bot" : lane}.webm`,
  pinIntro: (me: boolean) => `${CS}/video/position-assignment/${me ? "pin_me_intro" : "pin_intro"}(fixed).webm`,
  pin: (me: boolean) => `${CS}/images/position-assignment/${me ? "pin_me" : "pin"}.png`,
  position: (lane: string) => `${CS}/svg/position-${lane}.svg`,
} as const;
