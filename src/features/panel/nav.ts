// The Hexcore Panel's sections, in order. Settings' search leads to their settings too.
import type { PanelSection } from "@/lib/features";
import { tk } from "@/i18n";

export const PANEL_NAV: { id: PanelSection; label: string; /** Only on the maintainer's computer. */ admin?: boolean }[] = [
  { id: "premium", label: tk("Premium") },
  { id: "look", label: tk("Look") },
  { id: "automation", label: tk("Automation") },
  { id: "champselect", label: tk("Champion select") },
  { id: "social", label: tk("Social") },
  { id: "accounts", label: tk("Accounts") },
  { id: "backup", label: tk("Backup") },
  { id: "admin", label: tk("Admin"), admin: true },
];
