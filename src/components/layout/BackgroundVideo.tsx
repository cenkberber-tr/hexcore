// The drifting smoke loop from the client's loot screen, behind the pages.
// Streamed from CommunityDragon (1.5 MB, cached by WebView2); the still
// image shows while it loads, and nothing shows when it's turned off.
import { useSettings } from "@/stores/settings";

const BASE = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default";

export function BackgroundVideo() {
  const enabled = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  if (!enabled) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <video
        className="h-full w-full object-cover brightness-125"
        src={`${BASE}/assets/videos/background_ambient.webm`}
        poster={`${BASE}/background.jpg`}
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
      />
      {/* Keep text readable on top of it. */}
      <div className="absolute inset-0 bg-gradient-to-b from-hex-black/10 via-transparent to-hex-black/30" />
    </div>
  );
}
