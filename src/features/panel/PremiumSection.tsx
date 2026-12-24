// Hexcore Panel › Premium: whether it is on, the box for a code, and what premium has, each a click
// away from where it is set up.
import { useState } from "react";
import { Check, ChevronRight, Gem, Lock } from "lucide-react";
import { english } from "@/components/EnglishWords";
import { Collapse } from "@/components/motion";
import { ConfirmDialog, Panel } from "@/components/ui";
import { Item, Page } from "@/features/settings/parts";
import { FEATURES, isOpen, lastDate, licenseOver, tierOf, type Feature } from "@/lib/features";
import { errorMessage } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { usePanel } from "@/stores/panel";
import { useIsPremium, usePremium } from "@/stores/premium";
import { localeTag, t } from "@/i18n";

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
    <Page>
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
      <Panel title={t("What premium has")} bodyClassName="grid grid-cols-2 gap-x-px gap-y-px bg-hex-line">
        {list.map((f) => {
          const has = isOpen(s, f.id);
          return (
            <Item key={f.id} id={f.id} flush>
              <button type="button" onClick={() => open(f)} className="group flex h-full w-full items-start gap-3 bg-hex-panel px-4 py-3 text-left transition-colors duration-150 hover:bg-hex-raised">
                <span className={`mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center ${has ? "text-gold-2" : "text-grey-2"}`}>{has ? <Check size={15} strokeWidth={2.6} /> : <Lock size={13} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] text-gold-1">{t(f.label)}</span>
                  <span className="block text-[12px] leading-[16px] text-grey-faint">{"detail" in f && t(f.detail)}</span>
                </span>
                <ChevronRight size={14} className="mt-[2px] shrink-0 text-grey-2 transition-colors duration-150 group-hover:text-gold-2" />
              </button>
            </Item>
          );
        })}
        {/* An odd one out leaves no hole in the grid. */}
        {list.length % 2 === 1 && <span className="bg-hex-panel" />}
      </Panel>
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
    </Page>
  );
}
