// Applying profile changes to the client. Every endpoint here was tested on a live client (patch 16.23).
import { lcu, LcuError } from "./lcu";
import { errorMessage } from "./format";
import type { ProfileSnapshot } from "@/stores/profileHistory";
import { t, tk } from "@/i18n";
import { useProfileKeep } from "@/stores/profileKeep";

const FIELD_LABELS: Record<string, string> = {
  icon: tk("icon"),
  "icon-chat": tk("icon (chat and friends list only)"),
  background: tk("background"),
  status: tk("status"),
};

/** "icon, background" in the current language. */
export const describeFields = (fields: string[]) => fields.map((f) => (FIELD_LABELS[f] ? t(FIELD_LABELS[f]!) : f)).join(", ");

export class PartialApplyError extends Error {
  constructor(
    public readonly applied: string[],
    cause: unknown,
  ) {
    super(applied.length ? t("Applied {fields}, then failed: {error}", { fields: describeFields(applied), error: errorMessage(cause) }) : errorMessage(cause));
    this.name = "PartialApplyError";
  }
}

/**
 * Set the summoner icon. Riot only allows owned icons on the real profile
 * (403 otherwise); in that case the icon is set on the chat presence, which is
 * what friends see in chat, the friends list and hover cards.
 * Returns "icon" or "icon-chat".
 */
export async function applyIcon(iconId: number): Promise<"icon" | "icon-chat"> {
  try {
    await lcu.put("/lol-summoner/v1/current-summoner/icon", { profileIconId: iconId });
    // Also sync chat presence so any previous unowned chat-only icon override is replaced right away.
    await lcu.put("/lol-chat/v1/me", { icon: iconId }).catch(() => undefined);
    // A real icon replaces any chat-only icon we were keeping.
    useProfileKeep.getState().set({ chatIconId: null });
    return "icon";
  } catch (e) {
    if (e instanceof LcuError && e.status === 403) {
      await lcu.put("/lol-chat/v1/me", { icon: iconId });
      useProfileKeep.getState().set({ chatIconId: iconId });
      return "icon-chat";
    }
    throw e;
  }
}

/**
 * Apply only the fields of `target` that differ from `current`, in order.
 * `target` fields left undefined are not touched. Returns what was applied.
 * Backgrounds accept any skin, owned or not (verified).
 */
export async function applyProfile(current: ProfileSnapshot, target: Partial<ProfileSnapshot>): Promise<string[]> {
  const applied: string[] = [];
  try {
    if (target.iconId !== undefined && target.iconId !== current.iconId) {
      applied.push(await applyIcon(target.iconId));
    }
    if (target.backgroundSkinId !== undefined && target.backgroundSkinId !== current.backgroundSkinId) {
      await lcu.post("/lol-summoner/v1/current-summoner/summoner-profile", { key: "backgroundSkinId", value: target.backgroundSkinId });
      // A background chosen by hand stays.
      useProfileKeep.getState().set({ mostPlayedBackground: false });
      applied.push("background");
    }
    const chat: Record<string, string> = {};
    if (target.statusMessage !== undefined && target.statusMessage !== current.statusMessage) chat.statusMessage = target.statusMessage;
    if (target.availability !== undefined && target.availability !== current.availability) chat.availability = target.availability;
    if (Object.keys(chat).length) {
      await lcu.put("/lol-chat/v1/me", chat);
      applied.push("status");
    }
  } catch (e) {
    throw new PartialApplyError(applied, e);
  }
  return applied;
}
