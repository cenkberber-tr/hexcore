// The client's own background pictures and videos: Loot, The Sanctum, Challenges, match details,
// champion select, the game, honor and celebration screens. Every new
// one goes through here (or asks useClientBackgrounds).
// Hexcore's background stands behind every page instead unless the player asks for the client's
// (Settings › Look). Pictures that belong to something aren't meant: a profile's
// background, a banner, the skin you are choosing, the smoke of a game invite and
// the party's card, the LoL tab's event pages.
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
