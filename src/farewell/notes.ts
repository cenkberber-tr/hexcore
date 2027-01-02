// What an older Hexcore shows before it takes the farewell version: its update window lists these lines
// (scripts/release.mjs puts them in latest.json). This is where the player agrees: the version removes Hexcore by
// itself, so the first line has to say so. The same window says settings and accounts are kept, so they are.
import { tk } from "@/i18n";

export const FAREWELL_NOTES = [
  tk("This update removes Hexcore from your computer, 10 seconds after it is installed."),
  tk("Your saved accounts, settings and own files stay, unless you choose to delete them too."),
];
