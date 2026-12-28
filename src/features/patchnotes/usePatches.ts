// The patch notes list and articles, and opening what a change card is about: shared by Patch
// Notes and Patch Summary.
import { useCallback, useEffect, useMemo, useState } from "react";
import { openItemInCatalog } from "@/components/Loadout";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { errorMessage } from "@/lib/format";
import { loadItems } from "@/lib/items";
import { openChampion } from "@/lib/links";
import { entityKey, getPatch, listPatches, type PatchDoc, type PatchEntry } from "@/lib/patchNotes";
import { localeTag, useLang } from "@/i18n";

export const fmtDate = (d: string) => (d ? new Date(d).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) : "");

export function usePatchList() {
  const lang = useLang();
  const [state, setState] = useState<{ list: PatchEntry[] | null; error: string | null }>({ list: null, error: null });
  useEffect(() => {
    let alive = true;
    setState({ list: null, error: null });
    listPatches(lang)
      .then((list) => alive && setState({ list, error: null }))
      .catch((e) => alive && setState({ list: null, error: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [lang]);
  return state;
}

export function usePatchDoc(path: string | null) {
  const [state, setState] = useState<{ path: string | null; doc: PatchDoc | null; error: string | null }>({ path: null, doc: null, error: null });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    setState({ path, doc: null, error: null });
    getPatch(path)
      .then((doc) => alive && setState({ path, doc, error: null }))
      .catch((e) => alive && setState({ path, doc: null, error: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [path]);
  return state.path === path ? state : { path, doc: null, error: null };
}

/** Change card titles to champion and item ids, matched by name as the notes write them. */
export function useEntityIds() {
  const { ctx, champions, error } = useDDragonChampions();
  const [items, setItems] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    if (!ctx) return;
    let alive = true;
    void loadItems(ctx.version, ctx.locale)
      .then((data) => {
        if (!alive) return;
        const m = new Map<string, string>();
        for (const [id, it] of Object.entries(data)) if (it.name && !m.has(entityKey(it.name))) m.set(entityKey(it.name), id);
        setItems(m);
      })
      // Without the item list the champions still match.
      .catch(() => alive && setItems(new Map()));
    return () => {
      alive = false;
    };
  }, [ctx]);
  const champs = useMemo(() => new Map((champions ?? []).map((c) => [entityKey(c.name), Number(c.key)])), [champions]);
  return { champs, items, error };
}

/**
 * A change card's title (a champion or an item) to the page that shows it: the champion's card or the
 * item's entry in Item Info.
 */
export function useEntityOpeners(): (title: string) => (() => void) | undefined {
  const { champs, items } = useEntityIds();
  return useCallback(
    (title: string) => {
      const k = entityKey(title);
      const champ = champs.get(k);
      if (champ) return () => openChampion(champ);
      const item = items?.get(k);
      if (item) return () => openItemInCatalog(Number(item));
      return undefined;
    },
    [champs, items],
  );
}
