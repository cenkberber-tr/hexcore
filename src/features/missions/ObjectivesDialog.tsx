// Objectives: the client's missions window (rcp-fe-lol-objectives 16.24), in its size and places. The
// categories on the left with their groups under the open one, the pass or fame over the missions, a
// card per mission. What is shown and how it counts: lib/objectives.ts and lib/missions.ts.
//
// Hexcore's own: what all open missions give and what ends first (a click goes there), rewards that
// wait at the top, time left on every card, and the missions about to start.
//
// Written to the client, as its own window does: a reward taken with a click, that new missions were
// seen once the window closes, and the "Show completed" choice, which both windows share.
import { useClientBackgrounds } from "@/components/layout/ClientBackground";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, CircleAlert, Clock, Gift, ScrollText, X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Collapse, FadeSwitch, useReduceMotion } from "@/components/motion";
import { Checkbox, GameImage, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage, formatNumber, timeLeft } from "@/lib/format";
import { isClaimable, missionName, newMissions, type Mission } from "@/lib/missions";
import { playSound } from "@/lib/sounds";
import { buildCategories, expiresSoon, hasEnd, isDone, REST, rewardTotals, upcoming, type Category, type Group, type RawObjectives } from "@/lib/objectives";
import { lcu } from "@/lib/lcu";
import type { GameflowPhase } from "@/lib/types";
import { announceChange, useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useObjectives } from "@/stores/objectives";
import { localeTag, t } from "@/i18n";
import { OBJ, OBJ_IMG } from "./art";
import { ObjectiveCard } from "./ObjectiveCard";
import { ObjectivesHead } from "./ObjectivesHead";
import { clean } from "./text";

const LIVE = "/lol-missions/v1/missions";
const LIST = "/lol-objectives/v1/objectives/lol";
const PREFS = "/lol-settings/v2/account/LCUPreferences/objectives";
/** The missions about to start, as a category of their own. */
const SOON = "hexcore-upcoming";

/** New missions are marked as seen when the window closes, as the client does. */
function useMarkSeen(data: Mission[] | undefined) {
  const seen = useRef<string[]>([]);
  useEffect(() => {
    if (data) seen.current = newMissions(data, Date.now()).map((m) => m.id);
  }, [data]);
  useEffect(
    () => () => {
      const missionIds = seen.current;
      if (missionIds.length === 0) return;
      void lcu
        .put("/lol-missions/v1/player", { missionIds, seriesIds: [] })
        .then(() => announceChange(LIVE))
        // Told again the next time.
        .catch(() => undefined);
    },
    [],
  );
}

/** The client's own "Show completed" choice, so both windows agree. */
function useShowCompleted(): [boolean, (on: boolean) => void] {
  const { data } = useLcuQuery<{ data?: { showCompletedObjectives?: boolean } | null }>(PREFS, { keep: true, retry: false, refetchOn: [PREFS] });
  const [chosen, setChosen] = useState<boolean | null>(null);
  const set = (on: boolean) => {
    const before = chosen;
    setChosen(on);
    lcu.patch(PREFS, { data: { showCompletedObjectives: on }, schemaVersion: 1 }).catch((e) => {
      setChosen(before);
      notify.error(t("Could not save the choice"), errorMessage(e));
    });
  };
  return [chosen ?? data?.data?.showCompletedObjectives !== false, set];
}

const categoryName = (c: Category) => (c.id === REST ? t("Other missions") : clean(c.name));
const groupTitle = (g: Group) => clean(g.title) || t("Missions");

const Pip = ({ className = "" }: { className?: string }) => <span aria-label={t("New")} role="img" className={`block h-[6px] w-[6px] shrink-0 rounded-full bg-gold-3 shadow-[0_0_4px_1px_rgb(var(--gold-3))] ${className}`} />;

function CategoryTab({ icon, name, active, isNew, onClick }: { icon: React.ReactNode; name: string; active: boolean; isNew: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-current={active || undefined}
      data-sound={active ? "none" : "gridClick"}
      onMouseEnter={() => active || playSound("gridHover")}
      onClick={onClick}
      className={`mx-[13px] my-[9px] flex w-[calc(100%-26px)] items-center gap-[6px] border-b-2 border-grey-3 pb-[3px] text-left transition-[filter] duration-150 ${active ? "cursor-default brightness-[1.4]" : "hover:brightness-[1.3] active:brightness-[0.6]"}`}
    >
      <span className="flex h-[23px] w-[23px] shrink-0 items-center justify-center text-grey-1">{icon}</span>
      <span className="min-w-0 flex-1 break-words client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-grey-1">{name}</span>
      {isNew && <Pip className="mr-[6px]" />}
    </button>
  );
}

function GroupTab({ group, active, now, onClick }: { group: Group; active: boolean; now: number; onClick: () => void }) {
  const left = !group.done && expiresSoon(group.endTime, now) ? timeLeft(group.endTime) : null;
  return (
    <button
      type="button"
      aria-current={active || undefined}
      data-sound={active ? "none" : "gridClick"}
      onMouseEnter={() => active || playSound("gridHover")}
      onClick={onClick}
      className={`group relative mr-[13px] flex min-h-[42px] w-[calc(100%-13px)] items-center justify-between gap-[6px] py-[8px] pl-[16px] text-left transition-colors duration-150 ${
        active ? "bg-gradient-to-r from-gold-3/30 to-transparent" : "hover:bg-gold-1/5"
      }`}
    >
      <span aria-hidden className={`absolute bottom-[3px] left-[2px] top-[3px] w-[4px] transition-colors duration-150 ${active ? "bg-gold-3" : "bg-transparent group-hover:bg-gold-1"}`} />
      <span className={`min-w-0 break-words client-caps font-display text-[12px] font-bold leading-[16px] tracking-[0.08em] transition-colors duration-150 ${active ? "text-gold-soft" : "text-grey-1 group-hover:text-gold-1"}`}>{groupTitle(group)}</span>
      {group.done ? (
        <img src={`${OBJ_IMG}/group-completed-checkmark.png`} alt={t("Completed")} className="h-[20px] w-[20px] shrink-0" />
      ) : (
        <span className="flex shrink-0 items-center gap-[6px]">
          {left && <span className="whitespace-nowrap text-[10px] tabular-nums text-grey-faint">{left}</span>}
          {group.isNew && <Pip className="mr-[4px]" />}
        </span>
      )}
    </button>
  );
}

/** All open missions in a few lines: rewards that wait, what they give, what ends first. */
function Summary({ categories, now, onJump }: { categories: Category[]; now: number; onJump: (id: string) => void }) {
  const all = [...new Map(categories.flatMap((c) => c.groups.flatMap((g) => g.missions)).map((m) => [m.id, m])).values()];
  const waiting = all.filter(isClaimable);
  const open = all.filter((m) => !isDone(m) && !isClaimable(m));
  const { sums, items } = rewardTotals(open);
  const first = open.filter((m) => hasEnd(m.endTime, now)).sort((a, b) => a.endTime - b.endTime)[0];
  const link = "flex w-full items-center gap-[6px] text-left transition-colors duration-150";
  return (
    <div className="mx-[13px] flex flex-col gap-[5px] border-t border-grey-3 pt-[9px] text-[12px] leading-[15px] text-grey-1">
      <Collapse open={waiting.length > 0}>
        <button type="button" onClick={() => waiting[0] && onJump(waiting[0].id)} className={`${link} font-semibold text-gold-2 hover:text-gold-1`}>
          <Gift size={13} className="shrink-0" />
          {waiting.length === 1 ? t("1 reward waiting") : t("{n} rewards waiting", { n: waiting.length })}
        </button>
      </Collapse>
      <div>
        <span className="font-semibold tabular-nums text-gold-1">{open.length}</span> {t("active missions")}
      </div>
      {(sums.length > 0 || items > 0) && (
        <div title={t("What all active missions give together")}>
          {sums.map(([unit, n], i) => (
            <span key={unit} className="font-semibold tabular-nums text-gold-2">
              {i > 0 && <span className="font-normal text-grey-2"> · </span>}
              {formatNumber(n)} {unit}
            </span>
          ))}
          {items > 0 && <span className="text-gold-soft">{sums.length > 0 && " · "}{t("+{n} other rewards", { n: items })}</span>}
        </div>
      )}
      {first && (
        <button type="button" onClick={() => onJump(first.id)} title={clean(missionName(first))} className={`${link} ${expiresSoon(first.endTime, now) ? "text-gold-2" : "text-grey-1"} hover:text-gold-1`}>
          <Clock size={12} className="mt-[2px] shrink-0 self-start" />
          <span className="tabular-nums">
            {t("Next to end:")} <span className="whitespace-nowrap">{timeLeft(first.endTime)}</span>
          </span>
        </button>
      )}
    </div>
  );
}

const Message = ({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) => (
  <div className="flex h-full flex-col items-center justify-center gap-[14px] px-[60px] text-center text-[14px] leading-[20px] text-grey-1">
    {icon}
    <p className="max-w-[420px]">{children}</p>
  </div>
);

const startDate = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Not started yet: what it is, when it starts and what it gives. */
function UpcomingList({ missions, now }: { missions: Mission[]; now: number }) {
  return (
    <section className="mx-[16px] mb-[16px] mt-[16px] bg-hex-bg2/80">
      <h3 className="px-[16px] py-[8px] client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.098em] text-gold-1">{t("Coming up")}</h3>
      {missions.map((m) => (
        <div key={m.id} className="m-[6px] flex min-h-[62px] items-center gap-[14px] rounded-[6px] bg-hex-raised px-[16px] py-[9px]">
          <CalendarClock size={20} className="shrink-0 text-teal-1" />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] leading-[19px] text-gold-1">{clean(missionName(m))}</div>
            <div className="text-[12px] text-gold-soft">{m.rewards.map((r) => clean(r.description)).filter(Boolean).join(" · ")}</div>
          </div>
          {m.startTime > now && <span className="shrink-0 text-[12px] text-grey-1">{t("Starts {when}", { when: startDate(m.startTime) })}</span>}
        </div>
      ))}
    </section>
  );
}

function Groups({ category, showCompleted, lit }: { category: Category; showCompleted: boolean; lit: string | null }) {
  return (
    <>
      {category.groups.map((g) => (
        <section key={g.id} data-group={g.id} className="mx-[16px] mb-[16px] mt-[16px] flow-root bg-hex-bg2/80">
          <header className="mb-[6px] flex h-[26px] items-center gap-[12px] pl-[16px] pr-[10px]">
            <h3 className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.098em] text-gold-1">{groupTitle(g)}</h3>
            {g.refreshAt && <span className="text-[12px] text-grey-1">{t("New missions: {time}", { time: timeLeft(g.refreshAt) ?? "" })}</span>}
            <span className="ml-auto font-display text-[14px] font-bold tabular-nums leading-[18px] tracking-[0.098em] text-gold-1">{g.done ? <img src={`${OBJ_IMG}/group-completed-checkmark.png`} alt={t("Completed")} className="h-[20px] w-[20px]" /> : g.open}</span>
          </header>
          <div className="-mb-[6px]">
          {g.missions.map((m) => (
            <Collapse key={m.id} open={showCompleted || !isDone(m) || lit === m.id}>
              <div className="px-[6px] pb-[12px]">
                <ObjectiveCard m={m} hubType={category.hubType} lit={lit === m.id} />
              </div>
            </Collapse>
          ))}
          </div>
        </section>
      ))}
      {category.type === "kNonPass" && category.groups.some((g) => g.id.startsWith("Ranked")) && <p className="-mt-[4px] px-[16px] pb-[16px] text-center text-[12px] text-grey-1">{t("Ranked games are counted all season.")}</p>}
    </>
  );
}

function Objectives() {
  const connected = useIsConnected();
  const clientArt = useClientBackgrounds();
  const reduce = useReduceMotion();
  const { data: live, error: liveError } = useLcuQuery<Mission[]>(LIVE, { keep: true, refetchOn: [LIVE] });
  const { data: raw, error } = useLcuQuery<RawObjectives[]>(LIST, { keep: true, refetchOn: ["/lol-objectives/v1/objectives", LIVE] });
  const [showCompleted, setShowCompleted] = useShowCompleted();
  useMarkSeen(live);
  // Times on screen move on by themselves.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  const categories = useMemo(() => buildCategories(raw, live, now), [raw, live, now]);
  const starting = useMemo(() => upcoming(live, now), [live, now]);

  const [wanted, setWanted] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  const [target, setTarget] = useState<{ selector: string; mission: string | null } | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  const soon = wanted === SOON && starting.length > 0;
  const current = soon ? null : (categories.find((c) => c.id === wanted) ?? categories[0] ?? null);
  const shownId = soon ? SOON : current?.id ?? "";
  const activeGroup = current?.groups.find((g) => g.id === groupId)?.id ?? current?.groups[0]?.id ?? null;
  useEffect(() => {
    if (shownId) setVisited((v) => (v.includes(shownId) ? v : [...v, shownId]));
  }, [shownId]);
  const { data: grace } = useLcuQuery<boolean>(current?.type === "kEventHubConfiguration" ? `/lol-event-hub/v1/events/${encodeURIComponent(current.id)}/is-grace-period` : null, { keep: true, retry: false });

  const box = useRef<HTMLDivElement>(null);
  /** While it scrolls to a group by itself, the scrolling doesn't pick another. */
  const moving = useRef<number>();
  useEffect(() => () => window.clearTimeout(moving.current), []);

  const open = (id: string) => {
    if (id === shownId) return;
    setWanted(id);
    setGroupId(null);
    if (box.current) box.current.scrollTop = 0;
  };
  const goGroup = (id: string) => {
    setGroupId(id);
    setTarget({ selector: `[data-group="${CSS.escape(id)}"]`, mission: null });
  };
  const jump = (missionId: string) => {
    const c = categories.find((x) => x.groups.some((g) => g.missions.some((m) => m.id === missionId)));
    const g = c?.groups.find((x) => x.missions.some((m) => m.id === missionId));
    if (!c || !g) return;
    setWanted(c.id);
    setGroupId(g.id);
    setTarget({ selector: `#${CSS.escape(`objective-${missionId}`)}`, mission: missionId });
  };
  // Once the category it is in stands there.
  useEffect(() => {
    if (!target || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(target.selector);
    if (!el) return;
    const top = el.getBoundingClientRect().top - box.current.getBoundingClientRect().top + box.current.scrollTop - (target.mission ? 46 : 16);
    window.clearTimeout(moving.current);
    moving.current = window.setTimeout(() => (moving.current = undefined), reduce ? 60 : 900);
    box.current.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    if (target.mission) setLit(target.mission);
    setTarget(null);
  }, [target, shownId, reduce]);
  useEffect(() => {
    if (!lit) return;
    const timer = window.setTimeout(() => setLit(null), 2300);
    return () => window.clearTimeout(timer);
  }, [lit]);

  const onScroll = useCallback(() => {
    const el = box.current;
    if (!el || moving.current !== undefined) return;
    const sections = [...el.querySelectorAll<HTMLElement>("[data-group]")];
    const top = el.getBoundingClientRect().top;
    const atEnd = el.scrollTop > 0 && el.scrollHeight - el.scrollTop - el.clientHeight < 10;
    const at = atEnd ? sections[sections.length - 1] : (sections.filter((s) => s.getBoundingClientRect().top - top < 120).pop() ?? sections[0]);
    if (at?.dataset.group) setGroupId(at.dataset.group);
  }, []);

  const failed = !raw && !!error;
  const loading = connected && !failed && (!raw || (!live && !liveError));
  return (
    <>
      <nav aria-label={t("Objectives##window")} className="flex w-[219px] shrink-0 flex-col border-r-2 border-grey-4 bg-cover pb-[11px]" style={clientArt ? { backgroundImage: `url(${OBJ}/objectives-side-nav-bg.png)` } : undefined}>
        <h2 className="ml-[14px] mt-[24px] client-caps font-display text-[24px] font-bold leading-[39px] tracking-[0.05em] text-gold-1">{t("Objectives##window")}</h2>
        <div aria-hidden className="mx-auto mt-[9px] h-px w-[90%] shrink-0 bg-gradient-to-r from-transparent via-grey-2 to-transparent" />
        <div className="mt-[8px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
          {categories.map((c) => (
            <div key={c.id}>
              <CategoryTab
                icon={c.icon ? <GameImage src={lcuAssetUrl(c.icon)} alt="" className="h-full w-full object-contain" /> : <ScrollText size={18} />}
                name={categoryName(c)}
                active={c.id === shownId}
                isNew={!visited.includes(c.id) && c.groups.some((g) => g.isNew)}
                onClick={() => open(c.id)}
              />
              <Collapse open={c.id === shownId}>
                {c.groups.map((g) => (
                  <GroupTab key={g.id} group={g} active={g.id === activeGroup} now={now} onClick={() => goGroup(g.id)} />
                ))}
              </Collapse>
            </div>
          ))}
          {starting.length > 0 && <CategoryTab icon={<CalendarClock size={18} />} name={t("Coming up")} active={soon} isNew={false} onClick={() => open(SOON)} />}
        </div>
        {categories.length > 0 && <Summary categories={categories} now={now} onJump={jump} />}
        <div className="mx-[13px] mt-[10px]">
          <Checkbox small checked={showCompleted} onChange={setShowCompleted} disabled={!connected} label={t("Show completed")} />
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        {!connected ? (
          <Message icon={<CircleAlert size={30} className="text-grey-2" />}>{t("The client is closed")}</Message>
        ) : failed ? (
          <Message icon={<img src={`${OBJ_IMG}/objectives-error-state-icon.svg`} alt="" className="h-[34px]" />}>{t("Something went wrong. Objectives you complete meanwhile are counted once it is fixed; check back later.")}</Message>
        ) : loading ? (
          <div className="flex h-full items-center justify-center">
            <Spinner size={30} />
          </div>
        ) : !current && !soon ? (
          <Message icon={<ScrollText size={30} className="text-grey-2" />}>{t("New objectives are coming soon.")}</Message>
        ) : (
          <>
            {current && (
              <div className="h-[126px] shrink-0 border-b-2 border-grey-4">
                <FadeSwitch id={current.id}>
                  <ObjectivesHead category={current} name={categoryName(current)} />
                </FadeSwitch>
              </div>
            )}
            <div ref={box} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
              <FadeSwitch id={shownId} className={grace === true && current ? "h-full" : ""}>
                {soon || !current ? <UpcomingList missions={starting} now={now} /> : grace === true ? <Message>{t("New objectives are coming soon.")}</Message> : <Groups category={current} showCompleted={showCompleted} lit={lit} />}
              </FadeSwitch>
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** The client closes its window when a game starts or has ended. */
const CLOSES = new Set<GameflowPhase>(["GameStart", "PreEndOfGame"]);

export function ObjectivesDialog() {
  const open = useObjectives((s) => s.open);
  const hide = useObjectives((s) => s.hide);
  const { data: phase } = useLcuQuery<GameflowPhase>(open ? "/lol-gameflow/v1/gameflow-phase" : null, { retry: false, refetchOn: ["/lol-gameflow/v1/gameflow-phase"] });
  useEffect(() => {
    if (open && phase && CLOSES.has(phase)) hide();
  }, [open, phase, hide]);
  return (
    <Modal open={open} onClose={hide} label={t("Objectives##window")} className="flex h-[558px] w-[963px] overflow-hidden !border-2">
      <Objectives />
      <button
        type="button"
        onClick={hide}
        title={t("Close")}
        aria-label={t("Close")}
        className="absolute right-[6px] top-[6px] z-10 flex h-[24px] w-[24px] items-center justify-center rounded-[2px] bg-hex-panel text-gold-2 transition-colors duration-150 hover:bg-hex-line hover:text-gold-1"
      >
        <X size={17} />
      </button>
    </Modal>
  );
}
