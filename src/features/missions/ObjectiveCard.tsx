// One mission in the Objectives window, in the client's sizes: a ring per objective with what it asks,
// AND/OR between them, and the reward on the right with everything it gives on hover. A reward that
// waits glows and is taken with a click. Hexcore's own: the time left on the card, and a gold ring
// and edge for what is almost done.
import { ArtBack } from "@/components/ArtBack";
import { useEffect, useId, useState } from "react";
import { motion } from "framer-motion";
import { Clock } from "lucide-react";
import { HoverTip } from "@/components/HoverTip";
import { EASE, useReduceMotion } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { LootClip } from "@/features/loot/clips";
import { useLookup } from "@/components/Loadout";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl, lcuAssetUrl } from "@/lib/assets";
import { formatNumber, timeLeft } from "@/lib/format";
import { isClaimable, missionName, rewardGroups, type Mission, type MissionReward } from "@/lib/missions";
import { divider, expiresSoon, hasEnd, isCounted, isDone, NEARLY, objectiveRows, parseReward, progressOf, rewardBack, subjectIcons, type ObjectiveRow, type SubjectIcon } from "@/lib/objectives";
import { formatPercent } from "@/lib/statNames";
import { localeTag, t } from "@/i18n";
import { CLAIM_FILM, OBJ_IMG, rewardIcon } from "./art";
import { RewardChoice, useClaim } from "./RewardChoice";
import { clean } from "./text";

const LINE = "h-px flex-1 from-transparent to-grey-2";

/** A ring that fills when it comes up and when progress comes in. */
function Ring({ row, done, nearly }: { row: ObjectiveRow; done: boolean; nearly: boolean }) {
  const reduce = useReduceMotion();
  const full = done || row.percent >= 100;
  const gold = useId();
  return (
    <span className={`relative m-[7px] flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full ${full ? "bg-[#181c1d]" : "bg-hex-black"}`}>
      {full ? (
        <>
          <span aria-hidden className="absolute inset-[2px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${OBJ_IMG}/objectives-card-completed-ring.png)` }} />
          <svg viewBox="0 0 150 150" className="relative h-[30px] w-[25px]" fill="none" role="img" aria-label={t("Completed")}>
            <defs>
              <linearGradient id={gold} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgb(var(--gold-1))" />
                <stop offset="100%" stopColor="rgb(var(--gold-3))" stopOpacity={0.9} />
              </linearGradient>
            </defs>
            <motion.path
              d="M12 70 l35 48 l92 -82"
              stroke={`url(#${gold})`}
              strokeWidth={20}
              pathLength={1}
              strokeDasharray={1}
              initial={reduce ? false : { strokeDashoffset: 1 }}
              animate={{ strokeDashoffset: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          </svg>
        </>
      ) : (
        <>
          <svg viewBox="0 0 57 57" className="absolute inset-[2.5px] h-[57px] w-[57px] rotate-90" fill="none" aria-hidden>
            <circle cx="28.5" cy="28.5" r="26.5" strokeWidth={4} className="stroke-grey-4" />
            {row.percent > 0 && (
              <motion.circle
                cx="28.5"
                cy="28.5"
                r="26.5"
                strokeWidth={4}
                className={`transition-[stroke] duration-300 ${nearly ? "stroke-gold-3" : "stroke-teal-3"}`}
                pathLength={1}
                strokeDasharray={1}
                initial={reduce ? false : { strokeDashoffset: 1 }}
                animate={{ strokeDashoffset: 1 - row.percent / 100 }}
                transition={reduce ? { duration: 0 } : { duration: 0.5, ease: "linear" }}
              />
            )}
          </svg>
          <span className="relative font-display text-[12px] font-bold tabular-nums leading-[16px] tracking-[0.075em] text-gold-1">{row.asPercent ? formatPercent(row.percent) : `${row.current}/${row.total}`}</span>
        </>
      )}
    </span>
  );
}

/** A champion, item or mode that counts towards the mission. */
function Subject({ icon }: { icon: SubjectIcon }) {
  const items = useLookup("items.json");
  const { data: maps } = useLcuQuery<{ gameMode: string; gameMutator?: string; assets?: Record<string, string> }[]>(icon.type === "GAME_MODE" ? "/lol-maps/v2/maps" : null, { keep: true });
  const plain = { ITEM: "item-icon-default.png", GAME_MODE: "gamemode-icon-default.png" }[icon.type] ?? "champ-icon-default.svg";
  const own =
    icon.type === "CHAMPION" ? championIconUrl(Number(icon.id)) : icon.type === "ITEM" ? lcuAssetUrl(items?.get(Number(icon.id))?.iconPath) : lcuAssetUrl(maps?.find((m) => m.gameMode + (m.gameMutator ?? "") === icon.id)?.assets?.["icon-victory"]);
  return (
    <span className={`relative block h-[34px] w-[34px] border bg-hex-black ${icon.done ? "border-gold-3" : "border-grey-2"}`}>
      <GameImage src={icon.plain || !own ? `${OBJ_IMG}/objectives-tooltip/${plain}` : own} alt="" className={`h-full w-full object-cover ${icon.done ? "" : "opacity-60"}`} />
      {icon.done && <img src={`${OBJ_IMG}/objectives-tooltip/objectives-tooltip-requirement-complete-checkmark.svg`} alt="" className="absolute -bottom-[5px] -right-[5px] h-[14px] w-[14px]" />}
    </span>
  );
}

const picture = (r: MissionReward) => lcuAssetUrl(r.iconUrl);

/** Everything a mission gives, what counts for it, and when it ends or was done. */
function RewardTip({ m, rewards }: { m: Mission; rewards: MissionReward[] }) {
  const now = Date.now();
  const fame = !!m.display?.locations?.includes("TEXT_MXP");
  const icons = subjectIcons(m);
  const pictures = rewards.filter((r) => r.iconUrl).slice(0, 2);
  const left = hasEnd(m.endTime, now) ? timeLeft(m.endTime) : null;
  const line = "border-t border-hex-line px-[15px] py-[11px]";
  return (
    <div className="w-[323px] bg-hex-black">
      {pictures.length > 0 && (
        <div className="flex h-[150px] items-center justify-center bg-cover bg-center" style={{ backgroundImage: `url(${OBJ_IMG}/flyout_background.png)` }}>
          {pictures.map((r, i) => (
            <span key={i} className="flex items-center">
              {i > 0 && <img src={`${OBJ_IMG}/vertical_divider.png`} alt="" className="mx-[12px] h-[120px]" />}
              <GameImage src={picture(r)} alt="" className="h-[96px] w-[96px] object-contain" />
            </span>
          ))}
        </div>
      )}
      <ul className={`flex flex-col gap-[7px] ${line}`}>
        {rewards.map((r, i) => (
          <li key={i} className="flex items-start gap-[6px] text-gold-1">
            <img src={rewardIcon(r.rewardType, fame)} alt="" className="mt-[-1px] h-[18px] w-[18px] shrink-0 object-contain" />
            {clean(r.description)}
          </li>
        ))}
      </ul>
      {(m.description || icons.length > 0) && (
        <div className={line}>
          {m.description && <p className="whitespace-pre-line">{clean(m.description)}</p>}
          {icons.length > 0 && (
            <div className={`flex justify-center gap-[9px] pb-[3px] ${m.description ? "mt-[10px]" : ""}`}>
              {icons.map((x, i) => (
                <Subject key={i} icon={x} />
              ))}
            </div>
          )}
        </div>
      )}
      {isDone(m) && m.completedDate ? (
        <div className={`text-center text-gold-1 ${line}`}>{t("Completed on {date}", { date: new Date(m.completedDate).toLocaleDateString(localeTag(), { dateStyle: "long" }) })}</div>
      ) : (
        left && (
          <div className={`flex items-center justify-center gap-[7px] text-gold-1 ${line}`}>
            <Clock size={14} className={expiresSoon(m.endTime, now) ? "text-gold-2" : "text-grey-1"} />
            {left}
          </div>
        )
      )}
    </div>
  );
}

function Reward({ m, hubType, busy, claimed }: { m: Mission; hubType: string; busy: boolean; claimed: boolean }) {
  const waits = isClaimable(m) && !claimed;
  const given = isDone(m) || claimed;
  const groups = rewardGroups(m);
  const rewards = groups.length > 0 ? groups.flatMap((g) => g.rewards) : m.rewards;
  const sorted = [...rewards].filter((r) => r.description || r.iconUrl).sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  const first = sorted[0];
  const back = rewardBack(m, hubType);
  const counted = isCounted(first);
  // "1.000 KXP" is the client's own wording: the number large, its unit under it.
  const amount = counted && first ? (parseReward(clean(first.description)) ?? { amount: first.quantity ?? 1, unit: "" }) : null;
  if (!first) return <div className="w-[88px] shrink-0 border-l-2 border-hex-line" />;
  return (
    <HoverTip side="left" delay={200} tip={<RewardTip m={m} rewards={sorted} />} className="relative flex w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-r-[5px] border-l-2 border-hex-line">
      {back && <img src={`${OBJ_IMG}/${back === "legends" ? "hol_reward_background.png" : "bxp_reward_background.svg"}`} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className={`absolute inset-0 bg-hex-panel transition-opacity duration-300 ${given ? "opacity-70" : "opacity-0"}`} />
      <span className={`relative flex flex-col items-center transition-opacity duration-300 ${given || busy ? "opacity-30" : ""} ${waits && amount ? "pb-[15px]" : ""}`}>
        <GameImage
          src={picture(first)}
          alt=""
          className={`h-[50px] w-[50px] object-contain ${amount ? "-mb-[25px] [-webkit-mask-image:linear-gradient(180deg,#000_35%,transparent)]" : waits ? "mb-[8px]" : ""}`}
        />
        {amount && (
          <>
            <span className="relative font-display text-[24px] font-semibold leading-[28px] tracking-[0.05em] text-gold-1 [text-shadow:0_0_10px_rgba(0,0,0,.4),-1px_-1px_0_#131f25,1px_-1px_0_#131f25,-1px_1px_0_#131f25,1px_1px_0_#131f25]">{formatNumber(amount.amount)}</span>
            <span className="relative -mt-[3px] max-w-[84px] truncate font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-grey-1 [text-shadow:0_0_2px_#000,0_0_2px_#000]">{amount.unit}</span>
          </>
        )}
      </span>
      {waits && <LootClip src={`${CLAIM_FILM}-default.webm`} loop className="pointer-events-none absolute left-1/2 top-1/2 w-[75px] -translate-x-1/2 -translate-y-1/2" />}
      {waits && (
        <span className="absolute inset-x-0 bottom-[2px] flex h-[16px] items-center justify-center bg-hex-black/75 font-display text-[10px] font-bold uppercase tracking-client text-gold-2 transition-colors duration-150 group-hover/card:text-gold-1">
          {busy ? <Spinner size={10} /> : groups.length > 1 ? t("Choose") : t("Claim")}
        </span>
      )}
      {given && <img src={`${OBJ_IMG}/mission-complete-checkmark.svg`} alt="" className="absolute h-[28px] w-[28px]" />}
      {!counted && sorted.length > 1 && (
        <span className="absolute right-[2px] top-[2px] isolate block h-[27px] w-[26px] pl-[10px] pr-[2px] pt-[5px] text-center text-[12px] font-extrabold leading-[14px] text-hex-black">
          <ArtBack src={`${OBJ_IMG}/reward-count-box.png`} />
          {sorted.length}
        </span>
      )}
    </HoverTip>
  );
}

/** `slim`: the ranked lobby's narrow card, with smaller words and a narrower reward. */
export function ObjectiveCard({ m, hubType, lit, slim = false }: { m: Mission; hubType: string; lit: boolean; slim?: boolean }) {
  const [choosing, setChoosing] = useState(false);
  const { busy, claimed, claim } = useClaim(m);
  const now = Date.now();
  const groups = rewardGroups(m);
  const waits = isClaimable(m) && !claimed && groups.length > 0;
  const done = isDone(m) || isClaimable(m);
  const rows = objectiveRows(m);
  const between = divider(m);
  const nearly = !done && progressOf(m) >= NEARLY;
  const left = !done && hasEnd(m.endTime, now) ? timeLeft(m.endTime) : null;
  const soon = expiresSoon(m.endTime, now);
  const title = [clean(m.title), m.missionType === "REPEATING" ? t("(Recurring)") : ""].filter(Boolean).join(" ");
  const back = lcuAssetUrl(m.media?.backgroundUrl);
  const take = () => (groups.length > 1 ? setChoosing(true) : void claim([groups[0]!.id]));
  // A choice made leaves with its answer.
  useEffect(() => {
    if (claimed) setChoosing(false);
  }, [claimed]);

  return (
    <div
      id={`objective-${m.id}`}
      role={waits ? "button" : undefined}
      tabIndex={waits ? 0 : undefined}
      aria-label={waits ? `${groups.length > 1 ? t("Choose your reward") : t("Claim")}: ${clean(missionName(m))}` : undefined}
      onClick={waits && !busy ? take : undefined}
      onKeyDown={(e) => {
        if (!waits || busy || e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        take();
      }}
      className={`group/card relative flex ${slim ? "min-h-[84px] [&>:last-child]:!w-[60px]" : "min-h-[78px]"} rounded-[6px] border bg-hex-raised transition-[background-color,border-color,box-shadow] duration-300 hover:bg-hex-line ${waits ? "cursor-pointer" : ""} ${
        lit ? "border-gold-3 shadow-[0_0_12px_rgb(var(--gold-3)/0.6)]" : "border-transparent"
      }`}
    >
      {back && (
        <span aria-hidden className="absolute inset-y-0 left-0 right-[88px] overflow-hidden rounded-l-[5px] [-webkit-mask-image:linear-gradient(90deg,transparent_40%,rgba(0,0,0,.6))]">
          <img src={back} alt="" className="h-full w-full object-cover" />
        </span>
      )}
      <span aria-hidden className={`absolute bottom-[6px] left-0 top-[6px] w-[3px] rounded-r-[2px] bg-gold-3 transition-opacity duration-300 ${nearly ? "" : "opacity-0"}`} />
      <div className="relative flex min-w-0 flex-1 flex-col justify-center">
        {rows.map((r, i) => (
          <div key={i}>
            {i > 0 && (
              <div className="flex items-center">
                <span className={`bg-gradient-to-r ${LINE}`} />
                {between && <span className="mx-[26px] font-display text-[12px] font-bold uppercase tracking-client text-grey-1">{between === "or" ? t("OR") : t("AND")}</span>}
                <span className={`bg-gradient-to-l ${LINE}`} />
              </div>
            )}
            <div className="flex items-center">
              <Ring row={r} done={done && (between !== "or" || rows.length === 1)} nearly={!done && r.percent >= NEARLY * 100} />
              <div className="min-w-0 flex-1 pr-[12px] text-left">
                {title && <div className={`mb-[3px] truncate ${slim ? "" : "pr-[110px]"} text-[12px] leading-[16px] tracking-[0.025em] text-gold-soft`}>{title}</div>}
                <div className={`line-clamp-2 text-gold-1 ${slim ? "text-[12px] leading-[20px]" : "text-[14px] leading-[20px] tracking-[0.025em]"}`} title={r.description.length > 130 ? clean(r.description) : undefined}>
                  {clean(r.description || (title ? "" : missionName(m)))}
                </div>
              </div>
            </div>
          </div>
        ))}
        {(left || (m.isNew && !isDone(m))) && (
          <span className={`absolute right-[7px] top-[5px] flex h-[13px] items-center gap-[5px] text-[11px] tabular-nums [text-shadow:0_0_3px_#000,0_1px_2px_#000] ${soon ? "text-gold-2" : back ? "text-gold-soft" : "text-grey-faint"}`}>
            {left && soon && <Clock size={11} aria-label={t("Expiring soon")} />}
            {left}
            {m.isNew && <span className="ml-[2px] h-[8px] w-[8px] rounded-full bg-gold-3 shadow-[0_0_4px_1px_rgb(var(--gold-3))]" role="img" aria-label={t("New")} />}
          </span>
        )}
      </div>
      <Reward m={m} hubType={hubType} busy={busy} claimed={claimed} />
      <RewardChoice m={m} open={choosing} busy={busy} onClose={() => setChoosing(false)} onChoose={(ids) => void claim(ids)} />
    </div>
  );
}
