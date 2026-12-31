// The game's emotes in chat. A chat message is plain text, so an emote travels as its code
// (":poro:"): Hexcore draws the picture, everyone else reads the code. A code is therefore never
// renamed or given to another picture once released.
import { tk } from "@/i18n";
import { lcuAssetUrl } from "./assets";

export interface ChatEmote {
  code: string;
  url: string;
  /** Words to find it by. */
  en: string;
  tr: string;
}

const FOLDER = "/lol-game-data/assets/ASSETS/Loadouts/SummonerEmotes/";

/** By what they say, as the picker shows them. Each: code, picture, words in English and Turkish. */
const GROUPS: { id: string; label: string; list: [string, string, string, string][] }[] = [
  {
    id: "poros",
    label: tk("Poros and Penguins"),
    list: [
      ["poro", "Events/Valentines/EM_Events_Valentines_CupidPoro_01_Inventory.png", "laugh fly", "gülen"],
      ["porolove", "Events/Snowdown/Event_Snowdown_Poro_Love_Inventory.png", "heart love", "kalp sevgi"],
      ["petporo", "Events/TeamChina/5009_Pet_The_Poro_Inventory.png", "pat love", "okşa sevgi"],
      ["porohungry", "Events/AramMayhem/5047_PoroSnax_Please_Inventory.png", "snack please", "aç atıştırmalık lütfen"],
      ["porobrew", "Events/Regional/4551_Poro_Brew_Inventory.png", "drink", "içki"],
      ["poroparty", "Events/10YearAnniversary/EM_Anniversary_poro_Inventory.png", "birthday party", "doğum günü parti"],
      ["porocow", "Charity/EM_SENTINEL_PORO_Inventory.png", "tongue", "dil inek"],
      ["moustache", "Events/SongOfNunu/4359_Strong_Heart_Inventory.png", "poro braum strong", "bıyık güçlü"],
      ["snoozy", "Events/PoolParty/EM_Pool_Party_Poro_01_Inventory.png", "poro sleep relax", "uykucu poro"],
      ["bright", "Events/AramMayhem/5048_So_Bright_Inventory.png", "poro firecracker bang", "poro havai fişek patlayıcı"],
      ["sendhelp", "Events/AramMayhem/5050_Pls_Send_Help_Inventory.png", "help", "yardım imdat"],
      ["vamporo", "Events/Harrowing/Event_Harrowing_Vamporo_Inventory.png", "vampire poro halloween", "vampir poro"],
      ["pororide", "Champions/Neeko/EM_Neeko_Poro_Inventory.png", "neeko poro", "poro neeko"],
      ["letcook", "Events/KDA/5218_Let_Him_Cook_Inventory.ACCESSORIES_16_22.png", "cook", "bırak pişirsin"],
      ["pengu", "Events/PoolParty/EM_Pool_Party_Pengu_01_Inventory.png", "penguin pool relax", "penguen havuz keyif"],
      ["coolpengu", "Events/Arcade/EM_Events_Arcade_Dpengu_Anim_Inventory.png", "penguin glasses", "havalı penguen gözlük"],
      ["cheers", "Rewards/TFTBattlepass/EM_BATTLEPASS_GOODPENGU_Inventory.png", "penguin drink", "şerefe penguen"],
      ["firepengu", "Rewards/TFTBattlepass/EM_TFT_CANT_TOUCH_THIS_Inventory.png", "penguin fire", "ateş penguen"],
    ],
  },
  {
    id: "yes",
    label: tk("Nice and Yes"),
    list: [
      ["teemo", "Champions/Teemo/Teemo_Happy_Cheers_Inventory.png", "thumbs up", "onay başparmak"],
      ["lux", "Champions/Lux/Lux_Happy_Cheerful_Inventory.png", "thumbs up nice", "güzel onay"],
      ["approve", "HallofLegends/4537_HoL_2_LeBlanc_Thumbs_Up_Inventory.png", "leblanc yes", "onaylıyorum leblanc"],
      ["perfect", "Champions/Fiora/Fiora_Happy_Cheers_Inventory.png", "fiora ok", "mükemmel tamam fiora"],
      ["okeydokey", "Events/AprilFools/5061_okey_dokey_Inventory.png", "ok fine", "tamamdır"],
      ["ok", "Champions/Rammus/EM_Rammus_Ok_Inventory.png", "rammus okay", "tamam rammus"],
      ["draven", "Events/AprilFools/EM_Event_AprilFools_Dravenhead_Inventory.png", "draven approves", "draven onaylıyor"],
      ["niceone", "Events/SpiritBlossom/4897_Nice_One_Inventory.png", "good job", "güzeldi aferin"],
      ["greatjob", "Champions/Kayne/4695_Great_Job_Inventory.png", "kayn clap", "aferin kayn"],
      ["chefskiss", "Events/AprilFools/5067_chefs_kiss_Inventory.png", "delicious perfect", "nefis enfes"],
      ["perfection", "Champions/Jhin/4689_Artistic_Perfection_Inventory.png", "jhin art", "sanat jhin"],
      ["nailedit", "Champions/Jinx/EM_Jinx_Nailed_It_Inventory.png", "jinx yes", "işte bu jinx"],
      ["garen", "Champions/Garen/Garen_Happy_Proud_Inventory.png", "proud", "gururlu"],
      ["gigachad", "Champions/KSante/EM_GIGA_KSANTE_Inventory.png", "ksante", "ksante havalı"],
      ["bigbrain", "Champions/Karma/EM_KARMA_GALAXYBRAIN_Inventory.png", "karma smart outplay", "zeki akıl karma"],
      ["easy", "Champions/Ezreal/Em_Ezreal_EasyEZ_01_Inventory.png", "ezreal ez", "kolay ezreal"],
      ["ggez", "Events/KDA/5210_GG_EZ_Inventory.ACCESSORIES_16_22.png", "good game easy", "kolay oyun"],
      ["gg", "Events/Valentines/EM_Events_Valentines_Heart_01_Inventory.png", "good game heart", "iyi oyun kalp"],
      ["micdrop", "Champions/Akali/EM_Akali_MicDrop_Inventory.png", "akali done", "mikrofon akali"],
      ["dealwithit", "Champions/Graves/EM_Graves_DealWithIt_Inventory.png", "graves cool", "havalı gözlük graves"],
      ["business", "Events/AprilFools/5062_back_to_business_Inventory.png", "work", "iş başına"],
      ["stonks", "Events/Demacia/5033_Lightshield_Stonks_Inventory.png", "jarvan rich", "yükseliş jarvan"],
      ["plan", "Champions/Vayne/Vayne_Happy_Taunt_Inventory.png", "vayne calculated", "plan hesap vayne"],
      ["smug", "Champions/Darius/Darius_Angry_Smile_Inventory.png", "darius grin", "sırıtış darius"],
      ["flex", "Events/Pride/4234_Flex_Inventory.png", "strong muscle", "kas güçlü"],
    ],
  },
  {
    id: "love",
    label: tk("Love"),
    list: [
      ["braum", "Champions/Braum/Braum_Happy_Heart_Inventory.png", "heart love", "kalp sevgi"],
      ["wink", "Champions/Ahri/Ahri_Love_Wink_02_Inventory.png", "ahri heart love", "göz kırpma kalp ahri"],
      ["hearts", "Champions/Skarner/4697_Hearts_Inventory.png", "love", "kalpler sevgi"],
      ["charmed", "Events/BlakRose/4804_Gentleman_Thief_Inventory.png", "heart wukong love", "kalp wukong"],
      ["rock", "Events/Valentines/EM_Events_Valentines_ILoveYou_01_Inventory.png", "love you evelynn", "seni seviyorum"],
      ["hearthands", "Events/KDA/5212_Heart_Hands_Inventory.ACCESSORIES_16_22.png", "love kpop", "kalp el sevgi"],
      ["loveit", "Champions/Neeko/EM_Neeko_Rainbow_Inventory.png", "neeko omg", "bayıldım neeko"],
      ["uwu", "Champions/Nami/EM_NAMI_IJ_Inventory.png", "nami cute", "nami tatlı"],
      ["flustered", "Events/SpiritBlossom/4896_Flustered_Inventory.png", "shy blush", "şaşkın utangaç"],
      ["supershy", "Events/Winterblessed/4437_Super_Shy_Inventory.png", "shy", "çok utangaç"],
      ["pwease", "Events/SpiritBlossom/Emote_SpiritBlossom_Hushtail_Inventory.png", "please", "lütfen"],
      ["brokenheart", "Events/Valentines/EM_Events_Valentines_BrokenHeart_01_Inventory.png", "heart broken", "kırık kalp"],
    ],
  },
  {
    id: "happy",
    label: tk("Laughing and Happy"),
    list: [
      ["haha", "Champions/JarvanIV/4688_Kingly_Laugh_Inventory.png", "laugh king", "kahkaha gülme"],
      ["hehe", "Champions/Udyr/4701_Hearty_Laugh_Inventory.png", "laugh udyr", "gülme"],
      ["lol", "Champions/Corki/4684_Lima_Oscar_Lima_Inventory.png", "corki laugh", "corki gülme"],
      ["yay", "Champions/Lulu/Lulu_Happy_Cheerful_Inventory.png", "lulu happy", "yaşasın mutlu"],
      ["squee", "Champions/Zed/EM_Zed_Delighted_Inventory.png", "zed happy", "sevinç zed"],
      ["teehee", "Champions/Ashe/Ashe_TeeHee_Inventory.png", "ashe laugh oops", "kıkır ashe"],
      ["ohboy", "Champions/KhaZix/EM_Khazix_Happy_Inventory.png", "khazix happy", "khazix mutlu"],
      ["youfell", "Champions/Neeko/EM_Neeko_Funny_Inventory.png", "neeko laugh", "düştün neeko"],
      ["catchme", "Champions/Jinx/Jinx_Meme_Taunt_Inventory.png", "jinx run", "yakalarsan jinx"],
      ["boom", "Champions/Ziggs/Ziggs_Happy_Cheers_Inventory.png", "ziggs explode", "patlama"],
      ["jinx", "Events/Project/EM_PROJECT_Jinx_Happy_Inventory.png", "thumbs up", "onay"],
      ["thisisfun", "Events/PANDEMONIUM/5078_This_Is_Fun_Inventory.png", "fun", "eğlenceli"],
      ["grooving", "Events/SpaceGroove/SpaceGroove_Lux_Emote_Inventory.png", "dance lux", "dans lux"],
      ["blep", "Events/LunarRevel/EM_LunarRevel_TahmKench_Blep_Inventory.png", "tongue tahm kench", "dil tahm kench"],
      ["pig", "Events/LunarRevel/EM_LunarRevel_GoldenPig_Inventory.png", "squeal lucky", "domuz şans"],
      ["capybara", "Events/SpiritBlossom/Onsen/4900_Cozybara_Inventory.png", "cozy relax", "kapibara keyif"],
      ["urf", "Events/AprilFools/EM_Event_AprilFools_TyrantUrf_Inventory.png", "urf manatee crown king", "urf deniz ayısı kral"],
      ["dongers", "Events/AprilFools/EM_Event_AprilFools_RaiseEmUp_Inventory.png", "heimerdinger raise", "heimerdinger"],
      ["gotcha", "Events/AprilFools/EM_AF_TRISTANA_Inventory.png", "tristana got you", "yakaladım tristana"],
    ],
  },
  {
    id: "wow",
    label: tk("Surprised and Asking"),
    list: [
      ["omg", "MemeEmotes/Wheel_Rework/4219_WOW_Inventory.png", "wow surprised seraphine", "vay şaşkın"],
      ["shock", "Champions/Riven/Riven_Angry_Battle_Bunny_Mad_Inventory.png", "riven bunny", "şok tavşan"],
      ["gosh", "Champions/Nunu/EM_Nunu_Shocked_Inventory.png", "nunu surprised", "vay nunu"],
      ["yikes", "Champions/Sona/EM_Sona_Yikes_Inventory.png", "sona oops", "eyvah sona"],
      ["what", "HallofLegends/4536_HoL_1_Zed_What_Was_That_Inventory.png", "zed question", "ne soru"],
      ["confused", "Champions/Blitzcrank/Blitzcrank_Sad_Confused_Inventory.png", "blitzcrank question", "kafası karışık soru"],
      ["butwhy", "Events/Odyssey/EM_Odyssey_Sona_Inventory.png", "why", "ama neden"],
      ["serious", "Champions/Leona/EM_Leona_Concerned_Inventory.png", "leona really", "ciddi misin leona"],
      ["kidding", "Champions/Sylas/EM_Sylas_AreYouKidding_Inventory.png", "sylas really", "şaka mı sylas"],
      ["think", "Champions/Rhaast/4694_Think_Kayne_Think_Inventory.png", "kayn thinking", "düşün kayn"],
      ["detective", "Events/AramMayhem/5088_Supersleuth_Inventory.png", "search clue", "dedektif ipucu"],
      ["reading", "Events/Classic/5130_Reading_Up_Inventory.png", "book nerd", "okuma kitap"],
      ["iforget", "Champions/Xerath/4703_I_Forget_Inventory.png", "xerath forgot", "unuttum xerath"],
      ["surprise", "Events/Odyssey/EM_Malphite_Odyssey_Inventory.png", "malphite", "sürpriz malphite"],
      ["crab", "Events/PoolParty/EM_Pool_Party_Crab_01_Inventory.png", "scuttle shocked", "yengeç şok"],
      ["trembling", "Events/PANDEMONIUM/5077_Im_Trembling_Inventory.png", "scared", "titriyorum korku"],
      ["stars", "Events/Classic/5131_Seeing_Stars_Inventory.png", "dizzy stun", "sersem yıldız"],
      ["notme", "Events/AprilFools/5065_definitely_not_Inventory.png", "definitely not innocent", "kesinlikle ben değilim"],
      ["loading", "Events/AramMayhem/5090_Loading_Inventory.png", "wait", "yükleniyor bekle"],
    ],
  },
  {
    id: "angry",
    label: tk("Angry and Sad"),
    list: [
      ["angry", "Champions/Alistar/Angry_Alistar_Inventory.png", "alistar mad", "kızgın sinirli"],
      ["howdareyou", "Events/AprilFools/EM_AF_VEIGAR_Inventory.png", "veigar angry", "ne cüret veigar kızgın"],
      ["flushed", "Events/AramMayhem/5092_Flushed_Fuss_Inventory.png", "syndra angry fuming", "kızgın öfke syndra"],
      ["grouchy", "Champions/Poppy/Poppy_Meme_Taunt_Inventory.png", "poppy angry", "huysuz poppy"],
      ["dislike", "Champions/Yuumi/EM_Yuumi_Angry_Inventory.png", "yuumi cat no", "beğenmedim yuumi"],
      ["no", "MemeEmotes/Wheel_Rework/4222_No_Inventory.png", "nope", "hayır olmaz"],
      ["couldyounot", "Champions/Teemo/4705_Could_You_Not_Inventory.png", "teemo stop", "yapmasan teemo"],
      ["comeatme", "Champions/Yasuo/Yasuo_Meme_Taunt_Inventory.png", "yasuo fight", "gelsene yasuo"],
      ["eyeroll", "Events/TrueDamage/5202_Royal_EyeRoll_Inventory.ACCESSORIES_16_21.png", "whatever", "göz devirme"],
      ["bored", "Champions/Jinx/EM_Jinx_Bored_Inventory.png", "jinx lame", "sıkıldım jinx"],
      ["stabby", "MemeEmotes/Wheel_Rework/4216_Stabby_Crabby_Inventory.png", "crab knife", "yengeç bıçak"],
      ["cry", "Champions/Amumu/Amumu_Sad_Crying_Inventory.png", "amumu sad", "ağlama üzgün"],
      ["tears", "Champions/Ezreal/Em_Ezreal_Crying_01_Inventory.png", "ezreal cry laugh", "gözyaşı ezreal"],
      ["mesad", "Events/SpaceGroove/SpaceGroove_Nasus_Emote_Inventory.png", "sad nasus no talk", "üzgün nasus"],
      ["pout", "Champions/Gnar/Gnar_Sad_Pout_Inventory.png", "gnar sad", "küskün üzgün"],
      ["pouty", "Champions/Yunara/4893_Pouty_Inventory.png", "yunara", "somurtkan"],
      ["reindeer", "Events/Snowdown/Event_Snowdown_Reindeer_Sad_Inventory.png", "sad", "geyik üzgün"],
      ["imokay", "Events/AramMayhem/5093_Its_Okay_Im_Okay_Inventory.png", "fine sad", "iyiyim üzgün"],
      ["everythingokay", "Champions/Soraka/EM_Soraka_Calm_Inventory.png", "soraka calm", "her şey yolunda"],
      ["itis", "Champions/Kalista/4690_It_Is_What_It_Is_Inventory.png", "it is what it is", "yapacak bir şey yok"],
    ],
  },
  {
    id: "hello",
    label: tk("Hello and Goodbye"),
    list: [
      ["hello", "Champions/Velkoz/Velkoz_Happy_Greetings_Inventory.png", "velkoz hi", "selam merhaba"],
      ["hiya", "Events/SpiritBlossom/Emote_Mushroom_Inventory.png", "hi mushroom", "selam mantar"],
      ["howdy", "Champions/Lucian/EM_Lucian_Hat_Inventory.png", "lucian hello", "selam lucian"],
      ["peace", "Events/SpaceGroove/EM_SpaceGroove_Emote_Toofers_Inventory.png", "bye peace out", "barış görüşürüz"],
      ["bye", "Champions/Zoe/EM_Zoe_Goodbye_Inventory.png", "zoe goodbye", "hoşça kal güle güle"],
      ["gottarun", "Champions/Ezreal/Em_Ezreal_GottaRun_01_Inventory.png", "ezreal run", "kaçmam lazım ezreal"],
      ["letsgo", "Champions/LeeSin/LeeSin_Happy_Cheers_Inventory.png", "lee sin lets do this", "hadi lee sin"],
      ["shh", "Events/LunarRevel/EM_Events_LunarRevel_Wukong_01_Inventory.png", "quiet secret", "sus sessiz"],
      ["sleep", "Champions/Reksai/4693_Monster_Sleep_Inventory.png", "tired zzz", "uyku yorgun"],
      ["rip", "Events/Harrowing/grave_Inventory.png", "dead grave", "mezar öldü"],
      ["gameover", "Events/Arcade/EM_Events_Arcade_3_Inventory.png", "end lost", "oyun bitti"],
      ["ko", "Events/Arcade/EM_ARCADE_KO_Inventory.png", "knockout", "nakavt"],
    ],
  },
  {
    id: "food",
    label: tk("Food and Drink"),
    list: [
      ["tea", "Champions/Caitlyn/Caitlyn_Happy_Greetings_Inventory.png", "caitlyn", "çay"],
      ["coffee", "Events/Winterblessed/4440_Brooding_With_A_Beverage_Inventory.png", "mug", "kahve"],
      ["cocoa", "Events/Snowdown/Event_Snowdown_Monkey_Greedy_Inventory.png", "wukong hot chocolate", "sıcak çikolata wukong"],
      ["baguette", "Events/AprilFools/5063_trois_baguettes_Inventory.png", "bread", "baget ekmek"],
      ["bigbite", "Events/AprilFools/5072_Big_Bite_Inventory.png", "eat food", "lokma yemek"],
      ["eat", "Events/LNY/EM_EAT_IT_WHILE_ITS_HOT2_Inventory.png", "cat hungry food", "yemek kedi aç"],
      ["hungry", "Champions/Briar/EM_Briar_Emote_Inventory.png", "briar eat", "aç briar"],
      ["chomp", "Champions/Trundle/4699_Chomp_Inventory.png", "trundle bite", "ısırık trundle"],
      ["popcorn", "Champions/Milio/4169_Popcorn_OwO_Inventory.png", "milio watch", "patlamış mısır milio"],
      ["cooking", "Champions/Rumble/4696_Now_Were_Cookin_Inventory.png", "rumble cook", "pişiyor rumble"],
      ["toast", "Champions/Yuumi/EM_Yuumi_Toast_Inventory.png", "yuumi cat bread", "yuumi kedi ekmek"],
      ["gingerbread", "Events/Snowdown/Event_Snowdown_Nice_BraumBread_Inventory.png", "cookie christmas braum", "kurabiye yılbaşı"],
      ["shark", "Events/AramMayhem/5091_Shark_Snack_Inventory.png", "snack", "köpek balığı"],
      ["brainfreeze", "Events/Winterblessed/EM_BRAIN_FREEZE_Inventory.png", "cold ice", "beyin donması soğuk"],
    ],
  },
  {
    id: "more",
    label: tk("And More"),
    list: [
      ["yuumi", "Champions/Yuumi/EM_Yuumi_Happy_Inventory.png", "cat happy", "kedi mutlu"],
      ["catbox", "Events/AprilFools/5064_pop_goes_the_kitty_Inventory.png", "cat kitty", "kedi kutu"],
      ["meow", "Events/AprilFools/4849_Meeeoooow_Inventory.png", "cat", "miyav kedi"],
      ["scaredcat", "Champions/Yuumi/EM_Yuumi_Nervous_Inventory.png", "yuumi never again", "yuumi korku"],
      ["bunny", "Champions/Aurora/4561_Small_Rabbit_Inventory.png", "aurora rabbit", "tavşan aurora"],
      ["smol", "Champions/Smolder/EM_Smol_Inventory.png", "smolder small dragon", "küçük ejderha smolder"],
      ["baron", "Events/Classic/5191_Lil_Baron_Inventory.ACCESSORIES_16_20.png", "nashor", "baron nashor"],
      ["damage", "Events/Classic/5125_Tons_Of_Damage_Inventory.png", "tons of damage trinity", "hasar"],
      ["singed", "Events/Classic/5127_Caution_Singed_Inventory.png", "dont chase", "kovalama"],
      ["topisland", "MemeEmotes/Wheel_Rework/4220_Abandoned_Top_Island_Inventory.png", "top lane alone", "üst koridor ada yalnız"],
      ["hot", "MemeEmotes/Wheel_Rework/4218_Getting_Hot_In_Here_Inventory.png", "fire", "sıcak ateş"],
      ["playtime", "Events/AprilFools/5066_playtime_Inventory.png", "play", "oyun zamanı"],
      ["catchthis", "Champions/Zeri/5011_Catch_This_Inventory.png", "zeri", "yakala zeri"],
      ["gift", "Events/LNY/4473_A_Gift_For_You_Inventory.png", "present", "hediye"],
      ["pumpkin", "Events/Harrowing/Event_Harrowing_Pumpkin_Inventory.png", "halloween", "bal kabağı cadılar bayramı"],
      ["snowbells", "Events/Snowdown/Event_Snowdown_Jinglebells_01_Inventory.png", "christmas bells", "yılbaşı çan"],
    ],
  },
];

export const EMOTE_GROUPS: { id: string; label: string; list: ChatEmote[] }[] = GROUPS.map((g) => ({
  ...g,
  list: g.list.map(([code, path, en, tr]) => ({ code, url: lcuAssetUrl(FOLDER + path)!, en, tr })),
}));
export const CHAT_EMOTES: ChatEmote[] = EMOTE_GROUPS.flatMap((g) => g.list);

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

/** How many emoji and emotes a message is made of when it holds nothing else and at most three, which are shown larger; else 0. */
export function bigEmoji(text: string): number {
  const parts = splitEmotes(text);
  let n = 0;
  for (const p of parts) {
    if (typeof p !== "string") n++;
    else {
      const rest = p.replace(/\p{Extended_Pictographic}(\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu, () => (n++, ""));
      if (rest.trim()) return 0;
    }
  }
  return n <= 3 ? n : 0;
}
