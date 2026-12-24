// The emoji of the chat's picker, by group, each with words to find it by in English and Turkish.
// Only ones Windows 10 draws too, so nobody receives an empty box; no flags (Windows has none).
import { tk } from "@/i18n";
import { CHAT_EMOTES, type ChatEmote } from "./chatEmotes";

export interface Emoji {
  char: string;
  en: string;
  tr: string;
}

export interface EmojiGroup {
  id: string;
  label: string;
  /** Drawn on the group's tab. */
  icon: string;
  list: Emoji[];
}

const read = (lines: string): Emoji[] =>
  lines
    .trim()
    .split("\n")
    .map((l) => {
      const [char = "", en = "", tr = ""] = l.split("|");
      return { char, en, tr };
    });

export const EMOJI_GROUPS: EmojiGroup[] = [
  {
    id: "faces",
    label: tk("Faces"),
    icon: "😀",
    list: read(`
😀|grinning happy|sırıtan mutlu
😄|smile happy|gülümseme mutlu
😁|beaming grin|sırıtış
😆|laughing|kahkaha gülme
😅|nervous sweat laugh|terli gülme
😂|joy tears laugh|gözyaşı gülme kahkaha
🤣|rofl laugh floor|yerlere yatan gülme
🙂|slight smile|hafif gülümseme
🙃|upside down|baş aşağı
😉|wink|göz kırpma
😊|blush smile|utangaç gülümseme
😇|angel innocent halo|melek masum
🥰|love hearts|aşk kalpler sevgi
😍|heart eyes love|kalp göz aşk
🤩|star struck wow|yıldız göz hayran
😘|kiss|öpücük
😋|yum tasty|lezzetli
😛|tongue|dil
😜|crazy wink tongue|çılgın dil
🤪|zany crazy|çılgın deli
🤑|money|para
🤗|hug|sarılma
🤭|oops giggle|kıkırdama
🤫|quiet shush|sessiz sus
🤔|thinking hmm|düşünme hmm
🤐|zipper mouth|fermuar ağız
🤨|raised eyebrow|kaş kaldırma şüphe
😐|neutral|nötr
😑|expressionless|ifadesiz
😶|no mouth|ağızsız
😏|smirk|pis sırıtış
😒|unamused|hoşnutsuz
🙄|roll eyes|göz devirme
😬|grimace awkward|diş gıcırdatma garip
😌|relieved calm|rahat huzurlu
😔|pensive sad|düşünceli üzgün
😪|sleepy|uykulu
😴|sleeping zzz|uyuyan uyku
🤤|drool|salya
🤒|sick fever|hasta ateş
🤢|nauseated|midesi bulanan
🤮|vomit|kusma
🥵|hot|sıcak
🥶|cold freezing|soğuk donma
🥴|woozy|sersem
😵|dizzy|baş dönmesi
🤯|mind blown explode|beyin patlaması
🤠|cowboy|kovboy
🥳|party|parti kutlama
😎|cool sunglasses|havalı gözlük
🤓|nerd|inek
🧐|monocle|tek gözlük
😕|confused|kafası karışık
🙁|frown sad|üzgün
😮|surprised open mouth|şaşkın
😳|flushed|kızarmış utanmış
🥺|pleading please|yalvaran lütfen
😨|fearful scared|korku
😰|anxious sweat|endişeli
😢|cry sad|ağlama üzgün
😭|sob crying|hüngür ağlama
😱|scream|çığlık
😞|disappointed|hayal kırıklığı
😩|weary tired|bitkin yorgun
😫|tired|yorgun
🥱|yawn bored|esneme sıkılmış
😤|triumph huff|burnundan soluma
😡|angry mad|kızgın sinirli
😠|angry|kızgın
🤬|swearing curse|küfür
😈|devil smile|şeytan
👿|angry devil|kızgın şeytan
💀|skull dead|kuru kafa ölü
💩|poop|kaka
🤡|clown|palyaço
👻|ghost|hayalet
👽|alien|uzaylı
🤖|robot|robot
`),
  },
  {
    id: "hands",
    label: tk("Hands and people"),
    icon: "👍",
    list: read(`
👍|thumbs up like yes|beğeni onay evet
👎|thumbs down dislike no|beğenmeme hayır
👌|ok|tamam
✌️|victory peace|zafer barış
🤞|fingers crossed luck|şans dileme
🤟|love you|seni seviyorum
🤘|rock horns|rock
🤙|call me|ara beni
👈|left|sol
👉|right|sağ
👆|up|yukarı
👇|down|aşağı
☝️|one point|bir işaret
✋|hand stop|el dur
👋|wave hello bye|el sallama selam merhaba
👊|fist bump punch|yumruk
✊|raised fist|yumruk
👏|clap|alkış
🙌|raised hands celebrate|kutlama eller
👐|open hands|açık eller
🤝|handshake deal|el sıkışma anlaşma
🙏|please thanks pray|lütfen teşekkür dua
💪|strong muscle|güçlü kas
🖕|middle finger|orta parmak
👀|eyes look|gözler bak
🧠|brain|beyin
👶|baby|bebek
🤦|facepalm|yüzünü kapatma
🤷|shrug|omuz silkme bilmem
🙋|raise hand me|el kaldırma ben
🙅|no gesture|hayır olmaz
🏃|run|koşma kaç
💃|dance|dans
🕺|dance man|dans
👑|crown king|taç kral
`),
  },
  {
    id: "hearts",
    label: tk("Hearts and signs"),
    icon: "❤️",
    list: read(`
❤️|red heart love|kırmızı kalp sevgi
🧡|orange heart|turuncu kalp
💛|yellow heart|sarı kalp
💚|green heart|yeşil kalp
💙|blue heart|mavi kalp
💜|purple heart|mor kalp
🖤|black heart|siyah kalp
🤍|white heart|beyaz kalp
💔|broken heart|kırık kalp
💕|two hearts love|iki kalp aşk
💖|sparkling heart|parlak kalp
💘|arrow heart cupid|oklu kalp
💯|hundred perfect|yüz mükemmel
💢|anger|öfke
💥|boom collision|patlama
💫|dizzy star|baş dönmesi yıldız
💦|sweat water|ter su
💨|dash fast|hızlı
💤|sleep zzz|uyku
💬|speech message|konuşma mesaj
✅|check yes done|onay evet tamam
❌|cross no|çarpı hayır
❓|question|soru
❗|exclamation|ünlem
⚠️|warning|uyarı dikkat
🚫|forbidden no|yasak
⭐|star|yıldız
✨|sparkles|parıltı
⚡|lightning|yıldırım şimşek
🔥|fire lit|ateş
❄️|snowflake cold|kar soğuk
🌈|rainbow|gökkuşağı
☀️|sun|güneş
🌙|moon night|ay gece
`),
  },
  {
    id: "play",
    label: tk("Games and things"),
    icon: "🎮",
    list: read(`
🎮|game controller|oyun kolu
🕹️|joystick|oyun kolu
🎯|target dart|hedef
🎲|dice|zar
🏆|trophy win|kupa zafer
🥇|gold medal first|altın madalya birinci
🥈|silver medal second|gümüş madalya ikinci
🥉|bronze medal third|bronz madalya üçüncü
⚽|football soccer|futbol top
🏀|basketball|basketbol
🎉|party celebrate|kutlama parti
🎊|confetti|konfeti
🎂|birthday cake|doğum günü pasta
🎁|gift present|hediye
🎄|christmas tree|yılbaşı ağacı
🎃|pumpkin halloween|bal kabağı
⚔️|swords fight|kılıç savaş
🗡️|dagger|hançer
🛡️|shield tank|kalkan
🏹|bow arrow|yay ok
💣|bomb|bomba
🔮|crystal ball|kristal küre
💎|gem diamond|elmas
💰|money bag gold|para altın
⏰|alarm clock|çalar saat
⏳|hourglass wait|kum saati bekle
🎧|headphones|kulaklık
🎤|microphone|mikrofon
🎵|music note|müzik nota
📱|phone|telefon
💻|laptop computer|bilgisayar
🖥️|desktop computer|bilgisayar
💡|idea light|fikir ampul
📌|pin|raptiye
🔔|bell|zil
🔒|lock|kilit
🚀|rocket|roket
🚗|car|araba
✈️|plane|uçak
🏠|house home|ev
`),
  },
  {
    id: "nature",
    label: tk("Animals and food"),
    icon: "🐱",
    list: read(`
🐱|cat|kedi
😹|cat joy laugh|gülen kedi
😿|crying cat|ağlayan kedi
🐶|dog|köpek
🦊|fox|tilki
🐻|bear|ayı
🐼|panda|panda
🐨|koala|koala
🐯|tiger|kaplan
🦁|lion|aslan
🐮|cow|inek
🐷|pig|domuz
🐸|frog|kurbağa
🐵|monkey|maymun
🙈|see no evil monkey|görmedim maymun
🙉|hear no evil monkey|duymadım maymun
🙊|speak no evil monkey|söylemedim maymun
🐔|chicken|tavuk
🐧|penguin|penguen
🦆|duck|ördek
🦅|eagle|kartal
🦉|owl|baykuş
🐺|wolf|kurt
🐴|horse|at
🦄|unicorn|tek boynuzlu at
🐝|bee|arı
🕷️|spider|örümcek
🐢|turtle|kaplumbağa
🐍|snake|yılan
🐉|dragon|ejderha
🐙|octopus|ahtapot
🦈|shark|köpek balığı
🐀|rat|sıçan fare
🐐|goat best|keçi
🌹|rose|gül
🍀|clover luck|yonca şans
🍄|mushroom teemo|mantar teemo
🍎|apple|elma
🍌|banana|muz
🍉|watermelon|karpuz
🍑|peach|şeftali
🍆|eggplant|patlıcan
🌶️|pepper hot|biber acı
🍕|pizza|pizza
🍔|burger|hamburger
🍟|fries|patates kızartması
🥙|kebab wrap|döner dürüm
🍗|chicken leg|tavuk but
🍿|popcorn|patlamış mısır
🍩|donut|donut
🍪|cookie|kurabiye
🍫|chocolate|çikolata
🧂|salt salty|tuz
☕|coffee tea|kahve çay
🍺|beer|bira
🍻|cheers beers|şerefe bira
🥂|cheers champagne|şerefe şampanya
🍷|wine|şarap
`),
  },
];

/** Compares words without case or Turkish marks, so "gulme" finds "gülme". */
const plain = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i");

/** Every word typed must begin a word of the entry, in either language. */
function matches(words: string[], entry: string): boolean {
  const has = plain(entry).split(" ");
  return words.every((w) => has.some((h) => h.startsWith(w)));
}

export function searchEmoji(query: string): { emotes: ChatEmote[]; emoji: Emoji[] } {
  const words = plain(query).replace(/:/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return { emotes: [], emoji: [] };
  return {
    emotes: CHAT_EMOTES.filter((e) => matches(words, `${e.code} ${e.en} ${e.tr}`)),
    emoji: EMOJI_GROUPS.flatMap((g) => g.list).filter((e) => matches(words, `${e.en} ${e.tr}`)),
  };
}

const BY_CHAR = new Map(EMOJI_GROUPS.flatMap((g) => g.list).map((e) => [e.char, e]));
export const emojiOf = (char: string): Emoji | null => BY_CHAR.get(char) ?? null;

/** `text` put where the cursor is (in place of what is selected); null when it doesn't fit. */
export function insertAt(value: string, start: number, end: number, text: string, max = Infinity): { value: string; cursor: number } | null {
  const next = value.slice(0, start) + text + value.slice(end);
  return next.length > max ? null : { value: next, cursor: start + text.length };
}
