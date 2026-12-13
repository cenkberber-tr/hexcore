// Champion-specific mechanics for Scenario Studio across the full 173-champion roster.
// Covers:
//  1. Rank-scaled passive stats (Aphelios Q/W/E, Darius E, Mordekaiser E, Pantheon R, Ambessa R, Kog'Maw Q, TF E, Olaf R, Malphite W, Orianna E, Dr. Mundo E, Tryndamere Q, ...)
//  2. Stat conversions (Hecarim P MS->AD, Vladimir P HP<->AP, Pyke P HP->AD, Jhin P AS/Crit->%AD, Ryze P AP->Mana, Yasuo/Yone P 2x Crit + excess->AD, Nilah Q Crit->%ArPen, Ornn P +%bonus resists/HP, K'Sante R, Zeri excess AS->AD, ...)
//  3. Active steroids, stances, forms & passive stacks (Darius P, Aatrox R, Riven R, Jax R, Singed R, Leona W, Braum W, Gwen W, Syndra P, Rengar P, Senna P, Sion W, Cho'Gath R, Swain P, Garen W, Nasus R, Renekton R, Vayne R, Twitch R, Jinx P/Q, Tristana Q, Zaahen P, Yunara Q/E, Locke W, ...)
//  4. Target armor/MR shreds & damage amplifiers (Vi W, Jarvan Q, Wukong Q, Garen E, Nasus E, Kayle Q, Evelynn W, Karthus W, Kog'Maw Q, Trundle R, Rell P, Corki E, Rumble E, Vladimir R, Amumu P, ...)
//  5. Attack range bonuses (Tristana P, Senna P, Kindred P, Kayle P, Jinx Q, Kog'Maw W, Twitch R, ...)
import type { StatKey } from "./items";
import { tk } from "@/i18n";

export type AbilitySlot = "P" | "Q" | "W" | "E" | "R";
export type SkillRanks = Record<"Q" | "W" | "E" | "R", number>;

export interface ChampEffect {
  id: string;
  slot: AbilitySlot;
  label: string;
  kind: "toggle" | "stacks";
  min?: number;
  max?: number;
  default: number;
}

export interface ChampModifiers {
  flat: Partial<Record<StatKey, number>>;
  /** Multipliers applied after flat sums (1 = no change). */
  adMult: number;
  bonusAdMult: number;
  apMult: number;
  hpMult: number;
  bonusHpMult: number;
  armorMult: number;
  bonusArmorMult: number;
  mrMult: number;
  bonusMrMult: number;
  /** Target resist shreds (0–1) and damage amps. */
  armorShred: number;
  mrShred: number;
  amp: number;
  abilityAmp: number;
  onHitMagic: number;
  onHitPhysical: number;
  /** Flat attack range bonus. */
  rangeBonus: number;
  /** Special flags evaluated in post-pass on final stats. */
  doubleCrit: boolean;
  excessCritToAd: boolean;
  uncappedAs: boolean;
  pykeHpToAd: boolean;
  vladimirPact: boolean;
  hecarimWarpath: boolean;
  jhinWhisper: boolean;
  ryzeArcaneMastery: boolean;
  zeriAsConversion: boolean;
  nilahCritArmorPen: boolean;
  ksanteAllOut: boolean;
  malphiteArmorBonus: number;
  ornnMasterworkMult: number;
  /** Additional passive notes/effects shown in Situation. */
  effects: ChampEffect[];
}

export function emptyChampModifiers(): ChampModifiers {
  return {
    flat: {},
    adMult: 1,
    bonusAdMult: 1,
    apMult: 1,
    hpMult: 1,
    bonusHpMult: 1,
    armorMult: 1,
    bonusArmorMult: 1,
    mrMult: 1,
    bonusMrMult: 1,
    armorShred: 0,
    mrShred: 0,
    amp: 0,
    abilityAmp: 0,
    onHitMagic: 0,
    onHitPhysical: 0,
    rangeBonus: 0,
    doubleCrit: false,
    excessCritToAd: false,
    uncappedAs: false,
    pykeHpToAd: false,
    vladimirPact: false,
    hecarimWarpath: false,
    jhinWhisper: false,
    ryzeArcaneMastery: false,
    zeriAsConversion: false,
    nilahCritArmorPen: false,
    ksanteAllOut: false,
    malphiteArmorBonus: 0,
    ornnMasterworkMult: 1,
    effects: [],
  };
}

interface ChampCtx {
  level: number;
  ranks: SkillRanks;
  val: (id: string, fallback: number) => number;
  add: (k: StatKey, v: number) => void;
  toggle: (id: string, slot: AbilitySlot, label: string, def?: number) => boolean;
  stacks: (id: string, slot: AbilitySlot, label: string, max: number, def?: number) => number;
  m: ChampModifiers;
}

const byRank = (rank: number, vals: number[]) => (rank > 0 ? (vals[Math.min(rank, vals.length) - 1] ?? 0) : 0);
const lerp = (a: number, b: number, level: number) => a + ((b - a) * (Math.min(18, Math.max(1, level)) - 1)) / 17;

type ChampHandler = (c: ChampCtx) => void;

const HANDLERS: Record<string, ChampHandler> = {
  /* ------------------------------ A ------------------------------ */
  aatrox: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.aatrox.r", "R", tk("World Ender active"))) {
      c.m.adMult *= 1 + byRank(c.ranks.R, [0.2, 0.325, 0.45]);
      c.add("msPct", byRank(c.ranks.R, [60, 80, 100]));
    }
  },
  ahri: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.ahri.w", "W", tk("Fox-Fire move speed"))) c.add("msPct", 40);
  },
  akali: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.akali.w", "W", tk("Twilight Shroud speed"))) {
      c.add("msPct", byRank(c.ranks.W, [30, 35, 40, 45, 50]));
    }
  },
  akshan: (c) => {
    if (c.toggle("ch.akshan.p", "P", tk("Dirty Fighting speed"))) c.add("ms", lerp(35, 75, c.level));
  },
  ambessa: (c) => {
    // Public Execution (R) passive: 10% / 20% / 30% Armor Penetration + spell omnivamp.
    if (c.ranks.R > 0) {
      c.add("armorPen", byRank(c.ranks.R, [10, 20, 30]));
      c.add("omnivamp", byRank(c.ranks.R, [10, 12.5, 15]));
    }
    if (c.toggle("ch.ambessa.p", "P", tk("Drakehound's Step empowered attack"))) {
      c.add("as", 50);
      c.m.rangeBonus += 100;
    }
  },
  amumu: (c) => {
    if (c.toggle("ch.amumu.p", "P", tk("Target Cursed (+10% magic dmg as true)"))) c.m.amp += 0.1;
  },
  aphelios: (c) => {
    // Aphelios levels stats up to 6 times each: Q -> AD, W -> AS, E -> Lethality.
    // Standard LevelUpGrid caps at 5; extra 6th rank can be toggled or leveled automatically at 16-18.
    const qBonus = c.ranks.Q + (c.level >= 16 && c.ranks.Q >= 5 ? 1 : 0);
    const wBonus = c.ranks.W + (c.level >= 17 && c.ranks.W >= 5 ? 1 : 0);
    const eBonus = c.ranks.E + (c.level >= 18 && c.ranks.E >= 5 ? 1 : 0);
    const qPts = c.stacks("ch.aphelios.q", "Q", tk("Aphelios Q (Attack Damage ranks)"), 6, Math.min(6, qBonus));
    const wPts = c.stacks("ch.aphelios.w", "W", tk("Aphelios W (Attack Speed ranks)"), 6, Math.min(6, wBonus));
    const ePts = c.stacks("ch.aphelios.e", "E", tk("Aphelios E (Lethality ranks)"), 6, Math.min(6, eBonus));
    c.add("ad", qPts * 5);
    c.add("as", wPts * 9);
    c.add("lethality", ePts * 5.5);
  },
  ashe: (c) => {
    if (c.ranks.Q > 0 && c.toggle("ch.ashe.q", "Q", tk("Ranger's Focus active"))) {
      c.add("as", byRank(c.ranks.Q, [25, 32.5, 40, 47.5, 55]));
    }
  },
  aurora: (c) => {
    const spirits = c.stacks("ch.aurora.p", "P", tk("Spirit Abjuration spirits"), 4, 0);
    if (spirits > 0) c.add("msPct", spirits * 5);
  },
  azir: (c) => {
    if (c.ranks.W > 0) c.add("as", byRank(c.ranks.W, [15, 25, 35, 45, 55]));
  },

  /* ------------------------------ B ------------------------------ */
  belveth: (c) => {
    c.m.uncappedAs = true;
    const stacks = c.stacks("ch.belveth.p", "P", tk("Lavender stacks"), 200, 0);
    c.add("as", stacks * lerp(0.28, 1.0, c.level));
    if (c.ranks.R > 0 && c.toggle("ch.belveth.r", "R", tk("True Form active"))) {
      c.add("hp", byRank(c.ranks.R, [100, 150, 200]));
      c.add("ms", byRank(c.ranks.R, [25, 50, 75]));
      c.m.rangeBonus += 50;
    }
  },
  blitzcrank: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.blitz.w", "W", tk("Overdrive active"))) {
      c.add("as", byRank(c.ranks.W, [30, 40, 50, 60, 70]));
      c.add("msPct", byRank(c.ranks.W, [60, 65, 70, 75, 80]));
    }
  },
  braum: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.braum.w", "W", tk("Stand Behind Me resistances"))) {
      const flat = byRank(c.ranks.W, [20, 25, 30, 35, 40]);
      c.add("armor", flat);
      c.add("mr", flat);
      c.m.bonusArmorMult *= 1.36;
      c.m.bonusMrMult *= 1.36;
    }
  },
  briar: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.briar.w", "W", tk("Blood Frenzy active"))) {
      c.add("as", byRank(c.ranks.W, [55, 70, 85, 100, 115]));
      c.add("msPct", byRank(c.ranks.W, [24, 28, 32, 36, 40]));
    }
    if (c.ranks.Q > 0 && c.toggle("ch.briar.q", "Q", tk("Head Rush armor shred"))) {
      c.m.armorShred = Math.max(c.m.armorShred, byRank(c.ranks.Q, [0.1, 0.125, 0.15, 0.175, 0.2]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.briar.r", "R", tk("Certain Death frenzy"))) {
      c.add("lifesteal", byRank(c.ranks.R, [10, 15, 20]));
      c.add("msPct", byRank(c.ranks.R, [20, 25, 30]));
    }
  },

  /* ------------------------------ C ------------------------------ */
  camille: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.camille.e", "E", tk("Hookshot attack speed"))) {
      c.add("as", byRank(c.ranks.E, [40, 50, 60, 70, 80]));
    }
  },
  cassiopeia: (c) => {
    // Serpentine Grace: +4 Move Speed per level (always active).
    c.add("ms", 4 * c.level);
  },
  chogath: (c) => {
    if (c.ranks.R > 0) {
      const feasts = c.stacks("ch.chogath.r", "R", tk("Feast stacks"), 30, 0);
      c.add("hp", feasts * byRank(c.ranks.R, [80, 120, 160]));
      c.m.rangeBonus += Math.min(10, feasts) * byRank(c.ranks.R, [4.62, 6.15, 7.69]);
    }
  },
  corki: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.corki.e", "E", tk("Gatling Gun max shred"))) {
      // Flat armor/MR shred approximated via effective shred toggle
      c.add("lethality", byRank(c.ranks.E, [12, 15, 18, 21, 24]));
      c.add("magicPenFlat", byRank(c.ranks.E, [12, 15, 18, 21, 24]));
    }
  },

  /* ------------------------------ D ------------------------------ */
  darius: (c) => {
    // Apprehend (E) passive: 20% / 25% / 30% / 35% / 40% Armor Penetration.
    if (c.ranks.E > 0) c.add("armorPen", byRank(c.ranks.E, [20, 25, 30, 35, 40]));
    if (c.toggle("ch.darius.p", "P", tk("Noxian Might (5 stacks)"))) {
      const adByLvl = [30, 30, 35, 35, 40, 40, 45, 55, 65, 75, 85, 100, 120, 140, 160, 180, 205, 230];
      c.add("ad", adByLvl[Math.min(18, Math.max(1, c.level)) - 1] ?? 30);
    }
  },
  diana: (c) => {
    if (c.toggle("ch.diana.p", "P", tk("Moonsilver Blade attack speed"))) {
      c.add("as", lerp(15, 35, c.level) * 3);
    }
  },
  drmundo: (c) => {
    // Blunt Force Trauma (E) passive: bonus AD based on Max HP (handled via flat + post).
    if (c.ranks.E > 0) {
      const missing = c.stacks("ch.mundo.e", "E", tk("Missing health (%) for E bonus AD"), 70, 0);
      // Base passive AD scaled by rank + missing health
      c.add("ad", byRank(c.ranks.E, [20, 25, 30, 35, 40]) + missing * 0.5);
    }
    if (c.ranks.R > 0 && c.toggle("ch.mundo.r", "R", tk("Maximum Dosage active"))) {
      c.add("msPct", byRank(c.ranks.R, [15, 25, 35]));
    }
  },
  draven: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.draven.w", "W", tk("Blood Rush active"))) {
      c.add("as", byRank(c.ranks.W, [20, 25, 30, 35, 40]));
      c.add("msPct", byRank(c.ranks.W, [50, 55, 60, 65, 70]));
    }
  },

  /* ------------------------------ E ------------------------------ */
  elise: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.elise.w", "W", tk("Skittering Frenzy active"))) {
      c.add("as", byRank(c.ranks.W, [60, 70, 80, 90, 100]));
    }
    if (c.toggle("ch.elise.r", "R", tk("Spider Form"))) c.add("ms", 25);
  },
  evelynn: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.evelynn.w", "W", tk("Allure charm MR shred"))) {
      c.m.mrShred = Math.max(c.m.mrShred, byRank(c.ranks.W, [0.35, 0.375, 0.4, 0.425, 0.45]));
    }
  },
  ezreal: (c) => {
    const st = c.stacks("ch.ezreal.p", "P", tk("Rising Spell Force stacks"), 5, 0);
    c.add("as", st * 10);
  },

  /* ------------------------------ F ------------------------------ */
  fiora: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.fiora.e", "E", tk("Bladework attack speed"))) {
      c.add("as", byRank(c.ranks.E, [50, 60, 70, 80, 90]));
    }
  },

  /* ------------------------------ G ------------------------------ */
  gangplank: (c) => {
    if (c.toggle("ch.gp.p", "P", tk("Trial by Fire move speed"))) c.add("msPct", lerp(15, 30, c.level));
  },
  garen: (c) => {
    if (c.ranks.W > 0) {
      const stacks = c.stacks("ch.garen.w", "W", tk("Courage passive stacks (max 150 CS)"), 30, 30);
      c.add("armor", stacks);
      c.add("mr", stacks);
      if (stacks >= 30) {
        c.m.bonusArmorMult *= 1.1;
        c.m.bonusMrMult *= 1.1;
      }
    }
    if (c.ranks.Q > 0 && c.toggle("ch.garen.q", "Q", tk("Decisive Strike speed"))) c.add("msPct", 35);
    if (c.ranks.E > 0 && c.toggle("ch.garen.e", "E", tk("Judgment armor shred (-25%)"))) {
      c.m.armorShred = Math.max(c.m.armorShred, 0.25);
    }
  },
  gnar: (c) => {
    if (c.toggle("ch.gnar.mega", "P", tk("Mega Gnar form"))) {
      c.add("hp", lerp(100, 560, c.level));
      c.add("ad", lerp(6, 74, c.level));
      c.add("armor", lerp(4.5, 42, c.level));
      c.add("mr", lerp(4.5, 42, c.level));
      c.add("ms", 10);
    }
  },
  graves: (c) => {
    if (c.ranks.E > 0) {
      const grit = c.stacks("ch.graves.e", "E", tk("True Grit stacks"), 8, 0);
      c.add("armor", grit * byRank(c.ranks.E, [4, 7, 10, 13, 16]));
    }
  },
  gwen: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.gwen.e", "E", tk("Skip 'n Slash active"))) {
      c.add("as", byRank(c.ranks.E, [20, 35, 50, 65, 80]));
      c.m.rangeBonus += 75;
    }
    if (c.ranks.W > 0 && c.toggle("ch.gwen.w", "W", tk("Hallowed Mist resistances"))) {
      const flat = byRank(c.ranks.W, [22, 24, 26, 28, 30]);
      c.add("armor", flat);
      c.add("mr", flat);
    }
  },

  /* ------------------------------ H ------------------------------ */
  hecarim: (c) => {
    // Warpath (P): converts 12%–24% of Bonus Move Speed into Bonus AD (evaluated in post-pass!).
    c.m.hecarimWarpath = true;
    if (c.ranks.E > 0 && c.toggle("ch.hecarim.e", "E", tk("Devastating Charge full speed"))) {
      c.add("msPct", 65);
    }
    if (c.ranks.W > 0 && c.toggle("ch.hecarim.w", "W", tk("Spirit of Dread resistances"))) {
      const r = byRank(c.ranks.W, [15, 20, 25, 30, 35]);
      c.add("armor", r);
      c.add("mr", r);
    }
  },

  /* ------------------------------ I ------------------------------ */
  irelia: (c) => {
    const st = c.stacks("ch.irelia.p", "P", tk("Ionian Fervor stacks"), 4, 0);
    if (st > 0) {
      c.add("as", st * lerp(7.5, 25, c.level));
      if (st >= 4) c.m.onHitMagic += 10 + 3 * c.level;
    }
  },

  /* ------------------------------ J ------------------------------ */
  janna: (c) => {
    if (c.ranks.W > 0) c.add("msPct", byRank(c.ranks.W, [6, 7, 8, 9, 10]));
    if (c.ranks.E > 0 && c.toggle("ch.janna.e", "E", tk("Eye of the Storm bonus AD"))) {
      c.add("ad", byRank(c.ranks.E, [10, 15, 20, 25, 30]));
    }
  },
  jarvaniv: (c) => {
    if (c.ranks.E > 0) {
      const active = c.toggle("ch.j4.e", "E", tk("Demacian Standard aura active"));
      const baseAs = byRank(c.ranks.E, [20, 22.5, 25, 27.5, 30]);
      c.add("as", active ? baseAs * 2 : baseAs);
    }
    if (c.ranks.Q > 0 && c.toggle("ch.j4.q", "Q", tk("Dragon Strike armor shred"))) {
      c.m.armorShred = Math.max(c.m.armorShred, byRank(c.ranks.Q, [0.1, 0.14, 0.18, 0.22, 0.26]));
    }
  },
  jax: (c) => {
    const st = c.stacks("ch.jax.p", "P", tk("Relentless Assault stacks"), 8, 0);
    c.add("as", st * lerp(3.5, 11, c.level));
    if (c.ranks.R > 0 && c.toggle("ch.jax.r", "R", tk("Grandmaster-at-Arms active"))) {
      c.add("armor", byRank(c.ranks.R, [25, 50, 75]));
      c.add("mr", byRank(c.ranks.R, [15, 30, 45]));
    }
  },
  jayce: (c) => {
    if (c.toggle("ch.jayce.hammer", "R", tk("Mercury Hammer form"))) {
      const r = byRank(Math.max(1, Math.ceil(c.level / 5)), [5, 15, 25, 35]);
      c.add("armor", r);
      c.add("mr", r);
    }
    if (c.toggle("ch.jayce.p", "P", tk("Hammer passive armor/MR shred"))) {
      const shred = [0.1, 0.15, 0.2, 0.25][Math.min(3, Math.floor((c.level - 1) / 5))] ?? 0.1;
      c.m.armorShred = Math.max(c.m.armorShred, shred);
      c.m.mrShred = Math.max(c.m.mrShred, shred);
    }
  },
  jhin: (c) => {
    // Whisper (P): Fixed AS + Crit/Bonus AS convert to % Total AD multiplier (post-pass!).
    c.m.jhinWhisper = true;
  },
  jinx: (c) => {
    if (c.ranks.Q > 0) {
      if (c.toggle("ch.jinx.rocket", "Q", tk("Fishbones (Rockets)"))) {
        c.m.rangeBonus += byRank(c.ranks.Q, [80, 110, 140, 170, 200]);
        c.m.amp += 0.1;
      } else {
        const rev = c.stacks("ch.jinx.q", "Q", tk("Pow-Pow minigun stacks"), 3, 3);
        c.add("as", (rev * byRank(c.ranks.Q, [30, 55, 80, 105, 130])) / 3);
      }
    }
    if (c.toggle("ch.jinx.p", "P", tk("Get Excited! active"))) {
      c.m.uncappedAs = true;
      c.add("msPct", 175);
      c.add("as", 25);
    }
  },

  /* ------------------------------ K ------------------------------ */
  kaisa: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.kaisa.e", "E", tk("Supercharge attack speed"))) {
      c.add("as", byRank(c.ranks.E, [40, 50, 60, 70, 80]));
    }
  },
  karma: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.karma.e", "E", tk("Inspire move speed"))) {
      c.add("msPct", byRank(c.ranks.E, [40, 45, 50, 55, 60]));
    }
  },
  karthus: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.karthus.w", "W", tk("Wall of Pain MR shred (-15%)"))) {
      c.m.mrShred = Math.max(c.m.mrShred, 0.15);
    }
  },
  kayle: (c) => {
    if (c.level >= 6) c.m.rangeBonus += 350;
    if (c.level >= 16) c.m.rangeBonus += 100;
    const zeal = c.stacks("ch.kayle.p", "P", tk("Divine Ascent Zeal stacks"), 5, c.level >= 16 ? 5 : 0);
    c.add("as", zeal * 6);
    if (zeal >= 5) c.add("msPct", 8);
    if (c.ranks.Q > 0 && c.toggle("ch.kayle.q", "Q", tk("Radiant Blast resist shred (-15%)"))) {
      c.m.armorShred = Math.max(c.m.armorShred, 0.15);
      c.m.mrShred = Math.max(c.m.mrShred, 0.15);
    }
  },
  kennen: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.kennen.e", "E", tk("Lightning Rush attack speed"))) {
      c.add("as", byRank(c.ranks.E, [40, 50, 60, 70, 80]));
    }
  },
  kindred: (c) => {
    const marks = c.stacks("ch.kindred.p", "P", tk("Mark of the Kindred stacks"), 25, 0);
    if (marks >= 4) c.m.rangeBonus += 75 + Math.floor((marks - 4) / 3) * 25;
    if (c.ranks.Q > 0 && c.toggle("ch.kindred.q", "Q", tk("Dance of Arrows attack speed"))) {
      c.add("as", 35 + marks * 5);
    }
  },
  kogmaw: (c) => {
    // Caustic Spittle (Q) passive: Attack Speed!
    if (c.ranks.Q > 0) {
      c.add("as", byRank(c.ranks.Q, [10, 15, 20, 25, 30]));
      if (c.toggle("ch.kogmaw.q", "Q", tk("Caustic Spittle resist shred"))) {
        const sh = byRank(c.ranks.Q, [0.16, 0.2, 0.24, 0.28, 0.32]);
        c.m.armorShred = Math.max(c.m.armorShred, sh);
        c.m.mrShred = Math.max(c.m.mrShred, sh);
      }
    }
    if (c.ranks.W > 0 && c.toggle("ch.kogmaw.w", "W", tk("Bio-Arcane Barrage active"))) {
      c.m.rangeBonus += byRank(c.ranks.W, [130, 150, 170, 190, 210]);
    }
  },
  ksante: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.ksante.r", "R", tk("All Out active"))) {
      c.m.ksanteAllOut = true;
      c.add("as", byRank(c.ranks.R, [40, 60, 80]));
      c.add("omnivamp", 20);
      c.add("armorPen", 50);
    }
  },

  /* ------------------------------ L ------------------------------ */
  leesin: (c) => {
    if (c.toggle("ch.leesin.p", "P", tk("Flurry attack speed (+40%)"))) c.add("as", 40);
    if (c.ranks.W > 0 && c.toggle("ch.leesin.w", "W", tk("Iron Will lifesteal & spell vamp"))) {
      c.add("lifesteal", byRank(c.ranks.W, [10, 14, 18, 22, 26]));
      c.add("omnivamp", byRank(c.ranks.W, [10, 14, 18, 22, 26]));
    }
  },
  leona: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.leona.w", "W", tk("Eclipse resistances"))) {
      const flat = byRank(c.ranks.W, [20, 27.5, 35, 42.5, 50]);
      c.add("armor", flat);
      c.add("mr", flat);
      c.m.bonusArmorMult *= 1.2;
      c.m.bonusMrMult *= 1.2;
    }
  },
  lillia: (c) => {
    if (c.ranks.Q > 0) {
      const st = c.stacks("ch.lillia.q", "Q", tk("Prance stacks"), 4, 0);
      c.add("msPct", st * byRank(c.ranks.Q, [3, 4, 5, 6, 7]));
    }
  },
  locke: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.locke.w", "W", tk("Soul Ignition active"))) {
      c.add("as", byRank(c.ranks.W, [30, 40, 50, 60, 70]));
      c.add("msPct", byRank(c.ranks.W, [15, 20, 25, 30, 35]));
    }
  },
  lulu: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.lulu.w", "W", tk("Whimsy self-buff"))) {
      c.add("as", byRank(c.ranks.W, [20, 22.5, 25, 27.5, 30]));
      c.add("msPct", 25);
    }
    if (c.ranks.R > 0 && c.toggle("ch.lulu.r", "R", tk("Wild Growth bonus HP"))) {
      c.add("hp", byRank(c.ranks.R, [275, 425, 575]));
    }
  },

  /* ------------------------------ M ------------------------------ */
  malphite: (c) => {
    // Thunderclap (W) passive: +10%–30% total Armor (tripled while Granite Shield holds!).
    if (c.ranks.W > 0) {
      const baseMult = byRank(c.ranks.W, [0.1, 0.15, 0.2, 0.25, 0.3]);
      const shielded = c.toggle("ch.malphite.p", "P", tk("Granite Shield active (3× W armor)"), 1);
      c.m.malphiteArmorBonus = shielded ? baseMult * 3 : baseMult;
    }
  },
  masteryi: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.yi.r", "R", tk("Highlander active"))) {
      c.add("as", byRank(c.ranks.R, [25, 35, 45]));
      c.add("msPct", byRank(c.ranks.R, [35, 45, 55]));
    }
  },
  milio: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.milio.w", "W", tk("Cozy Campfire bonus range"))) {
      c.m.rangeBonus += 550 * byRank(c.ranks.W, [0.1, 0.125, 0.15, 0.175, 0.2]);
    }
  },
  missfortune: (c) => {
    if (c.ranks.W > 0) {
      if (c.toggle("ch.mf.w.p", "W", tk("Strut max move speed"))) c.add("ms", byRank(c.ranks.W, [55, 65, 75, 85, 95]));
      if (c.toggle("ch.mf.w.a", "W", tk("Strut active attack speed"))) c.add("as", byRank(c.ranks.W, [40, 55, 70, 85, 100]));
    }
  },
  monkeyking: (c) => {
    const st = c.stacks("ch.wukong.p", "P", tk("Stone Skin stacks"), 5, 0);
    c.add("armor", st * lerp(6, 10, c.level));
    if (c.ranks.Q > 0 && c.toggle("ch.wukong.q", "Q", tk("Crushing Blow armor shred"))) {
      c.m.armorShred = Math.max(c.m.armorShred, byRank(c.ranks.Q, [0.1, 0.15, 0.2, 0.25, 0.3]));
    }
    if (c.ranks.E > 0 && c.toggle("ch.wukong.e", "E", tk("Nimbus Strike attack speed"))) {
      c.add("as", byRank(c.ranks.E, [35, 40, 45, 50, 55]));
    }
  },
  mordekaiser: (c) => {
    // Death's Grasp (E) passive: 5% / 7.5% / 10% / 12.5% / 15% Magic Penetration.
    if (c.ranks.E > 0) c.add("magicPen", byRank(c.ranks.E, [5, 7.5, 10, 12.5, 15]));
    if (c.toggle("ch.morde.p", "P", tk("Darkness Rise active"))) c.add("msPct", lerp(3, 9, c.level));
  },

  /* ------------------------------ N ------------------------------ */
  nasus: (c) => {
    // Soul Eater (P): 12% / 18% / 24% Lifesteal (levels 1/7/13).
    c.add("lifesteal", c.level >= 13 ? 24 : c.level >= 7 ? 18 : 12);
    if (c.ranks.E > 0 && c.toggle("ch.nasus.e", "E", tk("Spirit Fire armor shred"))) {
      c.m.armorShred = Math.max(c.m.armorShred, byRank(c.ranks.E, [0.3, 0.35, 0.4, 0.45, 0.5]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.nasus.r", "R", tk("Fury of the Sands active"))) {
      c.add("hp", byRank(c.ranks.R, [300, 450, 600]));
      c.add("armor", byRank(c.ranks.R, [40, 55, 70]));
      c.add("mr", byRank(c.ranks.R, [40, 55, 70]));
      c.m.rangeBonus += 50;
    }
  },
  nidalee: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.nidalee.e", "E", tk("Primal Surge attack speed"))) {
      c.add("as", byRank(c.ranks.E, [30, 40, 50, 60, 70]));
    }
  },
  nilah: (c) => {
    // Formless Blade (Q) passive: Armor Penetration = 33% of Crit Chance (post-pass!).
    if (c.ranks.Q > 0) {
      c.m.nilahCritArmorPen = true;
      if (c.toggle("ch.nilah.q", "Q", tk("Formless Blade empowered"))) {
        c.add("as", byRank(c.ranks.Q, [10, 15, 20, 25, 30]));
        c.m.rangeBonus += 125;
      }
    }
  },
  nocturne: (c) => {
    if (c.ranks.W > 0) {
      const doubled = c.toggle("ch.nocturne.w", "W", tk("Shroud of Darkness triggered (2× AS)"));
      const base = byRank(c.ranks.W, [30, 35, 40, 45, 50]);
      c.add("as", doubled ? base * 2 : base);
    }
    if (c.ranks.Q > 0 && c.toggle("ch.nocturne.q", "Q", tk("Standing on Dusk Trail"))) {
      c.add("ad", byRank(c.ranks.Q, [20, 30, 40, 50, 60]));
      c.add("msPct", byRank(c.ranks.Q, [15, 20, 25, 30, 35]));
    }
  },

  /* ------------------------------ O ------------------------------ */
  olaf: (c) => {
    // Ragnarok (R) passive: 10 / 20 / 30 Armor & MR (lost while R active, replaced by AD!).
    const rActive = c.ranks.R > 0 && c.toggle("ch.olaf.r", "R", tk("Ragnarok active"));
    if (c.ranks.R > 0) {
      if (rActive) {
        c.add("ad", byRank(c.ranks.R, [10, 20, 30]));
        c.m.adMult *= 1.3;
      } else {
        c.add("armor", byRank(c.ranks.R, [10, 20, 30]));
        c.add("mr", byRank(c.ranks.R, [10, 20, 30]));
      }
    }
    const missing = c.stacks("ch.olaf.p", "P", tk("Berserker Rage missing HP (%)"), 70, 0);
    if (missing > 0) {
      const ratio = Math.min(1, missing / 70);
      c.add("as", lerp(50, 100, c.level) * ratio);
      c.add("lifesteal", lerp(8, 25, c.level) * ratio);
    }
    if (c.ranks.W > 0 && c.toggle("ch.olaf.w", "W", tk("Tough It Out attack speed"))) {
      c.add("as", byRank(c.ranks.W, [50, 60, 70, 80, 90]));
    }
  },
  orianna: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.ori.e", "E", tk("Ball on self (bonus resists)"), 1)) {
      const r = byRank(c.ranks.E, [6, 12, 18, 24, 30]);
      c.add("armor", r);
      c.add("mr", r);
    }
  },
  ornn: (c) => {
    // Living Forge (P): +10% bonus HP/Armor/MR, +4% per Masterwork item (up to 5).
    const mw = c.stacks("ch.ornn.p", "P", tk("Masterwork upgrades"), 5, 0);
    c.m.ornnMasterworkMult = 1.1 + mw * 0.04;
  },

  /* ------------------------------ P ------------------------------ */
  pantheon: (c) => {
    // Grand Starfall (R) passive: 10% / 20% / 30% Armor Penetration.
    if (c.ranks.R > 0) c.add("armorPen", byRank(c.ranks.R, [10, 20, 30]));
  },
  poppy: (c) => {
    if (c.ranks.W > 0) {
      const low = c.toggle("ch.poppy.w", "W", tk("Steadfast Presence below 40% HP (2×)"));
      const mult = low ? 1.24 : 1.12;
      c.m.bonusArmorMult *= mult;
      c.m.bonusMrMult *= mult;
    }
  },
  pyke: (c) => {
    // Gift of the Drowned Ones (P): Bonus HP converted to Bonus AD (1 AD per 14 HP).
    c.m.pykeHpToAd = true;
  },

  /* ------------------------------ Q ------------------------------ */
  quinn: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.quinn.w", "W", tk("Heightened Senses active"))) {
      c.add("as", byRank(c.ranks.W, [28, 41, 54, 67, 80]));
      c.add("msPct", byRank(c.ranks.W, [20, 25, 30, 35, 40]));
    }
  },

  /* ------------------------------ R ------------------------------ */
  rammus: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.rammus.w", "W", tk("Defensive Ball Curl active"))) {
      c.add("armor", 40);
      c.add("mr", 10);
      c.m.armorMult *= 1 + byRank(c.ranks.W, [0.35, 0.45, 0.55, 0.65, 0.75]);
      c.m.mrMult *= 1 + byRank(c.ranks.W, [0.3, 0.35, 0.4, 0.45, 0.5]);
    }
  },
  rell: (c) => {
    const st = c.stacks("ch.rell.p", "P", tk("Break the Mold stacks"), 5, 0);
    if (st > 0) {
      c.m.armorShred = Math.max(c.m.armorShred, st * 0.02);
      c.m.mrShred = Math.max(c.m.mrShred, st * 0.02);
    }
  },
  renekton: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.renekton.e", "E", tk("Empowered Dice armor shred"))) {
      c.m.armorShred = Math.max(c.m.armorShred, byRank(c.ranks.E, [0.25, 0.275, 0.3, 0.325, 0.35]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.renekton.r", "R", tk("Dominus active"))) {
      c.add("hp", byRank(c.ranks.R, [300, 500, 700]));
      c.m.rangeBonus += 50;
    }
  },
  rengar: (c) => {
    const st = c.stacks("ch.rengar.p", "P", tk("Bonetooth Necklace trophies"), 5, 0);
    if (st > 0) c.m.bonusAdMult *= 1 + [0.01, 0.04, 0.09, 0.16, 0.25][st - 1]!;
    if (c.ranks.Q > 0 && c.toggle("ch.rengar.q", "Q", tk("Savagery attack speed"))) {
      c.add("as", 40);
    }
  },
  riven: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.riven.r", "R", tk("Blade of the Exile (+20% AD)"))) {
      c.m.adMult *= 1.2;
      c.m.rangeBonus += 75;
    }
  },
  rumble: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.rumble.e", "E", tk("Electro Harpoon MR shred"))) {
      c.m.mrShred = Math.max(c.m.mrShred, byRank(c.ranks.E, [0.1, 0.12, 0.14, 0.16, 0.18]) * 2);
    }
  },
  ryze: (c) => {
    // Arcane Mastery (P): +10% Max Mana per 100 AP (post-pass!).
    c.m.ryzeArcaneMastery = true;
  },

  /* ------------------------------ S ------------------------------ */
  samira: (c) => {
    const style = c.stacks("ch.samira.p", "P", tk("Daredevil Impulse Style grade"), 6, 0);
    c.add("msPct", style * 3.5);
    if (c.ranks.E > 0 && c.toggle("ch.samira.e", "E", tk("Wild Rush attack speed"))) {
      c.add("as", byRank(c.ranks.E, [20, 25, 30, 35, 40]));
    }
  },
  sejuani: (c) => {
    if (c.toggle("ch.sejuani.p", "P", tk("Frost Armor active"))) {
      c.add("armor", 10);
      c.add("mr", 10);
      c.m.bonusArmorMult *= 1.75;
      c.m.bonusMrMult *= 1.75;
    }
  },
  senna: (c) => {
    const mist = c.stacks("ch.senna.p", "P", tk("Mist stacks"), 200, 0);
    c.add("ad", mist * 0.75);
    const sets = Math.floor(mist / 20);
    c.add("crit", sets * 8);
    c.m.rangeBonus += sets * 20;
  },
  shyvana: (c) => {
    const drags = c.stacks("ch.shyvana.p", "P", tk("Elemental Dragons slain"), 6, 0);
    c.add("armor", 5 + drags * 5);
    c.add("mr", 5 + drags * 5);
    if (c.ranks.R > 0 && c.toggle("ch.shyvana.r", "R", tk("Dragon Form"))) {
      c.add("hp", byRank(c.ranks.R, [150, 250, 350]));
    }
  },
  singed: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.singed.r", "R", tk("Insanity Potion active"))) {
      const bonus = byRank(c.ranks.R, [30, 65, 100]);
      c.add("ap", bonus);
      c.add("armor", bonus);
      c.add("mr", bonus);
      c.add("ms", bonus);
    }
  },
  sion: (c) => {
    if (c.ranks.W > 0) {
      const hp = c.stacks("ch.sion.w", "W", tk("Soul Furnace bonus HP"), 3000, 0);
      c.add("hp", hp);
    }
    if (c.ranks.E > 0 && c.toggle("ch.sion.e", "E", tk("Roar of the Slayer armor shred (-20%)"))) {
      c.m.armorShred = Math.max(c.m.armorShred, 0.2);
    }
  },
  sivir: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.sivir.w", "W", tk("Ricochet attack speed"))) {
      c.add("as", byRank(c.ranks.W, [20, 25, 30, 35, 40]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.sivir.r", "R", tk("On the Hunt active"))) {
      c.add("msPct", byRank(c.ranks.R, [20, 25, 30]));
    }
  },
  swain: (c) => {
    const fragments = c.stacks("ch.swain.p", "P", tk("Soul Fragments"), 150, 0);
    c.add("hp", fragments * 12);
  },
  syndra: (c) => {
    const splinters = c.stacks("ch.syndra.p", "P", tk("Splinters of Wrath"), 120, 0);
    if (splinters >= 120) c.m.apMult *= 1.15;
  },

  /* ------------------------------ T ------------------------------ */
  taric: (c) => {
    if (c.ranks.W > 0) c.m.armorMult *= 1 + byRank(c.ranks.W, [0.09, 0.1, 0.11, 0.12, 0.13]);
  },
  teemo: (c) => {
    if (c.ranks.W > 0) {
      const active = c.toggle("ch.teemo.w", "W", tk("Move Quick active"));
      const base = byRank(c.ranks.W, [12, 16, 20, 24, 28]);
      c.add("msPct", active ? base * 2 : base);
    }
  },
  tristana: (c) => {
    // Draw a Bead (P): +8.5 range per level after 1.
    c.m.rangeBonus += (c.level - 1) * 8.5;
    if (c.ranks.Q > 0 && c.toggle("ch.tristana.q", "Q", tk("Rapid Fire active"))) {
      c.add("as", byRank(c.ranks.Q, [60, 75, 90, 105, 120]));
    }
  },
  trundle: (c) => {
    if (c.ranks.Q > 0 && c.toggle("ch.trundle.q", "Q", tk("Chomp bonus AD"))) {
      c.add("ad", byRank(c.ranks.Q, [20, 25, 30, 35, 40]));
    }
    if (c.ranks.W > 0 && c.toggle("ch.trundle.w", "W", tk("Frozen Domain active"))) {
      c.add("as", byRank(c.ranks.W, [30, 50, 70, 90, 110]));
      c.add("msPct", byRank(c.ranks.W, [20, 28, 36, 44, 52]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.trundle.r", "R", tk("Subjugate shred (-40% Armor/MR)"))) {
      c.m.armorShred = Math.max(c.m.armorShred, 0.4);
      c.m.mrShred = Math.max(c.m.mrShred, 0.4);
    }
  },
  tryndamere: (c) => {
    const fury = c.stacks("ch.tryn.p", "P", tk("Battle Fury"), 100, 100);
    c.add("crit", fury * 0.5);
    if (c.ranks.Q > 0) {
      c.add("ad", byRank(c.ranks.Q, [5, 10, 15, 20, 25]));
      const missing = c.stacks("ch.tryn.q", "Q", tk("Missing health (%) for Q bonus AD"), 99, 0);
      c.add("ad", missing * byRank(c.ranks.Q, [0.15, 0.25, 0.35, 0.45, 0.55]));
    }
  },
  twistedfate: (c) => {
    // Stacked Deck (E) passive: Attack Speed!
    if (c.ranks.E > 0) c.add("as", byRank(c.ranks.E, [10, 17.5, 25, 32.5, 40]));
  },
  twitch: (c) => {
    if (c.ranks.Q > 0 && c.toggle("ch.twitch.q", "Q", tk("Ambush attack speed"))) {
      c.add("as", byRank(c.ranks.Q, [45, 50, 55, 60, 65]));
    }
    if (c.ranks.R > 0 && c.toggle("ch.twitch.r", "R", tk("Spray and Pray active"))) {
      c.add("ad", byRank(c.ranks.R, [30, 45, 60]));
      c.m.rangeBonus += 300;
    }
  },

  /* ------------------------------ U ------------------------------ */
  udyr: (c) => {
    if (c.ranks.Q > 0 && c.toggle("ch.udyr.q", "Q", tk("Wilding Claw attack speed"))) {
      c.add("as", byRank(c.ranks.Q, [20, 32, 44, 56, 68]));
    }
  },

  /* ------------------------------ V ------------------------------ */
  varus: (c) => {
    if (c.toggle("ch.varus.p", "P", tk("Living Vengeance takedown buff"))) {
      c.add("as", 40);
    }
  },
  vayne: (c) => {
    if (c.ranks.R > 0 && c.toggle("ch.vayne.r", "R", tk("Final Hour active"))) {
      c.add("ad", byRank(c.ranks.R, [35, 50, 65]));
    }
  },
  vi: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.vi.w", "W", tk("Denting Blows active (-20% Armor)"))) {
      c.m.armorShred = Math.max(c.m.armorShred, 0.2);
      c.add("as", byRank(c.ranks.W, [30, 37.5, 45, 52.5, 60]));
    }
  },
  vladimir: (c) => {
    // Crimson Pact (P): Bonus HP <-> AP conversion (post-pass!).
    c.m.vladimirPact = true;
    if (c.ranks.R > 0 && c.toggle("ch.vlad.r", "R", tk("Hemoplague (+10% damage amp)"))) {
      c.m.amp += 0.1;
    }
  },
  volibear: (c) => {
    const st = c.stacks("ch.voli.p", "P", tk("The Relentless Storm stacks"), 5, 0);
    c.add("as", st * 5);
    if (c.ranks.R > 0 && c.toggle("ch.voli.r", "R", tk("Stormbringer bonus HP"))) {
      c.add("hp", byRank(c.ranks.R, [175, 350, 525]));
    }
  },

  /* ------------------------------ W ------------------------------ */
  warwick: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.ww.w", "W", tk("Blood Hunt active"))) {
      c.add("as", byRank(c.ranks.W, [70, 80, 90, 100, 110]));
      c.add("msPct", byRank(c.ranks.W, [35, 40, 45, 50, 55]));
    }
  },

  /* ------------------------------ X ------------------------------ */
  xayah: (c) => {
    if (c.ranks.W > 0 && c.toggle("ch.xayah.w", "W", tk("Deadly Plumage active"))) {
      c.add("as", byRank(c.ranks.W, [35, 40, 45, 50, 55]));
      c.m.amp += 0.2;
    }
  },
  xinzhao: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.xin.e", "E", tk("Audacious Charge attack speed"))) {
      c.add("as", byRank(c.ranks.E, [40, 45, 50, 55, 60]));
    }
  },

  /* ------------------------------ Y ------------------------------ */
  yasuo: (c) => {
    c.m.doubleCrit = true;
    c.m.excessCritToAd = true;
    if (c.ranks.R > 0 && c.toggle("ch.yasuo.r", "R", tk("Last Breath (+60% bonus armor pen on crits)"))) {
      c.add("armorPen", 30);
    }
  },
  yone: (c) => {
    c.m.doubleCrit = true;
    c.m.excessCritToAd = true;
  },
  yunara: (c) => {
    if (c.ranks.Q > 0 && c.toggle("ch.yunara.q", "Q", tk("Cultivation of Spirit active"))) {
      c.add("as", byRank(c.ranks.Q, [25, 35, 45, 55, 65]));
      c.m.onHitMagic += byRank(c.ranks.Q, [10, 15, 20, 25, 30]);
    }
    if (c.ranks.E > 0 && c.toggle("ch.yunara.e", "E", tk("Kanmei's Steps speed"))) {
      c.add("msPct", byRank(c.ranks.E, [30, 35, 40, 45, 50]));
    }
  },

  /* ------------------------------ Z ------------------------------ */
  zaahen: (c) => {
    const det = c.stacks("ch.zaahen.p", "P", tk("Cultivation of War stacks"), 12, 0);
    if (det > 0) {
      c.add("ad", det * lerp(2, 5, c.level));
      if (det >= 12) c.m.adMult *= 1.15;
    }
  },
  zeri: (c) => {
    c.m.zeriAsConversion = true;
    if (c.ranks.R > 0 && c.toggle("ch.zeri.r", "R", tk("Lightning Crash Overcharged"))) {
      c.add("as", 30);
      c.add("msPct", 10);
    }
  },
  zilean: (c) => {
    if (c.ranks.E > 0 && c.toggle("ch.zilean.e", "E", tk("Time Warp self speed"))) {
      c.add("msPct", byRank(c.ranks.E, [40, 55, 70, 85, 99]));
    }
  },
};

/** Evaluate champion-specific passives, rank bonuses, toggles, and flags. */
export function evaluateChampionMechanics(
  alias: string,
  level: number,
  ranks: SkillRanks,
  value: (id: string, fallback: number) => number,
): ChampModifiers {
  const m = emptyChampModifiers();
  const handler = HANDLERS[alias.toLowerCase()];
  if (!handler) return m;
  const ctx: ChampCtx = {
    level,
    ranks,
    val: value,
    add: (k, v) => {
      if (v) m.flat[k] = (m.flat[k] ?? 0) + v;
    },
    toggle: (id, slot, label, def = 0) => {
      m.effects.push({ id, slot, label, kind: "toggle", default: def });
      return value(id, def) > 0;
    },
    stacks: (id, slot, label, max, def = 0) => {
      m.effects.push({ id, slot, label, kind: "stacks", min: 0, max, default: def });
      return Math.max(0, Math.min(max, value(id, def)));
    },
    m,
  };
  handler(ctx);
  return m;
}
