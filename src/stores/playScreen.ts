// Whether Create Lobby is showing the client's game select (not in a lobby). The game
// select fills the page like the client's: no sub-tab row, no page header, no padding.
import { useLayoutEffect } from "react";
import { create } from "zustand";

export const usePlayScreen = create<{ shown: boolean }>(() => ({ shown: false }));

/**
 * Marks the screen that calls it as a full page while it is mounted. Set before the first
 * paint (a layout effect): set after it, the first frame showed the sub-tabs, header and
 * padding, and tab rails measured there slid up into place.
 */
export function useFullPlayScreen() {
  useLayoutEffect(() => {
    usePlayScreen.setState({ shown: true });
    return () => usePlayScreen.setState({ shown: false });
  }, []);
}
