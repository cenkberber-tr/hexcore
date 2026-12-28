// The Debug window's Diagnostics: what Hexcore is connected to, and the end of its log.
import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Copy, RefreshCw } from "lucide-react";
import { Stat, Toggle } from "@/components/ui";
import { Card } from "@/features/panel/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { appMemoryMb } from "@/lib/appMemory";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { formatPhase } from "@/lib/format";
import { rawRequest } from "@/lib/lcu";
import type { ClientBuild, RegionLocale } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const LINES = 400;
/** "[2026-12-23][08:23:55][target][LEVEL] text" */
const LOG = /^\[([\d-]+)\]\[([\d:]+)\]\[([^\]]*)\]\[(\w+)\]\s?(.*)$/;
const LEVEL_CLS: Record<string, string> = { ERROR: "text-[#f28b98]", WARN: "text-[#f0b232]", INFO: "text-grey-muted" };

export function Diagnostics() {
  const status = useConnection((s) => s.status);
  const { data: build } = useLcuQuery<ClientBuild>("/system/v1/builds");
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { phase } = useGameflow();
  /** How long the client took to answer a small request, ms; an error in its own words. */
  const [answer, setAnswer] = useState<string | null>(null);
  const [now, setNow] = useState<{ plugins: number; inside: boolean; mb: number | null } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [problems, setProblems] = useState(false);
  const read = useCallback(async () => {
    const [plugins, inside, mb, lines] = await Promise.all([
      invoke<number>("bridge_status").catch(() => 0),
      invoke<boolean>("bridge_in_client").catch(() => false),
      appMemoryMb().catch(() => null),
      invoke<string[]>("log_tail", { lines: LINES }).catch(() => []),
    ]);
    setNow({ plugins, inside, mb });
    setLog(lines);
    setAnswer(await rawRequest("GET", "/riotclient/region-locale").then((r) => (r.status < 300 ? `${r.elapsedMs} ms` : `HTTP ${r.status}`), () => null));
  }, []);
  useEffect(() => void read(), [read]);
  const shown = useMemo(() => {
    const rows = log.map((line, i) => ({ i, line, m: LOG.exec(line) })).reverse();
    return problems ? rows.filter((r) => r.m && (r.m[4] === "ERROR" || r.m[4] === "WARN")) : rows;
  }, [log, problems]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(shown.map((r) => r.line).reverse().join("\n"));
      notify.success(t("Log copied"));
    } catch {
      notify.error(t("Couldn't access the clipboard"));
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <Card
        title={t("Connections")}
        actions={
          <button type="button" className="text-grey-2 transition-colors hover:text-gold-1" onClick={() => void read()} title={t("Refresh")} aria-label={t("Refresh")}>
            <RefreshCw size={13} />
          </button>
        }
        bodyClassName="grid grid-cols-4 gap-x-5 gap-y-4 px-5 py-4"
      >
        <Stat label={t("Client")} value={status.state === "connected" ? t("Connected") : status.state === "connecting" ? t("Connecting…") : t("Closed")} accent />
        <Stat label={t("Event stream")} value={status.websocket ? t("WebSocket live") : t("Not subscribed")} />
        <Stat label={t("Plugin and frames")} value={now?.plugins ?? "—"} />
        <Stat label={t("Shown")} value={CLIENT_HOST || now?.inside ? t("Inside the client") : t("In its own window")} />
        <Stat label={t("Process ID")} value={status.pid ?? "—"} />
        <Stat label={t("Port")} value={status.port ?? "—"} />
        <Stat label={t("Response time")} value={answer ?? "—"} />
        <Stat label={t("Client version")} value={build?.version ?? "—"} />
        <Stat label={t("Branch")} value={build?.branch ?? "—"} />
        <Stat label={t("Region and language")} value={locale ? `${locale.region} · ${locale.locale}` : "—"} />
        <Stat label={t("Phase")} value={formatPhase(phase)} />
        <Stat label={t("Memory")} value={now?.mb ? `${now.mb} MB` : "—"} />
      </Card>
      <Card
        title={t("Log")}
        actions={
          <div className="flex items-center gap-4">
            <Toggle compact label={t("Only problems")} checked={problems} onChange={setProblems} />
            <button type="button" className="text-grey-2 transition-colors hover:text-gold-1" onClick={() => void copy()} title={t("Copy")} aria-label={t("Copy")}>
              <Copy size={13} />
            </button>
          </div>
        }
        bodyClassName=""
      >
        <div className="h-[148px] select-text overflow-auto px-4 py-3 font-mono text-[11px] leading-[16px] [scrollbar-gutter:stable]">
          {shown.length === 0 && <p className="py-6 text-center font-body text-[12px] text-grey-faint">{problems ? t("No problems in the last {n} lines.", { n: LINES }) : t("The log is empty.")}</p>}
          {shown.map(({ i, line, m }) => (
            <div key={i} className="flex gap-3">
              <span className="shrink-0 text-grey-2">{m?.[2] ?? ""}</span>
              <span className={`min-w-0 break-words [overflow-wrap:anywhere] ${LEVEL_CLS[m?.[4] ?? ""] ?? "text-grey-faint"}`}>{(m?.[5] ?? line).slice(0, 600)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
