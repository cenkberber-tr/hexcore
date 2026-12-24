// Settings › Hexcore: how Hexcore itself runs, in two pages. Its looks and features are in the Hexcore
// Panel (features/panel).
import { AboutPanels } from "./AboutTab";
import { CachePanel, ClientIntegrationPanel, OwnWindowPanels, SavedDataPanel, StartPanels } from "./AppTabs";
import { Item, Page } from "./parts";
import { UpdatePanel } from "./UpdatePanel";

/** Language, starting and closing, motion, and Hexcore's own window. */
export const HexcorePage = () => (
  <Page>
    <StartPanels />
    <OwnWindowPanels />
  </Page>
);

/** Its place in the client, what it keeps here, updates and its version. */
export const DataPage = () => (
  <Page>
    <ClientIntegrationPanel />
    <CachePanel />
    <SavedDataPanel />
    <Item id="updates" flush>
      <UpdatePanel />
    </Item>
    <AboutPanels />
  </Page>
);
