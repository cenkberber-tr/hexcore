// The player's own photos and videos (src-tauri/src/own_media.rs keeps the copies and serves
// them). A new one gets its still picture here, drawn from the file itself: that also shows whether
// the webview can play it at all, and one it can't is not kept.
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { t } from "@/i18n";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";

export interface OwnMedia {
  id: string;
  name: string;
  ext: string;
  video: boolean;
  still: boolean;
}

interface Added {
  added: OwnMedia[];
  refused: { name: string; reason: "type" | "size" | "copy" }[];
}

const SERVER = "http://127.0.0.1:47311/own";
const STILL_WIDTH = 1920;
const LOAD_MS = 20_000;

export const ownMediaUrl = (m: Pick<OwnMedia, "id">) => `${SERVER}/${m.id}`;
export const ownStillUrl = (m: OwnMedia) => `${SERVER}/${m.id}/still`;

/** The size it is drawn at: never larger than it is, `STILL_WIDTH` wide at most. */
export function stillSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, STILL_WIDTH / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Waits for one of the element's events; fails on its error or after a while. */
function once(el: HTMLElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => done(reject), LOAD_MS);
    const ok = () => done(resolve);
    const bad = () => done(reject);
    const done = (then: () => void) => {
      window.clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", bad);
      then();
    };
    el.addEventListener(event, ok);
    el.addEventListener("error", bad);
  });
}

function draw(source: CanvasImageSource, width: number, height: number): string {
  if (!width || !height) throw new Error("no picture");
  const canvas = document.createElement("canvas");
  Object.assign(canvas, stillSize(width, height));
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  // Under a see-through picture.
  pen.fillStyle = "#010a13";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86).split(",")[1]!;
}

async function makeStill(m: OwnMedia): Promise<string> {
  if (!m.video) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const loaded = once(img, "load");
    img.src = ownMediaUrl(m);
    await loaded;
    return draw(img, img.naturalWidth, img.naturalHeight);
  }
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.preload = "auto";
  try {
    const loaded = once(video, "loadeddata");
    video.src = ownMediaUrl(m);
    await loaded;
    // A little way in: many videos open on black.
    const seeked = once(video, "seeked");
    video.currentTime = Number.isFinite(video.duration) ? Math.min(1.5, video.duration / 3) : 0;
    await seeked;
    // A file with a picture format it can't play loads as sound alone: 0 wide.
    return draw(video, video.videoWidth, video.videoHeight);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

interface OwnMediaStore {
  items: OwnMedia[];
  loaded: boolean;
  /** Being chosen, copied or prepared. */
  adding: boolean;
  /** Reads the list again each time: Hexcore's view inside the client may have changed it. */
  load: () => Promise<void>;
  /** Opens the file dialog; the ones that came in. */
  add: () => Promise<OwnMedia[]>;
  remove: (id: string) => Promise<void>;
}

export const useOwnMedia = create<OwnMediaStore>()((set, get) => {
  /** Gives each its still picture and lists it; one that can't be shown is dropped. */
  const prepare = async (fresh: OwnMedia[]): Promise<OwnMedia[]> => {
    const ready: OwnMedia[] = [];
    for (const m of fresh) {
      let jpeg: string;
      try {
        jpeg = await makeStill(m);
      } catch {
        await invoke("own_media_remove", { id: m.id }).catch(() => undefined);
        notify.error(t("Could not add {name}", { name: m.name }), m.video ? t("Hexcore can't play this video's format. An MP4 (H.264) or WebM works.") : t("Hexcore can't show this picture."));
        continue;
      }
      await invoke("own_media_still", { id: m.id, jpeg });
      const done = { ...m, still: true };
      ready.push(done);
      set((s) => ({ items: [...s.items.filter((i) => i.id !== m.id), done] }));
    }
    return ready;
  };
  let loading: Promise<void> | null = null;
  let removedAt = 0;
  return {
    items: [],
    loaded: false,
    adding: false,
    load: () =>
      (loading ??= (async () => {
        try {
          const list = isTauri() ? await invoke<OwnMedia[]>("own_media_list") : [];
          set({ items: list.filter((m) => m.still), loaded: true });
          // Hexcore closed before these were done.
          if (!get().adding) await prepare(list.filter((m) => !m.still));
        } catch {
          set({ loaded: true });
        } finally {
          loading = null;
        }
      })()),
    add: async () => {
      if (get().adding || !isTauri()) return [];
      set({ adding: true });
      try {
        const { added, refused } = await invoke<Added>("own_media_add", { label: t("Photos and videos") });
        for (const r of refused) {
          notify.error(
            t("Could not add {name}", { name: r.name }),
            r.reason === "size" ? t("The file is larger than 1 GB.") : r.reason === "type" ? t("This is not a photo or video Hexcore can show.") : t("The file could not be copied. There may not be enough space."),
          );
        }
        return await prepare(added);
      } catch (e) {
        notify.error(t("Could not add the files"), String(e));
        return [];
      } finally {
        set({ adding: false });
      }
    },
    remove: async (id) => {
      // One click removes, and the next one moves into its place: a double click must not take that too.
      if (Date.now() - removedAt < 600) return;
      removedAt = Date.now();
      try {
        await invoke("own_media_remove", { id });
        set((s) => ({ items: s.items.filter((m) => m.id !== id) }));
      } catch (e) {
        notify.error(t("Could not remove the file"), String(e));
      }
    },
  };
});
