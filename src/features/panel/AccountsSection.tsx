// Hexcore Panel › Accounts: what each saved account brings with it when it signs in.
import { useEffect, useState } from "react";
import { SummonerIcon } from "@/components/league";
import { PremiumOnly } from "@/components/Premium";
import { EmptyState, Panel, Select } from "@/components/ui";
import { Item, Page } from "@/features/settings/parts";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accounts as saved, type SavedAccount } from "@/lib/accounts";
import { STANDARD } from "@/lib/automationRules";
import { isTauri } from "@/lib/lcu";
import { THEMES, themeOf } from "@/lib/themes";
import type { CurrentSummoner } from "@/lib/types";
import { useAccountSettings } from "@/stores/accountSettings";
import { useAutomationProfiles } from "@/stores/automationProfiles";
import { useFeature } from "@/stores/premium";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { ThemeSwatch } from "./LookSection";

const GENERAL = "";

interface Row {
  puuid: string;
  name: string;
  icon: number | null;
}

function useAccounts(): Row[] {
  const [list, setList] = useState<SavedAccount[]>([]);
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  useEffect(() => {
    if (!isTauri()) return;
    const read = () => void saved.list().then(setList).catch(() => undefined);
    read();
    window.addEventListener("accounts-changed", read);
    return () => window.removeEventListener("accounts-changed", read);
  }, []);
  const rows = list.filter((a) => a.puuid).map((a) => ({ puuid: a.puuid, name: a.label || `${a.gameName}#${a.tagLine}`, icon: a.snapshot?.profileIconId ?? null }));
  // Signed in to one that isn't saved: it can have its own too.
  if (me?.puuid && !rows.some((r) => r.puuid === me.puuid)) rows.unshift({ puuid: me.puuid, name: `${me.gameName}#${me.tagLine}`, icon: me.profileIconId });
  return rows;
}

export function AccountsSection() {
  const rows = useAccounts();
  const { accounts, current, set } = useAccountSettings();
  const profiles = useAutomationProfiles((s) => s.profiles);
  const hidden = useSettings((s) => s.hideAccountInfo);
  const general = useSettings((s) => s.theme);
  const themesOpen = useFeature("themes");
  const profilesOpen = useFeature("automationProfiles");
  const own = [...new Set(Object.values(accounts).flatMap((a) => (a.theme?.startsWith("#") ? [a.theme] : [])).concat(general.startsWith("#") ? [general] : []))];
  return (
    <Page>
      <Item id="accountSettings" flush>
        <PremiumOnly id="accountSettings">
          <Panel title={t("Settings for each account")} bodyClassName="">
            <p className="border-b border-hex-line px-5 py-3 text-[12px] leading-[17px] text-grey-faint">{t("When you sign in to an account, its theme and automation profile come with it. A mode with its own automation profile goes before the account's.")}</p>
            {rows.length === 0 ? (
              <div className="py-10">
                <EmptyState title={t("No accounts yet")} detail={t("Accounts you save or sign in to show here.")} />
              </div>
            ) : (
              <div className="divide-y divide-hex-line">
                {rows.map((r) => {
                  const mine = accounts[r.puuid] ?? {};
                  return (
                    <div key={r.puuid} className="flex items-center gap-4 px-5 py-3">
                      <SummonerIcon id={r.icon ?? 29} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-[13px] text-gold-1 ${hidden ? "blur-[5px]" : ""}`}>{r.name}</div>
                        <div className="text-[12px] text-grey-faint">{r.puuid === current ? t("Signed in last") : " "}</div>
                      </div>
                      <span className="relative h-[28px] w-[44px] shrink-0 overflow-hidden border border-hex-line">
                        <ThemeSwatch choice={mine.theme ?? general} />
                      </span>
                      <Select
                        size="sm"
                        className="w-[168px]"
                        aria-label={t("Theme")}
                        disabled={!themesOpen}
                        value={mine.theme ?? GENERAL}
                        onChange={(v) => set(r.puuid, { theme: v || undefined })}
                        options={[
                          { value: GENERAL, label: t("General theme") },
                          ...THEMES.map((x) => ({ value: x.id, label: t(x.name) })),
                          ...own.map((c) => ({ value: c, label: `${t(themeOf(c).name)} (${c})` })),
                        ]}
                      />
                      <Select
                        size="sm"
                        className="w-[168px]"
                        aria-label={t("Automation profile")}
                        disabled={!profilesOpen}
                        value={mine.automation && profiles.some((p) => p.id === mine.automation) ? mine.automation : GENERAL}
                        onChange={(v) => set(r.puuid, { automation: v || undefined })}
                        options={[{ value: GENERAL, label: t("Automation as it is") }, ...profiles.map((p) => ({ value: p.id, label: p.id === STANDARD ? t("Standard") : p.name }))]}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </PremiumOnly>
      </Item>
    </Page>
  );
}
