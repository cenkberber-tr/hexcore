// Saves a skin's splash to a file: Nerfplz's 4K version when there is one (the same single picture
// the card's HD button shows), else Riot's own, as it is and never enlarged.
import { invoke } from "@tauri-apps/api/core";
import { t } from "@/i18n";
import { findHdSplash } from "./hdSplash";

/** A name Windows takes: "PROJECT: Ashe" has a colon, "K/DA" a slash. */
export const fileName = (s: string) =>
  s
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "") || "Hexcore";

/** What was saved, or null when the player closed the window. Throws when it couldn't be. */
export async function saveSplash(skinId: number, name: string, riotUrl: string): Promise<"4K" | "riot" | null> {
  const hd = await findHdSplash(skinId).catch(() => null);
  const done = await invoke<boolean>("picture_save", { url: hd ?? riotUrl, label: t("Picture"), name: fileName(hd ? `${name} 4K` : name) });
  return done ? (hd ? "4K" : "riot") : null;
}
