// The client's own background pictures and videos (Loot, The Sanctum, Challenges, match details).
// Hexcore's background stands behind every page instead unless the player asks for the client's
// (Hexcore Panel › Look). Pictures that belong to something aren't meant: a profile's
// background, an event's page, a banner, a champion.
import type { ReactNode } from "react";
import { useSettings } from "@/stores/settings";
import { PageBackground } from "./PageBackground";

export const useClientBackgrounds = () => useSettings((s) => s.clientBackgrounds);

/**
 * Shows `children` (the client's background) when it is wanted. `covering`: this lies over another
 * page, so Hexcore's background is drawn here too when it isn't.
 */
export function ClientBackground({ children, covering = false }: { children: ReactNode; covering?: boolean }) {
  const wanted = useClientBackgrounds();
  if (wanted) return <>{children}</>;
  return covering ? <PageBackground covered={false} /> : null;
}
