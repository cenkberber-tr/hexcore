import { useEffect, useRef, useState } from "react";
import { Check, CircleOff, EyeOff, Shield, Trash2, X } from "lucide-react";
import { CustomProfileTab } from "./CustomProfileTab";
import { effectiveCrest } from "@/lib/regalia";
import { useChallengeTexts, useGameData, useIconNames } from "@/lib/gameData";
import { useConnection } from "@/stores/connection";
import { useProfileKeep } from "@/stores/profileKeep";
import type { Preset } from "@/stores/presets";
import type { SummonerProfile } from "@/lib/types";
import { RequiresClient } from "@/components/RequiresClient";
import { BackgroundPicker, IconPicker, useOwnedIconIds, WarmBackgrounds } from "@/components/pickers";
import { ClientImg, ConfirmDialog, GameImage, InlineError, Notice, PageHeader, Section, Spinner, Tabs } from "@/components/ui";
import { ChallengesTab } from "@/features/customization/ChallengesTab";
import { ChatRankPanel, HoverScoresPanel, IdentityTab } from "@/features/customization/IdentityTab";
import { useCurrentProfile } from "@/hooks/useCurrentProfile";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { LEVEL_FRAME, lcuAssetUrl, levelFrameUrl, profileIconUrl, rankedWingsUrl, skinSplashUrl, WINGS_GEOMETRY } from "@/lib/assets";
import { errorMessage, timeAgo } from "@/lib/format";
import { applyLayout } from "@/lib/profileLayout";
import { applyProfile, describeFields, PartialApplyError } from "@/lib/profileActions";
import type { ChallengeSummary, CurrentSummoner, Regalia } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { usePreviewExtras, type TokenPreview } from "@/stores/previewExtras";
import { useProfileHistory, type ProfileSnapshot } from "@/stores/profileHistory";
import { localeTag, t, tk } from "@/i18n";
import { Collapse, FadeSwitch, useReduceMotion } from "@/components/motion";
import { useAnimatedSkins } from "@/lib/animatedSkins";
import { useSessionState } from "@/stores/sessionState";

type Tab = "icons" | "backgrounds" | "status" | "challenges" | "identity" | "history" | "custom";

const AVAILABILITY: { id: string; label: string; color: string; glow: string }[] = [
  { id: "chat", label: tk("Online"), color: "bg-[#0acb6c]", glow: "shadow-[0_0_8px_rgba(10,203,108,0.65)]" },
  { id: "away", label: tk("Away"), color: "bg-loss", glow: "shadow-[0_0_8px_rgba(209,54,57,0.65)]" },
  { id: "mobile", label: tk("Mobile"), color: "bg-grey-2", glow: "" },
  { id: "offline", label: tk("Appear offline"), color: "bg-grey-3", glow: "" },
];

/* ---------------------------------------------------------------- */
/* Live preview                                                      */
/* ---------------------------------------------------------------- */

/**
 * Icon with the frame other players see: the winged ranked crest of your
 * highest rank, the level frame for your level, or nothing.
 */
function ProfileAvatar({
  iconId,
  level,
  borderLevel,
  crest,
  tier,
  onIcon,
  onFrame,
}: {
  onIcon: () => void;
  onFrame: () => void;
  iconId: number;
  level: number;
  /** Level frame the player picked in the client (0 = their current level). */
  borderLevel: number;
  crest: string | undefined;
  tier: string | undefined;
}) {
  const wings = crest === "ranked" && tier && tier !== "NONE" && tier !== "" ? rankedWingsUrl(tier) : null;
  const levelFrame = crest === "prestige" ? levelFrameUrl(borderLevel > 0 ? borderLevel : level) : null;
  // One fixed icon size and position for every frame, like the client: only
  // the frame around it changes, so switching frames never moves the icon.
  const size = 80;
  // Size the wings so their hollow ring sits exactly on the icon's edge.
  const w = (size * 1.06) / WINGS_GEOMETRY.holeWidth;
  const h = w / WINGS_GEOMETRY.aspect;
  const frame = (size * 1.04) / LEVEL_FRAME.hole;
  return (
    <div className="relative" style={{ width: size, height: size, marginBottom: 6 }}>
      {wings || levelFrame ? (
        <ClientImg src={profileIconUrl(iconId)} alt="" draggable={false} className="block h-full w-full rounded-full bg-hex-black" />
      ) : (
        // Ranked frame without a rank (or no frame at all): the client draws nothing around the icon.
        <div className={`relative h-full w-full rounded-full p-[3px] ${crest === "none" || crest === "ranked" ? "" : "bg-gradient-to-b from-gold-2 to-gold-4"}`}>
          <ClientImg src={profileIconUrl(iconId)} alt="" draggable={false} className="block h-full w-full rounded-full bg-hex-black" />
        </div>
      )}
      {wings && (
        <img
          src={wings}
          alt=""
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{ width: w, height: h, left: size / 2 - w / 2, top: size / 2 - h * WINGS_GEOMETRY.centerY }}
        />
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
      {/* Click targets: a ring just around the icon opens Frame & Banner (the
          frame images themselves are mostly empty space over the background),
          and the icon itself opens Icons. */}
      {(wings || levelFrame) && (
        <button
          type="button"
          aria-label={t("Change frame and banner")}
          title={t("Change frame and banner")}
          className="absolute z-[5] rounded-full transition-[background-color] hover:bg-gold-3/10"
          style={{ width: size * 1.55, height: size * 1.55, left: size / 2 - size * 0.775, top: size / 2 - size * 0.775 }}
          onClick={(e) => {
            e.stopPropagation();
            onFrame();
          }}
        />
      )}
      <button
        type="button"
        aria-label={t("Change icon")}
        title={t("Change icon")}
        className="absolute inset-0 z-10 rounded-full transition-[background-color] hover:bg-white/10"
        onClick={(e) => {
          e.stopPropagation();
          onIcon();
        }}
      />
      {crest !== "none" && (
        // Below the level frame's bottom ornament, or on the icon's edge otherwise.
        <div
          className="absolute left-1/2 z-10 -translate-x-1/2 border border-gold-4 bg-hex-black px-2 py-px font-display text-[11px] font-bold text-gold-1"
          style={{ top: size - 8 }}
        >
          {level}
        </div>
      )}
    </div>
  );
}

function ProfilePreview({
  me,
  draft,
  summary,
  regalia,
  profileRecord,
  onOpen,
}: {
  me: CurrentSummoner;
  draft: ProfileSnapshot;
  summary: ChallengeSummary | undefined;
  regalia: Regalia | undefined;
  profileRecord: SummonerProfile | undefined;
  onOpen: (tab: Tab) => void;
}) {
  const extras = usePreviewExtras();
  const texts = useChallengeTexts();
  const avail = AVAILABILITY.find((a) => a.id === draft.availability);

  // Drafts from the Challenges / Frame tabs win over the live values.
  const liveTokens: TokenPreview[] = (summary?.topChallenges ?? []).map((c) => ({
    id: c.id ?? 0,
    name: (c.id && texts.challenge(c.id)?.name) || c.name || "",
    iconUrl: c.levelToIconPath && c.currentLevel ? lcuAssetUrl(c.levelToIconPath[c.currentLevel]) : null,
  }));
  const tokens = extras.tokens ?? liveTokens;
  const title = extras.titleName !== undefined ? extras.titleName : summary?.title && summary.title.itemId !== -1 ? texts.title(summary.title.itemId) || summary.title.name : null;
  const crest = extras.crestType ?? effectiveCrest(regalia, profileRecord);
  const bannerHidden = extras.bannerHidden ?? summary?.bannerId === "2";
  const crestLabel = crest === "ranked" ? t("Ranked crest") : crest === "none" ? t("No frame") : t("Level crest");

  const reduceMotion = useReduceMotion();
  const moving = useAnimatedSkins().get(draft.backgroundSkinId);
  const hotspot = "cursor-pointer transition-[filter] hover:brightness-125";

  return (
    <div className="lol-panel-gold relative flex min-h-[320px] flex-1 flex-col overflow-hidden">
      {/* Background: click to pick another one */}
      <div className="relative min-h-0 flex-1">
        {/* The background is its own layer, so only hovering it (not the icon or
            text on top) lights it up, like the frame and icon do. */}
        <div className="group absolute inset-0 cursor-pointer overflow-hidden" onClick={() => onOpen("backgrounds")} title={t("Change background")}>
          <GameImage
            key={draft.backgroundSkinId}
            src={moving?.splash ?? skinSplashUrl(draft.backgroundSkinId)}
            alt={t("Background preview")}
            className="absolute inset-0 h-full w-full object-cover object-[center_20%] transition-[filter] duration-200 group-hover:brightness-125"
          />
          {moving && !reduceMotion && (
            <video
              key={moving.video}
              src={moving.video}
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              onPlaying={(e) => e.currentTarget.classList.remove("opacity-0")}
              className="absolute inset-0 h-full w-full object-cover object-[center_20%] opacity-0 transition-[opacity,filter] duration-300 group-hover:brightness-125"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-hex-black via-hex-black/45 to-transparent" />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center px-4 pb-4 [&>*]:pointer-events-auto">
          <div onClick={(e) => e.stopPropagation()}>
            <ProfileAvatar
              onIcon={() => onOpen("icons")}
              onFrame={() => onOpen("identity")}
              iconId={draft.iconId}
              level={me.summonerLevel}
              borderLevel={(summary as (ChallengeSummary & { prestigeCrestBorderLevel?: number }) | undefined)?.prestigeCrestBorderLevel ?? 0}
              crest={crest}
              tier={regalia?.highestRankedEntry?.tier}
            />
          </div>
          <div className="mt-5 max-w-full truncate font-display text-[20px] font-bold text-gold-1">{me.gameName}</div>
          <div
            className={`text-[12px] ${title ? "italic text-gold-3" : "text-grey-faint"} ${hotspot}`}
            title={t("Change title")}
            onClick={(e) => {
              e.stopPropagation();
              onOpen("challenges");
            }}
          >
            {title ?? `#${me.tagLine}`}
          </div>
          <div className="lol-divider my-2 w-40" />
          {/* Challenge tokens */}
          <div
            className={`mt-2 flex gap-2 ${hotspot}`}
            title={t("Change challenge tokens")}
            onClick={(e) => {
              e.stopPropagation();
              onOpen("challenges");
            }}
          >
            {[0, 1, 2].map((i) => {
              const tok = tokens[i];
              return (
                <div key={i} className="flex h-8 w-8 items-center justify-center border border-gold-5/70 bg-hex-black/70" title={tok?.name}>
                  {tok?.iconUrl ? <GameImage src={tok.iconUrl} alt={tok.name} className="h-7 w-7 object-contain" /> : null}
                </div>
              );
            })}
          </div>
          {/* Frame and banner */}
          <div
            className={`mt-2 flex max-w-full flex-wrap justify-center gap-1.5 ${hotspot}`}
            title={t("Change frame and banner")}
            onClick={(e) => {
              e.stopPropagation();
              onOpen("identity");
            }}
          >
            {crest && (
              <span className="lol-chip h-5 border-gold-5 text-gold-3">
                {crest === "none" ? <CircleOff size={9} /> : <Shield size={9} />} {crestLabel}
              </span>
            )}
            {bannerHidden && (
              <span className="lol-chip h-5 border-gold-5 text-gold-3">
                <EyeOff size={9} /> {t("Hidden banner")}
              </span>
            )}
          </div>
        </div>
      </div>
      {/* Status: always visible, click to edit */}
      <div
        className={`flex shrink-0 items-center gap-3 border-t border-gold-5 bg-hex-black px-4 py-2.5 ${hotspot}`}
        onClick={() => onOpen("status")}
        title={t("Change status")}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${avail?.color ?? "bg-grey-2"}`} />
        <div className="min-w-0">
          <div className="text-[12px] text-gold-1">{avail ? t(avail.label) : draft.availability}</div>
          <div className="truncate text-[12px] italic text-grey-faint">{draft.statusMessage || t("No status message")}</div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Editors                                                           */
/* ---------------------------------------------------------------- */

function StatusEditor({
  draft,
  onStatusChange,
  onStatusBlur,
  onStatusClear,
  onAvailabilityChange,
}: {
  draft: ProfileSnapshot;
  onStatusChange: (msg: string) => void;
  onStatusBlur: () => void;
  onStatusClear: () => void;
  onAvailabilityChange: (availability: string) => void;
}) {
  const epoch = useConnection((x) => x.epoch);
  const activeAvail = AVAILABILITY.find((a) => a.id === draft.availability);

  return (
    <div className="flex flex-col gap-[24px]">
      <Section
        title={t("Availability")}
        actions={
          activeAvail && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-gold-2">
              <span className={`h-2 w-2 rounded-full ${activeAvail.color}`} />
              {t(activeAvail.label)}
            </span>
          )
        }
      >
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {AVAILABILITY.map((a) => {
            const selected = draft.availability === a.id;
            return (
              <button
                key={a.id}
                type="button"
                className="lol-card flex items-center justify-between gap-1.5 px-2.5 py-2.5 text-left"
                data-selected={selected}
                onClick={() => onAvailabilityChange(a.id)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.color} ${selected ? a.glow : ""}`} />
                  <span className={`truncate text-[12.5px] ${selected ? "font-medium text-gold-1" : "text-grey-1"}`}>{t(a.label)}</span>
                </span>
                {selected && <Check size={13} className="shrink-0 text-gold-2" />}
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        title={t("Status message")}
        actions={
          <div className="flex items-center gap-3">
            <span className="text-[11px] tabular-nums text-grey-2">{t("{n} characters", { n: draft.statusMessage.length })}</span>
            {draft.statusMessage.length > 0 && (
              <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={onStatusClear}>
                <X size={12} /> {t("Clear")}
              </button>
            )}
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        {/* No length limit: the client accepts long messages (479 characters tested). */}
        <textarea
          className="lol-input h-20 min-h-[72px] resize-y py-2.5 leading-relaxed"
          placeholder={t("What are you up to?")}
          value={draft.statusMessage}
          onChange={(e) => onStatusChange(e.target.value)}
          onBlur={onStatusBlur}
        />
      </Section>

      {/* The client forgets these when it closes, so they start over with it. */}
      <ChatRankPanel key={`rank-${epoch}`} />
      <HoverScoresPanel key={`scores-${epoch}`} />
    </div>
  );
}

function HistoryList({ onRestore }: { onRestore: (s: ProfileSnapshot) => void }) {
  const { entries, remove, clear } = useProfileHistory();
  const [confirmClear, setConfirmClear] = useState(false);
  const icons = useIconNames();
  const { data: skins } = useGameData<Record<string, { name: string; tilePath?: string }>>("skins.json");
  if (entries.length === 0)
    return <div className="py-10 text-center text-[12px] text-grey-faint">{t("Each time you apply changes, your previous profile is saved here.")}</div>;
  return (
    <div className="flex flex-col">
      <div className="flex justify-end pb-[8px]">
        <button className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirmClear(true)}>
          <Trash2 size={12} /> {t("Clear all")}
        </button>
      </div>
      {entries.map((e) => {
        const title = e.label ? e.label.charAt(0).toLocaleUpperCase(localeTag()) + e.label.slice(1) : e.label;
        const avail = AVAILABILITY.find((a) => a.id === e.availability);
        const skin = skins?.[String(e.backgroundSkinId)];
        return (
          <div key={e.at} className="flex items-center gap-[14px] border-b border-gold-5/40 px-[4px] py-[9px] transition-colors duration-150 last:border-0 hover:bg-grey-4/40">
            {/* The background with the icon on it, as they stood. */}
            <span className="pic-wait h-[46px] w-[76px] shrink-0 bg-hex-black">
              <GameImage eager src={skin?.tilePath ? lcuAssetUrl(skin.tilePath) : null} alt="" className="absolute inset-0 h-full w-full border border-gold-5 object-cover object-top" />
              <ClientImg src={profileIconUrl(e.iconId)} alt="" className="absolute bottom-[-3px] right-[-5px] h-[26px] w-[26px] rounded-full border border-gold-4 bg-hex-black" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] text-gold-1">{title}</div>
              <div className="flex items-center gap-1.5 truncate text-[11px] text-grey-faint">
                <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${avail?.color ?? "bg-grey-2"}`} />
                <span>{avail ? t(avail.label) : e.availability}</span>
                <span>·</span>
                <span className="truncate" title={`${icons?.get(e.iconId) ?? e.iconId} · ${skin?.name ?? e.backgroundSkinId}`}>
                  {icons?.get(e.iconId) ?? t("Icon {n}", { n: e.iconId })} · {skin?.name ?? t("Skin {n}", { n: e.backgroundSkinId })}
                </span>
                {e.statusMessage && (
                  <>
                    <span>·</span>
                    <span className="truncate italic">“{e.statusMessage}”</span>
                  </>
                )}
                <span className="shrink-0">· {timeAgo(e.at)}</span>
              </div>
            </div>
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => onRestore(e)}>
              {t("Load")}
            </button>
            <button className="p-1 text-grey-2 hover:text-loss" onClick={() => remove(e.at)} aria-label={t("Delete entry")}>
              <Trash2 size={14} />
            </button>
          </div>
        );
      })}
      <ConfirmDialog
        open={confirmClear}
        title={t("Clear history?")}
        confirmLabel={t("Clear all")}
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          clear();
          setConfirmClear(false);
        }}
      >
        {t("All {n} saved profiles will be removed from this computer. Your in-game profile isn't affected.", { n: entries.length })}
      </ConfirmDialog>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function Studio() {
  const { me: meData, current, error: loadError, refetch } = useCurrentProfile();
  const summaryQ = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  const regaliaQ = useLcuQuery<Regalia>("/lol-regalia/v2/current-summoner/regalia");
  const profileRecordQ = useLcuQuery<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });
  const keep = useProfileKeep();
  const [includeStatus, setIncludeStatus] = useState(false);
  const [includeLayout, setIncludeLayout] = useState(true);
  const [loadedPresetId, setLoadedPresetId] = useState<string | null>(null);
  const ownedIcons = useOwnedIconIds();
  const record = useProfileHistory((s) => s.record);
  const clearExtras = usePreviewExtras((s) => s.clear);

  const [tab, setTab] = useSessionState<Tab>("profile.tab", "icons");
  // The backgrounds are fetched ahead once the open tab has had its moment.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWarm(true), 1200);
    return () => window.clearTimeout(id);
  }, []);
  const [draft, setDraft] = useState<ProfileSnapshot | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const liveRef = useRef<ProfileSnapshot | null>(null);
  liveRef.current = current;
  const applyChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef(0);
  const statusTypingRef = useRef(false);
  const statusTimerRef = useRef<number | undefined>(undefined);

  // Follow the live profile unless the user is mid-typing a status message.
  useEffect(() => {
    if (!current) return;
    setDraft((d) => {
      if (!d || !statusTypingRef.current) return current;
      return { ...current, statusMessage: d.statusMessage };
    });
  }, [current]);

  useEffect(() => () => window.clearTimeout(statusTimerRef.current), []);

  // Live challenge/frame values may have changed in their tabs; refresh on tab switch.
  const { refetch: refetchSummary } = summaryQ;
  const { refetch: refetchRegalia } = regaliaQ;
  const { refetch: refetchProfileRecord } = profileRecordQ;
  useEffect(() => {
    void refetchSummary();
    void refetchRegalia();
    void refetchProfileRecord();
  }, [tab, refetchSummary, refetchRegalia, refetchProfileRecord]);
  useEffect(() => clearExtras, [clearExtras]);

  const header = <PageHeader title={t("Profile Studio")} subtitle={t("Customize your icon, background and status — changes apply to your client right away.")} />;
  if (loadError)
    return (
      <>
        {header}
        <InlineError message={loadError} />
      </>
    );
  if (!meData || !current || !draft)
    return (
      <>
        {header}
        <div className="flex h-64 items-center justify-center">
          <Spinner size={28} />
        </div>
      </>
    );

  const me: CurrentSummoner = meData;
  const iconNotOwned = !!ownedIcons && !ownedIcons.has(draft.iconId);
  const showKeep = iconNotOwned || keep.chatIconId !== null;

  function applyImmediate(patch: Partial<ProfileSnapshot>): Promise<void> {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setApplyError(null);
    pendingCountRef.current += 1;
    setApplying(true);

    const job = applyChainRef.current.then(async () => {
      const base = liveRef.current;
      try {
        // Inside the try, so the pending count below is lowered even when there is nothing to apply to.
        if (!base) return;
        const done = await applyProfile(base, patch);
        if (done.length > 0) {
          liveRef.current = { ...base, ...patch };
          record(base, t("Before changing {fields}", { fields: describeFields(done) }));
          notify.success(t("Profile updated"), t("Applied: {fields}", { fields: describeFields(done) }));
          await refetch();
        }
      } catch (e) {
        const partial = e instanceof PartialApplyError ? e.applied : [];
        setApplyError(e instanceof Error ? e.message : String(e));
        if (base && partial.length) record(base, t("Before partial change ({fields})", { fields: describeFields(partial) }));
        notify.error(t("Could not apply all changes"), e instanceof Error ? e.message : undefined);
        await refetch();
      } finally {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        if (pendingCountRef.current === 0) setApplying(false);
      }
    });

    applyChainRef.current = job;
    return job;
  }

  const handleStatusChange = (statusMessage: string) => {
    statusTypingRef.current = true;
    setDraft((d) => (d ? { ...d, statusMessage } : d));
    window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => {
      statusTypingRef.current = false;
      if (liveRef.current && statusMessage !== liveRef.current.statusMessage) {
        void applyImmediate({ statusMessage });
      }
    }, 650);
  };

  const flushStatus = () => {
    window.clearTimeout(statusTimerRef.current);
    statusTypingRef.current = false;
    if (draft && liveRef.current && draft.statusMessage !== liveRef.current.statusMessage) {
      void applyImmediate({ statusMessage: draft.statusMessage });
    }
  };

  const clearStatus = () => {
    window.clearTimeout(statusTimerRef.current);
    statusTypingRef.current = false;
    if ((draft && draft.statusMessage !== "") || (liveRef.current && liveRef.current.statusMessage !== "")) {
      void applyImmediate({ statusMessage: "" });
    }
  };

  const loadPreset = (p: Preset) => {
    setLoadedPresetId(p.id);
    setIncludeStatus(p.statusMessage !== undefined);
    void applyImmediate({
      iconId: p.iconId,
      backgroundSkinId: p.backgroundSkinId,
      ...(p.statusMessage !== undefined ? { statusMessage: p.statusMessage } : {}),
    });
    const { layout } = p;
    if (!layout) return;
    // After the icon and background, in the same line of changes.
    applyChainRef.current = applyChainRef.current.then(async () => {
      setApplying(true);
      try {
        await applyLayout(layout);
        await Promise.all([refetchSummary(), refetchRegalia(), refetchProfileRecord()]);
      } catch (e) {
        notify.error(t("Could not change the border, banner, title or tokens"), errorMessage(e));
      } finally {
        if (pendingCountRef.current === 0) setApplying(false);
      }
    });
  };

  const iconBanner = (
    <Collapse open={showKeep}>
      <div className="mb-3 flex flex-col gap-2">
        {iconNotOwned && (
          <Notice>
            {t("You don't own this icon. Friends will see it in chat, the friends list and hover cards, but your profile page keeps your current icon.")}
          </Notice>
        )}
        <label
          className="flex items-start gap-2 border border-hex-line bg-hex-black/50 px-3 py-2 text-[12px] text-grey-muted"
          title={t("Riot doesn't store unowned icons, so the client drops it when you log in again.")}
        >
          <input type="checkbox" className="mt-0.5" checked={keep.keepChatIcon} onChange={(e) => keep.set({ keepChatIcon: e.target.checked })} />
          <span>{t("Re-apply this icon automatically after each login (while Hexcore is running)")}</span>
        </label>
      </div>
    </Collapse>
  );

  return (
    <>
    {/* No page title (the sub-tab says where you are): the layout fits the page without scrolling.
        Fixed height: the editor scrolls inside its panel, the profile card on the left stays. */}
    <div className="-mb-5 grid h-[calc(100vh-138px)] min-h-[400px] grid-cols-[320px_minmax(0,1fr)] gap-5">
      {/* Left: preview. */}
      <div className="relative flex min-h-0 flex-col gap-3 pb-5">
        {/* Changes being sent to the client (the title row that showed this is gone). */}
        {applying && (
          <span className="absolute right-[10px] top-[10px] z-10">
            <Spinner size={14} />
          </span>
        )}
        <ProfilePreview
          me={me}
          draft={draft}
          summary={summaryQ.data}
          regalia={regaliaQ.data}
          profileRecord={profileRecordQ.data}
          onOpen={setTab}
        />
        {applyError && (
          <div className="shrink-0">
            <InlineError message={applyError} />
          </div>
        )}
      </div>

      {/* Right: editors */}
      <div className="flex min-h-0 min-w-0 flex-col">
        <Tabs<Tab>
          className="gap-x-3.5 [&_.lol-tab]:px-0.5 [&_.lol-tab]:text-[11px]"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "icons", label: t("Icons") },
            { id: "backgrounds", label: t("Backgrounds") },
            { id: "status", label: t("Status") },
            { id: "challenges", label: t("Challenges") },
            { id: "identity", label: t("Frame & Banner") },
            { id: "history", label: t("History") },
            { id: "custom", label: t("Custom Profile") },
          ]}
        />
        <FadeSwitch id={tab} className="min-h-0 flex-1 overflow-y-auto pb-5 pr-1 pt-5 [scrollbar-gutter:stable]">
          {tab === "icons" && <IconPicker value={draft.iconId} onPick={(iconId) => void applyImmediate({ iconId })} banner={iconBanner} />}
          {tab === "backgrounds" && <BackgroundPicker value={draft.backgroundSkinId} onPick={(backgroundSkinId) => void applyImmediate({ backgroundSkinId })} />}
          {tab === "status" && (
            <StatusEditor
              draft={draft}
              onStatusChange={handleStatusChange}
              onStatusBlur={flushStatus}
              onStatusClear={clearStatus}
              onAvailabilityChange={(availability) => void applyImmediate({ availability })}
            />
          )}
          {tab === "custom" && (
            <CustomProfileTab
              draft={draft}
              includeStatus={includeStatus}
              onIncludeStatus={setIncludeStatus}
              includeLayout={includeLayout}
              onIncludeLayout={setIncludeLayout}
              loadedId={loadedPresetId}
              onLoad={loadPreset}
            />
          )}
          {tab === "challenges" && <ChallengesTab />}
          {tab === "identity" && <IdentityTab />}
          {tab === "history" && (
            <HistoryList
              onRestore={(s) =>
                void applyImmediate({
                  iconId: s.iconId,
                  backgroundSkinId: s.backgroundSkinId,
                  statusMessage: s.statusMessage,
                  availability: s.availability,
                })
              }
            />
          )}
        </FadeSwitch>
      </div>
      {warm && tab !== "backgrounds" && <WarmBackgrounds />}
    </div>
    </>
  );
}

export default function ProfileStudioPage() {
  return (
    <RequiresClient
      fallbackHeader={<PageHeader title={t("Profile Studio")} subtitle={t("Customize your icon, background and status — changes apply to your client right away.")} />}
    >
      <Studio />
    </RequiresClient>
  );
}
