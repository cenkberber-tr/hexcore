// Hexcore Panel › Admin, only on the maintainer's computer (where the key that signs codes is):
// premium codes, every feature's tier to try, pranks on friends, and what Hexcore is connected to, with its log.
import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Bug, Copy, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { FadeSwitch } from "@/components/motion";
import { PremiumMark } from "@/components/Premium";
import { ConfirmDialog, Select, Stat, Tabs, Toggle } from "@/components/ui";
import { Page } from "@/features/settings/parts";
import { Card } from "./ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { appMemoryMb } from "@/lib/appMemory";
import { featureOf, FEATURES, tierOf, type Tier } from "@/lib/features";
import { errorMessage } from "@/lib/format";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { usePremium, type IssuedCode } from "@/stores/premium";
import { useSessionState } from "@/stores/sessionState";
import { openDebug } from "@/shell/DebugDialog";
import { localeTag, t, tk } from "@/i18n";
import { TrollsTab } from "./TrollsTab";

type Tab = "codes" | "features" | "trolls" | "diagnostics";

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify.success(done);
  } catch {
    notify.error(t("Couldn't access the clipboard"));
  }
}

/* ---- Codes ---- */

const LENGTHS: { days: number | null; label: string }[] = [
  { days: 7, label: tk("7 days") },
  { days: 30, label: tk("30 days") },
  { days: 90, label: tk("90 days") },
  { days: 365, label: tk("1 year") },
  { days: null, label: tk("For good") },
];
const lengthOf = (days: number | null) => t(LENGTHS.find((l) => l.days === days)?.label ?? "") || t("{n} days", { n: days ?? 0 });

function Codes() {
  const issued = usePremium((s) => s.issued);
  const { create, forget } = usePremium.getState();
  const [name, setName] = useState("");
  const [days, setDays] = useState("30");
  const [fresh, setFresh] = useState<string | null>(null);
  const [dropping, setDropping] = useState<IssuedCode | null>(null);
  async function make() {
    try {
      const code = await create(name, days === "" ? null : Number(days));
      setFresh(code);
      setName("");
      await copy(code, t("Code made and copied"));
    } catch (e) {
      notify.error(t("Could not make the code"), errorMessage(e).includes("PREMIUM_BAD_NAME") ? t("Give a shorter name.") : errorMessage(e));
    }
  }
  return (
    <Page>
      <Card title={t("New code")} bodyClassName="px-5 py-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void make();
          }}
        >
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t("Who it is for")} aria-label={t("Who it is for")} className="lol-input h-9 min-w-0 flex-1" />
          <Select className="w-36" aria-label={t("How long it counts")} value={days} onChange={setDays} options={LENGTHS.map((l) => ({ value: l.days === null ? "" : String(l.days), label: t(l.label) }))} />
          <button type="submit" className="lol-btn h-9 shrink-0 !py-0" disabled={!name.trim()}>
            {t("Make a code")}
          </button>
        </form>
        <p className="pt-3 text-[12px] leading-[17px] text-grey-faint">{t("The name shows to whoever uses the code. A code can't be taken back and works on any computer, so prefer short ones.")}</p>
      </Card>
      <Card title={t("Codes made here ({n})", { n: issued.length })} bodyClassName="divide-y divide-hex-line">
        {issued.length === 0 && <p className="px-5 py-6 text-center text-[12px] text-grey-faint">{t("No codes yet.")}</p>}
        {issued.map((i) => (
          <div key={i.code} className={`flex items-center gap-3 px-5 py-2.5 transition-colors duration-300 ${i.code === fresh ? "bg-gold-6/40" : ""}`}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] text-gold-1">{i.name}</div>
              <div className="truncate text-[12px] text-grey-faint">{`${lengthOf(i.days)} · ${new Date(i.at).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" })}`}</div>
            </div>
            <span className="w-[210px] shrink-0 truncate font-mono text-[11px] text-grey-2">{i.code}</span>
            <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => void copy(i.code, t("Code copied"))}>
              <Copy size={12} /> {t("Copy")}
            </button>
            <button type="button" className="p-1 text-grey-2 transition-colors hover:text-loss" aria-label={t("Take off the list")} title={t("Take off the list")} onClick={() => setDropping(i)}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </Card>
      <ConfirmDialog
        open={!!dropping}
        title={t("Take this code off the list?")}
        confirmLabel={t("Take off")}
        danger
        onCancel={() => setDropping(null)}
        onConfirm={() => {
          if (dropping) forget(dropping.code);
          setDropping(null);
        }}
      >
        {t("The code for {name} goes on working; you just can't copy it here again.", { name: dropping?.name ?? "" })}
      </ConfirmDialog>
    </Page>
  );
}

/* ---- Features ---- */

const TIERS: { id: Tier; label: string }[] = [
  { id: "free", label: tk("Free for all") },
  { id: "premium", label: tk("Premium") },
  { id: "off", label: tk("Off") },
];

function Features() {
  const s = usePremium();
  const changed = FEATURES.filter((f) => s.tiers[f.id]).length;
  return (
    <Page>
      <Card title={t("Seen as")} bodyClassName="px-5 py-1">
        <Toggle
          label={t("Someone with premium")}
          detail={t("Off, Hexcore looks and works here as it does for someone without a code.")}
          checked={s.viewAs === "premium"}
          onChange={(on) => s.setViewAs(on ? "premium" : "free")}
        />
      </Card>
      <Card
        title={t("Features")}
        actions={
          <button type="button" className={`flex items-center gap-1.5 text-[12px] text-grey-muted transition-[color,opacity] duration-150 hover:text-gold-1 ${changed ? "" : "pointer-events-none opacity-0"}`} onClick={s.resetTiers}>
            <RotateCcw size={12} /> {t("Back to the release's ({n})", { n: changed })}
          </button>
        }
        bodyClassName="divide-y divide-hex-line"
      >
        <p className="px-5 py-3 text-[12px] leading-[17px] text-grey-faint">{t("Changes here are only for this computer, to try things. What everyone gets is written in the code.")}</p>
        {FEATURES.map((f) => {
          const tier = tierOf(s, f.id);
          return (
            <div key={f.id} className="flex items-center gap-3 px-5 py-2">
              <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] text-gold-1">
                <span className="truncate">{t(f.label)}</span>
                {featureOf(f.id).tier === "premium" && <PremiumMark />}
              </span>
              <div className="flex shrink-0">
                {TIERS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={tier === x.id}
                    onClick={() => s.setTier(f.id, x.id === f.tier ? null : x.id)}
                    className={`-ml-px h-[26px] min-w-[78px] border px-2 text-[12px] transition-colors duration-150 first:ml-0 ${tier === x.id ? "relative z-[1] border-gold-3 bg-gold-6/60 text-gold-1" : "border-hex-line2 text-grey-1 hover:text-gold-1"}`}
                  >
                    {t(x.label)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </Card>
    </Page>
  );
}

/* ---- Diagnostics ---- */

const LINES = 400;
/** "[2026-12-23][08:23:55][target][LEVEL] text" */
const LOG = /^\[([\d-]+)\]\[([\d:]+)\]\[([^\]]*)\]\[(\w+)\]\s?(.*)$/;
const LEVEL_CLS: Record<string, string> = { ERROR: "text-[#f28b98]", WARN: "text-[#f0b232]", INFO: "text-grey-muted" };

function Diagnostics() {
  const status = useConnection((s) => s.status);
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
  }, []);
  useEffect(() => void read(), [read]);
  const shown = useMemo(() => {
    const rows = log.map((line, i) => ({ i, line, m: LOG.exec(line) })).reverse();
    return problems ? rows.filter((r) => r.m && (r.m[4] === "ERROR" || r.m[4] === "WARN")) : rows;
  }, [log, problems]);
  return (
    <Page>
      <Card
        title={t("Connections")}
        actions={
          <button type="button" className="text-grey-2 transition-colors hover:text-gold-1" onClick={() => void read()} title={t("Refresh")} aria-label={t("Refresh")}>
            <RefreshCw size={13} />
          </button>
        }
        bodyClassName="grid grid-cols-4 gap-x-6 gap-y-5 p-5"
      >
        <Stat label={t("Client")} value={status.state === "connected" ? t("Connected") : status.state === "connecting" ? t("Connecting…") : t("Closed")} accent />
        <Stat label={t("Event stream")} value={status.websocket ? t("WebSocket live") : t("Not subscribed")} />
        <Stat label={t("Plugin and frames")} value={now?.plugins ?? "—"} />
        <Stat label={t("Shown")} value={CLIENT_HOST || now?.inside ? t("Inside the client") : t("In its own window")} />
        <Stat label={t("Process ID")} value={status.pid ?? "—"} />
        <Stat label={t("Port")} value={status.port ?? "—"} />
        <Stat label={t("Memory")} value={now?.mb ? `${now.mb} MB` : "—"} />
        <div className="flex items-center">
          <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={openDebug}>
            <Bug size={12} /> {t("Debug")}
          </button>
        </div>
      </Card>
      <Card
        title={t("Log")}
        actions={
          <div className="flex items-center gap-4">
            <Toggle compact label={t("Only problems")} checked={problems} onChange={setProblems} />
            <button type="button" className="text-grey-2 transition-colors hover:text-gold-1" onClick={() => void copy(shown.map((r) => r.line).reverse().join("\n"), t("Log copied"))} title={t("Copy")} aria-label={t("Copy")}>
              <Copy size={13} />
            </button>
          </div>
        }
        bodyClassName=""
      >
        <div className="h-[300px] select-text overflow-auto px-4 py-3 font-mono text-[11px] leading-[16px] [scrollbar-gutter:stable]">
          {shown.length === 0 && <p className="py-6 text-center font-body text-[12px] text-grey-faint">{problems ? t("No problems in the last {n} lines.", { n: LINES }) : t("The log is empty.")}</p>}
          {shown.map(({ i, line, m }) => (
            <div key={i} className="flex gap-3">
              <span className="shrink-0 text-grey-2">{m?.[2] ?? ""}</span>
              <span className={`min-w-0 break-words [overflow-wrap:anywhere] ${LEVEL_CLS[m?.[4] ?? ""] ?? "text-grey-faint"}`}>{(m?.[5] ?? line).slice(0, 600)}</span>
            </div>
          ))}
        </div>
      </Card>
    </Page>
  );
}

export function AdminSection() {
  const [tab, setTab] = useSessionState<Tab>("panel.admin", "codes");
  return (
    <div className="flex flex-col gap-4">
      <Tabs
        tabs={[
          { id: "codes", label: t("Codes") },
          { id: "features", label: t("Features") },
          { id: "trolls", label: t("Trolls") },
          { id: "diagnostics", label: t("Diagnostics") },
        ]}
        value={tab}
        onChange={setTab}
      />
      <FadeSwitch id={tab}>{tab === "codes" ? <Codes /> : tab === "features" ? <Features /> : tab === "trolls" ? <TrollsTab /> : <Diagnostics />}</FadeSwitch>
    </div>
  );
}
