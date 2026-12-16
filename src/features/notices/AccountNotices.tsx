// The dialog for Riot's notices about the account (lib/accountNotices says which there are and what
// they read). One at a time, over any page, never during a champion select or a game.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { CLIENT_HOST, toClient } from "@/host/clientHost";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accountNotices, noticesWait, type AccountNotice, type NoticeSources } from "@/lib/accountNotices";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { t, useLang } from "@/i18n";

const BEHAVIOR = "/lol-player-behavior";
const LEAVER = "/lol-leaver-buster/v1/notifications";
const REMEDY = "/lol-remedy/v1";
const CONFIG = "/lol-client-config/v3/client-config/lol.client_settings";

/** One resource; most answer 404 while there is nothing to tell. */
function useNotice<T>(path: string): T | undefined {
  return useLcuQuery<T>(path, { retry: false, refetchOn: [path] }).data;
}

function useSources(): NoticeSources {
  useEffect(() => {
    if (isTauri()) void subscribe([LEAVER, BEHAVIOR, REMEDY]).catch(() => undefined);
  }, []);
  const leaver = useNotice<NoticeSources["leaver"]>(LEAVER);
  const feedback = useNotice<NoticeSources["feedback"]>(`${BEHAVIOR}/v1/reporter-feedback`);
  const feedbackTexts = useNotice<NoticeSources["feedbackTexts"]>(`${BEHAVIOR}/v2/reporter-feedback`);
  const remedies = useNotice<NoticeSources["remedies"]>(`${REMEDY}/remedy-notifications`);
  const hostage = useNotice<NoticeSources["hostage"]>(`${REMEDY}/hostage-detected`);
  const chatRestriction = useNotice<NoticeSources["chatRestriction"]>(`${BEHAVIOR}/v1/chat-restriction`);
  const tell = useNotice<boolean>(`${CONFIG}.player_behavior.display_login_text_chat_restrictions`);
  const penaltyCard = useNotice<NoticeSources["penaltyCard"]>(`${BEHAVIOR}/v2/reform-card`);
  const penaltyCards = useNotice<NoticeSources["penaltyCards"]>(`${BEHAVIOR}/v3/reform-cards`);
  const warnings = useNotice<NoticeSources["warnings"]>(`${BEHAVIOR}/v1/credibility-behavior-warnings`);
  const ban = useNotice<NoticeSources["ban"]>(`${BEHAVIOR}/v1/ban`);
  const pact = useNotice<NoticeSources["pact"]>(`${BEHAVIOR}/v1/code-of-conduct-notification`);
  return useMemo(
    () => ({ leaver, feedback, feedbackTexts, remedies, hostage, chatRestriction, tellChatRestriction: tell ?? true, penaltyCard, penaltyCards, warnings, ban, pact }),
    [leaver, feedback, feedbackTexts, remedies, hostage, chatRestriction, tell, penaltyCard, penaltyCards, warnings, ban, pact],
  );
}

/** Notices answered or put off since the start, so none comes back by itself. */
const useAnswered = create<{ keys: string[]; add(key: string): void }>((set) => ({ keys: [], add: (key) => set((s) => ({ keys: [...s.keys, key] })) }));

/** Dev app only: one notice of every kind, sent nowhere. */
export const useNoticeSample = create<{ sources: NoticeSources | null; start(): void; stop(): void }>((set) => ({
  sources: null,
  start: () => {
    const id = Date.now();
    const leaver = ["TaintedWarning", "OnLockoutWarning", "PreLockoutWarning", "PunishmentIncurred", "RankedRestrictedGames"].map((type, i) => ({ id: id + i, type, punishedGamesRemaining: 5, queueLockoutTimerExpiryUtcMillisDiff: 5_400_000 }));
    const message = JSON.stringify({ didReportOffender: true, transgressionType: "AWAY_FROM_KEYBOARD", remedyRewards: [{ remedyRewardType: "LP_CONSOLATION", rewardAmount: 12 }] });
    set({ sources: { penaltyCards: { [id]: { isUnread: true } }, leaver, remedies: [{ mailId: String(id), message }], feedback: [{ id, type: "tribunal.reporter.feedback" }] } });
  },
  stop: () => set({ sources: null }),
}));

/** The name of the player a notice is about, unless Riot hides it. */
function usePlayerName(puuid: string | undefined): string {
  const hidden = useNotice<boolean>(`${CONFIG}.remedy.obfuscated_player_name`);
  const { data } = useLcuQuery<{ gameName?: string; tagLine?: string }>(puuid && hidden === false ? `/lol-summoner/v2/summoners/puuid/${puuid}` : null, { retry: false });
  return data?.gameName ? `${data.gameName} #${data.tagLine}` : t("A player");
}

export function AccountNotices() {
  useLang();
  const live = useSources();
  const sample = useNoticeSample((s) => (import.meta.env.DEV ? s.sources : null));
  const { phase } = useGameflow();
  const answered = useAnswered((s) => s.keys);
  const waiting = sample ? accountNotices(sample) : noticesWait(phase) ? [] : accountNotices(live);
  const next = waiting.find((n) => !answered.includes(n.key)) ?? null;
  // The dialog keeps its text while it closes.
  const last = useRef<AccountNotice | null>(null);
  if (next) last.current = next;
  const notice = next ?? last.current;
  const done = (n: AccountNotice) => useAnswered.getState().add(n.key);

  if (!notice) return null;
  return (
    <Modal open={!!next} onClose={() => undefined} dismissible={false} label={notice.title} className="w-[520px] max-w-[calc(100vw-32px)]">
      <FadeSwitch id={notice.key}>
        <Notice notice={notice} live={!sample} onDone={() => done(notice)} />
      </FadeSwitch>
    </Modal>
  );
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.toLocaleLowerCase();

function Notice({ notice, live, onDone }: { notice: AccountNotice; live: boolean; onDone: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const name = usePlayerName(notice.about);
  const ready = !notice.agree || same(typed, notice.agree);

  async function accept() {
    if (!ready || busy) return;
    if (live && notice.ack) {
      setBusy(true);
      try {
        await lcu[notice.ack.method](notice.ack.path);
      } catch (e) {
        // Closed all the same: the client brings it back at the next sign-in.
        notify.error(t("The client couldn't mark the notice as read"), errorMessage(e));
      }
    }
    onDone();
  }
  function showClient() {
    onDone();
    if (!live) return;
    if (CLIENT_HOST) toClient("hide");
    else void lcu.post("/riotclient/ux-show").catch((e) => notify.error(t("Could not open the client"), errorMessage(e)));
  }

  return (
    <>
      <div className="px-8 pb-6 pt-6 text-center">
        <h3 className="lol-title text-[18px]">{notice.title}</h3>
        <div className="lol-divider mx-auto my-4 w-40" />
        <div className="space-y-3 text-[14px] leading-[20px] text-[#a09b8c]">
          {notice.body.map((p) => (
            <p key={p}>{p.replace("{name}", name)}</p>
          ))}
        </div>
        {notice.agree && (
          <label className="mt-5 block text-[13px] text-grey-1">
            {t("Type {text} to continue.", { text: `"${notice.agree}"` })}
            <input className="lol-input mx-auto mt-2 block w-[240px] text-center" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void accept()} autoFocus spellCheck={false} />
          </label>
        )}
      </div>
      <div className="flex justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-4">
        {notice.inClient ? (
          <>
            <button type="button" className="lol-btn-ghost" onClick={onDone}>
              {t("Later")}
            </button>
            <button type="button" className="lol-btn" onClick={showClient}>
              {t("Show in the client")}
            </button>
          </>
        ) : (
          <button type="button" className="lol-btn min-w-[130px]" onClick={() => void accept()} disabled={!ready || busy}>
            {busy ? <Spinner size={14} /> : t("OK")}
          </button>
        )}
      </div>
    </>
  );
}
