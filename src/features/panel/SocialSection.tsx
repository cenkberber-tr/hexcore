// Settings › Social: Discord and how it looks there, game invites, notifications, and privacy.
import { useState } from "react";
import { BellRing, EyeOff, MessageSquare, Palette, Plug, Trash2, Trophy } from "lucide-react";
import { FadeSwitch } from "@/components/motion";
import { ConfirmDialog } from "@/components/ui";
import { DiscordParts } from "@/features/discord/DiscordParts";
import { Item } from "@/features/settings/parts";
import { useAutomation } from "@/stores/automation";
import { useFriendColors } from "@/stores/friendColors";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { Box, Choice, Group, Line, Option } from "./ui";

/** Game invites from others (see useAutomationEngine). */
function Invites() {
  const action = useAutomation((s) => s.inviteAction);
  const set = useAutomation((s) => s.set);
  return (
    <Item id="invites" flush>
      <Group title={t("Incoming game invites")}>
        <Choice
          label={t("Incoming game invites")}
          value={action}
          onChange={(inviteAction) => set({ inviteAction })}
          options={[
            { id: "off", label: t("Ask me") },
            { id: "accept", label: t("Accept") },
            { id: "decline", label: t("Decline") },
          ]}
        />
        <FadeSwitch id={action} className="mt-[10px] min-h-[34px] text-[12px] leading-[17px] text-grey-muted">
          {action === "accept"
            ? t("Invites are accepted as soon as they arrive, except while you're in queue, champion select or a game.")
            : action === "decline"
              ? t("Invites are declined as soon as they arrive.")
              : t("Invites show up in the client as usual.")}
        </FadeSwitch>
      </Group>
    </Item>
  );
}

function FriendColours() {
  const n = useFriendColors((s) => Object.keys(s.colors).length);
  const [asking, setAsking] = useState(false);
  return (
    <Item id="friendColors" flush>
      <Line icon={Palette} on={n > 0} label={t("Friend row colours")} detail={t("Right-click a friend to give their row a colour. Coloured now: {n}.", { n })}>
        <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={n === 0} onClick={() => setAsking(true)}>
          <Trash2 size={12} /> {t("Clear")}
        </button>
      </Line>
      <ConfirmDialog
        open={asking}
        title={t("Clear every row colour?")}
        confirmLabel={t("Clear")}
        danger
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          useFriendColors.setState({ colors: {} });
          setAsking(false);
        }}
      >
        {t("The colours of {n} friends are taken away on this computer.", { n })}
      </ConfirmDialog>
    </Item>
  );
}

export function SocialSection() {
  const s = useSettings();
  return (
    <div className="flex flex-col gap-[22px]">
      <DiscordParts />
      <Invites />
      <Group title={t("Notifications")}>
        <Box>
          <Item id="notifyConnection" flush>
            <Option icon={Plug} label={t("When the client connects or disconnects")} checked={s.notifyOnConnection} onChange={(v) => s.set("notifyOnConnection", v)} />
          </Item>
          <Item id="notifyPhase" flush>
            <Option icon={BellRing} label={t("On lobby, queue, champion select and game start")} checked={s.notifyOnPhase} onChange={(v) => s.set("notifyOnPhase", v)} />
          </Item>
          <Item id="notifySocial" flush>
            <Option icon={MessageSquare} label={t("When a friend writes or invites you")} detail={t("A Windows notification while neither Hexcore nor the client is in front. Not during a game, and not for muted chats.")} checked={s.notifyOnSocial} onChange={(v) => s.set("notifyOnSocial", v)} />
          </Item>
          <Item id="notifyClash" flush>
            <Option icon={Trophy} label={t("Before your Clash team can lock in")} detail={t("15 minutes before, and as it opens.")} checked={s.notifyOnClash} onChange={(v) => s.set("notifyOnClash", v)} />
          </Item>
        </Box>
      </Group>
      <Group title={t("Privacy and friends list")}>
        <Box>
          <Item id="hideAccount" flush>
            <Option icon={EyeOff} label={t("Hide account info")} detail={t("Blurs sign-in names, Riot IDs and wallets on the Accounts page, for streams and screenshots.")} checked={s.hideAccountInfo} onChange={(v) => s.set("hideAccountInfo", v)} />
          </Item>
          <FriendColours />
        </Box>
      </Group>
    </div>
  );
}
