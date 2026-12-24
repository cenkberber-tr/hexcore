// Hexcore Panel › Look: the theme, the opening, and the pictures behind the pages.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Pipette, Play } from "lucide-react";
import { ColourField } from "@/components/ColourField";
import { Collapse } from "@/components/motion";
import { PremiumOnly } from "@/components/Premium";
import { Panel, Toggle } from "@/components/ui";
import { LookPanels } from "@/features/settings/AppTabs";
import { OwnMediaTiles, Tile } from "@/features/settings/PageBackgroundPanel";
import { Item, Page } from "@/features/settings/parts";
import { THEMES, themeOf, themeVars, TONES, toRgb } from "@/lib/themes";
import { useOwnMedia } from "@/lib/ownMedia";
import { OpeningVideo } from "@/shell/splash/OpeningVideo";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { useAccountTheme, useThemeTry } from "@/stores/theme";
import { t } from "@/i18n";

/** A small picture of the theme: its background, its light and its gold. */
export function ThemeSwatch({ choice }: { choice: string }) {
  const vars = themeVars(choice);
  const tone = (name: keyof typeof TONES.gold | keyof typeof TONES.glow) => `rgb(${vars[name] ?? toRgb({ ...TONES.gold, ...TONES.glow }[name]).join(" ")})`;
  return (
    <span aria-hidden className="absolute inset-0" style={{ background: `radial-gradient(70% 90% at 80% 110%, ${tone("teal-4")}, transparent), ${tone("hex-black")}` }}>
      <span className="absolute left-[10%] right-[10%] top-[24%] h-[3px]" style={{ background: tone("gold-2") }} />
      <span className="absolute left-[10%] top-[42%] h-[3px] w-[44%]" style={{ background: tone("gold-1") }} />
      <span className="absolute left-[10%] top-[56%] h-[3px] w-[30%]" style={{ background: tone("gold-4") }} />
      <span className="absolute bottom-[14%] right-[10%] h-[22%] w-[26%] border" style={{ background: tone("hex-raised"), borderColor: tone("gold-3") }} />
    </span>
  );
}

function ThemePanel() {
  const theme = useSettings((s) => s.theme);
  const set = useSettings((s) => s.set);
  const account = useAccountTheme();
  const own = themeOf(theme).id.startsWith("#");
  const [picking, setPicking] = useState(own);
  const choose = (id: string) => {
    setPicking(false);
    set("theme", id);
  };
  return (
    <Item id="theme" flush>
      <PremiumOnly id="themes">
        <Panel title={t("Theme")} bodyClassName="px-5 py-4">
          <div className="grid grid-cols-4 gap-[12px]">
            {THEMES.map((x) => (
              <Tile key={x.id} name={t(x.name)} selected={!picking && themeOf(theme).id === x.id} onClick={() => choose(x.id)}>
                <ThemeSwatch choice={x.id} />
              </Tile>
            ))}
            <Tile name={t("Your own colour")} selected={picking || own} onClick={() => setPicking(true)}>
              {own ? <ThemeSwatch choice={theme} /> : <span className="absolute inset-0 flex items-center justify-center text-gold-3"><Pipette size={20} /></span>}
            </Tile>
          </div>
          <Collapse open={picking || own}>
            <div className="w-[260px] pt-[14px]">
              <ColourField
                saved={own ? theme : undefined}
                start="#c8aa6e"
                onTry={(colour) => useThemeTry.getState().attempt(colour)}
                onChoose={(colour) => {
                  useThemeTry.getState().attempt(null);
                  if (colour) set("theme", colour);
                }}
              />
            </div>
          </Collapse>
          {account && <p className="pt-[12px] text-[12px] leading-[17px] text-gold-3">{t("The account you are signed in to has a theme of its own ({name}), which shows instead. Change it under Accounts.", { name: t(themeOf(account).name) })}</p>}
          <p className="pt-[12px] text-[12px] leading-[17px] text-grey-faint">{t("Every page, menu and the smoke take the theme's colours. The client's own pictures and frames stay as they are.")}</p>
        </Panel>
      </PremiumOnly>
    </Item>
  );
}

function OpeningPanel() {
  const s = useSettings();
  const own = useOwnMedia((m) => m.items.find((i) => i.id === s.openingVideo));
  const [shown, setShown] = useState(false);
  return (
    <Panel title={t("Opening")} bodyClassName="divide-y divide-hex-line py-1">
      <Item id="openingSound">
        <Toggle label={t("Opening sounds")} detail={t("Also the sound of your own video.")} checked={s.openingSound} onChange={(v) => s.set("openingSound", v)} />
      </Item>
      <Item id="openingVideo">
        <PremiumOnly id="openingVideo">
          <div className="py-4">
            <div className="mb-[12px] flex h-[30px] items-center justify-between gap-4">
              <span className="text-[13px] text-gold-1">{t("Your own opening")}</span>
              <button type="button" disabled={!own} className={`lol-btn-ghost lol-btn-sm transition-opacity duration-150 ${own ? "" : "opacity-0"}`} onClick={() => setShown(true)}>
                <Play size={12} /> {t("Watch it")}
              </button>
            </div>
            <OwnMediaTiles
              only="video"
              chosen={s.openingVideo}
              onChoose={(id) => s.set("openingVideo", id)}
              builtIn={{
                name: t("Hexcore's opening"),
                picture: (
                  <span className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(60%_60%_at_50%_45%,#06264d_0%,#021327_45%,rgb(var(--hex-black))_100%)]">
                    <span className="font-display text-[13px] font-bold uppercase tracking-[0.3em] text-gold-1">Hexcore</span>
                  </span>
                ),
              }}
            />
            <p className="pt-[12px] text-[12px] leading-[17px] text-grey-faint">{t("Plays up to 30 seconds when Hexcore opens; a click skips it. With Reduce motion Hexcore opens without either.")}</p>
          </div>
        </PremiumOnly>
      </Item>
      {shown &&
        own &&
        createPortal(
          <div className="fixed inset-0 z-[250]">
            <OpeningVideo
              id={own.id}
              onDone={() => setShown(false)}
              onFail={() => {
                setShown(false);
                notify.error(t("This video can't be played here."), t("Hexcore's own opening plays instead of it."));
              }}
            />
          </div>,
          document.body,
        )}
    </Panel>
  );
}

export function LookSection() {
  return (
    <Page>
      <ThemePanel />
      <LookPanels />
      <OpeningPanel />
    </Page>
  );
}
