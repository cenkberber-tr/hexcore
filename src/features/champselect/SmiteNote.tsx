// Over the summoner spells while planning: the client swapped one for Smite because you were
// given the jungle. It goes with the first ban, or when closed.
import { useState } from "react";
import { X } from "lucide-react";
import { Pop } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { t } from "@/i18n";

export function SmiteNote({ active }: { active: boolean }) {
  const { data: assigned } = useLcuQuery<boolean>(active ? "/lol-lobby-team-builder/champ-select/v1/has-auto-assigned-smite" : null, { retry: false });
  const [closed, setClosed] = useState(false);
  return (
    <Pop show={active && assigned === true && !closed} className="absolute bottom-[48px] left-1/2 z-[140] -ml-[130px]">
      <div role="status" className="relative flex w-[260px] items-start gap-[8px] border-2 border-[rgb(var(--gold-tip))] bg-[#1a1c21] px-[12px] py-[10px] text-[12px] leading-[16px] text-[#a09b8c] shadow-[0_0_14px_rgba(0,0,0,0.6)]">
        <span>{t("One of your summoner spells is now Smite, because you've been assigned the jungle.")}</span>
        <button type="button" onClick={() => setClosed(true)} aria-label={t("Close")} className="shrink-0 transition-colors hover:text-gold-1">
          <X size={14} />
        </button>
        <span aria-hidden className="absolute bottom-[-6px] left-1/2 -ml-[5px] h-[10px] w-[10px] rotate-45 border-b-2 border-r-2 border-[rgb(var(--gold-tip))] bg-[#1a1c21]" />
      </div>
    </Pop>
  );
}
