import { useState } from "react";
import { Activity, Power, RefreshCcw, Send, Trash2 } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { ConfirmDialog, InlineError, Notice, PageHeader, Panel, Select, Spinner, Stat, Tabs } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage, formatPhase } from "@/lib/format";
import { lcu, rawRequest, type HttpMethod, type LcuResponse } from "@/lib/lcu";
import type { ClientBuild, RegionLocale } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useGameflow } from "@/hooks/useGameflow";
import { t } from "@/i18n";
import { FadeSwitch } from "@/components/motion";
import { useSessionState } from "@/stores/sessionState";

type Tab = "status" | "console";

/* ---------------------------------------------------------------- */
/* General                                                           */
/* ---------------------------------------------------------------- */

type Action = { kind: "restart" | "quit" } | null;

function General() {
  const status = useConnection((s) => s.status);
  const { data: build } = useLcuQuery<ClientBuild>("/system/v1/builds");
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { phase } = useGameflow();
  const [ping, setPing] = useState<{ ms: number; status: number } | { error: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [confirm, setConfirm] = useState<Action>(null);
  const [busy, setBusy] = useState(false);

  async function testApi() {
    setTesting(true);
    try {
      const res = await rawRequest("GET", "/riotclient/region-locale");
      setPing({ ms: res.elapsedMs, status: res.status });
    } catch (e) {
      setPing({ error: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  }

  async function runAction() {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === "restart") {
        await lcu.post("/riotclient/kill-and-restart-ux");
        notify.info(t("Client UX restarting"), t("Hexcore reconnects automatically."));
      } else {
        await lcu.post("/process-control/v1/process/quit");
        notify.info(t("Client closing"));
      }
    } catch (e) {
      notify.error(t("Action failed"), errorMessage(e));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const inGame = phase === "InProgress" || phase === "ChampSelect";

  return (
    <div className="grid grid-cols-2 gap-5">
      <Panel title={t("Client Status")} bodyClassName="grid grid-cols-2 gap-x-6 gap-y-5 p-5">
        <Stat label={t("Connection")} value={status.state === "connected" ? t("Connected") : status.state} accent />
        <Stat label={t("Event stream")} value={status.websocket ? t("WebSocket live") : t("Not subscribed")} />
        <Stat label={t("Client version")} value={build?.version ?? "—"} />
        <Stat label={t("Branch")} value={build?.branch ?? "—"} />
        <Stat label={t("Region")} value={locale?.region ?? "—"} />
        <Stat label={t("Client language")} value={locale?.locale ?? "—"} />
        <Stat label={t("Process ID")} value={status.pid ?? "—"} />
        <Stat label={t("Phase")} value={formatPhase(phase)} />
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel title={t("Diagnostics")} bodyClassName="p-5">
          <p className="text-[12px] text-grey-muted">{t("Sends a lightweight request to the local client API and measures the round trip.")}</p>
          <div className="mt-4 flex items-center gap-4">
            <button className="lol-btn" onClick={() => void testApi()} disabled={testing}>
              {testing ? <Spinner size={14} /> : <Activity size={14} />} {t("Test API")}
            </button>
            {ping && "ms" in ping && (
              <span className="text-[13px] text-gold-1">
                HTTP {ping.status} · <span className="text-teal-2">{ping.ms} ms</span>
              </span>
            )}
            {ping && "error" in ping && <span className="text-[12px] text-loss">{ping.error}</span>}
          </div>
        </Panel>

        <Panel title={t("Client Control")} bodyClassName="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] text-gold-1">{t("Restart client UX")}</div>
              <div className="text-[12px] text-grey-faint">{t("Reloads the client interface. Fixes most visual glitches.")}</div>
            </div>
            <button className="lol-btn-ghost shrink-0" onClick={() => setConfirm({ kind: "restart" })}>
              <RefreshCcw size={13} /> {t("Restart")}
            </button>
          </div>
          <div className="lol-divider opacity-40" />
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] text-gold-1">{t("Close the client")}</div>
              <div className="text-[12px] text-grey-faint">{t("Exits the client process.")}</div>
            </div>
            <button className="lol-btn-danger shrink-0" onClick={() => setConfirm({ kind: "quit" })}>
              <Power size={13} /> {t("Close")}
            </button>
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === "quit" ? t("Close the client?") : t("Restart client UX?")}
        confirmLabel={confirm?.kind === "quit" ? t("Close client") : t("Restart")}
        danger={confirm?.kind === "quit"}
        busy={busy}
        onConfirm={() => void runAction()}
        onCancel={() => setConfirm(null)}
      >
        {confirm?.kind === "quit"
          ? t("The client will exit. Any lobby you are in will be left.")
          : t("The client window will close and reopen. You stay logged in.")}
        {inGame && <div className="mt-2 text-loss">{t("You are currently in {phase}.", { phase: formatPhase(phase) })}</div>}
      </ConfirmDialog>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* API console                                                       */
/* ---------------------------------------------------------------- */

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

function ApiConsole() {
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [path, setPath] = useState(EXAMPLES[0]!);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [confirmWrite, setConfirmWrite] = useState(false);
  const [bodyError, setBodyError] = useState<string | null>(null);

  const current = history.find((h) => h.id === selected) ?? history[0];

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

  const submit = () => (method === "GET" ? void send() : setConfirmWrite(true));

  return (
    <div className="flex flex-col gap-4">
      <Notice>
        {t("The client API is undocumented and changes with patches. GET requests are read-only. Write requests (POST/PUT/PATCH/DELETE) change your client state, so each one asks for confirmation.")}
      </Notice>

      <div className="flex gap-2">
        <Select
          size="md"
          className="w-28 shrink-0"
          buttonClassName="font-display font-bold"
          value={method}
          onChange={(v) => setMethod(v as HttpMethod)}
          options={METHODS.map((m) => ({ value: m, label: m }))}
        />
        <input
          className="lol-input flex-1 font-mono text-[12px]"
          value={path}
          list="lcu-examples"
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          spellCheck={false}
        />
        <datalist id="lcu-examples">
          {EXAMPLES.map((e) => (
            <option key={e} value={e} />
          ))}
        </datalist>
        <button className="lol-btn-play" onClick={submit} disabled={sending || !path.startsWith("/")}>
          {sending ? <Spinner size={14} /> : <Send size={13} />} {t("Send")}
        </button>
      </div>

      {method !== "GET" && (
        <textarea
          className="lol-input h-24 py-2 font-mono text-[12px]"
          placeholder={t("JSON body, e.g. {example}", { example: '{"profileIconId": 29}' })}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          spellCheck={false}
        />
      )}
      {bodyError && <InlineError message={bodyError} />}

      <div className="grid h-[440px] grid-cols-[260px_minmax(0,1fr)] gap-4">
        <Panel
          title={t("History")}
          bodyClassName="overflow-y-auto"
          actions={
            history.length > 0 && (
              <button className="text-grey-2 hover:text-loss" onClick={() => setHistory([])} aria-label={t("Clear history")}>
                <Trash2 size={13} />
              </button>
            )
          }
        >
          {history.length === 0 && <div className="p-4 text-[12px] text-grey-faint">{t("No requests yet.")}</div>}
          {history.map((h) => {
            const code = "status" in h.result ? h.result.status : null;
            return (
              <button
                key={h.id}
                onClick={() => {
                  setSelected(h.id);
                  setMethod(h.method);
                  setPath(h.path);
                  setBody(h.body);
                }}
                className={`block w-full border-b border-hex-line px-3 py-2 text-left font-mono text-[11px] hover:bg-hex-raised ${
                  current?.id === h.id ? "bg-hex-raised" : ""
                }`}
              >
                <span className={code !== null && code < 300 ? "text-teal-2" : "text-loss"}>{code ?? "ERR"}</span>{" "}
                <span className="text-gold-2">{h.method}</span>
                <div className="truncate text-grey-muted">{h.path}</div>
              </button>
            );
          })}
        </Panel>
        <Panel
          title={t("Response")}
          bodyClassName="overflow-auto"
          actions={
            current &&
            "status" in current.result && (
              <span className="text-[11px] text-grey-faint">
                HTTP {current.result.status} · {current.result.elapsedMs} ms
              </span>
            )
          }
        >
          {current ? (
            <pre className="select-text whitespace-pre-wrap break-all p-4 font-mono text-[12px] leading-relaxed text-grey-muted">
              {"error" in current.result ? current.result.error : JSON.stringify(current.result.body, null, 2)}
            </pre>
          ) : (
            <div className="p-4 text-[12px] text-grey-faint">{t("Send a request to see the response.")}</div>
          )}
        </Panel>
      </div>

      <ConfirmDialog
        open={confirmWrite}
        title={t("Send {method} request?", { method })}
        confirmLabel={t("Send")}
        danger={method === "DELETE"}
        onConfirm={() => void send()}
        onCancel={() => setConfirmWrite(false)}
      >
        <code className="break-all font-mono text-[12px] text-gold-1">
          {method} {path}
        </code>
        <div className="mt-2">{t("This may change your client state and cannot always be undone.")}</div>
      </ConfirmDialog>
    </div>
  );
}

/** Advanced: client status and control, plus the developer API console. */
export default function ClientToolsPage() {
  const [tab, setTab] = useSessionState<Tab>("advanced.tab", "status");
  return (
    <>
      <PageHeader title={t("Advanced")} subtitle={t("Monitor and control the client through its local API.")} />
      <RequiresClient>
        <div className="mb-5">
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "status", label: t("Client status") },
              { id: "console", label: t("API Console") },
            ]}
          />
        </div>
        <FadeSwitch id={tab}>
          {tab === "status" && <General />}
          {tab === "console" && <ApiConsole />}
        </FadeSwitch>
      </RequiresClient>
    </>
  );
}
