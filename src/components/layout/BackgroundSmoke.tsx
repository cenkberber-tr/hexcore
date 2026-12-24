// The Hextech smoke behind the pages, as on the client's loot screen, drawn live (smoke.ts): the
// client's own video of it is small and shows its compression blocks in the dark.
// Nothing is there when it is turned off or with Reduce motion; where the graphics card can't
// draw it, its plain colours stay.
import { useEffect, useRef, useState } from "react";
import { smokeTint } from "@/lib/themes";
import { useSettings } from "@/stores/settings";
import { useShownTheme } from "@/stores/theme";
import { drawSmoke } from "./smoke";

export function BackgroundSmoke() {
  const enabled = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  return enabled ? <Smoke /> : null;
}

export function Smoke() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  // Read by every frame, so a new theme takes the smoke along without starting it again.
  const tint = useRef<readonly number[] | null>(null);
  tint.current = smokeTint(useShownTheme());
  useEffect(() => (canvas.current && drawSmoke(canvas.current, () => setDrawn(true), () => tint.current)) || undefined, []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[radial-gradient(60%_50%_at_60%_100%,rgb(var(--smoke))_0%,transparent_100%)]" aria-hidden>
      <canvas ref={canvas} className={`absolute inset-0 h-full w-full transition-opacity duration-700 ${drawn ? "opacity-100" : "opacity-0"}`} />
      {/* Keep text readable on top of it. */}
      <div className="absolute inset-0 bg-gradient-to-b from-hex-black/10 via-transparent to-hex-black/30" />
    </div>
  );
}
