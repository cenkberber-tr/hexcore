// Hexcore Panel › Accounts: what each saved account brings with it when it signs in.
import type { ReactNode } from "react";
import { SummonerIcon } from "@/components/league";
import { PremiumOnly } from "@/components/Premium";
import { EmptyState, Select } from "@/components/ui";
import { Item } from "@/features/settings/parts";
import { STANDARD } from "@/lib/automationRules";
import { THEMES, themeOf } from "@/lib/themes";
import { useAccountSettings } from "@/stores/accountSettings";
import { useAutomationProfiles } from "@/stores/automationProfiles";
import { useFeature } from "@/stores/premium";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { useAccountRows } from "./accountsList";
import { ThemeSwatch } from "./LookSection";

const GENERAL = "";

export function AccountsSection() {
  const rows = useAccountRows();
  const { accounts, current, set } = useAccountSettings();
  const profiles = useAutomationProfiles((s) => s.profiles);
  const hidden = useSettings((s) => s.hideAccountInfo);
  const general = useSettings((s) => s.theme);
  const themesOpen = useFeature("themes");
  const profilesOpen = useFeature("automationProfiles");
  const own = [...new Set(Object.values(accounts).flatMap((a) => (a.theme?.startsWith("#") ? [a.theme] : [])).concat(general.startsWith("#") ? [general] : []))];
  return (
    <Item id="accountSettings" flush>
      <p className="mb-[14px] text-[13px] leading-[19px] text-grey-muted">{t("When you sign in to an account, its theme and automation profile come with it. A mode with its own automation profile goes before the account's.")}</p>
      <PremiumOnly id="accountSettings">
        {rows.length === 0 ? (
          <div className="border border-hex-line bg-hex-panel/80 py-[48px]">
            <EmptyState title={t("No accounts yet")} detail={t("Accounts you save or sign in to show here.")} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-[14px]">
            {rows.map((r) => {
              const mine = accounts[r.puuid] ?? {};
              const last = r.puuid === current;
              return (
                <article key={r.puuid} className={`min-w-0 border bg-hex-panel/80 transition-colors duration-200 ${last ? "border-gold-4" : "border-hex-line"}`}>
                  {/* The account's own colours over its head, as Hexcore will look with it. */}
                  <div className="relative h-[72px] overflow-hidden border-b border-hex-line">
                    <span aria-hidden className="absolute inset-0 opacity-80">
                      <ThemeSwatch choice={mine.theme ?? general} lines={false} />
                    </span>
                    <div className="absolute inset-0 flex items-center gap-[12px] px-[14px]">
                      <SummonerIcon id={r.icon ?? 29} size={44} />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-display text-[16px] font-bold leading-[20px] text-gold-1 ${hidden ? "blur-[5px]" : ""}`}>{r.name}</div>
                        <div className="mt-[2px] h-[16px] text-[12px] leading-[16px] text-[#a09b8c]">{last ? t("Signed in last") : ""}</div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-[8px] p-[14px]">
                    <Field label={t("Theme")}>
                      <Select
                        size="sm"
                        className="w-full"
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
                    </Field>
                    <Field label={t("Automation")}>
                      <Select
                        size="sm"
                        className="w-full"
                        aria-label={t("Automation profile")}
                        disabled={!profilesOpen}
                        value={mine.automation && profiles.some((p) => p.id === mine.automation) ? mine.automation : GENERAL}
                        onChange={(v) => set(r.puuid, { automation: v || undefined })}
                        options={[{ value: GENERAL, label: t("Automation as it is") }, ...profiles.map((p) => ({ value: p.id, label: p.id === STANDARD ? t("Standard") : p.name }))]}
                      />
                    </Field>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </PremiumOnly>
    </Item>
  );
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-[10px]">
    <span className="truncate text-[12px] text-grey-muted">{label}</span>
    {children}
  </div>
);
