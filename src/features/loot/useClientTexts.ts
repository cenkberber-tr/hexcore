// The loot plugin's texts in the app's language, for clientText(). True once they are there.
import { useEffect, useState } from "react";
import { loadLootText } from "@/lib/lootNames";
import { useLang } from "@/i18n";
import { setLootText } from "./names";

export function useClientTexts(): boolean {
  const lang = useLang();
  const [loaded, setLoaded] = useState("");
  useEffect(() => {
    let alive = true;
    void loadLootText(lang).then((j) => {
      if (!alive) return;
      setLootText(j);
      setLoaded(lang);
    });
    return () => {
      alive = false;
    };
  }, [lang]);
  return loaded === lang;
}
