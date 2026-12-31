// The short comment on top of Profile Analysis (rules in lib/profileComment.ts).
import { useMemo } from "react";
import { Clock, Crown, Minus, RotateCcw, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { FadeSwitch } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { formatDecimal } from "@/lib/format";
import { formatPercent } from "@/lib/statNames";
import { COMMENT_MIN_GAMES, profileComment, type Remark } from "@/lib/profileComment";
import type { MatchGame } from "@/lib/types";
import { t } from "@/i18n";

function Part({ label, tone, icon: Icon, championId, children }: { label: string; tone: string; icon: LucideIcon; championId?: number; children: string }) {
  return (
    <div className="flex min-h-[84px] min-w-0 items-start gap-3 bg-hex-panel px-4 py-3">
      <span className={`mt-[1px] flex h-[30px] w-[30px] shrink-0 items-center justify-center ${championId ? "" : "border border-hex-line2 bg-hex-black/50"} ${tone}`}>{championId ? <ChampionIcon id={championId} size={30} /> : <Icon size={15} />}</span>
      <div className="min-w-0">
        <div className="text-[11px] leading-[14px] text-grey-faint">{label}</div>
        <p className="mt-[3px] text-[12.5px] leading-[17px] text-gold-1">{children}</p>
      </div>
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
    <div className="lol-panel min-h-[168px]">
      {!c.trend ? (
        <FadeSwitch id={loading ? "wait" : "few"}>
          <p className="px-4 pt-[72px] text-center text-[13px] text-grey-faint">
            {loading ? t("Reading the matches…") : t("Not enough games for a comment yet: {n} of the {min} it takes.", { n: c.games, min: COMMENT_MIN_GAMES })}
          </p>
        </FadeSwitch>
      ) : (
        // Lines between the cells: the grid's own colour shows through the gaps.
        <FadeSwitch id="said" className="grid grid-cols-3 gap-px bg-hex-line">
          <Part label={t("Strong side")} tone="text-win" icon={TrendingUp}>
            {c.strong ? say(c.strong) : t("Nothing stands out yet.")}
          </Part>
          <Part label={t("Weak side")} tone="text-loss" icon={TrendingDown}>
            {c.weak ? say(c.weak) : t("No clear weak side.")}
          </Part>
          <Part label={t("Lately")} tone={good ? "text-win" : bad ? "text-loss" : "text-grey-faint"} icon={good ? TrendingUp : bad ? TrendingDown : Minus}>
            {say(c.trend)}
          </Part>
          <Part label={c.strong?.id === "champion" ? t("Another strong champion") : t("Strongest champion")} tone="text-gold-2" icon={Crown} championId={c.champion?.championId}>
            {c.champion ? say(c.champion) : t("No champion stands out yet.")}
          </Part>
          <Part label={t("After a loss")} tone={c.afterLoss?.id === "tilt" ? "text-loss" : c.afterLoss ? "text-win" : "text-grey-faint"} icon={RotateCcw}>
            {c.afterLoss ? say(c.afterLoss) : t("Too few games in a row to say.")}
          </Part>
          <Part label={t("Best time")} tone="text-gold-2" icon={Clock}>
            {c.time ? say(c.time) : t("About the same at every hour.")}
          </Part>
        </FadeSwitch>
      )}
    </div>
  );
}
