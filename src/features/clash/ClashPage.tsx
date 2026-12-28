// Clash, laid out like the client's (rcp-fe-lol-clash): Hub (the tournament at the left, the schedule
// or your past runs beside it), Team (or Find a Team), Bracket, Winners and Awards; the tabs are the row
// under the top bar (shell/ClashSubNav). Everything comes from the client's own /lol-clash.
//
// On top of the client's: past tournaments' winners can be searched by player, too, and the hub shows
// when each tier locks in instead of a chart.
import { RequiresClient } from "@/components/RequiresClient";
import { FadeSwitch } from "@/components/motion";
import { PageBackdrop } from "@/components/PageBackdrop";
import { InlineError, Spinner } from "@/components/ui";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { usePageView } from "@/stores/navigation";
import { localeTag, t } from "@/i18n";
import { AwardsTab } from "./AwardsTab";
import { BracketTab } from "./BracketTab";
import { CLASH_ART, useClash, useClashSample } from "./data";
import { HubTab } from "./HubTab";
import { Empty } from "./parts";
import { clashTabOf, type ClashTab } from "./tabs";
import { TeamTab } from "./TeamTab";
import { WinnersTab } from "./WinnersTab";

const CUPS = ["aram2022", "bandle_city", "bilgewater", "conqueror", "copilot", "demacia", "freljord", "ionia", "ixtal", "mount_targon", "msi2021", "msi2022", "msi2023", "msi2024", "noxus", "piltover", "preseason2022", "shadow_isles", "shurima", "void", "worlds2020", "worlds2021", "worlds2022", "worlds2023", "worlds2024", "zaun"];

export default function ClashPage() {
  // The samples need no client.
  const sample = useClashSample((s) => !!s.sample);
  return sample ? <Clash /> : (
    <RequiresClient>
      <Clash />
    </RequiresClient>
  );
}

function Clash() {
  const clash = useClash();
  const tab = clashTabOf(usePageView<ClashTab>("clashTab"), clash);
  const theme = clash.tournament?.nameLocKey ?? "";
  const art = tab === "bracket" || tab === "hub" || tab === "team" ? (CUPS.includes(theme) ? theme : "default") : null;
  if (clash.loading) return <div className="flex h-full items-center justify-center"><Spinner size={32} /></div>;
  if (clash.error) return <div className="p-8"><InlineError message={clash.error} /></div>;
  return (
    <div className="relative h-full overflow-hidden">
      {art && (
        <PageBackdrop>
          <ClientBackground>
            <img src={`${CLASH_ART}/background/background-${art}.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-hex-black/80" />
          </ClientBackground>
        </PageBackdrop>
      )}
      <FadeSwitch id={tab} className="h-full px-[35px] pb-[13px] pt-[20px]">
        {clash.off ? (
          <Empty art={`${CLASH_ART}/hub/voice-poro.png`} title={clash.off.estimatedEnableTimeMillis > 0 ? t("Clash is turned off right now. It comes back on {date}.", { date: new Date(clash.off.estimatedEnableTimeMillis).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) }) : t("Clash is turned off right now.")} />
        ) : tab === "hub" ? <HubTab clash={clash} />
          : tab === "team" ? <TeamTab clash={clash} />
          : tab === "bracket" ? <BracketTab clash={clash} />
          : tab === "winners" ? <WinnersTab />
          : <AwardsTab />}
      </FadeSwitch>
    </div>
  );
}
