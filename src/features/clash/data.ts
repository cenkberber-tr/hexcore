// Clash's live state from the client, one place for every tab, the sub-tab row and the invites in
// the social column; and what the player can do. The Debug window's samples stand in for the client:
// nothing is sent then.
import { useCallback, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { currentTournament, fromLive, needsPhone, type Bracket, type ClashPlayer, type PastRun, type PlayerState, type Roster, type StateInfo, type Tournament, type TournamentSummary, type Winner } from "@/lib/clash";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { t, useLang } from "@/i18n";
import type { ClashSample } from "./sample";

const API = "/lol-clash/v1";
const PHONE = "/lol-account-verification/v1/is-verified";
export const CLASH_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images";
export const CLASH_ICON = `${CLASH_ART}/hub/clash-logo.svg`;

export const useClashSample = create<{ sample: ClashSample | null }>(() => ({ sample: null }));

/** A team's logo in its colour, from the client's game data. */
export const teamLogo = (id: number, color: number, small = false) => (id > 0 ? lcuAssetUrl(`/lol-game-data/assets/ASSETS/Clash/roster-logos/${id}/${small ? "thumb-" : ""}${Math.max(1, color)}.png`) : `${CLASH_ART}/roster/player-empty-icon.png`);

const names = new Map<string, Promise<Record<string, string>>>();
/** The logos' names ("Wolves", "Kurtlar"), from the client's own texts; asked for once in each language. */
export function useLogoNames(): (id: number) => string {
  const lang = useLang();
  const [text, setText] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    let job = names.get(lang);
    if (!job) {
      job = fetch(`${CLASH_ART.replace("/default/assets/images", lang === "tr" ? "/tr_tr" : "/default")}/trans.json`)
        .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
        .catch(() => ({}));
      names.set(lang, job);
    }
    void job.then((x) => alive && setText(x));
    return () => {
      alive = false;
    };
  }, [lang]);
  return useCallback((id: number) => text[`clash_roster_logo_name_${id}`] ?? t("Team logo"), [text]);
}

/** The day's clock, ticking once a second only where it is asked for. */
export function useNow(every = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(id);
  }, [every]);
  return now;
}

export interface ClashNow {
  loading: boolean;
  error: string | null;
  sample: boolean;
  off: { disabledReason: string; estimatedEnableTimeMillis: number } | null;
  me: number;
  player: ClashPlayer | undefined;
  tournaments: Tournament[];
  tournament: Tournament | undefined;
  info: StateInfo | undefined;
  /** How you stand in it. */
  standing: PlayerState;
  roster: Roster | undefined;
  bracket: Bracket | undefined;
  /** Whether the account has a verified mobile number; undefined until the client says. */
  verified: boolean | undefined;
  needsPhone: boolean;
  checkingPhone: boolean;
  checkPhone: () => void;
}

/** One of Clash's answers, renewed by the client's own events; null asks for nothing. */
const useLive = <T,>(path: string | null, keep = true) => useLcuQuery<T>(path && `${API}${path}`, { retry: false, keep, refetchOn: path ? [`${API}${path}`] : [] });

export function useClash(): ClashNow {
  const sample = useClashSample((s) => s.sample);
  const live = !sample;
  const list = useLive<Record<string, unknown>[]>(live ? "/all-tournaments" : null);
  const summary = useLive<TournamentSummary[]>(live ? "/tournament-summary" : null);
  const infos = useLive<StateInfo[]>(live ? "/tournament-state-info" : null);
  const player = useLive<ClashPlayer>(live ? "/player" : null);
  const enabled = useLive<boolean>(live ? "/enabled" : null);
  const off = useLive<{ disabledReason: string; estimatedEnableTimeMillis: number }>(live && enabled.data === false ? "/disabled-config" : null);
  const { data: self } = useLcuQuery<{ summonerId: number }>("/lol-summoner/v1/current-summoner", { retry: false, keep: true });

  const tournaments = useMemo(() => sample?.tournaments ?? (list.data ?? []).map(fromLive), [sample, list.data]);
  const sums = sample?.summary ?? summary.data;
  const listed = useMemo(() => currentTournament(tournaments, sums ?? [], Date.now()), [tournaments, sums]);
  // The list has only part of a tournament; its own answer has all of it.
  const own = useLive<Record<string, unknown>>(live && listed ? `/tournament/${listed.id}` : null, false);
  const tournament = useMemo(() => (listed && own.data?.id === listed.id ? fromLive({ ...listed, ...own.data }) : listed), [listed, own.data]);
  const phone = useLcuQuery<{ success?: boolean }>(live ? PHONE : null, { retry: false, keep: true, refetchOn: [PHONE] });
  const verified = sample ? sample.verified : phone.data?.success;
  const mine = sums?.find((s) => s.tournamentId === tournament?.id);
  const stand = useLive<{ state: PlayerState; rosterId: string; bracketId: number }>(live && tournament ? `/tournament/${tournament.id}/player` : null, false);
  const rosterId = stand.data?.rosterId || mine?.rosterId;
  const hasRoster = live && !!rosterId && rosterId !== "-1";
  const roster = useLive<Roster>(hasRoster ? `/roster/${rosterId}` : null, false);
  const bracketId = stand.data?.bracketId ?? mine?.bracketId ?? -1;
  const hasBracket = live && bracketId > 0;
  const bracket = useLive<Bracket>(hasBracket ? `/bracket/${bracketId}` : null, false);

  return {
    loading: live && list.loading && !list.data,
    error: live ? list.error : null,
    sample: !live,
    off: live && enabled.data === false ? (off.data ?? { disabledReason: "", estimatedEnableTimeMillis: 0 }) : null,
    me: sample?.me ?? self?.summonerId ?? 0,
    player: sample?.player ?? player.data,
    tournaments,
    tournament,
    info: sample?.info ?? infos.data?.find((i) => i.tournamentId === tournament?.id),
    standing: sample?.standing ?? stand.data?.state ?? "NO_ROSTER",
    roster: sample ? sample.roster : hasRoster ? roster.data : undefined,
    bracket: sample ? sample.bracket : hasBracket ? bracket.data : undefined,
    verified,
    needsPhone: needsPhone(tournament, verified),
    checkingPhone: phone.loading,
    checkPhone: () => void phone.refetch(),
  };
}

export function useClashHistory(): { runs: PastRun[]; loading: boolean } {
  const sample = useClashSample((s) => s.sample);
  const q = useLcuQuery<PastRun[]>(sample ? null : `${API}/player/history`, { retry: false, keep: true });
  const runs = useMemo(() => [...(sample?.history ?? q.data ?? [])].filter((r) => r.tournamentPeriods > 0).sort((a, b) => b.endTimeMs - a.endTimeMs), [sample, q.data]);
  return { runs, loading: !sample && q.loading && !q.data };
}

/** Runs one request at a time; `busy` names the one under way. A sample only says so. */
export function useClashAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async <T,>(name: string, failed: string, path: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false }> => {
    if (useClashSample.getState().sample) {
      notify.info(t("This is a sample: nothing was sent to the client."));
      return { ok: false };
    }
    setBusy(name);
    try {
      return { ok: true, data: await lcu.post<T>(`${API}${path}`, body) };
    } catch (e) {
      notify.error(failed, errorMessage(e));
      return { ok: false };
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, run };
}
export type ClashRun = ReturnType<typeof useClashAction>["run"];

export interface Past { id: number; nameLocKey: string; nameLocKeySecondary: string; startTimeMs: number }
/** The whole answer is 260 KB of rules nobody reads here. */
const pastOnly = (body: { tournamentHistory?: Past[] }): Past[] => (body.tournamentHistory ?? []).map(({ id, nameLocKey, nameLocKeySecondary, startTimeMs }) => ({ id, nameLocKey, nameLocKeySecondary, startTimeMs })).sort((a, b) => b.startTimeMs - a.startTimeMs);

/** Your region's past tournaments, the latest first. */
export const usePastCups = () => useLcuQuery<Past[]>(`${API}/historyandwinners`, { retry: false, keep: true, pick: pastOnly });
export const useCupWinners = (id: string | null) => useLcuQuery<{ tournamentId: number; winners: Winner[] }>(id ? `${API}/tournament/${id}/winners` : null, { retry: false, keep: true });
