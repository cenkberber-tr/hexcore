import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink, Medal, Radio } from "lucide-react";
import { useDiscordStatus } from "@/hooks/useDiscordPresence";
import { Item } from "@/features/settings/parts";
import { Box, Option } from "@/features/panel/ui";
import { useSettings } from "@/stores/settings";
import { DEFAULT_DISCORD_CLIENT_ID, discordClientId } from "@/lib/discord";
import { useDiscordApp } from "./useDiscordApp";
import { t } from "@/i18n";

const PORTAL = "https://discord.com/developers/applications";

function explain(error: string | null): string {
  if (!error) return "";
  if (error.includes("DISCORD_NOT_RUNNING")) return t("Discord isn't running. It's retried every 30 seconds.");
  if (error.includes("DISCORD_CLIENT_ID")) return t("The application ID is a number, e.g. 1234567890123456789.");
  if (error.includes("DISCORD_REFUSED")) return t("Discord refused the application ID. Check it in the Developer Portal.");
  return error;
}

/** Rich Presence settings (Hexcore Settings › Social). */
export function DiscordPanel() {
  const s = useSettings();
  const status = useDiscordStatus();
  const found = useDiscordApp(discordClientId(s.discordClientId));
  const custom = !!s.discordClientId.trim();
  const app = found === "unreachable" ? undefined : found;
  return (
    <Box>
      <Item id="discord" flush><Option
        icon={Radio}
        label={t("Show your client status on Discord")}
        detail={t("Your Discord profile shows lobby, queue and champion select, and in game your skin, KDA, CS and the match clock. Discord's desktop app must be open.")}
        checked={s.discordRpc}
        onChange={(v) => s.set("discordRpc", v)}
      /></Item>
      <Option icon={Medal} label={t("Show my rank")} detail={t("Adds the rank emblem of the queue you're in (Solo/Duo otherwise).")} checked={s.discordShowRank} onChange={(v) => s.set("discordShowRank", v)} />
      <div className="px-[16px] py-[12px]">
        <span className="block text-[14px] leading-[18px] text-gold-1">{t("Discord application ID (optional)")}</span>
        <span className="mt-[2px] block text-[12px] leading-[17px] text-grey-muted">
          {t("Leave it empty to show \"Playing League of Legends\". To show another name, create an application in the Discord Developer Portal and paste its Application ID here.")}
        </span>
        <div className="mt-2 flex gap-2">
          <input
            className="lol-input min-w-0 flex-1"
            inputMode="numeric"
            placeholder={t("Default: {id}", { id: DEFAULT_DISCORD_CLIENT_ID })}
            value={s.discordClientId}
            onChange={(e) => s.set("discordClientId", e.target.value.replace(/\D/g, "").slice(0, 24))}
          />
          {/* Same height as the field next to it. */}
          <button className="lol-btn-ghost h-9 w-9 shrink-0 justify-center !p-0" title={t("Open the Discord Developer Portal")} aria-label={t("Open the Discord Developer Portal")} onClick={() => void openUrl(PORTAL).catch(() => undefined)}>
            <ExternalLink size={14} />
          </button>
        </div>
        {app !== undefined && (
          <div className={`mt-2 text-[12px] ${app ? "text-grey-1" : "text-[#f2c4c4]"}`}>
            {app ? t("Discord will show: Playing {name}", { name: app.name }) : t("Discord doesn't know an application with this ID.")}
          </div>
        )}
        {custom && found === "unreachable" && <div className="mt-2 text-[12px] text-grey-muted">{t("Discord can't be reached right now, so this ID couldn't be checked.")}</div>}
        {custom && app && !app.icon && (
          <div className="mt-1 text-[12px] text-[#f0b232]">
            {t("This application has no icon, so Discord shows a \"?\" as the game icon. Add an App Icon in the Developer Portal.")}
          </div>
        )}
        {s.discordRpc && (
          <div className="mt-2 flex items-center gap-2 text-[12px]">
            <span className={`h-2 w-2 rotate-45 ${status.state === "ok" ? "bg-teal-2" : status.state === "error" ? "bg-loss" : "bg-grey-3"}`} />
            <span className={status.state === "error" ? "text-[#f2c4c4]" : "text-grey-1"}>
              {status.state === "ok" ? t("Shown on Discord.") : status.state === "error" ? explain(status.error) : t("Waiting for the client…")}
            </span>
          </div>
        )}
      </div>
    </Box>
  );
}
