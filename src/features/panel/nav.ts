// The Hexcore Panel's sections, in order, each with a line on what it is for. Settings' search leads
// to their settings too.
import type { PanelSection } from "@/stores/panel";
import { tk } from "@/i18n";

export const PANEL_NAV: { id: PanelSection; label: string; about: string }[] = [
  { id: "overview", label: tk("Overview"), about: tk("What is on now, and the switches you reach for most.") },
  { id: "look", label: tk("Look"), about: tk("Colours, what stands behind the pages, and how Hexcore opens.") },
  { id: "automation", label: tk("Automation"), about: tk("What Hexcore does for you, in the order it happens.") },
  { id: "champselect", label: tk("Champion select"), about: tk("How Hexcore helps while you draft.") },
  { id: "rose", label: tk("Rose"), about: tk("Custom mods with Rose, the app that applies them.") },
  { id: "social", label: tk("Social"), about: tk("Discord, invites, notifications and your privacy.") },
  { id: "trolls", label: tk("Trolls"), about: tk("Pranks on a friend, with limits.") },
  { id: "accounts", label: tk("Accounts"), about: tk("What each account brings with it when you sign in.") },
  { id: "backup", label: tk("Backup"), about: tk("Your Hexcore settings in a file, and back.") },
];
