// Taking a mission's reward. With one reward group a click takes it, as in the client. With several you
// choose here first: the client's list takes the first one, and a choice can't be undone.
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { ConfirmDialog, GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { choices, rewardGroups, type Mission } from "@/lib/missions";
import { announceChange } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { clean } from "./text";

export function useClaim(m: Mission) {
  const [busy, setBusy] = useState(false);
  // Taken, until the client's list says so too: it isn't asked for twice.
  const [claimed, setClaimed] = useState(false);
  // Two clicks can come before the button is drawn as busy.
  const asked = useRef(false);
  /** True once the client took it. */
  async function claim(groups: string[]): Promise<boolean> {
    if (asked.current || groups.length === 0) return false;
    asked.current = true;
    setBusy(true);
    try {
      await lcu.put(`/lol-missions/v1/player/${encodeURIComponent(m.id)}`, { rewardGroups: groups });
      setClaimed(true);
      notify.success(t("Reward claimed"));
      announceChange("/lol-missions/v1/missions");
      return true;
    } catch (e) {
      asked.current = false;
      notify.error(t("Could not claim the reward"), errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, claimed, claim };
}

export function RewardChoice({ m, open, busy, onClose, onChoose }: { m: Mission; open: boolean; busy: boolean; onClose: () => void; onChoose: (groups: string[]) => void }) {
  const groups = rewardGroups(m);
  const most = choices(m);
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => {
    if (open) setChosen([]);
  }, [open]);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : most === 1 ? [id] : c.length < most ? [...c, id] : c));
  return (
    <ConfirmDialog open={open} title={t("Choose your reward")} confirmLabel={t("Claim")} confirmDisabled={chosen.length === 0} busy={busy} wide onCancel={onClose} onConfirm={() => onChoose(chosen)}>
      <p>{most === 1 ? t("Choose one. It can't be changed afterwards.") : t("Choose up to {n}. They can't be changed afterwards.", { n: most })}</p>
      <div className="mt-4 grid max-h-[300px] grid-cols-3 gap-2 overflow-y-auto [scrollbar-gutter:stable]">
        {groups.map((g) => {
          const on = chosen.includes(g.id);
          return (
            <button key={g.id} type="button" data-sound={on ? "none" : "rewardPick"} className="lol-card relative flex flex-col items-center gap-2 px-2 py-3 text-center" data-selected={on} aria-pressed={on} disabled={busy} onClick={() => toggle(g.id)}>
              <span className="flex h-[56px] items-center justify-center gap-1">
                {g.rewards.slice(0, 3).map((r, i) => r.iconUrl && <GameImage key={i} src={lcuAssetUrl(r.iconUrl)} alt="" className="h-[52px] w-[52px] object-contain" />)}
              </span>
              <span className={`text-[12px] leading-[15px] ${on ? "text-gold-1" : "text-grey-1"}`}>{g.rewards.map((r) => clean(r.description)).filter(Boolean).join(", ")}</span>
              <Check size={14} strokeWidth={3} className={`absolute right-[6px] top-[6px] text-gold-2 transition-opacity duration-150 ${on ? "" : "opacity-0"}`} />
            </button>
          );
        })}
      </div>
    </ConfirmDialog>
  );
}
