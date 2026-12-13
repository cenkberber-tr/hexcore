// The picture behind the LoL home page (behind the menu too, like the client):
// the open page sets it, the shell draws it.
import { create } from "zustand";

/** `video` plays over the picture when the page has one (the picture is its still). */
export const useHomeBackdrop = create<{ url: string | null; video: string | null; set: (url: string | null, video?: string | null) => void }>((set) => ({
  url: null,
  video: null,
  set: (url, video = null) => set({ url, video }),
}));
