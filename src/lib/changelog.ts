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
    version: "0.1.1",
    notes: [
      tk("When parts of the screen go blank inside the client, Hexcore notices, draws them again and keeps a note of what was open."),
      tk("A new setup window in Hexcore's own look, for installing, updating and uninstalling."),
      tk("The opening and closing animation has its own sounds. They follow the client's volume and can be turned off in Settings."),
      tk("While the client starts, a living Hextech screen says what is being waited for, and flows into the opening."),
      tk("The smoke behind the pages is now drawn live: sharp, smooth and without blocks."),
      tk("Password boxes say when Caps Lock is on, and an eye button shows what you typed."),
      tk("Import accounts also takes files from other apps that write the same format."),
      tk("Icons and pictures can't be dragged out of Hexcore any more, and only chat text can be selected."),
    ],
  },
  {
    version: "0.1.0",
    notes: [
      tk("The first beta of Hexcore: the client's own layout, lighter and faster, with extras on every page."),
      tk("Setup in English and Turkish that gets everything ready, so Hexcore opens inside the client from the first start. You can untick it, or detach later in Settings."),
      tk("If Hexcore's screen can't be drawn on your PC, it repairs itself by starting without the graphics card. The tray menu has the same repair."),
      tk("A carved gold emblem and a 3D opening that spreads over the client in glowing hexagons."),
      tk("A sign-in screen with the client's old login screens, champion trailers and Worlds videos, and Quick Sign-in for your saved accounts."),
      tk("Lobby, Match Found, champion select, honor and end-of-game screens as in the client, with its sounds and voice chat."),
      tk("Automatic ban, pick, runes and spells, and bench cards you can claim early in ARAM and Mayhem."),
      tk("Profile, match details, challenges and Behavior Standing as in the client, and a studio to customize your profile."),
      tk("Collection, Loot, Your Shop and the store in the client's look, with item sets and Patch Summary."),
      tk("Player Lookup, with names that complete as you type."),
      tk("Updates arrive in the app, signed and checked, and install only when you say so."),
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
