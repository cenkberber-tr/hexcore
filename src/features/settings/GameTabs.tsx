// Settings › Game (Champion select, Game invites, Notifications; Voice chat is in features/voice)
// and Settings › Account (Privacy and Discord).
import { Panel, Select, Toggle } from "@/components/ui";
import { Collapse, FadeSwitch } from "@/components/motion";
import { CLIENT_HOST } from "@/host/clientHost";
import { matchClientWindow } from "@/lib/bringForward";
import { MULTI_SEARCH_SITES, toMultiSearchSite } from "@/lib/external";
import { useAutomation } from "@/stores/automation";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { goTo, Item, Page, Row, Rows } from "./parts";

export function ChampSelectTab() {
  const s = useSettings();
  return (
    <Page>
      <Rows title={t("When it starts")}>
        <Item id="followChampSelect">
          <Toggle
            label={t("Open Champion Select when it starts")}
            detail={t("Whatever page you are on, Hexcore switches to Champion Select.")}
            checked={s.followChampSelect}
            onChange={(v) => s.set("followChampSelect", v)}
          />
        </Item>
        {/* Inside the client there is no window of ours to bring. */}
        {!CLIENT_HOST && (
          <Item id="raise">
            <Toggle
              label={t("Bring Hexcore forward in champion select")}
              detail={t("The client comes to the front; Hexcore's window then comes back over it.")}
              checked={s.raiseOnChampSelect}
              onChange={(v) => s.set("raiseOnChampSelect", v)}
            />
            <Collapse open={s.raiseOnChampSelect}>
              <Toggle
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
      </Rows>
      <Rows title={t("ARAM and Mayhem")}>
        <Item id="benchQueue">
          <Toggle
            label={t("Take bench cards early")}
            detail={t("Click a card the client won't give you yet and Hexcore takes it the moment it can. Click again to cancel. The client doesn't offer this: use it at your own risk.")}
            checked={s.benchQueue}
            onChange={(v) => s.set("benchQueue", v)}
          />
        </Item>
      </Rows>
      <Rows title={t("Your team")}>
        <Item id="hiddenTeam">
          <Toggle
            label={t("Show hidden teammates")}
            detail={t("Lists your teammates' Riot IDs during champion select.")}
            checked={s.revealTeamNames}
            onChange={(v) => s.set("revealTeamNames", v)}
          />
        </Item>
        <Item id="multiSearch">
          <Toggle
            label={t("Search the team automatically")}
            detail={t("Opens the whole team in Player Lookup once per champion select.")}
            checked={s.autoMultiSearch}
            onChange={(v) => s.set("autoMultiSearch", v)}
          />
        </Item>
        <Item id="multiSearchSite">
          <Row title={t("Multi-search site")} detail={t("Where the team's multi-search opens.")}>
            <Select
              size="sm"
              className="w-32"
              value={s.multiSearchSite}
              onChange={(v) => s.set("multiSearchSite", toMultiSearchSite(v))}
              options={MULTI_SEARCH_SITES.map((x) => ({ value: x.id, label: x.label }))}
            />
          </Row>
        </Item>
        <Item id="automation">
          <Row title={t("Automation")} detail={t("Auto accept, ban, pick, spells, runes and chat are set up in Champion Select.")}>
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => goTo("champselect")}>
              {t("Open")}
            </button>
          </Row>
        </Item>
      </Rows>
    </Page>
  );
}

/** Game invites from others (see useAutomationEngine). */
export function InvitesTab() {
  const action = useAutomation((s) => s.inviteAction);
  const set = useAutomation((s) => s.set);
  const options: { id: typeof action; label: string }[] = [
    { id: "off", label: t("Ask me") },
    { id: "accept", label: t("Accept") },
    { id: "decline", label: t("Decline") },
  ];
  return (
    <Item id="invites" flush>
    <Panel title={t("Incoming game invites")} bodyClassName="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button key={o.id} className="lol-card px-2 py-2 text-center text-[12px]" data-selected={action === o.id} onClick={() => set({ inviteAction: o.id })}>
            {o.label}
          </button>
        ))}
      </div>
      <FadeSwitch id={action} className="text-[12px] text-grey-faint">
        {action === "accept"
          ? t("Invites are accepted as soon as they arrive, except while you're in queue, champion select or a game.")
          : action === "decline"
            ? t("Invites are declined as soon as they arrive.")
            : t("Invites show up in the client as usual.")}
      </FadeSwitch>
    </Panel>
    </Item>
  );
}

export function NotificationsTab() {
  const s = useSettings();
  return (
    <Rows title={t("Notifications")}>
      <Item id="notifyConnection">
        <Toggle
          label={t("Client connection")}
          detail={t("Notify when the client connects or disconnects.")}
          checked={s.notifyOnConnection}
          onChange={(v) => s.set("notifyOnConnection", v)}
        />
      </Item>
      <Item id="notifyPhase">
        <Toggle
          label={t("Game phase changes")}
          detail={t("Notify on lobby, queue, champion select and game start.")}
          checked={s.notifyOnPhase}
          onChange={(v) => s.set("notifyOnPhase", v)}
        />
      </Item>
    </Rows>
  );
}

export function PrivacyTab() {
  const s = useSettings();
  return (
    <Page>
      <Rows title={t("Privacy")}>
        <Item id="hideAccount">
          <Toggle
            label={t("Hide account info")}
            detail={t("Blurs sign-in names, Riot IDs and wallets on the Accounts page, for streams and screenshots.")}
            checked={s.hideAccountInfo}
            onChange={(v) => s.set("hideAccountInfo", v)}
          />
        </Item>
      </Rows>
      <Rows title={t("Discord")}>
        <Item id="discord">
          <Toggle label={t("Show your client status on Discord")} checked={s.discordRpc} onChange={(v) => s.set("discordRpc", v)} />
          <Row title={t("More Discord options")} detail={t("The rank shown, your own Discord app and a preview are on the Discord page.")}>
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => goTo("discord")}>
              {t("Open")}
            </button>
          </Row>
        </Item>
      </Rows>
    </Page>
  );
}
