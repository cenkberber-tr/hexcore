// The client's Behavior Standing drawer (lol-shared-components honor-panel), opened from the honor
// badge on your card and from Honor on your profile: your honor level, the penalties and rewards in
// force, and the behavior Riot watches. Sizes, colours and texts are the client's. Hexcore's own:
// the marks of the five levels say what each level brings.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Drawer } from "@/components/Drawer";
import { HoverTip } from "@/components/HoverTip";
import { Collapse } from "@/components/motion";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { localeTag, t } from "@/i18n";
import { restrictionRows, rewardsAt, SIGNALS, spanParts, type HonorView, type RestrictionRow, type RestrictionView, type Reward } from "@/lib/behaviorStanding";
import { useHonorPanel } from "@/stores/honorPanel";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
const HONOR_VIEW = "/lol-summoner-profiles/v1/get-honor-view";
const RESTRICTION_VIEW = "/lol-summoner-profiles/v1/get-restriction-view";
const LEVELS = [1, 2, 3, 4, 5];
const badge = (level: number) => `${ART}/badge-honor-${Math.max(1, Math.min(5, level || 3))}.svg`;

export function HonorPanel() {
  const open = useHonorPanel((s) => s.open);
  const hide = useHonorPanel((s) => s.hide);
  // A game that starts closes it, as in the client.
  const { phase } = useGameflow();
  useEffect(() => {
    if (phase === "InProgress") hide();
  }, [phase, hide]);
  return (
    <Drawer open={open} onClose={hide} label={t("Behavior Standing")} width={600}>
      <Standing />
    </Drawer>
  );
}

function Standing() {
  const sample = useHonorPanel((s) => s.sample);
  const { data: view } = useLcuQuery<HonorView>(sample ? null : HONOR_VIEW, { refetchOn: [HONOR_VIEW], retry: false });
  const { data: held } = useLcuQuery<RestrictionView>(sample ? null : RESTRICTION_VIEW, { refetchOn: [RESTRICTION_VIEW], retry: false });
  const honor = sample?.honor ?? view;
  const level = honor?.honorLevel ?? 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const penalties = restrictionRows(level, sample?.restrictions ?? held?.restrictions ?? [], now);

  return (
    <div className="flex h-full flex-col p-[24px] text-[#f0e6d2]">
      <Header level={level} reduced={!!honor?.checkpoint} />
      <Scroll>
        <p className="py-[12px] text-[12px] leading-[16px] tracking-[0.05em] text-[#ccc4b3]">{t("Playing games without incident helps maintain your Honor progress.")}</p>
        <section className="pt-[12px]">
          <h3 className="client-caps mb-[8px] font-display text-[12px] font-bold leading-[16px] tracking-[0.075em]">{t("Active Penalties & Rewards")}</h3>
          {penalties.map((row) => (
            <Penalty key={row.kind.key} row={row} level={level} />
          ))}
          {rewardsAt(level).map((r) => (
            <RewardRow key={r.key} reward={r} />
          ))}
        </section>
        <section className="mt-[24px]">
          <h3 className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#ccc4b3]">{t("Behavior Signals")}</h3>
          <p className="mb-[12px] mt-[8px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{t("We monitor these signals to help keep games fair and disruption-free.")}</p>
          {SIGNALS.map((c) => (
            <Signals key={c.title} {...c} />
          ))}
        </section>
      </Scroll>
    </div>
  );
}

function Header({ level, reduced }: { level: number; reduced: boolean }) {
  const shown = Math.max(1, Math.min(5, level));
  return (
    <header className="flex shrink-0 items-center gap-[12px] pb-[12px]">
      <span className="h-[100px] w-[100px] shrink-0">{level > 0 && <img src={`${ART}/emblem_level_${shown}.png`} alt="" draggable={false} className="h-full w-full object-contain" />}</span>
      <div className="mb-[5px] flex min-w-0 flex-1 items-end">
        <div className="shrink-0">
          <div className="mb-[5px] whitespace-nowrap text-[12px] uppercase leading-[16px] tracking-[0.1em] text-[#c8aa6e]">{t("Behavior Standing")}</div>
          <h2 className="client-caps h-[28px] whitespace-nowrap font-display text-[24px] font-bold leading-[28px] tracking-[0.05em]">{level > 0 && t("Honor {level}", { level })}</h2>
        </div>
        <div className="ml-auto mr-[45px] flex shrink-0 flex-col items-end gap-[6px]">
          {reduced && (
            <div className="flex items-center gap-[6px] text-[12px] font-black leading-[16px] tracking-[0.1em] text-[#f43e3e]">
              <img src={`${ART}/honor-temporarily-reduced-icon.svg`} alt="" className="h-[16px] w-[16px]" />
              {t("Temporarily Reduced")}
            </div>
          )}
          {level > 0 && (
            <div className="relative leading-[0]">
              <img src={`${ART}/honor_${shown}_progress_track.svg`} alt="" draggable={false} className="block h-[18px] w-auto max-w-none" />
              {LEVELS.map((n) => (
                <HoverTip key={n} side="bottom" tip={<LevelTip level={n} />} className="group/node absolute top-0 h-full w-[9.0909%] -translate-x-1/2" style={{ left: `${4.5454 + (n - 1) * 22.7273}%` }}>
                  <span
                    className={`block h-full w-full mix-blend-screen transition-colors duration-150 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)] ${n <= level ? "group-hover/node:bg-white/[0.28]" : "group-hover/node:bg-white/10"}`}
                  />
                </HoverTip>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/** What a level brings and takes away. */
function LevelTip({ level }: { level: number }) {
  return (
    <Tip title={t("Honor {level}", { level })}>
      <ul className="flex flex-col gap-[4px] pt-[2px]">
        {restrictionRows(level, [], 0).map((r) => (
          <li key={r.kind.key} className="flex items-center gap-[6px] text-[#e2706f]">
            <img src={`${ART}/${r.kind.icon}-icon.svg`} alt="" className="h-[16px] w-[16px]" />
            {t(r.kind.title)}
          </li>
        ))}
        {rewardsAt(level).map((r) => (
          <li key={r.key} className="flex items-center gap-[6px]">
            <img src={`${ART}/${r.icon}-icon.svg`} alt="" className="h-[16px] w-[16px]" />
            {t(r.title)}
          </li>
        ))}
      </ul>
    </Tip>
  );
}

function Tip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[4px] whitespace-nowrap p-[16px] text-left text-[12px] leading-[16px] tracking-[0.6px] text-[#a09b8c]">
      <div className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.98px] text-[#f0e6d2]">{title}</div>
      <div>{children}</div>
    </div>
  );
}

/** The client's text with its <b> parts in bold. */
function Marked({ text }: { text: string }) {
  return (
    <>
      {text.split(/<b>(.*?)<\/b>/).map((part, i) =>
        i % 2 ? (
          <b key={i} className="text-[#f0e6d2]">
            {part}
          </b>
        ) : (
          part
        ),
      )}
    </>
  );
}

const shortSpan = (ms: number) =>
  spanParts(ms)
    .map(({ unit, n }) => (unit === "d" ? t("{n}D", { n }) : unit === "h" ? t("{n}H", { n }) : t("{n}M", { n })))
    .join(" ");

const longSpan = (ms: number) =>
  new Intl.ListFormat(localeTag(), { type: "conjunction" }).format(
    spanParts(ms, 3).map(({ unit, n }) => `<b>${unit === "d" ? t("{n} days", { n }) : unit === "h" ? t("{n} hours", { n }) : t("{n} minutes", { n })}</b>`),
  );

function Penalty({ row, level }: { row: RestrictionRow; level: number }) {
  const { kind, source } = row;
  const title = source === "game" && row.length > 0 && kind.key === "queue_delay" ? t("Queue Delay ({time})", { time: shortSpan(row.length) }) : t(kind.title);
  const why =
    source === "game"
      ? { title: t("Games Restriction"), text: t("Play <b>{games}</b> games without incident to lift this restriction", { games: row.games }), known: row.games > 0 }
      : source === "event"
        ? { title: t("Timed Restriction"), text: t("The restriction will be lifted in {time}", { time: longSpan(row.left) }), known: row.left > 0 }
        : { title: t("Honor Restriction"), text: t("Reach Honor <b>{level}</b> to lift this restriction", { level: row.needs }), known: row.needs > 0 };
  return (
    <div className="mb-[8px]">
      <Row
        red
        icon={kind.icon}
        title={title}
        text={t(kind.text)}
        badge={
          <HoverTip
            side="top"
            tip={
              why.known && (
                <Tip title={why.title}>
                  <Marked text={why.text} />
                </Tip>
              )
            }
            className="block"
          >
            <Pill icon={source === "honor" ? badge(level) : `${ART}/badge-${source === "game" ? "games-flag" : "clock"}.svg`} emblem={source === "honor"}>
              <span className={source === "event" ? "lowercase" : ""}>{source === "game" ? t("{games} Games", { games: row.games }) : source === "event" ? shortSpan(row.left) : t("Low Honor")}</span>
            </Pill>
          </HoverTip>
        }
      />
    </div>
  );
}

function RewardRow({ reward }: { reward: Reward }) {
  return (
    <div className="mb-[8px]">
      <Row
        icon={reward.icon}
        title={t(reward.title)}
        badge={
          <Pill icon={badge(reward.level)} emblem>
            {t("Honor {level}", { level: reward.level })}
          </Pill>
        }
      />
    </div>
  );
}

/** `text`: what the row means, shown beside it while its left part is hovered. */
function Row({ red = false, icon, title, text, badge }: { red?: boolean; icon: string; title: string; text?: string; badge: ReactNode }) {
  return (
    <div
      className={`relative flex h-[44px] items-center gap-[10px] px-[16px] ${
        red ? "bg-[linear-gradient(90deg,rgba(141,34,34,.5),rgba(118,16,13,.15))]" : "bg-[linear-gradient(96.02deg,rgba(36,108,163,.4)_3.56%,rgba(36,108,163,.06)_99.55%)]"
      }`}
    >
      <span aria-hidden className={`absolute inset-y-0 left-0 w-[6px] ${red ? "bg-[#ff4545]" : "bg-[#50d9ff]"}`} />
      <HoverTip side="left" tip={text && <Tip title={title}>{text}</Tip>} className="-ml-[16px] flex h-full min-w-0 flex-1 items-center gap-[10px] pl-[16px]">
        <img src={`${ART}/${icon}-icon.svg`} alt="" draggable={false} className="h-[24px] w-[24px] shrink-0" />
        <span className="client-caps min-w-0 flex-1 truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.28px]">{title}</span>
      </HoverTip>
      {badge}
    </div>
  );
}

function Pill({ icon, emblem, children }: { icon: string; emblem: boolean; children: ReactNode }) {
  return (
    <span className="flex h-[20px] shrink-0 items-center gap-[4px] rounded-full bg-[#010a13]/50 px-[8px] text-[12px] font-bold leading-[16px] tracking-[0.6px] text-[#ccc4b3] transition-colors duration-200 ease-in hover:bg-[#010a13]">
      <img src={icon} alt="" draggable={false} className={emblem ? "h-[24px] w-[24px]" : "h-[16px] w-[16px]"} />
      {children}
    </span>
  );
}

function Signals({ title, signals }: (typeof SIGNALS)[number]) {
  const [open, setOpen] = useState(true);
  return (
    <div className="border-t border-[rgba(200,171,111,0.15)] py-[12px]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-[8px] text-left">
        <span className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#ccc4b3]">{t(title)}</span>
        <span aria-hidden className={`h-0 w-0 border-x-4 border-t-4 border-x-transparent border-t-[#ccc4b3] transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
      </button>
      <Collapse open={open}>
        <ul className="flex flex-col gap-[16px] pt-[12px]">
          {signals.map((s) => (
            <li key={s.name}>
              <div className="flex items-center gap-[8px]">
                <span aria-hidden className="ml-[2px] h-[10px] w-[10px] shrink-0 rotate-45 border border-[#010a13] bg-[#ccc4b3]" />
                <span className="client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.6px] text-[#a09b8c]">{t(s.name)}</span>
              </div>
              <p className="ml-[20px] mt-[2px] text-[14px] leading-[20px] tracking-[0.025em] text-[#a09b8c]">{t(s.text)}</p>
            </li>
          ))}
        </ul>
      </Collapse>
    </div>
  );
}

/** The client's scroll box: a thin gold bar, and the ends fade while there is more past them. */
function Scroll({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const fadeEnds = useCallback(() => {
    const el = box.current;
    if (!el) return;
    el.style.setProperty("--top", `${Math.min(24, el.scrollTop)}px`);
    el.style.setProperty("--end", `${Math.min(24, Math.max(0, el.scrollHeight - el.clientHeight - el.scrollTop))}px`);
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    fadeEnds();
    const watch = new ResizeObserver(fadeEnds);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [fadeEnds]);
  return (
    <div ref={box} onScroll={fadeEnds} className="client-scroll min-h-0 flex-1 overflow-y-auto">
      <div>{children}</div>
    </div>
  );
}
