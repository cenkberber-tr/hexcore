// Riot's game text markup (<passive>, <magicDamage>, <scaleAP>…) as styled
// React text. The markup is parsed with DOMParser, which builds an inert
// document (nothing runs, nothing loads), and only text is copied out: no
// attributes, links or HTML reach the page.
import { Fragment, type ReactNode } from "react";

const STYLE: Record<string, string> = {
  attention: "font-semibold text-gold-1",
  passive: "font-semibold text-gold-2",
  active: "font-semibold text-gold-2",
  unique: "font-semibold text-gold-2",
  spellname: "font-semibold text-gold-2",
  spellpassive: "font-semibold text-gold-2",
  keyword: "text-gold-1",
  keywordmajor: "font-semibold text-gold-1",
  keywordstealth: "text-[#c58ef5]",
  raritymythic: "font-semibold text-[#f5a142]",
  raritylegendary: "font-semibold text-[#f37b5a]",
  raritygeneric: "text-gold-1",
  prismatic: "font-semibold text-[#c58ef5]",
  magicdamage: "text-[#7da6ff]",
  scaleap: "text-[#7da6ff]",
  physicaldamage: "text-[#f3a15a]",
  scalead: "text-[#f3a15a]",
  scalelethality: "text-[#f3a15a]",
  armorpen: "text-[#f3a15a]",
  scalecrit: "text-[#f3a15a]",
  truedamage: "text-white",
  healing: "text-[#5fd17a]",
  health: "text-[#5fd17a]",
  scalehealth: "text-[#5fd17a]",
  lifesteal: "text-[#5fd17a]",
  omnivamp: "text-[#5fd17a]",
  shield: "text-[#c4d8ea]",
  scalemana: "text-[#68b9ff]",
  scalearmor: "text-[#e0b252]",
  scalemr: "text-[#b18ff5]",
  scalelevel: "text-gold-1",
  speed: "text-[#ffe9a8]",
  ms: "text-[#ffe9a8]",
  attackspeed: "text-[#ffd38a]",
  onhit: "text-[#e6c87a]",
  status: "text-[#d6b3ff]",
  gold: "text-gold-3",
  buffedstat: "text-teal-1",
  ornnbonus: "text-[#ff9e5e]",
  danger: "text-loss",
  rules: "block italic text-grey-faint",
  flavortext: "block italic text-grey-faint",
  jadeunique: "text-teal-1",
  jadelimit: "text-grey-faint",
  jaderules: "italic text-grey-faint",
  b: "font-semibold",
  strong: "font-semibold text-gold-1",
  i: "italic",
  em: "italic",
};

function walk(node: Node, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return <br key={key} />;
  if (tag === "script" || tag === "style") return null;
  const children = Array.from(el.childNodes).map((c, i) => walk(c, `${key}.${i}`));
  if (tag === "li")
    return (
      <span key={key} className="block pl-3 -indent-3">
        • {children}
      </span>
    );
  const cls = STYLE[tag];
  return cls ? (
    <span key={key} className={cls}>
      {children}
    </span>
  ) : (
    <Fragment key={key}>{children}</Fragment>
  );
}

export function GameText({ markup, className = "" }: { markup: string; className?: string }) {
  // Custom tags (<passive>, <mainText>) parse as unknown elements in text/html.
  const doc = new DOMParser().parseFromString(`<body>${markup}</body>`, "text/html");
  const nodes = Array.from(doc.body.childNodes).map((c, i) => walk(c, String(i)));
  return <div className={`text-[12px] leading-relaxed text-grey-1 ${className}`}>{nodes}</div>;
}
