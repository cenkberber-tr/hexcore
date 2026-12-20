// Collection › Runes, laid out like the client's: a row of controls (search, path filter, page
// count, Create New, delete mode) over the rune page cards, and a page opens in the client's
// editor over the whole page column, its path's picture behind it. Sizes come from the client's
// own stylesheet (rcp-fe-lol-collections: .inventory-*, .perks-body, construct) at 1280 x 720.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ConfirmDialog, GameImage, InlineError, Spinner } from "@/components/ui";
import { PageCover } from "@/components/PageCover";
import { DURATION, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { defaultPerks, deletePage, savePage, setCurrentPage, styleRows, type Perk, type PerkStyle, type RuneInventory as Inventory, type RunePage } from "@/lib/runes";
import { notify } from "@/stores/notifications";
import { usePageActive } from "@/components/PageActive";
import { t } from "@/i18n";
import { useRuneDetailsPref, type Draft } from "./RunesPage";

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

/** A path's glyph drawn in a colour (the client's icons are masks). */
function PathGlyph({ id, size, color, small, className = "" }: { id: number | "all"; size: number; color?: string; small?: boolean; className?: string }) {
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
  const styles = useMemo(() => {
    const list = stylesQ.data?.styles ?? [];
    return [...list].sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));
  }, [stylesQ.data]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<number | "all">("all");
  const [deleteMode, setDeleteMode] = useState(false);
  const [deleting, setDeleting] = useState<RunePage | null>(null);
  const [busy, setBusy] = useState(false);
  // The page open in the editor ("new" for one not saved yet).
  const [open, setOpen] = useState<number | "new" | null>(null);
  const enter = useTransition(DURATION.fade);

  const pages = useMemo(() => [...(pagesQ.data ?? [])].filter((p) => p.isEditable).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [pagesQ.data]);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return pages.filter((p) => (filter === "all" || p.primaryStyleId === filter) && (!q || p.name.toLocaleLowerCase().includes(q)));
  }, [pages, filter, query]);

  // Leave delete mode once there is nothing left to delete.
  useEffect(() => {
    if (deleteMode && !pages.some((p) => p.isDeletable)) setDeleteMode(false);
  }, [deleteMode, pages]);

  const error = pagesQ.error ?? stylesQ.error ?? perksQ.error;
  if (error) return <InlineError message={error} />;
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
    <div className="-mr-[30px] ml-[10px] mt-[1px] flex h-[calc(100vh-169px)] min-h-[470px] flex-col">
      {/* .inventory-controls: 40 tall, a line 31 below it. */}
      <div className="box-content flex h-[40px] shrink-0 items-center justify-between border-b border-white/25 pb-[31px] pr-[28px]">
        <div className="flex items-center">
          <div className="relative">
            <Search size={13} strokeWidth={2.5} className="absolute left-[10px] top-1/2 -translate-y-1/2 text-[#cdbe91]" />
            <input
              className="lol-input h-[29px] w-[196px] border-[#695625] bg-transparent pl-[30px] text-[12px] tracking-[0.025em]"
              placeholder={t("Search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="ml-[11px] flex">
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
                  className={`relative flex h-[26px] w-[42px] items-center justify-center transition-opacity duration-150 ${active ? "opacity-100" : "opacity-70 hover:opacity-100"}`}
                >
                  <PathGlyph id={id} size={24} />
                  {active && <motion.span layoutId={`rune-filter-rail-${rail}`} transition={enter} className="absolute inset-x-0 bottom-[-38px] h-[3px] bg-[#c89b3c]" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center">
          <span className="mr-[20px] font-display text-[16px] font-bold tracking-[1px] text-[#cdbe91]">
            {twoDigits(pages.length)}
            <span className="px-[6px] text-[14px] opacity-20">/</span>
            {twoDigits(total)}
          </span>
          <button
            type="button"
            className="lol-btn h-[29px] w-[125px] justify-center normal-case tracking-[0.05em]"
            disabled={!canAdd}
            title={canAdd ? undefined : t("All your rune page slots are in use.")}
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
            className={`relative ml-[8px] h-[26px] w-[48px] rounded-full border transition-colors duration-200 disabled:opacity-40 ${
              deleteMode ? "border-[#c8aa6e] bg-[#7a1f24]" : "border-[#785a28] bg-[#1e2328]"
            }`}
          >
            <motion.span
              animate={{ x: deleteMode ? 22 : 0 }}
              transition={enter}
              className="absolute left-[-1px] top-[-1px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-[#c8aa6e] bg-[#1e2328] text-[#f0e6d2]"
            >
              <Trash2 size={13} />
            </motion.span>
          </button>
        </div>
      </div>

      {/* .inventory-cards: 170 x 277 cards, 28 apart (the client's inline blocks add 4), 40 below the line. */}
      <div className="-ml-[14px] min-h-0 flex-1 overflow-y-auto pb-[20px] pl-[14px] pt-[40px] [overflow-x:clip] [scrollbar-gutter:stable]">
        <div className="flex flex-wrap gap-x-[32px] gap-y-[28px]">
          <AnimatePresence initial={false}>
            {shown.map((p) => (
              <motion.div key={p.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={enter} className="relative">
                <PageCard page={p} perks={perks} styles={styles} onOpen={() => setOpen(p.id)} />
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
                      className="absolute right-[-13px] top-[-13px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-[#c8aa6e] bg-[#1e2328] text-[#f0e6d2] transition-colors hover:bg-[#7a1f24]"
                    >
                      <Trash2 size={12} />
                    </motion.button>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {!shown.length && <p className="pt-[20px] text-[12px] text-[#a09b8c]">{pages.length ? t("No rune pages match.") : t("You have no rune pages yet.")}</p>}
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
    <button type="button" onClick={onOpen} className="group relative block h-[277px] w-[170px] overflow-hidden bg-black text-left">
      <span
        aria-hidden
        className="absolute inset-0 scale-[1.02] bg-cover bg-center transition-[opacity,transform,clip-path] duration-200 [clip-path:polygon(1%_1%,99%_1%,99%_99%,1%_99%)] group-hover:scale-100 group-hover:opacity-20 group-hover:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%)]"
        style={{ backgroundImage: card ? `url(${card})` : undefined }}
      />
      <span
        aria-hidden
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg,transparent 0,transparent 26%,rgba(0,0,0,.05) 32%,rgba(0,0,0,.26) 48%,rgba(0,0,0,.81) 81%,rgba(0,0,0,.94) 92%,#000)" }}
      />
      {/* .inventory-card-details */}
      <span
        className="absolute inset-0 border p-[14px] text-[10px] uppercase leading-[13px] tracking-[0.3pt] text-[#f0e6d2] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        style={{ borderImage: "linear-gradient(180deg,#fff,#c8aa6e) 1" }}
      >
        <span className="block font-display text-[12px] font-bold normal-case leading-[18px]" style={{ color: p.dark }}>
          {primary?.name}
        </span>
        <span className="mt-[4px] block pl-[15px]">
          {names(page.selectedPerkIds.slice(0, 4)).map((n, i) => (
            <span key={i} className="block pb-[1px]">
              <span className={`-ml-[15px] mr-[5px] inline-block ${i === 0 ? "scale-150" : ""}`}>◆</span>
              {n}
            </span>
          ))}
        </span>
        <span className="mt-[8px] block font-display text-[12px] font-bold normal-case leading-[18px]" style={{ color: s.dark }}>
          {secondary?.name}
        </span>
        <span className="mt-[4px] block pl-[15px]">
          {names(page.selectedPerkIds.slice(4, 6)).map((n, i) => (
            <span key={i} className="block pb-[1px]">
              <span className="-ml-[15px] mr-[5px] inline-block">◆</span>
              {n}
            </span>
          ))}
        </span>
      </span>
      <span className="absolute inset-x-0 bottom-0 flex flex-col justify-end">
        <span className="mb-[12px] line-clamp-2 px-[14px] font-display text-[12px] font-bold leading-[13px] tracking-[0.075em] text-[#f0e6d2]">{page.name}</span>
        <span className="relative ml-[14px] flex h-[48px] items-center border-t border-white/25">
          <span aria-hidden className="absolute right-0 top-[-1px] h-px w-0 bg-[hsla(40,45%,61%,0.4)] transition-[width] duration-200 group-hover:w-full" />
          {keystone && <GameImage src={lcuAssetUrl(keystone.iconPath)} alt={keystone.name} className="-my-[9.75px] -ml-[9.75px] mr-[0.25px] h-[45.5px] w-[45.5px]" />}
          <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-white/20">
            {s.key && <PathGlyph id={page.subStyleId} size={18} small className="opacity-80" />}
          </span>
          {page.current && (
            <span className="ml-auto mr-[10px] flex items-center gap-[5px] text-[10px] uppercase tracking-[0.1em] text-[#0acbe6]" title={t("This page is the active one")}>
              <span className="h-[6px] w-[6px] rounded-full bg-[#0acbe6] shadow-[0_0_6px_#0acbe6]" />
              {t("Active")}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

// ——— The editor ————————————————————————————————————————————————————————————————

/** Positions in the editor (from the client at 1280 x 720, relative to the page column below the top bar). */
const P_X = 58; // primary path's line
const S_X = 383; // secondary path's line
const RING_Y = 139;
const KEY_Y = 257;
const ROW_Y = [354, 442, 530];
const SUB_Y = [228, 306, 384];
const SHARD_Y = [443, 487, 531];
const KEY_X = [136, 187, 235, 284];
const ROW_X = [145, 211, 276];
const SUB_X = [469, 536, 601];

function RuneEditor({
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
}: {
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
    if (page) return { id: page.id, name: page.name, primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, selectedPerkIds: [...page.selectedPerkIds] };
    const a = styles[0]!;
    const b = styles[1]!;
    return { name: t("New rune page"), primaryStyleId: a.id, subStyleId: b.id, selectedPerkIds: defaultPerks(a, b) };
  };
  const [draft, setDraft] = useState<Draft>(fresh);
  // Load the page when switching pages (not on every refetch).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(fresh()), [pageId]);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [menu, setMenu] = useState(false);
  // An action waiting on "discard changes?": close, or switch to another page.
  const [pending, setPending] = useState<{ kind: "close" } | { kind: "switch"; id: number | "new" } | null>(null);
  const [details, setDetails] = useRuneDetailsPref();
  const [shift, setShift] = useState(false);
  const detailed = details || shift;
  const enter = useTransition(DURATION.fade);
  const active = usePageActive();

  const dirty =
    pageId === "new" ||
    (!!page &&
      (draft.name !== page.name ||
        draft.primaryStyleId !== page.primaryStyleId ||
        draft.subStyleId !== page.subStyleId ||
        draft.selectedPerkIds.join(",") !== page.selectedPerkIds.join(",")));

  const leave = (next: { kind: "close" } | { kind: "switch"; id: number | "new" }) => {
    if (dirty && !(next.kind === "switch" && next.id === pageId)) return setPending(next);
    if (next.kind === "close") onClose();
    else onSwitch(next.id);
  };

  // Shift shows the long descriptions while held, Escape closes (as in the client).
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const blocked = pending !== null || renaming || menu;
  useEffect(() => {
    if (!active) return;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShift(true);
      if (e.key === "Escape" && !blocked && !document.querySelector("[role=dialog]")) leaveRef.current({ kind: "close" });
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
  }, [active, blocked]);

  async function save() {
    setSaving(true);
    try {
      const name = draft.name.trim() || t("New rune page");
      const res = await savePage({ ...draft, name });
      notify.success(t("Rune page saved"), name);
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
  const rune = (id: number, x: number, y: number, size: number, on: boolean, onPick: () => void, color: string, kind: "keystone" | "rune" | "shard") => {
    const perk = perks.get(id);
    return (
      <button
        key={`${kind}-${y}-${id}`}
        type="button"
        onClick={onPick}
        title={tip(perk)}
        className={`absolute rounded-full transition-[filter,opacity,box-shadow,transform] duration-200 hover:scale-105 ${
          on ? "" : kind === "keystone" ? "opacity-60 grayscale hover:opacity-100 hover:grayscale-0" : "opacity-50 grayscale hover:opacity-90 hover:grayscale-0"
        }`}
        style={{
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          boxShadow: on && kind !== "keystone" ? `0 0 0 2px ${color}, 0 0 10px ${color}80` : undefined,
        }}
      >
        <GameImage src={perk ? lcuAssetUrl(perk.iconPath) : null} alt={perk?.name ?? ""} className={`h-full w-full ${kind === "keystone" ? "" : "rounded-full"}`} />
        {on && kind === "keystone" && <span aria-hidden className="absolute inset-[-3px] rounded-full border-2" style={{ borderColor: color, boxShadow: `0 0 12px ${color}` }} />}
      </button>
    );
  };

  const line = (x: number, top: number, bottom: number, color: { light: string; dark: string }) => (
    <span aria-hidden className="absolute w-[4px] rounded-full transition-[background] duration-300" style={{ left: x - 2, top, height: bottom - top, background: `linear-gradient(180deg, ${color.light}, ${color.dark})`, opacity: 0.55 }} />
  );
  const node = (x: number, y: number, color: { light: string }) => (
    <span aria-hidden className="absolute h-[14px] w-[14px] rounded-full border-2 bg-[#010a13] transition-colors duration-300" style={{ left: x - 7, top: y - 7, borderColor: color.light }}>
      <span className="absolute inset-[2px] rounded-full" style={{ background: color.light }} />
    </span>
  );
  const divider = (x1: number, x2: number, y: number) => (
    <span aria-hidden className="absolute h-px bg-[#614a25]" style={{ left: x1, top: y, width: x2 - x1 }}>
      <span className="absolute left-0 top-[-2px] h-[5px] w-[5px] -translate-x-1/2 rotate-45 border border-[#614a25] bg-[#010a13]" />
      <span className="absolute right-0 top-[-2px] h-[5px] w-[5px] translate-x-1/2 rotate-45 border border-[#614a25] bg-[#010a13]" />
    </span>
  );
  const ring = (id: number, x: number) => {
    const c = styleOf(id);
    return (
      <span aria-hidden className="absolute flex h-[60px] w-[60px] items-center justify-center rounded-full" style={{ left: x - 30, top: RING_Y - 30, background: `linear-gradient(180deg, ${c.light}, ${c.dark})`, padding: 2 }}>
        <span className="flex h-full w-full items-center justify-center rounded-full bg-[#010a13]/90">
          <PathGlyph id={id} size={30} />
        </span>
      </span>
    );
  };
  const picker = (ids: number[], xs: number[], current: number, onPick: (id: number) => void) =>
    ids.map((id, i) => {
      const on = id === current;
      const name = byId.get(id)?.name;
      return (
        <button
          key={id}
          type="button"
          onClick={() => onPick(id)}
          title={name}
          aria-label={name}
          aria-pressed={on}
          className={`absolute flex items-center justify-center rounded-full transition-[opacity,transform] duration-200 ${on ? "" : "opacity-70 hover:scale-110 hover:opacity-100"}`}
          style={{ left: xs[i]! - 20, top: RING_Y - 20, width: 40, height: 40, boxShadow: on ? `inset 0 0 0 2px ${styleOf(id).dark}` : undefined }}
        >
          <PathGlyph id={id} size={on ? 26 : 24} />
        </button>
      );
    });

  const subIds = ORDER.filter((id) => id !== draft.primaryStyleId && byId.has(id));
  const keystone = sel[0];

  return (
    <PageCover>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={enter}
        className="pointer-events-auto absolute inset-0 select-none"
      >
        {/* The path's picture (.lol-perks-construct-minspec-component: 1280 x 720 from the window's top). */}
        <div aria-hidden className="absolute inset-0 overflow-hidden bg-[#010a13]">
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
          <div className="absolute inset-y-0 left-0 w-[700px] bg-[linear-gradient(90deg,rgba(1,10,19,0.55),rgba(1,10,19,0.25)_70%,transparent)]" />
        </div>

        {/* Header (.perks-body-content: 32 from the top, 35 in). */}
        <div className="absolute left-[35px] top-[38px] flex h-[30px] items-center">
          <button
            type="button"
            onClick={() => setRenaming(true)}
            title={t("Rename")}
            aria-label={t("Rename")}
            className="flex h-[28px] w-[28px] items-center justify-center rounded-full border border-[#c8aa6e] bg-[#1e2328]/80 text-[#f0e6d2] transition-colors hover:border-[#f0e6d2]"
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
                className="lol-input h-[30px] w-full border-[#785a28] bg-[#010a13]/80 font-display text-[16px] font-bold tracking-[0.05em]"
              />
            ) : (
              <button type="button" onClick={() => setMenu(!menu)} className="flex h-[30px] max-w-full items-center gap-[8px] text-left" aria-haspopup="listbox" aria-expanded={menu}>
                <span className="truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-[#f0e6d2]">{draft.name || t("New rune page")}</span>
                <span className="flex shrink-0 flex-col text-[#cdbe91]">
                  <ChevronUp size={10} strokeWidth={3} className="-mb-[2px]" />
                  <ChevronDown size={10} strokeWidth={3} />
                </span>
              </button>
            )}
            <AnimatePresence>
              {menu && <PageMenu pages={pages} current={pageId} onPick={(id) => (setMenu(false), leave({ kind: "switch", id }))} onClose={() => setMenu(false)} />}
            </AnimatePresence>
          </div>
          <button type="button" className="lol-btn ml-[10px] h-[30px] w-[88px] justify-center normal-case tracking-[0.05em]" disabled={!dirty || saving || busy} onClick={() => void save()}>
            {saving ? <Spinner size={14} /> : t("Save")}
          </button>
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => leave({ kind: "switch", id: "new" })}
            title={canAdd ? t("New rune page") : t("All your rune page slots are in use.")}
            aria-label={t("New rune page")}
            className="ml-[12px] flex h-[26px] w-[26px] items-center justify-center rounded-full border border-[#c8aa6e] bg-[#1e2328]/80 text-[#f0e6d2] transition-colors hover:border-[#f0e6d2] disabled:border-[#5b5a56] disabled:text-[#5b5a56]"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            disabled={!page?.isDeletable || busy}
            onClick={() => page && onDelete(page)}
            title={t("Delete page")}
            aria-label={t("Delete page")}
            className="ml-[10px] flex h-[28px] w-[28px] items-center justify-center rounded-full border border-[#c8aa6e] bg-[#1e2328]/80 text-[#f0e6d2] transition-colors hover:border-[#f0e6d2] disabled:border-[#5b5a56] disabled:text-[#5b5a56]"
          >
            <Trash2 size={13} />
          </button>
          {/* Hexcore's own: make this page the active one without changing it. */}
          {page && !page.current && (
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
              className="ml-[10px] flex h-[28px] w-[28px] items-center justify-center rounded-full border border-[#0ac8b9]/70 bg-[#1e2328]/80 text-[#0acbe6] transition-colors hover:border-[#0acbe6]"
            >
              <Check size={14} />
            </button>
          )}
        </div>

        {/* Close, on the top bar's edge like the client's. */}
        <button
          type="button"
          onClick={() => leave({ kind: "close" })}
          title={t("Close")}
          aria-label={t("Close")}
          className="absolute right-[17px] top-[-21px] flex h-[38px] w-[38px] items-center justify-center rounded-full border-2 border-[#785a28] bg-[#1e2328] text-[#cdbe91] shadow-[0_0_8px_rgba(0,0,0,0.8)] transition-colors hover:border-[#c8aa6e] hover:text-[#f0e6d2]"
        >
          <X size={16} strokeWidth={2.5} />
        </button>

        {/* Primary path */}
        {line(P_X, RING_Y + 32, ROW_Y[2]!, pc)}
        {ring(draft.primaryStyleId, P_X)}
        {picker(ORDER.filter((id) => byId.has(id)), [132, 172, 211, 250, 290], draft.primaryStyleId, pickPrimary)}
        <span className="absolute left-[100px] top-[186px] w-[230px] text-center font-display text-[10px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">{t("Keystones")}</span>
        {divider(100, 330, 207)}
        {divider(111, 311, 309)}
        {divider(111, 311, 398)}
        {divider(111, 311, 486)}
        {[KEY_Y, ...ROW_Y].map((y) => (
          <span key={y}>{node(P_X, y, pc)}</span>
        ))}
        {p.keystones.map((id, i) => rune(id, KEY_X[i] ?? KEY_X[0]! + i * 49, KEY_Y, 48, sel[0] === id, () => set(0, id), pc.dark, "keystone"))}
        {p.rows.map((row, ri) => row.map((id, i) => rune(id, ROW_X[i] ?? ROW_X[0]! + i * 65, ROW_Y[ri]!, 38, sel[ri + 1] === id, () => set(ri + 1, id), pc.dark, "rune")))}

        {/* Secondary path, then the shards */}
        {line(S_X, RING_Y + 32, SHARD_Y[2]!, sc)}
        {ring(draft.subStyleId, S_X)}
        {picker(subIds, [462, 510, 559, 608], draft.subStyleId, pickSecondary)}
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
        {s.rows.map((row, ri) => row.map((id, i) => rune(id, SUB_X[i] ?? SUB_X[0]! + i * 65, SUB_Y[ri]!, 36, sel[4] === id || sel[5] === id, () => pickSub(id), sc.dark, "rune")))}
        {p.shards.map((row, ri) => row.map((id, i) => rune(id, SUB_X[i] ?? SUB_X[0]! + i * 65, SHARD_Y[ri]!, 28, sel[ri + 6] === id, () => set(ri + 6, id), SHARD.dark, "shard")))}

        <label className="absolute left-[35px] top-[598px] flex cursor-pointer items-center gap-[8px] text-[12px] tracking-[0.03em] text-[#a09b8c]">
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
            else if (next) onSwitch(next.id);
          }}
        >
          {t("Your changes to this rune page are not saved.")}
        </ConfirmDialog>
      </motion.div>
    </PageCover>
  );
}

/** The page list under the page name (the client's page dropdown). */
function PageMenu({ pages, current, onPick, onClose }: { pages: RunePage[]; current: number | "new"; onPick: (id: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const enter = useTransition(DURATION.micro);
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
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
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={enter}
      className="absolute left-0 top-[34px] z-[150] w-[300px] border border-[#785a28] bg-[#010a13] py-[4px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
    >
      {pages.map((p) => (
        <button
          key={p.id}
          type="button"
          role="option"
          aria-selected={p.id === current}
          onClick={() => onPick(p.id)}
          className={`flex h-[30px] w-full items-center gap-[8px] px-[12px] text-left text-[12px] transition-colors hover:bg-[#1e2328] ${p.id === current ? "text-[#f0e6d2]" : "text-[#a09b8c]"}`}
        >
          <PathGlyph id={p.primaryStyleId} size={14} small />
          <span className="truncate">{p.name}</span>
          {p.current && <span className="ml-auto h-[6px] w-[6px] shrink-0 rounded-full bg-[#0acbe6]" />}
        </button>
      ))}
    </motion.div>
  );
}
