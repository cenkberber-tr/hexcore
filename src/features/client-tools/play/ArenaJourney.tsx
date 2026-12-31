// Arena's season journey, as the client's Arena lobby has it (rcp-fe-lol-parties, cherry-progression):
// the card with the next reward and the fame bar, and the window it opens (every reward, and the
// three first-time tasks of each champion).
import { useCallback, useEffect, useMemo, useState } from "react";
import { t } from "@/i18n";
import { HoverTip } from "@/components/HoverTip";
import { Modal } from "@/components/Modal";
import { Select, Spinner } from "@/components/ui";
import { XButton } from "@/components/XButton";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl, lcuAssetUrl } from "@/lib/assets";
import { medallion, missionsPath, pageNumbers, pageOf, PER_PAGE, seriesIds, sortChampions, type ArenaTask } from "@/lib/arenaJourney";
import { formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import { InfoMark, PARTIES } from "./queueInfo";

interface JourneyData {
  ProgressTrack?: { Id: string };
  ChampionsCompletedTrack?: { Id: string };
  ProgressionModalTitleTooltipTitle?: string;
  ProgressionModalTitleTooltipContent?: string;
  ChampionMissionLabels?: { value?: { MissionLabel?: string } }[];
}
interface Progress {
  level: number;
  totalLevels: number;
  currentLevelXP: number;
  totalLevelXP: number;
  passProgress: number;
}
interface RewardItem {
  threshold?: string;
  rewardOptions?: { rewardName?: string; rewardDescription?: string; thumbIconPath?: string }[];
}

const SQUARE_FRAME = "border-solid [border-image:linear-gradient(rgb(var(--gold-2)),rgb(var(--gold-4)))_1]";
const HEXAGON = (inset: number) => `polygon(${inset}px 0,calc(100% - ${inset}px) 0,100% 50%,calc(100% - ${inset}px) 100%,${inset}px 100%,0 50%)`;

/** The journey's data, once the client has been asked to follow its reward track. */
function useJourney() {
  const { data: files } = useGameData<JourneyData[]>("cherry-lobby.json");
  const data = files?.[0];
  const track = data?.ProgressTrack?.Id;
  const [followed, setFollowed] = useState<string | null>(null);
  useEffect(() => {
    if (!track) return;
    let alive = true;
    void lcu
      .get(`/lol-reward-track/register/${track}`)
      .catch(() => undefined)
      .then(() => alive && setFollowed(track));
    return () => {
      alive = false;
    };
  }, [track]);
  const base = followed ? `/lol-reward-track/${followed}/reward-track` : null;
  const { data: progress } = useLcuQuery<Progress>(base && `${base}/progress`, { keep: true, refetchOn: [`${base}/progress`] });
  const { data: items } = useLcuQuery<RewardItem[]>(base && `${base}/items`, { keep: true, refetchOn: [`${base}/items`] });
  return { data, progress, items };
}

export function ArenaJourneyCard() {
  const { data, progress, items } = useJourney();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const level = progress?.level ?? 0;
  const next = items?.[level]?.rewardOptions?.[0];
  const done = !!progress && level >= progress.totalLevels;
  const share = progress?.totalLevelXP ? Math.min(1, progress.currentLevelXP / progress.totalLevelXP) : 0;
  return (
    <>
      <button
        type="button"
        data-sound="none"
        disabled={!progress || !items}
        onMouseEnter={() => playSound("arenaHover")}
        onClick={() => {
          playSound("arenaClick");
          setOpen(true);
        }}
        className={`group/card relative mt-[1px] h-[130px] w-[306px] shrink-0 border-2 text-left outline outline-1 outline-hex-black ${SQUARE_FRAME} hover:[border-image:linear-gradient(rgb(var(--gold-1)),rgb(var(--gold-3)))_1]`}
      >
        <span aria-hidden className="theme-art absolute inset-0 bg-cover" style={{ backgroundImage: `url(${PARTIES}/arena-lobby-widget-background.png)` }} />
        <span aria-hidden className="theme-art absolute inset-0 bg-cover opacity-0 transition-opacity duration-150 group-hover/card:opacity-100" style={{ backgroundImage: `url(${PARTIES}/arena-lobby-widget-background-hover.png)` }} />
        {!progress || !items ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner size={22} />
          </span>
        ) : done ? (
          <>
            <img src={medallion(level)} alt="" draggable={false} className="absolute left-[6px] top-[20px] h-[64px] w-[64px]" />
            <span className="absolute left-[76px] top-[20px] block">
              <span className="block font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-gold-1">{t("Arena season journey")}</span>
              <span className="block font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-grey-1">{t("Level {n}", { n: level })}</span>
              <span className="mt-[3px] block text-[12px] leading-[16px] text-gold-soft">{t("{n} Fame", { n: formatNumber(progress.passProgress) })}</span>
            </span>
            <span className="absolute inset-x-0 bottom-0 flex h-[32px] items-center gap-[10px] border-t border-grey-3 bg-grey-4 pl-[10px] font-display text-[12px] font-bold tracking-[0.075em] text-gold-2">
              <img src={`${PARTIES}/arena-lobby-widget-completed-check.png`} alt="" draggable={false} className="h-[20px] w-[20px]" />
              {t("Complete##journey")}
            </span>
          </>
        ) : (
          <>
            <span className="absolute left-[15px] top-[22px] block w-[208px]">
              <span className="block truncate font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-gold-1">{t("Arena season journey")}</span>
              <span className="block font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-gold-2">{t("Next reward:")}</span>
              <span className="block truncate text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">{next?.rewardName}</span>
            </span>
            <span aria-hidden className={`absolute left-[230px] top-[25px] h-[60px] w-[60px] border-[3px] bg-contain bg-center bg-no-repeat outline outline-1 outline-hex-black ${SQUARE_FRAME}`} style={{ backgroundImage: `url(${lcuAssetUrl(next?.thumbIconPath) ?? ""})` }} />
            {/* The fame bar between a star and the next level's hexagon. */}
            <span className="absolute left-[12px] top-[100px] block h-[18px] w-[278px] border-2 border-grey-3 bg-hex-black">
              <span aria-hidden className="absolute left-[12px] top-[0.5px] block h-[13px] w-[250px] origin-left bg-[linear-gradient(90deg,rgb(var(--teal-4)),#0a96aa_58.33%,#b2d9db)] transition-transform duration-300" style={{ transform: `scaleX(${share})` }} />
              <span className="absolute inset-y-0 left-0 right-[14px] flex items-center justify-center text-[14px] font-extrabold tracking-[0.025em] text-gold-1 [text-shadow:0_1px_4px_#000]">
                {formatNumber(progress.currentLevelXP)}/{formatNumber(progress.totalLevelXP)}
              </span>
              <span aria-hidden className="absolute left-[-5px] top-[-4px] flex h-[22px] w-[22px] items-center justify-center rounded-full bg-gradient-to-b from-gold-2 to-gold-4 outline outline-1 outline-hex-black">
                <span className="block h-[16px] w-[16px] rounded-full bg-hex-black bg-cover" style={{ backgroundImage: `url(${PARTIES}/arena-lobby-widget-progression-start.png)` }} />
              </span>
              <span className="absolute right-[-8px] top-[-3px] flex h-[20px] w-[40px] items-center justify-center bg-gradient-to-b from-gold-2 to-gold-4" style={{ clipPath: HEXAGON(7.5) }}>
                <span className="flex h-[16px] w-[35px] items-center justify-center bg-hex-black font-display text-[14px] font-bold text-grey-1" style={{ clipPath: HEXAGON(7) }}>
                  {level + 1}
                </span>
              </span>
            </span>
          </>
        )}
      </button>
      <Modal open={open} onClose={close} label={t("Arena season journey")} className="h-[624px] w-[924px] !border-2">
        {/* First, so that opening the window doesn't put the caret in the search box. */}
        <XButton label={t("Close")} size={32} data-sound="close" onClick={close} className="!absolute right-[8px] top-[8px] z-10" />
        {progress && items && <Journey data={data} progress={progress} items={items} />}
      </Modal>
    </>
  );
}

/** The tooltip's text comes as a little HTML: a heading and its lines per paragraph. */
const paragraphs = (html: string) =>
  html
    .split("</p>")
    .map((p) =>
      p
        .split(/<br\s*\/?>/)
        .map((line) => line.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean),
    )
    .filter((p) => p.length);

function Journey({ data, progress, items }: { data: JourneyData | undefined; progress: Progress; items: RewardItem[] }) {
  const { data: me } = useLcuQuery<{ gameName?: string }>("/lol-summoner/v1/current-summoner", { keep: true });
  const doneTrack = data?.ChampionsCompletedTrack?.Id;
  const donePath = doneTrack ? `/lol-progression/v1/groups/${doneTrack}/instanceData` : null;
  const { data: doneCount } = useLcuQuery<{ counters?: { counterValue?: number }[] }>(donePath, { keep: true, refetchOn: donePath ? [donePath] : undefined });
  const max = progress.level >= progress.totalLevels;
  return (
    <div className="flex h-full">
      <div className="relative flex w-[270px] shrink-0 flex-col items-center justify-center">
        <span aria-hidden className="theme-art absolute inset-0 bg-cover" style={{ backgroundImage: `url(${PARTIES}/arena-lobby-modal-left-background.png)` }} />
        <span aria-hidden className="absolute inset-y-0 right-0 w-[2px] bg-[linear-gradient(transparent,rgb(var(--gold-5))_28%,rgb(var(--gold-5))_75%,transparent)]" />
        <img src={medallion(progress.level)} alt="" draggable={false} className="relative h-[124px] w-[124px]" />
        {progress.level > 0 && <span className="relative mt-[8px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{t("Level {n}", { n: progress.level })}</span>}
        <span className={`relative mb-[28px] max-w-[240px] truncate ${progress.level > 0 ? "" : "mt-[25px]"} font-display text-[18px] font-bold leading-[24px] tracking-[0.05em] text-gold-1`}>{me?.gameName}</span>
      </div>
      <div className="relative w-[650px] shrink-0 px-[10px]">
        <div className="ml-[8px] mt-[20px] flex h-[22px] items-center gap-[5px]">
          <h2 className="client-caps font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{t("Arena season journey")}</h2>
          {data?.ProgressionModalTitleTooltipContent && (
            <HoverTip
              side="bottom"
              className="flex"
              tip={
                <div className="w-[350px] p-[15px] text-left">
                  <div className="font-display text-[14px] font-bold tracking-[0.075em] text-gold-1">{data.ProgressionModalTitleTooltipTitle}</div>
                  {paragraphs(data.ProgressionModalTitleTooltipContent).map((p, i) => (
                    <div key={i} className="mt-[10px]">
                      {p.map((line, j) => (
                        <div key={j} className={j === 0 ? "font-bold text-gold-1" : ""}>
                          {line}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              }
            >
              <InfoMark text="" />
            </HoverTip>
          )}
        </div>
        <div className="ml-[8px] mt-[4px] flex h-[20px] items-center gap-[8px]">
          <span className="font-display text-[14px] font-bold tracking-[0.075em] text-gold-1">{t("Level {n}", { n: progress.level })}</span>
          <span className="text-[14px] font-bold tracking-[0.025em] text-[#b2d9db]">{max ? t("{n} Fame", { n: formatNumber(progress.passProgress) }) : t("{n} / {max} Fame", { n: formatNumber(progress.currentLevelXP), max: formatNumber(progress.totalLevelXP) })}</span>
        </div>
        <RewardTrack items={items} level={progress.level} />
        <ChampionTasks track={doneTrack} labels={data?.ChampionMissionLabels ?? []} />
        <HoverTip tip={<div className="px-[12px] py-[8px]">{t("Champions Completed")}</div>} className="absolute bottom-[10px] right-[15px] flex items-center gap-[5px]">
          <span className="font-display text-[24px] font-bold italic leading-[36px] tracking-[0.05em] text-grey-1">{doneCount?.counters?.[0]?.counterValue ?? 0}</span>
          <img src={`${PARTIES}/arena-lobby-widget-champions-completed-icon.png`} alt="" draggable={false} className="h-[28px] w-[28px]" />
        </HoverTip>
      </div>
    </div>
  );
}

/** Every level's reward in a row; the wheel moves it sideways. */
function RewardTrack({ items, level }: { items: RewardItem[]; level: number }) {
  return (
    <div className="mt-[10px] h-[84px] overflow-x-auto overflow-y-hidden" onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
      <div className="flex w-max gap-[16px] px-[8px] pt-[3px]">
        {items.map((item, i) => {
          const reward = item.rewardOptions?.[0];
          const reached = i < level;
          return (
            <HoverTip
              key={i}
              side="bottom"
              className="relative block h-[67px] w-[56px]"
              tip={
                <div className="max-w-[260px] px-[14px] py-[10px]">
                  <div className="font-bold text-gold-1">{reward?.rewardName}</div>
                  {reward?.rewardDescription && <div className="mt-[4px]">{reward.rewardDescription}</div>}
                </div>
              }
            >
              <span className={`block h-[56px] w-[56px] border-2 bg-hex-black ${SQUARE_FRAME} hover:[border-image:linear-gradient(rgb(var(--gold-1)),rgb(var(--gold-3)))_1]`}>
                <img src={lcuAssetUrl(reward?.thumbIconPath) ?? ""} alt={reward?.rewardName ?? ""} draggable={false} className="h-full w-full object-contain" />
              </span>
              <span className={`absolute left-[7px] top-[45px] flex h-[22px] w-[42px] items-center justify-center ${i === level - 1 ? "bg-[#0a96aa]" : reached ? "bg-gold-4" : "bg-grey-4"}`} style={{ clipPath: HEXAGON(9) }}>
                <span className={`flex h-[18px] w-[37px] items-center justify-center bg-hex-black font-display text-[14px] font-bold ${reached ? "text-gold-1" : "text-grey-1"}`} style={{ clipPath: HEXAGON(8) }}>
                  {item.threshold ?? i + 1}
                </span>
              </span>
            </HoverTip>
          );
        })}
      </div>
    </div>
  );
}

const useClasses = () => [
  { value: "", label: t("Filter by class") },
  { value: "fighter", label: t("Fighter") },
  { value: "tank", label: t("Tank") },
  { value: "mage", label: t("Mage") },
  { value: "assassin", label: t("Assassin") },
  { value: "support", label: t("Support") },
  { value: "marksman", label: t("Marksman") },
];

/** The champions, eighteen a page, each with its three first-time tasks. */
function ChampionTasks({ track, labels }: { track: string | undefined; labels: { value?: { MissionLabel?: string } }[] }) {
  const champions = useChampions();
  const { data: mastery } = useLcuQuery<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery", { keep: true, retry: false });
  const { data: catalog } = useLcuQuery<{ itemId: number; itemInstanceId: string }[]>("/lol-store/v1/catalog?inventoryType=%5B%22CHAMPION%22%5D", { keep: true, retry: false });
  const [series, setSeries] = useState<Record<string, Record<string, string>>>();
  useEffect(() => {
    let alive = true;
    void import("@/data/arenaSeries.json").then((m) => alive && setSeries(m.default));
    return () => {
      alive = false;
    };
  }, []);
  const ids = useMemo(() => (series ? seriesIds(series, track, catalog) : null), [series, track, catalog]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"mastery" | "name">("mastery");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const list = useMemo(() => sortChampions([...(champions?.values() ?? [])], mastery ?? [], { search, sort, role }), [champions, mastery, search, sort, role]);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const shown = pageOf(list, page);
  const { data: answer } = useLcuQuery<{ series?: { configurationId: string; missions: ArenaTask[] }[] }>(ids ? missionsPath(shown.map((c) => ids[c.id])) : null, { keep: true, retry: false });
  const tasksOf = (id: number) => answer?.series?.find((s) => s.configurationId === ids?.[id])?.missions;
  const turn = (to: number) => {
    if (to < 1 || to > pages) return;
    playSound("button");
    setPage(to);
  };
  return (
    <div className="px-[6px] pt-[6px]">
      <div className="mb-[8px] flex gap-[5px] border-b border-grey-4 pb-[14px]">
        <div className="relative min-w-0 flex-1">
          <img src="https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/uikit/magnifying-glass-icon.png" alt="" draggable={false} className="absolute left-[6px] top-[8px] h-[16px] w-[16px]" />
          <input
            className="lol-input h-[32px] border-gold-4 !bg-hex-black/70 pl-[28px] text-[12px] placeholder:!text-grey-1"
            placeholder={t("Search")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          size="sm"
          className="w-[160px]"
          aria-label={t("Sort by")}
          value={sort}
          onChange={(v) => {
            setSort(v as "mastery" | "name");
            setPage(1);
          }}
          options={[
            { value: "mastery", label: t("Mastery") },
            { value: "name", label: t("Name") },
          ]}
        />
        <Select
          size="sm"
          className="w-[160px]"
          aria-label={t("Filter by class")}
          value={role}
          onChange={(v) => {
            setRole(v);
            setPage(1);
          }}
          options={useClasses()}
        />
      </div>
      <div className="flex h-[342px] flex-wrap content-start">
        {shown.map((c) => {
          const tasks = tasksOf(c.id);
          const all = tasks?.[2]?.status === "COMPLETED";
          return (
            <div key={c.id} className="group/champ my-[3px] flex w-[103px] flex-col items-center">
              <HoverTip
                tip={
                  tasks && (
                    <div className="p-[14px] text-left">
                      <div className="mb-[10px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{c.name}</div>
                      {tasks.map((task, i) => (
                        <div key={i} className="mt-[2px] flex items-center gap-[8px] text-[12px] leading-[16px]">
                          <span className={`w-[30px] rounded-[2px] text-center text-hex-black ${task.status === "COMPLETED" ? "bg-gold-3" : "bg-grey-1"}`}>{task.status === "COMPLETED" ? "✓" : "0/1"}</span>
                          <span className={task.status === "COMPLETED" ? "text-gold-3" : "text-grey-1"}>{labels[i]?.value?.MissionLabel}</span>
                        </div>
                      ))}
                    </div>
                  )
                }
                className={`relative block h-[85px] w-[85px] p-px transition-colors duration-300 group-hover/champ:bg-gold-2 ${all ? "bg-gold-4" : "bg-grey-4"}`}
              >
                <span className="relative block h-full w-full overflow-hidden">
                  <img src={championIconUrl(c.id)} alt="" draggable={false} className="absolute left-[-5%] top-[-5%] h-[110%] w-[110%] max-w-none" />
                  <span aria-hidden className="absolute inset-0 bg-[radial-gradient(transparent,rgba(0,0,0,.2)_60%,rgba(0,0,0,.8)_80%)]" />
                  {all && <span aria-hidden className="absolute inset-0 bg-[linear-gradient(transparent_50%,rgb(var(--gold-3)/.76))]" />}
                  {all && <img src={`${PARTIES}/checkmark.png`} alt="" draggable={false} className="absolute left-[24px] top-[24px] h-[36px] w-[36px]" />}
                </span>
                {tasks && (
                  <span aria-hidden className="absolute inset-x-px bottom-px flex h-[4px] group-hover/champ:h-[6px]">
                    {tasks.map((task, i) => (
                      <span key={i} className={`mx-px flex-1 ${task.status === "COMPLETED" ? "bg-teal-4" : "bg-grey-4"}`} />
                    ))}
                  </span>
                )}
              </HoverTip>
              <span className="mt-[8px] w-full truncate text-center text-[12px] font-medium leading-[16px] tracking-[0.05em] text-grey-1">{c.name}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-[6px] flex justify-center">
        <div className="flex h-[38px] items-center rounded-full border border-grey-3 bg-hex-black">
          <PageArrow back disabled={page <= 1} onClick={() => turn(page - 1)} />
          {pageNumbers(page, pages).map((n) => (
            <button key={n} type="button" data-sound="none" onClick={() => turn(n)} className={`relative mx-[2px] h-[28px] w-[24px] font-display text-[16px] tracking-[0.05em] hover:text-gold-1 ${n === page ? "text-gold-1" : "text-gold-soft"}`}>
              {n}
              {n === page && <span aria-hidden className="absolute bottom-0 left-0 h-[2px] w-full bg-gradient-to-r from-transparent via-gold-soft to-transparent opacity-70" />}
            </button>
          ))}
          <PageArrow disabled={page >= pages} onClick={() => turn(page + 1)} />
        </div>
      </div>
    </div>
  );
}

function PageArrow({ back = false, disabled, onClick }: { back?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" data-sound="none" disabled={disabled} onClick={onClick} aria-label={back ? t("Previous page") : t("Next page")} className="group/arrow m-[2px] h-[32px] w-[32px] rounded-full bg-gradient-to-b from-gold-2 to-gold-5 p-px hover:from-gold-1 hover:to-gold-3 disabled:from-grey-3 disabled:to-grey-3">
      <span className="flex h-full w-full items-center justify-center rounded-full bg-grey-4">
        <span aria-hidden className={`block h-[8px] w-[8px] border-b-2 border-r-2 border-gold-soft group-hover/arrow:border-gold-1 group-disabled/arrow:!border-grey-3 ${back ? "ml-[3px] rotate-[135deg]" : "mr-[3px] -rotate-45"}`} />
      </span>
    </button>
  );
}
