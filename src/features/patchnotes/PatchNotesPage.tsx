// Patch notes: read the current and older official patch notes, compare two
// patches, and follow one champion or item through the patches.
// Source: leagueoflegends.com (see src/lib/patchNotes.ts).
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowRight, Check, ChevronDown, ExternalLink, History, MessageSquareText, Search, Star, UserRound } from "lucide-react";
import { RoundChampionIcon } from "@/components/league";
import { EmptyState, GameImage, InlineError, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { useItems } from "@/hooks/useItems";
import { changeBlocks, entityKey, rankParts, safeImage, type ChangeBlock, type ChangeLine, type PatchDoc, type PatchEntry } from "@/lib/patchNotes";
import { eachLimited, patchChanges } from "@/lib/patchCache";
import { useFavorites } from "@/stores/favorites";
import { useSessionState } from "@/stores/sessionState";
import { usePatchSeen } from "@/stores/patchSeen";
import { localeTag, t } from "@/i18n";
import { fmtDate, useEntityOpeners, usePatchDoc, usePatchList } from "./usePatches";
import { fold } from "@/lib/searchText";
import { useMyPlay } from "@/hooks/useMyPlay";
import { LightboxProvider, ZoomImage } from "./Lightbox";

type TabId = "read" | "compare" | "history";

export default function PatchNotesPage() {
  const [tab, setTab] = useSessionState<TabId>("patchnotes.tab", "read");
  const { list, error } = usePatchList();
  return (
    <LightboxProvider>
      <PageHeader
        title={t("Patch Notes")}
        subtitle={list?.[0] ? t("Latest: patch {patch} · {date}", { patch: list[0].patch, date: fmtDate(list[0].date) }) : t("Official patch notes from leagueoflegends.com.")}
      />
      {error && <InlineError message={error} />}
      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "read", label: t("Read") },
            { id: "compare", label: t("Compare patches") },
            { id: "history", label: t("Change history") },
          ]}
        />
      </div>
      {!list ? (
        !error && (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={26} />
          </div>
        )
      ) : list.length === 0 ? (
        <EmptyState title={t("No patch notes found")} />
      ) : tab === "read" ? (
        <Reader list={list} />
      ) : tab === "compare" ? (
        <Compare list={list} />
      ) : (
        <ChangeHistory list={list} />
      )}
    </LightboxProvider>
  );
}

/* ------------------------------------------------------------------ */
/* Reader                                                              */
/* ------------------------------------------------------------------ */

function useFavoriteNames() {
  const { champions } = useDDragonChampions();
  const favs = useFavorites((s) => s.champions);
  return useMemo(() => new Set((champions ?? []).filter((c) => favs.includes(c.id)).map((c) => entityKey(c.name))), [champions, favs]);
}

/** Every patch since the beta, on the fan wiki (English). Opened in the default browser. */
const WIKI_PATCHES = "https://wiki.leagueoflegends.com/en-us/Patch";

function Reader({ list }: { list: PatchEntry[] }) {
  const [path, setPath] = useSessionState<string | null>("patchnotes.path", null);
  const [q, setQ] = useSessionState("patchnotes.query", "");
  const [onlyFavs, setOnlyFavs] = useSessionState("patchnotes.onlyFavs", false);
  const [onlyMine, setOnlyMine] = useSessionState("patchnotes.onlyMine", false);
  const mine = useMyPlay();
  const { champions } = useDDragonChampions();
  const myNames = useMemo(() => new Set((champions ?? []).filter((c) => mine.top.includes(Number(c.key))).map((c) => entityKey(c.name))), [champions, mine.top]);
  const [notes, setNotes] = useSessionState("patchnotes.devNotes", true);
  const [listQ, setListQ] = useState("");
  const current = list.find((p) => p.path === path) ?? list[0]!;
  // Asked for one patch (the patch number at the bottom of the social column): pick it once.
  const [wantPatch, setWantPatch] = useSessionState<string | null>("patchnotes.wantPatch", null);
  useEffect(() => {
    if (!wantPatch) return;
    const hit = list.find((p) => p.patch === wantPatch);
    if (hit) setPath(hit.path);
    setWantPatch(null);
  }, [wantPatch, list, setPath, setWantPatch]);
  // Reading the newest notes clears the menu's "New" badge.
  useEffect(() => {
    if (current === list[0] && current.patch) usePatchSeen.getState().markSeen(current.patch);
  }, [current, list]);
  const { doc, error } = usePatchDoc(current.path);
  const favNames = useFavoriteNames();
  const openerFor = useEntityOpeners();

  const s = foldKey(q);
  const filterBlock = (b: ChangeBlock) =>
    (!s || foldKey(b.title).includes(s)) && (!onlyFavs || favNames.has(entityKey(b.title))) && (!onlyMine || myNames.has(entityKey(b.title)));
  const filtering = !!s || onlyFavs || onlyMine;
  const shownList = list.filter((p) => !listQ || p.patch.includes(listQ.trim()) || fold(p.title).includes(fold(listQ.trim())));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <div className="border-gold-5/40 lg:sticky lg:top-0 lg:max-h-[calc(100vh-158px)] lg:self-start lg:border-r lg:pr-[10px]">
        <div className="pb-2">
          <input className="lol-input h-8" placeholder={t("Find a patch")} value={listQ} onChange={(e) => setListQ(e.target.value)} />
        </div>
        <div className="max-h-[60vh] overflow-y-auto lg:max-h-[calc(100vh-223px)]">
          {shownList.map((p) => (
            <button
              key={p.path}
              onClick={() => setPath(p.path)}
              className={`flex w-full items-center justify-between gap-2 border-l-2 px-3 py-[7px] text-left transition-colors duration-150 ${p.path === current.path ? "border-gold-2 bg-gradient-to-r from-gold-6/70 to-transparent" : "border-transparent hover:bg-grey-4/50"}`}
            >
              <span>
                <span className={`block font-display text-[13px] font-bold ${p.path === current.path ? "text-gold-1" : "text-grey-muted"}`}>{p.patch}</span>
                <span className="block text-[11px] text-grey-faint">{fmtDate(p.date)}</span>
              </span>
              {p === list[0] && <span className="text-[9px] font-semibold uppercase tracking-client text-teal-2">{t("Current")}</span>}
            </button>
          ))}
          {/* Riot's site has no notes before 9.1 (2019); the fan wiki keeps every patch. */}
          <div className="border-t border-hex-line px-3 py-3 text-[11px] leading-relaxed text-grey-faint">
            {t("Riot's site has patch notes back to 9.1 (January 2019); 9.4–9.17 are missing there.")}
            <button className="mt-1.5 flex items-start gap-1 text-left text-gold-2 hover:text-gold-1" onClick={() => void openUrl(WIKI_PATCHES)}>
              <ExternalLink size={11} /> {t("Older patches on the League of Legends Wiki")}
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Masthead entry={current} doc={doc} />
        {error && <InlineError message={error} />}
        {!doc && !error && (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={24} />
          </div>
        )}
        {doc && (
          <>
            {/* One row at every size: the filters are icons, their names in the tips. */}
            <div className="sticky top-0 z-10 -mx-1 flex h-[48px] items-center gap-[8px] border-b border-gold-5/40 bg-hex-bg/95 px-1 backdrop-blur">
              <div className="relative min-w-0 flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
                <input className="lol-input h-8 pl-9" placeholder={t("Search champions or items")} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <FilterIcon on={onlyFavs} label={t("Favorites")} detail={t("Only champions you marked as favorite")} onClick={() => setOnlyFavs((v) => !v)}>
                <Star size={15} fill={onlyFavs ? "currentColor" : "none"} />
              </FilterIcon>
              <FilterIcon
                on={onlyMine}
                disabled={myNames.size === 0 && !onlyMine}
                label={t("My champions")}
                detail={myNames.size ? t("Only the champions you played most this season") : t("Open your profile in Profile Analysis once to know your champions")}
                onClick={() => setOnlyMine((v) => !v)}
              >
                <UserRound size={15} />
              </FilterIcon>
              <FilterIcon on={notes} label={notes ? t("Hide developer notes") : t("Show developer notes")} onClick={() => setNotes((v) => !v)}>
                <MessageSquareText size={15} />
              </FilterIcon>
              {/* One menu instead of a row of section buttons, which wrapped over several lines. */}
              {doc.sections.some((sec) => sec.title) && (
                <Select
                  size="sm"
                  className="w-[170px] shrink-0"
                  value=""
                  placeholder={t("Go to section")}
                  aria-label={t("Go to section")}
                  onChange={(id) => document.getElementById(`pn-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  options={doc.sections.filter((sec) => sec.title).map((sec) => ({ value: sec.id, label: sec.title! }))}
                />
              )}
            </div>
            {doc.sections.map((sec, si) => {
              // The opening summary (before the first titled section) is the developers' note too:
              // hidden with the other developer notes.
              const intro = !sec.title && si === doc.sections.findIndex((x) => !!x.title) - 1;
              const blocks = sec.blocks.filter((b) => (b.kind === "change" ? filterBlock(b) : !filtering && (notes || !(intro || !sec.title && si === 0))));
              if (!blocks.length) return null;
              return (
                <section key={sec.id} id={`pn-${sec.id}`} className="scroll-mt-[60px]">
                  {sec.title && <h2 className="mb-1 border-b border-gold-4/60 pb-[8px] font-display text-[18px] font-bold uppercase leading-[24px] tracking-[0.05em] text-gold-1">{sec.title}</h2>}
                  <div className="flex flex-col">
                    {blocks.map((b, i) =>
                      b.kind === "change" ? (
                        <ChangeCard key={`${b.id}-${i}`} block={b} notes={notes} onOpen={openerFor(b.title)} />
                      ) : (
                        <div key={i} className="py-[10px]">
                          <PatchContent node={b.node} />
                        </div>
                      ),
                    )}
                  </div>
                </section>
              );
            })}
            {filtering && !changeBlocks(doc).some(({ block }) => filterBlock(block)) && (
              <div className="p-10 text-center text-[12px] text-grey-faint">{t("Nothing in this patch matches.")}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** A filter of the reader's bar: an icon that stays lit while it is on. */
function FilterIcon({ on, label, detail, disabled, onClick, children }: { on: boolean; label: string; detail?: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      title={detail ? `${label}: ${detail}` : label}
      onClick={onClick}
      className={`flex h-8 w-8 shrink-0 items-center justify-center border transition-colors duration-150 disabled:opacity-40 ${on ? "border-gold-2 bg-gold-6/60 text-gold-1" : "border-gold-5 bg-hex-black/60 text-gold-soft enabled:hover:border-gold-2 enabled:hover:text-gold-1"}`}
    >
      {children}
    </button>
  );
}

function Masthead({ entry, doc }: { entry: PatchEntry; doc: PatchDoc | null }) {
  const banner = doc?.banner ?? safeImage(entry.image);
  const site = `https://www.leagueoflegends.com${entry.path}`;
  return (
    <div className="relative overflow-hidden border border-hex-line">
      {banner && <GameImage src={banner} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />}
      <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/80 to-transparent" />
      <div className="relative flex min-h-[112px] items-end justify-between gap-4 p-[20px]">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-gold-soft">{fmtDate(doc?.date || entry.date)}</div>
          <h2 className="mt-[4px] font-display text-[24px] font-bold leading-[28px] tracking-[0.02em] text-gold-1">
            {entry.patch} {t("Patch Notes")}
          </h2>
          {(doc?.description || entry.description) && <p className="mt-[4px] text-[13px] leading-[18px] text-grey-1">{doc?.description || entry.description}</p>}
        </div>
        <button className="lol-btn-ghost lol-btn-sm shrink-0" onClick={() => void openUrl(site)}>
          <ExternalLink size={12} /> {t("Open on the website")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Change cards                                                        */
/* ------------------------------------------------------------------ */

function LineView({ line }: { line: ChangeLine }) {
  const pad = { paddingLeft: line.depth * 14 };
  if (line.from !== null && line.to !== null) {
    const parts = rankParts(line.from, line.to);
    return (
      <div className="grid grid-cols-1 gap-x-3 py-1 text-[12px] sm:grid-cols-[minmax(120px,34%)_minmax(0,1fr)]" style={pad}>
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-gold-3">{line.label || "—"}</span>
        <span className="leading-relaxed">
          <span className="text-grey-faint">{line.from}</span>
          <span className="mx-1.5 text-gold-4">→</span>
          {parts.map((p, i) => (
            <span key={i} className={p.changed ? "font-semibold text-gold-1" : "text-grey-1"}>
              {p.text}
            </span>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div className="flex gap-2 py-1 text-[12px] leading-relaxed text-grey-1" style={pad}>
      {line.tag && (
        <span className={`mt-0.5 h-fit shrink-0 border px-1 text-[9px] font-bold uppercase tracking-client ${line.tag === "new" ? "border-teal-3 text-teal-1" : "border-loss/60 text-loss"}`}>
          {line.tag === "new" ? t("New") : t("Removed")}
        </span>
      )}
      <span>
        {line.label && <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-gold-3">{line.label}:</span>}
        {line.text}
      </span>
    </div>
  );
}

export function ChangeCard({ block, notes = true, compact, onOpen, aside }: { block: ChangeBlock; notes?: boolean; compact?: boolean; onOpen?: () => void; /** At the right of the title. */ aside?: ReactNode }) {
  return (
    <article className="flex flex-col border-b border-gold-5/40 py-[14px]">
      <header className="flex items-center gap-3">
        {block.icon &&
          (onOpen ? (
            <button type="button" onClick={onOpen} className="shrink-0 transition-[filter] hover:brightness-125" title={t("Open {name}", { name: block.title })}>
              <GameImage src={block.icon} alt="" className="h-10 w-10 border border-gold-4" />
            </button>
          ) : (
            <GameImage src={block.icon} alt="" className="h-10 w-10 shrink-0 border border-gold-4" />
          ))}
        <div className="min-w-0">
          {onOpen ? (
            <button type="button" onClick={onOpen} className="text-left font-display text-[15px] font-bold text-gold-1 hover:underline" title={t("Open {name}", { name: block.title })}>
              {block.title}
            </button>
          ) : (
            <h3 className="font-display text-[15px] font-bold text-gold-1">{block.title}</h3>
          )}
          {block.summary && <p className="text-[11px] text-grey-faint">{block.summary}</p>}
        </div>
        {aside && <div className="ml-auto shrink-0">{aside}</div>}
      </header>
      <div className="mt-[10px] flex flex-col gap-3">
        {notes && block.context && !compact && <p className="border-l-2 border-gold-5 pl-3 text-[12px] italic leading-relaxed text-grey-faint">{block.context}</p>}
        {block.details.map((d, i) => (
          <div key={i}>
            {d.title && (
              <div className="mb-1 flex items-center gap-2">
                {d.icon && <GameImage src={d.icon} alt="" className="h-6 w-6 border border-gold-5" />}
                <span className="font-display text-[12px] font-semibold text-gold-2">{d.title}</span>
              </div>
            )}
            <div className="divide-y divide-hex-line/60">
              {d.lines.map((l, k) => (
                <LineView key={k} line={l} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Other article content, rendered from the parsed document            */
/* ------------------------------------------------------------------ */

const BLOCK_TAGS: Record<string, string> = {
  p: "my-2 text-[13px] leading-relaxed text-grey-1",
  blockquote: "my-3 border-l-2 border-gold-5 pl-3 text-[13px] italic leading-relaxed text-grey-faint",
  h3: "mt-4 mb-2 font-display text-[15px] font-bold text-gold-1",
  h4: "mt-3 mb-1.5 font-display text-[13px] font-semibold text-gold-2",
  ul: "my-2 list-disc pl-5 text-[13px] leading-relaxed text-grey-1",
  ol: "my-2 list-decimal pl-5 text-[13px] leading-relaxed text-grey-1",
  li: "my-0.5",
  table: "my-3 w-full border-collapse text-[12px]",
  td: "border border-hex-line px-2 py-1 text-grey-1",
  th: "border border-hex-line px-2 py-1 text-left text-gold-2",
};

/** The larger copy an article image links to, if the link points at an image. */
function fullImage(img: Element): string | null {
  const href = img.closest("a")?.getAttribute("href");
  return href && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(href) ? safeImage(href) : null;
}

function render(node: Node, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  const kids = () => Array.from(el.childNodes).map((c, i) => render(c, `${key}.${i}`));
  switch (tag) {
    case "script":
    case "style":
    case "iframe":
    case "video":
    case "source":
      return null;
    case "br":
      return <br key={key} />;
    case "hr":
      return <hr key={key} className="my-3 border-hex-line" />;
    case "img": {
      const src = safeImage(el.getAttribute("src"));
      if (!src) return null;
      // Rioter avatars next to their names.
      if (el.closest(".context-designer")) return <GameImage key={key} src={src} alt="" className="h-8 w-8 shrink-0 rounded-full border border-gold-5 object-cover" />;
      // Champion, ability and item icons from Data Dragon.
      if (new URL(src).hostname === "ddragon.leagueoflegends.com") {
        // In an ability heading the icon goes before the name.
        const inHeading = !!el.closest("h3, h4");
        return <GameImage key={key} src={src} alt="" className={`border border-gold-5 object-cover ${inHeading ? "mr-2 inline-block h-7 w-7 align-middle" : "my-1.5 h-10 w-10"}`} />;
      }
      // Art and screenshots: their own size, at most the column's width.
      const w = Number(el.getAttribute("width")) || undefined;
      // A click shows it large; a linked larger copy is used when there is one.
      return (
        <ZoomImage
          key={key}
          src={src}
          full={fullImage(el)}
          frameClassName="mx-auto my-2 w-fit"
          className="block h-auto max-h-[420px] w-full max-w-full object-contain"
          style={w ? { width: Math.min(w, 960) } : undefined}
        />
      );
    }
    case "a": {
      const href = el.getAttribute("href") ?? "";
      const ok = /^https:\/\//.test(href);
      // Image links (skins) open the same image: show the image only.
      if (el.querySelector("img")) return <Fragment key={key}>{kids()}</Fragment>;
      return ok ? (
        <button key={key} className="text-gold-2 underline decoration-gold-5 underline-offset-2 hover:text-gold-1" onClick={() => void openUrl(href)}>
          {kids()}
        </button>
      ) : (
        <Fragment key={key}>{kids()}</Fragment>
      );
    }
    case "strong":
    case "b":
      return (
        <strong key={key} className="font-semibold text-gold-1">
          {kids()}
        </strong>
      );
    case "i":
    case "em":
      return (
        <em key={key} className="italic">
          {kids()}
        </em>
      );
    case "h2":
      return (
        <h2 key={key} className="lol-title mb-2 text-[18px]">
          {kids()}
        </h2>
      );
    default: {
      const cls = BLOCK_TAGS[tag];
      if (cls) {
        const Tag = tag as "p";
        return (
          <Tag key={key} className={cls}>
            {kids()}
          </Tag>
        );
      }
      // Rioter signatures: avatar and name side by side, the group in a row.
      if (el.classList.contains("context-designers"))
        return (
          <div key={key} className="my-2 flex flex-wrap gap-x-5 gap-y-2">
            {kids()}
          </div>
        );
      if (el.classList.contains("context-designer"))
        return (
          <span key={key} className="inline-flex items-center gap-2 text-[12px] font-semibold text-gold-1">
            {kids()}
          </span>
        );
      // Layout wrappers (div, span, header…): keep a block so paragraphs stay apart.
      // Skins and chromas: picture cards with the name underneath, two a row.
      if (el.classList.contains("gs-container"))
        return (
          <div key={key} className="my-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            {kids()}
          </div>
        );
      if (el.classList.contains("skin-box")) {
        const img = el.querySelector("img");
        const src = safeImage(img?.getAttribute("src"));
        const caption = (el.querySelector(".skin-title")?.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!src) return <div key={key}>{kids()}</div>;
        return (
          <figure key={key} className="lol-card flex flex-col overflow-hidden">
            <ZoomImage src={src} full={img && fullImage(img)} caption={caption || undefined} frameClassName="w-full" className="block aspect-video w-full bg-hex-black object-contain" />
            {caption && <figcaption className="border-t border-hex-line px-3 py-2 text-center font-display text-[13px] font-semibold text-gold-1">{caption}</figcaption>}
          </figure>
        );
      }
      return tag === "span" ? <Fragment key={key}>{kids()}</Fragment> : <div key={key}>{kids()}</div>;
    }
  }
}

export function PatchContent({ node }: { node: Element }) {
  return <div className="min-w-0">{render(node, "r")}</div>;
}

/* ------------------------------------------------------------------ */
/* Compare                                                             */
/* ------------------------------------------------------------------ */

type CompareFilter = "all" | "both" | "new" | "old";

/**
 * Two patches side by side. The older one is always on the left and the newer on the right
 * (picking them the other way round swaps them). One table lists everything either patch
 * changed, with a column per patch; a row opens both changes next to each other.
 */
function Compare({ list }: { list: PatchEntry[] }) {
  const [a, setA] = useSessionState<string>("patchnotes.compareA", list[1]?.path ?? list[0]!.path);
  const [b, setB] = useSessionState<string>("patchnotes.compareB", list[0]!.path);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<CompareFilter>("all");
  const [section, setSection] = useState("");
  // The list is newest first: the one further down is the older patch.
  const idx = (p: string) => list.findIndex((x) => x.path === p);
  const [oldPath, newPath] = idx(a) >= idx(b) ? [a, b] : [b, a];
  const setOld = (p: string) => (idx(p) >= idx(newPath) ? (setA(p), setB(newPath)) : (setA(newPath), setB(p)));
  const setNew = (p: string) => (idx(p) <= idx(oldPath) ? (setA(oldPath), setB(p)) : (setA(p), setB(oldPath)));
  const dOld = usePatchDoc(oldPath);
  const dNew = usePatchDoc(newPath);
  const pOld = list.find((p) => p.path === oldPath);
  const pNew = list.find((p) => p.path === newPath);
  const same = oldPath === newPath;

  const rows = useMemo(() => {
    if (!dOld.doc || !dNew.doc) return null;
    const m = new Map<string, { title: string; icon: string | null; section: string; old?: ChangeBlock; new?: ChangeBlock }>();
    for (const { section, block } of changeBlocks(dOld.doc)) m.set(entityKey(block.title), { title: block.title, icon: block.icon, section: section.title, old: block });
    for (const { section, block } of changeBlocks(dNew.doc)) {
      const k = entityKey(block.title);
      const e = m.get(k);
      if (e) {
        e.new = block;
        e.icon ??= block.icon;
        e.section = section.title;
      } else m.set(k, { title: block.title, icon: block.icon, section: section.title, new: block });
    }
    return [...m.entries()].map(([key, v]) => ({ key, ...v }));
  }, [dOld.doc, dNew.doc]);

  const s = foldKey(q);
  const searched = (rows ?? []).filter((r) => (!s || foldKey(r.title).includes(s)) && (!section || r.section === section));
  const counts: Record<CompareFilter, number> = {
    all: searched.length,
    both: searched.filter((r) => r.old && r.new).length,
    new: searched.filter((r) => !r.old && r.new).length,
    old: searched.filter((r) => r.old && !r.new).length,
  };
  const shown = searched
    .filter((r) => (filter === "both" ? r.old && r.new : filter === "new" ? !r.old && r.new : filter === "old" ? r.old && !r.new : true))
    .sort((x, y) => x.title.localeCompare(y.title, localeTag()));
  // Sections in the order the newer patch lists them, then the older one's.
  const sections = [...new Set([...(dNew.doc?.sections ?? []), ...(dOld.doc?.sections ?? [])].map((x) => x.title))].filter((title) => title && (rows ?? []).some((r) => r.section === title));
  const allOpen = shown.length > 0 && shown.every((r) => open.has(r.key));
  const toggle = (k: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const patchOptions = list.map((p) => ({ value: p.path, label: `${t("Patch {patch}", { patch: p.patch })} · ${fmtDate(p.date)}` }));
  const FILTERS: { id: CompareFilter; label: string }[] = [
    { id: "all", label: t("All") },
    { id: "both", label: t("In both") },
    { id: "old", label: t("Only {patch}", { patch: pOld?.patch ?? "" }) },
    { id: "new", label: t("Only {patch}", { patch: pNew?.patch ?? "" }) },
  ];
  const mark = (on: boolean, patch?: string) =>
    on ? (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-gold-1">
        <Check size={12} strokeWidth={3} className="text-gold-2" /> {t("Changed")}
      </span>
    ) : (
      <span className="text-[11.5px] text-grey-faint" title={t("No changes in patch {patch}", { patch: patch ?? "" })}>
        —
      </span>
    );

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Which two patches: older on the left, newer on the right. */}
      <div className="flex flex-wrap items-end gap-3 border-b border-gold-4/60 pb-[16px]">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-client text-grey-faint">{t("Older patch")}</span>
          <Select aria-label={t("Older patch")} value={oldPath} onChange={setOld} options={patchOptions} />
        </label>
        <ArrowRight size={16} className="mb-2.5 shrink-0 text-gold-3" />
        <label className="flex min-w-[220px] flex-1 flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-client text-grey-faint">{t("Newer patch")}</span>
          <Select aria-label={t("Newer patch")} value={newPath} onChange={setNew} options={patchOptions} />
        </label>
        {list.length > 1 && (
          <button
            className="lol-btn-ghost lol-btn-sm mb-0.5"
            onClick={() => {
              setA(list[1]!.path);
              setB(list[0]!.path);
            }}
          >
            {t("Last two patches")}
          </button>
        )}
        {same && <span className="w-full text-[11px] text-loss">{t("Both sides are the same patch. Pick another one.")}</span>}
      </div>

      {(dOld.error || dNew.error) && <InlineError message={(dOld.error || dNew.error)!} />}
      {!rows && !dOld.error && !dNew.error && (
        <div className="flex h-48 items-center justify-center">
          <Spinner size={22} />
        </div>
      )}

      {rows && (
        <div>
          {/* 2. Narrow it down: search, section, and which patch changed it. */}
          <div className="flex flex-wrap items-center gap-2 pb-[10px]">
            <div className="relative min-w-[150px] flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
              <input className="lol-input h-8 pl-9" placeholder={t("Search champions or items")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Select
              size="sm"
              className="w-[150px]"
              value={section}
              onChange={setSection}
              aria-label={t("Section")}
              options={[{ value: "", label: t("All sections") }, ...sections.map((title) => ({ value: title, label: title }))]}
            />
            <div className="flex border border-hex-line">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`h-8 border-r border-hex-line px-2.5 text-[11.5px] last:border-r-0 ${filter === f.id ? "bg-gold-6/70 text-gold-1" : "text-grey-1 hover:text-gold-1"}`}
                >
                  {f.label} <span className="tabular-nums text-grey-faint">{counts[f.id]}</span>
                </button>
              ))}
            </div>
            <button className="ml-auto text-[11px] text-grey-1 hover:text-gold-1" disabled={!shown.length} onClick={() => setOpen(allOpen ? new Set() : new Set(shown.map((r) => r.key)))}>
              {allOpen ? t("Collapse all") : t("Expand all")}
            </button>
          </div>

          {/* 3. One row per champion, item or system: a column per patch. */}
          <div className="grid grid-cols-[minmax(0,1fr)_120px_120px_24px] items-center gap-3 border-b border-gold-5/60 px-[8px] py-2 text-[11px] font-semibold uppercase tracking-client text-grey-faint">
            <span>{t("What changed")}</span>
            <span>{t("Patch {patch}", { patch: pOld?.patch ?? "" })}</span>
            <span>{t("Patch {patch}", { patch: pNew?.patch ?? "" })}</span>
            <span />
          </div>
          {shown.map((r) => {
            const isOpen = open.has(r.key);
            const summary = (r.new ?? r.old)?.summary;
            return (
              <div key={r.key} className="border-b border-gold-5/40 last:border-0">
                <button className="grid w-full grid-cols-[minmax(0,1fr)_120px_120px_24px] items-center gap-3 px-[8px] py-2 text-left transition-colors duration-150 hover:bg-grey-4/50" onClick={() => toggle(r.key)}>
                  <span className="flex min-w-0 items-center gap-3">
                    {r.icon ? <GameImage src={r.icon} alt="" className="h-8 w-8 shrink-0 border border-gold-5" /> : <span className="h-8 w-8 shrink-0" />}
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-gold-1">{r.title}</span>
                      <span className="block truncate text-[11px] text-grey-faint">{summary || r.section}</span>
                    </span>
                  </span>
                  {mark(!!r.old, pOld?.patch)}
                  {mark(!!r.new, pNew?.patch)}
                  <ChevronDown size={14} className={`shrink-0 text-grey-2 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
                {isOpen && (
                  <div className="grid grid-cols-1 gap-x-[24px] gap-y-3 bg-hex-black/40 px-[8px] pb-[6px] pt-[10px] lg:grid-cols-2">
                    <Side label={t("Older patch")} patch={pOld?.patch} block={r.old} icon={r.icon} />
                    <Side label={t("Newer patch")} patch={pNew?.patch} block={r.new} icon={r.icon} />
                  </div>
                )}
              </div>
            );
          })}
          {shown.length === 0 && <div className="p-10 text-center text-[12px] text-grey-faint">{t("Nothing matches.")}</div>}
        </div>
      )}
    </div>
  );
}

function Side({ label, patch, block, icon }: { label: string; patch?: string; block?: ChangeBlock; icon: string | null }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-[11px] font-semibold uppercase tracking-client text-gold-3">{t("Patch {patch}", { patch: patch ?? "" })}</span>
        <span className="text-[10px] uppercase tracking-client text-grey-faint">{label}</span>
      </div>
      {block ? <ChangeCard block={block.icon ? block : { ...block, icon }} /> : <div className="py-[14px] text-[12px] text-grey-1">{t("No changes in this patch.")}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One champion or item through the patches                            */
/* ------------------------------------------------------------------ */

/** How many patches back to look; 0 is every patch the site lists (back to 2019). */
const DEPTHS = [12, 24, 50, 100, 0];

const foldKey = (s: string) => fold(entityKey(s));

function NameSuggestInput({
  names,
  value,
  onChange,
  onPick,
  placeholder,
}: {
  names: string[];
  value: string;
  onChange: (v: string) => void;
  onPick: (name: string) => void;
  placeholder: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const matches = useMemo(() => {
    const q = foldKey(value);
    if (!q) return names.slice(0, 40);
    return names.filter((n) => foldKey(n).includes(q)).slice(0, 40);
  }, [names, value]);

  const showMenu = open && matches.length > 0;

  const updatePos = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const EDGE = 8;
    const GAP = 4;
    const MAX_H = 256;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const spaceBelow = Math.max(0, vh - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(80, Math.min(MAX_H, flipUp ? spaceAbove : spaceBelow));
    const width = Math.min(rect.width, vw - EDGE * 2);
    const left = Math.max(EDGE, Math.min(rect.left, vw - EDGE - width));
    setPos({
      left,
      ...(flipUp ? { bottom: vh - rect.top + GAP } : { top: rect.bottom + GAP }),
      width,
      maxHeight,
    });
  }, []);

  useLayoutEffect(() => {
    if (!showMenu) {
      setPos(null);
      return;
    }
    updatePos();
  }, [showMenu, matches.length, updatePos]);

  useLayoutEffect(() => {
    if (!showMenu || highlighted < 0) return;
    const box = listRef.current;
    const item = optionRefs.current[highlighted];
    if (!box || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [showMenu, highlighted]);

  useEffect(() => {
    if (!showMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inputRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && listRef.current && (target === listRef.current || listRef.current.contains(target))) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [showMenu]);

  const choose = (name: string) => {
    onChange(name);
    setOpen(false);
    setHighlighted(-1);
    onPick(name);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!matches.length) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlighted(0);
      } else {
        setHighlighted((i) => (i + 1) % matches.length);
      }
    } else if (e.key === "ArrowUp" && showMenu) {
      e.preventDefault();
      setHighlighted((i) => (i <= 0 ? matches.length - 1 : i - 1));
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setHighlighted(-1);
    } else if (e.key === "Enter" && showMenu && highlighted >= 0 && matches[highlighted]) {
      e.preventDefault();
      choose(matches[highlighted]!);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        className="lol-input w-72"
        placeholder={placeholder}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlighted(-1);
        }}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={showMenu}
        aria-autocomplete="list"
      />
      {showMenu &&
        createPortal(
          <div
            ref={listRef}
            role="listbox"
            style={
              pos
                ? { left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight }
                : { left: -9999, top: -9999, visibility: "hidden" }
            }
            className="fixed z-[110] overflow-y-auto border border-gold-5 bg-hex-black py-1 shadow-xl shadow-black/80"
          >
            {matches.map((n, idx) => {
              const active = n === value;
              const isHighlighted = idx === highlighted;
              return (
                <button
                  key={n}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setHighlighted(idx)}
                  onClick={() => choose(n)}
                  className={`flex w-full items-center px-3 py-1.5 text-left text-[13px] transition-colors ${
                    active ? "bg-gold-6 text-gold-1" : isHighlighted ? "bg-hex-raised text-gold-1" : "text-grey-1 hover:bg-hex-raised hover:text-gold-1"
                  }`}
                >
                  <span className="truncate">{n}</span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}

function ChangeHistory({ list }: { list: PatchEntry[] }) {
  const { champions } = useDDragonChampions();
  const { shop } = useItems();
  const { top } = useMyPlay();
  // Your champions, to start from with a click.
  const mine = useMemo(() => {
    const names = new Map((champions ?? []).map((c) => [Number(c.key), c.name]));
    return top.flatMap((id) => (names.has(id) ? [{ id, name: names.get(id)! }] : []));
  }, [champions, top]);
  const [query, setQuery] = useSessionState("patchnotes.historyQuery", "");
  const [savedDepth, setDepth] = useSessionState("patchnotes.historyDepth", 12);
  // A depth from an older version (6) falls back to the default.
  const depth = DEPTHS.includes(savedDepth) ? savedDepth : 12;
  const runId = useRef(0);
  const [result, setResult] = useState<{ key: string; done: number; total: number; hits: { entry: PatchEntry; block: ChangeBlock }[]; failed: number } | null>(null);
  const names = useMemo(
    () =>
      [
        ...new Set([
          ...(champions ?? []).map((c) => c.name),
          ...(shop ?? []).filter((i) => i.category !== "consumable" && i.category !== "trinket").map((i) => i.name),
        ]),
      ].sort(),
    [champions, shop],
  );

  const run = (name: string, n: number) => {
    const key = entityKey(name);
    if (!key) return;
    const patches = n ? list.slice(0, n) : list;
    // A new search or depth drops the downloads still queued for the old one.
    const id = ++runId.current;
    const current = () => runId.current === id;
    setResult({ key, done: 0, total: patches.length, hits: [], failed: 0 });
    // Six articles at a time; past patches come from the disk cache after the first search.
    void eachLimited(
      patches,
      6,
      (entry) =>
        patchChanges(entry.path, entry !== list[0])
          .then((blocks) => {
            const found = blocks.filter((block) => entityKey(block.title) === key);
            if (!current()) return;
            setResult((r) => (r ? { ...r, done: r.done + 1, hits: [...r.hits, ...found.map((block) => ({ entry, block }))].sort((x, y) => list.indexOf(x.entry) - list.indexOf(y.entry)) } : r));
          })
          .catch(() => {
            if (current()) setResult((r) => (r ? { ...r, done: r.done + 1, failed: r.failed + 1 } : r));
          }),
      () => !current(),
    );
  };

  // An emptied box brings your champions back.
  const typed = (v: string) => {
    setQuery(v);
    if (v.trim()) return;
    runId.current++;
    setResult(null);
  };

  useEffect(() => {
    if (query) run(query, depth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depth]);

  useEffect(() => () => {
    runId.current++;
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <div className="border-b border-gold-4/60 pb-[16px]">
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(query, depth);
          }}
        >
          <History size={16} className="text-gold-3" />
          <NameSuggestInput names={names} placeholder={t("Champion or item name")} value={query} onChange={typed} onPick={(name) => run(name, depth)} />
          <Select
            className="w-40"
            size="md"
            aria-label={t("Change history")}
            value={String(depth)}
            onChange={(v) => setDepth(Number(v))}
            options={DEPTHS.filter((n) => n < list.length).map((n) => ({
              value: String(n),
              label: n ? t("Last {n} patches", { n }) : t("All patches ({n})", { n: list.length }),
            }))}
          />
          <button className="lol-btn px-4" type="submit" disabled={!query.trim()}>
            {t("Show changes")}
          </button>
          {result && result.done < result.total && (
            <span className="flex items-center gap-2 text-[12px] text-grey-faint">
              <Spinner size={14} /> {t("Loading patches {done}/{total}", { done: result.done, total: result.total })}
            </span>
          )}
        </form>
        {(depth === 0 || depth >= 50) && <p className="mt-2 text-[11px] text-grey-faint">{t("The first search downloads the older patch notes (about 300 KB each); after that they are kept on this computer.")}</p>}
      </div>
      {!result &&
        (mine.length > 0 ? (
          <section>
            <h3 className="font-display text-[16px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Your champions")}</h3>
            <p className="mb-[14px] mt-[4px] text-[13px] text-grey-1">{t("Pick one to see every change it got, newest first, or type any champion or item above.")}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-x-[8px] gap-y-[14px]">
              {mine.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-sound="gridClick"
                  onClick={() => {
                    setQuery(c.name);
                    run(c.name, depth);
                  }}
                  className="group flex min-w-0 flex-col items-center gap-[6px] text-[12px] text-grey-1 transition-[color,filter] duration-150 hover:text-gold-1 hover:brightness-125"
                >
                  <RoundChampionIcon id={c.id} size={48} />
                  <span className="w-full truncate text-center">{c.name}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <EmptyState icon={<History size={28} />} title={t("Follow a champion or item")} detail={t("Every change it got in the patches you choose, newest first.")} />
        ))}
      {result && result.done === result.total && result.hits.length === 0 && (
        <EmptyState title={t("No changes found")} detail={t("Check the name as the patch notes write it.")} />
      )}
      {result && result.failed > 0 && <InlineError message={t("{n} patches could not be loaded.", { n: result.failed })} />}
      {result && result.hits.length > 0 && (
        <ol className="relative ml-2 flex flex-col gap-5 border-l border-gold-5 pl-6">
          {result.hits.map(({ entry, block }, i) => (
            <li key={`${entry.path}-${i}`} className="relative">
              <span className="absolute -left-[31px] top-3 h-3 w-3 rotate-45 border border-gold-3 bg-hex-black" />
              <div className="mb-2 flex items-baseline gap-3">
                <span className="font-display text-[15px] font-bold text-gold-2">{t("Patch {patch}", { patch: entry.patch })}</span>
                <span className="text-[11px] text-grey-faint">{fmtDate(entry.date)}</span>
              </div>
              <ChangeCard block={block} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
