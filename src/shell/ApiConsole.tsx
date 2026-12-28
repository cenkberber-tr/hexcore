// The Debug window's API console: any request to the client's own API. Reading is one press;
// everything else asks first. What was asked stays for as long as Hexcore runs.
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Send, Trash2 } from "lucide-react";
import { Pop } from "@/components/motion";
import { ConfirmDialog, InlineError, Select, Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { rawRequest, type HttpMethod, type LcuResponse } from "@/lib/lcu";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";

interface HistoryItem {
  id: number;
  method: HttpMethod;
  path: string;
  body: string;
  result: LcuResponse | { error: string };
}

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
// Well-known read endpoints (all checked against the client's /help on patch 16.23).
const EXAMPLES = [
  "/lol-summoner/v1/current-summoner",
  "/lol-summoner/v1/current-summoner/summoner-profile",
  "/lol-summoner/v1/summoners/{summonerId}",
  "/lol-summoner/v2/summoners/puuid/{puuid}",
  "/lol-summoner/v1/alias/lookup?gameName=&tagLine=",
  "/lol-summoner/v1/riot-alias-free-eligibility",
  "/lol-gameflow/v1/gameflow-phase",
  "/lol-gameflow/v1/session",
  "/lol-lobby/v2/lobby",
  "/lol-lobby/v2/lobby/members",
  "/lol-lobby/v2/lobby/matchmaking/search-state",
  "/lol-lobby/v2/received-invitations",
  "/lol-matchmaking/v1/ready-check",
  "/lol-champ-select/v1/session",
  "/lol-champ-select/v1/pickable-champion-ids",
  "/lol-champ-select/v1/bannable-champion-ids",
  "/lol-champ-select/v1/session/my-selection",
  "/lol-chat/v1/me",
  "/lol-chat/v1/friends",
  "/lol-chat/v1/friend-groups",
  "/lol-chat/v1/friend-counts",
  "/lol-chat/v2/friend-requests",
  "/lol-chat/v1/blocked-players",
  "/lol-chat/v1/conversations",
  "/lol-ranked/v1/current-ranked-stats",
  "/lol-ranked/v1/ranked-stats/{puuid}",
  "/lol-match-history/v1/products/lol/current-summoner/matches",
  "/lol-match-history/v1/games/{gameId}",
  "/lol-challenges/v1/summary-player-data/local-player",
  "/lol-challenges/v1/challenges/local-player",
  "/lol-challenges/v2/titles/local-player",
  "/lol-regalia/v2/current-summoner/regalia",
  "/lol-banners/v1/current-summoner/flags",
  "/lol-inventory/v2/inventory/SUMMONER_ICON",
  "/lol-inventory/v2/inventory/WARD_SKIN",
  "/lol-inventory/v2/inventory/EMOTE",
  "/lol-inventory/v1/wallet?currencyTypes=[\"RP\",\"lol_blue_essence\"]",
  "/lol-champions/v1/owned-champions-minimal",
  "/lol-champions/v1/inventories/{summonerId}/skins-minimal",
  "/lol-champion-mastery/v1/local-player/champion-mastery",
  "/lol-loot/v1/player-loot",
  "/lol-loot/v1/recipes/initial-item/{lootId}",
  "/lol-game-queues/v1/queues",
  "/lol-game-data/assets/v1/champion-summary.json",
  "/lol-game-data/assets/v1/summoner-icons.json",
  "/lol-game-data/assets/v1/summoner-spells.json",
  "/riotclient/region-locale",
  "/riotclient/ux-state",
  "/system/v1/builds",
  "/help?format=Console",
];
let historyId = 1;

const textOf = (r: HistoryItem["result"]) => ("error" in r ? r.error : JSON.stringify(r.body, null, 2));

export function ApiConsole() {
  const connected = useIsConnected();
  const [method, setMethod] = useSessionState<HttpMethod>("debug.api.method", "GET");
  const [path, setPath] = useSessionState("debug.api.path", EXAMPLES[0]!);
  const [body, setBody] = useSessionState("debug.api.body", "");
  const [history, setHistory] = useSessionState<HistoryItem[]>("debug.api.history", []);
  const [selected, setSelected] = useSessionState<number | null>("debug.api.selected", null);
  const [sending, setSending] = useState(false);
  const [confirmWrite, setConfirmWrite] = useState(false);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const current = history.find((h) => h.id === selected) ?? history[0];
  const text = useMemo(() => (current ? (textOf(current.result) ?? "") : ""), [current]);

  async function send() {
    setConfirmWrite(false);
    let parsed: unknown = undefined;
    if (method !== "GET" && body.trim()) {
      try {
        parsed = JSON.parse(body);
      } catch {
        setBodyError(t("Body is not valid JSON"));
        return;
      }
    }
    setBodyError(null);
    setSending(true);
    let result: HistoryItem["result"];
    try {
      result = await rawRequest(method, path.trim(), parsed);
    } catch (e) {
      result = { error: errorMessage(e) };
    }
    const item = { id: historyId++, method, path: path.trim(), body, result };
    setHistory((h) => [item, ...h].slice(0, 40));
    setSelected(item.id);
    setSending(false);
  }
  const ready = connected && !sending && path.trim().startsWith("/");
  const submit = () => {
    if (ready) method === "GET" ? void send() : setConfirmWrite(true);
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify.success(t("Response copied"));
    } catch {
      notify.error(t("Couldn't access the clipboard"));
    }
  }

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 gap-2">
        <Select size="sm" className="w-[96px] shrink-0" aria-label={t("Method")} value={method} onChange={(v) => setMethod(v as HttpMethod)} options={METHODS.map((m) => ({ value: m, label: m }))} />
        <PathBox value={path} onChange={setPath} onEnter={submit} />
        <button type="button" className="lol-btn h-[32px] shrink-0" onClick={submit} disabled={!ready}>
          {sending ? <Spinner size={14} /> : <Send size={13} />} {t("Send")}
        </button>
      </div>
      {method !== "GET" && (
        <textarea
          className="lol-input h-[64px] shrink-0 resize-none py-2 font-mono text-[12px]"
          placeholder={t("JSON body, e.g. {example}", { example: '{"profileIconId": 29}' })}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          spellCheck={false}
        />
      )}
      {bodyError && <InlineError message={bodyError} />}
      <p className="shrink-0 text-[11px] leading-[15px] text-grey-faint">
        {connected ? t("The client's API is undocumented and changes with patches. GET only reads; the others change something in your client and ask first.") : t("The client is closed.")}
      </p>

      <div className="grid min-h-0 flex-1 grid-cols-[210px_minmax(0,1fr)] gap-3">
        <section className="flex min-h-0 flex-col border border-hex-line bg-hex-panel/80">
          <header className="flex h-[30px] shrink-0 items-center justify-between border-b border-hex-line px-3">
            <h3 className="lol-eyebrow">{t("History")}</h3>
            {history.length > 0 && (
              <button type="button" className="text-grey-2 transition-colors hover:text-loss" onClick={() => setHistory([])} title={t("Clear history")} aria-label={t("Clear history")}>
                <Trash2 size={13} />
              </button>
            )}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            {history.length === 0 && <p className="p-3 text-[12px] text-grey-faint">{t("No requests yet.")}</p>}
            {history.map((h) => {
              const code = "status" in h.result ? h.result.status : null;
              return (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={current?.id === h.id}
                  title={h.path}
                  onClick={() => {
                    setSelected(h.id);
                    setMethod(h.method);
                    setPath(h.path);
                    setBody(h.body);
                  }}
                  className={`block w-full border-b border-hex-line px-3 py-1.5 text-left font-mono text-[11px] transition-colors hover:bg-hex-raised ${current?.id === h.id ? "bg-hex-raised" : ""}`}
                >
                  <span className={code !== null && code < 300 ? "text-teal-2" : "text-loss"}>{code ?? "ERR"}</span> <span className="text-gold-2">{h.method}</span>
                  <span className="block truncate text-grey-muted">{h.path}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="flex min-h-0 min-w-0 flex-col border border-hex-line bg-hex-panel/80">
          <header className="flex h-[30px] shrink-0 items-center gap-3 border-b border-hex-line px-3">
            <h3 className="lol-eyebrow flex-1">{t("Response")}</h3>
            {current && "status" in current.result && (
              <span className="text-[11px] tabular-nums text-grey-faint">
                HTTP {current.result.status} · {current.result.elapsedMs} ms
              </span>
            )}
            {current && (
              <button type="button" className="text-grey-2 transition-colors hover:text-gold-1" onClick={() => void copy()} title={t("Copy the response")} aria-label={t("Copy the response")}>
                <Copy size={13} />
              </button>
            )}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            {current ? (
              <pre className="select-text whitespace-pre-wrap break-all p-3 font-mono text-[11px] leading-[16px] text-grey-muted">{text}</pre>
            ) : (
              <p className="p-3 text-[12px] text-grey-faint">{t("Send a request to see the response.")}</p>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog open={confirmWrite} title={t("Send {method} request?", { method })} confirmLabel={t("Send")} danger={method === "DELETE"} onConfirm={() => void send()} onCancel={() => setConfirmWrite(false)}>
        <code className="break-all font-mono text-[12px] text-gold-1">
          {method} {path}
        </code>
        <div className="mt-2">{t("This may change your client state and cannot always be undone.")}</div>
      </ConfirmDialog>
    </div>
  );
}

/** The address, with the well-known ones under it that fit what is typed. */
function PathBox({ value, onChange, onEnter }: { value: string; onChange: (v: string) => void; onEnter: () => void }) {
  const [open, setOpen] = useState(false);
  /** The row the arrows are on; -1: none, Enter sends what is typed. */
  const [at, setAt] = useState(-1);
  const [typed, setTyped] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  // Opened with a click it shows them all; typing narrows them.
  const fits = useMemo(() => {
    const words = typed ? value.toLowerCase().split(/[\s/]+/).filter(Boolean) : [];
    return EXAMPLES.filter((e) => e !== value && words.every((w) => e.toLowerCase().includes(w)));
  }, [value, typed]);
  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const show = (on: boolean) => {
    setOpen(on);
    setAt(-1);
    if (!on) setTyped(false);
  };
  const pick = (e: string) => {
    onChange(e);
    show(false);
  };
  const shown = open && fits.length > 0;
  return (
    <div className="relative min-w-0 flex-1">
      <input
        className="lol-input h-[32px] font-mono text-[12px]"
        role="combobox"
        aria-expanded={shown}
        aria-label={t("Address")}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onClick={() => show(true)}
        onBlur={() => show(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setOpen(true);
          setAt(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            if (shown && at >= 0) return pick(fits[at]!);
            show(false);
            onEnter();
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!shown) return setOpen(true);
            setAt((i) => (e.key === "ArrowDown" ? Math.min(fits.length - 1, i + 1) : Math.max(-1, i - 1)));
          } else if (e.key === "Escape" && shown) {
            // Only the list: the window stays.
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            show(false);
          }
        }}
      />
      <Pop show={shown} className="absolute inset-x-0 top-[34px] z-10 border border-gold-5 bg-hex-black shadow-[0_8px_24px_rgba(0,0,0,0.8)]">
        <div ref={list} role="listbox" className="max-h-[220px] overflow-y-auto py-1">
          {fits.map((e, i) => (
            <button
              key={e}
              type="button"
              role="option"
              aria-selected={i === at}
              // Before the box loses the focus, which closes the list.
              onMouseDown={(ev) => {
                ev.preventDefault();
                pick(e);
              }}
              className={`block w-full truncate px-3 py-[5px] text-left font-mono text-[11px] transition-colors hover:bg-gold-5/20 hover:text-gold-1 ${i === at ? "bg-gold-5/25 text-gold-1" : "text-grey-1"}`}
            >
              {e}
            </button>
          ))}
        </div>
      </Pop>
    </div>
  );
}
