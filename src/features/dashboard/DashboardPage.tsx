import { useState } from "react";
import { Copy, Pencil, RefreshCw, VenetianMask } from "lucide-react";
import { ChampionIcon, CREST_ICON_SHARE, RankedCrest, RequiresClient, useQueueName } from "@/components/league";
import { Items, matchQueueToShopId } from "@/components/Loadout";
import { RiotIdDialog } from "@/components/RiotIdDialog";
import { GameImage, InlineError, PageHeader, Panel, Spinner } from "@/components/ui";
import { RankedQueueCard } from "@/features/lookup/PlayerProfileWidgets";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useProfileBackground } from "@/hooks/useProfileBackground";
import { ESSENCE_ICON, LEVEL_FRAME, lcuAssetUrl, levelFrameUrl, profileIconUrl, rankedWingsUrl, skinSplashUrl } from "@/lib/assets";
import { duration, formatNumber, kda, tierName, timeAgo } from "@/lib/format";
import { useChallengeTexts } from "@/lib/gameData";
import { effectiveCrest } from "@/lib/regalia";
import type {
  ChallengeSummary,
  ChatMe,
  CurrentSummoner,
  MatchHistory,
  RankedStats,
  Regalia,
  RegionLocale,
  SummonerProfile,
} from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";

const AVAILABILITY_STYLE: Record<string, { label: string; color: string }> = {
  chat: { label: tk("Online"), color: "bg-[#0acb6c]" },
  away: { label: tk("Away"), color: "bg-loss" },
  dnd: { label: tk("Away"), color: "bg-loss" },
  mobile: { label: tk("Mobile"), color: "bg-grey-2" },
  offline: { label: tk("Appear offline"), color: "bg-grey-3" },
};

function HeroAvatar({
  iconId,
  level,
  borderLevel,
  crest,
  tier,
  division,
  onClick,
}: {
  iconId: number;
  level: number;
  borderLevel: number;
  crest: string | undefined;
  tier: string | undefined;
  division?: string;
  onClick: () => void;
}) {
  const wings = crest === "ranked" && tier && tier !== "NONE" && tier !== "" ? rankedWingsUrl(tier) : null;
  const levelFrame = crest === "prestige" ? levelFrameUrl(borderLevel > 0 ? borderLevel : level) : null;
  const size = 76;
  const crestBox = size / CREST_ICON_SHARE;
  const frame = (size * 1.04) / LEVEL_FRAME.hole;
  const boxW = wings ? Math.round(size * 2.25) : levelFrame ? Math.round(size * 1.6) : size + 8;
  const boxH = wings ? size + 36 : levelFrame ? size + 24 : size + 12;

  return (
    <button
      type="button"
      onClick={onClick}
      title={t("Open Profile Studio")}
      aria-label={t("Open Profile Studio")}
      className="group relative flex shrink-0 cursor-pointer items-center justify-center"
      style={{ width: boxW, height: boxH }}
    >
      <div className="relative" style={{ width: size, height: size, marginTop: wings ? 10 : 0 }}>
        {wings ? (
          // The client's ranked crest (see RankedCrest), centred on the icon.
          <div className="absolute" style={{ left: (size - crestBox) / 2, top: (size - crestBox) / 2 }}>
            {/* No challenge crystal here: the level badge sits on that spot. */}
            <RankedCrest box={crestBox} tier={tier!} division={division}>
              <img src={profileIconUrl(iconId)} alt="" draggable={false} className="block h-full w-full rounded-full bg-hex-black transition-[filter] group-hover:brightness-110" />
            </RankedCrest>
          </div>
        ) : levelFrame ? (
          <img src={profileIconUrl(iconId)} alt="" draggable={false} className="block h-full w-full rounded-full bg-hex-black transition-[filter] group-hover:brightness-110" />
        ) : (
          <div className={`relative h-full w-full rounded-full p-[3px] ${crest === "none" || crest === "ranked" ? "" : "bg-gradient-to-b from-gold-2 to-gold-4"}`}>
            <img src={profileIconUrl(iconId)} alt="" draggable={false} className="block h-full w-full rounded-full bg-hex-black transition-[filter] group-hover:brightness-110" />
          </div>
        )}
        {levelFrame && (
          <img
            src={levelFrame}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{ width: frame, height: frame, left: size / 2 - frame / 2, top: size / 2 - frame * LEVEL_FRAME.centerY }}
          />
        )}
        {crest !== "none" && (
          <div
            className="absolute left-1/2 z-10 -translate-x-1/2 border border-gold-4 bg-hex-black px-2 py-px font-display text-[11px] font-bold text-gold-1"
            style={{ top: size - 8 }}
          >
            {level}
          </div>
        )}
      </div>
    </button>
  );
}

function ProfileHero() {
  const { data: me, error, refetch } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });
  const [renaming, setRenaming] = useState(false);
  const { data: profile } = useLcuQuery<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: challenges } = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  const { data: chat } = useLcuQuery<ChatMe>("/lol-chat/v1/me", { refetchOn: ["/lol-chat/v1/me"] });
  const { data: regalia } = useLcuQuery<Regalia>("/lol-regalia/v2/current-summoner/regalia", { refetchOn: ["/lol-regalia/v2/current-summoner/regalia"] });
  const { data: wallet } = useLcuQuery<Record<string, number>>(
    '/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence","lol_mythic_essence"]',
    { refetchOn: ["/lol-inventory/v1/wallet"] },
  );
  const texts = useChallengeTexts();

  if (error) return <InlineError message={error} />;

  const xpTotal = me ? me.xpSinceLastLevel + me.xpUntilNextLevel : 0;
  const xpPct = me && xpTotal > 0 ? (me.xpSinceLastLevel / xpTotal) * 100 : 0;

  const title = challenges?.title && challenges.title.itemId !== -1 ? texts.title(challenges.title.itemId) || challenges.title.name : null;
  const crest = effectiveCrest(regalia, profile);
  const borderLevel = (challenges as (ChallengeSummary & { prestigeCrestBorderLevel?: number }) | undefined)?.prestigeCrestBorderLevel ?? 0;
  const tokens = (challenges?.topChallenges ?? [])
    .map((c) => ({
      id: c.id ?? 0,
      name: (c.id && texts.challenge(c.id)?.name) || c.name || "",
      iconUrl: c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null,
    }))
    .filter((tok) => tok.iconUrl);

  const avail = chat ? AVAILABILITY_STYLE[chat.availability] : undefined;
  const statusMsg = chat?.statusMessage?.trim() ?? "";
  // No background chosen: the client shows the highest-mastery champion.
  const bgSkin = useProfileBackground(null, profile?.backgroundSkinId, !!profile);

  return (
    <section className="lol-panel-gold relative h-60 overflow-hidden">
      {bgSkin && (
        <GameImage
          src={skinSplashUrl(bgSkin)}
          alt={t("Profile background")}
          className="absolute inset-0 h-full w-full object-cover object-[center_25%]"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/80 to-hex-black/25" />
      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-hex-black to-transparent" />

      <div className="relative flex h-full items-center gap-6 px-7">
        {me ? (
          <>
            <HeroAvatar
              iconId={chat?.icon || me.profileIconId}
              level={me.summonerLevel}
              borderLevel={borderLevel}
              crest={crest}
              tier={regalia?.highestRankedEntry?.tier}
              division={regalia?.highestRankedEntry?.division}
              onClick={() => useNav.getState().go("profile-studio")}
            />
            <div className="min-w-0 flex-1">
              <div className="lol-eyebrow text-gold-3">{t("Summoner")}</div>
              <div className="mt-0.5 flex items-center gap-2">
                <h2 className="truncate font-display text-[30px] font-bold leading-tight text-gold-1">{me.gameName}</h2>
                <span className="text-[16px] text-grey-muted">#{me.tagLine}</span>
                <button
                  type="button"
                  className="ml-1 border border-hex-line bg-hex-black/70 p-1.5 text-grey-1 backdrop-blur-sm transition-colors hover:border-gold-5 hover:text-gold-1"
                  title={t("Copy Riot ID")}
                  aria-label={t("Copy Riot ID")}
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(`${me.gameName}#${me.tagLine}`)
                      .then(() => notify.success(t("Copied"), `${me.gameName}#${me.tagLine}`))
                      .catch(() => notify.error(t("Couldn't access the clipboard")))
                  }
                >
                  <Copy size={15} />
                </button>
                <button
                  type="button"
                  className="border border-hex-line bg-hex-black/70 p-1.5 text-grey-1 backdrop-blur-sm transition-colors hover:border-gold-5 hover:text-gold-1"
                  title={t("Open Profile Studio")}
                  aria-label={t("Open Profile Studio")}
                  onClick={() => useNav.getState().go("profile-studio")}
                >
                  <VenetianMask size={15} />
                </button>
                <button
                  type="button"
                  className="border border-hex-line bg-hex-black/70 p-1.5 text-grey-1 backdrop-blur-sm transition-colors hover:border-gold-5 hover:text-gold-1"
                  title={t("Change Riot ID")}
                  aria-label={t("Change Riot ID")}
                  onClick={() => setRenaming(true)}
                >
                  <Pencil size={15} />
                </button>
              </div>
              {title && <div className="mt-0.5 truncate text-[13px] italic text-gold-2">{title}</div>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {region && <span className="lol-chip">{region.region}</span>}
                {challenges?.overallChallengeLevel && challenges.overallChallengeLevel !== "NONE" && (
                  <span className="lol-chip border-gold-4 text-gold-2">{t("Challenge level: {level}", { level: tierName(challenges.overallChallengeLevel) })}</span>
                )}
              </div>
              {chat && (
                <div className="mt-2 flex max-w-md items-center gap-2 text-[12px]">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${avail?.color ?? "bg-grey-2"}`} />
                  <span className="shrink-0 text-grey-1">{avail ? t(avail.label) : chat.availability}</span>
                  {statusMsg && <span className="truncate italic text-grey-faint">— {statusMsg}</span>}
                </div>
              )}
              <div className="mt-3 max-w-sm">
                <div className="mb-1 flex justify-between text-[11px] text-grey-faint">
                  <span>{t("Level {n}", { n: me.summonerLevel })}</span>
                  <span>
                    {formatNumber(me.xpSinceLastLevel)} / {formatNumber(xpTotal)} XP
                  </span>
                </div>
                <div className="h-1 bg-hex-line">
                  <div className="h-full bg-gradient-to-r from-teal-3 to-teal-2" style={{ width: `${xpPct}%` }} />
                </div>
              </div>
            </div>

            {(tokens.length > 0 || wallet) && (
              <div className="hidden shrink-0 flex-col items-end justify-between gap-3 self-stretch py-5 sm:flex">
                {tokens.length > 0 && (
                  <button
                    type="button"
                    onClick={() => useNav.getState().go("profile-studio")}
                    title={t("Open Profile Studio")}
                    className="flex gap-2"
                  >
                    {tokens.slice(0, 3).map((tok) => (
                      <div key={tok.id} className="flex h-9 w-9 items-center justify-center border border-gold-5/80 bg-hex-black/75 backdrop-blur-sm transition-colors hover:border-gold-3" title={tok.name}>
                        <GameImage src={tok.iconUrl} alt={tok.name} className="h-7 w-7 object-contain" />
                      </div>
                    ))}
                  </button>
                )}
                {wallet && (
                  <button
                    type="button"
                    onClick={() => useNav.getState().go("store")}
                    title={t("Store")}
                    className="mt-auto flex items-center gap-3 border border-hex-line/80 bg-hex-black/75 px-3 py-2 text-left backdrop-blur-sm transition-colors hover:border-gold-5"
                  >
                    {/* The client's icon says which currency it is; the name is in the tooltip. */}
                    <div title={t("Blue Essence")}>
                      <div className="flex items-center gap-[6px] text-[14px] font-semibold tabular-nums text-[#7fd1ff]">
                        <img src={ESSENCE_ICON.blue} alt="" draggable={false} className="h-[15px] w-[15px] object-contain" />
                        {formatNumber(wallet.lol_blue_essence ?? 0)}
                      </div>
                    </div>
                    <div className="h-6 w-px bg-hex-line" />
                    {/* The client's icon says which currency it is; the name is in the tooltip. */}
                    <div title={t("RP")}>
                      <div className="flex items-center gap-[6px] text-[14px] font-semibold tabular-nums text-gold-1">
                        <img src={ESSENCE_ICON.rp} alt="" draggable={false} className="h-[15px] w-[15px] object-contain" />
                        {formatNumber(wallet.RP ?? 0)}
                      </div>
                    </div>
                    <div className="h-6 w-px bg-hex-line" />
                    {/* The client's icon says which currency it is; the name is in the tooltip. */}
                    <div title={t("Mythic Essence")}>
                      <div className="flex items-center gap-[6px] text-[14px] font-semibold tabular-nums text-[#c99bff]">
                        <img src={ESSENCE_ICON.mythic} alt="" draggable={false} className="h-[15px] w-[15px] object-contain" />
                        {formatNumber(wallet.lol_mythic_essence ?? 0)}
                      </div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <Spinner size={28} />
        )}
      </div>
      {me && (
        <RiotIdDialog
          open={renaming}
          current={{ gameName: me.gameName, tagLine: me.tagLine }}
          onClose={() => setRenaming(false)}
          onChanged={() => void refetch()}
        />
      )}
    </section>
  );
}

function RankedPanel() {
  const { data, error } = useLcuQuery<RankedStats>("/lol-ranked/v1/current-ranked-stats", {
    refetchOn: ["/lol-ranked/v1/current-ranked-stats"],
  });
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const solo = data?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5");
  const flex = data?.queues.find((q) => q.queueType === "RANKED_FLEX_SR");
  return (
    <Panel title={t("Ranked")} bodyClassName="grid grid-cols-1 gap-3 p-3 md:grid-cols-2">
      {error ? (
        <div className="col-span-2 p-1">
          <InlineError message={error} />
        </div>
      ) : (
        <>
          <RankedQueueCard title={t("Solo / Duo")} queue={solo} region={locale?.region} soloQueue className="min-h-[128px]" />
          <RankedQueueCard title={t("Flex 5v5")} queue={flex} className="min-h-[128px]" />
        </>
      )}
    </Panel>
  );
}

function RecentMatches() {
  const queueLabel = useQueueName();
  const { data, error, loading, refetch } = useLcuQuery<MatchHistory>(
    "/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=6",
    { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] },
  );
  const games = data?.games.games ?? [];
  return (
    <Panel
      title={t("Recent Matches")}
      bodyClassName="p-0"
      actions={
        <button className="text-grey-2 hover:text-gold-1" onClick={() => void refetch()} aria-label={t("Refresh")}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
        </button>
      }
    >
      {error && (
        <div className="p-4">
          <InlineError message={error} />
        </div>
      )}
      {!error && games.length === 0 && (
        <div className="flex h-32 items-center justify-center text-[12px] text-grey-faint">
          {loading ? <Spinner /> : t("No recent matches.")}
        </div>
      )}
      {games.map((g) => {
        const p = g.participants[0];
        if (!p) return null;
        const s = p.stats;
        const remake = g.gameDuration < 300;
        const tone = remake ? "border-l-grey-2" : s.win ? "border-l-win" : "border-l-loss";
        const openMatch = () => useNav.getState().go("player-lookup", { focusGameId: g.gameId });
        return (
          <div
            key={g.gameId}
            role="button"
            tabIndex={0}
            onClick={openMatch}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openMatch();
              }
            }}
            title={t("Show this match in Match History")}
            className={`flex w-full cursor-pointer items-center gap-4 border-b border-l-[3px] border-b-hex-line px-4 py-2.5 text-left transition-colors last:border-b-0 hover:bg-hex-raised/60 ${tone}`}
          >
            <ChampionIcon id={p.championId} size={40} />
            <div className="w-48 shrink-0">
              <div className={`font-display text-[12px] font-bold uppercase tracking-client ${remake ? "text-grey-1" : s.win ? "text-win" : "text-loss"}`}>
                {remake ? t("Remake") : s.win ? t("Victory") : t("Defeat")}
              </div>
              <div className="truncate text-[12px] text-grey-faint">{queueLabel(g.queueId, g.gameMode, g.gameType)}</div>
            </div>
            <div className="w-28 shrink-0">
              <div className="text-[13px] text-gold-1">
                {s.kills} / <span className="text-loss">{s.deaths}</span> / {s.assists}
              </div>
              <div className="text-[11px] text-grey-faint">{kda(s.kills, s.deaths, s.assists)} KDA</div>
            </div>
            <div className="w-16 shrink-0 whitespace-nowrap text-[12px] text-grey-muted">{s.totalMinionsKilled + s.neutralMinionsKilled} CS</div>
            <div className="hidden min-w-0 flex-1 items-center justify-center md:flex">
              <Items stats={s} size={24} shopId={matchQueueToShopId(g.queueId, g.gameMode)} />
            </div>
            <div className="ml-auto w-20 shrink-0 whitespace-nowrap text-right text-[12px] text-grey-faint">
              <div>{duration(g.gameDuration)}</div>
              <div>{timeAgo(g.gameCreation)}</div>
            </div>
          </div>
        );
      })}
    </Panel>
  );
}

export function DashboardPage() {
  return (
    <>
      <PageHeader title={t("Dashboard")} />
      <RequiresClient>
        <div className="flex flex-col gap-5">
          <ProfileHero />
          <RankedPanel />
          <RecentMatches />
        </div>
      </RequiresClient>
    </>
  );
}
