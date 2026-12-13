import React, { useEffect, useMemo, useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { ConfirmDialog, GameImage, InlineError, Notice, PageHeader, Panel, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { defaultPerks, deletePage, savePage, setCurrentPage, styleRows, type Perk, type PerkStyle, type RuneInventory, type RunePage } from "@/lib/runes";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";

export interface Draft {
  id?: number;
  name: string;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
}

function RuneIcon({
  perk,
  active,
  onClick,
  size = 40,
  round = true,
  detailed = false,
}: {
  perk: Perk | PerkStyle | undefined;
  active: boolean;
  onClick?: () => void;
  size?: number;
  round?: boolean;
  /** Hover text: the long description (as the client shows it) instead of the short one. */
  detailed?: boolean;
}) {
  const desc =
    perk && "shortDesc" in perk ? stripTags((detailed ? perk.longDesc || perk.shortDesc : perk.shortDesc) ?? "").trim() || undefined : undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      title={perk ? `${perk.name}${desc ? `\n${desc}` : ""}` : ""}
      className={`shrink-0 transition ${round ? "rounded-full" : ""} ${active ? "opacity-100 ring-2 ring-gold-2" : "opacity-40 grayscale hover:opacity-80 hover:grayscale-0"}`}
      style={{ width: size, height: size }}
    >
      <GameImage src={perk ? lcuAssetUrl(perk.iconPath) : null} alt={perk?.name ?? ""} className={`h-full w-full ${round ? "rounded-full" : ""}`} />
    </button>
  );
}

/** One centred row of the editor (fixed height, so both columns line up). */
function EditorRow({ children, h }: { children: React.ReactNode; h: string }) {
  return <div className={`flex items-center justify-center gap-7 ${h}`}>{children}</div>;
}

/** The rune page editor: primary and secondary paths side by side, shards below. Also used in champion select. */
export function Editor({ draft, onChange, styles, perks, detailed }: { draft: Draft; onChange: (d: Draft) => void; styles: PerkStyle[]; perks: Map<number, Perk>; detailed: boolean }) {
  const byId = new Map(styles.map((s) => [s.id, s]));
  const primary = byId.get(draft.primaryStyleId);
  const secondary = byId.get(draft.subStyleId);
  const p = styleRows(primary);
  const s = styleRows(secondary);
  const sel = draft.selectedPerkIds;
  const set = (i: number, id: number) => onChange({ ...draft, selectedPerkIds: sel.map((x, j) => (j === i ? id : x)) });

  const pickPrimary = (id: number) => {
    if (id === draft.primaryStyleId) return;
    const sub = id === draft.subStyleId ? styles.find((x) => x.id !== id)!.id : draft.subStyleId;
    onChange({ ...draft, primaryStyleId: id, subStyleId: sub, selectedPerkIds: defaultPerks(byId.get(id)!, byId.get(sub)!) });
  };
  const pickSecondary = (id: number) => {
    if (id === draft.subStyleId || id === draft.primaryStyleId) return;
    const rows = styleRows(byId.get(id)).rows;
    onChange({ ...draft, subStyleId: id, selectedPerkIds: [...sel.slice(0, 4), rows[0]![0]!, rows[1]![0]!, ...sel.slice(6)] });
  };
  // Secondary: two runes from two different rows; picking a third row drops the older pick.
  const secondaryRowOf = (id: number) => s.rows.findIndex((r) => r.includes(id));
  const pickSub = (id: number) => {
    const [a, b] = [sel[4]!, sel[5]!];
    if (id === a || id === b) return;
    const row = secondaryRowOf(id);
    let next: [number, number];
    if (secondaryRowOf(a) === row) next = [id, b];
    else if (secondaryRowOf(b) === row) next = [a, id];
    else next = [b, id];
    onChange({ ...draft, selectedPerkIds: [...sel.slice(0, 4), next[0], next[1], ...sel.slice(6)] });
  };

  // Two equal, centred columns with fixed row heights, so the secondary rows
  // line up with the primary path's minor rows and the shards sit under them.
  const Row = EditorRow;
  return (
    <div className="grid grid-cols-2 gap-8">
      <div className="flex flex-col items-center">
        <div className="lol-eyebrow mb-3">{t("Primary path")}</div>
        <Row h="h-12">
          {styles.map((st) => (
            <RuneIcon key={st.id} perk={st} active={st.id === draft.primaryStyleId} onClick={() => pickPrimary(st.id)} size={34} />
          ))}
        </Row>
        <div className="my-3 h-px w-4/5 bg-hex-line" />
        <Row h="h-20">
          {p.keystones.map((id) => (
            <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[0] === id} onClick={() => set(0, id)} size={60} />
          ))}
        </Row>
        {p.rows.map((row, ri) => (
          <Row key={ri} h="h-16">
            {row.map((id) => (
              <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[ri + 1] === id} onClick={() => set(ri + 1, id)} size={44} />
            ))}
          </Row>
        ))}
      </div>
      <div className="flex flex-col items-center">
        <div className="lol-eyebrow mb-3">{t("Secondary path")}</div>
        <Row h="h-12">
          {styles
            .filter((st) => st.id !== draft.primaryStyleId)
            .map((st) => (
              <RuneIcon key={st.id} perk={st} active={st.id === draft.subStyleId} onClick={() => pickSecondary(st.id)} size={34} />
            ))}
        </Row>
        <div className="my-3 h-px w-4/5 bg-hex-line" />
        {/* Same height as the keystone row on the left, so the rows below align. */}
        <div className="h-20" />
        {s.rows.map((row, ri) => (
          <Row key={ri} h="h-16">
            {row.map((id) => (
              <RuneIcon key={id} detailed={detailed} perk={perks.get(id)} active={sel[4] === id || sel[5] === id} onClick={() => pickSub(id)} size={44} />
            ))}
          </Row>
        ))}
      </div>
      <div className="col-span-2 flex flex-col items-center border-t border-hex-line pt-4">
        <div className="lol-eyebrow mb-3">{t("Shards")}</div>
        <div className="flex flex-col gap-2.5">
          {p.shards.map((row, ri) => (
            <Row key={ri} h="h-9">
              {row.map((id) => (
                <RuneIcon key={`${ri}-${id}`} detailed={detailed} perk={perks.get(id)} active={sel[ri + 6] === id} onClick={() => set(ri + 6, id)} size={30} />
              ))}
            </Row>
          ))}
        </div>
      </div>
    </div>
  );
}

/** "Show detailed descriptions", remembered on this computer (shared by the Runes page and champion select). */
export function useRuneDetailsPref(): [boolean, (v: boolean) => void] {
  const [details, setDetails] = useState(() => {
    try {
      return localStorage.getItem("hexcore.rune-details") === "1";
    } catch {
      return false;
    }
  });
  const toggle = (v: boolean) => {
    setDetails(v);
    try {
      localStorage.setItem("hexcore.rune-details", v ? "1" : "0");
    } catch {
      /* storage unavailable: keep it for this session */
    }
  };
  return [details, toggle];
}

/** The page's nine runes with their full descriptions. */
export function RuneDescriptions({ draft, perks, className = "" }: { draft: Draft; perks: Map<number, Perk>; className?: string }) {
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {draft.selectedPerkIds.map((id, i) => {
        const perk = perks.get(id);
        if (!perk) return null;
        return (
          <div key={`${i}-${id}`} className="flex gap-3">
            <GameImage src={lcuAssetUrl(perk.iconPath)} alt={perk.name} className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0">
              <div className="text-[13px] text-gold-1">{perk.name}</div>
              <p className="whitespace-pre-line text-[12px] leading-relaxed text-grey-muted">{stripTags(perk.longDesc || perk.shortDesc || "")}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Runes() {
  const pagesQ = useLcuQuery<RunePage[]>("/lol-perks/v1/pages", { refetchOn: ["/lol-perks/v1/pages", "/lol-perks/v1/currentpage"] });
  const invQ = useLcuQuery<RuneInventory>("/lol-perks/v1/inventory", { refetchOn: ["/lol-perks/v1/pages"] });
  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");
  const perks = useMemo(() => new Map((perksQ.data ?? []).map((p) => [p.id, p])), [perksQ.data]);
  const styles = useMemo(() => [...(stylesQ.data?.styles ?? [])].sort((a, b) => a.id - b.id), [stylesQ.data]);

  const [selectedId, setSelectedId] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<RunePage | null>(null);
  const [details, toggleDetails] = useRuneDetailsPref();

  const pages = useMemo(() => [...(pagesQ.data ?? [])].filter((p) => p.isEditable || p.current).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [pagesQ.data]);
  const selected = typeof selectedId === "number" ? pages.find((p) => p.id === selectedId) : undefined;

  // Pick the current page first; load a page into the editor when selected.
  useEffect(() => {
    if (selectedId === null && pages.length) setSelectedId(pages.find((p) => p.current)?.id ?? pages[0]!.id);
  }, [pages, selectedId]);
  useEffect(() => {
    if (selected) setDraft({ id: selected.id, name: selected.name, primaryStyleId: selected.primaryStyleId, subStyleId: selected.subStyleId, selectedPerkIds: [...selected.selectedPerkIds] });
    // Only when switching pages, not on every refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const error = pagesQ.error ?? stylesQ.error ?? perksQ.error;
  if (error) return <InlineError message={error} />;
  if (!pagesQ.data || !styles.length || !perks.size)
    return (
      <div className="flex h-60 items-center justify-center">
        <Spinner size={26} />
      </div>
    );

  const startNew = () => {
    const primary = styles[0]!;
    const secondary = styles[1]!;
    setSelectedId("new");
    setDraft({ name: t("New rune page"), primaryStyleId: primary.id, subStyleId: secondary.id, selectedPerkIds: defaultPerks(primary, secondary) });
  };
  const dirty =
    !!draft &&
    (selectedId === "new" ||
      (!!selected &&
        (draft.name !== selected.name ||
          draft.primaryStyleId !== selected.primaryStyleId ||
          draft.subStyleId !== selected.subStyleId ||
          draft.selectedPerkIds.join(",") !== selected.selectedPerkIds.join(","))));

  async function save() {
    if (!draft) return;
    setBusy(true);
    try {
      const res = await savePage({ ...draft, name: draft.name.trim() || t("New rune page") });
      notify.success(t("Rune page saved"), draft.name);
      await pagesQ.refetch();
      if (selectedId === "new" && res && typeof res === "object" && "id" in res) setSelectedId((res as RunePage).id);
    } catch (e) {
      notify.error(t("Could not save the rune page"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <Panel
        title={t("Pages ({n}/{max})", { n: pages.length, max: invQ.data?.ownedPageCount ?? pages.length })}
        bodyClassName="flex flex-col gap-1 p-2"
        actions={
          <button className="lol-btn-ghost lol-btn-sm" disabled={!invQ.data?.canAddCustomPage} onClick={startNew} title={invQ.data?.canAddCustomPage ? undefined : t("All your rune page slots are in use.")}>
            <Plus size={12} /> {t("New")}
          </button>
        }
      >
        {pages.map((p) => {
          const st = styles.find((x) => x.id === p.primaryStyleId);
          return (
            <button key={p.id} className="lol-card flex items-center gap-3 px-3 py-2 text-left" data-selected={selectedId === p.id} onClick={() => setSelectedId(p.id)}>
              <GameImage src={perks.get(p.selectedPerkIds[0]!) ? lcuAssetUrl(perks.get(p.selectedPerkIds[0]!)!.iconPath) : null} alt="" className="h-8 w-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] text-gold-1">{p.name}</div>
                <div className="truncate text-[11px] text-grey-faint">{st?.name}</div>
              </div>
              {p.current && <span className="lol-chip h-5 shrink-0 border-teal-3 text-teal-soft">{t("Active")}</span>}
            </button>
          );
        })}
        {selectedId === "new" && (
          <div className="lol-card px-3 py-2 text-[13px] text-gold-1" data-selected>
            {t("New rune page")}
          </div>
        )}
      </Panel>

      {draft && (
        <Panel bodyClassName="p-5">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <input className="lol-input min-w-0 flex-1" maxLength={50} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            {selected && !selected.current && (
              <button
                className="lol-btn-ghost"
                disabled={busy}
                onClick={() =>
                  void setCurrentPage(selected.id)
                    .then(() => pagesQ.refetch())
                    .then(() => notify.success(t("Active rune page changed"), selected.name))
                    .catch((e) => notify.error(t("Could not change the active page"), errorMessage(e)))
                }
              >
                <Check size={13} /> {t("Make active")}
              </button>
            )}
            {selected?.isDeletable && (
              <button className="lol-btn-ghost" disabled={busy} onClick={() => setDeleting(selected)} aria-label={t("Delete page")}>
                <Trash2 size={13} />
              </button>
            )}
            <button className="lol-btn-play" disabled={!dirty || busy} onClick={() => void save()}>
              {busy ? <Spinner size={14} /> : t("Save")}
            </button>
          </div>
          <Editor draft={draft} onChange={setDraft} styles={styles} perks={perks} detailed={details} />
          <label className="mt-6 flex items-center gap-2 border-t border-hex-line pt-4 text-[12px] text-grey-muted">
            <input type="checkbox" checked={details} onChange={(e) => toggleDetails(e.target.checked)} />
            {t("Show detailed descriptions")}
          </label>
          {details && <RuneDescriptions draft={draft} perks={perks} className="mt-3" />}
        </Panel>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={t("Delete rune page?")}
        confirmLabel={t("Delete")}
        danger
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          setBusy(true);
          void deletePage(deleting.id)
            .then(async () => {
              notify.success(t("Rune page deleted"), deleting.name);
              setSelectedId(null);
              setDraft(null);
              await pagesQ.refetch();
            })
            .catch((e) => notify.error(t("Could not delete the rune page"), errorMessage(e)))
            .finally(() => {
              setBusy(false);
              setDeleting(null);
            });
        }}
      >
        <span className="text-gold-1">{deleting?.name}</span> {t("will be deleted from your account.")}
      </ConfirmDialog>
    </div>
  );
}

/** Rune pages as the Collection's Runes tab (no page header). */
export function RunesContent() {
  const [focusRuneId, setFocusRuneId] = useSessionState<number | null>("runes.focusId", null);
  const stylesQ = useGameData<{ styles: PerkStyle[] }>("perkstyles.json");
  const perksQ = useGameData<Perk[]>("perks.json");

  const focusedPerk = useMemo(
    () => (focusRuneId ? perksQ.data?.find((p) => p.id === focusRuneId) ?? null : null),
    [focusRuneId, perksQ.data],
  );
  const focusedStyle = useMemo(
    () => (!focusedPerk && focusRuneId ? stylesQ.data?.styles.find((s) => s.id === focusRuneId) ?? null : null),
    [focusedPerk, focusRuneId, stylesQ.data],
  );
  const focused = focusedPerk ?? focusedStyle;

  return (
    <div className="flex flex-col gap-5">
      {focused && (
        <div className="lol-panel-gold flex items-start gap-3.5 px-4 py-3">
          <GameImage
            src={lcuAssetUrl(focused.iconPath)}
            alt={focused.name}
            className="h-11 w-11 shrink-0 rounded-full border border-gold-4 bg-hex-black/70 p-0.5"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="font-display text-[14px] font-bold text-gold-1">{focused.name}</span>
              <span className="lol-chip text-[10px]">{t("Runes")}</span>
            </div>
            {focusedPerk && (
              <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-grey-1">
                {stripTags(focusedPerk.longDesc || focusedPerk.shortDesc || "")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFocusRuneId(null)}
            aria-label={t("Close")}
            className="shrink-0 p-1 text-grey-2 transition-colors hover:text-gold-1"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <Notice>{t("Hover a rune to see what it does. Auto runes for champion select are under Champion Select › Automation.")}</Notice>
      <Runes />
    </div>
  );
}

export default function RunesPage() {
  return (
    <>
      <PageHeader title={t("Rune Pages")} />
      <RequiresClient>
        <RunesContent />
      </RequiresClient>
    </>
  );
}
