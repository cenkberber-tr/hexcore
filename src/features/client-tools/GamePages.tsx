// Create Lobby (what the Play button opens).
import { RequiresClient } from "@/components/RequiresClient";
import { PageHeader } from "@/components/ui";
import { LobbyTab } from "./LobbyTab";
import { t } from "@/i18n";

/** Every view of it (the game select, a party, a custom lobby) fills the page, as in the client. */
export function LobbyPage() {
  return (
    <div className="h-full">
      <PageHeader title={t("Create Lobby")} />
      <RequiresClient>
        <LobbyTab />
      </RequiresClient>
    </div>
  );
}
