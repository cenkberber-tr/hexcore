// Loot that can't be shown, and why: switched off by Riot, not open to this level yet, or not
// answering. The words are the client's own tooltips on its Loot button.
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { t } from "@/i18n";

const PORO = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/icon-shocked-poro-clear.png";

export function LootClosed({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  const config = useLcuQuery<Record<string, unknown>>("/lol-platform-config/v1/namespaces/LootConfig", { retry: false });
  const me = useLcuQuery<{ summonerLevel?: number }>("/lol-summoner/v1/current-summoner");
  const need = Number(Object.entries(config.data ?? {}).find(([k]) => /level/i.test(k))?.[1] ?? 0);
  const low = need > 0 && (me.data?.summonerLevel ?? need) < need;
  return (
    <div className="flex h-[calc(100vh-200px)] min-h-[420px] flex-col items-center justify-center text-center">
      <img src={PORO} alt="" className="h-[110px] w-[110px]" />
      <h2 className="mt-[16px] font-display text-[20px] font-bold uppercase tracking-[0.05em] text-gold-1">{error ? t("Your loot could not be loaded") : t("Loot is closed")}</h2>
      <p className="mt-[8px] max-w-[420px] text-[13px] leading-[19px] text-[#a09b8c]">
        {error
          ? t("The client didn't hand over your loot. It may still be starting; try again in a moment.")
          : low
            ? t("Reach summoner level {n} to unlock Loot!", { n: need })
            : t("Riot has turned Loot off for now. Your items are safe and come back with it.")}
      </p>
      {error && <p className="mt-[6px] max-w-[420px] break-words text-[11px] text-grey-2">{error}</p>}
      {onRetry && (
        <button type="button" className="lol-btn mt-[18px]" onClick={onRetry}>
          {t("Try again")}
        </button>
      )}
    </div>
  );
}
