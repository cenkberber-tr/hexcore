// Settings › Look: the theme, what stands behind the pages, the opening, and which pictures move.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Expand, GalleryHorizontalEnd, Grid3x3, ImageIcon, PersonStanding, Pipette, Play, Tag, Volume2, Wind } from "lucide-react";
import { ColourField } from "@/components/ColourField";
import { Collapse } from "@/components/motion";
import { OwnMediaTiles, PageBackgroundPanel, Tile } from "@/features/settings/PageBackgroundPanel";
import { Item } from "@/features/settings/parts";
import { THEMES, themeOf, themeVars, TONES, toRgb } from "@/lib/themes";
import { useOwnMedia } from "@/lib/ownMedia";
import { OpeningVideo } from "@/shell/splash/OpeningVideo";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { useGeneralTheme, useThemeTry } from "@/stores/theme";
import { t } from "@/i18n";
import { Box, Group, Option } from "./ui";

/** A small picture of the theme: its background, its light and its gold. The page is drawn on it. */
function ThemeSwatch({ choice }: { choice: string }) {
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
  const theme = useGeneralTheme();
  const set = useSettings((s) => s.set);
  const own = themeOf(theme).id.startsWith("#");
  const [picking, setPicking] = useState(own);
  const choose = (id: string) => {
    setPicking(false);
    set("theme", id);
  };
  return (
    <Item id="theme" flush>
      <Group title={t("Theme")} note={t("Every page, menu, frame and icon takes the theme's colours, and so does the smoke. RP, ranks, mastery, honor and rarities keep their own.")}>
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
      </Group>
    </Item>
  );
}

function OpeningPanel() {
  const s = useSettings();
  const own = useOwnMedia((m) => m.items.find((i) => i.id === s.openingVideo));
  const [shown, setShown] = useState(false);
  return (
    <Group title={t("Opening")} note={t("Plays up to 30 seconds when Hexcore opens; a click skips it. With Reduce motion Hexcore opens without either.")}>
      <Item id="openingVideo" flush>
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
        <Collapse open={!!own}>
          <div className="pt-[10px]">
            <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => setShown(true)}>
              <Play size={12} /> {t("Watch it")}
            </button>
          </div>
        </Collapse>
      </Item>
      <Box className="mt-[12px]">
        <Item id="openingSound" flush>
          <Option icon={Volume2} label={t("Opening sounds")} detail={t("Also the sound of your own video.")} checked={s.openingSound} onChange={(v) => s.set("openingSound", v)} />
        </Item>
      </Box>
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
    </Group>
  );
}

function Pictures() {
  const s = useSettings();
  return (
    <Group title={t("Animation and pictures")}>
      <Box>
        <Item id="reduceMotion" flush>
          <Option icon={PersonStanding} label={t("Reduce motion")} checked={s.reduceMotion} onChange={(v) => s.set("reduceMotion", v)} />
        </Item>
        <Item id="backgroundVideo" flush>
          <Option icon={Wind} label={t("Animated background")} detail={t("What moves behind the pages. The sign-in screen's videos have their own switch there. Off while Reduce motion is on.")} checked={s.backgroundVideo} onChange={(v) => s.set("backgroundVideo", v)} />
        </Item>
        <Item id="clientBackgrounds" flush>
          <Option
            icon={ImageIcon}
            label={t("The client's own backgrounds")}
            detail={t("Champion select, Loot, The Sanctum, Challenges, match details, the game, honor and celebration screens show the client's background. Off, Hexcore's stands everywhere.")}
            checked={s.clientBackgrounds}
            onChange={(v) => s.set("clientBackgrounds", v)}
          />
        </Item>
        <Item id="stillShopCards" flush>
          <Option icon={Tag} label={t("Turn off Your Shop's card animations")} detail={t("The cards show their skin at once. Off, the client's smoke and reveal videos play.")} checked={s.stillShopCards} onChange={(v) => s.set("stillShopCards", v)} />
        </Item>
        <Item id="stillMayhemCards" flush>
          <Option icon={GalleryHorizontalEnd} label={t("Turn off ARAM: Mayhem's card animations")} detail={t("The champion cards are there at once. Off, they are dealt and turned over as in the client, so you choose about two seconds later.")} checked={s.stillMayhemCards} onChange={(v) => s.set("stillMayhemCards", v)} />
        </Item>
        <Item id="flatChampionGrid" flush>
          <Option icon={Grid3x3} label={t("Turn off champion select's 3D champion grid")} detail={t("The grid is a flat list with a beginning and an end. Off, it curves like the inside of a ball and scrolls round without an end.")} checked={s.flatChampionGrid} onChange={(v) => s.set("flatChampionGrid", v)} />
        </Item>
        <Item id="hdSplash" flush>
          <Option icon={Expand} label={t("4K splash art")} detail={t("The champion's card shows skins in 4K from Nerfplz, an unofficial fan site.")} checked={s.hdSplash} onChange={(v) => s.set("hdSplash", v)} />
        </Item>
      </Box>
    </Group>
  );
}

export function LookSection() {
  return (
    <div className="flex flex-col gap-[22px]">
      <ThemePanel />
      <Item id="pageBackground" flush>
        <PageBackgroundPanel />
      </Item>
      <Pictures />
      <OpeningPanel />
    </div>
  );
}
