import { useEffect, useState } from "react";
import { errorMessage } from "@/lib/format";
import { getChampions, resolveContext, type DDChampion, type DDContext } from "@/lib/ddragon";
import type { ClientBuild } from "@/lib/types";
import { useLcuQuery } from "./useLcuQuery";
import { useConnection } from "@/stores/connection";
import { useLang } from "@/i18n";

/**
 * Data Dragon context + champion list. Patch follows the connected client
 * (latest otherwise); champion text follows the app language.
 */
export function useDDragonChampions() {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: build, error: buildError } = useLcuQuery<ClientBuild>("/system/v1/builds");
  const locale = useLang() === "tr" ? "tr_TR" : "en_US";
  const [ctx, setCtx] = useState<DDContext | null>(null);
  const [champions, setChampions] = useState<DDChampion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // When connected, wait for the client build so we load the right patch once.
  const ready = !connected || build !== undefined || !!buildError;

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setError(null);
    resolveContext(build?.version, locale)
      .then(async (c) => {
        const list = await getChampions(c);
        if (!alive) return;
        setCtx(c);
        setChampions(list);
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [ready, build?.version, locale]);

  return { ctx, champions, error };
}
