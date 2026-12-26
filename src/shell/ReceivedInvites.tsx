// Game invites on top of the social panel, as in the client (rcp-fe-lol-social game-panel and
// game-invite): over the panel's blue video, a "Game invites" heading (with a decline-all X
// when there are several) and a 72px row for each invite: the map badge, who invites you, the
// map and the game type. The tick and X slide in on hover, as in the client. An invite slides open in
// the client's time (its "slide": 250 ms); ours is the light that then passes over a new one, once.

import { ClientBackground } from "@/components/layout/ClientBackground";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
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

const SOCIAL = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";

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

/** The client's map badges: a two-state sprite, the lit one on top. */
function mapBadge(mapId: number | undefined): string {
  if (mapId === 11) return `${SOCIAL}/map_sr.png`;
  if (mapId === 12) return `${SOCIAL}/map_ha.png`;
  return `${SOCIAL}/map_rgm.png`;
}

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
          {/* The panel's own blue loop behind the invites. */}
          <ClientBackground>
            <video src={`${SOCIAL}/videos/socialpanel_bgloop.webm`} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />
          </ClientBackground>
          <div className="relative flex max-h-[202px] flex-col">
            <div className="mt-px flex h-[32px] shrink-0 items-center pl-[9px] pr-[5px] text-[#a09b8c]">
              <div className="mr-[7px] flex min-w-0 flex-1 font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-gold-1">
                <span className="truncate">{t("Game invites")}</span>
                {pending.length > 1 && <span className="pl-[5px]">({pending.length})</span>}
              </div>
              {pending.length > 1 && (
                <button
                  type="button"
                  onClick={() => void declineAll()}
                  title={t("Decline all")}
                  aria-label={t("Decline all")}
                  className="h-[18px] w-[18px] bg-gold-2 transition-colors hover:bg-gold-1"
                  style={{ WebkitMask: `url(${SOCIAL}/icon_declineall.png) no-repeat center / 18px` }}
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
                  const type = custom ? t("Custom") : (queues?.get(queueId)?.name ?? "");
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
                        className="mx-[10px] h-[32px] w-[34px] shrink-0 bg-[length:auto_64px] bg-no-repeat"
                        style={{ backgroundImage: `url(${mapBadge(cfg.mapId)})`, backgroundPosition: canAccept ? "center top" : "center -32px" }}
                      />
                      <div className="min-w-0 flex-1 overflow-hidden leading-[16px]">
                        <div className="truncate text-[14px] leading-[20px] tracking-[0.025em] text-gold-1">{name}</div>
                        {why && <div title={[type, why].filter(Boolean).join(" · ")} className="line-clamp-2 text-[12px] leading-[14px] tracking-[0.025em] text-[#a09b8c]">{why}</div>}
                        {!why && mapName(cfg.mapId) && (
                          <div className="truncate text-[12px] tracking-[0.025em] text-[#a09b8c] transition-colors group-hover:text-[rgb(var(--cool-lit))]">{mapName(cfg.mapId)}</div>
                        )}
                        {!why && type && <div className="truncate text-[12px] tracking-[0.025em] text-[#a09b8c] transition-colors group-hover:text-[rgb(var(--cool-lit))]">{type}</div>}
                      </div>
                      {mine ? (
                        <span className="mr-[8px] flex w-[30px] justify-center">
                          <Spinner size={14} />
                        </span>
                      ) : (
                        // The buttons slide in on hover (or keyboard focus), as in the client.
                        <div className="flex max-w-0 overflow-hidden transition-[max-width] duration-200 ease-out group-hover:max-w-[67px] group-focus-within:max-w-[67px]">
                          {canAccept && (
                            <button
                              type="button"
                              data-sound="acceptInvite"
                              onClick={() => void answer(inv, "accept")}
                              disabled={!!busy}
                              title={t("Accept")}
                              aria-label={t("Accept")}
                              className="h-[30px] w-[30px] shrink-0 bg-[length:30px_120px] [background-position:0_0] hover:[background-position:0_-30px] active:[background-position:0_-60px] disabled:[background-position:0_-90px]"
                              style={{ backgroundImage: `url(${SOCIAL}/check_circle.png)` }}
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => void answer(inv, "decline")}
                            disabled={!!busy}
                            title={t("Decline")}
                            aria-label={t("Decline")}
                            className="mr-[3px] h-[30px] w-[30px] shrink-0 bg-[rgb(var(--cool-lit))] transition-colors hover:bg-teal-1 active:bg-teal-4"
                            style={{ WebkitMask: `url(${SOCIAL}/x_mask.png) no-repeat center / 18px` }}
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
