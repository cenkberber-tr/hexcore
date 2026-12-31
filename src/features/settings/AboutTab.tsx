// Settings › App and data, at its end: the version, what Hexcore talks to, and licenses.
// Seven clicks on the version open a box for a code word; the right one turns the developer
// tools on (stores/developer.ts), which are turned off from the same place.
import { useEffect, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { Toggle } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { Box, Card, Group } from "@/features/panel/ui";
import { isTauri } from "@/lib/lcu";
import { DEVELOPER_WORD, useDeveloper, useDeveloperTools } from "@/stores/developer";
import { notify } from "@/stores/notifications";
import { openDebug } from "@/shell/DebugDialog";
import { useErrorReport } from "@/stores/errorReport";
import { versionLabel } from "@/lib/versionLabel";
import { t } from "@/i18n";
import { Item } from "./parts";

/** [project, copyright holder, license] */
const LICENSES: [string, string, string][] = [
  ["Tauri", "Tauri Programme within The Commons Conservancy", "MIT / Apache-2.0"],
  ["React", "Meta Platforms, Inc. and affiliates", "MIT"],
  ["Zustand", "Paul Henschel", "MIT"],
  ["Framer Motion", "Framer B.V.", "MIT"],
  ["Lucide", "Lucide Contributors", "ISC"],
  ["Tailwind CSS", "Tailwind Labs, Inc.", "MIT"],
  ["Montserrat", "The Montserrat Project Authors", "SIL OFL 1.1"],
  ["Source Sans 3", "Adobe", "SIL OFL 1.1"],
  ["Tokio, Reqwest, Serde and other Rust crates", "their respective authors", "MIT / Apache-2.0"],
  ["LeagueAccounts (Riot Client sign-in script)", "", "MIT"],
  ["Pengu Loader (core, for Hexcore inside the client)", "Pengu Loader", "MIT"],
];

const CLICKS = 7;

export function AboutPanels() {
  const [version, setVersion] = useState("dev");
  useEffect(() => {
    if (!isTauri()) return;
    void getVersion().then(setVersion);
  }, []);
  const developer = useDeveloper();
  // In the dev app they are there without the code word.
  const tools = useDeveloperTools();
  const clicks = useRef({ n: 0, at: 0 });
  const [asking, setAsking] = useState(false);
  function click() {
    const now = Date.now();
    clicks.current = { n: now - clicks.current.at > 2000 ? 1 : clicks.current.n + 1, at: now };
    if (clicks.current.n >= CLICKS && !tools) setAsking(true);
  }

  return (
    <>
        <Card title={t("About Hexcore")} bodyClassName="space-y-2 p-5 text-[13px]">
          <div className="flex justify-between">
            <span className="text-grey-muted">Hexcore</span>
            <button type="button" data-sound="none" className="cursor-default select-none text-gold-1" onClick={click}>
              v{versionLabel(version)} {t("Beta")}
            </button>
          </div>
          <Collapse open={asking || tools}>
            {tools ? (
              <div className="space-y-2">
                {developer.on && (
                  <Toggle
                    label={t("Developer tools")}
                    detail={t("Sample screens for development, from the button below. They never send anything to the client.")}
                    checked
                    onChange={() => {
                      developer.set(false);
                      setAsking(false);
                    }}
                  />
                )}
                <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={openDebug}>
                  {t("Open the Debug window")}
                </button>
              </div>
            ) : (
              <CodeBox
                onRight={() => {
                  developer.set(true);
                  notify.success(t("Developer tools are on"), t("Open the Debug window from here."));
                }}
              />
            )}
          </Collapse>
          <div className="lol-divider !my-4 opacity-40" />
          <p className="text-[12px] leading-relaxed text-grey-faint">
            {t("Hexcore talks to the client and the Riot Client on this computer, Riot's own services, OP.GG, U.GG, GitHub (for updates), public game-asset mirrors and, if you use it, Rose; the full list is in SECURITY.md on GitHub. It never reads or changes the game, its memory or its network traffic, and leaves Vanguard's files alone. Rose, a separate app, does change the game's files. To show inside the client Hexcore uses Pengu Loader, which loads its plugin into the client. It is not endorsed by Riot Games.")}
          </p>
        </Card>
      <Item id="report">
        <Card title={t("Report a problem")} bodyClassName="flex items-center justify-between gap-5 p-5 text-[13px]">
          <p className="text-[12px] leading-relaxed text-grey-faint">{t("The report will be public on GitHub. Nothing is shared until you send it there yourself.")}</p>
          <button type="button" className="lol-btn-ghost lol-btn-sm shrink-0" onClick={() => useErrorReport.getState().show()}>
            {t("Report a problem")}
          </button>
        </Card>
      </Item>
      <Item id="licenses" flush>
        <LicensesPanel />
      </Item>
    </>
  );
}

/** The code word's box. A wrong word only turns its frame red. */
function CodeBox({ onRight }: { onRight: () => void }) {
  const [word, setWord] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="flex gap-2 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (word.trim().toLowerCase() === DEVELOPER_WORD) onRight();
        else setWrong(true);
      }}
    >
      <input
        autoFocus
        value={word}
        onChange={(e) => {
          setWord(e.target.value);
          setWrong(false);
        }}
        placeholder={t("Code word")}
        aria-label={t("Code word")}
        aria-invalid={wrong}
        spellCheck={false}
        autoComplete="off"
        className={`lol-input h-[30px] flex-1 text-[13px] ${wrong ? "!border-loss" : ""}`}
      />
      <button type="submit" className="lol-btn-ghost lol-btn-sm" disabled={!word.trim()}>
        {t("OK")}
      </button>
    </form>
  );
}

function LicensesPanel() {
  const [open, setOpen] = useState(false);
  return (
    <Group
      title={t("Open-source licenses")}
      actions={
        <button type="button" className="text-[12px] text-grey-muted transition-colors hover:text-gold-1" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("Hide") : t("Show")}
        </button>
      }
    >
      <Collapse open={open}>
      <Box>
      <p className="border-b border-hex-line px-5 py-3 text-[12px] leading-relaxed text-grey-faint">
        {t("Hexcore is built on these open-source projects. Each one is used under its own license, and the copyright stays with its authors.")}
      </p>
      {LICENSES.map(([name, holder, lic]) => (
        <div key={name} className="flex items-center justify-between gap-4 border-b border-hex-line px-5 py-2.5 text-[12px] last:border-0">
          <span>
            <span className="block text-grey-muted">{name}</span>
            {holder && <span className="block text-[11px] text-grey-faint">© {holder}</span>}
          </span>
          <span className="shrink-0 text-grey-faint">{lic}</span>
        </div>
      ))}
      </Box>
      </Collapse>
    </Group>
  );
}
