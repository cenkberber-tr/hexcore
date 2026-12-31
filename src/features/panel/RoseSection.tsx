// Settings › Rose: working together with Rose, a separate app that applies custom mods by
// changing the game's files (src/lib/rose.ts, src-tauri/src/rose.rs). Hexcore never writes those
// files: it shows how Rose stands, starts it, changes its settings and manages its custom mods.
// Riot's own skins are not offered here: only mods, and for a champion's mods only skins you own.
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AlertTriangle, Download, ExternalLink, Flower2, FolderOpen, Pencil, Plus, RefreshCw, Rocket, Square, Timer, Trash2, EyeOff } from "lucide-react";
import { AutoHeight, Collapse } from "@/components/motion";
import { ConfirmDialog, Select, Spinner } from "@/components/ui";
import { useOwned } from "@/features/collection/parts";
import { Item } from "@/features/settings/parts";
import { useGameData } from "@/lib/gameData";
import { modKey, modName, ROSE_BUSY_PHASES, roseAsk, roseError, roseSend, saveRoseSettings, useRose, useRoseStatus, type RoseMessage, type RoseMod, type RoseSettings } from "@/lib/rose";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t, tk } from "@/i18n";
import { Box, Group, Line, Option } from "./ui";
import { formatDecimal } from "@/lib/format";

export function RoseSection() {
  const status = useRoseStatus();
  const settings = useRose((s) => s.settings);
  const withHexcore = useSettings((s) => s.roseWithHexcore);
  const [starting, setStarting] = useState(false);
  const start = async () => {
    setStarting(true);
    try {
      await roseAskStart();
    } catch (e) {
      notify.error(t("Could not start Rose"), roseError(e));
    } finally {
      setStarting(false);
    }
  };
  const state = status.connected
    ? t("Connected{version}", { version: settings?.version ? ` · ${settings.version}` : "" })
    : status.running
      ? t("Rose is running; Hexcore is connecting to it.")
      : status.path
        ? t("Installed, not running.")
        : t("Not installed. Rose is installed from its own page on GitHub.");
  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex items-start gap-3 border border-loss/50 bg-loss/10 px-4 py-2.5 text-[12px] leading-[17px] text-[#f2c4c4]">
        <AlertTriangle size={16} className="mt-px shrink-0 text-loss" />
        <p>{t("Rose is a separate app: it applies custom mods and the skin you choose in champion select, also one you don't own, by changing the game's files before a game, and puts them back after it. Riot does not allow this and can ban your account: you use it at your own risk. Hexcore itself changes no game files; it only tells Rose what you chose.")}</p>
      </div>
      <Group title={t("Rose")}>
        <Box>
          <Item id="rose" flush>
            <Line icon={Flower2} on={status.connected} label={t("Rose")} detail={state}>
              {!status.running && status.path && (
                <button type="button" className="lol-btn h-[34px] w-[120px] !py-0" disabled={starting} onClick={() => void start()}>
                  {starting ? <Spinner size={14} /> : t("Start Rose")}
                </button>
              )}
              {status.connected && (
                <button type="button" className="lol-btn-ghost h-[34px] !py-0" onClick={() => void roseSend({ type: "open-mods-folder" }).catch((e: unknown) => notify.error(t("Could not open the folder"), roseError(e)))}>
                  <FolderOpen size={14} className="mr-1.5 inline" />
                  {t("Mods folder")}
                </button>
              )}
            </Line>
          </Item>
          {(status.path || status.running) && (
            <Item id="roseWithHexcore" flush>
              <Option
                icon={Rocket}
                label={t("Start Rose with Hexcore")}
                detail={t("Each time Hexcore starts, if Rose isn't running yet. Windows asks for approval every time.")}
                checked={withHexcore}
                onChange={(v) => useSettings.getState().set("roseWithHexcore", v)}
              />
            </Item>
          )}
        </Box>
        <p className="mt-[10px] text-[12px] leading-[17px] text-grey-muted">{t("Windows asks for administrator approval to start Rose, as its own installer does. Rose closes from its icon in the tray.")}</p>
      </Group>
      <Collapse open={!status.path && !status.running}>
        <InstallRose />
      </Collapse>
      <Collapse open={status.connected && !!settings}>{settings && <RoseSettingsGroup settings={settings} />}</Collapse>
      <Collapse open={status.connected}>{status.connected && <ModsGroups />}</Collapse>
    </div>
  );
}

const ROSE_PAGE = "https://github.com/Alban1911/Rose";

interface InstallProgress {
  stage: "finding" | "downloading" | "checking" | "installing";
  version: string | null;
  done: number;
  total: number;
}

const STAGES: Record<InstallProgress["stage"], string> = {
  finding: tk("Looking for the latest version…"),
  downloading: tk("Downloading Rose {version}…"),
  checking: tk("Checking the download…"),
  installing: tk("Rose's setup is opening: Windows asks for administrator approval."),
};

/** Rose's latest release, downloaded from its own GitHub page and its setup started: one click. */
function InstallRose() {
  const [progress, setProgress] = useState<InstallProgress | null>(null);
  const [started, setStarted] = useState<string | null>(null);
  useEffect(() => {
    const off = listen<InstallProgress>("rose://install", (e) => setProgress(e.payload));
    return () => void off.then((f) => f());
  }, []);
  const busy = !!progress && !started;
  const install = async () => {
    setStarted(null);
    setProgress({ stage: "finding", version: null, done: 0, total: 0 });
    try {
      setStarted(await invoke<string>("rose_install"));
    } catch (e) {
      setProgress(null);
      notify.error(t("Could not install Rose"), roseError(e));
    }
  };
  const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Group title={t("Install Rose")} className="pb-[22px]">
      <Box>
        <Line icon={Download} label={t("Install Rose")} detail={t("Hexcore downloads Rose's latest version from its own GitHub page, checks it and opens its setup. Rose is only published there.")}>
          <button type="button" className="lol-btn h-[34px] w-[120px] !py-0" disabled={busy} onClick={() => void install()}>
            {busy ? <Spinner size={14} /> : t("Install")}
          </button>
          <button type="button" className="lol-btn-ghost h-[34px] !py-0" onClick={() => void openUrl(ROSE_PAGE)}>
            <ExternalLink size={13} className="mr-1.5 inline" />
            {t("GitHub page")}
          </button>
        </Line>
        <Collapse open={!!progress}>
          <div className="px-[16px] pb-[14px] pl-[66px]">
            <p className="text-[12px] text-grey-1">
              {started ? t("Rose {version}'s setup is open. Follow it; once Rose runs, Hexcore connects to it by itself.", { version: started }) : progress ? t(STAGES[progress.stage], { version: progress.version ?? "" }) : ""}
            </p>
            <div className="mt-[8px] h-[4px] bg-hex-black/60">
              <div className="h-full bg-gold-3 transition-[width] duration-200" style={{ width: `${started || progress?.stage === "installing" || progress?.stage === "checking" ? 100 : pct}%` }} />
            </div>
          </div>
        </Collapse>
      </Box>
      <ol className="mt-[10px] list-decimal pl-[18px] text-[12px] leading-[18px] text-grey-muted">
        <li>{t("Hexcore downloads the setup and checks it against GitHub's checksum.")}</li>
        <li>{t("Windows asks for administrator approval; Rose's setup opens.")}</li>
        <li>{t("When it finishes, Rose starts and Hexcore connects to it.")}</li>
      </ol>
    </Group>
  );
}

function roseAskStart() {
  return invoke("rose_start");
}

function save(_settings: RoseSettings, patch: Partial<RoseSettings>) {
  saveRoseSettings(patch, (message) => notify.error(t("Rose did not save the setting"), message));
}

const MIN_S = 0.35;
const MAX_S = 2;

function RoseSettingsGroup({ settings }: { settings: RoseSettings }) {
  const [threshold, setThreshold] = useState(settings.threshold);
  const [path, setPath] = useState(settings.gamePath ?? "");
  const [valid, setValid] = useState(settings.gamePathValid);
  useEffect(() => setThreshold(settings.threshold), [settings.threshold]);
  useEffect(() => {
    setPath(settings.gamePath ?? "");
    setValid(settings.gamePathValid);
  }, [settings.gamePath, settings.gamePathValid]);
  const fill = `${((threshold - MIN_S) / (MAX_S - MIN_S)) * 100}%`;
  const checkPath = async () => {
    if (path === settings.gamePath) return;
    try {
      const r = await roseAsk<RoseMessage>({ type: "path-validate", gamePath: path }, "path-validation-result", (m) => m.gamePath === path);
      setValid(!!r.valid);
      if (r.valid) save(settings, { gamePath: path, gamePathValid: true });
    } catch (e) {
      notify.error(t("Rose did not check the folder"), roseError(e));
    }
  };
  return (
    <Group title={t("Rose's settings")} className="pb-[22px]" note={t("These are Rose's own settings: Rose keeps them, and changes made in Rose show here.")}>
      <Box>
        <Line icon={Timer} label={t("Injection threshold")} detail={t("How long before champion select ends Rose writes the mods. Raise it if a mod sometimes doesn't show in game.")}>
          <label className="flex items-center gap-2 text-[12px] text-grey-muted">
            <input
              type="range"
              className="lol-range w-[130px]"
              min={MIN_S}
              max={MAX_S}
              step={0.05}
              value={threshold}
              aria-label={t("Injection threshold")}
              onChange={(e) => setThreshold(Number(e.target.value))}
              onPointerUp={() => threshold !== settings.threshold && save(settings, { threshold })}
              onKeyUp={() => threshold !== settings.threshold && save(settings, { threshold })}
              style={{ "--fill": fill } as React.CSSProperties}
            />
            <span className="w-[44px] text-right tabular-nums text-gold-1">{t("{s} s", { s: formatDecimal(threshold, 2) })}</span>
          </label>
        </Line>
        <Option icon={Rocket} label={t("Start Rose with Windows")} checked={!!settings.autostart} onChange={(v) => save(settings, { autostart: v })} />
        <Option icon={EyeOff} label={t("Hide empty categories")} detail={t("In Rose's own menus in the client.")} checked={!!settings.hideEmptyCategories} onChange={(v) => save(settings, { hideEmptyCategories: v })} />
        <div className="flex items-center gap-[14px] px-[16px] py-[12px]">
          <span className="w-[36px] shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] leading-[18px] text-gold-1">{t("Game folder")}</span>
            <input value={path} onChange={(e) => setPath(e.target.value)} onBlur={() => void checkPath()} onKeyDown={(e) => e.key === "Enter" && void checkPath()} aria-label={t("Game folder")} className="lol-input mt-[6px] h-[32px] w-full" />
            <span className={`mt-[4px] block text-[12px] ${valid ? "text-grey-muted" : "text-loss"}`}>{valid ? t("Rose finds the game here.") : t("Rose does not find the game in this folder.")}</span>
          </span>
        </div>
      </Box>
    </Group>
  );
}

/* ------------------------------------------------------------------ */
/* Custom mods                                                         */
/* ------------------------------------------------------------------ */

const CATEGORY_NAMES: Record<string, string> = { maps: tk("Maps"), fonts: tk("Fonts"), announcers: tk("Announcers"), others: tk("Others"), ui: tk("Interface"), effects: tk("Effects"), skins: tk("Skins") };

function categoryId(c: unknown): string {
  if (typeof c === "string") return c;
  if (c && typeof c === "object") {
    const o = c as Record<string, unknown>;
    return String(o.id ?? o.category ?? o.name ?? "");
  }
  return "";
}

function ModsGroups() {
  const phase = useRose((s) => s.phase);
  const refresh = useRose((s) => s.refresh);
  const version = useRose((s) => s.modsVersion);
  const [categories, setCategories] = useState<string[]>([]);
  useEffect(() => {
    roseAsk<RoseMessage>({ type: "request-manage-categories" }, "manage-categories-response")
      .then((r) => setCategories((Array.isArray(r.categories) ? r.categories : []).map(categoryId).filter(Boolean)))
      .catch(() => setCategories(["maps", "fonts", "announcers", "others"]));
    void roseSend({ type: "request-mods-refresh-state" }).catch(() => undefined);
  }, [version]);
  const busy = !!phase && ROSE_BUSY_PHASES.includes(phase);
  const refreshAll = () =>
    void roseAsk<RoseMessage>({ type: "refresh-mods", all: true }, "mods-refresh-result", () => true, 10 * 60_000)
      .then((r) => (r.success === false ? notify.error(t("Rose could not refresh the mods"), typeof r.error === "string" ? r.error : undefined) : notify.success(t("Mods refreshed"), t("{n} of {total}", { n: Number(r.refreshed) || 0, total: Number(r.total) || 0 }))))
      .catch((e: unknown) => notify.error(t("Rose could not refresh the mods"), roseError(e)));
  return (
    <div className="flex flex-col gap-[22px]">
      <Group
        title={t("Custom mods")}
        note={busy ? t("Rose refreshes mods only outside champion select and games.") : t("After a game patch, mods have to be fitted to the game's files again: Refresh all.")}
        actions={
          refresh?.running ? (
            <button type="button" className="lol-btn-ghost h-[28px] !py-0 text-[12px]" onClick={() => void roseSend({ type: "stop-mods-refresh" }).catch(() => undefined)}>
              <Square size={12} className="mr-1.5 inline" />
              {t("Stop ({done}/{total})", { done: refresh.done, total: refresh.total })}
            </button>
          ) : (
            <button type="button" className="lol-btn-ghost h-[28px] !py-0 text-[12px]" disabled={busy} onClick={refreshAll}>
              <RefreshCw size={12} className="mr-1.5 inline" />
              {t("Refresh all")}
            </button>
          )
        }
      >
        <AutoHeight>
          <Box>
            {categories.map((c) => (
              <CategoryMods key={c} category={c} version={version} />
            ))}
          </Box>
        </AutoHeight>
      </Group>
      <ChampionMods version={version} />
    </div>
  );
}

function CategoryMods({ category, version }: { category: string; version: number }) {
  const [mods, setMods] = useState<RoseMod[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    roseAsk<RoseMessage>({ type: "request-manage-category-mods", category }, "manage-category-mods-response", (m) => m.category === category)
      .then((r) => setMods(Array.isArray(r.mods) ? (r.mods as RoseMod[]) : []))
      .catch(() => setMods([]));
  }, [category, version]);
  const label = CATEGORY_NAMES[category] ? t(CATEGORY_NAMES[category]) : category;
  const add = () =>
    void roseAsk<RoseMessage>({ type: "add-custom-mods-category-selected", category }, "folder-opened-response", () => true, 10 * 60_000)
      .then((r) => reportImport(r))
      .catch((e: unknown) => notify.error(t("Could not add the mod"), roseError(e)));
  return (
    <div>
      <div className="flex items-center gap-[14px] px-[16px] py-[10px]">
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="block text-[14px] leading-[18px] text-gold-1">{label}</span>
          <span className="block text-[12px] text-grey-muted">{mods === null ? "…" : t("{n} mods", { n: mods.length })}</span>
        </button>
        <button type="button" className="lol-btn-ghost h-[30px] !py-0 text-[12px]" onClick={add}>
          <Plus size={13} className="mr-1 inline" />
          {t("Add")}
        </button>
      </div>
      <Collapse open={open && !!mods?.length}>
        <ModRows
          mods={mods ?? []}
          rename={(m, newName) => roseAsk<RoseMessage>({ type: "rename-category-mod", category, modName: m.modName ?? m.name ?? modKey(m), newName }, "category-mod-renamed", (r) => r.category === category)}
          remove={(m) => roseAsk<RoseMessage>({ type: "delete-category-mod", category, modName: m.modName ?? m.name ?? modKey(m) }, "category-mod-deleted", (r) => r.category === category)}
        />
      </Collapse>
    </div>
  );
}

function reportImport(r: RoseMessage) {
  if (r.cancelled) return;
  const imported = Array.isArray(r.imported) ? r.imported.length : 0;
  const errors = Array.isArray(r.importErrors) ? r.importErrors.length : 0;
  if (r.success === false || (!imported && errors)) notify.error(t("Could not add the mod"), typeof r.error === "string" ? r.error : undefined);
  else notify.success(t("Mod added"), errors ? t("{n} files could not be added.", { n: errors }) : undefined);
}

/** A list of mods with renaming and deleting. */
function ModRows({ mods, rename, remove }: { mods: RoseMod[]; rename: (m: RoseMod, name: string) => Promise<RoseMessage>; remove: (m: RoseMod) => Promise<RoseMessage> }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<RoseMod | null>(null);
  const [busy, setBusy] = useState(false);
  const fail = (title: string) => (e: unknown) => notify.error(title, roseError(e));
  const done = (title: string) => (r: RoseMessage) => r.success === false && notify.error(title, typeof r.error === "string" ? r.error : undefined);
  const commit = (m: RoseMod) => {
    setEditing(null);
    const next = name.trim();
    if (next && next !== modName(m)) void rename(m, next).then(done(t("Could not rename the mod"))).catch(fail(t("Could not rename the mod")));
  };
  return (
    <div className="border-t border-hex-line bg-hex-black/30">
      {mods.map((m) => {
        const key = modKey(m);
        return (
          <div key={key} className="flex h-[40px] items-center gap-[10px] pl-[30px] pr-[16px]">
            {editing === key ? (
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => commit(m)} onKeyDown={(e) => (e.key === "Enter" ? commit(m) : e.key === "Escape" && setEditing(null))} aria-label={t("Name")} className="lol-input h-[28px] min-w-0 flex-1" />
            ) : (
              <span className="min-w-0 flex-1 truncate text-[13px] text-grey-1" title={key}>
                {modName(m)}
              </span>
            )}
            {m.needsRefresh && <span className="shrink-0 text-[11px] text-gold-3">{t("Needs refreshing")}</span>}
            <button
              type="button"
              aria-label={t("Rename")}
              className="flex h-[26px] w-[26px] shrink-0 items-center justify-center text-grey-2 transition-colors duration-150 hover:text-gold-1"
              onClick={() => {
                setName(modName(m));
                setEditing(key);
              }}
            >
              <Pencil size={13} />
            </button>
            <button type="button" aria-label={t("Delete")} className="flex h-[26px] w-[26px] shrink-0 items-center justify-center text-grey-2 transition-colors duration-150 hover:text-loss" onClick={() => setDeleting(m)}>
              <Trash2 size={13} />
            </button>
          </div>
        );
      })}
      <ConfirmDialog
        open={!!deleting}
        title={t("Delete this mod?")}
        danger
        busy={busy}
        confirmLabel={t("Delete")}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          setBusy(true);
          remove(deleting)
            .then(done(t("Could not delete the mod")))
            .catch(fail(t("Could not delete the mod")))
            .finally(() => {
              setBusy(false);
              setDeleting(null);
            });
        }}
      >
        <p className="text-[13px] text-grey-1">{t("Rose deletes {name} from its mods folder.", { name: deleting ? modName(deleting) : "" })}</p>
      </ConfirmDialog>
    </div>
  );
}

interface SkinInfo {
  id: number;
  name: string;
  isBase?: boolean;
}

function ChampionMods({ version }: { version: number }) {
  const [champions, setChampions] = useState<{ id: number; name: string }[]>([]);
  const [championId, setChampionId] = useState("");
  const [mods, setMods] = useState<RoseMod[] | null>(null);
  const [skinId, setSkinId] = useState("");
  const { data: skins } = useGameData<Record<string, SkinInfo>>("skins.json");
  const owned = useOwned("CHAMPION_SKIN");
  useEffect(() => {
    roseAsk<RoseMessage>({ type: "add-custom-mods-champion-selected", action: "list" }, "champions-list-response")
      .then((r) => setChampions((Array.isArray(r.champions) ? (r.champions as { id: number; name: string }[]) : []).slice().sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setChampions([]));
  }, []);
  const id = Number(championId);
  useEffect(() => {
    setMods(null);
    if (!id) return;
    roseAsk<RoseMessage>({ type: "request-manage-champion-mods", championId: id }, "manage-champion-mods-response", (m) => Number(m.championId) === id)
      .then((r) => setMods(Array.isArray(r.mods) ? (r.mods as RoseMod[]) : []))
      .catch(() => setMods([]));
  }, [id, version]);
  // Only skins you own (and the base one) can be a mod's target here.
  const mine = useMemo(() => {
    if (!id || !skins) return [];
    return Object.values(skins)
      .filter((s) => Math.floor(s.id / 1000) === id && (s.isBase || s.id % 1000 === 0 || owned.map.has(s.id)))
      .sort((a, b) => a.id - b.id);
  }, [id, skins, owned.map]);
  useEffect(() => setSkinId(id ? String(id * 1000) : ""), [id]);
  const add = () =>
    void roseAsk<RoseMessage>({ type: "add-custom-mods-skin-selected", action: "create", championId: id, skinIds: [Number(skinId)] }, "folder-opened-response", () => true, 10 * 60_000)
      .then((r) => reportImport(r))
      .catch((e: unknown) => notify.error(t("Could not add the mod"), roseError(e)));
  return (
    <Group title={t("Champion mods")} note={t("A champion's mod is set on one of your own skins; in champion select it can be chosen when that skin is.")}>
      <Box>
        <div className="flex items-center gap-[10px] px-[16px] py-[12px]">
          <Select className="min-w-0 flex-1" aria-label={t("Champion")} placeholder={t("Choose a champion")} value={championId} onChange={setChampionId} options={champions.map((c) => ({ value: String(c.id), label: c.name }))} />
          <Select className="w-[220px]" aria-label={t("Skin")} disabled={!id} value={skinId} onChange={setSkinId} options={mine.map((s) => ({ value: String(s.id), label: s.name }))} />
          <button type="button" className="lol-btn-ghost h-[34px] !py-0" disabled={!id || !skinId} onClick={add}>
            <Plus size={13} className="mr-1 inline" />
            {t("Add")}
          </button>
        </div>
        <Collapse open={!!id}>
          {mods === null ? (
            <div className="flex h-[40px] items-center justify-center">
              <Spinner size={14} />
            </div>
          ) : mods.length === 0 ? (
            <p className="px-[16px] py-[12px] text-[12px] text-grey-muted">{t("No mods for this champion yet.")}</p>
          ) : (
            <ModRows
              mods={mods}
              rename={(m, newName) => roseAsk<RoseMessage>({ type: "rename-champion-mod", championId: id, modName: m.modName ?? modName(m), relativePath: m.relativePath, newName }, "champion-mod-renamed", (r) => Number(r.championId) === id)}
              remove={(m) => roseAsk<RoseMessage>({ type: "delete-champion-mod", championId: id, modName: m.modName ?? modName(m), relativePath: m.relativePath }, "champion-mod-deleted", (r) => Number(r.championId) === id)}
            />
          )}
        </Collapse>
      </Box>
    </Group>
  );
}

