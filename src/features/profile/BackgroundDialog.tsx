// The background picker the client opens from Profile › Overview (the gear beside the search), over
// the page, so the new background shows behind it. Ours besides: the switch that keeps your most
// played champion there. The identity window has both in a tab, too (`useBackground`). Picking a skin by hand turns the switch off (lib/profileActions).
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { BackgroundPicker } from "@/components/pickers";
import { Spinner, Toggle } from "@/components/ui";
import { XButton } from "@/components/XButton";
import { useCurrentProfile } from "@/hooks/useCurrentProfile";
import { applyMostPlayedBackground } from "@/lib/autoBackground";
import { errorMessage } from "@/lib/format";
import { applyProfile } from "@/lib/profileActions";
import { notify } from "@/stores/notifications";
import { useProfileHistory } from "@/stores/profileHistory";
import { useProfileKeep } from "@/stores/profileKeep";
import { t } from "@/i18n";

export function BackgroundDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("Set profile background")} className="flex h-[620px] w-[920px] flex-col">
      <Body onClose={onClose} />
    </Modal>
  );
}

/** The background now, how to change it, and the switch that lets your most played champion choose it. */
export function useBackground() {
  const { current, refetch } = useCurrentProfile();
  const auto = useProfileKeep((s) => s.mostPlayedBackground);
  const [picked, setPicked] = useState<number | null>(null);

  async function pick(backgroundSkinId: number) {
    if (!current) return;
    setPicked(backgroundSkinId);
    try {
      const done = await applyProfile(current, { backgroundSkinId });
      if (done.length) useProfileHistory.getState().record(current, t("Before changing {fields}", { fields: t("background") }));
      await refetch();
    } catch (e) {
      notify.error(t("Could not change the background"), errorMessage(e));
    } finally {
      setPicked(null);
    }
  }
  async function setAuto(on: boolean) {
    useProfileKeep.getState().set({ mostPlayedBackground: on });
    if (!on) return;
    try {
      if (await applyMostPlayedBackground()) await refetch();
    } catch (e) {
      notify.error(t("Could not change the background"), errorMessage(e));
    }
  }

  const picker = current ? (
    <BackgroundPicker value={picked ?? current.backgroundSkinId} onPick={(id) => void pick(id)} />
  ) : (
    <div className="flex h-40 items-center justify-center">
      <Spinner />
    </div>
  );
  const toggle = (
    <span className="text-[13px] text-grey-1" title={t("Your friends will see your most played champion (from the last 20 games) when they view your profile.")}>
      <Toggle checked={auto} onChange={(on) => void setAuto(on)} label={t("Always my most played champion")} />
    </span>
  );
  return { picker, toggle };
}

function Body({ onClose }: { onClose: () => void }) {
  const { picker, toggle } = useBackground();
  return (
    <>
      <div className="flex shrink-0 items-center gap-6 px-6 pb-4 pt-5">
        <h3 className="lol-title flex-1 text-[18px]">{t("Set profile background")}</h3>
        {toggle}
        <XButton label={t("Close")} size={28} onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-gold-5 px-6 py-4 [scrollbar-gutter:stable]">
        {picker}
      </div>
    </>
  );
}
