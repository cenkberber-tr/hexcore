// CommunityDragon's pictures, films and fonts come through Hexcore, which keeps them in its data folder
// (src-tauri/src/art.rs): public/art-keeper.js sends them there. Where the browser has no service
// workers, everything is asked for directly.
import { invoke } from "@tauri-apps/api/core";

export function keepArt() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/art-keeper.js").catch(() => undefined);
}

/** How much is kept, in bytes. */
export const artSize = () => invoke<number>("art_size").catch(() => 0);
/** Settings › Stored game data. */
export const clearArt = () => invoke("art_clear").catch(() => undefined);
