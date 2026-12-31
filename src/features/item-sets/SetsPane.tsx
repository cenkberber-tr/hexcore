// The Items page's "My item sets": your custom item sets (the in-game shop's), to make, edit, copy,
// delete and share. Under them is "Hexcore's set recommendation", a strip the client had and lost with its
// recommended sets; here it makes one from this patch's most successful items.
// An unsaved set is kept for the session, so leaving the page doesn't lose it.
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, MoreHorizontal, Plus, Search, Upload, Wand2 } from "lucide-react";
import { RequiresClient } from "@/components/RequiresClient";
import { RoundChampionIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { ToolbarPopover } from "@/components/Popover";
import { ConfirmDialog, GameImage, InlineError, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { lcuAssetUrl } from "@/lib/assets";
import { fetchBuild } from "@/lib/champBuild";
import { errorMessage } from "@/lib/format";
import { recommendedBlocks } from "@/lib/itemAdvice";
import { TO_NEW_SET, TO_OPEN_SET } from "@/features/items/itemDesk";
import { addBlock, appendSets, exportSets, freeTitle, importSets, isListed, MAX_IMPORT, newItemSet, onMap, removeBlock, type ItemSet } from "@/lib/itemSets";
import { LANES, type Lane } from "@/lib/laneMeta";
import { notify } from "@/stores/notifications";
import { getSessionValue, setSessionValue, useSessionState } from "@/stores/sessionState";
import { fold } from "@/lib/searchText";
import { t, tk } from "@/i18n";
import { ItemSetEditor } from "./ItemSetEditor";
import { ChampionPicker, COLLECTIONS, MapMarks, MenuButton, MenuList, RoundButton, type MenuItem } from "./parts";
import { useClientItems, useItemSets, type ItemSets } from "./useItemSets";

const LANE_LABEL: Record<Lane, string> = { top: tk("Top"), jungle: tk("Jungle"), middle: tk("Mid"), bottom: tk("Bot"), utility: tk("Support") };
/** Champions drawn in a row of the list. */
const ROW_CHAMPIONS = 3;

type Ask = { kind: "delete" | "clear" } | { kind: "block"; block: number } | { kind: "deleteRow"; uid: string } | { kind: "leave"; go: () => void };

interface PaneProps {
  /** Shows an item in the page's quick look. */
  onLook: (id: number) => void;
  onBuild: (ids: string[]) => void;
}

export function SetsPane(p: PaneProps) {
  return (
    <RequiresClient>
      <Sets {...p} />
    </RequiresClient>
  );
}

/** A build sent here from the calculator becomes a set of its own. */
function FromBuild({ onSet }: { onSet: (ids: string[]) => void }) {
  const run = useRef(onSet);
  run.current = onSet;
  useEffect(() => {
    const ids = getSessionValue<string[] | null>(TO_NEW_SET);
    if (!ids?.length) return;
    setSessionValue(TO_NEW_SET, null);
    run.current(ids);
  }, []);
  return null;
}

/** Files go through Hexcore's own dialogs: the client's browser, which shows Hexcore there, has none. */
async function download(text: string) {
  try {
    await invoke("json_file_save", { label: t("Item sets"), name: `${t("ItemSet")}.json`, text });
  } catch (e) {
    notify.error(t("Couldn't save the file"), errorMessage(e));
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify.success(t("Copied to the clipboard"), t("Paste it anywhere to share it."));
  } catch {
    notify.error(t("Couldn't access the clipboard"));
  }
}

function Sets({ onLook, onBuild }: PaneProps) {
  const data = useItemSets();
  const { sets, change, full } = data;
  const game = useClientItems();
  const [openUid, setOpenUid] = useSessionState<string | null>("itemSets.open", null);
  const [draft, setDraft] = useSessionState<ItemSet | null>("itemSets.draft", null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);

  const saved = sets?.find((s) => s.uid === openUid);
  const dirty = !!draft && !!saved && draft.uid === saved.uid;
  const set = dirty ? draft : saved;

  /** Runs a change in the client; says so when it fails. True when it went through. */
  const run = useCallback(
    async (f: (sets: ItemSet[]) => ItemSet[]) => {
      setBusy(true);
      try {
        await change(f);
        return true;
      } catch (e) {
        notify.error(t("Could not save the item sets"), errorMessage(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [change],
  );

  /** Adds sets to the list; a single one opens. */
  const add = useCallback(
    async (added: ItemSet[]) => {
      if (!(await run((now) => appendSets(now, added)))) return false;
      if (added.length === 1) {
        setDraft(null);
        setOpenUid(added[0]!.uid);
      }
      return true;
    },
    [run, setDraft, setOpenUid],
  );

  const savedRef = useRef(saved);
  savedRef.current = saved;
  const onChange = useCallback(
    (f: (s: ItemSet) => ItemSet) =>
      setDraft((d) => {
        const now = d && d.uid === savedRef.current?.uid ? d : savedRef.current;
        if (!now) return d;
        const next = f(now);
        return next === now ? d : next;
      }),
    [setDraft],
  );
  const nameAllowed = async (name: string) => {
    const ok = await data.nameAllowed(name).catch(() => false);
    if (!ok) notify.error(t("The client doesn't accept this name."));
    return ok;
  };

  if (!sets || !game.items) {
    const error = data.error ?? game.error;
    return error ? (
      <InlineError message={error} />
    ) : (
      <div className="flex h-60 items-center justify-center">
        <Spinner size={26} />
      </div>
    );
  }

  const save = async () => {
    const s = draft;
    if (!s || !dirty) return true;
    const ok = await run((now) => now.map((x) => (x.uid === s.uid ? { ...s, title: freeTitle(now, s.title, s.uid) } : x)));
    // What was changed while it was being saved stays unsaved.
    if (ok) setDraft((d) => (d === s ? null : d));
    return ok;
  };
  /** Asks about unsaved changes first. */
  const leaving = (go: () => void) => (dirty ? setAsk({ kind: "leave", go }) : go());
  /** Copies the set as the client has it by then: it may have been saved just before. */
  const duplicate = async (s: ItemSet) => {
    const uid = crypto.randomUUID();
    if (!(await run((now) => appendSets(now, [{ ...(now.find((x) => x.uid === s.uid) ?? s), uid }])))) return;
    setDraft(null);
    setOpenUid(uid);
  };
  const remove = async (uid: string, openNext: boolean) => {
    const i = sets.findIndex((s) => s.uid === uid);
    if (!(await run((now) => now.filter((s) => s.uid !== uid)))) return;
    if (!openNext) return;
    setDraft(null);
    setOpenUid((sets[i + 1] ?? sets[i - 1])?.uid ?? null);
  };
  const close = () => setAsk(null);
  const fromBuild = (ids: string[]) =>
    leaving(() => {
      if (full) return notify.error(t("You already have the most item sets you can ({max})", { max: data.maxSets }));
      const count = new Map<string, number>();
      for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);
      void add([addBlock(newItemSet(t("New Item Set")), t("Build"), [...count].map(([id, n]) => ({ id, count: n })))]);
    });

  return (
    <>
      <FromBuild onSet={fromBuild} />
      <FadeSwitch id={set ? "editor" : "list"} className="h-full">
        {set ? (
          <ItemSetEditor
            set={set}
            sets={sets}
            dirty={dirty}
            saving={busy}
            full={full}
            maxBlocks={data.maxBlocks}
            sharing={!data.config.ItemSetSharingDisabled}
            renaming={!data.config.ItemSetRenamingDisabled}
            slots={!data.config.PreferredItemSlotsDisabled}
            byId={game.byId}
            onLook={onLook}
            onBuild={onBuild}
            onChange={onChange}
            nameAllowed={nameAllowed}
            onSave={() => void save()}
            onBack={() => leaving(() => setOpenUid(null))}
            onSelect={(uid) => uid !== set.uid && leaving(() => setOpenUid(uid))}
            onDuplicate={() => leaving(() => void duplicate(savedRef.current ?? set))}
            onDelete={() => setAsk({ kind: "delete" })}
            onClear={() => setAsk({ kind: "clear" })}
            onDeleteBlock={(block) => setAsk({ kind: "block", block })}
            onCopy={() => void copy(exportSets([set]))}
            onFile={() => void download(exportSets([set]))}
          />
        ) : (
          <SetList
            data={data}
            sets={sets}
            busy={busy}
            items={game.byId}
            onOpen={setOpenUid}
            onNew={() => void add([newItemSet(t("New Item Set"))])}
            onAdd={add}
            onDuplicate={(s) => void duplicate(s)}
            onDelete={(uid) => setAsk({ kind: "deleteRow", uid })}
          />
        )}
      </FadeSwitch>

      <ConfirmDialog
        open={!!ask && ask.kind !== "leave"}
        title={ask?.kind === "clear" ? t("Clear this item set?") : ask?.kind === "block" ? t("Delete this block?") : t("Delete this item set?")}
        confirmLabel={t("Yes")}
        cancelLabel={t("No")}
        danger
        onCancel={close}
        onConfirm={() => {
          if (ask?.kind === "clear") onChange((s) => ({ ...s, blocks: [], preferredItemSlots: [] }));
          else if (ask?.kind === "block") onChange((s) => removeBlock(s, ask.block));
          else if (ask?.kind === "delete" && set) void remove(set.uid, true);
          else if (ask?.kind === "deleteRow") void remove(ask.uid, false);
          close();
        }}
      >
        {ask?.kind === "clear" || ask?.kind === "block" ? t("You can still leave without saving to get it back.") : t("This can't be undone.")}
      </ConfirmDialog>
      <Modal open={ask?.kind === "leave"} onClose={close} label={t("Save the changes in this item set?")}>
        <p className="px-6 py-7 text-center text-[14px] text-gold-1">{t("Save the changes in this item set?")}</p>
        <div className="flex justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-4">
          <button
            className="lol-btn-ghost"
            onClick={() => {
              if (ask?.kind !== "leave") return;
              setDraft(null);
              close();
              ask.go();
            }}
          >
            {t("Don't save")}
          </button>
          <button
            className="lol-btn"
            disabled={busy}
            onClick={() => {
              if (ask?.kind !== "leave") return;
              close();
              void save().then((ok) => ok && ask.go());
            }}
          >
            {t("Save")}
          </button>
        </div>
      </Modal>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* The list                                                          */
/* ---------------------------------------------------------------- */

const COLS = "grid grid-cols-[minmax(0,1fr)_170px_70px_132px] items-center";

function SetList({
  data,
  sets,
  busy,
  items,
  onOpen,
  onNew,
  onAdd,
  onDuplicate,
  onDelete,
}: {
  data: ItemSets;
  sets: ItemSet[];
  busy: boolean;
  items: ReturnType<typeof useClientItems>["byId"];
  onOpen: (uid: string) => void;
  onNew: () => void;
  onAdd: (sets: ItemSet[]) => Promise<boolean>;
  onDuplicate: (set: ItemSet) => void;
  onDelete: (uid: string) => void;
}) {
  const { full, maxSets } = data;
  const sharing = !data.config.ItemSetSharingDisabled;
  const [query, setQuery] = useSessionState("itemSets.query", "");
  const [picked, setPicked] = useState<string[]>([]);
  const [pasting, setPasting] = useState(false);
  const [menu, setMenu] = useState<{ set: ItemSet; el: HTMLElement } | null>(null);
  const menuAnchor = useRef<HTMLElement | null>(null);
  menuAnchor.current = menu?.el ?? null;
  const closeMenu = useCallback(() => setMenu(null), []);
  // An item meant for a set that is gone goes to no other.
  useEffect(() => setSessionValue(TO_OPEN_SET, null), []);

  const q = fold(query.trim());
  const shown = sets.filter((s) => !q || fold(s.title).includes(q));
  const chosen = sets.filter((s) => picked.includes(s.uid));
  const cannotAdd = full || busy;

  const importFile = async () => {
    try {
      const file = await invoke<{ text: string; tooBig: boolean } | null>("json_file_open", { label: t("Item sets"), max: MAX_IMPORT });
      if (file?.tooBig) notify.error(t("This file is too big"), t("Choose one smaller than 1 MB."));
      else if (file) await importText(file.text);
    } catch (e) {
      notify.error(t("Couldn't open the file"), errorMessage(e));
    }
  };
  const importText = async (text: string) => {
    setPasting(false);
    const read = importSets(text);
    if (!read.length) return notify.error(t("No item set was found in it"), t("Check the text and try again."));
    const over = sets.length + read.length - maxSets;
    if (over > 0) return notify.error(t("Too many item sets"), t("You can have {max}. Delete {n} first.", { max: maxSets, n: over }));
    const added: ItemSet[] = [];
    for (const s of read) added.push({ ...s, uid: crypto.randomUUID(), title: (await data.nameAllowed(s.title).catch(() => false)) && s.title.trim() ? s.title : t("New Item Set") });
    if ((await onAdd(added)) && added.length > 1) notify.success(t("{n} item sets were imported", { n: added.length }));
  };
  const importMenu: MenuItem[] = [
    { label: t("Paste a set"), onClick: () => setPasting(true) },
    { label: t("Choose a file"), onClick: () => void importFile() },
  ];

  const pasteBox = (
    <input
      autoFocus
      className="lol-input h-[30px] w-[230px] text-[12px]"
      placeholder={t("Paste the item set here")}
      value=""
      onChange={() => undefined}
      onPaste={(e) => {
        e.preventDefault();
        void importText(e.clipboardData.getData("text"));
      }}
      onBlur={() => setPasting(false)}
      onKeyDown={(e) => e.key === "Escape" && setPasting(false)}
    />
  );

  return (
    <div className="flex h-full flex-col">
      {sets.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center">
          <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.025em] text-gold-1">{t("Custom item sets")}</h2>
          <p className="mt-[16px] max-w-[480px] text-center text-[14px] leading-[20px] text-grey-1">{t("You have no custom item sets yet. Make a new one, import one from the clipboard or a file, or have one recommended for a champion below.")}</p>
          <div className="mt-[26px] flex h-[36px] items-center gap-[30px]">
            {pasting ? (
              pasteBox
            ) : (
              <>
                <button type="button" className="lol-btn min-w-[200px]" disabled={cannotAdd} onClick={onNew}>
                  {t("Create a new item set")}
                </button>
                {sharing && <ImportButton items={importMenu} disabled={cannotAdd} />}
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex h-[36px] shrink-0 items-center justify-end gap-[12px]">
            {pasting && pasteBox}
            {sharing && (
              <>
                <MenuButton icon={<Download size={13} />} title={t("Import item sets")} disabled={cannotAdd} items={importMenu} />
                <MenuButton
                  icon={<Upload size={13} />}
                  title={chosen.length ? t("Export the selected sets") : t("Select the sets to export")}
                  disabled={!chosen.length}
                  items={[
                    { label: t("Copy to clipboard"), onClick: () => void copy(exportSets(chosen)) },
                    { label: t("Export to a file"), onClick: () => void download(exportSets(chosen)) },
                  ]}
                />
              </>
            )}
            <RoundButton icon={<Plus size={15} />} title={full ? t("You already have the most item sets you can ({max})", { max: maxSets }) : t("Create an empty set")} disabled={cannotAdd} onClick={onNew} />
            <div className="relative order-first min-w-0 flex-1">
              <Search size={12} className="absolute left-[9px] top-1/2 -translate-y-1/2 text-gold-1" />
              <input className="lol-input h-[30px] border-gold-4 pl-[26px] text-[12px]" maxLength={30} placeholder={t("Search item sets")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className={`mt-[14px] h-[32px] shrink-0 bg-grey-4 font-display text-[14px] font-bold tracking-[0.0375em] text-gold-1 ${COLS}`}>
            <span className="flex items-center gap-[10px] pl-[6px]">
              {sharing && <input type="checkbox" title={t("Select every set for export")} aria-label={t("Select every set for export")} checked={chosen.length === sets.length} onChange={(e) => setPicked(e.target.checked ? sets.map((s) => s.uid) : [])} />}
              {t("Name")}
            </span>
            <span className="text-center">{t("Champions")}</span>
            <span className="text-center">{t("Maps")}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" style={{ scrollbarGutter: "stable" }}>
            {shown.length === 0 && <div className="pt-[60px] text-center text-[13px] text-grey-1">{t("No item set matches your search.")}</div>}
            {shown.map((s) => (
              <div key={s.uid} className={`group relative h-[60px] border-b border-grey-4 transition-colors duration-150 hover:bg-grey-4/50 ${COLS}`}>
                <button type="button" data-sound="gridClick" aria-label={t("Edit {name}", { name: s.title })} onClick={() => onOpen(s.uid)} className="absolute inset-0" />
                <span className="pointer-events-none relative flex min-w-0 items-center gap-[10px] pl-[6px] pr-[12px]">
                  {sharing && (
                    <input
                      type="checkbox"
                      className="pointer-events-auto"
                      title={t("Select this set for export")}
                      aria-label={t("Select this set for export")}
                      checked={picked.includes(s.uid)}
                      onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.uid] : p.filter((x) => x !== s.uid)))}
                    />
                  )}
                  <span className="line-clamp-2 min-w-0 break-words font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] text-grey-1 transition-colors duration-150 group-hover:text-gold-soft">{s.title}</span>
                </span>
                <span className="pointer-events-none relative flex items-center justify-center gap-[6px]">
                  {s.associatedChampions.length ? (
                    <>
                      {s.associatedChampions.slice(0, ROW_CHAMPIONS).map((id) => (
                        <RoundChampionIcon key={id} id={id} size={36} />
                      ))}
                      {s.associatedChampions.length > ROW_CHAMPIONS && <span className="text-[14px] text-grey-1">+{s.associatedChampions.length - ROW_CHAMPIONS}</span>}
                    </>
                  ) : (
                    <span className="text-center font-display text-[12px] font-bold uppercase tracking-[0.0375em] text-grey-1">{t("All champions")}</span>
                  )}
                </span>
                <span className="relative flex justify-center">
                  <MapMarks size={24} gap={8} isOn={(m) => onMap(s, m)} />
                </span>
                <span className="pointer-events-none relative flex items-center justify-end gap-[4px] pr-[4px]">
                  <Preview set={s} items={items} />
                  <button
                    type="button"
                    title={t("Actions")}
                    aria-label={t("Actions")}
                    onClick={(e) => setMenu({ set: s, el: e.currentTarget })}
                    className="pointer-events-auto flex h-[40px] w-[30px] items-center justify-center text-grey-1 transition-colors duration-150 hover:text-gold-1"
                  >
                    <MoreHorizontal size={18} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <ToolbarPopover open={!!menu} anchorRef={menuAnchor} onClose={closeMenu} className="w-[160px]">
        {menu && (
          <MenuList
            onDone={closeMenu}
            items={[
              { label: t("Duplicate"), disabled: cannotAdd, onClick: () => onDuplicate(menu.set) },
              { label: t("Delete"), disabled: busy, onClick: () => onDelete(menu.set.uid) },
            ]}
          />
        )}
      </ToolbarPopover>
      <Recommend disabled={cannotAdd} items={items} onAdd={onAdd} />
    </div>
  );
}

/** The set's first items, so it is known without opening it (Hexcore's own). */
function Preview({ set, items }: { set: ItemSet; items: ReturnType<typeof useClientItems>["byId"] }) {
  const ids = [...new Set(set.blocks.flatMap((b) => b.items.map((i) => Number(i.id))))].map((id) => items.get(id)).filter((i) => !!i && isListed(i));
  return (
    <span className="flex gap-[3px]">
      {ids.slice(0, 3).map((i) => (
        <span key={i!.id} className="h-[26px] w-[26px] border border-[#3c3732] opacity-80 transition-opacity duration-150 group-hover:opacity-100">
          <GameImage src={lcuAssetUrl(i!.iconPath)} alt={i!.name} className="h-full w-full" />
        </span>
      ))}
    </span>
  );
}

function ImportButton({ items, disabled }: { items: MenuItem[]; disabled: boolean }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button ref={anchor} type="button" className="lol-btn min-w-[200px]" disabled={disabled} onClick={() => setOpen((o) => !o)}>
        {t("Import an item set")}
      </button>
      <ToolbarPopover open={open} anchorRef={anchor} onClose={close} className="w-[200px]">
        <MenuList items={items} onDone={close} />
      </ToolbarPopover>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Recommend a set                                                   */
/* ---------------------------------------------------------------- */

function Recommend({ disabled, items, onAdd }: { disabled: boolean; items: ReturnType<typeof useClientItems>["byId"]; onAdd: (sets: ItemSet[]) => Promise<boolean> }) {
  const champions = useChampions();
  const [champion, setChampion] = useSessionState<number | null>("itemSets.champion", null);
  const [map, setMap] = useSessionState<number>("itemSets.map", 11);
  const [lane, setLane] = useSessionState<string>("itemSets.lane", "main");
  const [picking, setPicking] = useState(false);
  const [loading, setLoading] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setPicking(false), []);
  const name = champion ? champions?.get(champion)?.name : undefined;

  const create = async () => {
    if (!champion || !name) return;
    setLoading(true);
    try {
      const build = await fetchBuild(champion, { lane: map === 12 || lane === "main" ? null : (lane as Lane), mode: map === 12 ? "aram" : "ranked" });
      const blocks = recommendedBlocks(build, (id) => !items.size || (!!items.get(id) && isListed(items.get(id)!)), {
        starter: t("Starter"),
        core: t("Core items"),
        boots: t("Boots"),
        others: t("Other strong items"),
        late: t("Late items"),
        rate: (n) => t("{n}% win rate", { n }),
      });
      if (!blocks.length) throw new Error("empty");
      await onAdd([{ ...newItemSet(t("Hexcore's Set for {champion}", { champion: name })), associatedChampions: [champion], associatedMaps: [map], blocks }]);
    } catch {
      notify.error(t("No item data for this champion right now."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-5 mt-[12px] shrink-0 border-t border-gold-5 pt-[12px]">
      <h2 className="flex items-center gap-[10px] font-display text-[14px] font-bold uppercase leading-[22px] tracking-[0.025em] text-gold-soft">
        <Wand2 size={15} /> {t("Hexcore's set recommendation")}
      </h2>
      <div className="mt-[8px] flex items-center gap-[14px]">
      <button ref={anchor} type="button" onClick={() => setPicking((o) => !o)} className="flex min-w-0 flex-1 items-center gap-[12px] text-left transition-[filter] duration-150 hover:brightness-125">
        {champion ? <RoundChampionIcon id={champion} size={40} /> : <GameImage src={`${COLLECTIONS}/no_champ.png`} alt="" className="h-[40px] w-[40px] shrink-0 rounded-full border-2 border-gold-4 object-cover" />}
        <span className="min-w-0 truncate font-display text-[14px] font-bold text-gold-soft">{name ?? t("Choose a champion")}</span>
      </button>
      <MapMarks size={32} gap={6} isOn={(m) => m === map} onToggle={setMap} />
      <Select
        size="sm"
        className="w-[130px]"
        aria-label={t("Position")}
        disabled={map === 12}
        value={map === 12 ? "main" : lane}
        onChange={setLane}
        options={[{ value: "main", label: map === 12 ? t("No positions") : t("Main position") }, ...LANES.map((l) => ({ value: l, label: t(LANE_LABEL[l]) }))]}
      />
      <button type="button" className="lol-btn h-[32px] min-w-[110px]" disabled={!champion || disabled || loading} onClick={() => void create()}>
        {loading ? <Spinner size={14} /> : t("Create")}
      </button>
      </div>
      <ToolbarPopover open={picking} anchorRef={anchor} onClose={close} className="w-[555px]">
        <ChampionPicker
          single
          selected={champion ? [champion] : []}
          onToggle={(id) => {
            setChampion(id);
            close();
          }}
        />
      </ToolbarPopover>
    </div>
  );
}
