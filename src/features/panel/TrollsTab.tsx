// Hexcore Panel › Admin › Trolls: pranks on one friend. Each can be tried first: nothing is sent then,
// and what would be shows on the right. The ones of champion select are in its tools drawer.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { usePageActive } from "@/components/PageActive";
import { Collapse } from "@/components/motion";
import { Select } from "@/components/ui";
import { Page } from "@/features/settings/parts";
import { Card } from "./ui";
import { useClock } from "@/hooks/useClock";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { penaltyClock } from "@/lib/lobbyRules";
import { FRIEND_TROLLS, inWords, LIMITS, restLeft, TROLLS, type FriendTroll, type Target } from "@/lib/trolls";
import type { Friend } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { useTrolls } from "@/stores/trolls";
import { t } from "@/i18n";

const MADE_UP: Target = { id: "practice", puuid: "practice", summonerId: -1, name: "" };
const reachable = (f: Friend) => f.availability !== "offline" && f.availability !== "mobile";

export function TrollsTab() {
  const { data } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { retry: false, keep: true, refetchOn: ["/lol-chat/v1/friends"] });
  const friends = useMemo(() => (Array.isArray(data) ? data : []).filter((f) => f.gameName).sort((a, b) => Number(reachable(b)) - Number(reachable(a)) || a.gameName.localeCompare(b.gameName)), [data]);
  const [puuid, setPuuid] = useSessionState<string>("trolls.friend", "");
  const [kind, setKind] = useSessionState<FriendTroll>("trolls.kind", "repeat");
  const [text, setText] = useSessionState<string>("trolls.text", "");
  const [times, setTimes] = useState(10);
  const { run, lines, last, start, stop } = useTrolls();
  const now = useClock(true);
  const active = usePageActive();
  useEffect(() => {
    useTrolls.setState({ tabOpen: active });
    return () => void useTrolls.setState({ tabOpen: false });
  }, [active]);
  const friend = friends.find((f) => f.puuid === puuid);
  const target: Target | null = friend ? { id: friend.id, puuid: friend.puuid, summonerId: friend.summonerId, name: friend.gameName } : null;
  const rest = friend ? restLeft(last[friend.puuid], now) : 0;
  const wantsText = kind === "repeat" || kind === "words";
  const wantsTimes = kind === "repeat" || kind === "invites";
  const most = kind === "invites" ? LIMITS.invites : LIMITS.messages;
  const count = Math.min(times, most);
  const empty = wantsText && !text.trim();
  const why = empty
    ? t("Write a message first.")
    : !friend
      ? t("Choose a friend.")
      : !reachable(friend)
        ? t("{name} is offline.", { name: friend.gameName })
        : rest > 0
          ? t("{name} can rest for {time}.", { name: friend.gameName, time: penaltyClock(rest / 1000) })
          : null;
  const go = (practice: boolean) => void start(kind, { target: practice ? { ...MADE_UP, name: friend?.gameName ?? t("Practice") } : target!, text, times: count, practice });
  return (
    <Page>
      <div className="flex items-start gap-3 border border-loss/50 bg-loss/10 px-4 py-2.5 text-[12px] leading-[17px] text-[#f2c4c4]">
        <AlertTriangle size={16} className="mt-px shrink-0 text-loss" />
        <p>{t("Real messages and invites go to your friend. Riot can count them as spam and restrict your chat or account: you use them at your own risk. A prank ends by itself when your friend writes \"stop\" or \"enough\".")}</p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_260px] items-stretch gap-4">
        <Card title={t("Prank a friend")} bodyClassName="flex flex-col gap-3 p-4">
          <Select
            aria-label={t("Friend")}
            placeholder={friends.length ? t("Choose a friend") : t("No friends in the list")}
            disabled={!!run || friends.length === 0}
            value={friend ? puuid : ""}
            onChange={setPuuid}
            options={friends.map((f) => ({ value: f.puuid, label: `${f.gameName} #${f.gameTag}`, disabled: !reachable(f) }))}
          />
          <div className="grid grid-cols-2 gap-2">
            {FRIEND_TROLLS.map((k) => (
              <button key={k} type="button" className="lol-card px-3 py-2 text-left" data-selected={kind === k} aria-pressed={kind === k} disabled={!!run} onClick={() => setKind(k)}>
                <span className="block text-[13px] text-gold-1">{t(TROLLS[k].label)}</span>
                <span className="block text-[12px] leading-[16px] text-grey-faint">{t(TROLLS[k].detail)}</span>
              </button>
            ))}
          </div>
          <Collapse open={wantsText || wantsTimes}>
            <div className="flex items-center gap-3">
              <input value={text} maxLength={300} disabled={!!run || !wantsText} onChange={(e) => setText(e.target.value)} placeholder={t("Your message")} aria-label={t("Your message")} className={`lol-input h-9 min-w-0 flex-1 transition-opacity duration-150 ${wantsText ? "" : "opacity-0"}`} />
              {wantsTimes ? (
                <label className="flex shrink-0 items-center gap-2 text-[12px] text-grey-muted">
                  <input type="range" className="lol-range w-[110px]" min={2} max={most} value={count} disabled={!!run} onChange={(e) => setTimes(Number(e.target.value))} aria-label={t("How many")} style={{ "--fill": `${((count - 2) / (most - 2)) * 100}%` } as React.CSSProperties} />
                  <span className="w-[26px] text-right tabular-nums text-gold-1">{count}</span>
                </label>
              ) : (
                <span className="w-[144px] shrink-0 text-right text-[12px] tabular-nums text-grey-muted">{t("{n} messages", { n: inWords(text).length })}</span>
              )}
            </div>
          </Collapse>
          <div className="flex h-9 items-center gap-2">
            {run ? (
              <button type="button" className="lol-btn w-[132px]" onClick={stop}>
                {t("Stop")}
              </button>
            ) : (
              <button type="button" className="lol-btn w-[132px]" disabled={!!why} onClick={() => go(false)}>
                {t("Start")}
              </button>
            )}
            <button type="button" className="lol-btn-ghost h-9 !py-0" disabled={!!run || empty} onClick={() => go(true)}>
              {t("Try it first")}
            </button>
            <span className="min-w-0 flex-1 truncate pl-1 text-[12px] tabular-nums text-grey-faint">{run ? (run.total ? `${run.done}/${run.total}` : "") : why}</span>
          </div>
        </Card>
        <Card title={t("What it sends")} bodyClassName="relative">
          <div className="absolute inset-0 flex flex-col gap-1.5 overflow-y-auto p-3 [scrollbar-gutter:stable]">
            {lines.length === 0 && <p className="m-auto max-w-[190px] text-center text-[12px] leading-[17px] text-grey-faint">{t("Try it first: the messages show here and go to nobody.")}</p>}
            {lines.map((line, i) => (
              <span key={i} className={`max-w-[88%] break-words px-2.5 py-1 text-[12px] leading-[16px] ${line.startsWith("› ") ? "self-start bg-[#1e2328] text-grey-1" : "self-end bg-gold-6 text-gold-1"}`}>
                {line.replace(/^› /, "")}
              </span>
            ))}
          </div>
        </Card>
      </div>
      <p className="text-[12px] leading-[17px] text-grey-faint">
        {t("Bench dance and Undecided are in champion select: Hexcore's tools on the right, under Automation. One friend at a time, {m} messages or {i} invites at most, then two minutes of rest for that friend.", { m: LIMITS.messages, i: LIMITS.invites })}
      </p>
    </Page>
  );
}
