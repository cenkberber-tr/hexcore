// Hexcore Panel › Backup: Hexcore's settings to a file, and back from one, part by part (lib/backup.ts).
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, Upload } from "lucide-react";
import { PremiumOnly } from "@/components/Premium";
import { Checkbox, ConfirmDialog } from "@/components/ui";
import { Item, Page, Row, Rows } from "@/features/settings/parts";
import { BACKUP_MAX, makeBackup, readBackup } from "@/lib/backup";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { rehydrateStore } from "@/stores/persist";
import { localeTag, t } from "@/i18n";

/** After the stores and the settings file are written. */
const RELOAD_MS = 600;

export function BackupSection() {
  const [found, setFound] = useState<ReturnType<typeof readBackup>>(null);
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  async function save() {
    const day = new Date().toLocaleDateString("sv");
    try {
      const done = await invoke<boolean>("json_file_save", { label: t("Hexcore backup"), name: `Hexcore-${day}.json`, text: makeBackup((k) => localStorage.getItem(k)) });
      if (done) notify.success(t("Backup saved"));
    } catch (e) {
      notify.error(t("Could not save the backup"), errorMessage(e));
    }
  }
  async function open() {
    try {
      const file = await invoke<{ text: string; tooBig: boolean } | null>("json_file_open", { label: t("Hexcore backup"), max: BACKUP_MAX });
      if (!file) return;
      const backup = file.tooBig ? null : readBackup(file.text);
      if (!backup) return notify.error(t("This isn't a Hexcore backup"), t("Choose a file saved with Save to a file."));
      setFound(backup);
      setChosen(backup.parts.map((p) => p.part.id));
      setAsking(true);
    } catch (e) {
      notify.error(t("Could not open the backup"), errorMessage(e));
    }
  }
  function restore() {
    setAsking(false);
    for (const { part, stores } of found?.parts ?? []) {
      if (!chosen.includes(part.id)) continue;
      for (const [key, value] of Object.entries(stores)) {
        localStorage.setItem(key, value);
        rehydrateStore(key);
      }
    }
    notify.success(t("Backup restored"), t("Hexcore reloads now."));
    window.setTimeout(() => window.location.reload(), RELOAD_MS);
  }
  return (
    <Page>
      <Item id="backup" flush>
        <PremiumOnly id="backup">
          <Rows title={t("Backup")}>
            <div className="px-5">
              <Row title={t("Save to a file")} detail={t("Look, automation, lists, presets and the rest of Hexcore's settings. No accounts, passwords, codes or chats.")}>
                <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!isTauri()} onClick={() => void save()}>
                  <Download size={12} /> {t("Save")}
                </button>
              </Row>
            </div>
            <div className="px-5">
              <Row title={t("Restore from a file")} detail={t("You choose which parts come back. What they replace is lost, so save a backup first if you want to keep it.")}>
                <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!isTauri()} onClick={() => void open()}>
                  <Upload size={12} /> {t("Choose a file")}
                </button>
              </Row>
            </div>
            <p className="px-5 py-3 text-[12px] leading-[17px] text-grey-faint">{t("Your own photos and videos aren't in the file. On another computer, add them again and choose them.")}</p>
          </Rows>
        </PremiumOnly>
      </Item>
      <ConfirmDialog open={asking} title={t("Restore this backup?")} confirmLabel={t("Restore")} onCancel={() => setAsking(false)} onConfirm={restore}>
        <p>{t("Saved on {date}. Choose what to restore:", { date: new Date(found?.at ?? 0).toLocaleString(localeTag(), { dateStyle: "long", timeStyle: "short" }) })}</p>
        <div className="mt-3 flex flex-col gap-2.5">
          {found?.parts.map(({ part }) => (
            <Checkbox key={part.id} alignTop checked={chosen.includes(part.id)} onChange={(on) => setChosen((c) => (on ? [...c, part.id] : c.filter((x) => x !== part.id)))} label={t(part.label)} detail={t(part.detail)} />
          ))}
        </div>
      </ConfirmDialog>
    </Page>
  );
}
