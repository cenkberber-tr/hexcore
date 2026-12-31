// The texts of a problem report. The description and the facts go into GitHub's form through its
// address; the log is too long for one and goes by the clipboard.
const NEW_ISSUE = "https://github.com/cenkberber-tr/hexcore/issues/new";

/** The longest description: an address over about 8000 characters is refused by GitHub, and a
 *  Turkish letter takes six in it. */
export const DESCRIPTION_MAX = 1000;

export type Fact = [name: string, value: string | null | undefined];

export const factLines = (facts: Fact[]) => facts.flatMap(([name, value]) => (value ? [`${name}: ${value}`] : [])).join("\n");

/** Never half an emoji: `encodeURIComponent` throws on one. */
const cut = (text: string, max: number) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");

/** GitHub's new issue page with its form filled in (.github/ISSUE_TEMPLATE/bug.yml has the ids). */
export function issueUrl(description: string, facts: string): string {
  const what = cut(description.trim(), DESCRIPTION_MAX);
  const title = cut(what.split("\n")[0]!.trim(), 80);
  const query = Object.entries({ template: "bug.yml", title, what, system: cut(facts, 600) }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return `${NEW_ISSUE}?${query.join("&")}`;
}

/** The whole report in one text, for a file. */
export const reportText = (description: string, facts: string, log: string) => [description.trim(), facts, log].filter(Boolean).join("\n\n");

export interface LogLine {
  text: string;
  /** About Rose, automation or trolls: shown only when the player asks for it. */
  private: boolean;
}

/** For each of `a`, its line in `b` when both are laid side by side (longest common run), else -1. */
function pairs(a: string[], b: string[]): number[] {
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) best[i]![j] = a[i] === b[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  }
  const out = new Array<number>(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) out[i++] = j++;
    else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
    else j++;
  }
  return out;
}

/**
 * Puts the private lines into the player's text (`on`) or takes them out. What the player deleted
 * or changed stays so: `lines` comes back without the private lines deleted meanwhile, so turning
 * the switch again never brings one back.
 */
export function switchPrivate(text: string, lines: LogLine[], on: boolean): { text: string; lines: LogLine[] } {
  const mine = text.split("\n");
  const shown = lines.flatMap((l, i) => (on && l.private ? [] : [i]));
  const at = pairs(mine, shown.map((i) => lines[i]!.text)).map((j) => (j < 0 ? -1 : shown[j]!));
  if (on) {
    const out: string[] = [];
    let next = 0;
    const upTo = (end: number) => {
      for (; next < end; next++) if (lines[next]!.private) out.push(lines[next]!.text);
    };
    mine.forEach((line, i) => {
      if (at[i]! >= 0) upTo(at[i]!);
      out.push(line);
    });
    upTo(lines.length);
    return { text: out.join("\n"), lines };
  }
  const there = new Set(at);
  const kept = mine.filter((_, i) => {
    if (at[i]! >= 0) return !lines[at[i]!]!.private;
    // The player's own words where a private line is gone may be that line, changed: out with it.
    const before = at.slice(0, i).reduce((a, b) => Math.max(a, b), -1);
    const after = at.slice(i).find((j) => j >= 0) ?? lines.length;
    return !lines.slice(before + 1, after).some((l) => l.private);
  });
  return { text: kept.join("\n"), lines: lines.filter((l, i) => !l.private || there.has(i)) };
}
