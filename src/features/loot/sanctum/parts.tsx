// Small pieces The Sanctum's screens share.
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion } from "framer-motion";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { PageCover } from "@/components/PageCover";
import { DURATION, useTransition } from "@/components/motion";
import { lcuAssetUrl } from "@/lib/assets";
import type { SanctumReward } from "@/lib/sanctum";
import { localeTag, t } from "@/i18n";
import { clientText } from "../names";

export const STATIC_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";
export const SANCTUM_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets/the_sanctum";
export const SPARK_ICON = `${STATIC_ART}/images/currency/icons/ancient_spark.svg`;
export const SANCTUM_BG = `${STATIC_ART}/images/backgrounds/sanctum-background.jpg`;
export const ESSENCE_ART = `${STATIC_ART}/images/currency/tokens/mythic_essence.png`;
const GEMS = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/rarity-gem-icons";

/** The two kinds of banner the client has, in its colours. */
export const RARITY: Record<string, { colour: string; gem: string }> = {
  kExalted: { colour: "#ff9011", gem: `${GEMS}/exalted.png` },
  kMythic: { colour: "#fe04e5", gem: `${GEMS}/mythic.png` },
};
export const rarityOf = (rarity: string) => RARITY[rarity] ?? { colour: "#c89b3c", gem: `${GEMS}/${rarity.slice(1).toLowerCase()}.png` };

const essenceName = () => clientText("loot_help_modal_text_mythic_essence") || t("Mythic Essence");
export const essenceText = (amount: number) => clientText("banner_currency_reward", { amount, currencyName: essenceName() });

export function rewardName(r: SanctumReward): string {
  if (r.kind === "currency") return essenceText(r.quantity);
  return r.bonus > 0 ? clientText("banner_reward_with_bonus_currency", { rewardName: r.name, amount: r.bonus, currencyName: essenceName() }) : r.name;
}

/** Big amounts of essence have a picture of their own. */
export const rewardArt = (r: SanctumReward): string | null => (r.kind === "currency" ? `${STATIC_ART}/images/currency/tokens/mythic_essence${r.quantity >= 100 ? "_plethora" : ""}.png` : lcuAssetUrl(r.image));

export const percentText = (odds: number) => new Intl.NumberFormat(localeTag(), { style: "percent", maximumSignificantDigits: 4 }).format(odds / 100);

/** The client's small round button with a mark in it. */
export function RoundButton({ className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      type="button"
      {...rest}
      className={`${/\babsolute\b/.test(className) ? "" : "relative"} flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-full bg-[linear-gradient(to_top,rgb(var(--gold-5))_4%,rgb(var(--gold-4))_23%,rgb(var(--gold-3))_90%,rgb(var(--gold-2)))] text-gold-soft transition-colors duration-150 hover:text-gold-1 hover:brightness-125 disabled:cursor-default disabled:opacity-50 ${className}`}
    >
      <span aria-hidden className="absolute inset-[2px] rounded-full bg-grey-4" />
      <span className="relative flex">{children}</span>
    </button>
  );
}

/** A view over the page and its sub-tabs (drop rates, the skin's preview), closed by the × on its edge or Escape. */
export function PageLayer({ label, onClose, children, className = "", art }: { label: string; onClose: () => void; children: ReactNode; className?: string; art?: string }) {
  const fade = useTransition(DURATION.fade);
  return (
    <PageCover>
      <motion.div role="dialog" aria-label={label} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="pointer-events-auto absolute inset-0 bg-hex-black">
        <div className={`absolute inset-0 overflow-hidden ${className}`}>
          {art && (
            <ClientBackground covering>
              <img src={art} alt="" className="absolute left-0 top-0 min-h-full w-[1280px] max-w-none object-cover" draggable={false} />
            </ClientBackground>
          )}
          {children}
        </div>
        <RoundButton aria-label={t("Close")} title={t("Close")} onClick={onClose} className="absolute right-[19px] top-[-17px] z-10">
          <svg width="10" height="10" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M1 1l10 10M11 1L1 11" />
          </svg>
        </RoundButton>
      </motion.div>
    </PageCover>
  );
}
