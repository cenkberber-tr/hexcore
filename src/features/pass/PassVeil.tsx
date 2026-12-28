// The way in and out of the client's page: what stands behind Hexcore's pages melts away over the
// client, and comes back over it. The steps are in index.css (html[data-pass]).
import { useEffect } from "react";
import { usePassSeen } from "@/features/pass/passView";
import { TOP_H } from "@/shell/metrics";

/** A little longer than the fade in index.css. */
const FADE_MS = 320;

export function PassVeil() {
  const seen = usePassSeen((s) => s.seen);
  useEffect(() => {
    const html = document.documentElement;
    if (seen) {
      // From whole dark, unless the way out was still going on.
      if (!html.dataset.pass) {
        html.dataset.pass = "start";
        void html.offsetWidth;
      }
      html.dataset.pass = "on";
      return;
    }
    if (!html.dataset.pass) return;
    html.dataset.pass = "off";
    const timer = window.setTimeout(() => delete html.dataset.pass, FADE_MS);
    return () => clearTimeout(timer);
  }, [seen]);
  return <div data-behind aria-hidden className="pass-veil pointer-events-none absolute inset-x-0 bottom-0 bg-hex-black" style={{ top: TOP_H }} />;
}
