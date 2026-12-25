// Hexcore Settings › Champion select: what happens as the draft opens, how Hexcore helps during it, and what the
// game screen shows after it.
import { BarChart3, Eye, LayoutPanelTop, LogIn, Maximize2, Search, Timer, Zap } from "lucide-react";
import { Collapse } from "@/components/motion";
import { CLIENT_HOST } from "@/host/clientHost";
import { Item } from "@/features/settings/parts";
import { matchClientWindow } from "@/lib/bringForward";
import { usePanel } from "@/stores/panel";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { Box, Group, Option, Way } from "./ui";

/** Those the menu counts as on. */
export const CHAMP_SELECT_SWITCHES = ["followChampSelect", "benchQueue", "revealTeamNames", "autoMultiSearch", "liveGame"] as const;

export function ChampSelectSection() {
  const s = useSettings();
  return (
    <div className="flex flex-col gap-[22px]">
      <Group title={t("When it starts")}>
        <Box>
          <Item id="followChampSelect" flush>
            <Option icon={LogIn} label={t("Open Champion Select when it starts")} detail={t("From any page, as soon as the draft begins.")} checked={s.followChampSelect} onChange={(v) => s.set("followChampSelect", v)} />
          </Item>
          {/* Inside the client there is no window of ours to bring. */}
          {!CLIENT_HOST && (
            <Item id="raise" flush>
              <Option icon={LayoutPanelTop} label={t("Bring Hexcore forward in champion select")} detail={t("The client comes to the front; Hexcore's window then comes back over it.")} checked={s.raiseOnChampSelect} onChange={(v) => s.set("raiseOnChampSelect", v)} />
              <Collapse open={s.raiseOnChampSelect}>
                <Option
                  icon={Maximize2}
                  label={t("Sit over the client")}
                  detail={t("Hexcore also takes the place and size of the client's window.")}
                  checked={s.matchClientWindow}
                  onChange={(v) => {
                    s.set("matchClientWindow", v);
                    if (v) void matchClientWindow();
                  }}
                />
              </Collapse>
            </Item>
          )}
        </Box>
      </Group>
      <Group title={t("During the draft")} note={t("Early cards and hidden teammates aren't something the client offers: use them at your own risk.")}>
        <Box>
          <Item id="benchQueue" flush>
            <Option icon={Timer} label={t("Take bench cards early")} detail={t("Click a card the client won't give you yet and Hexcore takes it the moment it can. Click again to cancel.")} checked={s.benchQueue} onChange={(v) => s.set("benchQueue", v)} />
          </Item>
          <Item id="hiddenTeam" flush>
            <Option icon={Eye} label={t("Show hidden teammates")} detail={t("Names and matches of the people on your team, in the Draft Assistant.")} checked={s.revealTeamNames} onChange={(v) => s.set("revealTeamNames", v)} />
          </Item>
          <Item id="multiSearch" flush>
            <Option icon={Search} label={t("Search the team automatically")} detail={t("Opens the whole team in Profile Analysis once per champion select.")} checked={s.autoMultiSearch} onChange={(v) => s.set("autoMultiSearch", v)} />
          </Item>
        </Box>
      </Group>
      <Group title={t("While the game runs")}>
        <Box>
          <Item id="liveGame" flush>
            <Option icon={BarChart3} label={t("Show the live game panel")} detail={t("Every player's rank, record on their champion and last games on the game screen, as soon as you switch back from the game. Your Riot ID is looked up on OP.GG for it.")} checked={s.liveGame} onChange={(v) => s.set("liveGame", v)} />
          </Item>
        </Box>
      </Group>
      <Group title={t("See also")}>
        <Box>
          <Way icon={Zap} label={t("Automatic bans, picks, runes and spells")} detail={t("They are under Automation, in the order they happen.")} onClick={() => usePanel.getState().setSection("automation")} />
        </Box>
      </Group>
    </div>
  );
}
