import type { Lang } from "@/i18n";

/** The manifest's notes: {"en": [...], "tr": [...]} from scripts/release.mjs, or plain lines. */
export function parseNotes(body: string | undefined, lang: Lang): string[] {
  if (!body?.trim()) return [];
  try {
    const o = JSON.parse(body) as Partial<Record<Lang, string[]>>;
    return (o[lang] ?? o.en ?? []).filter(Boolean);
  } catch {
    return body
      .split("\n")
      .map((l) => l.replace(/^[-*•]\s*/, "").trim())
      .filter(Boolean);
  }
}
