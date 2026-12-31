// The page's picture as it shows through the top bar: blurred, as in the client. A still copy, clipped to
// the bar, drawn once with the picture itself. Never `backdrop-filter` there: the client's browser (Chromium
// 108) redrew only a part of it when something under the page moved, and a rectangle stayed in the bar.
import { TOP_H } from "@/shell/metrics";

/** `className`: how the picture lies in its box, the same as the picture's own. */
export function BarBlur({ src, className = "object-cover" }: { src: string | undefined; className?: string }) {
  if (!src) return null;
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 overflow-hidden" style={{ height: TOP_H }}>
      <div className="absolute inset-x-0 top-0 h-screen">
        <img src={src} alt="" draggable={false} className={`absolute inset-0 h-full w-full blur-[10px] ${className}`} />
      </div>
    </div>
  );
}
