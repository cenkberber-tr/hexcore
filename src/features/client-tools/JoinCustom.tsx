// Join Custom: the client's list of open custom games. Search and the two filters over a table
// (lock, name, owner, map, players, spectators), sorted by its headings; a game's password and a
// tournament code are asked for in small dialogs. Joining goes through the game select's footer,
// as a player or, with the eye beside it, as a spectator (a full game can only be watched).
// Paths checked live on patch 16.24: GET /lol-lobby/v1/custom-games (+ /refresh),
// POST /lol-lobby/v2/party/{partyId}/join { asSpectator, lobbyPassword }.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Search } from "lucide-react";
import { Checkbox, ConfirmDialog, Spinner } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu, LcuError } from "@/lib/lcu";
import { canWatch, isFull, joinError, openGameKey, openGames, tournamentCode, type OpenGame, type OpenGameSort } from "@/lib/lobbyRules";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";
import { LOBBY_WAIT_MS, useMaps } from "./CustomGame";
import { INPUT, MaskIcon } from "./play/clientFields";
import { PARTIES } from "./play/queueInfo";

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
  { by: "lobbyName", label: tk("Lobby Name"), className: "w-[332px]" },
  { by: "ownerDisplayName", label: tk("Owner"), className: "w-[274px]" },
  { by: "map", label: tk("Map"), className: "w-[200px]" },
];
const HEAD = "client-caps flex h-full items-center whitespace-nowrap font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] transition-colors";
const RING = "linear-gradient(0deg, rgb(var(--gold-4)) 0, rgb(var(--gold-3)) 23%, rgb(var(--gold-3)) 93%, rgb(var(--gold-2)))";

/** Sizes, columns and pictures from the client's stylesheet (.custom-game-list). */
export function JoinCustomList({ state: s }: { state: JoinCustomState }) {
  const by = (key: OpenGameSort["by"]) => s.setSort((o) => ({ by: key, down: o.by === key ? !o.down : key === "players" }));
  const arrow = (key: OpenGameSort["by"]) => s.sort.by === key && <span aria-hidden className="pl-[6px] text-[10px]">{s.sort.down ? "▲" : "▼"}</span>;
  return (
    <div className="absolute inset-0 flex flex-col pb-[64px] pt-[33px]">
      <div className="ml-[17px] w-[1024px] shrink-0">
        <h2 className="client-caps mb-[12px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{t("Custom Game Lobby")}</h2>
        <div className="flex items-center border-b border-[grey] pb-[16px]">
          <button type="button" disabled={s.refreshing} onClick={() => void s.refresh()} title={t("Refresh")} aria-label={t("Refresh")} className="mr-[15px] h-[30px] w-[30px] shrink-0 rounded-full p-[2px]" style={{ background: RING }}>
            <span className={`flex h-full w-full items-center justify-center rounded-full bg-grey-4 transition-colors ${s.refreshing ? "text-gold-4" : "text-gold-soft hover:text-gold-1"}`}>
              <MaskIcon name="icon-refresh" />
            </span>
          </button>
          <label className="relative mr-[15px] block h-[30px] w-[250px]">
            <Search size={12} strokeWidth={3} className="pointer-events-none absolute left-[9px] top-[9px] text-gold-1" />
            <input value={s.query} maxLength={48} onChange={(e) => s.setQuery(e.target.value)} placeholder={t("Find a game")} aria-label={t("Find a game")} className={`${INPUT} !pl-[26px]`} />
          </label>
          <span className="mr-[15px]">
            <Checkbox checked={s.watchable} onChange={s.setWatchable} label={<span className="tracking-[0.1em]">{t("Spectators allowed")}</span>} />
          </span>
          <Checkbox checked={s.locked} onChange={s.setLocked} label={<span className="tracking-[0.1em]">{t("Show private lobbies only")}</span>} />
        </div>
      </div>

      <div className="mt-[10px] flex h-[32px] w-[995px] shrink-0 items-center pl-[41px]">
        {COLUMNS.map((c) => (
          <button key={c.by} type="button" onClick={() => by(c.by)} className={`${HEAD} ${c.className} shrink-0 ${s.sort.by === c.by ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}>
            {t(c.label)}
            {arrow(c.by)}
          </button>
        ))}
        <button type="button" onClick={() => by("players")} title={t("Players")} aria-label={t("Players")} className={`${HEAD} w-[74px] shrink-0 justify-center ${s.sort.by === "players" ? "text-gold-1" : "text-grey-1 hover:text-gold-1"}`}>
          <MaskIcon name="icon-person-group" />
          {arrow("players")}
        </button>
        <span title={t("Spectators")} className="flex w-[74px] shrink-0 justify-center text-grey-1">
          <MaskIcon name="icon-spectate" />
        </span>
      </div>
      <FadeSwitch id={s.loading ? "loading" : s.list.length ? "list" : "empty"} className="client-scroll min-h-0 w-[1042px] flex-1 overflow-y-auto">
        {s.loading ? (
          <div className="flex h-[200px] items-center justify-center">
            <Spinner />
          </div>
        ) : s.list.length === 0 ? (
          <p className="pt-[60px] text-center text-[14px] text-grey-1">{s.query || s.watchable || s.locked ? t("No open game matches.") : t("There are no open custom games right now.")}</p>
        ) : (
          <div role="listbox" aria-label={t("Custom Game Lobby")}>
            {s.list.map((g) => {
              const key = openGameKey(g);
              const on = key === s.chosen;
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  data-sound="gridClick"
                  aria-selected={on}
                  onClick={() => s.setChosen(key)}
                  onDoubleClick={() => void s.join(g, isFull(g))}
                  className={`relative flex h-[32px] w-[995px] items-center whitespace-nowrap text-left font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] before:absolute before:inset-y-0 before:left-0 before:w-[4px] before:bg-gold-4 before:opacity-0 hover:text-gold-1 hover:before:opacity-100 ${
                    on ? "bg-gradient-to-r from-[rgba(55,144,212,.3)] to-[rgba(10,150,170,.1)] text-gold-1 before:opacity-100" : "text-grey-1 hover:[background:url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default/table_hover_border_top_bottom.png)_0_0_no-repeat,url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default/table_hover_border_top_bottom.png)_0_100%_no-repeat]"
                  }`}
                >
                  <span className="flex w-[41px] shrink-0 pl-[15px]">{g.hasPassword && <MaskIcon name="icon-lock" label={t("Has a password")} />}</span>
                  <span className="w-[332px] shrink-0 truncate pr-[10px]">{g.lobbyName}</span>
                  <span className="w-[274px] shrink-0 truncate pr-[10px]">{g.ownerDisplayName}</span>
                  <span className="w-[200px] shrink-0 truncate pr-[10px]">{s.mapName(g.mapId)}</span>
                  <span className={`w-[74px] shrink-0 text-center ${isFull(g) ? "text-gold-4" : ""}`}>
                    {g.filledPlayerSlots}/{g.maxPlayerSlots}
                  </span>
                  <span className={`w-[74px] shrink-0 text-center ${canWatch(g) ? "" : "text-grey-2"}`}>{g.maxSpectatorSlots > 0 ? `${g.filledSpectatorSlots}/${g.maxSpectatorSlots}` : "-"}</span>
                </button>
              );
            })}
          </div>
        )}
      </FadeSwitch>
      <PasswordDialog state={s} />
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

/** The client's cup button, at the right end of the game select's tabs. */
export function TournamentButton({ state: s }: { state: JoinCustomState }) {
  const art = (name: string) => `url(${PARTIES}/${name}.png)`;
  return (
    <>
      <button
        type="button"
        onClick={() => s.setCode("")}
        title={t("Tournament code")}
        aria-label={t("Tournament code")}
        style={{ "--art": art("btn-tournament"), "--art-hover": art("btn-tournament-hover") } as CSSProperties}
        className="h-[32px] w-[38px] shrink-0 bg-[length:38px_32px] [background-image:var(--art)] hover:[background-image:var(--art-hover)]"
      />
      <TournamentDialog state={s} />
    </>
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
