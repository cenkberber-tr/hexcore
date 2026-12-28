// Shapes of LCU responses used by the app. Only the fields we read are typed;
// every one of these was checked against a live client (patch 16.23).
import type { Restriction, SearchError } from "./lobbyRules";

export interface CurrentSummoner {
  gameName: string;
  tagLine: string;
  displayName: string;
  summonerId: number;
  puuid: string;
  profileIconId: number;
  summonerLevel: number;
  percentCompleteForNextLevel: number;
  xpSinceLastLevel: number;
  xpUntilNextLevel: number;
}

export interface SummonerProfile {
  backgroundSkinId: number;
  equippedBannerFlag?: string;
  regalia?: string;
}

export interface RegionLocale {
  region: string;
  locale: string;
  /** Lower-case region used in web links, e.g. "tr", "euw". */
  webRegion?: string;
}

export interface ClientBuild {
  version: string;
  branch: string;
  patchline: string;
}

export type GameflowPhase =
  | "None"
  | "Lobby"
  | "Matchmaking"
  | "ReadyCheck"
  | "ChampSelect"
  | "GameStart"
  | "InProgress"
  | "Reconnect"
  | "WaitingForStats"
  | "PreEndOfGame"
  | "EndOfGame"
  | string;

export interface GameflowSession {
  phase: GameflowPhase;
  gameData?: { queue?: { id: number; description: string; gameMode: string } };
  map?: { id?: number; gameMode?: string; name?: string; assets?: Record<string, string> };
}

export interface RankedQueue {
  queueType: string;
  tier: string; // "" when unranked
  division: string; // "NA" when not applicable
  leaguePoints: number;
  wins: number;
  losses: number;
  isProvisional: boolean;
}

export interface RankedStats {
  queues: RankedQueue[];
}

export interface ChatMe {
  availability: "chat" | "away" | "dnd" | "mobile" | "offline" | string;
  statusMessage: string | null;
  icon: number;
  lol?: Record<string, string>;
}

export interface Friend {
  id: string;
  puuid: string;
  summonerId: number;
  availability: "chat" | "away" | "dnd" | "mobile" | "offline" | string;
  gameName: string;
  gameTag: string;
  icon: number;
  groupId: number;
  groupName: string;
  /** The folder the client shows the friend in: `groupId`, or a meta folder when the list settings group friends. */
  displayGroupId?: number;
  statusMessage: string;
  productName: string;
  note: string;
  lol?: {
    gameStatus?: string; // outOfGame | inGame | championSelect | inQueue | hosting_*
    gameQueueType?: string;
    championId?: string;
    rankedLeagueTier?: string;
    rankedLeagueDivision?: string;
    level?: string;
    /** The other presence fields (pty, regalia, challengePoints…), all strings. */
    [key: string]: string | undefined;
  };
}

export interface FriendGroup {
  id: number;
  name: string;
  priority: number;
  collapsed: boolean;
  /** A folder the client makes from the friends list settings (offline, mobile, a game or server). */
  isMetaGroup?: boolean;
  isLocalized?: boolean;
}

export interface FriendCounts {
  numFriends: number;
  numFriendsOnline: number;
  numFriendsAvailable: number;
  numFriendsAway: number;
  numFriendsInGame: number;
  numFriendsInChampSelect: number;
  numFriendsInQueue: number;
  numFriendsMobile: number;
}

/** Verified on patch 16.23 (outgoing request). */
export interface FriendRequest {
  puuid: string;
  gameName: string;
  tagLine: string | null;
  name: string;
  direction: "in" | "out" | string;
  icon: number;
}

export interface SummonerById {
  puuid?: string;
  summonerId: number;
  gameName: string;
  tagLine: string;
  profileIconId: number;
  summonerLevel: number;
}

/* Lobby (verified on patch 16.23) */

export interface QuickPlaySlot {
  championId: number;
  positionPreference: string;
  skinId: number;
  spell1: number;
  spell2: number;
  perks: string;
}

export interface LobbyMember {
  summonerId: number;
  puuid: string;
  isLeader: boolean;
  isBot: boolean;
  ready: boolean;
  summonerIconId: number;
  summonerLevel: number;
  firstPositionPreference: string;
  secondPositionPreference: string;
  playerSlots?: QuickPlaySlot[];
  allowedInviteOthers: boolean;
  allowedKickOthers: boolean;
  allowedStartActivity: boolean;
  isSpectator?: boolean;
  /** Still on the screens after a game, not back in the lobby yet. */
  showGhostedBanner?: boolean;
  /* Custom-game bots (tested on patch 16.23). */
  botChampionId?: number;
  botDifficulty?: string;
  botUuid?: string;
  botPosition?: string;
  /* Arena: the member's team of the lobby (1-based) and place in it (1-based). */
  subteamIndex?: number;
  intraSubteamPosition?: number;
}

export interface LobbyInvitation {
  invitationId?: string;
  /** Not always a real id: a waiting invitation can say 1. `toPuuid` is the one to go by. */
  toSummonerId?: number;
  toPuuid?: string;
  toSummonerName?: string;
  state?: string;
}

export interface Lobby {
  canStartActivity: boolean;
  partyId: string;
  partyType?: "open" | "closed" | string;
  /** The lobby's chat room; the client's conversation id starts with it. */
  chatRoomId?: string;
  gameConfig: {
    queueId: number;
    gameMode: string;
    mapId: number;
    maxLobbySize: number;
    isCustom: boolean;
    showPositionSelector: boolean;
    showQuickPlaySlotSelection?: boolean;
    maxTeamSize?: number;
    shouldForceScarcePositionSelection?: boolean;
    maxLobbySpectatorCount?: number;
    customLobbyName?: string;
    customLobbyPassword?: string;
    customSpectatorPolicy?: string;
    customMutatorName?: string;
    spectatorDelayEnabled?: boolean;
    hidePublicly?: boolean;
    customTeam100?: LobbyMember[];
    customTeam200?: LobbyMember[];
    customSpectators?: LobbyMember[];
  };
  localMember: LobbyMember;
  members: LobbyMember[];
  invitations: LobbyInvitation[];
  /** Why the queue can't start, and what the party should know before it does. */
  restrictions?: Restriction[] | null;
  warnings?: Restriction[] | null;
  /** Positions few players choose: picking one protects from autofill. */
  scarcePositions?: string[];
  /** Swiftplay: champions many players pick, which can't fill both slots. */
  popularChampions?: number[];
}

/** /lol-lobby/v2/lobby/matchmaking/search-state. The times are only in the search itself (hooks/useQueueSearch). */
export interface SearchState {
  searchState: string; // Invalid | Searching | Found | ...
  /** What holds party members back (penalties, levels). */
  errors?: SearchError[];
  lowPriorityData?: { penalizedSummonerIds?: number[]; penaltyTime?: number; penaltyTimeRemaining?: number; reason?: string };
}

export interface GameQueue {
  id: number;
  name: string;
  description: string;
  gameMode: string;
  category: string;
  queueAvailability: string;
  mapId?: number;
  isCustom?: boolean;
  gameTypeConfig?: { id: number };
}

/** /lol-game-queues/v1/custom and /custom-non-default */
export interface CustomGameModes {
  spectatorPolicies: string[];
  subcategories: {
    gameMode: string;
    mapId: number;
    numPlayersPerTeam: number;
    queueAvailability: string;
    mutators: { id: number }[];
  }[];
}

/* Champion select: checked against a live custom-game session (patch 16.23).
   Fields stay optional because ranked/draft sessions may omit some of them. */

export interface ChampSelectPlayer {
  cellId: number;
  championId: number;
  championPickIntent?: number;
  summonerId?: number;
  puuid?: string;
  gameName?: string;
  tagLine?: string;
  assignedPosition?: string;
  spell1Id?: number;
  spell2Id?: number;
  team?: number;
  isAutofilled?: boolean;
  /** Skin (or chroma) picked for the champion, e.g. 99007. */
  selectedSkinId?: number;
  /** Where names are hidden (ranked): stand-ins for the real ids, and the name shown instead. */
  obfuscatedSummonerId?: number;
  obfuscatedPuuid?: string;
  playerAlias?: string;
  /** HIDDEN: the client keeps the name from you; UNHIDDEN: your party, in a queue that hides the others. */
  nameVisibilityType?: "VISIBLE" | "HIDDEN" | "UNHIDDEN" | "";
}

export interface ChampSelectAction {
  id: number;
  actorCellId: number;
  championId: number;
  type: "ban" | "pick" | string;
  completed: boolean;
  isInProgress: boolean;
  isAllyAction?: boolean;
}

export interface ChampSelectSession {
  localPlayerCellId: number;
  myTeam: ChampSelectPlayer[];
  theirTeam: ChampSelectPlayer[];
  actions?: ChampSelectAction[][];
  bans?: { myTeamBans?: number[]; theirTeamBans?: number[]; numBans?: number };
  timer?: {
    phase?: string;
    adjustedTimeLeftInPhase?: number;
    internalNowInEpochMs?: number;
    totalTimeInPhase?: number;
    isInfinite?: boolean;
  };
  gameId?: number;
  isCustomGame?: boolean;
  /** Watching someone else's: you play in neither team. */
  isSpectating?: boolean;
  /** False where the client offers no way to leave champion select (e.g. ARAM). */
  showQuitButton?: boolean;
  benchEnabled?: boolean;
  benchChampions?: { championId: number; isPriority?: boolean }[];
  rerollsRemaining?: number;
  allowRerolling?: boolean;
  /** The mode offers a few champions to choose from (subset-champion-list), e.g. the newer ARAM. */
  allowSubsetChampionPicks?: boolean;
  queueId?: number;
  /** The server refuses a ban on a champion a teammate wants to play. */
  disallowBanningTeammateHoveredChampions?: boolean;
}

/* Loot (verified on patch 16.23) */

export interface LootItem {
  lootId: string;
  lootName: string;
  type: string; // CURRENCY | SKIN_RENTAL | CHAMPION_RENTAL | CHEST | MATERIAL | WARDSKIN_RENTAL | EMOTE | ...
  displayCategories: string;
  count: number;
  rarity: string;
  itemDesc: string;
  localizedName: string;
  disenchantValue: number;
  disenchantLootName: string;
  disenchantRecipeName: string; // e.g. "SKIN_RENTAL_disenchant"; "" when not disenchantable
  upgradeEssenceValue: number;
  value: number;
  tilePath: string;
  isRental: boolean;
  /** "OWNED" when you already own the champion/skin this shard is for. */
  itemStatus?: string;
  /** Skin id for skin shards, champion id for champion shards. */
  storeItemId?: number;
  /** Comma-separated, e.g. "legacy". */
  tags?: string;
  /** For skins and skin shards: the champion id (-1 otherwise). */
  parentStoreItemId?: number;
  /** "Owned" for skin shards whose champion you own, etc. */
  parentItemStatus?: string;
  /** e.g. "REDEEMABLE_RENTAL", "ALREADY_OWNED", "CHAMPION_NOT_OWNED". */
  redeemableStatus?: string;
  /** Came in since the player last looked at it. */
  isNew?: boolean;
  localizedDescription?: string;
  /** How long a shard's rental lasts: seconds, or games. */
  rentalSeconds?: number;
  rentalGames?: number;
  splashPath?: string;
  /** Wards: the shadow under them. */
  shadowPath?: string;
}

export interface LootRecipe {
  recipeName: string;
  type: string; // DISENCHANT | UPGRADE | REROLL | OPEN | FORGE | ...
  /** `lootIds`: what the player owns that fits; empty when they own none. */
  slots: { lootIds: string[]; quantity: number }[];
  outputs?: { lootName: string; quantity: number }[];
  /** Names the chest's opening clips ("open_cm"). */
  crafterName?: string;
  description?: string;
  contextMenuText?: string;
  requirementText?: string;
  imagePath?: string;
  introVideoPath?: string;
  loopVideoPath?: string;
  outroVideoPath?: string;
  /** The recipe publishes its drop rates (/lol-loot/v1/loot-odds/{recipeName}). */
  hasVisibleLootOdds?: boolean;
  singleOpen?: boolean;
  lootMilestoneIds?: string[];
}

export interface ChampionSummary {
  id: number;
  name: string;
  alias: string;
  roles: string[];
  /** The champion's title ("the Purifier"). */
  description?: string;
}

export interface MatchParticipantStats {
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  visionScore: number;
  champLevel: number;
  /* Loadout (present in /lol-match-history/v1/games/{id}). */
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  item6?: number;
  perk0?: number;
  perkPrimaryStyle?: number;
  perkSubStyle?: number;
  /* Extra analytics fields (populated by Riot SGP). */
  teamId?: number;
  teamPosition?: string;
  damageDealtToTurrets?: number;
  turretTakedowns?: number;
  firstBloodKill?: boolean;
  doubleKills?: number;
  tripleKills?: number;
  quadraKills?: number;
  pentaKills?: number;
  gameEndedInSurrender?: boolean;
  /** Precomputed kill participation 0..100 when team totals aren't present (U.GG summary). */
  killParticipation?: number;
  /** Chosen Arena / ARAM: Mayhem augment IDs from cherry-augments. */
  augments?: number[];
}

export interface MatchGame {
  gameId: number;
  gameCreation: number;
  gameDuration: number;
  gameMode: string;
  /** "MATCHED_GAME", or "CUSTOM_GAME" for custom lobbies (which can share a queue id with the real queue). */
  gameType?: string;
  queueId: number;
  mapId: number;
  platformId?: string;
  /** Game build, e.g. "16.23.841.8428" (client) or "16_23" (U.GG); replays need the client's patch. */
  gameVersion?: string;
  participants: { championId: number; spell1Id: number; spell2Id: number; stats: MatchParticipantStats }[];
}

/** Full game from /lol-match-history/v1/games/{gameId} (verified, 10 participants). */
export interface MatchDetail {
  gameId: number;
  gameDuration: number;
  gameCreation: number;
  queueId: number;
  gameMode: string;
  /** "CUSTOM_GAME" for custom lobbies; not every source says it. */
  gameType?: string;
  platformId: string;
  participants: { participantId: number; teamId: number; championId: number; spell1Id?: number; spell2Id?: number; stats: MatchParticipantStats }[];
  participantIdentities: {
    participantId: number;
    player: { gameName: string; tagLine: string; puuid: string; profileIcon: number; platformId: string };
  }[];
}

export interface MatchHistory {
  games: { games: MatchGame[]; gameCount: number };
}

export interface ChallengeTitle {
  itemId: number; // -1 = no title
  name: string;
  challengeTitleData?: { challengeName: string; challengeId?: number; level: string } | null;
}

export interface ChallengeSummary {
  overallChallengeLevel: string;
  totalChallengeScore?: number;
  positionPercentile: number;
  selectedChallengesString: string; // "101102,101104,101105" or ""
  bannerId: string; // banner accent
  crestId: string;
  title: ChallengeTitle;
  /** The selected tokens, with their icons. */
  topChallenges?: Partial<ChallengeInfo>[];
  categoryProgress?: { category: string; current: number; level: string; max: number; positionPercentile: number }[];
  /** When the Master and above ladder is counted again (ms). */
  apexLadderUpdateTime?: number;
}

export interface ChallengeInfo {
  id: number;
  name: string;
  description: string;
  category: string;
  currentLevel: string; // NONE | IRON … CHALLENGER
  isCapstone: boolean;
  levelToIconPath: Record<string, string>;
}

/* Regalia & banners (verified on patch 16.23) */

export interface Regalia {
  preferredCrestType: "ranked" | "prestige" | string;
  preferredBannerType: string;
  selectedPrestigeCrest: number;
  summonerLevel?: number;
  /** Highest rank across queues; drives the ranked crest's wings. */
  highestRankedEntry?: { queueType: string; tier: string; division: string } | null;
}

export interface BannerFlag {
  itemId: number;
  level: number;
  seasonId: number;
  theme: string;
  earnedDateIso8601: string;
}

export interface InventoryItem {
  itemId: number;
  ownershipType: string;
  owned: boolean;
  /** A rental (time-limited); the client leaves these out of the collection. */
  rental?: boolean;
  purchaseDate: string;
}

export interface SkinMinimal {
  id: number;
  championId: number;
  name: string;
  isBase: boolean;
  disabled: boolean;
  splashPath: string;
  tilePath: string;
  ownership: { owned: boolean };
}
