// "Customize Your Identity", the window the client opens from the banner on Profile › Overview, at
// its own sizes: the banner as it will look on the left, and the tabs on the right for icons,
// borders, challenge tokens, titles and banners.
//
// As in the client, choices show on the banner at once and are saved when the window closes (the X,
// Escape or a click outside). Ours besides: "Undo changes", emptying a token slot (its x, or a
// right click), and three tabs after the client's five whose choices apply at once: backgrounds, status
// and saved looks (all that Profile Studio had).
import { ArtBack } from "@/components/ArtBack";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { DURATION, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { WarmBackgrounds } from "@/components/pickers";
import { useCurrentProfile } from "@/hooks/useCurrentProfile";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import type { CollectionChallenge } from "@/lib/challengeCollection";
import { parseSelected } from "@/lib/challengePrefs";
import { errorMessage } from "@/lib/format";
import { useChallengeTexts } from "@/lib/gameData";
import { inventoryDate, placeToken, saveIdentity, toSlots, type BannerEntry, type IdentityDraft, type IdentityTitle, type Tokens } from "@/lib/identity";
import { effectiveCrest } from "@/lib/regalia";
import { playSound } from "@/lib/sounds";
import type { ChallengeSummary, ChatMe, CurrentSummoner, InventoryItem, Regalia, SummonerProfile } from "@/lib/types";
import { applyProfile, describeFields, PartialApplyError } from "@/lib/profileActions";
import { applyLayout, type ProfileLayout } from "@/lib/profileLayout";
import { notify } from "@/stores/notifications";
import { useProfileHistory, type ProfileSnapshot } from "@/stores/profileHistory";
import { useProfileKeep } from "@/stores/profileKeep";
import { challengeIcon } from "@/lib/progression";
import { t, tk } from "@/i18n";
import { CollectionContext } from "../challenges/parts";
import { useCollectionValue } from "../challenges/useCollectionValue";
import { BANNER_ART, CrestArt, useBannerCatalog } from "./art";
import { BannersTab } from "./BannersTab";
import { BordersTab } from "./BordersTab";
import { IconsTab } from "./IconsTab";
import { CopyGlyph } from "@/components/CopyGlyph";
import { useBackground } from "../BackgroundDialog";
import { copyRiotId } from "../copyRiotId";
import { identityOpened } from "../identityNews";
import { art, isNew, List, Pip, useLastSeen, type SeenTab } from "./parts";
import { SavedTab } from "./SavedTab";
import { StatusTab } from "./StatusTab";
import { TitlesTab } from "./TitlesTab";
import { TokensTab } from "./TokensTab";

export type IdentityTab = "icons" | "borders" | "tokens" | "titles" | "banners" | "backgrounds" | "status" | "saved";

const TABS: { id: IdentityTab; label: string }[] = [
  { id: "icons", label: tk("Icons") },
  { id: "borders", label: tk("Borders") },
  { id: "tokens", label: tk("Tokens") },
  { id: "titles", label: tk("Titles") },
  { id: "banners", label: tk("Banners") },
  { id: "backgrounds", label: tk("Backgrounds") },
  { id: "status", label: tk("Status") },
  { id: "saved", label: tk("Saved##looks") },
];
/** The client's own tabs come first; ours stand behind a line. */
const CLIENTS = 5;

const PREVIEWS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/videos/challenges/customizer";
type Flash = { key: number; file: string; x: number; y: number };

const noop = () => undefined;

/** `tab`: the tab to open on, null while closed. */
export function IdentityDialog({ tab, onClose }: { tab: IdentityTab | null; onClose: () => void }) {
  // The tab stays known while the window fades out.
  const last = useRef<IdentityTab>("icons");
  if (tab) last.current = tab;
  const save = useRef<() => void>(noop);
  const close = useCallback(() => {
    save.current();
    onClose();
  }, [onClose]);
  return (
    <Modal open={tab !== null} onClose={close} label={t("Customize Your Identity")} className="h-[552px] w-[957px]">
      <Body first={last.current} onClose={close} saver={save} />
    </Modal>
  );
}

function Body({ first, onClose, saver }: { first: IdentityTab; onClose: () => void; saver: React.MutableRefObject<() => void> }) {
  const me = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner").data;
  const regalia = useLcuQuery<Regalia & { lastSeasonHighestRank?: string }>("/lol-regalia/v2/current-summoner/regalia").data;
  const profile = useLcuQuery<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile").data;
  const summary = useLcuQuery<ChallengeSummary & { prestigeCrestBorderLevel?: number }>("/lol-challenges/v1/summary-player-data/local-player").data;
  const challenges = useLcuQuery<Record<string, CollectionChallenge>>("/lol-challenges/v1/challenges/local-player").data;
  const icons = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/SUMMONER_ICON").data;
  const titles = useLcuQuery<IdentityTitle[]>("/lol-challenges/v2/titles/local-player").data;
  const banners = useLcuQuery<Record<string, BannerEntry>>("/lol-regalia/v3/inventory/REGALIA_BANNER").data;
  const chat = useLcuQuery<ChatMe>("/lol-chat/v1/me").data;
  const { current, refetch } = useCurrentProfile();
  const chatIcon = useProfileKeep((s) => s.chatIconId);
  const list = useMemo(() => Object.values(challenges ?? {}), [challenges]);
  const collection = useCollectionValue(list, { openRequirements: noop, goTo: noop });
  const texts = useChallengeTexts();

  const [tab, setTab] = useState<IdentityTab>(first);
  useEffect(() => void identityOpened(), []);
  const [draft, setDraft] = useState<IdentityDraft>({});
  const [slot, setSlot] = useState(0);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const live = useRef(current);
  live.current = current;
  // The backgrounds are fetched ahead once the open tab has had its moment.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWarm(true), 1200);
    return () => window.clearTimeout(id);
  }, []);
  // What applies at once goes one after the other.
  const line = useRef<Promise<void>>(Promise.resolve());
  const applyNow = (patch: Partial<ProfileSnapshot>, layout?: ProfileLayout) => {
    line.current = line.current.then(async () => {
      const base = live.current;
      if (!base) return;
      const keep = (fields: string[]) => useProfileHistory.getState().record(base, t("Before changing {fields}", { fields: describeFields(fields) }));
      try {
        const done = await applyProfile(base, patch);
        if (done.length) keep(done);
        if (layout) await applyLayout(layout);
      } catch (e) {
        if (e instanceof PartialApplyError && e.applied.length) keep(e.applied);
        notify.error(t("Could not apply all changes"), errorMessage(e));
      }
      await refetch();
    });
  };
  /** A whole look: what was chosen before it no longer counts. */
  const wear = (patch: Partial<ProfileSnapshot>, layout?: ProfileLayout) => {
    setDraft({});
    applyNow(patch, layout);
  };
  const still = useReduceMotion();
  const fade = useTransition(DURATION.fade);

  // Saved once, as the window closes, or when the page under it goes away.
  const pending = useRef<IdentityDraft>({});
  pending.current = draft;
  const saved = useRef<IdentityDraft>();
  const store = useCallback(async () => {
    const d = pending.current;
    if (saved.current === d || !Object.keys(d).length) return;
    saved.current = d;
    const base = live.current;
    await saveIdentity(d);
    if (base && d.iconId !== undefined && d.iconId !== base.iconId) useProfileHistory.getState().record(base, t("Before changing {fields}", { fields: describeFields(["icon"]) }));
  }, []);
  useEffect(() => {
    const save = () => void store().catch((e) => notify.error(t("Could not save your identity"), errorMessage(e)));
    saver.current = save;
    return () => {
      save();
      saver.current = noop;
    };
  }, [saver, store]);

  // The title worn: yours, or one only chat shows.
  const mine = titles?.find((x) => x.itemId === summary?.title?.itemId)?.contentId ?? "";
  const isMine = (id: string) => !id || !titles || titles.some((x) => x.contentId === id);
  const inChat = chat?.lol?.playerTitleSelected ?? "";
  const titleKey = draft.chatTitle ?? (isMine(inChat) ? mine : inChat);
  const borrowed = !isMine(titleKey);
  const allTitles = useLcuQuery<Record<string, IdentityTitle>>(borrowed ? "/lol-challenges/v2/titles/all" : null).data;

  const seen: Record<SeenTab, [number | null, () => void]> = { icons: useLastSeen("icons"), tokens: useLastSeen("tokens"), titles: useLastSeen("titles"), banners: useLastSeen("banners") };
  const fresh: Partial<Record<IdentityTab, boolean>> = {
    icons: icons?.some((i) => isNew(inventoryDate(i.purchaseDate), seen.icons[0])),
    tokens: list.some((c) => c.currentLevel !== "NONE" && isNew(c.currentLevelAchievedTime, seen.tokens[0])),
    titles: titles?.some((x) => isNew(inventoryDate(x.purchaseDate), seen.titles[0])),
    banners: Object.values(banners ?? {}).some((b) => isNew(inventoryDate(b.purchaseDate), seen.banners[0])),
  };

  if (!me || !regalia || !profile || !summary)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );

  const now = {
    // One you don't own is only in chat.
    iconId: draft.iconId ?? (chatIcon !== null && chat?.icon === chatIcon ? chatIcon : me.profileIconId),
    crest: draft.crest?.type ?? effectiveCrest(regalia, profile),
    borderLevel: draft.crest?.level ?? (summary.prestigeCrestBorderLevel || me.summonerLevel),
    bannerId: draft.bannerId ?? (summary.bannerId || "1"),
    tokens: draft.tokens ?? toSlots(parseSelected(summary.selectedChallengesString)),
  };
  const pastRank = regalia.lastSeasonHighestRank && regalia.lastSeasonHighestRank !== "NONE" ? regalia.lastSeasonHighestRank : null;
  const rank = regalia.highestRankedEntry;

  const choose = (change: IdentityDraft, file: string, x: number, y: number) => {
    setDraft((d) => ({ ...d, ...change }));
    if (still) return;
    playSound("identityFlash");
    setFlash((f) => ({ key: (f?.key ?? 0) + 1, file, x, y }));
  };
  const setTokens = (tokens: Tokens) => setDraft((d) => ({ ...d, tokens }));
  const worn = titleKey ? (borrowed ? Object.values(allTitles ?? {}) : titles)?.find((x) => x.contentId === titleKey) : undefined;
  const titleName = worn ? texts.title(worn.itemId) || worn.name : "";
  const pickTitle = (title: IdentityTitle | null, owned: boolean) => {
    // One you don't own leaves the profile's as it is.
    const change = { chatTitle: title?.contentId ?? "", titleId: owned ? (title?.itemId ?? -1) : undefined };
    if (title) choose(change, "preview-title", 98, 327);
    else setDraft((d) => ({ ...d, ...change }));
  };

  return (
    <CollectionContext.Provider value={collection}>
      <div className="absolute inset-0 overflow-hidden bg-hex-black">
        {/* The banner as it will look: the client's 196 px column, hung 80 px above the window. */}
        <div className="absolute left-[22px] top-0 h-full w-[196px]">
          <BannerPreview id={now.bannerId} tier={pastRank} />
          <button type="button" onClick={() => setTab("banners")} aria-label={t("Banners")} data-sound="none" className="absolute inset-x-0 top-0 h-[510px]" />
          <button type="button" onClick={() => setTab(tab === "icons" ? "borders" : "icons")} aria-label={t("Icons")} data-sound="none" className="group absolute left-[48px] top-[155px] flex h-[100px] w-[100px] items-center justify-center">
            <CrestArt iconId={now.iconId} level={now.borderLevel} crest={now.crest} tier={rank?.tier} division={rank?.division} crystal={summary.overallChallengeLevel} />
          </button>
          <button type="button" onClick={() => copyRiotId(me)} title={t("Copy Riot ID")} className="group/copy absolute inset-x-[10px] top-[288px] flex items-center justify-center gap-[5px] font-display text-[16px] leading-[20px] tracking-[0.0375em] text-gold-1">
            <span className="truncate">{me.gameName}</span>
            <span className="shrink-0 text-grey-1 transition-colors group-hover/copy:text-gold-1">
              <CopyGlyph />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("titles")}
            data-sound="none"
            className={`absolute inset-x-[10px] top-[313px] h-[20px] truncate text-center font-body text-[14px] leading-[20px] tracking-[0.025em] transition-colors ${tab === "titles" ? "text-gold-2" : "text-grey-1"}`}
          >
            {titleName}
          </button>
          <div className="absolute left-[18px] top-[345px] flex w-[160px] justify-evenly">
            <Slots
              tokens={now.tokens}
              byId={collection.byId}
              slot={tab === "tokens" ? slot : null}
              size={46}
              onSlot={(i) => {
                setTab("tokens");
                setSlot(i);
              }}
              onClear={(i) => setTokens(placeToken(now.tokens, i, null))}
            />
          </div>
          {flash && <Preview key={flash.key} flash={flash} onEnd={() => setFlash(null)} />}
        </div>

        <div className="absolute left-[255px] top-0 flex h-full w-[700px] flex-col">
          <h3 className="ml-[8px] mt-[-2px] h-[55px] shrink-0 font-display text-[18px] font-bold leading-[70px] tracking-[0.05em] text-gold-1">{t("Customize Your Identity")}</h3>
          <nav className="mb-[17px] ml-[-4px] flex h-[25px] shrink-0">
            {TABS.map(({ id, label }, i) => (
              <Fragment key={id}>
              {i === CLIENTS && <span aria-hidden className="mx-[8px] h-[12px] w-px shrink-0 self-center bg-grey-3" />}
              <button
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`client-caps relative px-[11px] font-display text-[12px] font-bold leading-[25px] tracking-[0.075em] transition-colors ${tab === id ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}
              >
                {t(label)}
                <span aria-hidden className={`absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,rgb(var(--gold-2)),transparent)] transition-opacity duration-200 ${tab === id ? "opacity-100" : "opacity-0"}`} />
                {fresh[id] && tab !== id && <Pip className="right-[-1px] top-[8px]" />}
              </button>
              </Fragment>
            ))}
          </nav>
          <FadeSwitch id={tab} className="flex min-h-0 flex-1 flex-col">
            {tab === "icons" && <IconsTab owned={icons} value={now.iconId} seen={seen.icons} onPick={(iconId) => choose({ iconId }, "preview-icon", 98, 198)} />}
            {tab === "borders" && (
              <BordersTab
                level={me.summonerLevel}
                rank={rank}
                crest={now.crest}
                borderLevel={now.borderLevel}
                onPick={(crest) => (crest.type === "none" ? setDraft((d) => ({ ...d, crest })) : choose({ crest }, crest.type === "ranked" ? "preview-border-ranked" : "preview-border", 98, 199))}
              />
            )}
            {tab === "tokens" && (
              <TokensTab
                list={list}
                tokens={now.tokens}
                slot={slot}
                seen={seen.tokens}
                slots={<Slots tokens={now.tokens} byId={collection.byId} slot={slot} size={36} onSlot={setSlot} onClear={(i) => setTokens(placeToken(now.tokens, i, null))} />}
                onPick={(id) => choose({ tokens: placeToken(now.tokens, slot, id) }, "preview-token", [48, 100, 150][slot]!, 369)}
              />
            )}
            {tab === "titles" && <TitlesTab owned={titles} value={titleKey} borrowed={borrowed} seen={seen.titles} onPick={pickTitle} onReset={() => setDraft((d) => ({ ...d, titleId: undefined, chatTitle: mine }))} />}
            {tab === "banners" && <BannersTab all={banners} pastRank={pastRank} value={now.bannerId} seen={seen.banners} onPick={(bannerId) => choose({ bannerId }, "preview-banner", 98, 240)} />}
            {tab === "backgrounds" && <BackgroundsTab />}
            {tab === "status" && (
              <List at={0}>
                <div className="pb-[20px] pr-[20px]">{current ? <StatusTab live={current} onApply={applyNow} /> : <Spinner />}</div>
              </List>
            )}
            {tab === "saved" && (
              <List at={0}>
                <div className="pb-[20px] pr-[20px]">
                  {current ? (
                    <SavedTab
                      look={{ ...current, iconId: now.iconId }}
                      settle={async () => {
                        await store();
                        setDraft({});
                      }}
                      loadedId={loadedId}
                      onLoad={(p) => {
                        setLoadedId(p.id);
                        wear({ iconId: p.iconId, backgroundSkinId: p.backgroundSkinId, ...(p.statusMessage === undefined ? {} : { statusMessage: p.statusMessage }) }, p.layout);
                      }}
                      onRestore={(s) => wear({ iconId: s.iconId, backgroundSkinId: s.backgroundSkinId, statusMessage: s.statusMessage, availability: s.availability })}
                    />
                  ) : (
                    <Spinner />
                  )}
                </div>
              </List>
            )}
          </FadeSwitch>
        </div>

        <AnimatePresence>
          {Object.keys(draft).length > 0 && (
            <motion.button
              key="undo"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fade}
              onClick={() => setDraft({})}
              className="absolute right-[44px] top-[9px] font-body text-[12px] leading-[20px] tracking-[0.025em] text-grey-1 transition-colors hover:text-gold-1"
            >
              {t("Undo changes")}
            </motion.button>
          )}
        </AnimatePresence>
        {warm && tab !== "backgrounds" && <WarmBackgrounds />}
        <button type="button" onClick={onClose} aria-label={t("Close")} className="absolute right-[11px] top-[9px] flex h-[20px] w-[20px] items-center justify-center text-grey-1 transition-colors hover:text-gold-1">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    </CollectionContext.Provider>
  );
}

/** Ours: the skin behind your profile. */
function BackgroundsTab() {
  const { picker, toggle } = useBackground();
  return (
    <List at={0}>
      <div className="pb-[20px] pr-[20px]">
        <div className="mb-[12px]">{toggle}</div>
        {picker}
      </div>
    </List>
  );
}

/** Crossfades from one banner to the next. */
function BannerPreview({ id, tier }: { id: string; tier: string | null }) {
  const { picture } = useBannerCatalog();
  const url = picture(id, tier);
  const fade = useTransition(DURATION.size);
  const scale = 196 / BANNER_ART.body;
  return (
    <AnimatePresence initial={false}>
      {url && (
        <motion.img
          key={url}
          src={url}
          alt=""
          draggable={false}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="pointer-events-none absolute max-w-none"
          style={{ width: BANNER_ART.width * scale, height: BANNER_ART.height * scale, left: -BANNER_ART.left * scale, top: 592 - 80 - BANNER_ART.tip * scale }}
        />
      )}
    </AnimatePresence>
  );
}

/** The client's flash over what was just changed. */
function Preview({ flash, onEnd }: { flash: Flash; onEnd: () => void }) {
  return (
    <video
      src={`${PREVIEWS}/${flash.file}.webm`}
      autoPlay
      muted
      playsInline
      disablePictureInPicture
      onEnded={onEnd}
      onError={onEnd}
      className="pointer-events-none absolute max-w-none -translate-x-1/2 -translate-y-1/2"
      style={{ left: flash.x, top: flash.y }}
    />
  );
}

/** The three token slots, on the banner and beside the search. */
function Slots({ tokens, byId, slot, size, onSlot, onClear }: { tokens: Tokens; byId: Map<number, CollectionChallenge>; slot: number | null; size: 46 | 36; onSlot: (i: number) => void; onClear: (i: number) => void }) {
  return (
    <>
      {tokens.map((id, i) => {
        const c = id === null ? undefined : byId.get(id);
        const icon = c && challengeIcon(c);
        const picture = icon ? lcuAssetUrl(icon) : null;
        const chosen = slot === i;
        return (
          <span key={i} className="group/slot relative block shrink-0" style={{ width: size, height: size }}>
            <button
              type="button"
              onClick={() => onSlot(i)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (c) onClear(i);
              }}
              aria-pressed={chosen}
              aria-label={c ? c.name : t("Empty slot")}
              className={`relative isolate flex h-full w-full items-center justify-center rounded-full transition-shadow duration-200 ${chosen && size === 46 ? "shadow-[0_0_34px_rgb(var(--gold-2))]" : ""}`}
            >
              <ArtBack src={art(chosen ? "challenges-shared/next-token-border.svg" : "challenges-shared/icon_background.png")} className="theme-art bg-contain" />
              {picture && <GameImage key={picture} src={picture} alt="" className={size === 46 ? "h-[40px] w-[40px] object-contain" : "h-[28px] w-[28px] object-contain"} />}
            </button>
            {c && (
              <button
                type="button"
                onClick={() => onClear(i)}
                title={t("Empty this slot")}
                aria-label={t("Empty this slot")}
                className="absolute -right-[3px] -top-[3px] flex h-[16px] w-[16px] items-center justify-center rounded-full border border-gold-4 bg-hex-black text-gold-soft opacity-0 transition-[opacity,color] hover:text-gold-1 focus-visible:opacity-100 group-hover/slot:opacity-100"
              >
                <X size={9} strokeWidth={3} />
              </button>
            )}
          </span>
        );
      })}
    </>
  );
}

