// Official patch notes from leagueoflegends.com, in the app's language.
//
// The site's pages carry their content as JSON (Next.js page data). Rust
// (fetch_news_page) downloads a news page and returns that JSON; the article
// HTML in it is parsed here with DOMParser (an inert document: nothing runs
// or loads) into a plain structure: sections, change blocks (a champion or
// item with its changes), and "old ⇒ new" lines. Other content is rendered
// by PatchContent as text and allowlisted images only.
// Page structure checked on patches 25.10 and 26.23 (2026-12-03).
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./lcu";
import { fold } from "@/lib/searchText";
import type { Lang } from "@/i18n";

export interface PatchEntry {
  title: string;
  /** Site path, e.g. /tr-tr/news/game-updates/league-of-legends-patch-26-23-notes */
  path: string;
  /** "26.23" (or "25.S1.2"), from the title. */
  patch: string;
  date: string;
  image: string | null;
  description: string;
}

export interface ChangeLine {
  label: string;
  from: string | null;
  to: string | null;
  /** The whole line, for lines without "old ⇒ new". */
  text: string;
  tag: "new" | "removed" | null;
  depth: number;
}

export interface ChangeDetail {
  title: string;
  icon: string | null;
  lines: ChangeLine[];
}

export interface ChangeBlock {
  kind: "change";
  /** Anchor id from the page ("patch-annie"). */
  id: string;
  title: string;
  icon: string | null;
  summary: string;
  context: string;
  details: ChangeDetail[];
}

export interface ContentBlock {
  kind: "content";
  /** Parsed article markup, rendered by PatchContent. */
  node: Element;
}

export interface PatchSection {
  id: string;
  title: string;
  blocks: (ChangeBlock | ContentBlock)[];
}

export interface PatchDoc {
  title: string;
  date: string;
  description: string;
  banner: string | null;
  sections: PatchSection[];
}

const siteLocale = (lang: Lang) => (lang === "tr" ? "tr-tr" : "en-us");

/** A news page's JSON (props.pageProps.page). */
export async function newsPage(rawPath: string): Promise<{ blades?: Record<string, unknown>[] }> {
  // The site redirects to the address with a trailing slash; ask for that one directly.
  const path = rawPath.endsWith("/") ? rawPath : `${rawPath}/`;
  if (isTauri()) return invoke("fetch_news_page", { path });
  // Browser preview: the Vite dev server proxies the site (see vite.config.ts).
  const html = await fetch(`/__lolnews${path}`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  });
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s);
  if (!m) throw new Error("page data not found");
  return (JSON.parse(m[1]!) as { props: { pageProps: { page: { blades?: Record<string, unknown>[] } } } }).props.pageProps.page;
}

const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

const textOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent?.replace(/\s+/g, " ").trim() ?? "";

/**
 * "League of Legends 26.23 Yama Notları" → "26.23"; "25.S1.2 Patch Notes" → "25.S1.2";
 * older ones: "9.24b Yama Notları" → "9.24b", "13.1B" → "13.1b".
 */
export function patchOf(title: string): string | null {
  return title.match(/\b(\d{2,4}\.S\d\.\d{1,2}|\d{1,2}\.\d{1,2}[a-z]?)\b/i)?.[1]?.replace(/[A-Z]$/, (c) => c.toLowerCase()) ?? null;
}

/** Patch notes articles, newest first. */
export function listPatches(lang: Lang): Promise<PatchEntry[]> {
  const locale = siteLocale(lang);
  return once(`list.${locale}`, async () => {
    const page = await newsPage(`/${locale}/news/tags/patch-notes/`);
    const grid = page.blades?.find((b) => b.type === "articleCardGrid") as { items?: Record<string, unknown>[] } | undefined;
    const out: PatchEntry[] = [];
    for (const it of grid?.items ?? []) {
      const title = String(it.title ?? "");
      const path = String((it.action as { payload?: { url?: string } } | undefined)?.payload?.url ?? "");
      const patch = patchOf(title);
      // LoL patch notes only (the tag also holds TFT and other articles in some regions).
      if (!patch || !path.includes("/news/game-updates/") || /tft|teamfight/i.test(path + title)) continue;
      out.push({
        title,
        path,
        patch,
        date: String((it.analytics as { publishDate?: string } | undefined)?.publishDate ?? it.publishedAt ?? ""),
        image: ((it.media as { url?: string } | undefined)?.url ?? null) || null,
        description: textOf(String((it.description as { body?: string } | undefined)?.body ?? "")),
      });
    }
    return out;
  });
}

/* ------------------------------------------------------------------ */
/* Article parsing                                                     */
/* ------------------------------------------------------------------ */

const IMAGE_HOSTS = ["cmsassets.rgpub.io", "ddragon.leagueoflegends.com", "raw.communitydragon.org"];

/**
 * An image URL the app may show: the akamai resizer is unwrapped to the
 * Data Dragon image it serves; anything not on an allowlisted host is dropped.
 */
export function safeImage(src: string | null | undefined): string | null {
  if (!src) return null;
  try {
    let u = new URL(src, "https://www.leagueoflegends.com");
    if (u.hostname === "am-a.akamaihd.net" && u.searchParams.get("f")) u = new URL(u.searchParams.get("f")!);
    if (!IMAGE_HOSTS.includes(u.hostname)) return null;
    // Older articles link icons as http://ddragon…; these hosts all serve https.
    if (u.protocol === "http:") u.protocol = "https:";
    if (u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

const norm = (s: string | null | undefined) => (s ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

const NEW_WORDS = new Set(["yeni", "new"]);
const REMOVED_WORDS = new Set(["silindi", "kaldirildi", "removed", "deleted"]);

/** A line's "NEW" or "REMOVED" ("YENİ", "KALDIRILDI") from its bold words, and its text without that word. */
export function changeTag(strongs: string[], text: string): { tag: "new" | "removed" | null; rest: string } {
  const word = strongs.find((s) => REMOVED_WORDS.has(fold(s))) ?? strongs.find((s) => NEW_WORDS.has(fold(s)));
  if (!word) return { tag: null, rest: text };
  return { tag: REMOVED_WORDS.has(fold(word)) ? "removed" : "new", rest: text.startsWith(word) ? text.slice(word.length).replace(/^[\s\-–—•:]+/, "") : text };
}

function parseLine(li: Element, depth: number): ChangeLine[] {
  // Text of this item without nested lists.
  const clone = li.cloneNode(true) as Element;
  clone.querySelectorAll("ul, ol").forEach((n) => n.remove());
  const whole = norm(clone.textContent);
  const strongs = Array.from(clone.querySelectorAll("strong, b")).map((s) => norm(s.textContent));
  const { tag, rest } = changeTag(strongs, whole);
  // "Old ⇒ new" lines have no mark of their own, so the word stays in them.
  const text = whole.includes("⇒") ? whole : rest;
  let label = "";
  let from: string | null = null;
  let to: string | null = null;
  const arrow = text.indexOf("⇒");
  if (arrow >= 0) {
    const left = text.slice(0, arrow).trim();
    to = text.slice(arrow + 1).trim();
    const colon = left.indexOf(":");
    if (colon > 0 && colon < 90) {
      label = left.slice(0, colon).trim();
      from = left.slice(colon + 1).trim();
    } else from = left;
  } else {
    const colon = text.indexOf(":");
    const first = strongs.find((s) => s && text.startsWith(s));
    if (first && text.startsWith(first) && colon === first.length) {
      label = first;
    }
  }
  const out: ChangeLine[] = [{ label, from, to, text: label ? text.slice(label.length + 1).trim() : text, tag, depth }];
  for (const sub of Array.from(li.children).filter((c) => c.tagName === "UL" || c.tagName === "OL"))
    for (const s of Array.from(sub.children)) if (s.tagName === "LI") out.push(...parseLine(s, depth + 1));
  return out;
}

function parseChangeBlock(b: Element): ChangeBlock {
  const h3 = b.querySelector(".change-title, h3");
  const firstImg = b.querySelector(".reference-link img") ?? (h3 ? null : b.querySelector("img"));
  const block: ChangeBlock = {
    kind: "change",
    id: h3?.id || "",
    title: norm(h3?.textContent),
    icon: safeImage(firstImg?.getAttribute("src")),
    summary: norm(b.querySelector("p.summary")?.textContent),
    context: norm(b.querySelector("blockquote")?.textContent),
    details: [],
  };
  let current: ChangeDetail | null = null;
  for (const el of Array.from(b.querySelectorAll("h4, ul, p"))) {
    if (el.closest("li") || el.closest("blockquote") || el.classList.contains("summary") || el.querySelector(".reference-link") || el.closest(".reference-link")) continue;
    if (el.tagName === "H4") {
      current = { title: norm(el.textContent), icon: safeImage(el.querySelector("img")?.getAttribute("src")), lines: [] };
      block.details.push(current);
    } else if (el.tagName === "UL") {
      if (!current) block.details.push((current = { title: "", icon: null, lines: [] }));
      for (const li of Array.from(el.children)) if (li.tagName === "LI") current.lines.push(...parseLine(li, 0));
    } else {
      const text = norm(el.textContent);
      if (!text || el.querySelector("img")) continue;
      if (!current) block.details.push((current = { title: "", icon: null, lines: [] }));
      current.lines.push({ label: "", from: null, to: null, text, tag: null, depth: 0 });
    }
  }
  return block;
}

export function parsePatchBody(html: string): PatchSection[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  // The whole body, not just #patch-notes-container: in some older articles
  // (13.4, 10.4, 9.21) an unclosed tag ends the container early and the rest
  // of the notes follow it. The walk below steps into the container.
  const root = doc.body;
  const container = doc.getElementById("patch-notes-container") ?? root;
  const sections: PatchSection[] = [{ id: "patch-intro", title: "", blocks: [] }];
  const add = (el: Element) => {
    const sec = sections[sections.length - 1]!;
    // Rioter signatures come one per element after the note they signed: keep
    // them with that note, in one block.
    const last = sec.blocks[sec.blocks.length - 1];
    if (el.classList.contains("context-designers") && last?.kind === "content") {
      if (!last.node.hasAttribute("data-signed")) {
        const wrap = doc.createElement("div");
        wrap.setAttribute("data-signed", "");
        wrap.append(last.node);
        last.node = wrap;
      }
      const row = last.node.querySelector(":scope > .context-designers") ?? last.node.appendChild(doc.createElement("div"));
      row.classList.add("context-designers");
      row.append(...Array.from(el.children));
      return;
    }
    const changes = Array.from(el.querySelectorAll(".patch-change-block"));
    if (el.classList.contains("patch-change-block")) sec.blocks.push(parseChangeBlock(el));
    else if (changes.length) changes.forEach((c) => sec.blocks.push(parseChangeBlock(c)));
    else if (norm(el.textContent) || el.querySelector("img")) sec.blocks.push({ kind: "content", node: el });
  };
  if (!root.querySelector(".patch-change-block")) groupFlatChanges(container);
  const walk = (parent: Element) => {
    for (const el of Array.from(parent.children)) {
      const h2 = el.tagName === "H2" ? el : el.matches("header") ? el.querySelector("h2") : null;
      if (h2) {
        sections.push({ id: h2.id || `patch-section-${sections.length}`, title: norm(h2.textContent), blocks: [] });
        continue;
      }
      // Step into wrappers that hold section headings (the container, or a
      // box an unclosed tag swallowed the next sections into).
      if (!el.classList.contains("patch-change-block") && el.querySelector("h2")) walk(el);
      else add(el);
    }
  };
  walk(root);
  return sections.filter((s) => s.blocks.length || s.title);
}

/**
 * Some articles (14.15, 14.17) have no change-block markup, only a flat run of
 * icon, h3 name, summary, quote, then h4 abilities and lists. Wrap each run in
 * the usual markup so it reads as a change card. A heading without an icon
 * before it (mode news, bug fixes) stays plain content.
 */
function groupFlatChanges(root: Element) {
  const starts = (el: Element | null) => el?.tagName === "IMG" && el.nextElementSibling?.tagName === "H3";
  for (const img of Array.from(root.children)) {
    if (!starts(img) || img.parentElement !== root) continue;
    const doc = root.ownerDocument;
    const block = doc.createElement("div");
    block.className = "patch-change-block";
    img.before(block);
    const link = doc.createElement("a");
    link.className = "reference-link";
    const h3 = img.nextElementSibling!;
    link.append(img);
    block.append(link, h3);
    let first = true;
    for (let next = block.nextElementSibling; next && !["H2", "H3", "HEADER"].includes(next.tagName) && !starts(next); next = block.nextElementSibling) {
      if (first && next.tagName === "P") next.classList.add("summary");
      first = false;
      block.append(next);
    }
  }
}

/** One patch notes article. */
export function getPatch(path: string): Promise<PatchDoc> {
  return once(`doc.${path}`, async () => {
    const page = await newsPage(path);
    const blades = page.blades ?? [];
    const head = blades.find((b) => b.type === "articleMasthead") as
      | { title?: string; description?: { body?: string }; publishDate?: string; banner?: { url?: string } }
      | undefined;
    const rich = blades.find((b) => (b as { richText?: unknown }).richText) as { richText?: { body?: string } } | undefined;
    if (!rich?.richText?.body) throw new Error("No patch notes in this article");
    return {
      title: norm(head?.title),
      date: head?.publishDate ?? "",
      description: textOf(head?.description?.body ?? ""),
      banner: safeImage(head?.banner?.url),
      sections: parsePatchBody(rich.richText.body),
    };
  });
}

/** Change blocks of a patch with the section they're in. */
export function changeBlocks(doc: PatchDoc): { section: PatchSection; block: ChangeBlock }[] {
  return doc.sections.flatMap((section) => section.blocks.filter((b): b is ChangeBlock => b.kind === "change" && !!b.title).map((block) => ({ section, block })));
}

export const entityKey = (title: string) => title.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "");

/** "8 / 12 / 16 (+4% AP)" → parts that differ from the other side are marked. */
export function rankParts(a: string, b: string): { text: string; changed: boolean }[] {
  const pa = a.split(/(\s*\/\s*|\s+)/);
  const pb = b.split(/(\s*\/\s*|\s+)/);
  if (pa.length !== pb.length) return [{ text: b, changed: true }];
  return pb.map((p, i) => ({ text: p, changed: p.trim() !== "" && p !== pa[i] }));
}
