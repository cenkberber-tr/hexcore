// The client's old login screens with their music, from the alpha (2009) to Worlds 2021, newest
// last. The files themselves are gone from Riot's servers; the videos are on YouTube (nearly all
// on the League of Legends channel) and play in YouTube's own embedded player
// (shell/youtubePlayers.ts). Later champion themes are slideshows, not login screens: left out.
// Names and order from the League of Legends wiki, each video checked on 2026-12-20.
import { t, tk } from "@/i18n";

export interface OldLogin {
  /** The YouTube video. */
  id: string;
  name: string;
  year: number;
  /** The skin it is about: the game data has its name in every language. */
  skin?: number;
  /** How far to zoom so black bars in the video fall outside the window. */
  zoom: number;
  image: string;
  thumb: string;
}

type Row = [id: string, name: string, year: number, more?: { zoom?: number; skin?: number }];

const ROWS: Row[] = [
  ["K0nWkdf705I", "Alpha and Beta", 2009],
  ["8dnmCJbmfxY", "Season One", 2010],
  ["j5Uv1K_CmNw", "Harrowing 2010", 2010],
  ["tZDj_sS-Gf8", "Snowdown 2010", 2010],
  ["MFFFblRv54g", "Dominion", 2011],
  ["q41PxYlsQtI", "Haunting Nocturne", 2011, { skin: 56004 }],
  ["97TYLXi59OA", "Surprise Party Fiddlesticks", 2011, { skin: 9006 }],
  ["SgVxKT7Dm58", "Snowdown 2011", 2011],
  ["cUhnTbmvpsY", "Lunar Revel 2012", 2012],
  ["0zuUxjv2bb4", "Lulu, the Fae Sorceress", 2012],
  ["83s03_rSjRs", "Hecarim, the Shadow of War", 2012],
  ["1Tnx6eNCH7Q", "Gatekeeper Galio", 2012, { skin: 3004 }],
  ["J4ZE-lFqf4w", "Varus, the Arrow of Retribution", 2012],
  ["upgwV0pIpXY", "Darius, the Hand of Noxus", 2012],
  ["H1xHayXetLU", "Draven, the Glorious Executioner", 2012],
  ["TK72r5NTDnQ", "Pulsefire Ezreal", 2012, { skin: 81005 }],
  ["OcIE8UQKXdQ", "Jayce, the Defender of Tomorrow", 2012],
  ["4ajAZG6FGWM", "Zyra, Rise of the Thorns", 2012],
  ["09IKI8utQ3g", "Battlecast Prime Cho'Gath", 2012, { skin: 31005 }],
  ["ay_o-BGVhL4", "Diana, Scorn of the Moon", 2012],
  ["0axsibJhIco", "Rengar, the Pridestalker", 2012],
  ["k73RLHTjn8A", "Syndra, the Dark Sovereign", 2012],
  ["27CRdopEhNM", "Kha'Zix, the Voidreaver", 2012],
  ["sLeT1PEI324", "World Championship 2012", 2012],
  ["skD_I-SHk30", "Elise, the Spider Queen", 2012],
  ["8kr6J2I-0qk", "Zed, the Master of Shadows", 2012],
  ["rgbKA01lSS8", "Eternum Nocturne", 2012, { skin: 56005 }],
  ["WN5OA1Qv1N4", "Nami, the Tidecaller", 2012],
  ["3-Gfn2a6tBM", "Dark Candy Fiddlesticks", 2012, { skin: 9007 }],
  ["18yK0G9hHts", "Vi, the Piltover Enforcer", 2012],
  ["bHGANyPJjYc", "Aether Wing Kayle", 2012, { skin: 10006 }],
  ["6WyH5E8Xs0c", "Thresh, the Chain Warden", 2013],
  ["drACMJveGMA", "Panda Annie", 2013, { skin: 1008 }],
  ["gZ61j3SxQPA", "Quinn, Demacia's Wings", 2013],
  ["AW2JL512dXs", "Zac, the Secret Weapon", 2013],
  ["gLuVXfZoOAk", "Lissandra, the Ice Witch", 2013],
  ["NXQdgK1VPMA", "All-Star Shanghai 2013", 2013],
  ["vsHsGLYR4WM", "Aatrox, the Darkin Blade", 2013],
  ["DGT20ihvGDU", "Spirit Guard Udyr", 2013, { skin: 77003 }],
  ["qbMCmdSEoaA", "Lucian, the Purifier", 2013],
  ["UbvSfKby2uY", "Forecast Janna", 2013, { skin: 40005 }],
  ["UY3TexiTK_c", "World Championship 2013", 2013],
  ["vd66qPdq5Vg", "World Championship 2013 Finals", 2013],
  ["JoHRzfKrdtk", "Jinx, the Loose Cannon", 2013],
  ["lVrMJepoj6A", "Pool Party", 2013],
  ["B91NcKEQAMU", "Haunted Zyra", 2013, { skin: 143002 }],
  ["LHWVpb5lQ0Y", "Infernal Nasus", 2013, { skin: 75005 }],
  ["jfgKdOlO_E4", "Yasuo, the Unforgiven", 2013],
  ["yX4TlL_egts", "Snowdown 2013", 2013],
  ["lT-DJOqn-5Y", "Season 2014", 2014],
  ["h-6wHfudAPQ", "Lunar Revel 2014", 2014],
  ["s7PafA8mrmI", "Vel'Koz, the Eye of the Void", 2014],
  ["MOCFseG4eio", "U.R.F. 2014", 2014],
  ["G6JAQD0FmDg", "Super Galaxy Rumble", 2014, { skin: 68003 }],
  ["F8cPDpXnQa0", "Braum, the Heart of the Freljord", 2014],
  ["7DpkziljhZE", "All-Star Paris 2014", 2014],
  ["LsjIDZXR-rs", "Legends of the Field", 2014],
  ["Awa7fpGmtf0", "Gnar, the Missing Link", 2014],
  ["smNA_BYDODU", "Azir, the Emperor of the Sands", 2014],
  ["XHMFp84xo64", "Shurima", 2014],
  ["4WqA61C_PDo", "World Championship 2014", 2014],
  ["vZ9nyZTvRwY", "Sion, the Undead Juggernaut", 2014],
  ["tm29vB0THXM", "Harrowing 2014", 2014],
  ["GU1bnVM6yno", "Dunkmaster Darius", 2014, { skin: 122004 }],
  ["ZM3mmUAqyA4", "Summoner's Rift", 2014],
  ["DFZJuBXufIM", "Kalista, the Spear of Vengeance", 2014],
  ["zXXdL4rHvww", "Rek'Sai, the Void Burrower", 2014],
  ["a-GoXoojXaU", "Winter Wonder Orianna", 2014, { skin: 61005 }],
  ["mUeloo_Qvrk", "Season 2015", 2015],
  ["jkWXBxaJh-g", "Firecracker Jinx", 2015, { skin: 222002 }],
  ["GOgFsAejQ0o", "DJ Sona: Ethereal", 2015],
  ["goHHknZJaIY", "DJ Sona: Concussive", 2015],
  ["AwlA2e_tFjc", "DJ Sona: Kinetic", 2015],
  ["MWHmgob5FDA", "Bard, the Wandering Caretaker", 2015],
  ["OXHx3up9nHo", "Omega Squad Teemo", 2015, { skin: 17008 }],
  ["qYIiy03eGE0", "Welcome to Planet Urf", 2015],
  ["8_OSWJeVTg0", "Ekko, the Boy Who Shattered Time", 2015],
  ["lr4EqywQGTQ", "Tahm Kench, the River King", 2015],
  ["13900aRG3hA", "Twisted Fate & Graves", 2015],
  ["eWmmpo5OsC8", "Captain Gangplank", 2015, { skin: 41007 }],
  ["vdNHYCUjDCk", "Captain Fortune", 2015, { skin: 21008 }],
  ["shIMVeI5IPE", "Gangplank, the Saltwater Scourge", 2015],
  ["YjrL3WjaSN0", "PROJECT: Yi", 2015, { skin: 11009 }],
  ["aB_DbCpFvHA", "Kindred, the Eternal Hunters", 2015],
  ["BO3XLE_eRPk", "Bit Rush", 2015],
  ["QUCPZESmUq0", "World Championship 2015 (instrumental)", 2015],
  ["O3u6M8j0e5M", "World Championship 2015", 2015],
  ["XHEu4IYXuJk", "Slayer Jinx", 2015, { skin: 222003 }],
  ["ZLhDBm2YtsU", "Illaoi, the Kraken Priestess", 2015],
  ["EiobsNAKqHU", "Dragon Trainer Tristana", 2015, { skin: 18010 }],
  ["CUl7h5QPSU0", "Snowdown 2015", 2015],
  ["yB1rg7cAI1M", "Poppy, Keeper of the Hammer", 2015],
  ["lu0fUb0PGh4", "Season 2016", 2016],
  ["NSQZqVsaKWY", "Jhin, the Virtuoso", 2016],
  ["GgLChYl614A", "Lunar Revel 2016", 2016],
  ["ApCoJeatwac", "Aurelion Sol, the Star Forger", 2016],
  ["qFmHYN7J2AY", "Mecha Zero Sion", 2016, { skin: 14005 }],
  ["2Ncmjy-HaeA", "April Fools 2016", 2016],
  ["HTj4BzF6HV4", "Taric, the Shield of Valoran", 2016],
  ["O7MwJ5WGA_A", "Taliyah, the Stoneweaver", 2016],
  ["F9WCt02ncZg", "New client (Heimerdinger)", 2016],
  ["IAIan0h85Xg", "Dark Star Thresh", 2016, { skin: 412005 }],
  ["2VxGIxJ1FdU", "MSI 2016", 2016],
  ["dsveCVCt5J4", "Ryze, the Rune Mage", 2016],
  ["3vylNCUu4eA", "PROJECT: Ashe", 2016, { skin: 22008 }],
  ["-P9zLHDUFEM", "Kled, the Cantankerous Cavalier", 2016],
  ["DYW-kEiCnJI", "Bit Rush Arcade Ahri", 2016, { skin: 103007 }],
  ["Lv85e8JgR3g", "Yorick, Shepherd of Souls", 2016],
  ["ekXfarHm6Ao", "World Championship 2016", 2016],
  ["HBjUgSX_AHo", "World Championship 2016 Finals", 2016],
  ["LBW-G57nmqA", "Ivern, the Green Father", 2016],
  ["6kEZEvMYKQY", "Star Guardian: Burning Bright", 2016],
  ["baYrNPrdSac", "Tales from the Rift", 2016],
  ["2gU_HpD0hWY", "Elementalist Lux", 2016, { skin: 99007 }],
  ["ydvz-x9MfDA", "All-Star Barcelona 2016", 2016],
  ["0GJNJ2fsFno", "Camille, the Steel Shadow", 2016],
  ["QZh5wRENttI", "Snowdown 2016", 2016],
  ["yJ9qKiAhuxQ", "Season 2017", 2017],
  ["A0lL6yaigfQ", "Lunar Revel 2017", 2017],
  ["RGssFVA3auQ", "Warwick, the Uncaged Wrath of Zaun", 2017],
  ["myEKQkKdKtQ", "Blood Moon Diana", 2017, { skin: 131011 }],
  ["CD_S0P1o9-M", "Dragonslayer Xin Zhao", 2017, { skin: 5013 }],
  ["KmvLl6WHvWM", "Galio, the Colossus", 2017],
  ["EFXrDc1gBl8", "God Fist Lee Sin", 2017, { skin: 64011 }],
  ["DDnWIjMKFAY", "MSI 2017", 2017],
  ["qBJs2uqdQUs", "Xayah & Rakan, the Rebel & the Charmer", 2017, { zoom: 1.5 }],
  ["Nc7ul2Pf1hw", "Dark Star 2017", 2017],
  ["5FGVOO2hTfI", "Pulsefire Caitlyn", 2017, { skin: 51011 }],
  ["W2nNTmampaI", "VS. 2017: Yasuo vs Riven", 2017],
  ["ymmkce2J2A8", "Honor", 2017],
  ["SO18eVlFrw8", "Darkin Kayn", 2017],
  ["x9yXC6naOPQ", "Shadow Kayn", 2017],
  ["DouvFSsgPZ0", "Omega Squad 2017", 2017],
  ["2rpfHB1LU80", "Urgot, the Dreadnought", 2017],
  ["YKzGct28Vxw", "Arcade 2017", 2017],
  ["2ZmFvQxq7I4", "Turkey Finals 2017", 2017, { zoom: 1.22 }],
  ["dngwUyqXXt8", "Ornn, the Fire Below the Mountain", 2017],
  ["_0vaA-8EXjk", "Star Guardian 2017", 2017, { zoom: 1.22 }],
  ["iNB0INbX9I0", "World Championship 2017", 2017],
  ["h98vAgTQihs", "Evelynn, Agony's Embrace", 2017],
  ["AXM-iSG-hMI", "Forge Your Path", 2017],
  ["XvmIf9CzIw8", "PROJECT: Hunters", 2017],
  ["9FrbQrM2I-g", "Zoe, the Aspect of Twilight", 2017],
  ["0knBQWj62uk", "All-Star 2017", 2017],
  ["dSNQMl16GiY", "Snowdown 2017", 2017],
  ["DF8qHS6Vpww", "Season 2018: Commencement", 2018],
  ["R7kj1wwzHpw", "Season 2018: Anticipation", 2018],
  ["ZqeIrIbKkEI", "Lunar Revel 2018", 2018],
  ["MOzVL9MY0fg", "Swain, the Noxian Grand General", 2018],
  ["3pP-Mp0cviU", "Kai'Sa, Daughter of the Void", 2018],
  ["O4ARTL54N2U", "Gun Goddess Miss Fortune", 2018, { skin: 21016 }],
  ["6-_JxiLl0Xs", "Irelia, the Blade Dancer", 2018],
  ["NpkoUen63jE", "April Fools 2018", 2018, { zoom: 1.22 }],
  ["BFH8h1KB2zw", "MSI 2018", 2018],
  ["qGSlnDr8bIo", "Clash", 2018],
  ["cHRvLl8hpqc", "Pyke, the Bloodharbor Ripper", 2018],
  ["JOla29YKiKE", "College Championship 2018", 2018, { zoom: 1.22 }],
  ["GXU77gZnShI", "VS 2018: God-King Darius", 2018, { skin: 122015 }],
  ["4sigUuZ2uIA", "VS 2018: God-King Garen", 2018, { skin: 86013 }],
  ["cqE9xy0OMKY", "Aatrox, the Darkin Blade", 2018],
  ["kwWQYz5fWf0", "Rift Rivals 2018", 2018],
  ["zoTIspKDls0", "Akali, the Rogue Assassin", 2018],
  ["0bWL8sqLbx8", "Pool Party 2018", 2018, { zoom: 1.22 }],
  ["qD2cDJZpxxQ", "Nunu & Willump, the Boy and his Yeti", 2018],
  ["x86VjS7tci8", "High Noon Lucian", 2018, { skin: 236008 }],
  ["Dy58gGFpagI", "Odyssey", 2018],
  ["NSM31U-4Eik", "Pulsefire Ezreal", 2018, { skin: 81005 }],
  ["17jydsmM3h8", "World Championship 2018", 2018],
  ["LGzchyP6I4c", "Tales from the Rift 2018", 2018, { zoom: 1.22 }],
  ["7-S7bgkqd3E", "K/DA: POP/STARS", 2018],
  ["cgqGfGT-CU8", "All-Star 2018", 2018, { zoom: 1.22 }],
  ["iRvcu5oa1EU", "Eclipse Leona", 2018],
  ["3rKhj0N_eaU", "Neeko, the Curious Chameleon", 2018],
  ["lrFxZmsiLs0", "Snowdown 2018", 2018],
  ["0cNtfaaPKGU", "Season 2019: Commencement", 2019, { zoom: 1.22 }],
  ["ACRAptyOwls", "Season 2019: Anticipation", 2019],
  ["HvvRvND2m8s", "Sylas, the Unshackled", 2019],
  ["E5fy_GswSy8", "Lunar Revel 2019", 2019],
  ["nNP-xHhknvk", "Kayle & Morgana, the Righteous & the Fallen", 2019],
  ["E9f-J-r71i8", "Cats VS Dogs", 2019],
  ["5IryyR0XRMo", "LEC Spring 2019", 2019, { zoom: 1.22 }],
  ["Rah0mtmmX-A", "Galaxy Slayer Zed", 2019, { skin: 238013 }],
  ["BvCQR7TqOGQ", "MSI 2019", 2019],
  ["lWmQ_qN2TzA", "Mid-Season Trials 2019", 2019],
  ["xNJgaUxMm8I", "College Championship 2019", 2019, { zoom: 1.22 }],
  ["TL1iTOj2K6I", "Battle Academia 2019", 2019],
  ["-evcTm1qbWM", "LCS 2019", 2019, { zoom: 1.22 }],
  ["_-ru3nPuSn8", "Mordekaiser, the Iron Revenant", 2019],
  ["mhkQ4NaNeOA", "Dark Cosmic Jhin", 2019, { skin: 202005 }],
  ["2CpCMaU-rpM", "Qiyana, Empress of the Elements", 2019],
  ["EeyPmIssreo", "Arcade 2019", 2019],
  ["EC67qmPXirs", "PROJECT: Reckoning", 2019, { zoom: 1.22 }],
  ["OfJz1ps2R54", "Star Guardian 2019", 2019, { zoom: 1.22 }],
  ["nLC2lUyy6eo", "World Championship 2019", 2019],
  ["ek-672uRnhQ", "World Championship 2020", 2020],
  ["rQal3ArvfrE", "World Championship 2021", 2021],
];

const picture = (id: string, file: string) => `https://i.ytimg.com/vi/${id}/${file}.jpg`;

export const OLD_LOGINS: OldLogin[] = ROWS.map(([id, name, year, more]) => ({
  id,
  name,
  year,
  skin: more?.skin,
  zoom: more?.zoom ?? 1,
  // Frames from the middle of the video: the cover often has its title written over it.
  image: picture(id, "maxres2"),
  thumb: picture(id, "mq2"),
}));

/**
 * The video with the sound for skins whose animated splash has none (none of them has, measured
 * 2026-12-20): Riot's own theme or login screen with the same picture where there is one, else the
 * skin's trailer, cinematic or song. Left out: Elementalist Lux and Spirit Guard Udyr, whose login
 * screens are above with another picture, and DJ Sona Ultimate Remix, which has no video by Riot.
 */
export const SKIN_VIDEOS: Record<number, string> = {
  21016: "O4ARTL54N2U", // Gun Goddess Miss Fortune: login screen
  25080: "T6O2SzonZy8", // Spirit Blossom Morgana: theme
  37006: "AwlA2e_tFjc", // DJ Sona: login screen (Kinetic)
  81005: "NSM31U-4Eik", // Pulsefire Ezreal: login screen
  82054: "V-iBklZUq-k", // Sahn-Uzal Mordekaiser: theme
  147001: "3VTkBuxU4yk", // K/DA ALL OUT Seraphine: MORE
  222060: "18tNUAv8s1M", // Arcane Fractured Jinx: trailer
  234043: "mo0uUHx-RV0", // Revenant Reign Viego: trailer
  360030: "rvaV-3qCWX4", // Soul Fighter Samira: cinematic
  875066: "2MzSM_lHy2Y", // Radiant Serpent Sett: trailer
};

/** Events and the like, a year may follow ("Snowdown 2013"). In Turkish as the client's own icons and skins call them, where it has them. */
const EVENTS = [
  tk("Alpha and Beta"),
  tk("Season One"),
  tk("Snowdown"),
  tk("Lunar Revel"),
  tk("April Fools"),
  tk("Pool Party"),
  tk("Tales from the Rift"),
  tk("Welcome to Planet Urf"),
  tk("New client (Heimerdinger)"),
  tk("Star Guardian: Burning Bright"),
  tk("Star Guardian"),
  tk("Dark Star"),
  tk("Omega Squad"),
  tk("Battle Academia"),
  tk("Shadow Kayn"),
  tk("Forge Your Path"),
  tk("Turkey Finals"),
  tk("College Championship"),
  tk("Mid-Season Trials"),
  tk("LEC Spring"),
  tk("PROJECT: Hunters"),
  tk("PROJECT: Reckoning"),
  tk("Odyssey"),
  tk("Eclipse Leona"),
  tk("Cats VS Dogs"),
  tk("Honor"),
  tk("Summoner's Rift"),
];

/**
 * Its name in the app's language: a skin's and a champion's title from the game data ("Lucian, the
 * Purifier"), Worlds, seasons and events from the translations. Songs keep their names.
 */
export function oldLoginName(name: string, titles: Map<string, string>, skinName?: string): string {
  if (skinName) return skinName;
  const titled = (champion: string) => {
    // "Nunu ve Willump" in the Turkish data.
    const own = titles.has(champion) ? champion : champion.replace(" & ", " ve ");
    const title = titles.get(own);
    return title ? `${own}, ${title}` : null;
  };
  const who = name.match(/^([^,]+), /)?.[1];
  if (who) {
    const one = titled(who);
    if (one) return one;
    const two = who.split(" & ").map(titled);
    if (two.length === 2 && two[0] && two[1]) return `${two[0]} & ${two[1]}`;
  }
  const worlds = name.match(/^World Championship (\d{4})( .*)?$/);
  if (worlds) return `${t("World Championship {year}", { year: worlds[1]! })}${worlds[2] === " Finals" ? `: ${t("Finals")}` : worlds[2] ? ` (${t("instrumental")})` : ""}`;
  const season = name.match(/^Season (\d{4})(: .*)?$/);
  if (season) return `${t("Season {year}", { year: season[1]! })}${season[2] ?? ""}`;
  const event = name.match(/^(.*?)( \d{4})?$/);
  if (event && EVENTS.includes(event[1]!)) return `${t(event[1]!)}${event[2] ?? ""}`;
  return name;
}
