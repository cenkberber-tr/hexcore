// Clash's sub-tab row, like the client's: Hub · Team (Find a Team without one) · Bracket · Winners · Awards.
import { useClash } from "@/features/clash/data";
import { CLASH_TABS, clashTabOf, clashTabUsable, type ClashTab } from "@/features/clash/tabs";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

export function ClashSubNav() {
  const clash = useClash();
  const tab = clashTabOf(useNav((s) => s.view.clashTab) as ClashTab | undefined, clash);
  return (
    <nav className="relative z-10 flex h-[36px] shrink-0 items-stretch pb-[4px] pl-[36px] pr-[31px]">
      {CLASH_TABS.map(({ id, label }) => {
        const usable = clashTabUsable(id, clash);
        return (
          <button
            key={id}
            type="button"
            data-sound="textClick"
            aria-current={tab === id ? "page" : undefined}
            disabled={!usable}
            title={usable ? undefined : id === "bracket" ? t("The bracket is drawn once the tournament starts.") : t("You can set up a team when a tournament opens.")}
            onClick={() => useNav.getState().setView("clashTab", id)}
            className={`sub-tab relative transition-opacity duration-200 ${usable ? "" : "opacity-40"}`}
          >
            {id === "team" && !clash.roster ? t("Find a Team") : t(label)}
          </button>
        );
      })}
    </nav>
  );
}
