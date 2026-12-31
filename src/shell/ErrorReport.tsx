// "Report a problem": the player says what happened, sees all that goes with it (cleaned in
// src-tauri/src/redact.rs) and can change it. Hexcore sends nothing: the button copies the log and
// opens GitHub's form, filled in, and the player sends it there. stores/errorReport.ts opens it.
import { versionLabel } from "@/lib/versionLabel";
import { useEffect, useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Modal } from "@/components/Modal";
import { Toggle } from "@/components/ui";
import { CLIENT_HOST } from "@/host/clientHost";
import { currentLang, t } from "@/i18n";
import { DESCRIPTION_MAX, factLines, issueUrl, reportText, switchPrivate, type LogLine } from "@/lib/errorReport";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { ClientBuild, CurrentSummoner } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useErrorReport } from "@/stores/errorReport";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";

interface Report {
  version: string;
  windows: string;
  webview: string;
  error: string | null;
  log: LogLine[];
}

export function ErrorReport() {
  const { open, hide } = useErrorReport();
  return (
    <Modal open={open} onClose={hide} label={t("Report a problem")} className="flex h-[580px] max-h-[calc(100vh-48px)] w-[680px] max-w-[calc(100vw-48px)] flex-col px-6 pb-5 pt-5">
      <Content />
    </Modal>
  );
}

function Content() {
  const { error, hide } = useErrorReport();
  const ids = useId();
  const [what, setWhat] = useState("");
  const [withPrivate, setWithPrivate] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [facts, setFacts] = useState("");
  const [log, setLog] = useState("");
  /** Every line there is; `log` is what the player made of those shown. */
  const [lines, setLines] = useState<LogLine[]>([]);

  useEffect(() => {
    let gone = false;
    async function load() {
      const { state } = useConnection.getState().status;
      const on = state === "connected";
      const [me, build] = await Promise.all([
        on ? lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner").catch(() => null) : null,
        on ? lcu.get<ClientBuild>("/system/v1/builds").catch(() => null) : null,
      ]);
      const names = me ? [`${me.gameName}#${me.tagLine}`, me.gameName, me.displayName].filter(Boolean) : [];
      const r = await invoke<Report>("problem_report", { names, error });
      if (gone) return;
      setReport(r);
      setFailed(null);
      // In English, as the log: whoever reads it may not know Turkish.
      setFacts(
        factLines([
          ["Hexcore", versionLabel(r.version)],
          ["Windows", r.windows],
          ["WebView2", r.webview],
          ["Client", build?.version ?? state],
          ["Language", currentLang()],
          ["Shown", `${CLIENT_HOST ? "inside the client" : "own window"}, ${window.innerWidth}x${window.innerHeight}`],
          ["Page", useNav.getState().page],
        ]),
      );
      const all = [...(r.error ? [`Error: ${r.error}`, ""].map((text) => ({ text, private: false })) : []), ...r.log];
      setLines(all);
      setLog(all.flatMap((l) => (l.private ? [] : [l.text])).join("\n"));
    }
    load().catch((e) => !gone && setFailed(errorMessage(e)));
    return () => {
      gone = true;
    };
  }, [error]);

  function showPrivate(on: boolean) {
    const next = switchPrivate(log, lines, on);
    setLog(next.text);
    setLines(next.lines);
    setWithPrivate(on);
  }

  async function toGitHub() {
    try {
      await navigator.clipboard.writeText(log);
    } catch {
      return notify.error(t("Couldn't access the clipboard"));
    }
    try {
      await openUrl(issueUrl(what, facts));
      notify.success(t("Log copied"), t("Paste it into the Log box on GitHub, then send the form there."));
      hide();
    } catch (e) {
      notify.error(t("Couldn't open GitHub"), errorMessage(e));
    }
  }

  async function toFile() {
    try {
      if (await invoke<boolean>("text_file_save", { label: t("Problem report"), name: "Hexcore-report.txt", text: reportText(what, facts, log) })) notify.success(t("Report saved"));
    } catch (e) {
      notify.error(t("Couldn't save the report"), errorMessage(e));
    }
  }

  const ready = !!report && !failed;
  const leftOut = withPrivate ? 0 : lines.filter((l) => l.private).length;
  const heading = "block font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]";
  return (
    <>
      <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Report a problem")}</h2>
      <p className="mt-1 text-[12px] leading-[16px] text-grey-1">{t("The report will be public on GitHub. Nothing is shared until you send it there yourself.")}</p>

      <label htmlFor={`${ids}-what`} className={`${heading} mt-4`}>
        {t("What happened?")}
      </label>
      <textarea
        id={`${ids}-what`}
        autoFocus
        className="lol-input mt-1.5 h-[84px] shrink-0 resize-none px-3 py-2 text-[13px] leading-[18px]"
        maxLength={DESCRIPTION_MAX}
        placeholder={t("What were you doing, and what did you expect?")}
        value={what}
        onChange={(e) => setWhat(e.target.value)}
      />

      <span className={`${heading} mt-4`}>{t("What goes with it")}</span>
      <p className="mt-1.5 h-[48px] shrink-0 select-text overflow-hidden text-[12px] leading-[16px] text-grey-1">{facts.split("\n").join(" · ")}</p>
      <textarea
        className="lol-input mt-1.5 min-h-0 flex-1 resize-none whitespace-pre-wrap px-3 py-2 font-mono text-[11px] leading-[16px] [overflow-wrap:anywhere] [scrollbar-gutter:stable]"
        aria-label={t("Log")}
        spellCheck={false}
        disabled={!ready}
        value={failed ?? log}
        onChange={(e) => setLog(e.target.value)}
      />
      <p className="mt-1.5 text-[12px] leading-[16px] text-grey-faint">
        {t("Names, folders, ids and keys are taken out by themselves, but a name can slip through: look it over, and delete what you don't want to share.")}
      </p>
      <div className="mt-3">
        <Toggle
          compact
          label={leftOut ? t("Also the lines about Rose, automation and trolls ({n} left out)", { n: leftOut }) : t("Also the lines about Rose, automation and trolls")}
          checked={withPrivate}
          onChange={(on) => ready && showPrivate(on)}
        />
      </div>

      <div className="mt-4 flex shrink-0 justify-end gap-3">
        <button type="button" className="lol-btn-ghost" onClick={hide}>
          {t("Cancel")}
        </button>
        <button type="button" className="lol-btn-ghost" disabled={!ready} onClick={() => void toFile()}>
          {t("Save to a file")}
        </button>
        <button type="button" className="lol-btn" disabled={!ready || !what.trim()} onClick={() => void toGitHub()}>
          {t("Copy and open GitHub")}
        </button>
      </div>
    </>
  );
}
