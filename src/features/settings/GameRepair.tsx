// Settings › Client › General, Troubleshooting: the client's own "Initiate Game Repair". Riot has its
// button switched off for now (full_repair_enabled); the client still does it when asked.
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ui";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isPlaying } from "@/lib/gamePhase";
import { lcu } from "@/lib/lcu";
import { formatPercent } from "@/lib/statNames";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { Line, Section } from "./clientParts";

const STATE = "/lol-patch/v1/products/league_of_legends/state";

interface PatchState {
  action?: string;
  isCorrupted?: boolean;
  components?: { progress?: { total?: { bytesComplete?: number; bytesRequired?: number } } | null }[];
}

export function GameRepair() {
  const { phase } = useGameflow();
  const { data, refetch } = useLcuQuery<PatchState>(STATE, { retry: false, keep: true, refetchOn: [STATE] });
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const working = !!data?.action && data.action !== "Idle";
  const inGame = isPlaying(phase) || phase === "Matchmaking" || phase === "ReadyCheck";
  // Its own "percentPatched" stays at 0 while it repairs.
  const total = data?.components?.[0]?.progress?.total;
  const percent = total?.bytesRequired ? Math.min(100, Math.floor(((total.bytesComplete ?? 0) / total.bytesRequired) * 100)) : null;
  const repairing = useRef(false);
  useEffect(() => {
    if (data?.action === "Repairing") repairing.current = true;
    else if (repairing.current && data?.action === "Idle") {
      repairing.current = false;
      if (data.isCorrupted) notify.error(t("Some of the game's files are still broken"));
      else notify.success(t("Game repair finished"));
    }
  }, [data]);
  async function repair() {
    setBusy(true);
    try {
      await lcu.post("/lol-patch/v1/products/league_of_legends/partial-repair-request");
      notify.info(t("Game repair started"), t("You can't start a game until it is done."));
    } catch (e) {
      notify.error(t("The repair couldn't be started"), errorMessage(e));
    } finally {
      setBusy(false);
      setAsk(false);
      await refetch();
    }
  }
  return (
    <Section title={t("Troubleshooting")}>
      <Line id="repair">
        <div className="flex items-center gap-[14px]">
          <button type="button" className="lol-btn-ghost min-w-[190px]" disabled={working || inGame} onClick={() => setAsk(true)}>
            {t("Initiate Game Repair")}
          </button>
          <span className="text-[12px] text-grey-1">
            {working
              ? `${data?.action === "Repairing" ? t("Repairing the game's files…") : t("Updating the game's files…")}${percent !== null ? ` ${formatPercent(percent)}` : ""}`
              : inGame
                ? t("Not while you are in queue or in a game.")
                : t("Checks the game's files and downloads the broken ones again.")}
          </span>
        </div>
      </Line>
      <ConfirmDialog open={ask && !working && !inGame} title={t("Repair Game")} confirmLabel={t("Yes")} cancelLabel={t("No")} busy={busy} onCancel={() => setAsk(false)} onConfirm={() => void repair()}>
        {t("Are you sure you want to initiate a game repair? This may take several minutes.")}
      </ConfirmDialog>
    </Section>
  );
}
