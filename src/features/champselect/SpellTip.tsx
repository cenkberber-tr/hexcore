// A summoner spell's hover card: name, what it does and its base cooldown, as in the client.
import type { ReactNode } from "react";
import { HoverTip } from "@/components/HoverTip";
import { stripTags } from "@/lib/ddragon";
import { t } from "@/i18n";

export interface SpellInfo {
  id: number;
  name: string;
  description?: string;
  cooldown?: number;
  iconPath?: string;
  gameModes: string[];
}

export function SpellTip({ spell, className, side = "top", children }: { spell?: SpellInfo; className?: string; side?: "top" | "right"; children: ReactNode }) {
  return (
    <HoverTip
      side={side}
      delay={300}
      className={className}
      tip={
        spell && (
          <div className="w-[240px] px-[12px] py-[10px]">
            <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{spell.name}</div>
            {spell.description && <p className="mt-[4px]">{stripTags(spell.description)}</p>}
            {!!spell.cooldown && <p className="mt-[6px] text-gold-2">{t("Base cooldown: {n} seconds.", { n: spell.cooldown })}</p>}
          </div>
        )
      }
    >
      {children}
    </HoverTip>
  );
}
