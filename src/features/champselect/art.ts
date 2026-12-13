// The client's own champion select art (rcp-fe-lol-champ-select), from CommunityDragon.
const CS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champ-select/global/default";

export const CS_ART = {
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
  banDisabled: `${CS}/images/action-button/button-ban-inactive.png`,
  random: `${CS}/images/champion-grid/random-champion.png`,
  ringDashed: `${CS}/images/champion-ring/ring-splash-dashed.png`,
  ringInner: `${CS}/images/champion-ring/ring-splash-inner-left.png`,
  ringOuter: `${CS}/images/champion-ring/ring-splash-outer-left.png`,
  banIcon: `${CS}/images/team-bans/cs_banicon.png`,
  position: (lane: string) => `${CS}/svg/position-${lane}.svg`,
} as const;
