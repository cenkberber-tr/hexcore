// The page column. Normally only the open page is mounted. With Settings › Caching mode on,
// pages you leave stay mounted but hidden: their data, open views and scroll place are there
// when you come back. While the memory they are counted by (lib/appMemory, pagesMemoryMb)
// is over the chosen limit, the page left longest ago is let go, one every few seconds.
// Lobby and Champion Select are live screens that move you between pages: never kept.
import { memo, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageActiveContext } from "@/components/PageActive";
import { GateContext, PageShownContext, useGate } from "@/components/ready";
import { Spinner } from "@/components/ui";
import { pagesMemoryMb } from "@/lib/appMemory";
import { useNav, type PageId } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";

/** Pages drawn edge to edge at the area's height (their own background art; nothing to scroll). */
export const FULL_BLEED = new Set<PageId>(["lobby", "champselect", "home-event", "profile", "profile-challenges", "profile-ranked", "profile-matches", "loot", "sanctum", "mythic-shop", "clash", "pass"]);

const NEVER_KEPT = new Set<PageId>(["lobby", "champselect", "pass"]);
/** How often memory is checked, and how soon again while it's over the limit. */
const CHECK_MS = 10_000;
const OVER_MS = 3_000;

export function PageCache({ render }: { render: (id: PageId) => ReactNode }) {
  const page = useNav((s) => s.page);
  const cacheMode = useSettings((s) => s.cacheMode);
  const limitMb = useSettings((s) => s.cacheLimitGb) * 1024;
  // Pages kept, the one left longest ago first.
  const [kept, setKept] = useState<PageId[]>([]);
  useEffect(() => {
    if (!cacheMode) {
      setKept([]);
      return;
    }
    if (!NEVER_KEPT.has(page)) setKept((k) => [...k.filter((x) => x !== page), page]);
  }, [cacheMode, page]);

  // Opening a page with something to show (a match, a player to look up) starts it afresh, as
  // without caching: it reads those on mount.
  const paramSig = useNav((s) => `${s.focusGameId ?? ""}|${s.lookupRiotId ?? ""}|${s.lookupMultiRiotIds?.join(",") ?? ""}`);
  const sigs = useRef(new Map<PageId, string>());
  const gens = useRef(new Map<PageId, number>());
  if (paramSig !== "||" && sigs.current.get(page) !== paramSig) gens.current.set(page, (gens.current.get(page) ?? 0) + 1);
  sigs.current.set(page, paramSig);

  // Over the memory limit: let go of the page left longest ago (never the open one).
  useEffect(() => {
    if (!cacheMode || !isTauri()) return;
    let timer = 0;
    let stopped = false;
    const check = async () => {
      const mb = await pagesMemoryMb().catch(() => 0);
      if (stopped) return;
      const over = mb > limitMb;
      if (over) setKept((k) => {
        const i = k.findIndex((x) => x !== useNav.getState().page);
        return i < 0 ? k : [...k.slice(0, i), ...k.slice(i + 1)];
      });
      timer = window.setTimeout(() => void check(), over ? OVER_MS : CHECK_MS);
    };
    timer = window.setTimeout(() => void check(), CHECK_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [cacheMode, limitMb]);

  const ids = cacheMode ? [...kept.filter((x) => x !== page), page] : [page];
  return (
    <>
      {ids.map((id) => (
        <PageView key={`${id}:${gens.current.get(id) ?? 0}`} id={id} visible={id === page} render={render} />
      ))}
    </>
  );
}

/** Memoized: going from one page to another used to redraw every page kept behind them. */
const PageView = memo(function PageView({ id, visible, render }: { id: PageId; visible: boolean; render: (id: PageId) => ReactNode }) {
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const box = useRef<HTMLElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);
  const shownBefore = useRef(false);
  // A hidden page (display: none) loses its scroll place: put it back, and fade the page in
  // as a newly opened one does (only a fade: a rise would flash the scrollbar, invariant 14).
  useLayoutEffect(() => {
    if (!visible) return;
    if (box.current) box.current.scrollTop = scrollTop.current;
    if (shownBefore.current && !reduceMotion) inner.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    shownBefore.current = true;
  }, [visible, reduceMotion]);
  const full = id === "home-event" || id === "lobby" || id === "clash" || id === "pass";
  return (
    <PageActiveContext.Provider value={visible}>
      {/* Pages that fill the area with their own picture get no reserved scrollbar strip,
          so the picture reaches the social column as in the client. */}
      <main
        ref={box}
        aria-hidden={!visible}
        onScroll={(e) => visible && (scrollTop.current = e.currentTarget.scrollTop)}
        className={`absolute inset-0 overflow-y-auto ${FULL_BLEED.has(id) ? "" : "[scrollbar-gutter:stable]"} ${visible ? "" : "hidden"}`}
      >
        {/* A CSS fade-in, not an exit-then-enter animation: when the window was hidden
            (the client opening during "Refresh all"), a paused exit animation kept every
            page from showing until F5. */}
        {/* No flashing scrollbar: an entrance that rises a few pixels (the page's own, a
            FadeSwitch or any y-offset motion inside it) poked past the bottom for its
            duration and the scrollbar came and went. The page root clips vertical overflow
            that isn't part of its layout (overflow-y: clip, not hidden: sticky still works
            and nothing becomes a scroll box), and the page's rise runs on an inner box. */}
        <div className={`${full ? "h-full" : "px-6 py-5"} [overflow-y:clip]`}>
          {/* Pages with their own full picture only fade in: a
              rise there also slid their tab rails, which framer measured mid-rise. */}
          <div ref={inner} className={full ? "h-full" : ""}>
            <ErrorBoundary>
              <Suspense fallback={<LateSpinner />}>
                <Entrance limit={id === "lobby" ? LOBBY_LIMIT : PAGE_LIMIT} className={`${full ? "h-full" : ""} ${reduceMotion ? "" : FULL_BLEED.has(id) ? "animate-page-fade" : "animate-page-in"}`}>{render(id)}</Entrance>
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </main>
    </PageActiveContext.Provider>
  );
});

/** The longest a page stays unseen for its first answers, in ms. */
const PAGE_LIMIT = 700;
/** The Play and Party button is pressed to go on at once: what comes later fills in. */
const LOBBY_LIMIT = 300;

/**
 * Plays the page's entrance once its code is here and its first answers are in, so the page comes
 * in whole (components/ready.tsx). Inside the Suspense: outside it, the entrance ran over the
 * spinner and the page popped in after it.
 */
function Entrance({ className, limit, children }: { className: string; limit: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { ready, gate } = useGate(limit, box);
  return (
    <>
      {!ready && (
        <div className="pointer-events-none absolute inset-0">
          <LateSpinner />
        </div>
      )}
      <div ref={box} className={ready ? className : `${className.includes("h-full") ? "h-full" : ""} opacity-0`}>
        <GateContext.Provider value={gate}>
          <PageShownContext.Provider value={ready}>{children}</PageShownContext.Provider>
        </GateContext.Provider>
      </div>
    </>
  );
}

/** Shows only when the wait gets noticeable: most pages are here sooner. */
function LateSpinner() {
  return (
    <div className="late flex h-64 items-center justify-center">
      <Spinner size={28} />
    </div>
  );
}
