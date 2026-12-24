// Hexcore Panel › Premium: whether it is on, the box for a code, and what premium has, each a click
// away from where it is set up.
import { useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Clapperboard,
  Expand,
  Gem,
  Hourglass,
  IdCard,
  Layers,
  Lock,
  MessageSquareText,
  Palette,
  Route,
  Save,
  Scale,
  ShoppingBag,
  Users,
  type LucideIcon,
} from "lucide-react";
import { english } from "@/components/EnglishWords";
import { Collapse } from "@/components/motion";
import { ConfirmDialog } from "@/components/ui";
import { Item } from "@/features/settings/parts";
import { FEATURES, isOpen, lastDate, licenseOver, tierOf, type Feature, type FeatureId } from "@/lib/features";
import { errorMessage } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { usePanel } from "@/stores/panel";
import { useIsPremium, usePremium } from "@/stores/premium";
import { localeTag, t } from "@/i18n";
import { Group, Mark } from "./ui";

const ICONS: Partial<Record<FeatureId, LucideIcon>> = {
  themes: Palette,
  openingVideo: Clapperboard,
  hdSplash: Expand,
  automationProfiles: Layers,
  laneLists: Route,
  autoItemSet: ShoppingBag,
  autoChat: MessageSquareText,
  queueTimers: Hourglass,
  accountSettings: Users,
  profileLayouts: IdCard,
  compare: Scale,
  weeklySummary: CalendarDays,
  backup: Save,
};

const dateOf = (d: Date) => d.toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" });

function explain(e: unknown): string {
  const text = errorMessage(e);
  if (text.includes("PREMIUM_BAD_CODE")) return t("This code isn't valid. Copy all of it, from HEX- to the end.");
  if (text.includes("PREMIUM_CODE_OVER")) return t("This code has run out.");
  return text;
}

function CodeBox() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  async function redeem() {
    setBusy(true);
    try {
      await usePremium.getState().redeem(code);
      setCode("");
      notify.success(t("Premium is on"), t("Thank you! Every premium feature is open now."));
    } catch (e) {
      setWrong(explain(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void redeem();
      }}
    >
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setWrong(null);
          }}
          placeholder={t("Premium code")}
          aria-label={t("Premium code")}
          aria-invalid={!!wrong}
          spellCheck={false}
          className={`lol-input h-9 min-w-0 flex-1 font-mono text-[12px] ${wrong ? "!border-loss" : ""}`}
        />
        <button type="submit" className="lol-btn h-9 shrink-0 !py-0" disabled={busy || !code.trim()}>
          {t("Turn on")}
        </button>
      </div>
      <Collapse open={!!wrong}>
        <p className="pt-2 text-[12px] text-[#f2c4c4]">{wrong}</p>
      </Collapse>
    </form>
  );
}

function open(f: Feature) {
  if (f.at === "profile-studio" || f.at === "player-lookup") useNav.getState().go(f.at);
  else usePanel.getState().setSection(f.at);
}

export function PremiumSection() {
  const s = usePremium();
  const on = useIsPremium();
  const [removing, setRemoving] = useState(false);
  const { license } = s;
  const over = !!license && licenseOver(license);
  const last = license && lastDate(license);
  const list = FEATURES.filter((f) => tierOf(s, f.id) === "premium");
  return (
    <div className="flex flex-col gap-[22px]">
      <section className="lol-panel-gold relative overflow-hidden p-5">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_120%_at_100%_0%,rgb(var(--gold-3)/0.16),transparent)]" />
        <div className="relative flex items-center gap-4">
          <span className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center border-2 transition-colors duration-300 ${on ? "border-gold-2 bg-gold-6 text-gold-1" : "border-gold-5 bg-hex-black text-gold-4"}`}>
            <Gem size={24} strokeWidth={1.6} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="lol-title text-[20px]">{english(on ? t("Hexcore Premium is on") : t("Hexcore Premium"))}</h2>
            <p className="mt-0.5 text-[13px] text-grey-muted">
              {license && !over
                ? last
                  ? t("For {name}, until {date}.", { name: license.name, date: dateOf(last) })
                  : t("For {name}, for good.", { name: license.name })
                : over
                  ? t("Your code ran out on {date}. Enter a new one to go on.", { date: dateOf(last!) })
                  : s.admin
                    ? on
                      ? t("This is the maintainer's computer: everything is open without a code.")
                      : t("Seen as someone without premium. Change it under Admin.")
                    : t("Extra features for Hexcore. Enter your code to open them.")}
            </p>
          </div>
          {license && (
            <button type="button" className="lol-btn-ghost lol-btn-sm shrink-0" onClick={() => setRemoving(true)}>
              {t("Remove the code")}
            </button>
          )}
        </div>
        <Collapse open={!license || over}>
          <div className="relative pt-4">
            <CodeBox />
          </div>
        </Collapse>
      </section>
      <Group title={t("What premium has")} note={t("A click opens where each is set up.")}>
        <div className="grid grid-cols-2 gap-[10px]">
          {list.map((f) => {
            const has = isOpen(s, f.id);
            return (
              <Item key={f.id} id={f.id} flush>
                <button type="button" onClick={() => open(f)} className="group flex h-[66px] w-full items-center gap-[13px] border border-hex-line bg-hex-panel/80 px-[14px] text-left outline-none transition-colors duration-150 hover:border-gold-4 focus-visible:border-gold-2">
                  <Mark icon={ICONS[f.id] ?? Gem} on={has} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-[7px] text-[13px] leading-[17px] text-gold-1">
                      <span className="truncate">{t(f.label)}</span>
                      {has ? <Check size={13} strokeWidth={2.6} className="shrink-0 text-gold-2" /> : <Lock size={12} className="shrink-0 text-grey-2" />}
                    </span>
                    <span className="mt-[2px] line-clamp-2 text-[12px] leading-[15px] text-grey-muted">{"detail" in f && t(f.detail)}</span>
                  </span>
                  <ChevronRight size={15} className="shrink-0 text-grey-2 transition-colors duration-150 group-hover:text-gold-2" />
                </button>
              </Item>
            );
          })}
        </div>
      </Group>
      <ConfirmDialog
        open={removing}
        title={t("Remove the code?")}
        confirmLabel={t("Remove")}
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          void s.remove().catch((e) => notify.error(errorMessage(e)));
        }}
      >
        {t("Premium features close on this computer. The same code can be entered again.")}
      </ConfirmDialog>
    </div>
  );
}
