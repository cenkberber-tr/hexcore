// The client's own pictures for the Objectives window, served by CommunityDragon.
const PLUGINS = "https://raw.communitydragon.org/latest/plugins";
export const OBJ = `${PLUGINS}/rcp-fe-lol-objectives/global/default`;
export const OBJ_IMG = `${OBJ}/images`;
export const CLAIM_FILM = `${PLUGINS}/rcp-fe-lol-static-assets/global/default/videos/rewards/reward-claimable-particles`;
const NAV = `${PLUGINS}/rcp-fe-lol-navigation/global/default`;

const REWARD_ICONS: Record<string, string> = {
  XP: "rewardicons_xp.png",
  BLUE_ESSENCE: "rewardicons_blueessence.png",
  ORANGE_ESSENCE: "rewardicons_orangeessence.png",
  CHAMPION: "rewardicons_champ.png",
  CHAMPION_SHARD: "rewardicons_champ.png",
  CHAMPION_SKIN: "rewardicons_skin.png",
  CHAMPION_SKIN_SHARD: "rewardicons_skin.png",
  CHAMPION_CHROMA: "rewardicons_skin.png",
  WARD_SKIN: "rewardicons_ward.png",
  WARD_SKIN_SHARD: "rewardicons_ward.png",
  SUMMONER_ICON: "rewardicons_summonericon.png",
  SUMMONER_ICON_SHARD: "rewardicons_summonericon.png",
  HEXTECH_KEY: "rewardicons_key.png",
  HEXTECH_KEY_SHARD: "rewardicons_key.png",
  HEXTECH_CHEST: "rewardicons_chest.png",
  BOOST: "rewardicons_ipboost.png",
};

/** The small mark before a reward's name. */
export const rewardIcon = (type: string | undefined, fame: boolean) => `${NAV}/${type === "PROGRESSION" ? (fame ? "mxp-icon.svg" : "bxp-icon.png") : (REWARD_ICONS[type ?? ""] ?? "rewardicons_material.png")}`;
