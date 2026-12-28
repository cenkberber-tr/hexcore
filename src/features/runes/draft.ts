// A rune page while it is edited, and how its runes are described.
import { useState } from "react";

export interface Draft {
  id?: number;
  /** The client's temporary page stays one when it is saved, or it would need a free slot. */
  isTemporary?: boolean;
  name: string;
  primaryStyleId: number;
  subStyleId: number;
  selectedPerkIds: number[];
}

/** "Show detailed descriptions", remembered on this computer (shared by the Runes page and champion select). */
export function useRuneDetailsPref(): [boolean, (v: boolean) => void] {
  const [details, setDetails] = useState(() => {
    try {
      return localStorage.getItem("hexcore.rune-details") === "1";
    } catch {
      return false;
    }
  });
  const toggle = (v: boolean) => {
    setDetails(v);
    try {
      localStorage.setItem("hexcore.rune-details", v ? "1" : "0");
    } catch {
      /* storage unavailable: keep it for this session */
    }
  };
  return [details, toggle];
}
