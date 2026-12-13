// Whether Create Lobby is showing the client's game select (not in a lobby). The game
// select fills the page like the client's: no sub-tab row, no page header, no padding.
import { create } from "zustand";

export const usePlayScreen = create<{ shown: boolean }>(() => ({ shown: false }));
