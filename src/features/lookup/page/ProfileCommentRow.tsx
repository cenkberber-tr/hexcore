// The short comment on top of Profile Analysis (rules in lib/profileComment.ts).
import { useMemo } from "react";
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { FadeSwitch } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { formatDecimal } from "@/lib/format";
import { formatPercent } from "@/lib/statNames";
import { COMMENT_MIN_GAMES, profileComment, type Remark } from "@/lib/profileComment";
import type { MatchGame } from "@/lib/types";
import { t } from "@/i18n";

function Part({ label, tone, icon: Icon, children }: { label: string; tone: string; icon: LucideIcon; children: string }) {
  return (
    <div className="min-w-0 px-5 first:pl-0 last:pr-0">
      <div className="flex items-center gap-1.5 text-[11px] text-grey-faint">
        <Icon size={13} className={tone} /> {label}
      </div>
      <p className="mt-1 text-[13px] leading-[18px] text-gold-1">{children}</p>
    </div>
  );
}

export function ProfileCommentRow({ games, loading }: { games: MatchGame[]; loading: boolean }) {
  const champs = useChampions();
  const c = useMemo(() => profileComment(games), [games]);
  const say = (r: Remark) => {
    const written = (v?: number) => (v === undefined ? "" : r.as === "decimal" ? formatDecimal(v, 1) : formatPercent(Math.round(v)));
    const name = r.championId ? (champs?.get(r.championId)?.name ?? "") : r.role ? t(r.role) : "";
    return t(r.text, { name, n: r.n ?? 0, value: written(r.value), other: written(r.other) });
  };
  const good = c.trend && ["up", "win-streak"].includes(c.trend.id);
  const bad = c.trend && ["down", "loss-streak"].includes(c.trend.id);
  return (
    // One height for every answer, so nothing below moves as games come in.
    <div className="lol-panel min-h-[86px] px-4 py-3">
      {!c.trend ? (
        <FadeSwitch id={loading ? "wait" : "few"}>
          <p className="pt-3 text-[13px] text-grey-faint">
            {loading ? t("Reading the matches…") : t("Not enough games for a comment yet: {n} of the {min} it takes.", { n: c.games, min: COMMENT_MIN_GAMES })}
          </p>
        </FadeSwitch>
      ) : (
        <FadeSwitch id="said" className="grid grid-cols-3 divide-x divide-hex-line">
          <Part label={t("Strong side")} tone="text-win" icon={TrendingUp}>
            {c.strong ? say(c.strong) : t("Nothing stands out yet.")}
          </Part>
          <Part label={t("Weak side")} tone="text-loss" icon={TrendingDown}>
            {c.weak ? say(c.weak) : t("No clear weak side.")}
          </Part>
          <Part label={t("Lately")} tone={good ? "text-win" : bad ? "text-loss" : "text-grey-faint"} icon={good ? TrendingUp : bad ? TrendingDown : Minus}>
            {say(c.trend)}
          </Part>
        </FadeSwitch>
      )}
    </div>
  );
}
