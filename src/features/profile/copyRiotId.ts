import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** Puts "Name#TAG" on the clipboard and says so. */
export function copyRiotId({ gameName, tagLine }: { gameName: string; tagLine: string }): void {
  const id = `${gameName}#${tagLine}`;
  void navigator.clipboard.writeText(id).then(
    () => notify.success(t("Riot ID copied"), id),
    () => notify.error(t("Could not copy")),
  );
}
