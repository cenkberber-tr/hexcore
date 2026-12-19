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
    version: "0.2.0",
    notes: [
      tk("Game invites show at the top of the social column, where you can accept or decline them."),
      tk("Join a friend's open lobby straight from the friends list."),
      tk("The client's Match Found screen, with Accept and Decline."),
      tk("Chat with friends during champion select from the new chat and friends buttons."),
      tk("Messages in champion select and after the game appear the moment you send them."),
      tk("In a party, the Play button becomes Party and takes you back to it."),
      tk("Champion select opens with the map and everyone's lane, as in the client."),
      tk("Champions keep their places in champion select while your matches load, and a mark shows when they are in."),
      tk("Talk with your party in the client's voice chat, from its button under the friends list."),
      tk("Champion mastery, challenge and honor level-ups are celebrated as in the client."),
      tk("See Riot's service messages in the top bar, like outages and maintenance."),
      tk("Add players from your recent games as friends, or invite them to your party."),
      tk("The position picker in the lobby shows every position; picking your other one swaps the two."),
      tk("The lobby chat works like the client's: scroll back through it, see who wrote what and who came or left."),
      tk("Lobby banners match the client: its own art for plain and open places, and its sizes for crests, icons and challenge tokens."),
      tk("The profile overview no longer scrolls down to the match history by itself."),
      tk("The Play button no longer keeps glowing after you leave the party page."),
      tk("Shift+Enter starts a new line in every chat, as in the client."),
      tk("The lobby shows each player's challenge crystal, and a player who isn't back from the last game stays dim until they return."),
      tk("Bans work as in the client: your team's stand in the middle while you wait, then the enemy's land one by one with their sound."),
      tk("The Ban and Lock In buttons glow as in the client, and only you have a timer while everyone bans."),
      tk("Honor voting matches the client: bigger vote icons, and a clean celebration with its sound on the player you honor."),
      tk("Mute a teammate in champion select from their row, as in the client."),
      tk("Icons, wards, chromas and finishers are laid out as in the client: grouped by set, rarity and more, with their frames, and you can put icons and finishers on from there."),
      tk("Make and edit your in-game shop's item sets in Collection › Items, as in the client. Hexcore can also make one for you from a champion's best items this patch."),
      tk("Item Info is now under Tools."),
      tk("Attach takes Hexcore straight into the open client: the client's window reloads with Hexcore in it and Hexcore's own window closes."),
      tk("The LoL tab matches the client: its menu, the skin pages with their carousel and splash view, and Clash's schedule and tickets."),
      tk("Profile Overview, its rank, mastery and boost popups and every tab bar match the client: sizes, lettering, colours and shading."),
      tk("Detach takes Hexcore out of the client at once, without asking again."),
      tk("Patch Summary in the LoL tab, in place of Overview: which of your champions and items each patch buffed, nerfed or changed."),
      tk("The end-of-game screen shows the LP you won or lost and your new rank."),
      tk("Leaver warnings, penalties and feedback on your reports show in Hexcore."),
      tk("The skin carousel works like the client's and also shows skins you don't own."),
      tk("Lobby members stand in the client's order, with you in the middle, and invited players show by name."),
      tk("Sort and filter summoner icons by colour in Customize."),
      tk("Tabs, buttons, menus, chat, Match Found and champion select play the client's sounds the moment you press them."),
      tk("Hexcore shows inside the client again when it is started while the client is open."),
      tk("Hexcore no longer says the client is closed after a short connection error."),
    ],
  },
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
