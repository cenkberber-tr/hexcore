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
    version: "0.3.1",
    notes: [
      tk("Runes you choose or edit yourself stay. Automatic runes no longer write over them later in champion select."),
      tk("With many items in the cart, the question before buying shows them as a list and its buttons stay on screen."),
      tk("The cart buys at the client's pace: one item at a time with a pause, and it can be stopped. What couldn't be bought stays in the cart, and nothing is sent twice when the client is slow to answer."),
      tk("The queue's time goes on when a match isn't accepted, instead of starting over, and the estimated time shows again."),
      tk("Your turn to ban or pick is hard to miss: the edge of the screen lights up, and on another page a notice says so."),
      tk("Find Match says when your second position is missing, and why the client refuses a queue instead of always speaking of a penalty."),
      tk("Where the client hides names, as in ARAM: Mayhem, teammates have the client's stand-in names in the list and the chat."),
      tk("Invited players are shown by name in the lobby."),
      tk("A player who joins the lobby arrives as in the client: light falls on their banner and their rank's wings unfold. Empty banners show only while searching, no longer for each invitation."),
      tk("Watching a friend's game works as in the client, and the menu says why when it can't be watched."),
      tk("Two new pranks, Backwards and Countdown, and a friend's right-click menu opens Trolls with them chosen. Pranks end when a friend goes offline, and invites wait for the client. After \"stop\" only the running prank ends; the others can still be started."),
      tk("Your own profile opens at once from the top right, also after you looked at another player: it no longer loads from the start or shows their background and mastery score for a moment. It opens from another player's profile too."),
      tk("The live game panel counts everyone's games in all modes or only this one, over the last 30 days or the whole season. The last games, which often didn't come while you were in a game, are there again."),
      tk("When Rose closes, Hexcore goes back into the client by itself; Windows only asks for your approval. In a game it waits until the game is over."),
      tk("Ranked matches in Profile Analysis show the LP they won or lost, where U.GG knows it. In \"Build & runes\" the players' names fit."),
      tk("Notices can also be closed by holding one and pushing it out to the right."),
      tk("Quit works while you watch a friend's champion select: it leaves at once, without the question about dodging."),
      tk("The end-of-game screen comes after every game, also when the client has the stats a little later."),
      tk("A swap request opens beside the player it is with, on the red side too. Swap buttons and bench cards are greyed while they are closed, and notices no longer cover the Quit button in champion select."),
      tk("The rank history in Profile Analysis opens on this season; it can be switched to all history."),
      tk("While the cart is bought, a bar at the bottom right shows how far it is on every page. Closed, it goes on in the notifications."),
      tk("ARAM and ARAM: Mayhem have a button beside the reroll die that starts and stops the bench dance."),
      tk("Champion select is really gone once you leave it: its clock no longer goes on ticking behind the other pages."),
      tk("In ARAM: Mayhem the champions others left stay grey with a countdown until everyone has picked. Click one early and it is taken the moment they open. Before, the wait could end without the champion."),
      tk("The Play and Party buttons open the lobby sooner while another page is still loading or the client answers slowly."),
      tk("In the first days of January \"This season\" goes on until the season really ends, instead of being empty from the 1st."),
      tk("Loot: pick several items straight from the list again (Ctrl or Shift + click, or \"Select all\" beside each kind) and disenchant them in one go. Multi-Disenchant also works while Riot has it switched off in the client."),
      tk("Hexcore inside the client: the Play button's frame, the edges of the Collection's lists and the home page's background fade out as they should."),
      tk("Bravery can be chosen in Arena's champion select, and shows as itself once it is chosen, in ARAM: Mayhem too."),
      tk("Champion select's rune page list follows the page in use again after you chose one from it."),
      tk("Hexcore inside the client no longer loses answers when much arrives at once, which left buttons and pages waiting. An account list that can't be read for a moment is never written over."),
      tk("Pictures on the honor screen and in the Store are drawn in one piece, so no part of them stays empty."),
    ],
  },
  {
    version: "0.3.0",
    notes: [
      tk("The live game panel: switch back from the game and see every player's rank, record on their champion, last games and who queued together."),
      tk("Live game in Profile Analysis: see the game any player is in right now, on every server."),
      tk("Champion select has the client's \"View Abilities\": a film, the name and the text of each of your champion's abilities, under the skins."),
      tk("Everything in Hexcore is free for everyone. Premium and its codes are gone: themes, automation profiles, the automatic item set, backup and the rest are open, and what you had turned on before works again."),
      tk("Trolls, in Hexcore Settings: harmless pranks on one friend, with limits. You can try each one first, set the limits yourself, and it ends for the day when your friend writes \"stop\"."),
      tk("Works together with Rose, a separate app you install yourself: while it runs, manage custom mods in Hexcore Settings, and choose mods and skins for it in champion select. It can start together with Hexcore. Rose changes the game's files, which Riot does not allow and can ban for: use it at your own risk."),
      tk("When another app such as Rose takes over Pengu Loader, Hexcore finds its way back into the client by itself."),
      tk("The sign-in screen's videos have their own switch, in its gear menu: turning off the animated background no longer stops them and their sound. The speaker beside it opens a volume slider."),
      tk("The Hexcore Panel is now called Hexcore Settings. It is where it was, under Tools."),
      tk("Every profile has a button under the name that opens the same player in Profile Analysis. A friend's right-click menu has it too."),
      tk("\"My matches with …\" in Champion Info always shows your own matches, also when another player was open in Profile Analysis."),
      tk("The question before quitting has \"Sign out\" too: it closes the client, signs out of the account and opens Hexcore's sign-in screen."),
      tk("Your own photos and videos are removed with one click, on the sign-in screen and behind the pages."),
      tk("On the honor screen no champion is cut in half any more: every card shows the skin with its champion in the middle."),
    ],
  },
  {
    version: "0.2.0",
    notes: [
      tk("The Hexcore Panel, under Tools: an overview with the switches you use most, and looks, automation, champion select, social, accounts and backup in one place."),
      tk("Hexcore Premium: enter a code in the panel to open its extra features. 4K splash art, the automatic item set and the automatic chat message are part of it now."),
      tk("Themes: seven ready ones, or any colour you like for every page, menu, frame, icon and the smoke."),
      tk("Your own video can play as Hexcore's opening."),
      tk("Automation profiles for ranked, ARAM and the rest that change with the queue, and champion lists for each lane."),
      tk("Each account can bring its own theme and automation profile."),
      tk("Profile presets can keep your border, banner, title and tokens too."),
      tk("In Profile Analysis, compare two players side by side, and see a player's last seven days beside the week before."),
      tk("Save all of Hexcore's settings to a file and restore the parts you choose."),
      tk("Runes no longer need a free page: they go on a temporary page, as the client's own recommendations do, and your pages stay as they are."),
      tk("The rune buttons in champion select open the client's own rune window: this patch's best pages with their win rates, the client's recommendations, and the editor."),
      tk("The rune window prepares up to three pages for the draft: this patch's best, one against your lane opponent and one for both teams, and says why. Automatic runes take the one that suits best."),
      tk("Automatic runes and item sets follow your champion after a trade or a bench swap, and don't wait when OP.GG is slow."),
      tk("Disenchanting a single item asks first, as in the client."),
      tk("Missions open in the client's own Objectives window: the season pass on top, groups on the left, rewards to take with a click, and what all your missions give together."),
      tk("Skins sorted by tier stand under their tier's name, with how many you own."),
      tk("Champion select has the client's chromas, emote and ward skin buttons, and names every summoner spell with what it does."),
      tk("Rest on a champion in the grid for its card: abilities, difficulty, your mastery and your season with it."),
      tk("Right-click a champion to favorite it for a lane, and sort by favorite. They are the client's own favorites."),
      tk("Banning a champion that you or a teammate want to play asks first."),
      tk("The Draft Assistant: suggestions, matchup tips, items, automation and teammates in one roomy window in champion select."),
      tk("Faster: Profile Analysis opens lighter, champion select does less work while its clock runs, and pages you leave really stay ready inside the client."),
      tk("In champion select, hover an enemy pick for your record against it, who beats it, its cooldowns and more."),
      tk("Under each team in champion select: its damage split, how tough, controlling and mobile it is, and what stands out. The chat opens over your own team's."),
      tk("While the others ban, you can show the champion you want, as in the client."),
      tk("The rune editor looks as the client's does, and spells, skins, chromas and runes have their sounds in champion select."),
      tk("Report a player from champion select, beside the mute button."),
      tk("Buy RP and redeem codes from the wallet and the Store: Riot's own payment page opens in a window, as in the client."),
      tk("Hexcore no longer uses up the client's connections after a sign-in, which could leave the client's own windows waiting."),
      tk("Your own photos and videos can play on the sign-in screen: add them with the gear in its bottom right corner."),
      tk("Your own photo or video can stand behind the pages instead of the Hextech smoke: choose it and how dark it is in the Hexcore Panel, Look."),
      tk("Old login screens no longer show black bars at the sides."),
      tk("Hexcore inside the client no longer starts with old settings when the app is still starting."),
      tk("File windows open in front of the client while Hexcore is inside it: your own photos and videos, account files and item set files."),
      tk("Hexcore shows even when the client gets stuck on its loading screen."),
      tk("Signing in to an account is a few seconds faster: Hexcore no longer waits for a part of Vanguard that starts with the client anyway."),
      tk("An emoji button in every chat, with the game's own emotes, a search and the ones you used last."),
      tk("The Add Friend window has a Blocked tab: everyone you blocked, and a button to unblock them."),
      tk("Caching mode is on from the start, with a 1 GB limit; 512 MB can be chosen too."),
      tk("Report players from the end-of-game screen, match details and recently played, and a friend's chat, with the client's own report window."),
      tk("In champion select, type to search, move with the arrows and choose with Enter. Enter never bans or locks in."),
      tk("Every automatic option is on one page, in the Hexcore Panel under Tools. The old champion select tab under Play is gone, and Play opens Create Lobby straight away."),
      tk("Timers in Automation: start the queue after a while, or set up a lobby with your mode and lanes. The countdown shows on every page and can be cancelled there."),
      tk("Menus and dialogs open exactly in place: nothing shifts by a pixel when they finish opening any more."),
      tk("The lobby says why you can't queue, who it is about, and how long a penalty still lasts."),
      tk("Right-click a party member for the client's menu, or rest on them for their card."),
      tk("Lanes with priority, autofill protection and party warnings are marked in the lobby."),
      tk("Join Custom: open custom games with search, passwords, spectating and tournament codes."),
      tk("Invite anyone by Riot ID, and see players you recently played with among the suggestions."),
      tk("In a custom lobby, switch teams or spectate, with a warning for bots that don't fit."),
      tk("The empty ring at the end of the opening is gone, and its sounds are softer, with a quiet Hextech lightning."),
      tk("Your profile background can be changed from Overview, and can always follow the champion you play most."),
      tk("Backgrounds stand under headings by tier, set or champion when you choose one for your profile."),
      tk("The client's Customize Your Identity window opens from your banner: icons, borders, tokens, titles and banners in one place, shown on your banner as you choose."),
      tk("What is Ranked? opens from your rank: every tier, its rewards and where you stand. The rank card also shows your win rate and when LP decays."),
      tk("Clash trophies show on profiles, and Honor, Trophy and Banner say what they mean when you rest on them."),
      tk("Profile has a Highlights tab to watch, rename and delete the clips you recorded from replays."),
      tk("Player Lookup is now Profile Analysis. The last 10 profiles you opened show at once, and refreshing one only fetches what is new. Choose how many are kept in Settings, Client and data."),
      tk("The Store and Challenges show at once from the second time on, while Hexcore brings them up to date."),
      tk("In Profile Analysis, players on other servers have their most played champion behind their card, with their last 10 games, main role and champions. A recent search you remove stays removed."),
      tk("Ranked opens on your own league: its divisions, your place in it and everyone's LP."),
      tk("In Ranked, find any player or yourself in the ladder, and right-click a row for its menu."),
      tk("The Store has everything the client's has: bundles, XP boosts, Clash tickets, rune pages, every chroma, and the chromas you can buy with Blue Essence in the Essence Emporium."),
      tk("Promotions, demotions, LP decay and the season's end are announced in Hexcore."),
      tk("In match details, right-click a player to import their items as a set, remove a friend or unblock."),
      tk("Give a friend's row any color you like: right-click them and choose Row color."),
      tk("Switching accounts from inside the client shows that the account is being signed in to, not an empty sign-in form."),
      tk("Removing all friends is much faster, shows how far it is and can be stopped."),
      tk("Collection, Champions: group by position, role or ownership, sort by recently played, seasonal mastery or Eternals, and rest on a champion for its card."),
      tk("A skin opens in a full-screen viewer, as in the client: its story, chromas, the other skins of its set, and a button that leaves only the picture."),
      tk("Skins can be grouped by champion, set or tier, and searched by champion name."),
      tk("Drag emotes onto the wheel. Right-click or double-click a slot to empty it, or an emote to put it in the first empty slot."),
      tk("Drag rune pages to change their order."),
      tk("Champion pages have a Progression tab with your mastery, next milestone and Eternals."),
      tk("What you don't own in the Collection has a lock that opens the client's purchase window, and new items are marked until you see them."),
      tk("Collection tabs remember how you sort and group them, on your account and shared with the client."),
      tk("Settings follow the client's own Settings window: the same pages in the same places, for the client and for the game."),
      tk("How Hexcore itself runs is at the bottom left of Settings, in General and in Client and data. Everything else of its own is in the new Hexcore Panel."),
      tk("The opening is the same everywhere, and nothing flashes when it ends over the client."),
      tk("The scrollbar beside the emote wheel can be dragged."),
      tk("Links in chat ask before they open, as in the client. You can turn that off in Settings, Chat & Friends."),
      tk("The Sanctum is in Loot: its banners, every reward with its odds, how far the guaranteed one is, and one or ten rolls."),
      tk("Chests open on their own stage, one or ten at a time, with what is inside and its odds, and you choose where each reward goes."),
      tk("Forging with several materials shows how much you have of each, and makes as many as you like at once."),
      tk("Multi-Disenchant proposes what you can spare by category, adds up the essence and asks before it starts."),
      tk("Loot milestones show how far you are, what comes next and how long is left, and are claimed there."),
      tk("Hexcore's own background stands behind every page, Loot and Challenges too. The client's can be brought back in the Hexcore Panel, Look."),
      tk("Text in Settings, dialogs and menus is sharp inside the client."),
      tk("Profile Analysis turns to the player you choose at once, and opens your own profile as soon as the client knows who you are."),
      tk("Loot says why something can't be crafted, warns before you upgrade what you own, and explains Hextech Crafting from its question mark."),
    ],
  },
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
