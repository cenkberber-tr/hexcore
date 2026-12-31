// Game invites on top of the social panel, as in the client (rcp-fe-lol-parties lol-parties-game-invites
// and lol-parties-game-invite): over the panel's blue video, a "Game invites" heading (with a decline-all X
// when there are several) and a 72px row for each invite: the map badge, who invites you, the
// map and the game type, with the tick and X always there. An invite slides open in
// the client's time (its "slide": 250 ms); ours is the light that then passes over a new one, once.

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { playerMenu } from "@/components/PlayerMenu";
import { Spinner } from "@/components/ui";
import { useReduceMotion } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useSummoners } from "@/hooks/useGameData";
import { errorMessage } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { restrictionText, trimRestrictions, type Restriction } from "@/lib/lobbyRules";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { usePartyLock } from "./partyLock";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const PLUGINS = "https://raw.communitydragon.org/latest/plugins";
const PARTIES = `${PLUGINS}/rcp-fe-lol-parties/global/default`;
const MODES = `${PLUGINS}/rcp-be-lol-game-data/global/default/content/src/leagueclient/gamemodeassets`;

interface ReceivedInvite {
  invitationId: string;
  state: string;
  canAcceptInvitation?: boolean;
  /** Why it can't be accepted, as for a lobby's queue. */
  restrictions?: Restriction[] | null;
  fromSummonerId?: number;
  fromSummonerName?: string;
  gameConfig?: { queueId?: number; mapId?: number; gameMode?: string; isCustom?: boolean; inviteGameType?: string };
}

/** An entry of the client's map list: one for each map and mode. */
interface MapMode {
  id: number;
  gameMode: string;
  gameMutator?: string;
  name?: string;
  /** A rotating mode: it goes by the queue's name, under its own badge. */
  isRGM?: boolean;
  locStrings?: { map_name_override?: string };
}

/** The client's map badges: a two-state sprite, the lit one on top; newer modes have a single 30px picture. */
function mapBadge(mapId: number | undefined, rotating: boolean): { url: string; single?: boolean } {
  if (!rotating) {
    if (mapId === 11) return { url: `${PARTIES}/map_sr.png` };
    if (mapId === 12) return { url: `${PARTIES}/map_ha.png` };
    if (mapId === 21) return { url: `${PARTIES}/map_21.png` };
    if (mapId === 30) return { url: `${MODES}/cherry/img/icon-v2.png`, single: true };
    if (mapId === 35) return { url: `${MODES}/gamemodecommon/img/icon-v2.png`, single: true };
  }
  return { url: `${PARTIES}/map_rgm.png` };
}

/** Until the client's map list is here. */
function mapName(mapId: number | undefined): string {
  if (mapId === 11) return t("Summoner's Rift");
  if (mapId === 12) return t("Howling Abyss");
  return "";
}

/** Invites already shown: the light is for a new one, not for the panel drawn again. */
const shown = new Set<string>();

/** A band of the client's teal light that crosses the row as the invite arrives. */
function ArrivalLight({ id }: { id: string }) {
  const [fresh] = useState(() => !shown.has(id));
  useEffect(() => void shown.add(id), [id]);
  if (!fresh) return null;
  // By CSS: under the panel's AnimatePresence the first row's own framer animations are skipped.
  return <span aria-hidden className="invite-light pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,transparent,rgb(var(--cool-lit)/0.1)_30%,rgb(var(--cool-lit)/0.5)_50%,rgb(var(--cool-lit)/0.1)_70%,transparent)]" />;
}

export function ReceivedInvites() {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data } = useLcuQuery<ReceivedInvite[]>(connected ? "/lol-lobby/v2/received-invitations" : null, {
    retry: false,
    refetchOn: ["/lol-lobby/v2/received-invitations"],
    debounce: 30,
  });
  const [answered, setAnswered] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const pending = (data ?? []).filter((i) => i.state === "Pending" && !answered.has(i.invitationId));
  const names = useSummoners(pending.map((i) => i.fromSummonerId ?? 0));
  const queues = useQueueNames();
  const { data: maps } = useLcuQuery<MapMode[]>(pending.length ? "/lol-maps/v2/maps" : null, { keep: true });
  const lock = usePartyLock();
  const reduceMotion = useReduceMotion();
  const ease = { duration: 0.25, ease: "easeInOut" as const };

  async function answer(inv: ReceivedInvite, action: "accept" | "decline") {
    setBusy(inv.invitationId);
    try {
      await lcu.post(`/lol-lobby/v2/received-invitations/${encodeURIComponent(inv.invitationId)}/${action}`);
      setAnswered((s) => new Set(s).add(inv.invitationId));
      if (action === "accept") useNav.getState().go("lobby");
    } catch (e) {
      notify.error(action === "accept" ? t("Could not accept the invite") : t("Could not decline the invite"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function declineAll() {
    for (const inv of pending) await answer(inv, "decline");
  }

  return (
    <AnimatePresence initial={false}>
      {pending.length > 0 && (
        <motion.div
          key="invites"
          initial={reduceMotion ? false : { height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={ease}
          className="relative shrink-0 overflow-hidden bg-gradient-to-b from-teal-5 to-hex-bg"
        >
          {/* The client's blue smoke behind the invites, over its still picture. It is part of the card,
              not a page's background: it plays whatever "The client's own backgrounds" says. */}
          <div aria-hidden className="absolute inset-x-0 top-1/2 -mt-[101px] h-[202px] bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/static_game_panel_bg.png)` }}>
            {!reduceMotion && <video src={`${PARTIES}/social-panel-bg-loop.webm`} autoPlay loop muted playsInline className="own-art h-full max-w-none" />}
          </div>
          <div className="relative flex max-h-[202px] flex-col">
            <div className="mt-px flex h-[32px] shrink-0 items-center pl-[9px] pr-[5px] text-grey-1">
              <div className="mr-[7px] flex min-w-0 flex-1 font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] [&:lang(tr)]:normal-case">
                <span className="truncate">{t("Game invites")}</span>
                {pending.length > 1 && <span className="pl-[5px]">({pending.length})</span>}
              </div>
              {pending.length > 1 && (
                <button
                  type="button"
                  onClick={() => void declineAll()}
                  title={t("Decline all")}
                  aria-label={t("Decline all")}
                  className="h-[18px] w-[18px] bg-gold-2 transition-colors hover:bg-gold-1 active:bg-gold-5"
                  style={{ WebkitMask: `url(${PARTIES}/clear_mask.png) no-repeat center / 18px` }}
                />
              )}
            </div>
            <div className="overflow-y-auto overflow-x-hidden">
              <AnimatePresence initial={false}>
                {pending.map((inv) => {
                  const who = names.get(inv.fromSummonerId ?? 0);
                  const name = who?.gameName || inv.fromSummonerName || "…";
                  const cfg = inv.gameConfig ?? {};
                  const queueId = cfg.queueId ?? -1;
                  const custom = cfg.isCustom || queueId <= 0;
                  const queue = queues?.get(queueId);
                  // The map's plain entry: its other looks have a mutator.
                  const entries = (maps ?? []).filter((m) => m.id === cfg.mapId && m.gameMode === cfg.gameMode);
                  const map = entries.find((m) => !m.gameMutator) ?? entries[0];
                  const rotating = !!map?.isRGM;
                  const place = (rotating && queue?.shortName) || map?.locStrings?.map_name_override || map?.name || mapName(cfg.mapId);
                  const type = cfg.gameMode === "PRACTICETOOL" ? t("Practice##invite") : custom ? t("Custom") : rotating ? t("Featured##invite") : queue?.ai ? t("Co-op vs. AI") : (queue?.description ?? "");
                  const badge = mapBadge(cfg.mapId, rotating);
                  const canAccept = inv.canAcceptInvitation !== false && !lock.accept;
                  // As the client: why it can't be accepted stands where the mode would.
                  const held = trimRestrictions(inv.restrictions)[0];
                  const why = canAccept ? "" : lock.accept ? t("On hold##invite") : held ? restrictionText(held, () => undefined, held.summonerIds?.[0] ?? 0) : t("The client doesn't allow this right now.");
                  const mine = busy === inv.invitationId;
                  return (
                    <motion.div
                      key={inv.invitationId}
                      initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 72, opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={ease}
                      className="group relative flex shrink-0 items-center overflow-hidden hover:bg-gradient-to-r hover:from-[rgb(var(--cool-lit)/0.2)] hover:to-[rgb(var(--cool-lit)/0)]"
                    >
                      {!reduceMotion && <ArrivalLight id={inv.invitationId} />}
                      <span
                        aria-hidden
                        className={`mx-[10px] h-[32px] w-[34px] shrink-0 bg-no-repeat ${badge.single && !canAccept ? "opacity-50 grayscale" : ""}`}
                        style={{
                          backgroundImage: `url(${badge.url})`,
                          backgroundSize: badge.single ? "30px 30px" : "auto 64px",
                          backgroundPosition: badge.single ? "center" : canAccept ? "center top" : "center -32px",
                        }}
                      />
                      <div className="min-w-0 flex-1 overflow-hidden leading-[16px]" onContextMenu={playerMenu({ gameName: who?.gameName, tagLine: who?.tagLine, puuid: who?.puuid })}>
                        <div className="truncate text-[14px] leading-[20px] tracking-[0.025em] text-gold-1">{name}</div>
                        {why && <div title={[type, why].filter(Boolean).join(" · ")} className="line-clamp-2 text-[12px] leading-[14px] tracking-[0.025em] text-grey-1">{why}</div>}
                        {!why && place && <div className="truncate text-[12px] tracking-[0.025em] text-grey-1">{place}</div>}
                        {!why && type && <div className="truncate text-[12px] tracking-[0.025em] text-grey-1">{type}</div>}
                      </div>
                      {mine ? (
                        // As wide as the buttons it stands for: the text beside it doesn't move.
                        <span className={`mr-[3px] flex shrink-0 justify-center ${canAccept ? "w-[60px]" : "w-[30px]"}`}>
                          <Spinner size={14} />
                        </span>
                      ) : (
                        <div className="flex shrink-0">
                          {canAccept && (
                            <button
                              type="button"
                              data-sound="acceptInvite"
                              onClick={() => void answer(inv, "accept")}
                              disabled={!!busy}
                              title={t("Accept")}
                              aria-label={t("Accept")}
                              className="h-[30px] w-[30px] shrink-0 bg-[length:30px_90px] [background-position:0_0] enabled:hover:[background-position:0_-30px] enabled:active:[background-position:0_-60px]"
                              style={{ backgroundImage: `url(${PARTIES}/bluebutton_checkmark.png)` }}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => void answer(inv, "decline")}
                            disabled={!!busy}
                            title={t("Decline")}
                            aria-label={t("Decline")}
                            className="mr-[3px] h-[30px] w-[30px] shrink-0 bg-teal-2 transition-colors hover:bg-teal-1 active:bg-teal-4"
                            style={{ WebkitMask: `url(${PARTIES}/x_mask.png) no-repeat center / 18px` }}
                          />
                        </div>
                      )}
                      {/* The client's divider under each invite, hidden on hover. */}
                      <span className="absolute bottom-0 left-[10px] right-[10px] h-px bg-teal-4 group-hover:opacity-0" />
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
