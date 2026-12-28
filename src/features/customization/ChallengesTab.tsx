import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Lock, RotateCcw, Search, X } from "lucide-react";
import { Collapse } from "@/components/motion";
import { GameImage, InlineError, Notice, Section, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { parseSelected, updateChallengePrefs } from "@/lib/challengePrefs";
import { errorMessage, tierName } from "@/lib/format";
import { useChallengeTexts } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { ChallengeInfo, ChallengeSummary, ChallengeTitle, ChatMe } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { usePreviewExtras } from "@/stores/previewExtras";
import { localeTag, t } from "@/i18n";

const LEVEL_ORDER = ["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND", "EMERALD", "PLATINUM", "GOLD", "SILVER", "BRONZE", "IRON"];
const tokenIcon = (c: Partial<ChallengeInfo>) => (c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null);
/** An unearned challenge's token, drawn at its highest level. */
const topIcon = (c: ChallengeInfo) => {
  const level = LEVEL_ORDER.find((l) => c.levelToIconPath[l]);
  return level ? lcuAssetUrl(c.levelToIconPath[level]) : null;
};

// Case-folding that works cleanly for Turkish İ/ı and English I/i.
const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

interface TitleEntry {
  contentId: string;
  itemId: number;
  name: string;
}

interface OwnedTitleOption {
  key: string;
  itemId: number;
  contentId: string;
  displayName: string;
  from?: string;
}

interface UnownedTitleOption {
  contentId: string;
  displayName: string;
}

type ChallengeScope = "owned" | "all";
type TitleTab = "owned" | "unowned";

/* ---------------------------------------------------------------- */
/* TitlePicker                                                      */
/* ---------------------------------------------------------------- */

function TitlePicker({
  value,
  onChange,
  owned,
  unowned,
}: {
  value: string;
  onChange: (key: string) => void;
  owned: OwnedTitleOption[];
  unowned: UnownedTitleOption[];
}) {
  const [open, setOpen] = useState(false);
  const [titleTab, setTitleTab] = useState<TitleTab>("owned");
  const [search, setSearch] = useState("");
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxWidth: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedOwned = useMemo(() => owned.find((o) => o.key === value), [owned, value]);
  const selectedUnowned = useMemo(() => unowned.find((u) => u.contentId === value), [unowned, value]);
  const isUnownedActive = Boolean(selectedUnowned);
  const triggerText = selectedOwned?.displayName ?? selectedUnowned?.displayName ?? t("No title");

  const nq = norm(search.trim());
  const filteredOwned = useMemo(
    () => (nq ? owned.filter((o) => norm(o.displayName).includes(nq) || (o.from && norm(o.from).includes(nq))) : owned),
    [owned, nq],
  );
  const filteredUnowned = useMemo(
    () => (nq ? unowned.filter((u) => norm(u.displayName).includes(nq)) : unowned),
    [unowned, nq],
  );

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setTitleTab(isUnownedActive ? "unowned" : "owned");
    setSearch("");
    setPos(null);
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const trigger = triggerRef.current;
    const pop = popoverRef.current;
    if (!trigger || !pop) return;

    const EDGE = 8;
    const GAP = 4;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.max(0, vw - EDGE * 2);
    const width = Math.min(Math.max(rect.width, 340), maxWidth);

    const spaceBelow = Math.max(0, vh - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const popHeight = pop.offsetHeight || 340;
    const flipUp = spaceBelow < popHeight && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + width > vw - EDGE) left = vw - EDGE - width;
    if (left < EDGE) left = EDGE;

    setPos({
      left,
      ...(flipUp ? { bottom: vh - rect.top + GAP } : { top: rect.bottom + GAP }),
      width,
      maxWidth,
    });
  }, [open, titleTab, filteredOwned.length, filteredUnowned.length]);

  useEffect(() => {
    if (!open) return;
    const focusId = requestAnimationFrame(() => searchRef.current?.focus());

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popoverRef.current && (target === popoverRef.current || popoverRef.current.contains(target))) return;
      setOpen(false);
    };

    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      cancelAnimationFrame(focusId);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const choose = (key: string) => {
    onChange(key);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("Title")}
        onClick={toggleOpen}
        className="flex h-9 w-full items-center justify-between gap-2 border border-grey-3 bg-hex-black px-3 font-body text-[13px] text-gold-1 transition-colors hover:border-grey-2 focus:border-gold-2 focus:outline-none"
      >
        <span className="flex min-w-0 items-center gap-2">
          {isUnownedActive && <Lock size={12} className="shrink-0 text-grey-2" />}
          <span className={`truncate text-left ${value === "" ? "text-grey-2" : ""}`}>{triggerText}</span>
        </span>
        <ChevronDown size={13} className={`shrink-0 text-gold-2 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={t("Title")}
            style={
              pos
                ? { left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxWidth: pos.maxWidth }
                : { left: -9999, top: -9999, width: triggerRef.current?.getBoundingClientRect().width ?? 320, visibility: "hidden" }
            }
            className="fixed z-[110] flex flex-col border border-gold-5 bg-hex-black shadow-xl shadow-black/80"
          >
            <div className="border-b border-hex-line p-2">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-grey-2" />
                <input
                  ref={searchRef}
                  className="lol-input h-8 pl-8 pr-7 text-[12px]"
                  placeholder={t("Search titles")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-grey-2 hover:text-gold-1"
                    onClick={() => {
                      setSearch("");
                      searchRef.current?.focus();
                    }}
                    aria-label={t("Clear")}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="mt-2 grid grid-cols-2">
                <button
                  type="button"
                  onClick={() => setTitleTab("owned")}
                  className={`flex h-7 items-center justify-center gap-1.5 whitespace-nowrap border px-2 font-display text-[10px] font-semibold uppercase tracking-client tabular-nums ${
                    titleTab === "owned" ? "z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
                  }`}
                >
                  {t("Owned titles")} ({filteredOwned.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTitleTab("unowned")}
                  className={`-ml-px flex h-7 items-center justify-center gap-1.5 whitespace-nowrap border px-2 font-display text-[10px] font-semibold uppercase tracking-client tabular-nums ${
                    titleTab === "unowned" ? "z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
                  }`}
                >
                  <Lock size={10} /> {t("Unowned titles")} ({filteredUnowned.length})
                </button>
              </div>
            </div>

            <div className="max-h-[240px] overflow-y-auto p-1.5 [scrollbar-gutter:stable]">
              {titleTab === "owned" ? (
                <>
                  {nq === "" && (
                    <div className="mb-1 border-b border-hex-line/70 pb-1">
                      <button
                        type="button"
                        onClick={() => choose("")}
                        className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                          value === "" ? "bg-gold-6/70 text-gold-1" : "text-grey-muted hover:bg-hex-bg2 hover:text-gold-1"
                        }`}
                      >
                        <span>{t("No title")}</span>
                        {value === "" && <Check size={13} className="shrink-0 text-gold-2" />}
                      </button>
                    </div>
                  )}
                  {filteredOwned.length === 0 ? (
                    nq !== "" && <div className="py-6 text-center text-[12px] text-grey-faint">{t("No titles match your search.")}</div>
                  ) : (
                    filteredOwned.map((o) => {
                      const active = value === o.key;
                      return (
                        <button
                          key={o.key}
                          type="button"
                          onClick={() => choose(o.key)}
                          className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors ${
                            active ? "bg-gold-6/70" : "hover:bg-hex-bg2"
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] text-gold-1">{o.displayName}</span>
                            {o.from && <span className="block truncate text-[10px] text-grey-faint">{o.from}</span>}
                          </span>
                          {active && <Check size={13} className="shrink-0 text-gold-2" />}
                        </button>
                      );
                    })
                  )}
                </>
              ) : filteredUnowned.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-grey-faint">{t("No titles match your search.")}</div>
              ) : (
                filteredUnowned.map((u) => {
                  const active = value === u.contentId;
                  return (
                    <button
                      key={u.contentId}
                      type="button"
                      onClick={() => choose(u.contentId)}
                      className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors ${
                        active ? "bg-gold-6/70" : "hover:bg-hex-bg2"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Lock size={11} className="shrink-0 text-grey-2" />
                        <span className="truncate text-[13px] text-grey-1">{u.displayName}</span>
                      </span>
                      {active && <Check size={13} className="shrink-0 text-gold-2" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* ChallengesTab                                                    */
/* ---------------------------------------------------------------- */

/**
 * Challenge showcase tokens and title.
 *
 * Showcase tokens only accept challenges earned on the account (unearned
 * challenges can still be browsed under "All" as locked preview cards).
 * Owned titles apply straight to the real profile; unowned titles apply via
 * /lol-chat/v1/me so friends see them on chat/hover cards until restart.
 */
export function ChallengesTab() {
  const summaryQ = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  // ~1.4 MB: only loaded while this tab is open.
  const challengesQ = useLcuQuery<Record<string, ChallengeInfo>>("/lol-challenges/v1/challenges/local-player");
  const ownedTitlesQ = useLcuQuery<(ChallengeTitle & { contentId?: string })[]>("/lol-challenges/v2/titles/local-player");
  const allTitlesQ = useLcuQuery<Record<string, TitleEntry>>("/lol-challenges/v2/titles/all");
  const chatQ = useLcuQuery<ChatMe>("/lol-chat/v1/me");

  const setPreview = usePreviewExtras((s) => s.set);
  // The client sends challenge text in its own language; use the app's.
  const texts = useChallengeTexts();
  const nameOf = (c: { id: number; name: string }) => texts.challenge(c.id)?.name || c.name;
  const descOf = (c: { id: number; name?: string; description: string }) => texts.challenge(c.id)?.description || c.description;
  const titleName = (x: { itemId: number; name: string }) => texts.title(x.itemId) || x.name;

  const [slots, setSlots] = useState<number[] | null>(null);
  const [titleKey, setTitleKey] = useState<string>("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ChallengeScope>("owned");
  const [busy, setBusy] = useState(false);

  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRef = useRef(0);

  const allChallenges = useMemo(
    () => Object.values(challengesQ.data ?? {}).filter((c) => c.id > 0 && (tokenIcon(c) || topIcon(c))),
    [challengesQ.data],
  );
  const byId = useMemo(() => new Map(allChallenges.map((c) => [c.id, c])), [allChallenges]);
  const earnedIds = useMemo(
    () => new Set(allChallenges.filter((c) => c.currentLevel !== "NONE" && Boolean(c.levelToIconPath[c.currentLevel])).map((c) => c.id)),
    [allChallenges],
  );
  const iconFor = (c: ChallengeInfo) => (earnedIds.has(c.id) ? tokenIcon(c) : topIcon(c));

  const { ownedList, ownedByKey, ownedByItemId, unownedList, unownedByContentId } = useMemo(() => {
    const allRaw = Object.values(allTitlesQ.data ?? {});
    const allByItemId = new Map<number, TitleEntry>();
    for (const entry of allRaw) {
      if (entry.itemId) allByItemId.set(entry.itemId, entry);
    }

    const lang = localeTag();
    const ownedContentIds = new Set<string>();
    const ownedItemIds = new Set<number>();
    const oList: OwnedTitleOption[] = [];

    for (const entry of ownedTitlesQ.data ?? []) {
      if (entry.itemId === -1) continue;
      const matched = allByItemId.get(entry.itemId);
      const contentId = entry.contentId || matched?.contentId || "";
      const key = contentId || `id:${entry.itemId}`;
      const displayName = titleName(entry);
      const cid = entry.challengeTitleData?.challengeId;
      const rawFrom = (cid && texts.challenge(cid)?.name) || entry.challengeTitleData?.challengeName;
      const from = rawFrom && rawFrom !== displayName ? rawFrom : undefined;
      if (contentId) ownedContentIds.add(contentId);
      ownedItemIds.add(entry.itemId);
      oList.push({ key, itemId: entry.itemId, contentId, displayName, from });
    }
    oList.sort((a, b) => a.displayName.localeCompare(b.displayName, lang));

    const uList: UnownedTitleOption[] = [];
    for (const entry of allRaw) {
      if (!entry.contentId || !entry.name) continue;
      if (ownedContentIds.has(entry.contentId) || ownedItemIds.has(entry.itemId)) continue;
      uList.push({ contentId: entry.contentId, displayName: titleName(entry) });
    }
    uList.sort((a, b) => a.displayName.localeCompare(b.displayName, lang));

    return {
      ownedList: oList,
      ownedByKey: new Map(oList.map((o) => [o.key, o])),
      ownedByItemId: new Map(oList.map((o) => [o.itemId, o])),
      unownedList: uList,
      unownedByContentId: new Map(uList.map((u) => [u.contentId, u])),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownedTitlesQ.data, allTitlesQ.data, texts.ready]);

  const summary = summaryQ.data;
  const realTokens = useMemo(() => parseSelected(summary?.selectedChallengesString), [summary?.selectedChallengesString]);
  const realTitleItemId = summary?.title?.itemId ?? -1;
  const realTitleEntry = realTitleItemId > 0 ? ownedByItemId.get(realTitleItemId) : undefined;
  const realTitleKey = realTitleEntry?.key ?? "";
  const realTitleContentId = realTitleEntry?.contentId ?? (summary?.title as { contentId?: string } | undefined)?.contentId ?? "";

  const chatTitleId = chatQ.data?.lol?.playerTitleSelected ?? "";
  const liveTitleKey = chatTitleId && unownedByContentId.has(chatTitleId) ? chatTitleId : realTitleKey;

  useEffect(() => {
    if (!summary || !challengesQ.data) return;
    if (pendingRef.current === 0) {
      setSlots(realTokens);
      setTitleKey(liveTitleKey);
    }
  }, [summary, challengesQ.data, realTokens, liveTitleKey]);

  // Mirror active tokens and title onto the live preview card.
  useEffect(() => {
    if (slots === null || !challengesQ.data) return;
    const ownedSel = ownedByKey.get(titleKey);
    const unownedSel = unownedByContentId.get(titleKey);
    const previewTitle =
      titleKey === ""
        ? null
        : ownedSel?.displayName ?? unownedSel?.displayName ?? summary?.title?.name ?? null;
    setPreview({
      tokens: slots.map((id) => {
        const c = byId.get(id);
        return { id, name: c ? nameOf(c) : String(id), iconUrl: c ? iconFor(c) : null };
      }),
      titleName: previewTitle,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, titleKey, byId, ownedByKey, unownedByContentId, challengesQ.data, summary, setPreview, texts.ready]);
  useEffect(() => () => setPreview({ tokens: undefined, titleName: undefined }), [setPreview]);

  const visible = useMemo(() => {
    const q = norm(query.trim());
    const lang = localeTag();
    const list = allChallenges
      .filter((c) => scope === "all" || earnedIds.has(c.id))
      .filter((c) => !q || norm(nameOf(c)).includes(q) || norm(descOf(c)).includes(q));
    return list.sort((a, b) => {
      const aOwned = earnedIds.has(a.id);
      const bOwned = earnedIds.has(b.id);
      if (aOwned !== bOwned) return aOwned ? -1 : 1;
      if (aOwned) {
        const diff = LEVEL_ORDER.indexOf(a.currentLevel) - LEVEL_ORDER.indexOf(b.currentLevel);
        if (diff !== 0) return diff;
      }
      return nameOf(a).localeCompare(nameOf(b), lang);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allChallenges, earnedIds, scope, query, texts.ready]);

  const error = summaryQ.error ?? challengesQ.error ?? ownedTitlesQ.error;
  if (error && !(summary && challengesQ.data && ownedTitlesQ.data)) return <InlineError message={error} />;
  if (!summary || !challengesQ.data || slots === null) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Spinner size={24} />
      </div>
    );
  }

  function enqueue(task: () => Promise<void>, failMsg: string) {
    pendingRef.current += 1;
    setBusy(true);
    const job = chainRef.current.then(async () => {
      try {
        await task();
      } catch (e) {
        notify.error(failMsg, errorMessage(e));
        if (pendingRef.current <= 1) {
          setSlots(realTokens);
          setTitleKey(liveTitleKey);
        }
      } finally {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        if (pendingRef.current === 0) setBusy(false);
      }
    });
    chainRef.current = job;
  }

  const toggleToken = (id: number) => {
    const cur = slots;
    if (!earnedIds.has(id) && !cur.includes(id)) return;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? [...cur.slice(1), id] : [...cur, id];
    setSlots(next);

    enqueue(async () => {
      await updateChallengePrefs({ challengeIds: next });
      await lcu.put("/lol-chat/v1/me", { lol: { challengeTokensSelected: next.join(",") } }).catch(() => undefined);
      notify.success(t("Challenge display updated"));
      await Promise.all([summaryQ.refetch(), chatQ.refetch()]);
    }, t("Could not update challenges"));
  };

  const pickTitle = (key: string) => {
    setTitleKey(key);
    const ownedEntry = ownedByKey.get(key);

    if (key === "") {
      enqueue(async () => {
        await updateChallengePrefs({ titleId: -1 });
        await lcu.put("/lol-chat/v1/me", { lol: { playerTitleSelected: "" } }).catch(() => undefined);
        notify.success(t("Challenge display updated"));
        await Promise.all([summaryQ.refetch(), chatQ.refetch()]);
      }, t("Could not update challenges"));
    } else if (ownedEntry) {
      enqueue(async () => {
        await updateChallengePrefs({ titleId: ownedEntry.itemId });
        await lcu.put("/lol-chat/v1/me", { lol: { playerTitleSelected: ownedEntry.contentId } }).catch(() => undefined);
        notify.success(t("Challenge display updated"));
        await Promise.all([summaryQ.refetch(), chatQ.refetch()]);
      }, t("Could not update challenges"));
    } else {
      enqueue(async () => {
        await lcu.put("/lol-chat/v1/me", { lol: { playerTitleSelected: key } });
        notify.success(t("Chat title updated"));
        await chatQ.refetch();
      }, t("Could not update the chat title"));
    }
  };

  const resetChatTitle = () => {
    setTitleKey(realTitleKey);
    enqueue(async () => {
      await lcu.put("/lol-chat/v1/me", { lol: { playerTitleSelected: realTitleContentId } });
      notify.success(t("Restored real profile display"));
      await chatQ.refetch();
    }, t("Could not update the chat title"));
  };

  const hasUnownedTitle = unownedByContentId.has(titleKey);

  return (
    <div className="flex h-full min-h-0 flex-col gap-[20px]">
      <Section
        className="shrink-0"
        title={t("Showcase tokens and title")}
        actions={busy ? <Spinner size={14} /> : undefined}
        bodyClassName="flex flex-col gap-3"
      >
        <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div>
            <div className="lol-eyebrow mb-2">{t("Tokens")}</div>
            <div className="flex gap-2.5">
              {[0, 1, 2].map((i) => {
                const id = slots[i];
                const c = id !== undefined ? byId.get(id) : undefined;
                return (
                  <div key={i} className="flex w-16 flex-col items-center text-center">
                    <div className="relative flex h-16 w-16 items-center justify-center border border-gold-5 bg-hex-black">
                      {c ? (
                        <>
                          <GameImage src={iconFor(c)} alt={nameOf(c)} className="h-12 w-12 object-contain" />
                          <button
                            type="button"
                            className="absolute -right-2 -top-2 bg-hex-black p-0.5 text-grey-1 hover:text-loss"
                            onClick={() => toggleToken(c.id)}
                            aria-label={t("Remove")}
                          >
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] uppercase tracking-wider text-grey-2">{t("Empty")}</span>
                      )}
                    </div>
                    <div className="mt-1 w-full truncate text-[10px] leading-tight text-grey-muted">{c ? nameOf(c) : ""}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="min-w-0">
            <div className="lol-eyebrow mb-2">{t("Title")}</div>
            <TitlePicker value={titleKey} onChange={pickTitle} owned={ownedList} unowned={unownedList} />
            <p className="mt-2 text-[11px] text-grey-faint">{t("Shown under your name on your profile and hover card.")}</p>
          </div>
        </div>

        <Collapse open={hasUnownedTitle}>
          <Notice>
            <div>
              {t(
                "You don't own this title. Friends see it on your chat and hover card until the client restarts; your profile keeps your real title. Using titles you haven't earned is outside Riot's rules; use it at your own risk.",
              )}
            </div>
            <button type="button" className="lol-btn-ghost lol-btn-sm mt-2" disabled={busy} onClick={resetChatTitle}>
              <RotateCcw size={12} /> {t("Reset to real profile")}
            </button>
          </Notice>
        </Collapse>
      </Section>

      <Section
        className="min-h-0 flex-1"
        title={t("Challenges")}
        actions={<span className="text-[11px] tabular-nums text-grey-2">{t("{n} challenges", { n: visible.length })}</span>}
        bodyClassName="flex min-h-0 flex-col"
      >
        <div className="flex flex-wrap items-center gap-2 pb-[10px]">
          <div className="relative min-w-[200px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input
              className="lol-input pl-9 pr-8"
              placeholder={t("Search challenges")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-2 hover:text-gold-1"
                onClick={() => setQuery("")}
                aria-label={t("Clear")}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="flex shrink-0">
            {(
              [
                { id: "owned", label: t("Mine") },
                { id: "all", label: t("All") },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setScope(item.id)}
                className={`-ml-px h-9 border px-3 font-display text-[11px] font-semibold uppercase tracking-client first:ml-0 ${
                  scope === item.id ? "z-10 border-gold-3 bg-gold-6 text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-[4px] [scrollbar-gutter:stable]">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
            {visible.map((c, i) => {
              const owned = earnedIds.has(c.id);
              const selected = slots.includes(c.id);
              const iconEl = (
                <div className="pic-wait h-10 w-10 shrink-0">
                  <GameImage src={iconFor(c)} alt="" eager={i < 16} className={`h-10 w-10 object-contain ${owned ? "" : "opacity-65"}`} />
                  {!owned && (
                    <span className="absolute -bottom-0.5 -left-0.5 bg-hex-black/80 p-0.5 text-grey-1" title={t("Not earned")}>
                      <Lock size={10} />
                    </span>
                  )}
                </div>
              );
              const textEl = (
                <div className="min-w-0">
                  <div className={`truncate text-[12px] ${owned ? "text-gold-1" : "text-grey-2"}`}>{nameOf(c)}</div>
                  <div className="truncate text-[10px] uppercase tracking-wider text-grey-faint">
                    {owned ? tierName(c.currentLevel) : t("Not earned")}
                  </div>
                </div>
              );

              if (!owned) {
                return (
                  <div
                    key={c.id}
                    className="flex cursor-default items-center gap-3 border border-hex-line/70 bg-hex-bg2/45 px-3 py-2 text-left opacity-70"
                    title={descOf(c)}
                  >
                    {iconEl}
                    {textEl}
                  </div>
                );
              }

              return (
                <button
                  key={c.id}
                  type="button"
                  className="lol-card relative flex items-center gap-3 px-3 py-2 text-left"
                  data-selected={selected}
                  onClick={() => toggleToken(c.id)}
                  title={descOf(c)}
                >
                  {iconEl}
                  {textEl}
                </button>
              );
            })}
          </div>
        </div>
      </Section>
    </div>
  );
}
