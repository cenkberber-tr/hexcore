// The lobby's picture: the map's own "parties-background", as wide as the page and standing on its
// bottom edge, under the client's shade (a custom lobby is shaded evenly, a party at both ends).
import { PageBackdrop } from "@/components/PageBackdrop";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { asset } from "./queueInfo";

const SHADE = {
  party: "linear-gradient(rgb(var(--hex-black)/.9),transparent 50%,rgb(var(--hex-black)/.7))",
  custom: "linear-gradient(transparent,rgba(0,0,0,.65) 42%,rgba(0,0,0,.65))",
};

export function PartyBackdrop({ picture, custom = false }: { picture: string | undefined; custom?: boolean }) {
  const src = asset(picture);
  if (!src) return null;
  return (
    <PageBackdrop>
      <ClientBackground>
        <img src={src} alt="" draggable={false} className="absolute inset-x-0 bottom-0 w-full opacity-80" />
        <div className="absolute inset-0" style={{ backgroundImage: SHADE[custom ? "custom" : "party"] }} />
      </ClientBackground>
    </PageBackdrop>
  );
}
