import { useEffect, useState } from "react";
import { Group } from "@/features/panel/ui";
import { useDiscordStatus } from "@/hooks/useDiscordPresence";
import { discordClientId } from "@/lib/discord";
import { useSettings } from "@/stores/settings";
import { DiscordPanel } from "./DiscordPanel";
import { useDiscordApp } from "./useDiscordApp";
import { t } from "@/i18n";

/** "12:34 elapsed", ticking every second, like Discord shows it. */
function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const total = Math.max(0, Math.floor(now / 1000 - start));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const clock = h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return <>{t("{time} elapsed", { time: clock })}</>;
}

/** Roughly how the presence looks on a Discord profile. */
function Preview() {
  const activity = useDiscordStatus((s) => s.activity);
  const on = useSettings((s) => s.discordRpc);
  const found = useDiscordApp(discordClientId(useSettings((s) => s.discordClientId)));
  const app = found === "unreachable" ? undefined : found;
  if (!on || !activity)
    return <div className="py-8 text-center text-[12px] text-grey-faint">{on ? t("Waiting for the client…") : t("Turn on the status to see a preview.")}</div>;
  const a = activity.assets ?? {};
  return (
    <div className="rounded-md bg-[#232428] p-3 font-body">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[#b5bac1]">{t("Playing a game")}</div>
      <div className="flex gap-3">
        <div className="relative h-[72px] w-[72px] shrink-0">
          {a.large_image ? (
            <img src={a.large_image} alt="" title={a.large_text} className="h-full w-full rounded-lg object-cover" />
          ) : (
            <div className="h-full w-full rounded-lg bg-[#2b2d31]" />
          )}
          {a.small_image && (
            <img src={a.small_image} alt="" title={a.small_text} className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-[#232428] object-contain p-0.5" />
          )}
        </div>
        <div className="min-w-0 text-[13px] leading-snug text-[#dbdee1]">
          <div className="flex min-w-0 items-center gap-1.5">
            {/* The application's icon: Discord shows it as the game icon (member list, profile), a "?" when there is none. */}
            {app?.icon ? (
              <img src={app.icon} alt="" className="h-4 w-4 shrink-0 rounded" />
            ) : app ? (
              <span title={t("This application has no icon, so Discord shows a \"?\" as the game icon.")} className="grid h-4 w-4 shrink-0 place-items-center rounded bg-[#4e5058] text-[10px] font-bold text-[#b5bac1]">?</span>
            ) : null}
            <span className="truncate font-semibold text-white">{app?.name || t("Your Discord application")}</span>
          </div>
          {activity.details && <div className="truncate">{activity.details}</div>}
          {activity.state && <div className="truncate">{activity.state}</div>}
          {activity.timestamps?.start && (
            <div className="truncate">
              <Elapsed start={activity.timestamps.start} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The settings and how it looks on Discord, side by side. */
export function DiscordParts() {
  return (
    <Group title={t("Discord Presence")}>
      <div className="grid grid-cols-[minmax(0,1fr)_268px] items-start gap-[14px]">
        <DiscordPanel />
        <div className="border border-hex-line bg-hex-panel/80 p-[14px]">
          <div className="mb-[10px] text-[12px] leading-[16px] text-grey-muted">{t("How it looks on Discord")}</div>
          <Preview />
          <p className="mt-[10px] text-[11px] leading-[15px] text-grey-muted">{t("The first line is your Discord application's name. Discord may take a few seconds to update.")}</p>
        </div>
      </div>
    </Group>
  );
}
