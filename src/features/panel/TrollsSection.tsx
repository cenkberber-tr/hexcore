// Hexcore Settings › Trolls: pranks on one friend. Each can be tried first: nothing is sent then,
// and what would be shows on the right. The ones of champion select are in its Draft Assistant.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { usePageActive } from "@/components/PageActive";
import { Collapse } from "@/components/motion";
import { Select } from "@/components/ui";
import { Item, Page } from "@/features/settings/parts";
import { Card, Group } from "./ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { backwardsLines, FRIEND_TROLLS, inWords, tuned, TROLLS, TUNING, whereIs, type FriendTroll, type Target, type Tuning } from "@/lib/trolls";
import type { Friend } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { useTrolls } from "@/stores/trolls";
import { localeTag, t, tk } from "@/i18n";

const MADE_UP: Target = { id: "practice", puuid: "practice", summonerId: -1, name: "" };
const reachable = (f: Friend) => whereIs(f) !== "offline";

export function TrollsSection() {
  const { data } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { retry: false, keep: true, refetchOn: ["/lol-chat/v1/friends"] });
  const friends = useMemo(() => (Array.isArray(data) ? data : []).filter((f) => f.gameName).sort((a, b) => Number(reachable(b)) - Number(reachable(a)) || a.gameName.localeCompare(b.gameName)), [data]);
  const [puuid, setPuuid] = useSessionState<string>("trolls.friend", "");
  const [kind, setKind] = useSessionState<FriendTroll>("trolls.kind", "repeat");
  const [text, setText] = useSessionState<string>("trolls.text", "");
  const [times, setTimes] = useState(10);
  const { run, lines, start, stop } = useTrolls();
  const limits = tuned(useTrolls((s) => s.limits));
  const active = usePageActive();
  useEffect(() => {
    useTrolls.setState({ tabOpen: active });
    return () => void useTrolls.setState({ tabOpen: false });
  }, [active]);
  const friend = friends.find((f) => f.puuid === puuid);
  const target: Target | null = friend ? { id: friend.id, puuid: friend.puuid, summonerId: friend.summonerId, name: friend.gameName } : null;
  const wantsText = kind === "repeat" || kind === "words" || kind === "backwards" || kind === "countdown";
  const wantsTimes = kind === "repeat" || kind === "invites" || kind === "countdown";
  // The countdown's last message is yours.
  const most = kind === "invites" ? limits.invites : kind === "countdown" ? limits.messages - 1 : limits.messages;
  const count = Math.min(times, most);
  // The slider always runs its whole length: past your own limit it takes the limit along, or a low
  // one would leave it nowhere to go.
  const limitKey = kind === "invites" ? "invites" : "messages";
  const own = kind === "countdown" ? 1 : 0;
  const top = TUNING[limitKey].max - own;
  const setCount = (n: number) => {
    setTimes(n);
    if (n > most) useTrolls.getState().setLimits({ [limitKey]: n + own });
  };
  const empty = wantsText && !text.trim();
  const why = empty
    ? t("Write a message first.")
    : !friend
      ? t("Choose a friend.")
      : !reachable(friend)
        ? t("{name} is offline.", { name: friend.gameName })
          : null;
  const go = (practice: boolean) => void start(kind, { target: practice ? { ...MADE_UP, name: friend?.gameName ?? t("Practice") } : target!, text, times: count, practice });
  return (
    <Page>
      <div className="flex items-start gap-3 border border-loss/50 bg-loss/10 px-4 py-2.5 text-[12px] leading-[17px] text-[#f2c4c4]">
        <AlertTriangle size={16} className="mt-px shrink-0 text-loss" />
        <p>{t("Real messages and invites go to your friend. Riot can count them as spam and restrict your chat or account: you use them at your own risk. When your friend writes \"stop\" or \"enough\", the prank ends.")}</p>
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
          <div className="grid grid-cols-4 gap-2">
            {FRIEND_TROLLS.map((k) => (
              <button key={k} type="button" className="lol-card h-9 truncate px-1 text-center text-[13px] text-gold-1" data-selected={kind === k} aria-pressed={kind === k} disabled={!!run} onClick={() => setKind(k)}>
                {t(TROLLS[k].label)}
              </button>
            ))}
          </div>
          {/* Two lines kept, so nothing under it moves with the choice. */}
          <p className="min-h-[34px] text-[12px] leading-[17px] text-grey-faint">{t(TROLLS[kind].detail)}</p>
          <Collapse open={wantsText || wantsTimes}>
            <div className="flex items-center gap-3">
              <input value={text} maxLength={300} disabled={!!run || !wantsText} onChange={(e) => setText(e.target.value)} placeholder={t("Your message")} aria-label={t("Your message")} className={`lol-input h-9 min-w-0 flex-1 transition-opacity duration-150 ${wantsText ? "" : "opacity-0"}`} />
              {wantsTimes ? (
                <label className="flex shrink-0 items-center gap-2 text-[12px] text-grey-muted">
                  <input type="range" className="lol-range w-[110px]" min={2} max={top} value={count} disabled={!!run} onChange={(e) => setCount(Number(e.target.value))} aria-label={kind === "countdown" ? t("Count down from") : t("How many")} style={{ "--fill": `${((count - 2) / (top - 2)) * 100}%` } as React.CSSProperties} />
                  <span className="w-[26px] text-right tabular-nums text-gold-1">{count}</span>
                </label>
              ) : (
                <span className="w-[144px] shrink-0 text-right text-[12px] tabular-nums text-grey-muted">{t("{n} messages", { n: (kind === "backwards" ? backwardsLines(text) : inWords(text, limits.messages)).length })}</span>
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
            <span className="line-clamp-2 min-w-0 flex-1 pl-1 text-[12px] leading-[15px] tabular-nums text-grey-faint [overflow-wrap:anywhere]">{run ? (run.total ? `${run.done}/${run.total}` : "") : why}</span>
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
      <LimitsPanel limits={limits} disabled={!!run} />
      <p className="text-[12px] leading-[17px] text-grey-faint">
        {t("Bench dance and Undecided are in champion select: the Draft Assistant, under Automation. One friend at a time, {m} messages or {i} invites at most.", { m: limits.messages, i: limits.invites })}
      </p>
    </Page>
  );
}

const secs = (v: number, digits: number) => v.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

const ROWS: { key: keyof Tuning; label: string; value: (v: number) => string }[] = [
  { key: "messages", label: tk("Messages at most"), value: String },
  { key: "messageGap", label: tk("Time between messages"), value: (v) => t("{s} s", { s: secs(v, 2) }) },
  { key: "invites", label: tk("Invites at most"), value: String },
  { key: "inviteGap", label: tk("Time between invites"), value: (v) => t("{s} s", { s: secs(v, 1) }) },
  { key: "parrot", label: tk("The parrot listens for"), value: (v) => t("{n} min", { n: v }) },
  { key: "danceRounds", label: tk("Rounds of the bench dance"), value: String },
  { key: "danceGap", label: tk("Time between swaps"), value: (v) => t("{s} s", { s: secs(v, 2) }) },
  { key: "hoverGap", label: tk("Undecided changes every"), value: (v) => t("{s} s", { s: secs(v, 2) }) },
];

/** How far the pranks go, within the bounds of lib/trolls.ts. */
function LimitsPanel({ limits, disabled }: { limits: Tuning; disabled: boolean }) {
  const set = useTrolls((s) => s.setLimits);
  const changed = ROWS.some(({ key }) => limits[key] !== TUNING[key].first);
  return (
    <Item id="trollLimits" flush>
      <Group
        title={t("Limits##trolls")}
        note={t("These can't be set: a prank ends when your friend writes \"stop\", and the bench dance needs a team of friends.")}
        actions={
          <button type="button" disabled={disabled || !changed} onClick={() => set(tuned())} className="text-[12px] text-grey-1 transition-[color,opacity] duration-150 hover:text-gold-1 disabled:opacity-0">
            {t("Reset")}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-x-[32px] border border-hex-line bg-hex-panel/80 px-[16px] py-[6px]">
          {ROWS.map(({ key, label, value }) => {
            const { min, max, step } = TUNING[key];
            const v = limits[key];
            return (
              <label key={key} className="flex h-[38px] items-center gap-[12px] text-[13px] text-gold-1">
                <span className="min-w-0 flex-1 truncate">{t(label)}</span>
                <input
                  type="range"
                  className="lol-range w-[110px] shrink-0"
                  min={min}
                  max={max}
                  step={step}
                  value={v}
                  disabled={disabled}
                  onChange={(e) => set({ [key]: Number(e.target.value) })}
                  aria-label={t(label)}
                  style={{ "--fill": `${((v - min) / (max - min)) * 100}%` } as React.CSSProperties}
                />
                <span className="w-[44px] shrink-0 text-right text-[12px] tabular-nums text-grey-1">{value(v)}</span>
              </label>
            );
          })}
        </div>
      </Group>
    </Item>
  );
}
