import { useCallback, useRef, useState } from "react";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/format";
import { saveSplash } from "@/lib/savePicture";
import { notify } from "@/stores/notifications";

/** Saving a skin's picture from a button: one at a time, with a word when it is done. */
export function useSaveSplash() {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const save = useCallback(async (skinId: number, name: string, riotUrl: string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const got = await saveSplash(skinId, name, riotUrl);
      if (got) notify.success(t("Picture saved"), got === "4K" ? t("{name}, in 4K (3840×2160).", { name }) : t("{name}, in Riot's own size: this skin has no 4K version.", { name }));
    } catch (e) {
      notify.error(t("Could not save the picture"), errorMessage(e));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, []);
  return { save, saving };
}
