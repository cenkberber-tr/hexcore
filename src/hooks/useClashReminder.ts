// Says when your Clash team can lock in: a quarter of an hour before, and as it opens. The Engine in
// Hexcore's own window watches the clock (it runs while the UI is in the client, too); what it says
// goes out as an event to every UI, and to Windows while Hexcore isn't in front.
import { useEffect, useRef } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { useClash } from "@/features/clash/data";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lockInNews, type TournamentSummary } from "@/lib/clash";
import { tournamentName } from "@/lib/clashArt";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { desktopNotify } from "./useFriendAlertWatcher";
import { t } from "@/i18n";

const NEWS = "hexcore://clash-lock-in";
const SUMMARY = "/lol-clash/v1/tournament-summary";
interface News { title: string; detail: string }

/** Whether the account is in a Clash team at all: without one nothing else is asked for. */
export function useClashTeam(): boolean {
  const on = useSettings((s) => s.notifyOnClash);
  const { data } = useLcuQuery<TournamentSummary[]>(on ? SUMMARY : null, { retry: false, refetchOn: [SUMMARY] });
  return on && Array.isArray(data) && data.some((s) => !!s.rosterId && s.rosterId !== "-1" && s.state !== "RESULTS");
}

/** Mounted only while there is a team. */
export function useClashReminderEngine() {
  const { tournament, roster, me, sample } = useClash();
  const now = useRef({ tournament, roster, me });
  now.current = { tournament, roster, me };
  const said = useRef(new Set<string>());
  useEffect(() => {
    if (sample) return;
    const beat = () => {
      const { tournament: x, roster: r, me: id } = now.current;
      const news = x && r && lockInNews(r, x, id, Date.now());
      if (!news || said.current.has(news.key)) return;
      said.current.add(news.key);
      const what: News = {
        title: news.kind === "soon" ? t("Clash: lock in opens in {n} min", { n: news.minutes }) : t("Clash: lock in is open"),
        detail: `${tournamentName(x.nameLocKey)}${r.name ? ` · ${r.name}` : ""}`,
      };
      void emit(NEWS, what).catch(() => undefined);
      if (!document.hasFocus()) desktopNotify(what.title, what.detail);
    };
    // From a worker: a hidden window's own timers slow down.
    const worker = new Worker(new URL("./tick.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = beat;
    return () => worker.terminate();
  }, [sample]);
}

/** In every UI: shows what the engine says. */
export function useClashReminders() {
  useEffect(() => {
    if (!isTauri()) return;
    const off = listen<News>(NEWS, ({ payload }) => notify.info(payload.title, payload.detail));
    return () => void off.then((f) => f());
  }, []);
}
