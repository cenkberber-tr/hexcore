// Hexcore's release notes, newest first: shown in the version notes dialog opened from the
// version at the bottom of the social column. Each note is an i18n key (tk) so it is translated.
//
// Versions are MAJOR.MINOR.PATCH, and each release moves exactly one of them up by one:
//   MAJOR  a new generation of the app (MINOR and PATCH back to 0),
//   MINOR  quality and feature updates (PATCH back to 0),
//   PATCH  bug-fix releases.
// The newest entry must be the version in package.json (checked by a test and the release script).
import { tk } from "@/i18n";

export interface Release {
  version: string;
  notes: string[];
}

export const CHANGELOG: Release[] = [
  {
    version: "0.1.2",
    notes: [
      tk("Load the client's Beaufort and Spiegel fonts in release builds so typography matches the client."),
    ],
  },
  {
    version: "0.1.1",
    notes: [
      tk("Hexcore can now run inside the client through Pengu Loader, with window dragging from the top bar and F5 / Ctrl+R reloading only Hexcore."),
      tk("Client-style game select, party lobbies, Arena teams, custom lobbies, Swiftplay picks and drag-to-invite."),
      tk("End-of-game screen with scoreboard, stats, graphs, runes, post-game chat, replays and Play Again."),
      tk("Honor voting screen after matches, with multi-player votes, animations and Reduce motion support."),
      tk("In-game, reconnect and waiting-for-stats screens with live match info and quick return to Hexcore."),
      tk("Champion select swaps, ARAM: Mayhem card selection, rune inventory and profile hover card improvements."),
    ],
  },
  {
    version: "0.1.0",
    notes: [
      tk("First release of Hexcore."),
      tk("A sign-in screen in the style of the old client, with animated skins and all your saved accounts."),
      tk("The client's layout: the top bar, sub-tabs and the social column with friends, chat and missions."),
      tk("Profile overview, match history and ranked pages built from the client's data."),
      tk("Champion select tools, lobby helpers and Quick Sign-in for your saved accounts."),
      tk("Discord presence for what you are doing in the client."),
    ],
  },
];

/** "1.2.3" as numbers, or null when it isn't MAJOR.MINOR.PATCH. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Whether `next` is the release right after `prev`: exactly one part up by one, the lower ones at 0. */
export function isNextVersion(prev: string, next: string): boolean {
  const a = parseVersion(prev);
  const b = parseVersion(next);
  if (!a || !b) return false;
  if (b[0] === a[0] + 1) return b[1] === 0 && b[2] === 0;
  if (b[0] !== a[0]) return false;
  if (b[1] === a[1] + 1) return b[2] === 0;
  return b[1] === a[1] && b[2] === a[2] + 1;
}
