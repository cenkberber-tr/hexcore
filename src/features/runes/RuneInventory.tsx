// Collection › Runes, laid out like the client's: a row of controls (search, path filter, page
// count, Create New, delete mode) over the rune page cards, and a page opens in the client's
// editor over the whole page column, its path's picture behind it. Sizes come from the client's
// own stylesheet (rcp-fe-lol-collections: .inventory-*, .perks-body, construct) at 1280 x 720.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ConfirmDialog, GameImage, InlineError, Spinner } from "@/components/ui";
import { PageCover } from "@/components/PageCover";
import { DURATION, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { usePointerDrag } from "@/hooks/usePointerDrag";
import { createPortal } from "react-dom";
import { moveTo } from "@/lib/order";
import { lcu } from "@/lib/lcu";
import { loadRuneSounds, playPathSound, playRuneSound, playSound } from "@/lib/sounds";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { clearAutoModified, defaultPerks, deletePage, reorderPage, savePage, setCurrentPage, styleRows, type Perk, type PerkStyle, type RuneInventory as Inventory, type RunePage } from "@/lib/runes";
import { notify } from "@/stores/notifications";
import { usePageActive } from "@/components/PageActive";
import { fold } from "@/lib/searchText";
import { t } from "@/i18n";
import { useRuneDetailsPref, type Draft } from "./draft";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/perks/images";

/** The client's colours per path (light, dark) and its art folder. */
const STYLE: Record<number, { key: string; light: string; dark: string }> = {
  8000: { key: "precision", light: "#aea789", dark: "#c8aa6e" },
  8100: { key: "domination", light: "#d44242", dark: "#dc4747" },
  8200: { key: "sorcery", light: "#9faafc", dark: "#6c75f5" },
  8300: { key: "inspiration", light: "#49aab9", dark: "#48b4be" },
  8400: { key: "resolve", light: "#a1d586", dark: "#a4d08d" },
};
/** The client's order of the paths in its filter and pickers. */
const ORDER = [8000, 8100, 8200, 8400, 8300];
const SHARD = { light: "#cebe83", dark: "#dbb062" };
const NONE = { key: "", light: "#dfe5e5", dark: "#adb2b2" };
const styleOf = (id: number) => STYLE[id] ?? NONE;
export const pathColor = (id: number) => styleOf(id).dark;
export const orderStyles = (list: PerkStyle[]) => [...list].sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));

/** A path's glyph drawn in a colour (the client's icons are masks). */
export function PathGlyph({ id, size, color, small, className = "" }: { id: number | "all"; size: number; color?: string; small?: boolean; className?: string }) {
  const url = id === "all" ? `${ART}/runes.svg` : `${ART}/${styleOf(id).key}/${styleOf(id).key}_icon${small ? "_16" : ""}.svg`;
  const style: CSSProperties = {
    width: size,
    height: size,
    background: color ?? (id === "all" ? "linear-gradient(180deg,#dfe5e5,#adb2b2)" : styleOf(id).light),
    WebkitMaskImage: `url(${url})`,
    WebkitMaskRepeat: "no-repeat",
    WebkitMaskPosition: "50% 50%",
    WebkitMaskSize: "contain",
  };
  return <span aria-hidden className={`block shrink-0 ${className}`} style={style} />;
}

const twoDigits = (n: number) => String(n).padStart(2, "0");

export function RuneInventory() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const pagesQ = useLcuQuery<RunePage[]>("/lol-perks/v1/pages", { refetchOn: ["/lol-perks/v1/pages", "/lol-perks/v1/currentpage"] });
  const invQ = useLcuQuery<Inventory>("/lol-perks/v1/inventory", { refetchOn: ["/lol-perks/v1/pages"] });
  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");
  const perks = useMemo(() => new Map((perksQ.data ?? []).map((p) => [p.id, p])), [perksQ.data]);
  const styles = useMemo(() => orderStyles(stylesQ.data?.styles ?? []), [stylesQ.data]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<number | "all">("all");
  const [deleteMode, setDeleteMode] = useState(false);
  const [deleting, setDeleting] = useState<RunePage | null>(null);
  const [busy, setBusy] = useState(false);
  // The page open in the editor ("new" for one not saved yet).
  const [open, setOpen] = useState<number | "new" | null>(null);
  const enter = useTransition(DURATION.fade);

  // A new order shows at once, until the client's own list comes back.
  const [moved, setMoved] = useState<number[] | null>(null);
  const pages = useMemo(() => {
    const list = [...(pagesQ.data ?? [])].filter((p) => p.isEditable)
      // Recommended pages, which stay only for a while, come first, as in the client.
      .sort((a, b) => Number(!!b.isTemporary) - Number(!!a.isTemporary) || (a.order ?? 0) - (b.order ?? 0));
    return moved ? list.sort((a, b) => moved.indexOf(a.id) - moved.indexOf(b.id)) : list;
  }, [pagesQ.data, moved]);
  // The client's notice about pages it had to change is read here (the dot on the sub-tab).
  useEffect(() => {
    void lcu.post("/lol-perks/v1/show-auto-modified-pages-notification").catch(() => undefined);
  }, []);
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return pages.filter((p) => (filter === "all" || p.primaryStyleId === filter) && (!q || fold(p.name).includes(q)));
  }, [pages, filter, query]);

  // A card is dragged to another's place; the others make room as it goes.
  const cards = useRef<HTMLDivElement>(null);
  const reorder = async (from: number, to: number) => {
    const page = shown[from];
    const goal = shown[to];
    if (!page || !goal || from === to) return;
    playSound("drop");
    const ids = pages.map((p) => p.id);
    setMoved(moveTo(ids, ids.indexOf(page.id), ids.indexOf(goal.id)));
    try {
      await reorderPage(page.id, goal.id, to > from);
      await pagesQ.refetch();
    } catch (e) {
      notify.error(t("Could not move the rune page"), errorMessage(e));
    } finally {
      setMoved(null);
    }
  };
  const drag = usePointerDrag<number, number>({
    size: [170, 277],
    // By the grid's places, not by what lies there: the cards are moving.
    targetAt: (x, y) => {
      const box = cards.current?.getBoundingClientRect();
      if (!box || x < box.left - 20 || x > box.right || y < box.top - 40 || y > box.bottom + 40) return null;
      const cols = Math.max(1, Math.floor((box.width + 32) / 202));
      const col = Math.min(cols - 1, Math.max(0, Math.floor((x - box.left + 16) / 202)));
      const row = Math.max(0, Math.floor((y - box.top + 14) / 305));
      return Math.min(shown.length - 1, row * cols + col);
    },
    onStart: () => playSound("drag"),
    onDrop: (id, to) => {
      if (to !== null) void reorder(shown.findIndex((p) => p.id === id), to);
    },
  });
  const heldAt = drag.held === null ? -1 : shown.findIndex((p) => p.id === drag.held);
  const inOrder = heldAt >= 0 && drag.over !== null ? moveTo(shown, heldAt, drag.over) : shown;

  // Leave delete mode once there is nothing left to delete.
  useEffect(() => {
    if (deleteMode && !pages.some((p) => p.isDeletable)) setDeleteMode(false);
  }, [deleteMode, pages]);

  const error = pagesQ.error ?? stylesQ.error ?? perksQ.error;
  if (error && !(pagesQ.data && styles.length && perks.size)) return <InlineError message={error} />;
  if (!pagesQ.data || !styles.length || !perks.size)
    return (
      <div className="flex h-60 items-center justify-center">
        <Spinner size={26} />
      </div>
    );

  const canAdd = !!invQ.data?.canAddCustomPage;
  const total = invQ.data?.ownedPageCount ?? pages.length;

  const remove = (page: RunePage) => {
    setBusy(true);
    void deletePage(page.id)
      .then(async () => {
        notify.success(t("Rune page deleted"), page.name);
        if (open === page.id) setOpen(null);
        await pagesQ.refetch();
      })
      .catch((e) => notify.error(t("Could not delete the rune page"), errorMessage(e)))
      .finally(() => {
        setBusy(false);
        setDeleting(null);
      });
  };

  return (
    <div className="-mr-[32px] ml-[12px] mt-[2px] flex h-[calc(100vh-169px)] min-h-[470px] flex-col">
      {/* .inventory-controls: 40 tall, a line 31 below it. */}
      <div className="box-content flex h-[40px] shrink-0 items-center justify-between border-b border-white/25 pb-[31px] pr-[28px]">
        <div className="flex items-center">
          <div className="relative">
            <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-gold-soft" />
            <input
              className="lol-input h-[30px] w-[196px] border-[rgb(var(--gold-dim))] bg-transparent pl-[30px] text-[12px] tracking-[0.025em]"
              placeholder={t("Search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="ml-[10px] flex">
            {(["all", ...ORDER] as const).map((id) => {
              const active = filter === id;
              const name = id === "all" ? t("All") : styles.find((s) => s.id === id)?.name;
              return (
                <button
                  key={id}
                  type="button"
                  title={name}
                  aria-label={name}
                  aria-pressed={active}
                  onClick={() => setFilter(id)}
                  className={`relative flex h-[26px] w-[42px] items-center justify-center transition-opacity duration-150 ${active ? "opacity-100" : "opacity-40 hover:opacity-100"}`}
                >
                  <PathGlyph id={id} size={28} />
                  {active && <motion.span layoutDependency={0} layoutId={`rune-filter-rail-${rail}`} transition={enter} className="absolute inset-x-0 bottom-[-38px] h-[3px] bg-gold-3" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center">
          <span className="mr-[20px] font-display text-[16px] font-bold tracking-[1px] text-gold-soft">
            {/* A temporary page (recommended runes) takes no slot. */}
            {twoDigits(pages.filter((p) => !p.isTemporary).length)}
            <span className="mx-[3.5px] px-[6px] text-[14px] opacity-20">/</span>
            {twoDigits(total)}
          </span>
          <button
            type="button"
            className="lol-btn h-[32px] w-[127px] justify-center normal-case tracking-[0.05em]"
            disabled={!canAdd}
            title={canAdd ? "" : t("All your rune page slots are in use.")}
            onClick={() => setOpen("new")}
          >
            {t("Create New")}
          </button>
          {/* Delete mode: a switch with the bin on its knob; each card gets its own bin. */}
          <button
            type="button"
            role="switch"
            aria-checked={deleteMode}
            aria-label={t("Delete pages")}
            title={t("Delete pages")}
            disabled={!pages.some((p) => p.isDeletable)}
            onClick={() => setDeleteMode(!deleteMode)}
            className={`relative ml-[9px] h-[26px] w-[48px] rounded-full border transition-colors duration-200 disabled:opacity-40 ${
              deleteMode ? "border-gold-2 bg-[#7a1f24]" : "border-gold-4 bg-grey-4"
            }`}
          >
            <motion.span
              animate={{ x: deleteMode ? 22 : 0 }}
              transition={enter}
              className="absolute left-[-1px] top-[-1px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-gold-2 bg-grey-4 text-gold-1"
            >
              <Trash2 size={13} />
            </motion.span>
          </button>
        </div>
      </div>

      {/* .inventory-cards: 170 x 277 cards, 28 apart (the client's inline blocks add 4), 40 below the line. */}
      <div className="-ml-[14px] min-h-0 flex-1 overflow-y-auto pb-[20px] pl-[14px] pt-[40px] [overflow-x:clip] [scrollbar-gutter:stable]">
        <div ref={cards} className="flex flex-wrap gap-x-[32px] gap-y-[28px]">
          <AnimatePresence initial={false}>
            {inOrder.map((p) => (
              <motion.div key={p.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={enter} className="relative">
                <div className={`touch-none transition-opacity duration-150 ${drag.held === p.id ? "opacity-25" : ""}`} onPointerDown={(e) => !deleteMode && drag.grab(e, p.id)}>
                  <PageCard
                    page={p}
                    perks={perks}
                    styles={styles}
                    onOpen={() => {
                      if (drag.wasDrag.current) return;
                      if (p.autoModifiedSelections?.length) void clearAutoModified(p.id).catch(() => undefined);
                      setOpen(p.id);
                    }}
                  />
                </div>
                <AnimatePresence>
                  {deleteMode && p.isDeletable && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.6 }}
                      transition={enter}
                      onClick={() => setDeleting(p)}
                      aria-label={t("Delete page")}
                      title={t("Delete page")}
                      className="absolute right-[-13px] top-[-13px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-gold-2 bg-grey-4 text-gold-1 transition-colors hover:bg-[#7a1f24]"
                    >
                      <Trash2 size={12} />
                    </motion.button>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {!shown.length && <p className="pt-[20px] text-[12px] text-grey-1">{pages.length ? t("No rune pages match.") : t("You have no rune pages yet.")}</p>}
      </div>

      <AnimatePresence>
        {open !== null && (
          <RuneEditor
            key="editor"
            pages={pages}
            pageId={open}
            styles={styles}
            perks={perks}
            canAdd={canAdd}
            busy={busy}
            onSwitch={setOpen}
            onClose={() => setOpen(null)}
            onDelete={(p) => setDeleting(p)}
            onSaved={async (id) => {
              await pagesQ.refetch();
              setOpen(id);
            }}
            refetch={async () => {
              await pagesQ.refetch();
            }}
          />
        )}
      </AnimatePresence>

      {heldAt >= 0 &&
        createPortal(
          <div ref={drag.ghost} className="pointer-events-none fixed left-0 top-0 z-[160] shadow-[0_10px_30px_rgba(0,0,0,0.7)] outline outline-1 outline-gold-2">
            <PageCard page={shown[heldAt]!} perks={perks} styles={styles} onOpen={() => undefined} />
          </div>,
          document.body,
        )}

      <ConfirmDialog
        open={deleting !== null}
        title={t("Delete rune page?")}
        confirmLabel={t("Delete")}
        danger
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove(deleting)}
      >
        <span className="text-gold-1">{deleting?.name}</span> {t("will be deleted from your account.")}
      </ConfirmDialog>
    </div>
  );
}

/** The client's mark over a page that isn't complete. */
const INCOMPLETE = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/perks/images/exclamation.svg) center / contain no-repeat";

/** .inventory-card: the path's card art, the name and the keystone with the secondary path; on hover, the page's runes. */
function PageCard({ page, perks, styles, onOpen }: { page: RunePage; perks: Map<number, Perk>; styles: PerkStyle[]; onOpen: () => void }) {
  const primary = styles.find((s) => s.id === page.primaryStyleId);
  const secondary = styles.find((s) => s.id === page.subStyleId);
  const keystone = perks.get(page.selectedPerkIds[0]!);
  const p = styleOf(page.primaryStyleId);
  const s = styleOf(page.subStyleId);
  // The client's card art shows the secondary path and the keystone on the primary path's construct.
  const art = primary?.assetMap;
  const base = `p${page.primaryStyleId}_s${page.subStyleId || 0}_k`;
  const card = lcuAssetUrl(art?.[`${base}${page.selectedPerkIds[0] || 0}`] ?? art?.[`${base}0`]) ?? (p.key ? `${ART}/${p.key}/inventory_card.jpg` : null);
  const names = (ids: number[]) => ids.map((id) => perks.get(id)?.name).filter(Boolean) as string[];
  return (
    <button type="button" data-sound="runePick" onClick={onOpen} className="group relative block h-[277px] w-[170px] overflow-hidden bg-black text-left">
      <span
        aria-hidden
        className={`absolute inset-0 scale-[1.02] bg-cover bg-center transition-[opacity,transform,clip-path] duration-200 [clip-path:polygon(1%_1%,99%_1%,99%_99%,1%_99%)] group-hover:scale-100 group-hover:opacity-20 group-hover:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%)] ${page.isValid === false ? "opacity-80 grayscale" : ""}`}
        style={{ backgroundImage: card ? `url(${card})` : undefined }}
      />
      <span
        aria-hidden
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg,transparent 0,transparent 26%,rgba(0,0,0,.05) 32%,rgba(0,0,0,.26) 48%,rgba(0,0,0,.81) 81%,rgba(0,0,0,.94) 92%,#000)" }}
      />
      {/* .inventory-card-details */}
      <span
        className="absolute inset-0 border p-[14px] font-display text-[10px] uppercase leading-[13px] tracking-[0.3pt] text-[#aaa] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        style={{ borderImage: "linear-gradient(180deg,#fff,rgb(var(--gold-2))) 1" }}
      >
        <span className="block" style={{ color: p.dark }}>
          {primary?.name}
        </span>
        <span className="my-[10px] block pl-[15px]">
          {names(page.selectedPerkIds.slice(0, 4)).map((n, i) => (
            <span key={i} className="block pb-[1px]">
              <span className={`-ml-[15px] mr-[5px] inline-block ${i === 0 ? "scale-150" : ""}`}>◆</span>
              {n}
            </span>
          ))}
        </span>
        <span className="block" style={{ color: s.dark }}>
          {secondary?.name}
        </span>
        <span className="my-[10px] block pl-[15px]">
          {names(page.selectedPerkIds.slice(4, 6)).map((n, i) => (
            <span key={i} className="block pb-[1px]">
              <span className="-ml-[15px] mr-[5px] inline-block">◆</span>
              {n}
            </span>
          ))}
        </span>
      </span>
      {page.isValid === false && (
        <span title={t("This page isn't complete.")} className="absolute left-[45px] top-[90px] flex h-[80px] w-[80px] items-center justify-center rounded-full border-2 border-[#ff2345] bg-black/40 shadow-[inset_0_0_38px_rgba(255,35,69,0.5),0_0_38px_rgba(255,35,69,0.5)] transition-opacity duration-200 group-hover:opacity-0">
          <span aria-hidden className="h-[24px] w-[26px] bg-[#ff2345]" style={{ mask: INCOMPLETE, WebkitMask: INCOMPLETE }} />
        </span>
      )}
      <span className={`absolute inset-x-0 bottom-0 flex flex-col justify-end ${page.isValid === false ? "grayscale" : ""}`}>
        {!!page.autoModifiedSelections?.length && (
          <span className="mb-[8px] flex items-center px-[14px] font-display text-[12px] font-bold uppercase leading-[13px] tracking-[0.075em] text-gold-3">
            <span className="mr-[7px] h-[6px] w-[6px] rounded-full bg-gold-1 shadow-[0_0_6px_2px_rgb(var(--gold-3))]" />
            {t("Updated")}
          </span>
        )}
        <span className="mb-[12px] line-clamp-2 px-[14px] font-display text-[12px] font-bold leading-[13px] tracking-[0.075em] text-gold-1">{page.name}</span>
        <span className="relative ml-[14px] flex h-[48px] items-center border-t border-white/25">
          <span aria-hidden className="absolute right-0 top-[-1px] h-px w-0 bg-[hsla(40,45%,61%,0.4)] transition-[width] duration-200 group-hover:w-full" />
          {keystone && <GameImage src={lcuAssetUrl(keystone.iconPath)} alt={keystone.name} className="-my-[9.75px] -ml-[9.75px] mr-[0.25px] h-[45.5px] w-[45.5px]" />}
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-white/20">
            {s.key && <PathGlyph id={page.subStyleId} size={18} small className="opacity-80" />}
          </span>
          {page.current && (
            <span className="ml-auto mr-[10px] flex items-center gap-[5px] text-[10px] uppercase tracking-[0.1em] text-[rgb(var(--cool-lit))]" title={t("This page is the active one")}>
              <span className="h-[6px] w-[6px] rounded-full bg-[rgb(var(--cool-lit))] shadow-[0_0_6px_rgb(var(--cool-lit))]" />
              {t("Active")}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

// ——— The editor ————————————————————————————————————————————————————————————————

/** Only a round box's edge, `px` wide. */
const ringMask = (px: number) => `radial-gradient(closest-side, transparent calc(100% - ${px + 0.5}px), #000 calc(100% - ${px}px))`;

/** Positions in the editor (from the client at 1280 x 720, relative to the page column below the top bar). */
const P_X = 58; // primary path's line
const S_X = 383; // secondary path's line
const RING_Y = 139;
const KEY_Y = 257;
const ROW_Y = [354, 442, 530];
const SUB_Y = [228, 306, 384];
const SHARD_Y = [443, 487, 531];
const ROW_X = [146, 211, 276];
const SUB_X = [470, 535, 600];
/** Four keystones, or three in the columns of the runes below: either way round the rows' middle. */
const KEY_X = [137, 186, 236, 285];
const keyX = (i: number, count: number) => (count === 3 ? ROW_X : KEY_X)[i] ?? KEY_X[0]! + i * 49;

/** Runs what it is given, after asking when there are changes to lose; null while there is no editor. */
export type LeaveGuard = MutableRefObject<((go: () => void) => void) | null>;

/** The editor inside champion select's rune window, which has its own tabs, close button and bottom row. */
interface InWindow {
  guard: LeaveGuard;
  /** A new page starts from this one's runes. */
  seed?: RunePage;
  newName: string;
  /** Runes are set by themselves: the page only shows. */
  locked?: boolean;
  /** Saves a new page when there is no free slot for it. */
  create?: (draft: Draft) => Promise<void>;
  /** Saves an edited temporary page where it stays. */
  keep?: (draft: Draft) => Promise<void>;
  /** Runes just chosen outside the editor (a new `n` each time): shown at once, before the client has them. */
  chosen?: { n: number } & Pick<Draft, "primaryStyleId" | "subStyleId" | "selectedPerkIds">;
  /** The runes are for a Swiftplay pick: after a page is saved, they go there too. No active page to choose, and no tab beside the name. */
  after?: (draft: Draft) => Promise<void>;
  /** Goes around every other save: champion select notes that the runes are the player's own. */
  save?: <T>(write: () => Promise<T>) => Promise<T>;
}

export function RuneEditor({
  pages,
  pageId,
  styles,
  perks,
  canAdd,
  busy,
  onSwitch,
  onClose,
  onDelete,
  onSaved,
  refetch,
  inWindow,
}: {
  inWindow?: InWindow;
  pages: RunePage[];
  pageId: number | "new";
  styles: PerkStyle[];
  perks: Map<number, Perk>;
  canAdd: boolean;
  busy: boolean;
  onSwitch: (id: number | "new") => void;
  onClose: () => void;
  onDelete: (page: RunePage) => void;
  onSaved: (id: number | "new") => Promise<void>;
  refetch: () => Promise<void>;
}) {
  const page = typeof pageId === "number" ? pages.find((p) => p.id === pageId) : undefined;
  const byId = useMemo(() => new Map(styles.map((s) => [s.id, s])), [styles]);
  const fresh = (): Draft => {
    if (page) return { id: page.id, isTemporary: page.isTemporary, name: page.name, primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, selectedPerkIds: [...page.selectedPerkIds] };
    const seed = inWindow?.seed;
    if (seed?.selectedPerkIds?.length === 9) return { name: inWindow!.newName, primaryStyleId: seed.primaryStyleId, subStyleId: seed.subStyleId, selectedPerkIds: [...seed.selectedPerkIds] };
    const a = styles[0]!;
    const b = styles[1]!;
    return { name: inWindow?.newName ?? t("New rune page"), primaryStyleId: a.id, subStyleId: b.id, selectedPerkIds: defaultPerks(a, b) };
  };
  const [draft, setDraft] = useState<Draft>(fresh);
  // Load the page when switching pages (not on every refetch).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(fresh()), [pageId]);
  const chosen = inWindow?.chosen;
  const chosenN = useRef(chosen?.n);
  useEffect(() => {
    if (!chosen || chosen.n === chosenN.current) return;
    chosenN.current = chosen.n;
    setDraft((d) => ({ ...d, primaryStyleId: chosen.primaryStyleId, subStyleId: chosen.subStyleId, selectedPerkIds: [...chosen.selectedPerkIds] }));
  }, [chosen]);
  // The same page with other runes (automatic runes write over Hexcore's page): followed, unless something was changed here.
  const runesOf = (x: Pick<Draft, "primaryStyleId" | "subStyleId" | "selectedPerkIds">) => [x.primaryStyleId, x.subStyleId, ...x.selectedPerkIds].join();
  const saved = page ? runesOf(page) : "";
  const lastSaved = useRef({ pageId, saved });
  useEffect(() => {
    const last = lastSaved.current;
    lastSaved.current = { pageId, saved };
    if (page && last.pageId === pageId && last.saved !== saved) setDraft((d) => (runesOf(d) === last.saved ? { ...d, primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, selectedPerkIds: [...page.selectedPerkIds] } : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, saved]);
  const cup = useId();
  useEffect(loadRuneSounds, []);
  const locked = inWindow?.locked ?? false;
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [menu, setMenu] = useState(false);
  // An action waiting on "discard changes?": close, or switch to another page.
  const [pending, setPending] = useState<{ kind: "close" } | { kind: "switch"; id: number | "new" } | { kind: "go"; go: () => void } | null>(null);
  const [details, setDetails] = useRuneDetailsPref();
  const [shift, setShift] = useState(false);
  const detailed = details || shift;
  const enter = useTransition(DURATION.fade);
  const active = usePageActive();

  const dirty =
    // In champion select a new page is only begun by changing something.
    (pageId === "new" && (!inWindow || JSON.stringify(draft) !== JSON.stringify(fresh()))) ||
    (!!page &&
      (draft.name !== page.name ||
        draft.primaryStyleId !== page.primaryStyleId ||
        draft.subStyleId !== page.subStyleId ||
        draft.selectedPerkIds.join(",") !== page.selectedPerkIds.join(",")));

  const leave = (next: { kind: "close" } | { kind: "switch"; id: number | "new" } | { kind: "go"; go: () => void }) => {
    if (dirty && !(next.kind === "switch" && next.id === pageId)) return setPending(next);
    if (next.kind === "close") onClose();
    else if (next.kind === "go") next.go();
    else onSwitch(next.id);
  };

  // Shift shows the long descriptions while held, Escape closes (as in the client).
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const guard = inWindow?.guard;
  useEffect(() => {
    if (!guard) return;
    guard.current = (go) => leaveRef.current({ kind: "go", go });
    return () => {
      guard.current = null;
    };
  }, [guard]);
  const blocked = pending !== null || renaming || menu;
  useEffect(() => {
    if (!active) return;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShift(true);
      if (e.key === "Escape" && !guard && !blocked && !document.querySelector("[role=dialog]")) leaveRef.current({ kind: "close" });
    };
    const up = (e: KeyboardEvent) => e.key === "Shift" && setShift(false);
    const blur = () => setShift(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [active, blocked, guard]);

  async function save() {
    setSaving(true);
    try {
      const name = draft.name.trim() || t("New rune page");
      // The client writes over its temporary page as champion select ends: what is made of one goes on Hexcore's.
      const res = draft.isTemporary && inWindow?.keep ? await inWindow.keep({ ...draft, name }) : pageId === "new" && inWindow?.create ? await inWindow.create({ ...draft, name }) : await (inWindow?.save ?? ((write) => write()))(() => savePage({ ...draft, name }));
      await inWindow?.after?.({ ...draft, name });
      notify.success(t("Rune page saved"), name);
      // Kept without the spaces around it: the page isn't changed any more.
      setDraft((d) => (d.name === draft.name ? { ...d, name } : d));
      await onSaved(pageId === "new" && res && typeof res === "object" && "id" in res ? (res as RunePage).id : pageId);
    } catch (e) {
      notify.error(t("Could not save the rune page"), errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const primary = byId.get(draft.primaryStyleId);
  const secondary = byId.get(draft.subStyleId);
  const p = styleRows(primary);
  const s = styleRows(secondary);
  const sel = draft.selectedPerkIds;
  const set = (i: number, id: number) => setDraft({ ...draft, selectedPerkIds: sel.map((x, j) => (j === i ? id : x)) });
  const pickPrimary = (id: number) => {
    if (id === draft.primaryStyleId) return;
    const sub = id === draft.subStyleId ? styles.find((x) => x.id !== id)!.id : draft.subStyleId;
    setDraft({ ...draft, primaryStyleId: id, subStyleId: sub, selectedPerkIds: defaultPerks(byId.get(id)!, byId.get(sub)!) });
  };
  const pickSecondary = (id: number) => {
    if (id === draft.subStyleId || id === draft.primaryStyleId) return;
    const rows = styleRows(byId.get(id)).rows;
    setDraft({ ...draft, subStyleId: id, selectedPerkIds: [...sel.slice(0, 4), rows[0]![0]!, rows[1]![0]!, ...sel.slice(6)] });
  };
  // Secondary: two runes from two different rows; picking a third row drops the older pick.
  const subRow = (id: number) => s.rows.findIndex((r) => r.includes(id));
  const pickSub = (id: number) => {
    const [a, b] = [sel[4]!, sel[5]!];
    if (id === a || id === b) return;
    const row = subRow(id);
    let next: [number, number];
    if (subRow(a) === row) next = [id, b];
    else if (subRow(b) === row) next = [a, id];
    else next = [b, id];
    setDraft({ ...draft, selectedPerkIds: [...sel.slice(0, 4), next[0], next[1], ...sel.slice(6)] });
  };

  const pc = styleOf(draft.primaryStyleId);
  const sc = styleOf(draft.subStyleId);
  const tip = (perk: Perk | undefined) => {
    if (!perk) return "";
    const desc = stripTags((detailed ? perk.longDesc || perk.shortDesc : perk.shortDesc) ?? "").trim();
    return desc ? `${perk.name}\n${desc}` : perk.name;
  };
  // The parts below are the client's own components (perks: perk-icon-button, selected-style-icon-button,
  // style-icon-button, progress-bar, progress-icon-button), sizes and light included.
  const down = (c: { light: string; dark: string }) => `linear-gradient(180deg, ${c.light}, ${c.dark})`;
  const rune = (id: number, x: number, y: number, size: number, on: boolean, onPick: () => void, color: { light: string; dark: string }, kind: "keystone" | "rune" | "shard") => {
    const perk = perks.get(id);
    return (
      <button
        key={`${kind}-${y}-${id}`}
        type="button"
        data-sound="none"
        aria-pressed={on}
        aria-disabled={locked}
        onClick={() => {
          if (locked || on) return;
          playRuneSound(id);
          onPick();
        }}
        onMouseEnter={() => locked || playSound("runeHover")}
        title={tip(perk)}
        className={`group/rune absolute rounded-full bg-grey-4 ${locked ? "cursor-default" : ""}`}
        style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}
      >
        {/* Not chosen: grey at half strength on its own dark disc, so it reads over any picture. */}
        <span className={`absolute inset-0 transition-[opacity,filter] duration-150 ${on ? "" : `opacity-50 grayscale ${locked ? "" : "group-hover/rune:opacity-100 group-hover/rune:grayscale-0"}`}`}>
          <span aria-hidden className="absolute inset-0 rounded-full" style={{ background: down(color), WebkitMask: ringMask(2), mask: ringMask(2) }} />
          {kind === "keystone" ? (
            <GameImage src={perk ? lcuAssetUrl(perk.iconPath) : null} alt={perk?.name ?? ""} className="pointer-events-none absolute left-[-37.5%] top-[-37.5%] h-[175%] w-[175%] max-w-none" />
          ) : (
            <>
              <GameImage src={perk ? lcuAssetUrl(perk.iconPath) : null} alt={perk?.name ?? ""} className="absolute inset-[2px] h-[calc(100%-4px)] w-[calc(100%-4px)] rounded-full object-cover" />
              <span aria-hidden className="absolute inset-0 rounded-full shadow-[inset_0_0_7px_2px_rgba(0,0,0,.85),0_0_1px_#000]" style={{ clipPath: "circle(calc(50% - 2px))" }} />
            </>
          )}
        </span>
        <span aria-hidden className={`pointer-events-none absolute inset-[-7px] scale-110 rounded-full opacity-0 transition-[opacity,transform] duration-150 ${locked ? "" : "group-hover/rune:scale-100 group-hover/rune:opacity-50"}`} style={{ background: down(color), WebkitMask: ringMask(3), mask: ringMask(3) }} />
      </button>
    );
  };

  /** The path's line: a soft band with a brighter core, glowing in its colour. */
  const line = (x: number, top: number, bottom: number, color: { light: string; dark: string }) => (
    <span aria-hidden className="absolute w-[10px] rounded-full border-x border-black/40 transition-[background] duration-300" style={{ left: x - 5, top, height: bottom - top, background: `linear-gradient(180deg, ${color.light}38, ${color.dark}38)` }}>
      <span className="absolute inset-y-0 left-[2px] right-[2px]" style={{ background: `linear-gradient(180deg, ${color.light}b0, ${color.dark}80)`, filter: `drop-shadow(0 0 5px ${color.light}90)` }} />
    </span>
  );
  const node = (x: number, y: number, color: { light: string; dark: string }, size = 18) => (
    <span aria-hidden className="absolute rounded-full transition-[background] duration-300" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, padding: 2, background: down(color), boxShadow: "0 0 3px #000" }}>
      <span className="flex h-full w-full items-center justify-center rounded-full bg-grey-4">
        <span className="rounded-full" style={{ width: size > 20 ? 10 : 8, height: size > 20 ? 10 : 8, background: `linear-gradient(180deg, #fff, ${color.light})`, filter: `drop-shadow(0 0 3px ${color.light})` }} />
      </span>
    </span>
  );
  const divider = (x1: number, x2: number, y: number) => (
    <span aria-hidden className="absolute h-px bg-gold-4/70" style={{ left: x1, top: y, width: x2 - x1 }}>
      <span className="absolute left-0 top-[-2px] h-[5px] w-[5px] -translate-x-full rotate-45 border border-gold-4" />
      <span className="absolute right-0 top-[-2px] h-[5px] w-[5px] translate-x-full rotate-45 border border-gold-4" />
    </span>
  );
  /** The keystones' frame: the client's bracketed line, above and turned over below. */
  const bracket = (y: number, flip: boolean) => {
    const mask = `url(${ART}/primary-perk-selector/keystone-border.svg) 0 0 / 286px 9px no-repeat`;
    return <span aria-hidden className="absolute left-[25px] h-[9px] w-[286px]" style={{ top: y, transform: flip ? "scaleY(-1)" : undefined, background: `linear-gradient(90deg, transparent, ${pc.dark} 50%, transparent)`, WebkitMask: mask, mask }} />;
  };
  /** The chosen path: its sign in three arcs that fade out, and the cup its line hangs from. */
  const ring = (id: number, x: number) => {
    const c = styleOf(id);
    return (
      <span aria-hidden className="absolute h-[64px] w-[64px]" style={{ left: x - 32, top: RING_Y - 32 }}>
        {[0, 120, 240].map((turn) => (
          <span key={turn} className="absolute inset-0 rounded-full" style={{ transform: `rotate(${turn}deg) translateY(6%)`, background: `linear-gradient(180deg, ${c.light}, transparent 70%)`, WebkitMask: ringMask(2), mask: ringMask(2) }} />
        ))}
        <span className="absolute inset-0 flex items-center justify-center">
          <PathGlyph id={id} size={35} />
        </span>
        <svg className="absolute left-[-10px] top-[52px]" width="84" height="26" viewBox="0 0 84 26" fill="none">
          <defs>
            <linearGradient id={`${cup}-${id}`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={c.light} stopOpacity="0" />
              <stop offset="0.5" stopColor={c.light} />
              <stop offset="1" stopColor={c.light} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M6 2 A44 44 0 0 0 78 2" stroke={`url(#${cup}-${id})`} strokeWidth="2.5" />
          <path d="M36 17 H48 L42 25 Z" fill={c.light} />
        </svg>
      </span>
    );
  };
  const picker = (ids: number[], xs: number[], current: number, first: boolean, onPick: (id: number) => void) =>
    ids.map((id, i) => {
      const on = id === current;
      const name = byId.get(id)?.name;
      return (
        <button
          key={id}
          type="button"
          data-sound="none"
          aria-disabled={locked}
          onClick={() => {
            if (locked || on) return;
            playPathSound(id, first);
            onPick(id);
          }}
          onMouseEnter={() => locked || playSound("runeHover")}
          title={name}
          aria-label={name}
          aria-pressed={on}
          className={`absolute flex h-[45px] w-[45px] items-center justify-center rounded-full transition-opacity duration-150 ${on ? "opacity-80" : "opacity-60"} ${locked ? "cursor-default" : "hover:opacity-100"}`}
          style={{ left: xs[i]! - 22.5, top: RING_Y - 22.5 }}
        >
          <PathGlyph id={id} size={24} />
          <span aria-hidden className={`absolute inset-0 rounded-full transition-[opacity,transform] duration-150 ${on ? "" : "scale-[1.15] opacity-0"}`} style={{ background: "linear-gradient(180deg, rgb(var(--gold-4)), rgb(var(--gold-2)) 50%, rgb(var(--gold-4)))", WebkitMask: ringMask(2), mask: ringMask(2) }} />
        </button>
      );
    });

  const subIds = ORDER.filter((id) => id !== draft.primaryStyleId && byId.has(id));
  const keystone = sel[0];

  const editor = (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={enter}
        className={`pointer-events-auto select-none ${inWindow ? "relative h-full" : "absolute inset-0"}`}
      >
        {/* The path's picture (.lol-perks-construct-minspec-component: 1280 x 720 from the window's top). */}
        <div aria-hidden className="absolute inset-0 overflow-hidden bg-hex-black">
          <AnimatePresence initial={false}>
            <motion.div key={`${draft.primaryStyleId}-${draft.subStyleId}-${keystone}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={enter} className="absolute inset-0">
              {pc.key && (
                <>
                  <img src={`${ART}/construct/${draft.primaryStyleId}/environment.jpg`} alt="" className="absolute left-[-1px] top-[-82px] h-[720px] w-[1162px] max-w-none object-cover" />
                  <img src={`${ART}/construct/${draft.primaryStyleId}/construct.png`} alt="" className="absolute left-[461px] top-[-82px] h-[720px] w-[700px] max-w-none" />
                  <img
                    src={`${ART}/construct/${draft.primaryStyleId}/second/${draft.subStyleId}.png`}
                    alt=""
                    onError={(e) => (e.currentTarget.style.display = "none")}
                    className="absolute left-[461px] top-[-82px] h-[720px] w-[700px] max-w-none"
                  />
                  <img
                    src={`${ART}/construct/${draft.primaryStyleId}/keystones/${keystone}.png`}
                    alt=""
                    onError={(e) => (e.currentTarget.style.display = "none")}
                    className="absolute left-[511px] top-[-57px] h-[670px] w-[600px] max-w-none"
                  />
                </>
              )}
            </motion.div>
          </AnimatePresence>
          <div className="absolute inset-y-0 left-0 w-[700px] bg-[linear-gradient(90deg,rgb(var(--hex-black)/0.35),rgb(var(--hex-black)/0.2)_70%,transparent)]" />
        </div>

        {/* Header (.perks-body-content: 32 from the top, 35 in). */}
        <div className={`absolute top-[38px] flex h-[30px] items-center ${inWindow && !inWindow.after ? "left-[150px]" : "left-[35px]"}`}>
          <button
            type="button"
            disabled={locked}
            onClick={() => setRenaming(true)}
            title={t("Rename")}
            aria-label={t("Rename")}
            className="flex h-[28px] w-[28px] items-center justify-center rounded-full border border-gold-2 bg-grey-4/80 text-gold-1 transition-colors enabled:hover:border-gold-1 disabled:border-grey-2 disabled:text-grey-2"
          >
            <Pencil size={13} />
          </button>
          <div className="relative ml-[10px] w-[280px]">
            {renaming ? (
              <input
                autoFocus
                maxLength={50}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                onBlur={() => setRenaming(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") {
                    e.stopPropagation();
                    setRenaming(false);
                  }
                }}
                className="lol-input h-[30px] w-full border-gold-4 bg-hex-black/80 font-display text-[16px] font-bold tracking-[0.05em]"
              />
            ) : (
              <button type="button" disabled={locked} onClick={() => setMenu(!menu)} className="flex h-[30px] max-w-full items-center gap-[8px] text-left" aria-haspopup="listbox" aria-expanded={menu}>
                <span className="truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{draft.name || t("New rune page")}</span>
                <span className="flex shrink-0 flex-col text-gold-soft">
                  <ChevronUp size={10} strokeWidth={3} className="-mb-[2px]" />
                  <ChevronDown size={10} strokeWidth={3} />
                </span>
              </button>
            )}
            <AnimatePresence>
              {menu && <PageMenu pages={pages} current={pageId} onPick={(id) => (setMenu(false), leave({ kind: "switch", id }))} onClose={() => setMenu(false)} />}
            </AnimatePresence>
          </div>
          <button type="button" className="lol-btn ml-[10px] h-[30px] w-[88px] justify-center normal-case tracking-[0.05em]" disabled={!dirty || saving || busy || locked} onClick={() => void save()}>
            {saving ? <Spinner size={14} /> : t("Save")}
          </button>
          <button
            type="button"
            disabled={!canAdd || locked}
            onClick={() => leave({ kind: "switch", id: "new" })}
            title={canAdd ? t("New rune page") : t("All your rune page slots are in use.")}
            aria-label={t("New rune page")}
            className="ml-[12px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-gold-2 bg-grey-4/80 text-gold-1 transition-colors hover:border-gold-1 disabled:border-grey-2 disabled:text-grey-2"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            disabled={!page?.isDeletable || busy || locked}
            onClick={() => page && onDelete(page)}
            title={t("Delete page")}
            aria-label={t("Delete page")}
            className="ml-[10px] flex h-[28px] w-[28px] items-center justify-center rounded-full border border-gold-2 bg-grey-4/80 text-gold-1 transition-colors hover:border-gold-1 disabled:border-grey-2 disabled:text-grey-2"
          >
            <Trash2 size={13} />
          </button>
          {/* Hexcore's own: make this page the active one without changing it. */}
          {page && !page.current && !inWindow?.after && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void setCurrentPage(page.id)
                  .then(refetch)
                  .then(() => notify.success(t("Active rune page changed"), page.name))
                  .catch((e) => notify.error(t("Could not change the active page"), errorMessage(e)))
              }
              title={t("Make active")}
              aria-label={t("Make active")}
              className="ml-[10px] flex h-[28px] w-[28px] items-center justify-center rounded-full border border-teal-2/70 bg-grey-4/80 text-[rgb(var(--cool-lit))] transition-colors hover:border-[rgb(var(--cool-lit))]"
            >
              <Check size={14} />
            </button>
          )}
        </div>

        {/* Close, on the top bar's edge like the client's. */}
        {!inWindow && (
        <button
          type="button"
          onClick={() => leave({ kind: "close" })}
          title={t("Close")}
          aria-label={t("Close")}
          className="absolute right-[17px] top-[-21px] flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 text-gold-soft shadow-[0_0_8px_rgba(0,0,0,0.8)] transition-colors hover:border-gold-2 hover:text-gold-1"
        >
          <X size={16} strokeWidth={2.5} />
        </button>
        )}

        {/* Primary path */}
        {line(P_X, RING_Y + 32, ROW_Y[2]!, pc)}
        {ring(draft.primaryStyleId, P_X)}
        {picker(ORDER.filter((id) => byId.has(id)), [132, 172, 211, 250, 290], draft.primaryStyleId, true, pickPrimary)}
        <span className="absolute left-[113px] top-[184px] font-display text-[10px] font-bold uppercase tracking-[0.15em] transition-colors duration-300" style={{ color: pc.dark }}>{t("Keystones")}</span>
        {bracket(199, false)}
        {bracket(306, true)}
        {divider(111, 311, 398)}
        {divider(111, 311, 486)}
        {[KEY_Y, ...ROW_Y].map((y) => (
          <span key={y}>{node(P_X, y, pc, y === KEY_Y ? 24 : 18)}</span>
        ))}
        {p.keystones.map((id, i) => rune(id, keyX(i, p.keystones.length), KEY_Y, 38, sel[0] === id, () => set(0, id), pc, "keystone"))}
        {p.rows.map((row, ri) => row.map((id, i) => rune(id, ROW_X[i] ?? ROW_X[0]! + i * 65, ROW_Y[ri]!, 38, sel[ri + 1] === id, () => set(ri + 1, id), pc, "rune")))}

        {/* Secondary path, then the shards */}
        {line(S_X, RING_Y + 32, 354, sc)}
        {line(S_X, SHARD_Y[0]!, SHARD_Y[2]!, SHARD)}
        {ring(draft.subStyleId, S_X)}
        {picker(subIds, [462, 510, 559, 608], draft.subStyleId, false, pickSecondary)}
        {divider(434, 635, 268)}
        {divider(434, 635, 346)}
        {divider(434, 635, 418)}
        {divider(434, 635, 465)}
        {divider(434, 635, 509)}
        {[258, 354].map((y) => (
          <span key={y}>{node(S_X, y, sc)}</span>
        ))}
        {SHARD_Y.map((y) => (
          <span key={y}>{node(S_X, y, SHARD)}</span>
        ))}
        {s.rows.map((row, ri) => row.map((id, i) => rune(id, SUB_X[i] ?? SUB_X[0]! + i * 65, SUB_Y[ri]!, 38, sel[4] === id || sel[5] === id, () => pickSub(id), sc, "rune")))}
        {p.shards.map((row, ri) => row.map((id, i) => rune(id, SUB_X[i] ?? SUB_X[0]! + i * 65, SHARD_Y[ri]!, 28, sel[ri + 6] === id, () => set(ri + 6, id), SHARD, "shard")))}

        <label className={`absolute flex ${inWindow ? "right-[33px] top-[588px] h-[32px]" : "left-[35px] top-[598px]"} cursor-pointer items-center gap-[8px] text-[12px] tracking-[0.03em] text-grey-1`}>
          <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} />
          {t("Show detailed descriptions while comparing (or hold SHIFT)")}
        </label>

        <ConfirmDialog
          open={pending !== null}
          title={t("Unsaved changes")}
          confirmLabel={t("Leave without saving")}
          danger
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const next = pending;
            setPending(null);
            if (next?.kind === "close") onClose();
            else if (next?.kind === "go") next.go();
            else if (next) onSwitch(next.id);
          }}
        >
          {t("Your changes to this rune page are not saved.")}
        </ConfirmDialog>
      </motion.div>
  );
  return inWindow ? editor : <PageCover>{editor}</PageCover>;
}

/** The page list under the page name (the client's page dropdown). */
function PageMenu({ pages, current, onPick, onClose }: { pages: RunePage[]; current: number | "new"; onPick: (id: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const enter = useTransition(DURATION.micro);
  useEffect(() => {
    // Its own button, beside it, opens and closes it by itself.
    const down = (e: MouseEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  return (
    <motion.div
      ref={ref}
      role="listbox"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={enter}
      className="absolute left-0 top-[34px] z-[150] w-[300px] border border-gold-4 bg-hex-black py-[4px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
    >
      {pages.map((p) => (
        <button
          key={p.id}
          type="button"
          role="option"
          aria-selected={p.id === current}
          onClick={() => onPick(p.id)}
          className={`flex h-[30px] w-full items-center gap-[8px] px-[12px] text-left text-[12px] transition-colors hover:bg-grey-4 ${p.id === current ? "text-gold-1" : "text-grey-1"}`}
        >
          <PathGlyph id={p.primaryStyleId} size={14} small />
          <span className="truncate">{p.name}</span>
          {p.current && <span className="ml-auto h-[6px] w-[6px] shrink-0 rounded-full bg-[rgb(var(--cool-lit))]" />}
        </button>
      ))}
    </motion.div>
  );
}
