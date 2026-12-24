// The Hexcore Panel's champion select settings, and from Social invites, notifications and privacy.
import { Panel, Toggle } from "@/components/ui";
import { Collapse, FadeSwitch } from "@/components/motion";
import { CLIENT_HOST } from "@/host/clientHost";
import { matchClientWindow } from "@/lib/bringForward";
import { useAutomation } from "@/stores/automation";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { Item, Rows } from "./parts";

export function ChampSelectPanels() {
  const s = useSettings();
  return (
    <>
      <Rows title={t("When it starts")}>
        <Item id="followChampSelect">
          <Toggle
            label={t("Open Champion Select when it starts")}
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
      <Rows title={t("During the draft")}>
        <Item id="benchQueue">
          <Toggle
            label={t("Take bench cards early")}
            detail={t("Click a card the client won't give you yet and Hexcore takes it the moment it can. Click again to cancel. The client doesn't offer this: use it at your own risk.")}
            checked={s.benchQueue}
            onChange={(v) => s.set("benchQueue", v)}
          />
        </Item>
        <Item id="hiddenTeam">
          <Toggle
            label={t("Show hidden teammates")}
            checked={s.revealTeamNames}
            onChange={(v) => s.set("revealTeamNames", v)}
          />
        </Item>
        <Item id="multiSearch">
          <Toggle
            label={t("Search the team automatically")}
            detail={t("Opens the whole team in Profile Analysis once per champion select.")}
            checked={s.autoMultiSearch}
            onChange={(v) => s.set("autoMultiSearch", v)}
          />
        </Item>
      </Rows>
    </>
  );
}

/** Game invites from others (see useAutomationEngine). */
export function InvitesPanel() {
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

export function NotificationsPanel() {
  const s = useSettings();
  return (
    <Rows title={t("Notifications")}>
      <Item id="notifyConnection">
        <Toggle
          label={t("When the client connects or disconnects")}
          checked={s.notifyOnConnection}
          onChange={(v) => s.set("notifyOnConnection", v)}
        />
      </Item>
      <Item id="notifyPhase">
        <Toggle
          label={t("On lobby, queue, champion select and game start")}
          checked={s.notifyOnPhase}
          onChange={(v) => s.set("notifyOnPhase", v)}
        />
      </Item>
    </Rows>
  );
}

export function PrivacyPanel() {
  const s = useSettings();
  return (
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
  );
}
