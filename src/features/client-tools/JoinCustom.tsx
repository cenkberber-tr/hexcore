// Join Custom: the client's list of open custom games. Search and the two filters over a table
// (lock, name, owner, map, players, spectators), sorted by its headings; a game's password and a
// tournament code are asked for in small dialogs. Joining goes through the game select's footer,
// as a player or, with the eye beside it, as a spectator (a full game can only be watched).
// Paths checked live on patch 16.24: GET /lol-lobby/v1/custom-games (+ /refresh),
// POST /lol-lobby/v2/party/{partyId}/join { asSpectator, lobbyPassword }.
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Eye, Lock, RefreshCw, Search, Trophy, Users } from "lucide-react";
import { Checkbox, ConfirmDialog, Spinner } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu, LcuError } from "@/lib/lcu";
import { canWatch, isFull, joinError, openGameKey, openGames, tournamentCode, type OpenGame, type OpenGameSort } from "@/lib/lobbyRules";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";
import { LOBBY_WAIT_MS, useMaps } from "./CustomGame";

const LIST = "/lol-lobby/v1/custom-games";
/** Teamfight Tactics' map: Hexcore is for League of Legends only. */
const TFT_MAP = 22;

/** The list and what is chosen in it, held by the game select, whose footer joins. */
export function useJoinCustom(active: boolean, onJoined?: () => void) {
  const { data, error, refetch } = useLcuQuery<OpenGame[]>(active ? LIST : null, { refetchOn: [LIST], retry: false, keep: true });
  const maps = useMaps();
  const [query, setQuery] = useState("");
  const [watchable, setWatchable] = useState(false);
  const [locked, setLocked] = useState(false);
  const [sort, setSort] = useState<OpenGameSort>({ by: "lobbyName", down: false });
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** The game whose password is asked for, and how it will be joined. */
  const [asking, setAsking] = useState<{ game: OpenGame; watch: boolean } | null>(null);
  const [code, setCode] = useState<string | null>(null);

  const mapName = (id: number) => maps.get(id)?.name ?? t("Map {id}", { id });
  const list = useMemo(
    () => openGames((Array.isArray(data) ? data : []).filter((g) => g.mapId !== TFT_MAP), query, { watchable, locked }, sort, mapName, localeTag()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, query, watchable, locked, sort, maps],
  );
  const game = list.find((g) => openGameKey(g) === chosen);

  async function refresh() {
    setRefreshing(true);
    // At least half a second, as in the client: a list that didn't change still shows it was asked.
    await Promise.all([lcu.post(`${LIST}/refresh`).catch(() => undefined), new Promise((r) => setTimeout(r, 500))]);
    await refetch();
    setRefreshing(false);
  }
  // The client keeps no list until it is asked for.
  useEffect(() => {
    if (active) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  async function send(path: string, body: unknown, failed: (e: LcuError) => string) {
    setBusy(true);
    try {
      await lcu.post(path, body);
      setAsking(null);
      setCode(null);
      // Busy until the lobby replaces this screen, as after creating one.
      window.setTimeout(() => setBusy(false), LOBBY_WAIT_MS);
      onJoined?.();
    } catch (e) {
      setBusy(false);
      notify.error(t("Could not join the game"), e instanceof LcuError ? failed(e) : t("The game couldn't be joined."));
      return false;
    }
    return true;
  }

  async function join(g: OpenGame, watch: boolean, password?: string) {
    if (busy) return;
    if (g.hasPassword && password === undefined) return setAsking({ game: g, watch });
    const pass = password ? (g.partyId ? { lobbyPassword: password } : { password }) : {};
    const path = g.partyId ? `/lol-lobby/v2/party/${encodeURIComponent(g.partyId)}/join` : `${LIST}/${g.id}/join`;
    const ok = await send(path, { asSpectator: watch, ...pass }, (e) => joinError(e.status, e.body, !!g.partyId));
    // Gone or full since: the list shows what is there now.
    if (!ok && !g.hasPassword) void refresh();
  }
  const joinCode = (c: string) => send(`/lol-lobby/v1/tournaments/${encodeURIComponent(c)}/join`, {}, () => t("The tournament code isn't valid."));

  return {
    list, loading: !data && !error, game, mapName, query, setQuery, watchable, setWatchable, locked, setLocked, sort, setSort,
    chosen, setChosen, busy, refreshing, refresh, join, asking, setAsking, code, setCode, joinCode,
  };
}
type JoinCustomState = ReturnType<typeof useJoinCustom>;

const COLUMNS: { by: OpenGameSort["by"]; label: string; className: string }[] = [
  { by: "lobbyName", label: tk("Lobby name"), className: "w-[32%]" },
  { by: "ownerDisplayName", label: tk("Owner"), className: "w-[26%]" },
  { by: "map", label: tk("Map"), className: "w-[20%]" },
];
const ROUND = "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-gold-4 bg-[#1e2328] text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1 disabled:opacity-50";

export function JoinCustomList({ state: s }: { state: JoinCustomState }) {
  const by = (key: OpenGameSort["by"]) => s.setSort((o) => ({ by: key, down: o.by === key ? !o.down : key === "players" }));
  const arrow = (key: OpenGameSort["by"]) => (
    <ChevronDown aria-hidden size={13} className={`shrink-0 transition-[opacity,transform] duration-150 ${s.sort.by === key ? "opacity-100" : "opacity-0"} ${s.sort.down ? "" : "rotate-180"}`} />
  );
  return (
    <div className="absolute inset-0 flex flex-col px-[34px] pb-[80px] pt-[24px]">
      <div className="mb-[12px] flex h-[32px] shrink-0 items-center justify-between">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Custom game lobbies")}</h2>
        <button type="button" onClick={() => s.setCode("")} className="flex h-[32px] items-center gap-[8px] border border-gold-4 bg-[#1e2328] px-[12px] text-[13px] text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1">
          <Trophy size={14} /> {t("Tournament code")}
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-[15px] border-b border-gold-4/60 pb-[14px]">
        <button type="button" className={ROUND} disabled={s.refreshing} onClick={() => void s.refresh()} title={t("Refresh")} aria-label={t("Refresh")}>
          {s.refreshing ? <Spinner size={13} /> : <RefreshCw size={14} />}
        </button>
        <label className="relative flex h-[30px] w-[250px] items-center">
          <Search size={13} className="pointer-events-none absolute left-[9px] text-grey-2" />
          <input value={s.query} maxLength={48} onChange={(e) => s.setQuery(e.target.value)} placeholder={t("Find a game")} aria-label={t("Find a game")} className="lol-input h-full w-full pl-[28px] pr-[8px] text-[13px]" />
        </label>
        <Checkbox checked={s.watchable} onChange={s.setWatchable} label={t("Spectators allowed")} />
        <Checkbox checked={s.locked} onChange={s.setLocked} label={t("Only lobbies with a password")} />
      </div>

      <div className="mt-[10px] flex h-[32px] shrink-0 items-center pr-[12px] text-[12px] font-bold uppercase tracking-[0.075em] text-gold-soft">
        <span className="w-[44px]" />
        {COLUMNS.map((c) => (
          <button key={c.by} type="button" onClick={() => by(c.by)} className={`${c.className} flex items-center gap-[4px] text-left uppercase transition-colors hover:text-gold-1`}>
            {t(c.label)} {arrow(c.by)}
          </button>
        ))}
        <button type="button" onClick={() => by("players")} title={t("Players")} aria-label={t("Players")} className="flex flex-1 items-center justify-center gap-[2px] pl-[15px] transition-colors hover:text-gold-1">
          <Users size={16} /> {arrow("players")}
        </button>
        <span className="flex flex-1 justify-center" title={t("Spectators")}>
          <Eye size={16} />
        </span>
      </div>
      <FadeSwitch id={s.loading ? "loading" : s.list.length ? "list" : "empty"} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {s.loading ? (
          <div className="flex h-[200px] items-center justify-center">
            <Spinner />
          </div>
        ) : s.list.length === 0 ? (
          <p className="pt-[60px] text-center text-[14px] text-[#a09b8c]">{s.query || s.watchable || s.locked ? t("No open game matches.") : t("There are no open custom games right now.")}</p>
        ) : (
          <div role="listbox" aria-label={t("Custom game lobbies")}>
            {s.list.map((g) => {
              const key = openGameKey(g);
              const on = key === s.chosen;
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => s.setChosen(key)}
                  onDoubleClick={() => void s.join(g, isFull(g))}
                  className={`flex h-[32px] w-full items-center border-l-4 text-left text-[14px] transition-colors duration-150 ${
                    on ? "border-gold-2 bg-gradient-to-r from-[rgb(var(--cool-lit)/0.25)] to-teal-3/10 text-gold-1" : "border-transparent text-[#a09b8c] hover:border-gold-4 hover:bg-[#1e2328]/60 hover:text-gold-1"
                  }`}
                >
                  <span className="flex w-[40px] shrink-0 justify-center">{g.hasPassword && <Lock size={14} aria-label={t("Has a password")} />}</span>
                  <span className="w-[32%] truncate pr-[12px]">{g.lobbyName}</span>
                  <span className="w-[26%] truncate pr-[12px]">{g.ownerDisplayName}</span>
                  <span className="w-[20%] truncate pr-[12px]">{s.mapName(g.mapId)}</span>
                  <span className={`flex-1 text-center tabular-nums ${isFull(g) ? "text-gold-4" : ""}`}>
                    {g.filledPlayerSlots}/{g.maxPlayerSlots}
                  </span>
                  <span className={`flex-1 text-center tabular-nums ${canWatch(g) ? "" : "text-[#5b5a56]"}`}>{g.maxSpectatorSlots > 0 ? `${g.filledSpectatorSlots}/${g.maxSpectatorSlots}` : "—"}</span>
                </button>
              );
            })}
          </div>
        )}
      </FadeSwitch>
      <PasswordDialog state={s} />
      <TournamentDialog state={s} />
    </div>
  );
}

function PasswordDialog({ state: s }: { state: JoinCustomState }) {
  const [password, setPassword] = useState("");
  useEffect(() => setPassword(""), [s.asking]);
  const go = () => s.asking && password && !s.busy && void s.join(s.asking.game, s.asking.watch, password);
  return (
    <ConfirmDialog open={!!s.asking} title={t("Enter the password")} confirmLabel={s.asking?.watch ? t("Spectate") : t("Join")} confirmDisabled={!password} busy={s.busy} onCancel={() => s.setAsking(null)} onConfirm={go}>
      <p className="mb-3">{t("This game needs a password.")}</p>
      <input className="lol-input" type="password" autoComplete="off" maxLength={40} value={password} autoFocus aria-label={t("Password")} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
    </ConfirmDialog>
  );
}

function TournamentDialog({ state: s }: { state: JoinCustomState }) {
  const code = tournamentCode(s.code ?? "");
  const go = () => code && !s.busy && void s.joinCode(code);
  // The last look stays while the dialog fades out.
  return (
    <ConfirmDialog open={s.code !== null} title={t("Tournament code")} confirmLabel={t("Join")} confirmDisabled={!code} busy={s.busy} wide onCancel={() => s.setCode(null)} onConfirm={go}>
      <p className="mb-3">{t("Paste the code the tournament's organizer gave you.")}</p>
      <input className="lol-input font-mono text-[12px]" autoComplete="off" spellCheck={false} maxLength={80} value={s.code ?? ""} autoFocus placeholder="TR00000-00000000-0000-0000-0000-000000000000" aria-label={t("Tournament code")} onChange={(e) => s.setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
    </ConfirmDialog>
  );
}
