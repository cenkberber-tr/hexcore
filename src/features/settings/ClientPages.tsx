// Settings › Client: the client's own General, Notifications, Chat & Friends, Sound and Block List
// pages. They change the client's settings, where the client keeps them. (Voice chat is in
// features/voice.)
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { User } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { FadeSwitch } from "@/components/motion";
import { ConfirmDialog, Spinner } from "@/components/ui";
import { useGameSettings, usePrefs } from "@/hooks/useClientSettings";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { anonymity, hidesEverything, hidesName, type Anonymity } from "@/lib/clientSettings";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, LcuError } from "@/lib/lcu";
import type { CurrentSummoner } from "@/lib/types";
import { BLOCKED, type BlockedPlayer } from "@/shell/BlockedPlayers";
import { notify } from "@/stores/notifications";
import { t, useLang } from "@/i18n";
import { GameRepair } from "./GameRepair";
import { Check, Drop, Line, Section, SETTINGS_ART, Slide, useReset, WebLink } from "./clientParts";

/* ---------------------------------------------------------------- */
/* General                                                           */
/* ---------------------------------------------------------------- */

interface Experience {
  potatoModeEnabled: boolean;
  motionEffectsDisabled: boolean;
  closeLeagueClientDuringGame: boolean;
  abilityPreviewsDisabled: boolean;
}

const PRIVACY_VIEW = "/lol-summoner-profiles/v1/get-privacy-view";
const PROFILE_PRIVACY = "/lol-summoner/v1/current-summoner/profile-privacy";
const NAMES = { section: "HUD", key: "HidePlayerNames" };

export function GeneralPage() {
  const ux = usePrefs<Experience>("local", "lol-user-experience", 3);
  const video = usePrefs<{ ZoomScale: number }>("local", "video", 1);
  const account = usePrefs<{ uploadCrashReports: boolean }>("account", "lol-general", 1);
  const { data: abilityTips } = useLcuQuery<boolean>("/lol-client-config/v3/client-config/lol.client_settings.champ_select.enable_ability_previews", { retry: false, keep: true });
  const { data: verified } = useLcuQuery<{ success?: boolean }>("/lol-account-verification/v1/is-verified", { retry: false, keep: true });
  const { data: privacy, refetch: refetchPrivacy } = useLcuQuery<{ enabledState?: string; setting?: string }>(PROFILE_PRIVACY, { retry: false, keep: true, refetchOn: [PROFILE_PRIVACY] });
  const lang = useLang();
  const v = ux.values;
  const zoom = video.values.ZoomScale ?? 1;

  const saveUx = ux.save;
  const saveVideo = video.save;
  const saveAccount = account.save;
  useReset(
    useCallback(
      () =>
        Promise.all([
          saveUx({ potatoModeEnabled: false, motionEffectsDisabled: false, closeLeagueClientDuringGame: false, abilityPreviewsDisabled: false }),
          saveVideo({ ZoomScale: 1 }),
          saveAccount({ uploadCrashReports: true }),
        ]),
      [saveUx, saveVideo, saveAccount],
    ),
  );

  async function setPrivate(on: boolean) {
    try {
      await lcu.put(PROFILE_PRIVACY, on ? "PRIVATE" : "PUBLIC");
    } catch (e) {
      notify.error(t("Couldn't save the client's setting"), errorMessage(e));
    }
    await refetchPrivacy();
  }

  return (
    <>
      <Section title={t("Interface")} first>
        <Check
          id="lowSpec"
          label={t("Enable Low Spec Mode")}
          tip={t("Lowers visual quality in parts of the client but can make it much faster. Turn it on if the client stutters or lags.")}
          checked={!!v.potatoModeEnabled}
          onChange={(on) => void ux.save({ potatoModeEnabled: on })}
        />
        <Check
          id="motionEffects"
          label={t("Disable Interactive Background Effects")}
          tip={t("Takes the depth motion out of the client's pictures. Turn it on if these effects bother you or make the client stutter.")}
          note={t("Recommended for Low Spec Mode")}
          checked={!!v.motionEffectsDisabled}
          onChange={(on) => void ux.save({ motionEffectsDisabled: on })}
        />
        <Check
          id="closeDuringGame"
          label={t("Close Client During Game")}
          tip={t("Can help the game run better, but the end of game screens load later. Only worth it if the game itself stutters or lags.")}
          note={t("Recommended for Low Spec Mode")}
          checked={!!v.closeLeagueClientDuringGame}
          onChange={(on) => void ux.save({ closeLeagueClientDuringGame: on })}
        />
        {abilityTips && (
          <Check
            id="abilityTips"
            label={t("Disable Champion Ability Tooltips")}
            tip={t("Removes the client's own tooltips over abilities in champion select. Turn it on if it stutters or lags.")}
            checked={!!v.abilityPreviewsDisabled}
            onChange={(on) => void ux.save({ abilityPreviewsDisabled: on })}
          />
        )}
        <ClientWindowSize zoom={zoom} onChange={(z) => void video.save({ ZoomScale: z })} />
      </Section>
      <Section title={t("System")}>
        <Line id="conduct">
          <div className="mb-[2px] text-[12px] text-grey-1">{t("League Code of Conduct")}</div>
          <WebLink
            url={
              lang === "tr"
                ? "https://tr.leagueoflegends.com/tr-tr/event/league-of-legends-davranis-kurallari/"
                : "https://na.leagueoflegends.com/en-us/event/league-of-legends-code-of-conduct"
            }
          >
            {t("View on the web")}
          </WebLink>
        </Line>
        <Check
          id="crashReports"
          label={t("Automatically Send Crash Reports")}
          tip={t("After a crash, troubleshooting data is collected and sent to Riot automatically.")}
          checked={account.values.uploadCrashReports ?? true}
          onChange={(on) => void account.save({ uploadCrashReports: on })}
        />
        {privacy?.enabledState === "ENABLED" && (
          <Check
            id="privateProfile"
            label={t("Make my profile private")}
            tip={t("Other players can't see your rank, match history and stats, or spectate your games.")}
            checked={privacy.setting === "PRIVATE"}
            onChange={(on) => void setPrivate(on)}
          />
        )}
      </Section>
      <GameRepair />
      <StreamerMode />
      {verified && (
        <Line id="verification">
          <div className="mb-[2px] text-[12px] text-grey-1">{t("Account Verification")}</div>
          <div className="flex items-center gap-[12px]">
            <span className="flex items-center gap-[6px] font-display text-[14px] font-bold uppercase leading-[20px] tracking-[0.05em] text-gold-1">
              <img src={`${SETTINGS_ART}/${verified.success ? "green_check_mark" : "red_x_mark"}.png`} alt="" className="h-[16px] w-[16px] object-contain" />
              {verified.success ? t("Verified") : t("Not verified")}
            </span>
            <WebLink url="https://account.riotgames.com">{t("Account Management")}</WebLink>
          </div>
        </Line>
      )}
    </>
  );
}

/** The client's window in its own three sizes; a larger one it is at already shows too. */
function ClientWindowSize({ zoom, onChange }: { zoom: number; onChange: (zoom: number) => void }) {
  const [fits, setFits] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!isTauri()) return;
    void invoke<{ size: string; fits: boolean }[]>("window_sizes")
      .then((list) => setFits(Object.fromEntries(list.map((o) => [o.size, o.fits]))))
      .catch(() => undefined);
  }, []);
  const zooms = [0.8, 1, 1.25];
  if (!zooms.includes(zoom)) zooms.push(zoom);
  const size = (z: number, by: string) => `${Math.round(1280 * z)}${by}${Math.round(720 * z)}`;
  return (
    <Drop
      id="clientWindow"
      label={t("Window Size")}
      note={t("Ctrl+Up and Ctrl+Down change it too, while Hexcore is in the client.")}
      value={String(zoom)}
      options={zooms.map((z) => ({ value: String(z), label: size(z, " x "), disabled: z !== zoom && fits[size(z, "x")] === false }))}
      onChange={(z) => onChange(Number(z))}
    />
  );
}

function StreamerMode() {
  const game = useGameSettings();
  const { data: view, refetch } = useLcuQuery<Anonymity>(PRIVACY_VIEW, { retry: false, keep: true, refetchOn: [PRIVACY_VIEW] });
  const [draft, setDraft] = useState<Anonymity | null>(null);
  // Once the client says the same, its word counts: it can be changed there too.
  useEffect(() => {
    if (draft && view && hidesName(view) === hidesName(draft) && hidesEverything(view) === hidesEverything(draft)) setDraft(null);
  }, [draft, view]);
  const now = draft ?? view;
  const everything = hidesEverything(now);
  const name = hidesName(now);
  async function save(next: Anonymity) {
    setDraft(next);
    try {
      // The client takes it as text, not as an object.
      await lcu.post("/lol-summoner-profiles/v1/pco/privacy", JSON.stringify(next));
      await refetch();
    } catch (e) {
      notify.error(t("Couldn't save the client's setting"), errorMessage(e));
      setDraft(null);
    }
  }
  return (
    <Section title={t("Streamer Mode")}>
      <Check
        id="hideNames"
        label={t("Hide All Names (Only For Me)")}
        tip={t("In your game, every player name on the scoreboard, in chat, announcements and health bars becomes the champion's name. Others still see your name.")}
        note={t("Hides game names for anyone in your current game")}
        checked={!!game.get(NAMES)}
        onChange={(on) => game.set(NAMES, on)}
      />
      <Check
        id="hideMyName"
        label={t("Hide My Name From Everyone")}
        tip={t("Hides your name in champion select, on the loading screen and in game, and the others' names from you. Only during a game; your party still sees it.")}
        note={t("Hides your game name for all other players during active games")}
        checked={name}
        onChange={(on) => void save(anonymity(on, false))}
      />
      <Check
        id="hideMyInfo"
        label={t("Hide My Identifying Info From Everyone")}
        tip={t("Also hides your mastery score, challenges, title, profile icon and ranked border in champion select, on the loading screen and in game, and the others' from you. Only during a game; your party still sees them.")}
        note={t("Hides your game name and other identifying information during active games")}
        checked={everything}
        onChange={(on) => void save(anonymity(on, on))}
      />
    </Section>
  );
}

/* ---------------------------------------------------------------- */
/* Notifications, Chat & Friends                                     */
/* ---------------------------------------------------------------- */

interface Notices {
  disableEsportsNotifications: boolean;
  blockNonFriendGameInvites: boolean;
  disableCollectionsNotifications: boolean;
}

export function NotificationsPage() {
  const { values, save } = usePrefs<Notices>("account", "lol-notifications", 1);
  useReset(useCallback(() => save({ disableEsportsNotifications: false, blockNonFriendGameInvites: false, disableCollectionsNotifications: false }), [save]));
  return (
    <Section first>
      <Check id="esportsNotices" label={t("Disable Esports notifications")} checked={!!values.disableEsportsNotifications} onChange={(on) => void save({ disableEsportsNotifications: on })} />
      <Check id="friendInvites" label={t("Allow game invites only from friends")} checked={!!values.blockNonFriendGameInvites} onChange={(on) => void save({ blockNonFriendGameInvites: on })} />
      <Check
        id="collectionPips"
        label={
          <>
            {t("Disable the Collection's marks for newly acquired content")} <span className="text-gold-3">●</span>
          </>
        }
        checked={!!values.disableCollectionsNotifications}
        onChange={(on) => void save({ disableCollectionsNotifications: on })}
      />
    </Section>
  );
}

interface ChatPrefs {
  chatFilterDisabled: boolean;
  linkClickWarningEnabled: boolean;
  moreUnreadsEnabled: boolean;
  friendRequestToastsDisabled: boolean;
}

export function ChatPage() {
  const { values, save } = usePrefs<ChatPrefs>("account", "lol-chat", 1);
  const { save: saveGame } = useGameSettings();
  // The filter is one switch for the client's chat and the game's.
  const filter = useCallback((on: boolean) => Promise.all([save({ chatFilterDisabled: !on }), saveGame({ Chat: { EnableChatFilter: on ? 1 : 0 } })]), [save, saveGame]);
  useReset(useCallback(() => Promise.all([filter(true), save({ linkClickWarningEnabled: true, moreUnreadsEnabled: true, friendRequestToastsDisabled: false })]), [filter, save]));
  return (
    <Section first>
      <Check id="chatFilter" label={t("Enable Language Filter")} checked={!values.chatFilterDisabled} onChange={(on) => void filter(on)} />
      <Check id="linkWarning" label={t("Warn Me When I Click A Link In Chat")} checked={values.linkClickWarningEnabled ?? true} onChange={(on) => void save({ linkClickWarningEnabled: on })} />
      <Check id="moreUnread" label={t("Display the More Unread Bar")} checked={values.moreUnreadsEnabled ?? true} onChange={(on) => void save({ moreUnreadsEnabled: on })} />
      <Check id="friendToasts" label={t("Show Me New Friend Request Toasts")} checked={!values.friendRequestToastsDisabled} onChange={(on) => void save({ friendRequestToastsDisabled: !on })} />
      <div className="mt-[20px]">
        <WebLink url="https://account.riotgames.com">{t("Account Management")}</WebLink>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------- */
/* Sound                                                             */
/* ---------------------------------------------------------------- */

const SOUND = {
  masterSoundEnabled: true,
  masterVolume: 100,
  sfxEnabled: true,
  sfxVolume: 100,
  ambientSfxEnabled: true,
  pickChampVoEnabled: true,
  banChampVoEnabled: true,
  musicEnabled: true,
  musicVolume: 100,
  championSelectionMusicEnabled: true,
  ambienceMusicEnabled: true,
  clientAmbienceMusicEnabled: true,
  loginMusicEnabled: true,
};
type SoundPrefs = typeof SOUND & { voiceEnabled: boolean; voiceVolume: number };

/** Champion voices follow the effects, at half their volume, as in the client. */
function withVoices(change: Partial<SoundPrefs>): Partial<SoundPrefs> {
  const out = { ...change };
  if (change.sfxEnabled !== undefined) out.voiceEnabled = change.sfxEnabled;
  if (change.sfxVolume !== undefined) out.voiceVolume = change.sfxVolume / 2;
  return out;
}

export function SoundPage() {
  const { values, save } = usePrefs<SoundPrefs>("local", "lol-audio", 5);
  const v = { ...SOUND, ...values };
  const set = (change: Partial<SoundPrefs>) => void save(withVoices(change));
  useReset(useCallback(() => save(withVoices(SOUND)), [save]));
  const off = !v.masterSoundEnabled;
  const noSfx = off || !v.sfxEnabled;
  const noMusic = off || !v.musicEnabled;
  return (
    <Section first>
      <Check id="clientSound" label={t("Enable Sound")} checked={v.masterSoundEnabled} onChange={(on) => set({ masterSoundEnabled: on })} className="mb-[9px]" />
      <Slide value={v.masterVolume} label={(n) => t("Overall Volume: {n}", { n })} onSave={(n) => set({ masterVolume: n })} disabled={off} />
      <div className="ml-[25px]">
        <Check id="clientSfx" label={t("Enable SFX")} checked={v.sfxEnabled} onChange={(on) => set({ sfxEnabled: on })} disabled={off} className="mb-[9px]" />
        <div className="mb-[20px] ml-[10px]">
          <Slide value={v.sfxVolume} label={(n) => t("SFX Volume: {n}", { n })} onSave={(n) => set({ sfxVolume: n })} disabled={noSfx} width={361} className="mb-[10px]" />
          <Check label={t("Play Ambient Sounds")} checked={v.ambientSfxEnabled} onChange={(on) => set({ ambientSfxEnabled: on })} disabled={noSfx} className="mb-[10px]" />
          <Check label={t("Play Pick Quotes")} checked={v.pickChampVoEnabled} onChange={(on) => set({ pickChampVoEnabled: on })} disabled={noSfx} className="mb-[10px]" />
          <Check label={t("Play Ban Quotes")} checked={v.banChampVoEnabled} onChange={(on) => set({ banChampVoEnabled: on })} disabled={noSfx} className="mb-[10px]" />
        </div>
        <Check id="clientMusic" label={t("Enable Music")} checked={v.musicEnabled} onChange={(on) => set({ musicEnabled: on })} disabled={off} className="mb-[9px]" />
        <div className="ml-[10px]">
          <Slide value={v.musicVolume} label={(n) => t("Music Volume: {n}", { n })} onSave={(n) => set({ musicVolume: n })} disabled={noMusic} width={361} className="mb-[10px]" />
          <Check label={t("Play Champion Select Music")} checked={v.championSelectionMusicEnabled} onChange={(on) => set({ championSelectionMusicEnabled: on })} disabled={noMusic} className="mb-[10px]" />
          <Check label={t("Play Lobby/Post-game Music")} checked={v.ambienceMusicEnabled} onChange={(on) => set({ ambienceMusicEnabled: on })} disabled={noMusic} className="mb-[10px]" />
          <Check label={t("Play Home Screen Music")} checked={v.clientAmbienceMusicEnabled} onChange={(on) => set({ clientAmbienceMusicEnabled: on })} disabled={noMusic} className="mb-[10px]" />
          <Check label={t("Play Login Music")} checked={v.loginMusicEnabled} onChange={(on) => set({ loginMusicEnabled: on })} disabled={noMusic} className="mb-[10px]" />
        </div>
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------- */
/* Block List                                                        */
/* ---------------------------------------------------------------- */

// Not by the computer's language: in Turkish "I" and "i" would be two letters.
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function BlockListPage() {
  const { data, refetch, loading } = useLcuQuery<BlockedPlayer[]>(BLOCKED, { retry: false, keep: true, refetchOn: [BLOCKED] });
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { retry: false, keep: true });
  const list = Array.isArray(data) ? data : [];
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);

  function ask() {
    const gameName = name.trim();
    const tagLine = tag.trim().replace(/^#/, "");
    const problem =
      gameName.length < 3
        ? t("Player name is too short")
        : !tagLine
          ? t("Tagline is missing")
          : me && same(gameName, me.gameName ?? "") && same(tagLine, me.tagLine ?? "")
            ? t("You can't block yourself.")
            : list.some((p) => same(p.gameName, gameName) && same(p.gameTag, tagLine))
              ? t("You have already blocked {name}", { name: `${gameName}#${tagLine}` })
              : null;
    if (problem) notify.error(problem);
    else setAsking(`${gameName}#${tagLine}`);
  }

  async function block(id: string) {
    setBusy(true);
    try {
      const found = await lcu.get<{ summonerId: number; puuid: string }>(`/lol-summoner/v1/summoners?name=${encodeURIComponent(id)}`);
      await lcu.post(BLOCKED, { summonerId: found.summonerId, puuid: found.puuid });
      setName("");
      setTag("");
      notify.success(t("Player blocked"), id);
      await refetch();
    } catch (e) {
      notify.error(t("Could not block the player"), e instanceof LcuError && e.status === 404 ? t("There is no player called {name}.", { name: id }) : errorMessage(e));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  async function unblock(p: BlockedPlayer) {
    setUnblocking(p.puuid);
    try {
      await lcu.del(`${BLOCKED}/${encodeURIComponent(p.id ?? p.puuid)}`);
      await refetch();
    } catch (e) {
      notify.error(t("Could not unblock the player"), errorMessage(e));
    } finally {
      setUnblocking(null);
    }
  }

  const last = asking ?? `${name}#${tag}`;
  return (
    <div className="text-[12px] text-grey-1">
      <Line id="blockList" className="mb-[25px] border-b border-grey-3 pb-[25px]">
        <div className="mb-[10px]">{t("Enter a player to block")}</div>
        <form
          className="flex items-center gap-[8px]"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
        >
          <span className="flex h-[32px] w-[366px] items-center border border-gold-5 bg-black px-[7px] transition-colors duration-150 focus-within:border-gold-3 hover:border-gold-3">
            <input className="h-full min-w-0 flex-[2] bg-transparent text-[12px] text-gold-1 outline-none placeholder:text-grey-1" value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder={t("Player Name")} aria-label={t("Player Name")} spellCheck={false} autoComplete="off" />
            <span className="mx-[5px] text-[14px] font-bold text-gold-1">#</span>
            <input className="h-full min-w-0 flex-1 bg-transparent text-[12px] text-gold-1 outline-none placeholder:text-grey-1" value={tag} maxLength={6} onChange={(e) => setTag(e.target.value)} placeholder={t("Tagline")} aria-label={t("Tagline")} spellCheck={false} autoComplete="off" />
          </span>
          <button type="submit" className="lol-btn h-[32px] min-w-[96px] shrink-0" disabled={busy || !name.trim()}>
            {t("Block")}
          </button>
        </form>
      </Line>
      <FadeSwitch id={list.length ? "list" : "empty"}>
        {list.length ? (
          <>
            <div className="mb-[10px]">{t("Click on a player to unblock them from your list.")}</div>
            <div className="flex flex-wrap">
              {list.map((p) => (
                <button key={p.puuid} type="button" disabled={unblocking !== null} onClick={() => void unblock(p)} className="group flex w-1/2 items-center py-[8px] pr-[15px] text-left">
                  {p.icon > 0 ? (
                    <SummonerIcon id={p.icon} size={30} />
                  ) : (
                    <span className="flex h-[30px] w-[30px] shrink-0 items-end justify-center overflow-hidden rounded-full border-2 border-grey-2 text-grey-2">
                      <User size={22} fill="currentColor" strokeWidth={1} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 pl-[10px]">
                    <span className="block truncate text-[13px] leading-[18px] text-gold-soft transition-colors duration-150 group-hover:text-gold-1">{p.gameName || p.name || t("Unknown player")}</span>
                    <span className="block truncate leading-[16px] text-grey-2 transition-colors duration-150 group-hover:text-grey-1">#{p.gameTag}</span>
                  </span>
                  {unblocking === p.puuid ? (
                    <Spinner size={16} />
                  ) : (
                    <span className="h-[18px] w-[18px] shrink-0 bg-gold-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100" style={{ WebkitMask: `url(${SETTINGS_ART}/x_mask.png) no-repeat center / contain` }} />
                  )}
                </button>
              ))}
            </div>
          </>
        ) : loading && !data ? null : (
          <div className="flex flex-col items-center pt-[40px] text-center">
            <img src={`${SETTINGS_ART}/poro_smile.png`} alt="" className="mb-[16px] h-[96px] w-[102px]" />
            {t("Nothing to see here. Your block list is empty.")}
          </div>
        )}
      </FadeSwitch>
      <ConfirmDialog open={asking !== null} title={t("Block {name}?", { name: last })} name={last} confirmLabel={t("Block")} danger busy={busy} onCancel={() => setAsking(null)} onConfirm={() => asking && void block(asking)}>
        {t("They leave your friends list and can't message you, add you or invite you.")}
      </ConfirmDialog>
    </div>
  );
}
