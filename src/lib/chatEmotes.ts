// The game's emotes in chat. A chat message is plain text, so an emote travels as its code
// (":poro:"): Hexcore draws the picture, everyone else reads the code. A code is therefore never
// renamed or given to another picture once released.
import { lcuAssetUrl } from "./assets";

export interface ChatEmote {
  code: string;
  url: string;
  /** Words to find it by. */
  en: string;
  tr: string;
}

const FOLDER = "/lol-game-data/assets/ASSETS/Loadouts/SummonerEmotes/";

/** Code, picture, words in English and Turkish. */
const LIST: [string, string, string, string][] = [
  ["teemo", "Champions/Teemo/Teemo_Happy_Cheers_Inventory.png", "thumbs up", "onay başparmak"],
  ["lux", "Champions/Lux/Lux_Happy_Cheerful_Inventory.png", "thumbs up nice", "güzel onay"],
  ["approve", "HallofLegends/4537_HoL_2_LeBlanc_Thumbs_Up_Inventory.png", "leblanc yes", "onaylıyorum leblanc"],
  ["perfect", "Champions/Fiora/Fiora_Happy_Cheers_Inventory.png", "fiora ok", "mükemmel tamam fiora"],
  ["garen", "Champions/Garen/Garen_Happy_Proud_Inventory.png", "proud", "gururlu"],
  ["smug", "Champions/Darius/Darius_Angry_Smile_Inventory.png", "darius grin", "sırıtış darius"],
  ["plan", "Champions/Vayne/Vayne_Happy_Taunt_Inventory.png", "vayne calculated", "plan hesap vayne"],
  ["stonks", "Events/Demacia/5033_Lightshield_Stonks_Inventory.png", "jarvan rich", "yükseliş jarvan"],
  ["dealwithit", "Champions/Graves/EM_Graves_DealWithIt_Inventory.png", "graves cool", "havalı gözlük graves"],
  ["coolpengu", "Events/Arcade/EM_Events_Arcade_Dpengu_Anim_Inventory.png", "penguin glasses", "havalı penguen gözlük"],
  ["pengu", "Events/PoolParty/EM_Pool_Party_Pengu_01_Inventory.png", "penguin pool relax", "penguen havuz keyif"],
  ["cheers", "Rewards/TFTBattlepass/EM_BATTLEPASS_GOODPENGU_Inventory.png", "penguin drink", "şerefe penguen"],
  ["firepengu", "Rewards/TFTBattlepass/EM_TFT_CANT_TOUCH_THIS_Inventory.png", "penguin fire", "ateş penguen"],
  ["poro", "Events/Valentines/EM_Events_Valentines_CupidPoro_01_Inventory.png", "laugh fly", "gülen"],
  ["porolove", "Events/Snowdown/Event_Snowdown_Poro_Love_Inventory.png", "heart love", "kalp sevgi"],
  ["petporo", "Events/TeamChina/5009_Pet_The_Poro_Inventory.png", "pat love", "okşa sevgi"],
  ["porohungry", "Events/AramMayhem/5047_PoroSnax_Please_Inventory.png", "snack please", "aç atıştırmalık lütfen"],
  ["porobrew", "Events/Regional/4551_Poro_Brew_Inventory.png", "drink", "içki"],
  ["poroparty", "Events/10YearAnniversary/EM_Anniversary_poro_Inventory.png", "birthday party", "doğum günü parti"],
  ["porocow", "Charity/EM_SENTINEL_PORO_Inventory.png", "tongue", "dil inek"],
  ["moustache", "Events/SongOfNunu/4359_Strong_Heart_Inventory.png", "poro braum strong", "bıyık güçlü"],
  ["braum", "Champions/Braum/Braum_Happy_Heart_Inventory.png", "heart love", "kalp sevgi"],
  ["wink", "Champions/Ahri/Ahri_Love_Wink_02_Inventory.png", "ahri heart love", "göz kırpma kalp ahri"],
  ["hearts", "Champions/Skarner/4697_Hearts_Inventory.png", "love", "kalpler sevgi"],
  ["charmed", "Events/BlakRose/4804_Gentleman_Thief_Inventory.png", "heart wukong love", "kalp wukong"],
  ["rock", "Events/Valentines/EM_Events_Valentines_ILoveYou_01_Inventory.png", "love you evelynn", "seni seviyorum"],
  ["gg", "Events/Valentines/EM_Events_Valentines_Heart_01_Inventory.png", "good game heart", "iyi oyun kalp"],
  ["brokenheart", "Events/Valentines/EM_Events_Valentines_BrokenHeart_01_Inventory.png", "heart broken", "kırık kalp"],
  ["hello", "Champions/Velkoz/Velkoz_Happy_Greetings_Inventory.png", "velkoz hi", "selam merhaba"],
  ["bye", "Champions/Zoe/EM_Zoe_Goodbye_Inventory.png", "zoe goodbye", "hoşça kal güle güle"],
  ["yay", "Champions/Lulu/Lulu_Happy_Cheerful_Inventory.png", "lulu happy", "yaşasın mutlu"],
  ["haha", "Champions/JarvanIV/4688_Kingly_Laugh_Inventory.png", "laugh king", "kahkaha gülme"],
  ["hehe", "Champions/Udyr/4701_Hearty_Laugh_Inventory.png", "laugh udyr", "gülme"],
  ["boom", "Champions/Ziggs/Ziggs_Happy_Cheers_Inventory.png", "ziggs explode", "patlama"],
  ["jinx", "Events/Project/EM_PROJECT_Jinx_Happy_Inventory.png", "thumbs up", "onay"],
  ["omg", "MemeEmotes/Wheel_Rework/4219_WOW_Inventory.png", "wow surprised seraphine", "vay şaşkın"],
  ["shock", "Champions/Riven/Riven_Angry_Battle_Bunny_Mad_Inventory.png", "riven bunny", "şok tavşan"],
  ["what", "HallofLegends/4536_HoL_1_Zed_What_Was_That_Inventory.png", "zed question", "ne soru"],
  ["confused", "Champions/Blitzcrank/Blitzcrank_Sad_Confused_Inventory.png", "blitzcrank question", "kafası karışık soru"],
  ["cry", "Champions/Amumu/Amumu_Sad_Crying_Inventory.png", "amumu sad", "ağlama üzgün"],
  ["pout", "Champions/Gnar/Gnar_Sad_Pout_Inventory.png", "gnar sad", "küskün üzgün"],
  ["reindeer", "Events/Snowdown/Event_Snowdown_Reindeer_Sad_Inventory.png", "sad", "geyik üzgün"],
  ["angry", "Champions/Alistar/Angry_Alistar_Inventory.png", "alistar mad", "kızgın sinirli"],
  ["yuumi", "Champions/Yuumi/EM_Yuumi_Happy_Inventory.png", "cat happy", "kedi mutlu"],
  ["catbox", "Events/AprilFools/5064_pop_goes_the_kitty_Inventory.png", "cat kitty", "kedi kutu"],
  ["eat", "Events/LNY/EM_EAT_IT_WHILE_ITS_HOT2_Inventory.png", "cat hungry food", "yemek kedi aç"],
  ["tea", "Champions/Caitlyn/Caitlyn_Happy_Greetings_Inventory.png", "caitlyn", "çay"],
  ["coffee", "Events/Winterblessed/4440_Brooding_With_A_Beverage_Inventory.png", "mug", "kahve"],
  ["sleep", "Champions/Reksai/4693_Monster_Sleep_Inventory.png", "tired zzz", "uyku yorgun"],
  ["itis", "Champions/Kalista/4690_It_Is_What_It_Is_Inventory.png", "it is what it is", "yapacak bir şey yok"],
];

export const CHAT_EMOTES: ChatEmote[] = LIST.map(([code, path, en, tr]) => ({ code, url: lcuAssetUrl(FOLDER + path)!, en, tr }));

const BY_CODE = new Map(CHAT_EMOTES.map((e) => [e.code, e]));

/** The emote a piece of text stands for (":poro:"), or null. */
export const emoteOf = (text: string): ChatEmote | null => (/^:[a-z]+:$/.test(text) ? (BY_CODE.get(text.slice(1, -1)) ?? null) : null);

/** A message cut at its emotes: plain text and emotes in turn. Unknown codes stay text. */
export function splitEmotes(text: string): (string | ChatEmote)[] {
  const out: (string | ChatEmote)[] = [];
  let from = 0;
  for (const m of text.matchAll(/:[a-z]+(?=:)/g)) {
    const at = m.index;
    const emote = at >= from ? emoteOf(`${m[0]}:`) : null;
    if (!emote) continue;
    if (at > from) out.push(text.slice(from, at));
    out.push(emote);
    from = at + m[0].length + 1;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** Only emoji and emotes, at most three: shown larger, as other chats do. */
export function isBigEmoji(text: string): boolean {
  const parts = splitEmotes(text);
  let n = 0;
  for (const p of parts) {
    if (typeof p !== "string") n++;
    else {
      const rest = p.replace(/\p{Extended_Pictographic}(\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu, () => (n++, ""));
      if (rest.trim()) return false;
    }
  }
  return n > 0 && n <= 3;
}
