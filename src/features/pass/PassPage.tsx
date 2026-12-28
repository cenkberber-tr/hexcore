// The event passes: the client's own pages, seen and used through an opening in Hexcore's view
// (pengu/hexcore-bridge, "The client's own page through Hexcore"). Riot draws every pass anew, so
// nothing of it is copied here: this page only says where the opening goes and which pass is meant.
import { useEffect, useRef, useState } from "react";
import { usePageActive } from "@/components/PageActive";
import { Spinner } from "@/components/ui";
import { floatsOver, type Box } from "@/features/pass/floats";
import { PASS_EVENT, usePassSeen } from "@/features/pass/passView";
import { CLIENT_HOST, passToPlugin, type PassNews } from "@/host/clientHost";
import { usePasses } from "@/lib/passes";
import { useNav, usePageView, type PageId } from "@/stores/navigation";
import { t } from "@/i18n";

/** Where Hexcore goes when the pass sends the client to another of its pages. */
const PAGES: Record<string, PageId> = {
  "rcp-fe-lol-store": "store",
  "rcp-fe-lol-loot": "loot",
  "rcp-fe-lol-collections": "collection",
  "rcp-fe-lol-yourshop": "yourshop",
  "rcp-fe-lol-parties": "lobby",
};

function leave(screen?: string) {
  const nav = useNav.getState();
  const page = screen && PAGES[screen];
  if (page) nav.go(page);
  else if (nav.history.length) nav.back();
  else nav.go("patch-summary");
}

export default function PassPage() {
  const active = usePageActive();
  const box = useRef<HTMLDivElement>(null);
  const seen = usePassSeen((s) => s.seen);
  const passes = usePasses();
  const asked = usePageView<string>(PASS_EVENT);
  const eventId = passes.find((p) => p.activeEventId === asked)?.activeEventId ?? passes[0]?.activeEventId;

  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), 900);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!CLIENT_HOST || !active || !eventId) return;
    let last = "";
    const tell = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      // Shares of the window: the frame and the client may count their pixels differently.
      const share = ([l, t, r, b]: Box) => [l / window.innerWidth, t / window.innerHeight, r / window.innerWidth, b / window.innerHeight];
      const at: Box = [r.left, r.top, r.right, r.bottom];
      const ask = { eventId, any: !asked, hole: share(at), keep: floatsOver(box.current!, at).map(share), back: t("Back to Hexcore") };
      const now = JSON.stringify(ask);
      if (now === last) return;
      last = now;
      passToPlugin(ask);
    };
    tell();
    // What opens over the page is left out at once; what only moves, a moment later.
    let soon = 0;
    const changes = new MutationObserver(() => (soon ||= window.setTimeout(() => ((soon = 0), tell()), 30)));
    changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    const clock = window.setInterval(tell, 250);
    const heard = (e: MessageEvent) => {
      if (e.source !== window.parent || e.data?.type !== "hexcore-pass") return;
      const { state, screen } = e.data as PassNews;
      if (state === "open") usePassSeen.setState({ seen: true });
      // The client went to another of its pages, a match is on its way, or the plugin gave the client's own screens over.
      if (state === "left") leave(screen);
    };
    window.addEventListener("message", heard);
    // A press on the client's page is a press beside Hexcore's open menus, which can't hear it.
    const beside = () => {
      for (const type of ["pointerdown", "mousedown"]) box.current?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
    };
    window.addEventListener("blur", beside);
    return () => {
      clearInterval(clock);
      clearTimeout(soon);
      changes.disconnect();
      window.removeEventListener("message", heard);
      window.removeEventListener("blur", beside);
      passToPlugin(null);
      usePassSeen.setState({ seen: false });
    };
  }, [active, eventId, asked]);

  return (
    <div ref={box} className="flex h-full items-center justify-center">
      {!CLIENT_HOST || !eventId ? (
        <p className="max-w-[420px] text-center text-[13px] leading-[19px] text-grey-1">
          {CLIENT_HOST ? t("There is no event pass right now.") : t("The event pass is the client's own page: it opens while Hexcore is shown inside the client.")}
        </p>
      ) : (
        // Only where the client takes its time.
        <span className={`transition-opacity duration-150 ${seen ? "opacity-0" : late ? "opacity-100" : "opacity-0"}`}>
          <Spinner size={28} />
        </span>
      )}
    </div>
  );
}
