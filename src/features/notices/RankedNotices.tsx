// The dialog for ranked news (lib/rankedNotices), one at a time, never during a game or a champion
// select. Closing one marks it as read in the client, so it doesn't come back there either. The
// season's last two weeks are told once, in a small notification.
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { noticesWait } from "@/lib/accountNotices";
import { rankEmblemUrl } from "@/lib/assets";
import { RANKED_STEP } from "@/lib/celebrations";
import type { PreEndOfGameSequenceEvent } from "@/lib/honor";
import { isRanked } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { rankedNotices, seasonEndingIn, type RankedNotice, type RankedNotification } from "@/lib/rankedNotices";
import { rememberSeasonEnd } from "@/lib/season";
import { notify } from "@/stores/notifications";
import { useSeasonNews } from "@/stores/seasonNews";
import { localeTag, t, useLang } from "@/i18n";

const PATH = "/lol-ranked/v1/notifications";
const STEP = "/lol-pre-end-of-game/v1/currentSequenceEvent";

/** Answered since the start, so none comes back by itself. */
const useAnswered = create<{ ids: number[]; add(ids: number[]): void }>((set) => ({ ids: [], add: (ids) => set((s) => ({ ids: [...s.ids, ...ids] })) }));

/** Dev app only: one notice of each kind, sent nowhere. */
export const useRankedNoticeSample = create<{ list: RankedNotification[] | null; start(): void }>((set) => ({
  list: null,
  start: () => {
    const base = { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", division: "IV", leaguePoints: 21 };
    const id = Date.now();
    set({
      list: [
        { ...base, id, notifyReason: "LEAGUE_PROMOTED" },
        { ...base, id: id + 1, notifyReason: "LEAGUE_DEMOTED", tier: "EMERALD", division: "I", leaguePoints: 75 },
        { ...base, id: id + 2, notifyReason: "LEAGUE_DECAY_WARNING", timeUntilInactivityStatusChanges: 3 * 86_400_000 },
        { ...base, id: id + 3, changeReason: "INACTIVITY", leaguePointsDelta: -50 },
      ],
    });
  },
}));

function useSeasonEnding(quiet: boolean) {
  const { data: season } = useLcuQuery<{ seasonId?: number; seasonEnd?: number }>("/lol-seasons/v1/season/product/LOL", { retry: false });
  // "This season" in the player's numbers goes by it (lib/season).
  useEffect(() => rememberSeasonEnd(season?.seasonEnd), [season]);
  useEffect(() => {
    const id = season?.seasonId;
    if (quiet || !id || seasonEndingIn(season.seasonEnd, Date.now()) === null || useSeasonNews.getState().ending === id) return;
    useSeasonNews.getState().set({ ending: id });
    const date = new Date(season.seasonEnd!).toLocaleDateString(localeTag(), { day: "numeric", month: "long" });
    notify.info(t("The ranked season ends soon"), t("Its last day is {date}.", { date }));
  }, [season, quiet]);
}

export function RankedNotices() {
  useLang();
  const { data } = useLcuQuery<RankedNotification[]>(PATH, { retry: false, refetchOn: [PATH] });
  const sample = useRankedNoticeSample((s) => s.list);
  const answered = useAnswered((s) => s.ids);
  const { phase } = useGameflow();
  // The end screen shows its own rank change first.
  const { data: step } = useLcuQuery<PreEndOfGameSequenceEvent>(phase === "PreEndOfGame" ? STEP : null, { refetchOn: [STEP], retry: false, anew: true });
  // The client waits here until the news was read; its small boxes read themselves.
  const asked = phase === "PreEndOfGame" && step?.name === RANKED_STEP;
  const busy = (noticesWait(phase) || phase === "EndOfGame") && !asked;
  useSeasonEnding(busy);
  const open = useMemo(() => (sample ?? (busy ? [] : Array.isArray(data) ? data : [])).filter((n) => !answered.includes(n.id) && !(asked && n.displayType === "TOAST")), [sample, busy, asked, data, answered]);
  const next = rankedNotices(open)[0] ?? null;
  // The dialog keeps its text while it closes.
  const last = useRef<RankedNotice | null>(null);
  if (next) last.current = next;
  const notice = next ?? last.current;
  if (!notice) return null;

  const done = () => {
    useAnswered.getState().add(notice.ids);
    // The samples end with the last one; real news is heard again.
    if (sample && open.every((n) => notice.ids.includes(n.id))) useRankedNoticeSample.setState({ list: null });
    if (!sample) for (const id of notice.ids) void lcu.post(`${PATH}/${id}/acknowledge`).catch(() => undefined);
  };
  return (
    <Modal open={!!next} onClose={done} label={notice.title} className="w-[480px] max-w-[calc(100vw-32px)]">
      <FadeSwitch id={notice.key}>
        <div className="flex flex-col items-center px-8 pb-6 pt-5 text-center">
          {/* The emblem art is 1280×720 with a 308px crest in the middle: drawn so the crest is ~130px. */}
          <span className="relative block h-[150px] w-full overflow-hidden">
            {isRanked(notice.tier ?? "") && (
              <img src={rankEmblemUrl(notice.tier!)} alt="" draggable={false} className={`absolute left-1/2 top-1/2 h-[304px] w-[540px] max-w-none -translate-x-1/2 -translate-y-1/2 ${notice.mood === "bad" ? "opacity-70 saturate-50" : ""}`} />
            )}
          </span>
          <h3 className="lol-title mt-2 text-[20px]">{notice.title}</h3>
          <div className="lol-divider mx-auto my-4 w-40" />
          <div className="space-y-2 text-[14px] leading-[20px] text-grey-1">
            {notice.body.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </div>
      </FadeSwitch>
      <div className="flex justify-center border-t border-gold-5 bg-hex-bg px-6 py-4">
        <button type="button" className="lol-btn min-w-[130px]" onClick={done}>
          {t("OK")}
        </button>
      </div>
    </Modal>
  );
}
