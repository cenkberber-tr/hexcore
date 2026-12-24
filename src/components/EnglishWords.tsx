// Uppercase text in Turkish turns every "i" into "İ", which is right for
// Turkish words but wrong for English names left as they are ("TEAMFİGHT
// TACTİCS", "DİSCORD", "RİOT"). Headings, tabs and buttons that are styled
// uppercase pass their text through here: known English names are wrapped in
// lang="en" so the browser uppercases them the English way.
import type { ReactNode } from "react";

const ENGLISH = /\b(Teamfight|Tactics|Discord|Riot|Client|Windows|Builds?|Vanguard|Dragon|Developer|Portal|Tauri|Meraki|Analytics|Application|Hextech|Twitch|Nerfplz|DeepLOL|Swiftplay|Mythic|Prestige|Victorious|Points|Legends|Games|Premium|Admin)\b/g;

export function english(text: ReactNode): ReactNode {
  if (typeof text !== "string" || !ENGLISH.test(text)) return text;
  ENGLISH.lastIndex = 0;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(ENGLISH)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} lang="en">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * A sentence with a proper name in it (a champion's, a player's): the name is marked English,
 * so uppercase text writes it with an English I ("KAI'SA İLE MAÇLARIM", not "KAİ'SA").
 */
export function withEnglishName(text: string, name: string): ReactNode {
  const i = name ? text.indexOf(name) : -1;
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <span lang="en">{name}</span>
      {text.slice(i + name.length)}
    </>
  );
}
