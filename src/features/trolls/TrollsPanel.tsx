// Tools › Automation › Trolls: pranks on one friend. Each can be tried first: nothing is sent then,
// and what would be shows on the right. The ones of champion select are in its Draft Assistant.
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { usePageActive } from "@/components/PageActive";
import { Collapse } from "@/components/motion";
import { Select } from "@/components/ui";
import { Card } from "@/features/panel/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { backwardsLines, FRIEND_TROLLS, inWords, tuned, TROLLS, TUNING, whereIs, type FriendTroll, type Target, type Tuning } from "@/lib/trolls";
import type { Friend } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { useTrolls } from "@/stores/trolls";
import { localeTag, t, tk } from "@/i18n";

const MADE_UP: Target = { id: "practice", puuid: "practice", summonerId: -1, name: "" };
const reachable = (f: Friend) => whereIs(f) !== "offline";

export function TrollsPanel() {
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
    <div className="flex flex-col gap-[18px]">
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
              <span key={i} className={`max-w-[88%] break-words px-2.5 py-1 text-[12px] leading-[16px] ${line.startsWith("› ") ? "self-start bg-grey-4 text-grey-1" : "self-end bg-gold-6 text-gold-1"}`}>
                {line.replace(/^› /, "")}
              </span>
            ))}
          </div>
        </Card>
      </div>
      <div className="grid grid-cols-2 items-stretch gap-4">
        <Limits title={t("Pranks on a friend")} groups={FRIEND_LIMITS} limits={limits} disabled={!!run} note={t("One friend at a time. This can't be set: a prank ends when your friend writes \"stop\".")} />
        <Limits title={t("Pranks in champion select")} groups={DRAFT_LIMITS} limits={limits} disabled={!!run} note={t("They are started in champion select: Draft Assistant, Automation.")} />
      </div>
    </div>
  );
}

const secs = (v: number, digits: number) => v.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

interface LimitGroup {
  /** The prank they belong to, and what it does. */
  label: string;
  detail: string;
  rows: { key: keyof Tuning; label: string; value: (v: number) => string }[];
}

const FRIEND_LIMITS: LimitGroup[] = [
  {
    label: tk("Messages"),
    detail: tk("For every prank that writes to your friend."),
    rows: [
      { key: "messages", label: tk("At most"), value: (v) => t("{n} messages", { n: v }) },
      { key: "messageGap", label: tk("Time between"), value: (v) => t("{s} s", { s: secs(v, 2) }) },
    ],
  },
  {
    label: TROLLS.invites.label,
    detail: tk("Your lobby closes and opens for each invite."),
    rows: [
      { key: "invites", label: tk("At most"), value: (v) => t("{n} invites", { n: v }) },
      { key: "inviteGap", label: tk("Time between"), value: (v) => t("{s} s", { s: secs(v, 1) }) },
    ],
  },
  { label: TROLLS.parrot.label, detail: tk("How long it answers what your friend writes."), rows: [{ key: "parrot", label: tk("Goes on for"), value: (v) => t("{n} min", { n: v }) }] },
];

const DRAFT_LIMITS: LimitGroup[] = [
  {
    label: TROLLS.bench.label,
    detail: TROLLS.bench.detail,
    rows: [
      { key: "danceRounds", label: tk("Rounds"), value: (v) => t("{n} rounds", { n: v }) },
      { key: "danceGap", label: tk("Time between"), value: (v) => t("{s} s", { s: secs(v, 2) }) },
    ],
  },
  { label: TROLLS.undecided.label, detail: TROLLS.undecided.detail, rows: [{ key: "hoverGap", label: tk("Changes every"), value: (v) => t("{s} s", { s: secs(v, 2) }) }] },
];

/** How far the pranks of one place go, each under its own name, within the bounds of lib/trolls.ts. */
function Limits({ title, groups, limits, disabled, note }: { title: string; groups: LimitGroup[]; limits: Tuning; disabled: boolean; note: string }) {
  const set = useTrolls((s) => s.setLimits);
  const keys = groups.flatMap((g) => g.rows.map((r) => r.key));
  const changed = keys.some((k) => limits[k] !== TUNING[k].first);
  return (
    <Card
      title={title}
      bodyClassName="flex flex-col divide-y divide-hex-line"
      actions={
        <button type="button" disabled={disabled || !changed} onClick={() => set(Object.fromEntries(keys.map((k) => [k, TUNING[k].first])))} className="text-[12px] text-grey-1 transition-[color,opacity] duration-150 hover:text-gold-1 disabled:opacity-0">
          {t("Reset")}
        </button>
      }
    >
      {groups.map((g) => (
        <section key={g.label} className="px-[16px] pb-[8px] pt-[12px]">
          <h4 className="text-[14px] leading-[18px] text-gold-1">{t(g.label)}</h4>
          <p className="mt-[2px] text-[12px] leading-[17px] text-grey-muted">{t(g.detail)}</p>
          <div className="mt-[4px]">
            {g.rows.map(({ key, label, value }) => {
              const { min, max, step } = TUNING[key];
              const v = limits[key];
              return (
                <label key={key} className="flex h-[34px] items-center gap-[14px] text-[13px] text-grey-1">
                  <span className="w-[96px] shrink-0 truncate">{t(label)}</span>
                  <input
                    type="range"
                    className="lol-range min-w-0 flex-1"
                    min={min}
                    max={max}
                    step={step}
                    value={v}
                    disabled={disabled}
                    onChange={(e) => set({ [key]: Number(e.target.value) })}
                    aria-label={`${t(g.label)}: ${t(label)}`}
                    style={{ "--fill": `${((v - min) / (max - min)) * 100}%` } as React.CSSProperties}
                  />
                  <span className="w-[62px] shrink-0 text-right text-[12px] tabular-nums text-gold-1">{value(v)}</span>
                </label>
              );
            })}
          </div>
        </section>
      ))}
      <p className="mt-auto px-[16px] py-[10px] text-[12px] leading-[17px] text-grey-faint">{note}</p>
    </Card>
  );
}
