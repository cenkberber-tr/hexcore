// The picture behind the LoL home page (behind the menu too, like the client):
// the open page sets it, the shell draws it.
import { create } from "zustand";

/**
 * `full` fills the area (event pages); `skin` is a skin page's splash art, beside the menu with
 * its edges fading into the dark; `preview` is that splash alone over the whole area (the eye button).
 */
export type BackdropKind = "full" | "skin" | "preview";

/** `video` plays over the picture when the page has one (the picture is its still). */
export const useHomeBackdrop = create<{ url: string | null; video: string | null; kind: BackdropKind; set: (url: string | null, video?: string | null, kind?: BackdropKind) => void }>((set) => ({
  url: null,
  video: null,
  kind: "full",
  set: (url, video = null, kind = "full") => set({ url, video, kind }),
}));
