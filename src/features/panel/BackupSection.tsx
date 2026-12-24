// Hexcore Panel › Backup: Hexcore's settings to a file, and back from one, part by part (lib/backup.ts).
import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Download, Upload, type LucideIcon } from "lucide-react";
import { PremiumOnly } from "@/components/Premium";
import { Checkbox, ConfirmDialog } from "@/components/ui";
import { Item } from "@/features/settings/parts";
import { BACKUP_MAX, BACKUP_PARTS, makeBackup, readBackup } from "@/lib/backup";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { rehydrateStore } from "@/stores/persist";
import { useLastBackup } from "@/stores/lastBackup";
import { localeTag, t } from "@/i18n";
import { Box, Group, Mark } from "./ui";

/** After the stores and the settings file are written. */
const RELOAD_MS = 600;

export function BackupSection() {
  const at = useLastBackup((x) => x.at);
  const [found, setFound] = useState<ReturnType<typeof readBackup>>(null);
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  async function save() {
    const day = new Date().toLocaleDateString("sv");
    try {
      const done = await invoke<boolean>("json_file_save", { label: t("Hexcore backup"), name: `Hexcore-${day}.json`, text: makeBackup((k) => localStorage.getItem(k)) });
      if (!done) return;
      useLastBackup.setState({ at: Date.now() });
      notify.success(t("Backup saved"));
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
    <div className="flex flex-col gap-[22px]">
      <Item id="backup" flush>
        <PremiumOnly id="backup">
          <div className="grid grid-cols-2 gap-[14px]">
            <Action
              icon={Download}
              title={t("Save to a file")}
              detail={at ? t("Last saved on this computer: {date}", { date: new Date(at).toLocaleString(localeTag(), { dateStyle: "long", timeStyle: "short" }) }) : t("Nothing has been saved on this computer yet.")}
            >
              <button type="button" className="lol-btn lol-btn-sm" disabled={!isTauri()} onClick={() => void save()}>
                {t("Save")}
              </button>
            </Action>
            <Action icon={Upload} title={t("Restore from a file")} detail={t("You choose which parts come back. What they replace is lost, so save a backup first if you want to keep it.")}>
              <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!isTauri()} onClick={() => void open()}>
                {t("Choose a file")}
              </button>
            </Action>
          </div>
        </PremiumOnly>
      </Item>
      <Group title={t("What is in the file")} note={t("Accounts, passwords, codes and chats are never in it, nor your own photos and videos: on another computer, add those again and choose them.")}>
        <Box>
          {BACKUP_PARTS.map((p) => (
            <div key={p.id} className="flex items-start gap-[12px] px-[16px] py-[11px]">
              <Check size={15} strokeWidth={2.4} className="mt-[2px] shrink-0 text-gold-2" />
              <span className="min-w-0">
                <span className="block text-[13px] leading-[18px] text-gold-1">{t(p.label)}</span>
                <span className="block text-[12px] leading-[17px] text-grey-muted">{t(p.detail)}</span>
              </span>
            </div>
          ))}
        </Box>
      </Group>
      <ConfirmDialog open={asking} title={t("Restore this backup?")} confirmLabel={t("Restore")} onCancel={() => setAsking(false)} onConfirm={restore}>
        <p>{t("Saved on {date}. Choose what to restore:", { date: new Date(found?.at ?? 0).toLocaleString(localeTag(), { dateStyle: "long", timeStyle: "short" }) })}</p>
        <div className="mt-3 flex flex-col gap-2.5">
          {found?.parts.map(({ part }) => (
            <Checkbox key={part.id} alignTop checked={chosen.includes(part.id)} onChange={(on) => setChosen((c) => (on ? [...c, part.id] : c.filter((x) => x !== part.id)))} label={t(part.label)} detail={t(part.detail)} />
          ))}
        </div>
      </ConfirmDialog>
    </div>
  );
}

function Action({ icon, title, detail, children }: { icon: LucideIcon; title: string; detail: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col border border-hex-line bg-hex-panel/80 p-[18px]">
      <Mark icon={icon} on size={44} />
      <div className="mt-[14px] font-display text-[16px] font-bold leading-[20px] text-gold-1">{title}</div>
      <p className="mb-[16px] mt-[4px] flex-1 text-[12px] leading-[17px] text-grey-muted">{detail}</p>
      <div>{children}</div>
    </div>
  );
}
