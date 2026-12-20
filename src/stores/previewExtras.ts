import { create } from "zustand";

/** A challenge token as shown on the profile card. */
export interface TokenPreview {
  id: number;
  name: string;
  iconUrl: string | null;
}

/**
 * Draft values from the Challenges and Frame/Banner tabs, so the Profile Studio
 * preview card can show them before they are applied. `undefined` = no draft
 * (the card shows the live value).
 */
interface PreviewExtras {
  tokens?: TokenPreview[];
  titleName?: string | null;
  crestType?: string;
  bannerHidden?: boolean;
  set: (p: Partial<Omit<PreviewExtras, "set" | "clear">>) => void;
  clear: () => void;
}

export const usePreviewExtras = create<PreviewExtras>((set) => ({
  set: (p) => set(p),
  clear: () => set({ tokens: undefined, titleName: undefined, crestType: undefined, bannerHidden: undefined }),
}));
