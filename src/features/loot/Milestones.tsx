// Loot milestones: some chests count towards a track of rewards. As in the client, over the Open
// buttons: how many were opened, how far the next reward is, the time left, and the rewards
// themselves, claimed by a click. Resting on an Open button shows how far it would take you.
import { ArtBack } from "@/components/ArtBack";
import { useCallback, useEffect, useRef, useState } from "react";
import { GameImage, Spinner } from "@/components/ui";
import { HoverTip } from "@/components/HoverTip";
import { lcuAssetUrl } from "@/lib/assets";
import { trackState, type MilestoneReward, type MilestoneTrack, type MilestoneCounter, type TrackState } from "@/lib/lootRules";
import type { LootItem } from "@/lib/types";
import { useClock } from "@/hooks/useClock";
import { localeTag, t } from "@/i18n";
import { LOOT_ASSETS } from "./art";
import { lootApi } from "./api";
import { clientText, nameOf } from "./names";
import { useRollingCount } from "./Tray";

const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images";
const YEAR = 365 * 86_400_000;

const rewardName = (r: MilestoneReward) => {
  const name = r.lootItem ? nameOf(r.lootItem as LootItem) : t("Reward");
  return r.quantity > 1 ? `${r.quantity}× ${name}` : name;
};
const rewardArt = (r: MilestoneReward) => lcuAssetUrl(r.lootItem?.tilePath) ?? lcuAssetUrl(r.lootItem?.splashPath);

/** "3 days", "5 hours", "12 minutes": the largest unit that isn't 0. */
export function timeLeft(ms: number): string {
  const [n, unit] = ms >= 86_400_000 ? [Math.floor(ms / 86_400_000), "day"] : ms >= 3_600_000 ? [Math.floor(ms / 3_600_000), "hour"] : [Math.max(1, Math.floor(ms / 60_000)), "minute"];
  return new Intl.NumberFormat(localeTag(), { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** The round counter: opened so far (teal), and what the hovered button would add (gold). */
function Radial({ state, preview }: { state: TrackState; preview: number }) {
  const shown = useRollingCount(state.value + preview);
  const share = (n: number) => (state.goal > 0 ? Math.min(1, n / state.goal) * 100 : 0);
  const now = share(state.value);
  const then = share(state.value + preview);
  return (
    <span className="relative -mt-[17px] block h-[51px] w-[51px] shrink-0">
      <span className="absolute inset-0 rounded-full border-4 border-teal-5 bg-hex-black" />
      <span
        className="absolute inset-0 rounded-full"
        style={{ background: `conic-gradient(rgb(var(--teal-3)) 0 ${now}%, rgba(250,190,10,.8) ${now}% ${then}%, transparent ${then}%)` }}
      />
      <span className="absolute left-[7px] top-[7px] flex h-[37px] w-[37px] items-center justify-center rounded-full bg-hex-black">
        <span className={`font-display text-[17px] tabular-nums transition-colors duration-300 ${preview ? "text-[#fabe0a] [text-shadow:0_0_3px_rgba(250,190,10,.8)]" : "text-gold-soft"}`}>{shown}</span>
      </span>
      <img src={`${LOOT_ASSETS}/loot_milestones/progress-bar-border.png`} alt="" className="absolute -left-[4px] -top-[4px] h-[59px] w-[59px] max-w-none" />
    </span>
  );
}

function Step({ step, many, value, busy, onClaim }: { step: TrackState["steps"][number]; many: boolean; value: number; busy: boolean; onClaim: () => void }) {
  const main = step.rewards[0];
  const ready = step.state === "ready";
  const banner = ready ? (many ? t("Click to claim all!") : t("Click to claim!")) : step.state === "claimed" ? t("Claimed!") : t("Open {n} more", { n: step.threshold - value });
  return (
    <HoverTip
      tip={
        <div className="w-[220px]">
          <GameImage src={main ? rewardArt(main) : null} alt="" className="h-[150px] w-full bg-hex-black object-contain" />
          <div className={`mt-[8px] text-center font-display text-[13px] font-bold ${ready ? "text-[#fabe0a]" : step.state === "claimed" ? "text-[rgb(var(--cool-lit))]" : "text-[#a09b8c]"}`}>{banner}</div>
          {step.rewards.map((r, n) => (
            <div key={n} className="mt-[4px] text-center text-[12px] text-gold-1">
              {rewardName(r)}
            </div>
          ))}
        </div>
      }
    >
      <button
        type="button"
        disabled={!ready || busy}
        onClick={onClaim}
        aria-label={`${step.rewards.map(rewardName).join(", ")} · ${banner}`}
        className={`flex w-[58px] flex-col items-center gap-[5px] pt-[8px] ${ready ? "cursor-pointer" : "cursor-default"}`}
      >
        <span className={`relative h-[42px] w-[42px] border bg-hex-black transition-[border-color,opacity] duration-150 ${ready ? "border-[#fabe0a] hover:border-gold-1" : step.state === "claimed" ? "border-teal-3 opacity-60" : "border-gold-5"}`}>
          <GameImage src={main ? rewardArt(main) : null} alt="" className="h-full w-full object-contain" />
          {step.state !== "ahead" && <span className={`absolute -right-[4px] -top-[4px] h-[8px] w-[8px] rotate-45 border border-hex-black ${ready ? "bg-[#fabe0a]" : "bg-[rgb(var(--cool-lit))]"}`} />}
        </span>
        <span className={`text-[12px] tabular-nums ${step.state === "ahead" ? "text-[#a09b8c]" : "text-gold-soft"}`}>{step.threshold}</span>
      </button>
    </HoverTip>
  );
}

const Line = () => <span aria-hidden className="block h-px bg-gold-5" />;

export function MilestoneTracker({ trackId, preview, count, onClaim }: { trackId: string; preview: number; /** How many of the chest are left: a change means some were opened. */ count: number; onClaim: (trackId: string) => Promise<void> }) {
  const [data, setData] = useState<{ track: MilestoneTrack; counter: MilestoneCounter } | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const load = useCallback(async () => {
    try {
      const [track, counter] = await Promise.all([lootApi().track(trackId), lootApi().counter(trackId)]);
      if (alive.current) setData({ track, counter });
    } catch {
      if (alive.current) setData((d) => d ?? "failed");
    }
  }, [trackId]);
  useEffect(() => void load(), [load, count]);
  const now = useClock(!!data && data !== "failed" && !!data.track.endDate);

  // The place is kept while it loads, so the buttons under it don't move.
  if (data === null) return <div className="mx-auto mb-[18px] flex h-[118px] w-[520px] items-center justify-center"><Spinner size={20} /></div>;
  if (data === "failed")
    return (
      <div className="mx-auto mb-[18px] flex h-[118px] w-[520px] items-center gap-[24px] border-y border-gold-5">
        <img src={`${STATIC}/icon-shocked-poro-clear.png`} alt="" className="h-[84px] w-[84px] shrink-0" />
        <div>
          <div className="font-display text-[12px] font-bold uppercase tracking-[0.075em] text-[#be1e37]">{clientText("loot_milestones_disabled_message_header") || t("Opening disabled")}</div>
          <p className="mt-[8px] text-[13px] leading-[18px] text-[#a09b8c]">{clientText("loot_milestones_disabled_message_body") || t("The milestones can't be read right now. Try again later.")}</p>
        </div>
      </div>
    );

  const state = trackState(data.track, data.counter);
  const end = data.track.endDate ? Date.parse(data.track.endDate) : NaN;
  const left = end - now;
  const dated = Number.isFinite(end) && left < YEAR;
  const right = [state.repeats && t("Repeating"), dated && (left <= 0 ? t("Event ended") : t("Ends in {time}", { time: timeLeft(left) }))].filter(Boolean).join(" | ");
  return (
    <div className="mx-auto mb-[18px] w-[520px]">
      <div className="flex h-[26px] items-start justify-between px-[10px] text-[14px] text-gold-2">
        <span className="flex items-start">
          <Radial state={state} preview={preview} />
          <span className="ml-[12px]">{state.next !== null ? t("{n} of {goal} opened", { n: state.value, goal: state.next }) : t("{n} opened. Congrats!", { n: state.value })}</span>
        </span>
        {right && (
          <HoverTip
            tip={
              <div className="w-[230px] text-[12px] leading-[17px] text-[#a09b8c]">
                {state.repeats && (
                  <>
                    <div className="mb-[4px] font-display text-[14px] font-bold text-gold-2">{t("{n} loops completed", { n: state.loops })}</div>
                    <p>{t("This track starts over when it ends. Openings past the end still count towards the next round.")}</p>
                  </>
                )}
                {dated && <p className={state.repeats ? "mt-[6px]" : ""}>{t("Ends on {date}.", { date: new Date(end).toLocaleString(localeTag(), { dateStyle: "long", timeStyle: "short" }) })}</p>}
              </div>
            }
          >
            <span className="relative isolate border-b border-dashed border-gold-4 pl-[18px]">
              <ArtBack src={`${STATIC}/${state.repeats ? "loop-arrow" : "clock-icon"}.svg`} className="bg-[length:12px] bg-[position:left_center]" />
              {right}
            </span>
          </HoverTip>
        )}
      </div>
      <Line />
      <div className="flex justify-center gap-[6px] overflow-x-auto py-[4px]">
        {state.steps.map((s) => (
          <Step
            key={s.id}
            step={s}
            many={state.claimable > 1}
            value={state.value}
            busy={busy}
            onClaim={() => {
              setBusy(true);
              void onClaim(trackId)
                .then(load)
                .finally(() => alive.current && setBusy(false));
            }}
          />
        ))}
      </div>
      <Line />
    </div>
  );
}
