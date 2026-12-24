// The Hexcore Panel's sections, in order, each with a line on what it is for. Settings' search leads
// to their settings too.
import type { PanelSection } from "@/lib/features";
import { tk } from "@/i18n";

export const PANEL_NAV: { id: PanelSection; label: string; about: string; /** Only on the maintainer's computer. */ admin?: boolean }[] = [
  { id: "overview", label: tk("Overview"), about: tk("What is on now, and the switches you reach for most.") },
  { id: "look", label: tk("Look"), about: tk("Colours, what stands behind the pages, and how Hexcore opens.") },
  { id: "automation", label: tk("Automation"), about: tk("What Hexcore does for you, in the order it happens.") },
  { id: "champselect", label: tk("Champion select"), about: tk("How Hexcore helps while you draft.") },
  { id: "social", label: tk("Social"), about: tk("Discord, invites, notifications and your privacy.") },
  { id: "accounts", label: tk("Accounts"), about: tk("What each account brings with it when you sign in.") },
  { id: "backup", label: tk("Backup"), about: tk("Your Hexcore settings in a file, and back.") },
  { id: "premium", label: tk("Premium"), about: tk("The extra features and your code.") },
  { id: "admin", label: tk("Admin"), about: tk("Codes, tiers to try, trolls and what Hexcore is connected to."), admin: true },
];
