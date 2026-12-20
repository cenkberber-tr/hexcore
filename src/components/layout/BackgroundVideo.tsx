// The drifting smoke loop from the client's loot screen, behind the pages.
// Streamed from CommunityDragon (1.5 MB, cached by WebView2); the still
// image shows while it loads, and nothing shows when it's turned off.
// The client has no better copy, and this one's compression blocks show in its
// dark gradients: a light blur melts them, a faint grain hides the banding left.
import { useSettings } from "@/stores/settings";

const BASE = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default";

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="200" height="200" filter="url(#n)"/></svg>',
)}")`;

export function BackgroundVideo() {
  const enabled = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  if (!enabled) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <video
        // Past the edges, where the blur would fade out.
        className="absolute left-[-16px] top-[-16px] h-[calc(100%+32px)] w-[calc(100%+32px)] max-w-none object-cover blur-[5px] brightness-125"
        src={`${BASE}/assets/videos/background_ambient.webm`}
        poster={`${BASE}/background.jpg`}
        autoPlay
        muted
        loop
        playsInline
        disablePictureInPicture
      />
      <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: GRAIN }} />
      {/* Keep text readable on top of it. */}
      <div className="absolute inset-0 bg-gradient-to-b from-hex-black/10 via-transparent to-hex-black/30" />
    </div>
  );
}
