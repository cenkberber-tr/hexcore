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
