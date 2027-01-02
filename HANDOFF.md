# HANDOFF — where Hexcore stands (2027-01-02)

Read `CLAUDE.md` first (commands, layout, motion, invariants, the 1:1 client goal). "At a glance" is the
whole project in short, "Start here" the details of the latest versions; everything below is the record of earlier work
and tells how things stood then.

## At a glance

**What it is:** a light companion laid over the League client in its own layout, through Pengu Loader, with its own window for
signing in and for when it is detached. Wholly free since 0.3.0, public repo, beta.

**Versions and git**
- Published: **0.4.4** (2027-01-02, tag `v0.4.4`), which removes Hexcore. The last one with features: **0.4.3** (2027-01-01, tag `v0.4.3`): missing pictures from the client, Ctrl+Up / Ctrl+Down (below). Before it 0.4.2 (the same day), 0.4.1 and 0.4.0 (2026-12-31).
- All work is on `main`, and only there: no other branch or worktree.

**Now (2027-01-02): Hexcore is withdrawn from the public** and goes on only on the maintainer's computer:
- **Their own copy** (`scripts/release.mjs --local`): goes over the installed one, keeps its data, never looks for updates. Installed on theirs on 2027-01-02, before the farewell version went out.
- **The farewell version** (`--farewell`), published as **0.4.4** on 2027-01-02; the files here stay at 0.4.3, so a later public release has to be above 0.4.4: one page, nothing else runs. After ten seconds (it waits while the client is open) the setup window (`--farewell`, `--farewell-keep`) takes Hexcore out of the client (Windows asks) and deletes it; accounts, settings and media only if the box is ticked.
  Not silent, on purpose: its update note says first that it removes Hexcore (the player's only chance to say no), and older versions' update window promises that settings and accounts stay. Without the unhooking first, the client would no longer start.
- **Not tried:** removing a Hexcore attached to the client (Windows' approval), closing the window during the count, the update from an older version's own window.
- **Still open, each at the maintainer's word:** delete the installers of the older releases, and make the repo private once players have moved over (private, `latest.json` can't be reached any more).
  Copies already downloaded can't be taken back, and the code was given out under MIT.

**Before that, next was**
1. What players say about 0.4.3; it goes into 0.4.4 or 0.5.0, at the maintainer's word. If they are content, a break.
   What 0.4.3 brought (the build was tried inside the client: shortcut and pictures; the flicker scan was skipped at the maintainer's word):
   - **Ctrl+Up / Ctrl+Down** (`lib/windowStep.ts`): one window size up or down. Inside the client it saves the client's `ZoomScale`; tried against the real client, 1600 to 1280 to 1024 and back. In Hexcore's own window only its
     unit test has run.
   - **Missing pictures** (a friend's screenshots: no splash in champion select, no champions or augments on the scoreboard). All of them come from CommunityDragon, and stayed blank when it didn't answer. `/art/` (bridge.rs, `or_copy`
     and `in_client` in art.rs) now gives the client's own copy after 1.5 s or an error, and goes on downloading. CommunityDragon stays first for splashes, as the maintainer wanted. It also fills splashes CommunityDragon lacks (103086, 147002, 18080…).
     The client has no `v1/champion-splashes/`: the path comes from its champion record. Tried with CommunityDragon held back by a local proxy: 1.5 s for the first pictures, then at once.
   - **Windows Defender** quarantined a friend's hexcore.exe (`Behavior:Win32/DefenseEvasion.A!ml`, 2027-01-01 04:48). Likely, not proven: the unsigned exe sets Pengu's Image File Execution Options hook through a hidden elevated reg.exe.
     The honest ways out are a false positive report to Microsoft and a code signing certificate; never change the app to slip past the detection.
2. 0.5.0: the Scenario Builder (below).

**What 0.4.0 brought:** Clash; every screen compared with the client's own files; Profile Analysis, settings, automation, items and the champion's card laid out anew; the event pass; Arena's season journey; setting profiles, automatic replays,
friends by rank, purchase history; the client's art kept on the computer; far less work while standing still. The details stand under "0.4.0".

**Last checks** (2027-01-01, for 0.4.2): type check, build and translations clean, 1042 UI tests, `cargo check`; the published files are the local ones and their signature holds. **The signed build was not opened inside the client and the
flicker check was not run on it**, at the maintainer's word (the films and filters are as in 0.4.1, which was clean). Since 2027-01-01 it is no longer part of a release: the maintainer reports a flicker if one comes. Not tried: the installer itself. The update inside the app worked from 0.4.0 to 0.4.1.

**Not seen for real yet** (what to ask about when something is reported)
1. The live game panel in a real Arena and ARAM: Mayhem; "Queued together" on the right players.
2. Clash's requests (create, invite, lock in…) and its reminder: they wait for a tournament.
3. A setting profile through a whole game, a replay downloaded by itself, a real swap request, a penalised queue.
4. Rose: whether a custom mod and a chosen skin get in each other's way, and the map, font and announcer mods.
5. An update from inside the client; Windows notifications for messages and invites.
6. **Parts of the screen left undrawn inside the client:** not seen since 2026-12-31, the cause never proven ("What Hexcore cost standing still").
Older untried things are named in each section below ("not seen", "to try").

**Set aside by the maintainer (2026-12-27; they bring it up when they want it, don't offer it again):** trying skins on in champion select (pictures only), a skin wish list that tells of sales, and choosing an owned
skin by itself on lock-in (favorite or random), through the client's own skin selection.

**Rose:** part of Hexcore since 0.3.0; details under "0.3.0". Two agreements: Rose's working logic (`rose.rs`, `lib/rose.ts`, the skin and chroma hand-off)
is changed only when the maintainer asks for that very change; and Claude does not work on choosing skins the account doesn't own, the maintainer's own part.

## Start here

### 0.5.0 (planned, the maintainer's word of 2026-12-27)
Main goal: finish the Scenario Builder (`features/scenario/`, `lib/scenario.ts`, `lib/championMechanics.ts`, `lib/durabilityScenario.ts`; still marked beta) completely and without faults, to the standard
of a real scenario builder in the full sense of the word. Not started and not planned in detail: go through what it covers and where its numbers are off first, then agree on the plan with the maintainer.

### 0.4.2 (2027-01-01)
- **Secondary runes:** a rune changed within its row kept the place of the old one, so the next pick could drop the newer of the two. `pickSecondary` (`lib/runes.ts`) keeps the pair oldest first; the rune editor and the
  Scenario Builder share it. The order of the two alone doesn't make a page "changed" (`perksKey`).
- **Notes in the middle of the opening:** dialogs stand beside `#root` and framer's own opacity beat the rule that hides them while Hexcore comes or leaves; the rule is `!important` now (`index.css`), for every dialog and
  notice. The notes also wait for the opening's end (`onceArrived`, `shell/splash/opening.ts`), so their entrance is seen.
- **`flatChampionGrid`** (Settings › Look, off): champion select's grid stays flat (`useSphere` in `ChampionGrid.tsx` isn't run). The maintainer tried the two fixes above in the dev app: both good.
- **The bent grid has no end** (`gridSphere.ts`): no tile is doubled, each is moved (`left`/`top`) to the nearest of its places, one a lap; the box is three rounds tall and is put back by one, unseen. From 42 tiles on
  (`LOOP_FROM`, seven rows, what the ball shows), so a search or a short filter keeps its ends; no scrollbar then, and the arrows go round. Checked with the sample in the browser: 20 laps down and 30 up without a hole or a jump.
  Not seen in a real draft.
- **The bent grid is lighter** (the maintainer's wish): the wheel's glide (`glide`) sets off softly instead of at full speed, and the tiles lean half as much while it turns. The order's glide no longer reads all 174 tiles in every
  frame (only 120 ms after the scrolling stops). Inside the client with the processor slowed down 4 times: about 190 frames in 2.5 s, 160 with 0.4.1, and nearly half as many over 20 ms; at full speed no frame is lost either way. What is left is the
  browser's own work for each bent tile; layers of their own (`will-change`), hiding the ones out of sight and `contain` were tried and were slower or no better.

### 0.4.1 (2026-12-31)
- **Flicker and black boxes inside the client: found and fixed.** A player's report on 0.4.0, which the maintainer brought about on their own computer (own theme colour, a moving background, a party). The client's
  browser can't keep up with an SVG filter (`url(#theme-art)`) over a playing film: for a frame at a time a strip went black, or a part such as the name at the top right was missing, anywhere in the window. Measured in the
  running client: a black box in 101 of 120 frames, 0 of 480 with CSS's own filters. A still background made it rare (5 of 120). Films now get one colour from `filmTint` (`lib/themeArt.ts`); pictures keep the SVG filter.
  Which films are gold is a list (`GOLD_FILMS`; the rest are blue, measured from the files); the game types' icons have both colours over a picture and go through `ColouredFilm.tsx`, which draws them on a canvas with the pictures' filter.
  The green film of an open party keeps its colour. The top bar's blurred copy is always the still picture (`PageBackground.tsx`): less work, not the cause.
  Measured again with 0.4.1's dev app inside the client: 0 of 600 frames, and 119 of 120 with the old filter put back.
- **The Play button** no longer has the filter over its canvas either: `PlayHex.tsx` colours what it draws. The maintainer saw its light spill over once in a while; never caught on film, so whether this ends it isn't known.
- **`scripts/check-flicker.mjs`** opens every page and sample screen inside the client in the hardest case and films each (hook: `src/shell/screenCheck.ts`, there only with the developer tools on). It first brings the old
  flicker about on purpose, for a few seconds, and says so on the screen. 2026-12-31: all 43 screens clean in the dev app and in the published build (the event page's slides had to be told from a flicker).
  It sees large parts that go for up to four frames, on this one computer; a small light or another graphics card may do what it can't show. It may also be what "parts left undrawn" below was; the original theme has no filter, so not there.

### 0.4.0 (2026-12-27 to 2026-12-31)

**Screens compared with the client, one by one (2026-12-31).** Done: game select (all five tabs) and the party lobby (draft, ranked, Swiftplay), side by side at 1280x720.
- Lobby parts: `play/PartyButtons.tsx` (invite link, friends' ranking, open/closed switch), `RankedProgress.tsx`, `ModeTutorial.tsx`. The invite link itself was not clicked (it makes a code and writes to the clipboard).
- Not compared yet: a lobby with several players. The friends' ranking opens Profile › Ranked, where the client has a flyout.
- **Loot › Crafting done, too**: list, bottom bar, chest screen, text card of chests. Ours stay: "Ready to open", "Select" (`pickByHand`), the X. Mythic Essence is no longer a tile (the client has none; it stands top right). Not compared: cards and menus of shards (the test account has none).
- **F1** (Ctrl+J at first; `host/peek.ts` and "The way out" in the plugin): tried with the page blocked for 12 s, the key still brought the client. Sliding markers need `layoutDependency={0}` (`motion.tsx`, `railsStay.test.ts`).
- **Top bar done**: Play at x 30, icons 48 px in the client's order and groups (pass | Clash | Collection, Loot | Your Shop, Store |).
- A profile's ranked crest unfolds on every visit (`useCrestEntrance` in `ProfileOverview.tsx`), with the tier's own sound (`playWingsSound`, heard in the lobby too).
- **Collection done**: every tab but Items (ours on purpose). The client counts Classic mode's skins (62 to our 21 on the test account): left out on purpose. `SearchBox` and `CollectionBackdrop` in `collection/parts.tsx`; `Checkbox small` is the client's size.
- Wallet and player card done, too. A `BarButton` without a sprite (Discord) stands in the chat button's frames, so it glows and follows the theme.
- **Objectives done**: the client's tab for Classic is left out; our summary, the times left and "New missions" stay. The head itself opens the pass (`Line` in `ObjectivesHead.tsx`).
- **Social column done** on XLR8 (friends in game and offline, one request): counts, order, words, options menu. Not seen there: open lobbies, away, mobile, several folders, the requests window. The client's right-click menu didn't open through the test connection.
- **ARAM, Arena and custom lobbies done**: the map's `parties-background` behind every lobby (`PartyBackdrop.tsx`), `ArenaTeams.tsx`, `FlatButton.tsx`, bots' rows as the client's. Spectators show only where the lobby allows them.
- **Arena's season journey** (`ArenaJourney.tsx`, `lib/arenaJourney.ts`): the client keeps the champions' mission ids in its own code, so `data/arenaSeries.json` holds this season's (from `rcp-fe-lol-parties.js`, `ChampionIdToSeriesUuidMapping`, under the track's id).
  **A new Arena season needs a new list**; without one the store's ids are used, as the client does, and the tasks may be missing. Seen at level 0 only.
- **The Sanctum and Mythic Shop done**: sizes, order (`storeOrder`) and card sizes come with the shop's own data (`parseMythicShop`). The pictures of the shop's guide aren't on CommunityDragon: `MythicHelp.tsx` uses near ones. Nothing was bought or rolled.
- Profile Analysis: `ScrollJump.tsx` measured the first `<main>`, a hidden page's since pages stay mounted, so its buttons never showed: use `closest("main")`, never `document.querySelector("main")`. Back is `lib/lookupTrail.ts`.
- **Frozen for a minute or two after an update** (players, 0.3.1 to 0.3.2/0.3.3), then fine. Not measured, no log of theirs. Likely: a computer in "without the graphics card" mode tries the card anew with each version, so a blank window for 40 s, then a restart.
  A slow first start could also fall into that mode by itself. `display.rs` waits 90 s on a version's first start now and tries once more with the card. Else: new files scanned, everything compiled anew, the client's window started again for the new plugin. Ask for `data/logs/Hexcore.log` if it comes back.
- **Card switches** (Settings › Look, both on): `stillShopCards`, `stillMayhemCards`; off, Mayhem's cards are dealt with the client's films (`FilmCard` in `CardSelect.tsx`), seen with the sample.
- Profile Analysis › Overview, its three cards (2026-12-31): the lanes moved from the basic stats to Playstyle as columns, minions and vision a minute came in, notable stats stand in two columns. The scroll and Back buttons stand in the page's margin. Tried with ranked games and Mayhem.
- The top bar's live blur left a rectangle behind in the client's browser: `BarBlur.tsx` blurs a still copy instead, `noBackdropFilter.test.ts` keeps `backdrop-filter` out. A video background has no blur in the bar.

- **Joined on 2026-12-31 with the work of six threads**, which had started from the published 0.3.4 (`6d890f6`) without knowing of 0.4.0. Everything goes on `main` alone from here on (see CLAUDE.md, Working agreements).
  - **Came in.** Blinking: what lies under Hexcore is `opacity: 0` too, the page is watched anew when the client re-creates it, `client screens:` lines in the log, `scripts/film-blink.ps1` (films the client's window; not run yet).
    Live game: a session that failed is asked again, the last game's session is told apart (`ended`), OP.GG's game must be this one (`sameGame`), late champions (`toldOf`), five players asked at once, busy client and pages asked again (`loadHistoryPatiently`), `live game:` lines in the log without names.
    Report a problem (`shell/ErrorReport.tsx`, `report.rs`, `redact.rs`; Settings › Report a problem, and the box of a crashed page): sends nothing itself, fills in GitHub's form (`.github/ISSUE_TEMPLATE/bug.yml`).
    Code scan: time limit on the client's event stream, the Riot Client Hexcore closed isn't started again (`CLOSED`), setup's fallback folder, UI scale by the real mode, Hexcore's window stays away while a game runs, OP.GG names with Turkish letters, `mayJoin`, `keptAfterLoss`.
    Season 2027 for U.GG and OP.GG (`external/seasons.ts`, `ugg_profile`'s `seasonYear`; the later ids are a rule, not seen), short match lists filled in for Patch Summary and the background, the dot on Patch Notes, broken pictures hidden, "1 game" in English, "TEST" behind the version in the dev app.
  - **Left out, at the maintainer's word of 2026-12-27** (skin features rest until they bring them up): auto skin and the sale notice for starred skins. Their code is gone with the branches: written anew if they are wanted.
  - **0.4.0's own kept instead:** Arena's list and matching, number formatting (`formatDecimal`; the threads' `decimal` is gone), the update notice (the gear's dot and the dialog, not a mark on the version), the Store's row, all pages laid out anew.
  - **Fixed after it** (2026-12-31): every search by Riot ID goes through `lib/accountLookup.ts` (the client answers 200 with an empty id for nobody, and tells ı from I); `seenPlayers` keeps when a name was used, as matches are read from the newest back; a hidden player's Bravery (-3) isn't a champion.
- **Tab** walks only between the text boxes of a form or dialog (`src/host/tabKey.ts`); only text boxes show a focus border.
- **Clash** (`features/clash/`, logic and tests in `lib/clash.ts`, tabs in `shell/ClashSubNav.tsx`, invites in `shell/ClashInvites.tsx`): Hub, Team / Find a Team, Bracket, Winners, Awards, from the
  client's own `/lol-clash`; layout, sizes, rules and request bodies read from its script (rcp-fe-lol-clash 16.24). Seen with real data: Hub without a tournament, Winners, Awards. Team, bracket, logos and
  history were seen with the Debug window's samples only. **Not tried:** every request that changes something (create, invite, ticket, lock in, leave...), the live tournament list, scouting, invites, how
  trophies and banners are told in the inventory (this account has none). First chance: the next Clash weekend; none is announced now. Left out: Clash's end of game celebrations, forfeit vote, Clash voice.
  Clash asks for a verified mobile number (`isSmsRestrictionEnabled`, on in all 213 past tournaments; `/lol-account-verification/v1/is-verified`): without one no invites, ticket or lock in, as in the client,
  and `PhoneNotice.tsx` says so on Hub and Team with a button to Riot's account page (the client has its own window for the number and code; put off on 2026-12-27, as the maintainer has no account to try the SMS with. They do have a verified one: to see there that the notice stays away). The maintainer's account has none on 2026-12-27; a fourth sample shows it.
- **LoL tab, Ranked** (`features/home/RankedPanel.tsx`): the season's rewards (the mission whose `seriesName` is the page's campaign), the wide banners, and both your ranks. Laid out without a client picture: compare.
  Profile › Ranked was looked at and left as it is.
- **Live game panel in Arena:** the client and OP.GG split its players differently, so most counted as hiding their name and lost what was known. Matched by champion there now, one list, yours first
  (`isArena`, `arenaOrder`), parties side by side whichever side the client puts them on, no team colours or damage note, a scrollbar for its four rows. Arena 3x6 is queue 1750 (`ARENA_QUEUES`). "This mode" counts
  every Arena as one mode, and ARAM: Mayhem's queues (2400, 2410, 3270) too: they were counted apart (`sameMode`). Seen with the Debug window's new sample of 18 players ("Arena in progress") and in tests; no real Arena game yet.
- Clash's requests were compared with the client's script one by one; `node scripts/check-settle.mjs clash-identity clash-invite clash-ticket` (new) finds nothing moving at any window size.
- **End of game:** a game that moved no challenge says so instead of five empty cards; its sample picks a real match before a custom one. An Arena game's screen was right as it is (new sample "End of an Arena game").
- **Blinking:** what the client opens under Hexcore rests at once (it took up to a second). In the plugin, so from the next start of the dev app; still not proven in a game.
- **Turkish matched to the client** (the maintainer's wish): every text of ours compared with the client's own (43 plugins, English and Turkish) and with the game's names of abilities, items and runes. About 170 changed, some 50 of them
  ability names in the Scenario Builder that had been translated word for word. What still differs has another meaning in its place ("Bot" the player, "vs").
- **Hexcore's own Turkish in the client's voice** (the maintainer's wish): about 571 texts rewritten, no English key changed.
  Toggles are short commands ("… göster"), descriptions whole sentences ("Etkinleştirildiğinde …"), errors "… yapılırken bir hata meydana geldi",
  empty lists "Aradığın kriterlere uyan bir … bulunamadı", questions "… istediğine emin misin?"; "şu anda", never "siz". Notes on a team
  speak in general ("Takımda tank yok"), never "henüz". The party's owner is "grup sahibi", as in the client. Button labels stay short.
- **After the first real matches**: a page in an ordinary browser tab (`framed: false` in "ui-hello") no longer counts as the view in the client, so Hexcore's own window stays up while testing. The game invite follows the client's own (rcp-fe-lol-parties): map name from `/lol-maps/v2/maps`, buttons always there, its smoke and the party card's play whatever the client backgrounds setting says. The end-of-game chat says who joined and left, with names in yellow (you), blue (your team) and red. Honor's Continue has no tip. Seen with made-up data only.
- **LoL tab reviewed** (third page): the event pages' pictures always show (they are the page, not a background) and are fetched ahead one by one (`home/preloadPages.ts`); Patch Summary puts your champions the patch touched first;
  Patch Notes has its filters in one row of icons and no boxes (`ChangeCard` too, so also in Patch Summary); Change history starts from your champions.
- **Profile reviewed** (fourth page): Match History says when more games are on their way and writes its shares once all are there, its columns stand in line; Highlights go by champion, number and time (`clipOf`, also for your other
  saved accounts); Customize has no boxes (`Section` in `ui.tsx`), its History shows pictures and names, and galleries glow softly until their pictures come (`.pic-wait`), the first backgrounds fetched ahead (`WarmBackgrounds`).
  Overview, Challenges and Ranked were left as they are.
- **Profile Analysis reviewed** (eighth page): both kinds of player (the client's server, `PlayerResult`; everyone else and a closed client, `ExternalPlayerResult`) fill one screen: `PlayerStrip`, then `PlayerAnalyticsDashboard` with
  Overview / Progress / Champions / Matchups (nav state `view`) and one choice of mode and period. The first look, without boxes, was turned down the same day: panels with a background now, a chart of the last 20 games (`FormPanel`), the matches on the same page, records and played-with beside them.
  Nothing is covered while it loads: what is there shows, `BusyMark` in a heading turns. The comment on top is worked out here (`lib/profileComment.ts`,
  rules and tests; nothing sent). Custom games, the Practice Tool and bots count nowhere but in the match history (`lib/countedGames.ts`). Compare (`ComparePage`, `SharedMatches`) took in the old dialog and the Shared matches tab, and
  looks on any server. The search box sits beside the tabs (a portal from `Lookup`). Seen on screen: own profile, a player of the same server, one of Korea, two players compared. Both looked at since: with the client closed the sign-in screen covers it (it loads all the same underneath), several players at once were laid out anew (`TeamOverview.tsx`).
- **Social reviewed** (all eleven points taken): drafts per chat (`useChatDrafts`), chats by their last message, muted ones not counted (`lib/chatNews.ts`), the friend's activity, profile and invite in the header, a "New message" button; folders keep the
  client's own `collapsed`, a search opens them and reads notes; friends are dragged into folders (`FRIEND_MOVE_TYPE`, `moveFriend`); a bell on rows with "Notify me when available"; Windows notifications for messages and invites
  (`useSocialNotices.ts`, setting `notifyOnSocial`, Rust `app_in_front`). **Not tried for real:** a message or invite coming in, the "New message" button, a drop on a folder (the account has only General), the header's invite.
- **Old login screens' names** follow the app's language (`oldLogins.ts`): skins by id from the game data, champions by their title, events from the translations (client's own words from icon texts; ours are Turkey Finals, College Championship,
  Mid-Season Trials, Forge Your Path, Planet Urf, Eclipse Leona). Song names, Harrowing, MSI and All-Star stay.
- **Clash reviewed** (all ten points taken): without a tournament the Hub shows your region's last one (`Between` in `HubTab.tsx`); a past match opens the match window (`ClashMatch.tsx`, nav view `clashMatch`); the bracket opens on your match
  (`ownMatch`); `Needs` writes out what is missing before lock in; a lock in reminder 15 min before and as it opens (`useClashReminder.ts`, rules in `lockInNews`, setting `notifyOnClash`), run by the Engine only while the account is in a team.
  Seen with the samples and one real match; **the reminder and every request still wait for a real tournament.**
- **Two sign-ins at once** (2026-12-29, account "Kas Adam"): one request more came 3 s behind the first, each closed the Riot Client the other had just started, both sent their form and stood still; the maintainer closed two Riot Clients by hand. Most likely the second press of a double click on
  the confirm dialog, which is drawn as it was while it fades (`ConfirmDialog` now asks a ref whether it is still open: the cart's "Buy" had the same hole). In Rust the newest sign-in counts and the one before lets go (`Turn` in `accounts.rs`, `LOGIN_REPLACED`, said nowhere); `accounts_cancel_login` is the Cancel
  button (`CancelSignIn.tsx`). Before the form is sent a failure is tried once more from the start (`worth_another_try`); after it never. A Riot Client that is gone is noticed in 8 s (`RIOT_CLIENT_CLOSED`, it waited 5 min); no answer in 20 s shows its window; an account still signed in to Riot starts the client directly
  (`launch_if_signed_in`, **not seen for real**: the Riot Client closes with the client). Five sign-ins in a row on Kas Adam, two of them after a double request and a Cancel: 21 to 22 s each, of which 7 s are Riot's own start of League.
- **The cart follows the client** (2026-12-29, the maintainer's wish): `clientPace` in `lib/purchasePace.ts` (0.7 s after a purchase, down to 0.3 while the wallet is answered at once, up to 5 s when it isn't, a 2 s breather every 8); `lib/quietTime.ts` holds back what `useLcuQuery` would read again after each purchase until the run is over.
  The card (`PurchaseProgress.tsx`) shows the item, Stop and Close, then the outcome; the bell has the same bar and cuts long lists. Tried with a made-up client (`buyAll.test.ts`, `purchasePace.test.ts`). **No real purchase made.**
- **Profile Analysis › Overview laid out anew** (2026-12-29): the last-20 chart is gone; row of basic stats, notable stats, playstyle (a card on each tag: `PlayerTag.info`); beside the matches who they play with (7, the rest in their tab) and this season's rank line (`mini`), the whole line under Progress. Six
  comments instead of three (`profileComment.ts`: champion, the game after a loss, part of the day). Rank cards: `.rank-card` in `index.css`; only the art turns, text would blur in the client's browser. "Loading matches" stands at the end of the tabs' row.
- **Spectating takes 3 minutes** by Riot's delay (the client's log: "Waiting for spectate delay", 179 s); the notice says so.
- **The swap request box is the client's** (the maintainer's wish, 2026-12-28; measured from `swap-dialog-component` in its champion select): over the other player's row beside the portrait, 300 px wide, sent to the left with Cancel, received in the middle with a title and Accept / Decline,
  a role request with the role's icon, a line that runs out in 15 s, an accepted one closes at once. As in the client the icon is only on a request you receive. The sample draft asks for your role once while planning. Not yet seen with a real request.
- **Patch Summary by mode** (the maintainer's wish, 2026-12-28; it showed an item built once, in Mayhem, as one of yours): `playMode` in `lib/patchSummary.ts`, a tab for each mode played, the notes' own section of ARAM, Mayhem and Arena in that tab, what each card goes by at its right,
  and items under `buildsOften` apart. Practice, custom games, LoL Classic and TFT don't count.
- **Settings for each account are gone** (the maintainer's wish, 2026-12-28): only the theme was left of them. Settings › Accounts and Backup is now Backup; the store `hexcore.account-settings` is read no more, and an old backup's part of that name is skipped.
- **Trades in Mayhem wait for the cards** (the maintainer's wish, 2026-12-28; `champselect/tradeQueue.ts`): swap buttons are grey while the team picks (`BAN_PICK` with `allowSubsetChampionPicks`); one clicked then is asked for as FINALIZATION opens,
  with the setting of the bench cards (`benchQueue`). Given up 4 s after opening when the client doesn't offer the trade. Tried in the sample only; the log says `swaps: waited trade … ms after opening`.
- **The last game's honor votes shown before the new ones** (maintainer, 2026-12-28): `useLcuQuery` keeps its answer while switched off (path null), and showed it on the next game's start. What belongs to one game now has `anew: true`
  (honor, in-game, end of game, Match Found, celebrations, ranked notices, Discord). Tried with made-up answers, not yet after a real game.
- **"error sending request for url" from friends on 0.3.4** (2026-12-28): the client didn't answer. Two separate cases, **the cause of neither is known**:
  (a) changing lanes in a party, nothing bought: four changes and leaving the party unanswered, the Play button waiting. Probably a lock-up (the maintainer guesses the friend had to close the client). Open; ask for the log and the steps.
  (b) a chat message, and the next item, while 19 cart items were bought: went on by itself.
  Ruled out: the client closing idle connections (left alone up to 48 s, all fine) and heavy lists of ours after each purchase (milliseconds). Client code and cart pace are the same in 0.3.4 and now.
  Done: a plain text for it (the old one looked for an old wording and never showed); unanswered requests go to the log (`lib/noAnswer.ts`, also in a release, without ids); the same notice still on screen is replaced;
  reads go through `lib/readPace.ts` (at most 8 of the Rust side's 12 places, what the player does is never held; one at a time while the client is silent for 3 s); `useLcuQuery` keeps what is shown when no answer came.
  Tried with a made-up stuck client only. The Rust side still gives up after 10 s. In the log ~10000 ms = the client was stuck, a few ms = it refused the connection.
- **Early bench cards "gone"** (reported 2026-12-28): nothing in the code had changed, the setting `benchQueue` was saved as off in the dev app only (on in the installed one; when it was turned off isn't known). Turned on again, and a closed card's tip now says when it is off.
- **Advanced is gone from Tools** (all eight points taken): restart and close the client are in Settings › App and data (`settings/ClientControl.tsx`), off while `isPlaying` (`lib/gamePhase.ts`, also used by the quit dialog and Customize's reload);
  the API console is a tab of the Debug window (`shell/ApiConsole.tsx`, its history kept while Hexcore runs), and the client's version, region and answer time are in its Diagnostics. Restarting and closing weren't pressed for real.
- **Items and Item Info are one page** (the maintainer's wish; `features/items/ItemsPage.tsx`, page id `items`, `item-info` is gone): the catalogue stays on the left, beside it My item sets (`item-sets/SetsPane.tsx`, `ItemSetEditor.tsx`), Item, Build and
  Patch changes. The open set's editor registers itself in `items/itemDesk.ts`, through which the catalogue's items are dragged and added; a set's block opens in the build, a build becomes a set. The client is needed only for the sets.
- **Champion grid as a ball** (`champselect/gridSphere.ts`): each tile stands in a `[data-place]` that is bent; the tile itself still glides. Flat with the client's Low Spec Mode (`potatoModeEnabled`) or Reduce motion; the first and last rows rest flat.
  The wheel glides to its goal and the whole ball leans with the speed (`SWING`), straight again at rest. In the test browser a frame took 4.2 ms (slowest 12.5); inside the client it wasn't measured.
- **Sign-in screen's background menu** (`BackdropBar.tsx`): tabs Videos (thumbnails, each kind's heading turns it on and off) and Settings.
- **Saving a picture** (`savePicture.ts`, `useSaveSplash`, Rust `picture_save`): from the champion's card and the skin viewer, Nerfplz's 4K when there is one, else Riot's own size. Only the servers in `PICTURE_HOSTS`.
- **Champion Info has no tab any more** (the maintainer's wish: the Collection's Champions already lists them). What is left is the champion's card, `ChampionCard.tsx`, over whatever page is open (nav view `CHAMPION_CARD`, `openChampion` / `openSkin` in
  `lib/links.ts`); Back and Esc close it. The old list went with its position filter and its sorts by games and win rate. Opened from the skin viewer (tried): Esc closes only the card, and the viewer's round X hides under it.
- **Favorites in the Collection:** a star on each champion and skin card (`FavoriteStar.tsx`), and "Favorites" in the group menu puts the starred ones on top, owned or not. The client has no such group: it is told "All", this computer remembers
  (`withFavorites` in `collectionPrefs.ts`), and another group chosen in the client wins.
- **Nothing is cut off above the window's bottom:** the Collection's tabs, Loot, Mythic Shop, Customize and the patch list ended 10 to 20 px early. A full-height page is `-mb-5 h-[calc(100vh-138px)]` (the page's bottom padding is 20 px). Measured on every page at 1280×720.
- **Champion Info reviewed** (ninth page, all ten points taken; the list is gone, see above). The card opens on **Guide**
  (`ChampionGuide.tsx`, `lib/championGuide.ts`): OP.GG's lanes, tier, runes, items, skill order and rivals; runes go through `writeRunes`, items through `writeItemSet`. Progression starts with your own season (`MyChampion.tsx`, `useMySeason`),
  abilities play the client's films, Stats compares two champions, forms of one key (Nidalee) have their own numbers (`forms`), the story opens on the left instead of a tab. Seen on screen with six champions. **Not tried:** the two save
  buttons (they write to the account's client), the page with the client closed.
- **Profile Analysis: the player's panel of 0.3.4 is back** (the maintainer's wish), in today's layout: `PlayerStrip` with the last ten games, main role and champions (`PlayerSnapshot.tsx`), each rank in a panel of its own, and modes and period as
  buttons with their counts (`Pills` in `PlayerProfileWidgets.tsx`) instead of menus. To see an old version of the UI, don't start it from a copy with this `node_modules` linked in: Vite emptied the dev app's `.vite` cache.
- **The loading screen stood still** (maintainer, 2026-12-28; filmed and traced over the debugging port): asking WebGL how a shader compiled stops the graphics process until it is done, and with it every animation in the client's window.
  The smoke did so twice for 0.12 s, the opening's reflections once. Both compile first and ask later now (`smoke.ts`, `reflections` in `coreScene.ts`, which leans on three's private `_renderCube`: look at it when three is upgraded).
  The cover also drew itself together 0.5 s before the scene had anything to show: it waits for "begun" now. Measured on a reload of the client's page: no wait over 30 ms left. A cold start (client closed, signed in again): four waits of
  0.07 to 0.09 s while the crystal turns, 0.15 s as the opening begins.
- **Chat's sound twice:** the client asks for the same file with its whole address, so the plugin took it for another sound (`soundFile`). Four times heard, once each, in the log.
- **Prank limits** stand under the prank they belong to, those of champion select in a box of their own (`Limits` in `TrollsPanel.tsx`).
- **Automation in three places** (the maintainer's wishes, 2026-12-28): Settings has one list without headings, Tools › Automation a page in two columns with the pranks as its second tab (shown as "Prank-o-Matic" / "Şakamatik", `trolls` in the code) (`openAutomation`), champion select its small window and
  the assistant's page with only what the mode has. The two timers are one (`AutomationTimer.tsx`, store version 2). **Profiles are gone** (since 0.3.0): `chosenProfile` in `stores/automation.ts` takes over what was chosen by hand on updating.
  Section names in Settings begin every word with a capital.
  Tidied the same day: the board has the queue (accept, timer) and ARAM on the left, champion select on the right; every row is one line, the rest is a `Note` that opens with the switch.
- **ARAM: wanted champions are taken** (the maintainer's idea): own list first, then the 15 or 20 with the most mastery points (`lib/aramTake.ts`, `takeInAram` in `useAutomationEngine.ts`). Cards while you pick, the bench for anything wanted more than what you
  have; others' cards once the team has picked. Going to a less wanted champion by hand ends it for that game. Tried in a real custom Mayhem, alone: card in 0.2 s, bench in 0.3 s, a change by hand stayed. **Not tried:** with a team, who
  may be faster, the normal ARAM, and together with the bench dance.
- **Event pass** (the maintainer's idea, 2026-12-28): nothing of the pass is copied. Page `pass` (`features/pass/`), opened by `PassTab` in the top bar and "View Pass" in Objectives (`openPass`), tells the plugin the place; the plugin
  sends the client to its own page (`setActive` of rcp-fe-lol-navigation) and cuts the frame open there with `clip-path`, so clicks, wheel and films are the client's. The UI is see-through there as well (`html[data-pass]`), so what
  opens over the pass is drawn whole: `floatsOver` finds it and the cut leaves it out. `PassVeil` leads from one to the other. What lies over the client's own bars is a window over all of it: Hexcore steps aside (`.aside`) until it goes, after
  5 s with a "Back to Hexcore" button. Page-sized windows fit the opening, which grows around their round X. Where the client goes from there, Hexcore follows (`PAGES` in `PassPage.tsx`: store, loot…). If the page isn't known after
  6 s (`hubShows`), the client's own screens come with the button (`giveWay`). Tried in the client on XLR8: all of these, with made-up windows and a made-up changed page, a real champion select (Practice Tool), and 35 s of film with 15 films
  running and the chat open: no blinking. All three window sizes looked at (clicks, chat over it, both kinds of window, 12 s of film each). **Not tried:** a real purchase, claiming a reward, an account without a pass.
  F5 on the pass left its opening over every page (maintainer, 2026-12-28): a page being reloaded can't say goodbye (its message comes without a source), so the plugin closes an earlier page's pass when a new one says "up". Tried.
  Blinking on the way in (maintainer, the same day; filmed): asked for its page the client shows the old one, then builds it anew in several goes with a 1 s fade each. So the plugin waits until nothing in it has changed for 180 ms, and doesn't ask
  again for a page that still stands there (any pass will do from the top bar: `any`). Hexcore's background melts away over it (`html[data-pass]` in `index.css`) before the frame is cut open. In: 0.4 s where it was open before, about 1.3 s the first time.
  To look inside the client: `RemoteDebuggingPort=9555` in `src-tauri/target/debug/data/pengu/config`, before the client starts; delete it afterwards.
- **Teammates, Hours, Items and runes** in Profile Analysis (the three ideas left over). `lib/teammates.ts` (from 3 games together; no Arena, custom games or remakes), `lib/playTimes.ts` (three-hour spans, and what the first, second… game
  of a sitting brings), `lib/loadouts.ts` (finished items and runes per champion, copies of an item for other modes counted as one); panels in `lookup/widgets/`, tests in `profileTabs.test.ts`. Seen with 695 real games.
- **"Open in Profile Analysis" on every player** (the maintainer's wish): `playerMenu()` in `components/PlayerMenu.tsx`, one menu for the app (`PlayerMenuHost`); the menus of their own (scoreboard, party, ladder) got the item. Tried in Teammates,
  ladder, live game, Clash and end of game samples. Not seen with real players: voice chat, invites, chat.
- **The dev app went round in circles** (found 2026-12-28): `PlayScreen.tsx` and its parts imported each other, so after some saves Vite renewed them over a thousand times a second without end, in every open view. Shared pieces moved out
  (`queueInfo.tsx`, `widgets/shared.tsx`, `runes/draft.ts`, `RequiresClient.tsx`, `BarButton.tsx`); `noImportCircles.test.ts` keeps it so. Only the dev app was affected, not the built one.
- **Progress and Matchups** in Profile Analysis (the maintainer chose them from five ideas; the other three followed, see above). Progress (`lib/progress.ts`, `ProgressPanel`): win rate, KDA,
  minions and vision (elsewhere than the Rift damage and deaths) as a four-week average, by month past a year, with the games of each week. Matchups (`lib/matchups.ts`, `MatchupsPanel`): the champion in the same position, gold and CS lead,
  the best and worst weighed so that 3 of 3 doesn't beat 14 of 16; a row opens its matches. Two old faults found on the way: a season kept U.GG's roster of names where the client had every number (only 42 of 436 games had an opponent;
  `fuller` in `seasonMatchLoader.ts`, saved seasons load once more: `matchStore` version 3), and a kept profile's cut history still claimed the games it had dropped, so they were never loaded again (`firstPageOf` in `MatchList.tsx`).
- **One settings window** (2026-12-28, the maintainer's wish): Hexcore Settings under Tools is gone, everything is behind the gear in three tabs (`NAV` in `settingsIndex.ts`); the old Overview with its quick switches was dropped on
  purpose. Trolls became a page of its own. **Updates** (`UpdatesSection.tsx`): one state, one button, when it checked and checks next (`nextCheck`, `nextAt` in `stores/update.ts`: every hour, 30 s / 2 min / 10 min after failures), a dot on
  the gear. Found on the way: the view inside the client never looked for updates (only the hidden window did), so nobody there was told; it does now (`ClientUpdates`), and the download's progress comes over the bridge
  (`__CHANNEL__` in `clientBridge.ts`). Its states were seen with made-up data; **a real update from inside the client wasn't tried.**
- **Store reviewed** (seventh page): another tab, list or banner starts at its top; items that stay no longer say "50755 w." (`leavesAt` everywhere); prices, time left and discounts are written the same way on every card; the cart says how to add and why it can't buy;
  a bundle's window lists all of its parts, two side by side (`parts`); the Blue Essence Helper has no boxes and no idle filters beside it; an opened banner keeps its whole picture. New filter "Within my balance" (`afford`). Your Shop was left as it is.
- **Loot reviewed** (sixth page): with nothing chosen the stage shows the chests to open and what the spare shards would give (`StageRest`); "Take all" first shows everything together (`Summary` in `RevealScreen`); a search with no hits says so;
  a new item's glow in the fourth column no longer brings a sideways scrollbar; the Mythic Shop writes names whole; the Sanctum's preview fades at its left edge, and its drop rates keep the search in sight with "Only what I don't have".
  The Store's row: Buy RP and Redeem Codes are pictures with tips, as the history button had pushed the row out of the window. Chests, rewards and the reroll ring seen with samples only.
- **Collection reviewed** (fifth page): the starter icons count as owned in Customize too (`useOwnedIconIds`); the mastery total is the client's own score; what you own shows without waiting for the Store's catalogue (kept on disk, `storeReady`:
  only release-date sorts and "Show unowned" wait for it); the filter boxes fold away under "My collection"; a champion opened from the Collection keeps it lit (`sectionAt`, `FROM_COLLECTION`); Emotes' "Show unowned" on one line.
  Champion Info's ability numbers are in the client's words ("%60 İlave SG", "hedefin azami canının %4 (her 100 YG için +%2)", `turkishValue`). Checked with every unit in Meraki's data. Seen on screen.
  With caching mode on, a champion's card stayed over the window after closing it or going elsewhere: it now shows only while its page is open (since replaced by `ChampionCard.tsx`).
- **A new rank is celebrated** (`RankScene`, `rankUps`): the client waits in PreEndOfGame at its step "ranked-celebration" until the notification is acknowledged, so Hexcore stood still on "waiting for post-game". Now its own screen
  (films, sizes and times from rcp-fe-lol-leagues) plays there and OK acknowledges it; if the client's step stays, it is completed. Ranked news in a dialog shows in that step too. Seen live on 2026-12-28 with a real promotion to Master; pressing OK there wasn't.
  The end of game is titled by the new rank, with "Mark Earned" and "System Muted" as in the client (`tagline`, `championSeasonMilestoneUp`, `/lol-chat/v1/player-mutes`).
- **"None" in the ban grid** (`NO_BAN_ID`, -1): the client's first tile, gives the ban up. Tried in the sample, not in a real draft.
- **Live game panel: number of games and lanes** (2026-12-31, the maintainer's wish, after Porofessor's cards): a small table with "30 days" and "Season" by All, Solo/Duo and Flex, whatever is chosen above (`gameCounts` in `lib/liveHistory.ts`). The season's rest is read after everyone's chosen period
  (`useHistories`), "…" until it is whole: 711 games took 14 s alone, ten players a minute or two the first time; kept on the computer after that. Season's ranked games: the rank's own wins and losses or the counted games, whichever is more.
  On Summoner's Rift a row has the lane of this game (ring: teal their own, yellow now and then, red under 10 % of their last 50 games with a lane) and their one or two main lanes (`lanesPlayed`). Red in Draft or ranked gets the tag "Autofill?" (`looksFilled`): a guess, the game doesn't tell. Not for lanes we guessed from the champion.
  Kept rows got their lane, so the store's version is 2 and everyone is read anew once. Seen in a real Ranked Flex game (2026-12-31), the season complete for all ten; a real "Autofill?" wasn't seen yet.
  A page of 50 games was once counted as read without its games (941 games showed as 891): `goodPage` asks again, and a kept history with fewer rows than games given is read anew.
  OP.GG's live game tells only the played queue's wins and losses, so the other queue's rate waits for the counted games. Your own rank comes from the client and stands as it is.
  "Back to Hexcore" is at the top left in every state of `InGameScreen`; the cards are 324 px there (`tall`) and 303 px in `LiveGameDialog`, which has one row of tags beside lanes.
- **Match Found stood there as bare text** (2026-12-31, the maintainer's picture, with auto accept): its art was asked from CommunityDragon only when the match was found, and its cache is fresh for an hour only; CommunityDragon's server stalling is the cause (see the next note).
  Now `features/readycheck/art.ts` fetches it all 6 s after the start or in the lobby and keeps it (pictures as data addresses, the films as the very elements the ring uses); a plain ring and button stand in for what is missing. Tried with the sample, not yet in a real ready check.
- **Art gone everywhere at once** (2026-12-31, end of game without frames, items and button): raw.communitydragon.org didn't answer for seconds to minutes at a time (18 of 18 requests timed out, a minute later 0.2 s), while cdn. and other sites did.
  Now it is kept in the data folder (`data\art\`, `src-tauri/src/art.rs`): the 2,017 files of `src-tauri/base_art.txt` (107 MB) are fetched ahead from 20 s after the start, never from a ready check to the end of a game; the rest is kept once seen. Renewed after 7 days, over 1 GB the oldest go.
  `public/art-keeper.js` (service worker, `host/artKeeper.ts`) sends the pages' requests to `127.0.0.1:47311/art/`; no address in the UI had to change. After four requests without an answer the server is left alone for 20 s. `GameImage` tries again after 4, 15 and 45 s. Settings' "Stored game data" shows the size and clears it.
  Seen on 2026-12-31 in the dev app: all files kept in about 4 minutes, and Hexcore's own window takes its pictures from there. Inside the client too: the new worker took over, its films and pictures landed in the folder, and the client's browser had no connection to CommunityDragon left. A release build's own window (`http://tauri.localhost`) takes them from there too (2026-12-31); its page rules had to allow the loopback server for fonts, which only a release shows. Not yet seen: a real ready check and end of game.
  **After adding client art run `node scripts/base-art.mjs`** (reads the addresses out of the source). The service worker registers in the client's browser; Claude's Browser pane refuses service workers, so test it with headless Chrome.
- **Profile and Customize Your Identity against the client** (2026-12-31, nine points from the maintainer's two screenshots, from its CSS and JS): the light on your crest and card (`identityNews.ts`: notices, or a challenge level after the tokens were last seen; opening the window puts it out),
  on Collection (`useCollectionAlert`) and on the Banners tab (free banners count, too); unclaimed pass rewards as a number (`useUnclaimed`); "Level 5" and "?" at Honor; the mastery banner goes by level, not by milestone; no friends: the poro; "ALIM TARİHİ 2026"; the copy icon.
  The top bar blurs what is behind it (10 px). On Profile the client's see-through picture and its blurred copy add up, so its strip is drawn twice there: within 3 of 255 of the client. Objectives shows no number where the client counts Classic missions, on purpose.
- **Profile Studio is gone; all it had is in Customize Your Identity** (`profile/identity/`, the maintainer's wish, 2026-12-31): after the client's five tabs and a line, ours: Backgrounds, Status, Saved (presets and history), which apply at once.
  Icons has the colour dots, by colour, favorites and those you don't own; Titles puts one you don't own in chat (`IdentityDraft.chatTitle`); Borders has the empty frame; Borders and Banners the client's redraw, Banners the Clash flags. The page `profile-studio`, `features/customization/` and `previewExtras` are deleted.
- **F2 (Ctrl+H until it turned out to be the browser's history, as Ctrl+J is its downloads; `host/browserKeys.ts` blocks all of those) and a button at the foot of Settings** take Hexcore out of the client and back in (`stores/attachment.ts`): a held key counts once, 3 s of rest after each change, shared by both windows. The maintainer tried both keys in the client (2026-12-31).
- **Sounds against the client's scripts** (2026-12-31): every `.ogg` its plugins name was compared with `lib/sounds.ts`, and what is pressed got its own (runes and paths each have one, `playRuneSound`). Left out on purpose: what the client only names and never plays (emote reset, mission claim), looping ambience, the Eternals'
  (long, tied to a card we don't have), the Clash flags' (their files aren't there), Classic and TFT, the Store's catalogue (a web page of its own), and events, which the client plays itself underneath.
- **What Hexcore cost standing still** (2026-12-31, the maintainer's Task Manager; measured over the debugging port, 12 cores, 240 Hz, share of one core): 207 % before, of it 63 % LeagueClient and 32 % LeagueClientUx, which spin on one thread of their own
  (LeagueClient also without any UI, no requests or events: Riot's, not ours). Ours were 115 %, now 14 %. (1) `.notify-dot` pulsed for ever: a box-shadow and filter on 6 px made a frame of the whole window each time, some 65 %. It pulses four times now. **No endless animation that paints
  (box-shadow, filter, background) on anything that stays on screen**; the rail's film costs 7 %. (2) The client went on playing 16 looping films and 6 endless animations under Hexcore: `stillClient` / `wakeClient` in the plugin pause them while it is covered.
  While the client is minimized (its browser tells no page), `host/restUnseen.ts` pauses Hexcore's own. A hidden spinner (`aria-hidden`) no longer turns. Memory: Hexcore's processes 28 MB inside the client, its page there 90 MB; the page stands 0.24 s after its frame loads: splitting the bundle would gain nothing.
  Killing Hexcore (not quitting) reloads the client's page, which keeps some 65 MB of the old one each time; quitting and coming back leaves nothing behind.
  This is also the likeliest end of the blinking: those films were the layers under Hexcore that kept changing. Not proven, it hasn't been seen since.
- **A page of match history** asked the client for its token and region each time (1,400 of 7,990 requests on 2026-12-31) and opened a new connection to Riot: `history_door` and `history_http` in `commands.rs` keep them. Side by side a kept connection answers in 394 ms, a new one in 458 (medians of 12); waits of 2 to 3 s now and then are Riot's.
- **Low priority queue window** (2026-12-31, from the maintainer's picture): `client-tools/LowPriorityDialog.tsx`, texts and rules from rcp-fe-lol-parties. It opens for your own wait (`lowPriorityData.penalizedSummonerIds`), counts down, goes by itself and the search goes on.
  Ours: it can be put away; the queue's card (`PartyStatusCard.tsx`) keeps the client's mark and the time, and the mark opens it again. For a party member's wait the note over Find Match says it. Tried with a made-up client only; Debug › "Low Priority Queue" shows it for a minute. **Not yet seen in a real penalised queue.**
- **Penalty box seen for real** (2026-12-30, a queue delay of one game): right as built, but the pill's top was cut off in the client's browser: its line now cuts only sideways (`PenaltyBanner.tsx`).
- **Chat emotes** (2026-12-30): 155 in nine groups (`EMOTE_GROUPS` in `lib/chatEmotes.ts`; codes are never renamed). A message of one to three emotes or emoji alone is drawn larger (`large` in `ChatText.tsx`): 80 or 60 px in a friend's chat, 44 in a lobby and champion select.
  Seen drawn on their own; not yet in a real chat. A lobby of one has no chat room, so its box is off.
- **Swiftplay's window tried in a real lobby** (2026-12-30, 1280x720 and 1024x576): champion, recommended runes (they stay), an own rune page, position, spells (choosing the other key's spell swaps them), swapping the picks, and the picks in the next lobby. Not tried: a game started with them.
- **Five features from the client's command list** (2026-12-30, the maintainer picked six, one fell out; 1,456 commands compared with what Hexcore uses):
  - **Setting profiles** (Settings › In-game; `lib/gameProfiles.ts`, `useGameProfiles.ts`): keys, sound and game settings under a name, from `/lol-settings/v2/account/GamePreferences/{input,game}-settings`. Put on by hand, or by the Engine once the champion is locked;
    the old values come back 4 and 12 s after the game, except what was changed during it (`useSwapped` keeps them over a restart). Tried on Kas Adam: writing and putting back leaves nothing else changed; in a Practice Tool champion select it went on half a second after the lock and came off 4.5 s after leaving. **Not tried through a whole game.**
    The maintainer's `PersistedSettings.json` and `game.cfg` are **read-only on purpose** (the same settings on every account): never unlock them. The game most likely reads those, so a profile can't be tried in a game on that computer; the page says so in general words. `input.ini` isn't locked: the client writes the keys there at once. Telling it by itself needs a Rust command (not written).
  - **Replays by themselves** (`lib/autoReplay.ts`, `useAutoReplay.ts`, setting `autoReplay`, off): asked for every 15 s after the end of game block until Riot has it. **Not tried after a real game.**
  - **A list of muted players was built and taken out again:** a mute (`/lol-chat/v1/player-mutes`) is gone once the client closes (tried on Kas Adam), and `muted-players` of the game chat is only the block list. Don't build it again.
  - **Friends by rank** (Profile › Ranked, the menu's "Friends"; `lib/friendRanks.ts`): seen with real data. The 7 day column counts from the day after the first note (`useFriendRanks.ts`, once a day).
  - **Friends since** on the friend's card, from `/lol-store/v1/giftablefriends`: seen. Whether the dates are right is for the maintainer to say.
  - **Game repair** (`settings/GameRepair.tsx`, General › Troubleshooting): the client's own button, which Riot has switched off (`full_repair_enabled` is empty); the request still works: 32 GB checked in about 20 s, nothing broken. The share done is read from the component's progress, as `percentPatched` stays 0.
- **Swiftplay runes** (2026-12-30): `SwiftplayPicker.tsx` is the client's own window (1032 x 560, measured from its files and the maintainer's pictures of 2026-12-30); the squares under the banner are in `QuickPlaySlots.tsx`. Its two round buttons open champion select's `RuneWindow` with `keep`: the runes go to the pick, and the editor works on the page the pick stands on, as in the client.
  Saving goes through `lib/swiftplaySlots.ts`: a pick's runes must stand on a rune page first, or the client puts its old ones back
  80 ms later, every other time (found with Jinx's Fleet Footwork). Another champion brings the runes last used on it, and the picks are kept for the next lobby, as in the client.
- **Hidden players in the live game panel** (2026-12-30): the client leaves them out of both teams but still lists their pick; `hiddenPicks` in `lib/liveGame.ts` gives champion and spells, never who it is. The drag strip of `InGameScreen` covered the header's buttons; with players shown the header drags by itself.
- **Active Penalties box** (`shell/PenaltyBanner.tsx`, `penaltyPills` in `lib/behaviorStanding.ts`): the client's `lol-social-restriction-banner`, over the friends list. Seen with the sample only (Debug › Behavior Standing; again takes it away); no real penalty yet.
- **Purchase history and refunds** (`collection/PurchaseHistory.tsx`, `lib/storeHistory.ts`, `src-tauri/src/storefront.rs`; the clock button in the Store's row): the client's own storefront calls. The store sends no names or pictures, so they come
  from the game's data. Tried for real on 2026-12-28 with the maintainer's leave: Janna refunded on XLR8 (675 Blue Essence back, refunds 3 to 2). An item the store takes back a little later ("cap.catalog") wasn't tried.
  What was just bought is refused at first and refundable a few minutes later: the window says "not yet" and looks again every 30 s.
  Real cart run on 2026-12-29 (Kas Adam: Amumu, Sona, Morgana, 1125 Blue Essence): all bought in 11 s, about 6 of them one
  needless rest after a wallet answer that took 1.5 s; the rest now follows how late the answer was. Not run for real since.
  All three given back on 2026-12-30: 1452 Blue Essence again, no refund right used (3 left).
- **Friend hover card** lists every member of a party over several lines, with names kept whole (seen with ten made-up names).
- **Start cover redrawn** (`showCover` in the plugin): a crystal of six faces lighting in turn, a gold hexagon with light along it, two leaning comet rings and dust, in place of the turning dashes and sparks. Only transforms and
  opacity move, as before. Its line of text now goes as the opening starts (it stayed until the end). Tried in the browser with a stand-in page; **not seen on a real client start yet** (from the next start of the dev app and the client).
- **Play and Lobby reviewed** (second page): a ranked lobby asks for positions only (the client uses Swiftplay's code everywhere); Tutorial has its own name and text; the party card counts ("1/18") past 8 places;
  Summoner's Rift's five queues fit without scrolling (one fact a line, the level is told by the lock); the invite panel opens on Suggested while nobody is invited; Saved lobbies and Advanced are rows on the page, as Join Custom,
  and Advanced leaves out TFT and Classic queues; spectator options in the client's words. **Not looked at:** a party with others in it, the lobby while searching, a saved lobby with bots or friends.
- **Champion select reviewed** (joint review of 0.4.0, first page): the samples fill the assistant's suggestions and their Select stays in the sample
  (`sampleCalls` in `usePickAdvice`); the assistant's automation page follows the panel's order and hides what the mode lacks (`DraftHas`); suggestions use the whole
  width without highlights; after your pick the assistant opens on Items instead of Suggestions. Auto-pick takes only offered champions where the mode offers a few
  (`allowSubsetChampionPicks`). **Not tried for real:** that last one, swaps, team chat, the leave question.
- **Clean-up:** the repeated greys, win and loss colours have their names (`grey-1..4`, `win`, `loss`), 773 places, same colours but `#5c5b57`, now `grey-2`. The four largest files are split, nothing inside changed: `lib/external/`,
  `features/lookup/widgets/` and `page/`, `features/client-tools/play/`. The old files pass on what moved. Text sizes were left: renaming them changes nothing to see, rounding the odd ones could cut texts off.

### 0.3.4 (published 2026-12-27)
- The maintainer saw Rose's chosen skin in a custom game with this version; the blinking was not looked at in a real game before publishing.
- **The blinking part of the screen** went on in the installed 0.3.3 (honor card 1, from x=497 to its edge, down to y=437, though a canvas draws it now). The holes of 2026-12-25, this one and the friend list's fit **one rectangle on the screen**
  (lower left corner 497, 437 at 1600x900, reaching right and up), and nothing of Hexcore stands there: it must come from the client's page under it. Suspected: one of its films, which the browser hands to the graphics card as a layer of its own
  and leaves its place out of what it draws anew. The plugin now marks what lies under a whole, solid Hexcore (`restClient`, `data-hexcore-under`: `visibility: hidden`) and takes the mark off at once when Hexcore steps aside.
  **Not proven:** a film under Hexcore brought nothing on in Chromium 108. The plugin's part was played through there with a stand-in client (coming in, hiding, coming back, leaving). To watch in the client: Hexcore's way in and out, skins chosen
  through the client's own list, and Rose's windows. If it still blinks, film it and record a trace (`HANDOFF`, 0.3.3).
- **Friend menu, "Move to folder"** (the client's "Move"): `MoveItem` in `FriendMenu.tsx`, the client's own request (the friend with another `groupId`). Not listed with one folder only. Not tried with a real friend.

- **A request to a friend who changed their name didn't arrive** (maintainer, the client open meanwhile; taken for a friend request: the log has one at 07:47:36 UTC, answered 204, and no invite). The client keeps old names while it stays open (one of
  12 friends had one), and the player menu sent requests by name. `lib/friendRequest.ts` sends them by puuid, looks typed names up first, and looks for the request in the client's list afterwards. Game invites go by summoner id and didn't change.

- **"View Profile" on the player card** comes as in the client (`.social-identity-transition-container`): from the left over name and status while the pointer is on the icon, 225 ms; honor and bell fade away. `SLIDE` in `TopNav.tsx`
  moves it by `left` on a layer kept all along: with a transform the letters jumped as it ended (filmed: 0.6 px, none now).
- **Friend requests without an icon** (-1 from the client): `useRequestPlayers` reads it from the player's record. Requests have the player menu on right-click too (`ActionsAt.request`).
- **Friend requests as in the client** (pictures from the maintainer): `shell/FriendRequests.tsx`, a line under the social column's header while some wait, and its window; `useRequestAnswers` serves the Add Friend window too.
- The new plugin runs in the maintainer's client since 2026-12-27 12:14:59 UTC (its build matched): the blinking is only being watched from there on.
- **Add Friend as in the client** (maintainer's pictures, 600x522): three columns of `shell/PlayerCell.tsx` with the hover card, both tabs; received requests show there only over the draft. `DialogEnd` (OK on the edge, round X on the corner) ends this window and the requests one.
- **Background picker's pictures**: `loading=lazy` inside a scroll box waits until a tile is on screen, so `BackgroundTile` asks two screens ahead (`GameImage` `eager`) once the visible ones had 0.9 s. They come from the client's own files (`/client/<path>` in `bridge.rs`; 100 tiles took the client 73 ms), CommunityDragon's when it is closed. The picker's first screen: 0.2 s, against 0.5 to over 2 s from the internet. Ask with `Accept: */*`: `image/*` gets a 406.
- **Game pictures from the client**: `GameImage` (and `ClientImg` for a plain img) asks the client's copy first (`clientCopyUrl` in `assets.ts`) while it is connected, then the picture's own address. Left out at the maintainer's word: splashes. Not done: the JSON lists (only in the client's language), backgrounds set in CSS. The client hasn't the `/fe/lol-…` interface art (404).
- **Tried on the maintainer's account 2026-12-27** (own window, dev): loot, collection, background picker, Add Friend, requests, and a practice champion select with runes, spells and automation: pictures all there.
- **Hexcore's plugin was gone from Rose's Pengu since 15:21 local that day** (most likely detached by hand to show the client's own windows), attached again at 14:44 UTC with the new plugin. Filmed there: closing Hexcore (1.5 s of hexagons, the client's own screen ready under it, never black) and starting it again (back inside about 3 s after its effect began, before that some 4 s of plain blue where its window stands, dev app). The blinking counts from then on; it and Rose's skins need a real game.
- **Seen once:** the player card said "The client is closed" while connected, gone after F5; every request had answered, it followed hot reloads with the window minimised, and eight ways of flipping the connection didn't bring it back.
- **The dev app started from an agent's shell writes to a private AppData** (found 2026-12-27): `pnpm tauri dev` run by Claude put the plugin into a private copy of Rose's folder, the real one kept that of 2026-12-25. So the plugin's change for the blinking
  most likely never ran in the maintainer's client, and "os error 4395" on Detach most likely came from there too. Start the dev app from a real terminal (the app's Terminal panel) whenever the plugin or Rose's folder matters; `BUILD` in the log tells.
- **A renewed plugin reaches a client that is already open:** the plugin's file was renewed at Hexcore's start, but the client ran the old one on until its window started again. Each plugin carries its build now (`BUILD`, a hash of its text written in by `pengu.rs`)
  and tells it with `bridge-ready`; another one than this Hexcore's sets `bridge_plugin_old`, and `followClientPengu` restarts the client's window once, not in a game (`enterClient`). Plugins up to 0.3.3 tell none, so they count as old.

### 0.3.3 (published 2026-12-27)
- **Honor cards flicker** (maintainer, 0.3.2 in the client at 1600x900): card 1 lacked its picture from x=497 to its edge, down to y=436, coming and going on every frame. Background, veil and frame stayed: only the
  picture was missing, and the hole's edges match nothing of the card (x=497 and y=436 were edges of the holes of 2026-12-25 too). So the hover zoom's tiles weren't it, or not all. The cards draw their picture on a
  canvas now (`components/WholePicture.tsx`): one surface, no tiles, decoded before it is drawn. The maintainer played a game with it and saw no flicker (2026-12-27); the chat box's hole (a plain background) can't come from a picture.
- **Queries that never ended:** `useLcuQuery` went on asking every 5 s after its component was gone when a retry was under way then (eog-stats-block, hundreds of 404s through the next game). Leaving ends it now.
- How to look for the honor flicker: a screenshot over the debugging port draws the scene anew and never shows it. Film what the window really presents (`PrintWindow` with flag 3, also covered or off screen, about 80 frames a second) and compare
  frames inside the cards. In Chromium 108 with a window of the client's size it didn't happen, with the old pictures either: it needs the client itself.

- **Background smoke** moves 40% faster (`t` in `smoke.ts`), by eye: not measured against the client's video.
- **Mastery level-up video "a bit laggy"** (maintainer, first real one, 2026-12-27 03:23:36 UTC, theme silver): cause not found, nothing changed. The theme's filter isn't on it (`champion-mastery/` keeps its colours; the
  sparks of the opening banners have it). In Chromium 108 with the dev UI every frame came (270 of 270), with an empty cache, with the client's three videos underneath and with 150 pictures downloading. The client's own copy
  under Hexcore lost none either. Next: play the Debug window's sample in the client itself and count frames over the debugging port. Seen on the way: the client's own celebration stayed open under Hexcore, its background video still running.
  With Rose's Pengu loaded there is no debugging port: a temporary module imported by `CelebrationOverlay.tsx` can count the frames itself and write them with `logInfo` (hot reload brings it into the client). Measured so 2026-12-27 04:47:55 UTC, sample in an idle client: 249 frames in 8.2 s, none dropped, one late by two frames (87 ms, during a 66 ms task of the page).
  So it isn't the client as such; still open: the moment after a real game (the post-game page is drawn under it then). The film itself has 30 frames a second.
- **After a dodge that closes the client it stays closed** (the maintainer's wish, 2026-12-27): Hexcore's own window comes back with the sign-in screen, as whenever the client closes (`bridge.rs`). It was reopened through
  the Riot Client before, which quits together with the client and stood at its own sign-in page. `league_relaunch_after_quit` is gone. Not tried in a real queue yet.

- **Match History without a scrollbar** (maintainer, 2026-12-27): the client listed only the 5 games since that morning for the player signed in, for every range asked; another player's list had more. `lib/recentGames.ts`
  finds the missing ones with SGP and reads each from the client (`/lol-match-history/v1/games/{id}`). `useMyPlay` and `autoBackground` still read the short list.
- **Live game panel: both ranks** (the maintainer's wish): `ranks` beside `rank` (`rank` is still the one that counts in the queue and makes the team's average). The cards are 294 px high, two rows of them fill the 600 px box.
- **Honor's Continue button** is the plain ring (`RoundButton plain`); the match list's replay button keeps the client's frame with points.
- **Rose's party mode** (the maintainer's request with pictures of Rose's own window, 2026-12-27): button before "Add friend" while Hexcore is connected to Rose, window in `shell/PartyMode.tsx`, state and requests in `lib/roseParty.ts`
  (messages read from Rose's plugin `ROSE-PartyMode`, Rose's answers put in our words by `ANSWERS`). `rose.rs` only passes the `party-*` messages on. Choosing skins wasn't touched. Not tried with a friend yet.
- **The parrot never answered** (maintainer, tried with a friend): the log of that try is gone. `isTheirs` wanted the sender's id to be the friend's to the letter, while the client signs some lines without the server; the mark
  `isHistorical` dropped a line whatever its time, too. Now `isFrom` and `isOld` in `lib/trolls.ts`, with tests; every look at new messages logs `trolls: … new, … the friend's, … from now`. The same ear hears "dur", for all pranks.
- **Automation in the draft** (the maintainer's wish): `champselect/QuickAutomation.tsx`, a button over the corner with a small window; the whole panel stays in the draft assistant. `listInUse`/`putInList` (`lib/automationRules.ts`) work on the
  list that counts on your lane. Unlike the panel, turning auto-ban or auto-pick on there keeps its list.
- **Second positions** are hidden by the client's rule (`hidesSecond`, from `shouldHideSecondaryPosition`): full team, Fill, or a priority position where one is asked for.
- **A role swap request not seen by a friend** (heard from the maintainer, not sure; the friend's version unknown): no certain cause. The client's screen takes `ongoing-*-swap` from the event itself, ours asked again after it; now
  `useOngoing` takes the event, and an open request goes before an ended one that wasn't cleared (`currentSwap`). Logged as `swaps: …`. Never seen with a real request.
- **The parrot** answers now (tried by the maintainer with a friend). Rose's party mode will be tried after the release.
- **A penalty's window** (picture of the client's from the maintainer): `PenaltyDialog.tsx` opens once for each new penalty of the search state (`newPenalty`), for everyone in the party; `QueueHeld` keeps the corner notice away.
- **"os error 4395" on Detach** (07:56 UTC, with Rose's Pengu hooked in): the hook was taken away, then `remove_dir_all` of our plugin in Rose's folder failed (it opens the files in a way that refuses reparse points), so the command ended with an error
  half done. Not brought on in a test folder. Now `remove_plugin` deletes file by file, and what can't be deleted is only logged. Detaching wasn't tried again yet.
- **The friend list flickers in the middle** (maintainer, 2026-12-27 about 05:02 UTC, in a game, pointer over the live game panel, 1600x900, silver): **seen in a film of the client's window** (`PrintWindow`, 256 frames in 4 s). What
  changed lay within x=1331 to 1477, y=351 to 437 (window pixels; the first offline rows, the second cut through), 49 times. Its lower edge is the honor cards' one (436), on another layer: probably one fault of a place on the
  screen, not of a picture, so the honor cards' canvas may only hide it. Gone when filmed again (3 s and 45 s, pointer moving). The frames themselves weren't kept: next time save those before and after each change.
  Not brought on in Chromium 108 with the sample panel, 8 friends and a moving pointer (2005 frames in 32 s: only the rows' own hover). The maintainer: it came for a moment and went.

### 0.3.2 (published 2026-12-26)
- The installed 0.3.1 was restarted without the graphics card on 2026-12-26 13:29 UTC (`Hexcore.log`). No error stands before it, so it was the tray's switch, not the watchdog: ask what was seen.
- **Runes replaced in the last seconds: it is the client.** Log of the maintainer's custom game (2026-12-26 13:40:42 UTC, some 6 s before the end): Hexcore's temporary page became "Zed - İlk Vuruş", the client's own
  pick, without a request of ours. `writeRunes` now uses a real page named Hexcore when a slot is free (it takes one slot, and is written over from then on), a temporary one only without. That one is put back
  (`takenByClient`, `keepRunes` in the engine, three times at most, only while Hexcore covers the client). An edited temporary page is saved on Hexcore's page too. The putting back was not seen for real.
- **"Chosen by hand" reaches auto runes:** it was a variable of the UI inside the client, while they run in Hexcore's own window; it is in the saved state now (`markRunesByHand`, `runesByHand`), set before the write.
  In champion select the log has a `runes:` line for every change of the page.
- **Bench dance** goes with any team (the maintainer's wish), and takes turns with your own card when the bench has only one (it stood still after one swap: log of a custom Mayhem); messages and invites still go to one friend, with their limits and "stop".
- **Live game panel:** who hides their information is in neither list; `missingFrom` fills the row in your own game too, not in custom ones.
- **Bench cards:** the client's 3 s after each swap are its screen's own; the server takes the next at once (log, custom Mayhem), so ours has none: ten swaps in 3 s, all taken (custom Mayhem, 14:05 UTC). Own cards while the team still picks: retried every 0.4 s, and the last known
  list of them counts while the client's is missing. The maintainer said no card could be had: only a custom game without teammates was in the log, so BAN_PICK with a team is still to be seen (`Bench` lines).
- **Modes without runes** (`modeHasRunes`) show none anywhere: `SpellsRunes runes={false}` puts the spells one above the other.
- **Rune editor:** three keystones stand in the columns of the runes below (`keyX`); the places of four were used for them.
- **Sign-in videos' volume** follows the ear (`lib/loudness.ts`): the slider squared, 0.6 at most. YouTube's player takes whole numbers only, so its quietest is 1 of 100. Not yet judged by ear.
- **Champion grid's sort** is kept (`stores/gridSort.ts`); it went back to Hexcore's picks whenever the grid was drawn again.
- **LP under a penalty** (maintainer: a win that brought nothing still shows LP won): the rank chart gave its own guess (win = about +20) as the match's LP; `deltaLp` is set only where U.GG knows it now.
  The match list shows U.GG's number as it is. The example given (a Solo/Duo win of 2026-12-26 03:57 UTC, +30 and promoted) holds: OP.GG had Gold II 27 LP before the last three wins, the client says Gold I 17 LP after them, so 3 x 30. Nothing changed there.
- **Invites** slide open in the client's 250 ms (it was 100, not to be seen) and `.invite-light` passes over a new one. Seen in Chrome with made-up invites.
- **Invites:** one that can't be accepted says why (`restrictions` of the invitation; field name from the client's API, not seen with a real one).

### 0.3.1 (published 2026-12-26; reports from the maintainer and friends)
- **Automatic runes wrote over runes made by hand:** an edit of Hexcore's own page wasn't noticed, and the check came before OP.GG's answer, not after. `chosenByHand` in `lib/runes.ts`, asked
  again right before writing. The rune window and page list are no longer locked while automatic runes are on. Tests only; not tried in a real draft.
- Lobby banners: someone invited gets no empty banner (the client's code means to draw one, but its
  placeholders have no index, so it never does); empty banners only while searching. A member who joins,
  or a party just opened, gets the client's arrival (`useArrival` in `PlayScreen.tsx`): light, then the
  rank's wings unfold (`src/components/WingsUnfold.tsx`, the client's Lottie films from CommunityDragon,
  played by `lottie-web`'s light build, loaded only then). Not on coming back to the page. No sound from
  us: the client's own lobby lies under Hexcore and should play its own. Seen in Chrome with made-up players, not yet in the client.
- **Your turn** went unnoticed: `TurnLight` in `ChampSelectScreen.tsx`, a notice on other pages (`hooks/useTurnNotice.ts`). The sound is the client's own.
- **A full cart** pushed the Buy button off the screen: every `ConfirmDialog` scrolls its text now, the cart's is a list.
- **The cart wore the client out** (0.4 s between purchases, then ten big lists asked for at once): `buyAll` goes at the client's pace (`lib/purchasePace.ts`: 1.5 s, and longer while the
  wallet isn't answered quickly), can be stopped, keeps what wasn't bought, and after no answer looks at the wallet instead of sending again. Only the changed lists are read again, one after
  another. Champions unlocked together (Essence page) use the same pace. Tests only: no real purchase was made. The Rust side still gives up on an answer after 10 s.
- **Trolls:** new `backwards` and `countdown`; "Prank" in the friend menu opens the section with the friend chosen. `Hands.where` (over when offline; a friend in a game can be pranked, the maintainer wants it so) and `Hands.settled`
  (invite rain waits for the client) are asked by the scripts; the parrot reads the chat when an event came, or every 5 s. The numbers are unchanged; the day's lock after "stop" is gone. Made-up client and practice only, no friend was written to.
- **Your own profile loaded from the start:** `useNav().view` belongs to the open page, but pages kept behind it (PageCache) read it too, so the hidden profile followed the player of whatever
  page was open. Pages read it with `usePageView`/`useNavState` now, frozen while hidden; never `useNav((s) => s.view…)` in a page. `useLcuQuery` no longer gives the last path's answer while a new path's is on its way (match history, ladders, mastery, chat reports… showed another's for a moment).
- **Live game panel:** the last games never came in a game (the client's match history doesn't answer ten players within 10 s). They come from SGP now (`lib/liveHistory.ts`: rows only, pages of
  50, two players at a time, kept 10 minutes), counted by the choice in `features/livegame/liveScope.tsx` (all modes / this one, 30 days / season). OP.GG's season summary has ranked games only: no
  use for "all modes". On another server only OP.GG's numbers of this mode are known. The client gives other players' losses as 0: `withGames` takes won and lost from OP.GG. Kept in IndexedDB (`lib/liveHistoryStore.ts`, 300 players; a season Profile Analysis kept is used too): next time only the new games are asked for. SGP pages are asked for gzipped
  and unpacked in `sgp_match_history` (`flate2`); the log says how much was sent.
- **Rose closing threw Hexcore out:** Rose removes the client's Pengu hook a second after it closes (log of 2026-12-25). `followClientPengu` hooks Hexcore's own back in (`comeBackAfterRose`,
  Windows asks), not in a game; only when Rose was there within 30 s. Not tried with Rose yet.
- **LP per ranked match** in the match list: `lpByGame` (externalProfile.ts) from U.GG's timeline, real numbers only. Build & runes: each team in its own row.
- **End-of-game screen sometimes missing:** the stats block was asked for once as `EndOfGame` began (404 seen on 2026-12-26 06:14) and its event listened to only from then. `BlockFeed` asks until
  it is there, from `WaitingForStats` on. Not seen after a real game yet; if it still stays away, look for `eog-stats-block` in that log.
- **Swaps:** `otherSummonerIndex` is the place in the team, not the cell (`swapPartner`): on the red side the request always opened at the first row. All lobbies (14) and champion selects (18) were gone
  through with made-up sessions on 2026-12-26: every chat line has a sender, no crash.
- **A left champion select went on ticking** (log of 2026-12-26 07:42 to 07:47, the Mayhem sample): its closing fade never ended, so it stayed mounted unseen. `ScreenPresence` (components/motion.tsx)
  takes the covering screens down after 0.9 s anyway; use it for new ones. Why that fade stalled in the client isn't known.
- **Play/Party button waiting:** the lobby opened late while Profile Analysis was loading (the page's work and the button's canvas share one thread) or the client answered slowly (the page gate). `PlayHex.tsx` draws at the videos' 30 fps, `LOBBY_LIMIT` in `PageCache.tsx` is 300 ms. A lookup left behind is not redrawn (`WhileShown`).
- **"This season" in January:** it was counted from 1 January everywhere, so it would have been empty until the new season began. `lib/season.ts` keeps last year's until the end the client tells (6 January 2027), else until 8 January. The ids OP.GG gives the 2027 season (`externalProfile.ts`, `S2026` is 33) are to be added once it runs.
- **Loot, picking several** (asked for again): Ctrl/Shift + click and "Select all" beside each kind open Multi-Disenchant with only what was picked; its bolt still opens it with the proposal. What the client's
  mass call doesn't take, or everything while it is switched off, goes through each shard's own recipe (`splitMass`). Not tried on a real account.
- **Masks written inline** need `WebkitMaskImage` too (Chromium 108): four had only the plain one.
- **Bravery** (champion id -3, `BRAVERY_ID` in `champSelectLogic.ts`; the client has its tile in Arena's grid): it was missing there, and a chosen one counted as nothing chosen. It stays -3 until the loading screen. Not seen in a real Arena.
- **The bridge's queue** (`bridge.rs`) held 64 messages and dropped the rest without a word, answers to Hexcore's UI inside the client included; it holds 8192 now, and an answer goes only to the frame it names, no longer to the client's own page.
- **Profile parts loading again:** `usePlayer` (ProfileOverview) waits for all its answers, 0.7 s at most; the banner's picture, in the shell's slot, no longer unrolls on every return; what a page draws there waits for the page (`PageShownContext`).
- **Chat:** as the client does, closing the window DELETEs `/lol-chat/v1/conversations/active` (else that friend's later messages count as read) and a chat's X DELETEs the conversation.
- **Automation:** a ban or pick with nothing to choose is no longer put aside for the whole turn; `pickable-champion-ids` not answering, or `[-1]`, isn't "none".
- **Seasons with a gap:** one failed first page made the client's short list count as the whole season, kept so. `clientComplete` (matchStore, version 2: every kept season is read anew once) tells it from OP.GG's and U.GG's word.
- **Outside profiles (OP.GG, U.GG):** `opggPlayer` refuses a search result that is somebody else; U.GG's
  last-season ranks are no fallback for today's; a match without the player in it is skipped;
  `yearOfSeason` keeps January in the old season; season summaries live 5 minutes and Refresh skips them.
- **Smaller ones:** honor vote sent once when time is up, the Scenario comparison uses each side's own
  mode, a Discord app that couldn't be read is asked for again.
- **Searching:** every search box folds text with `fold` (`lib/searchText.ts`); Turkish lowercase alone turns "Irelia" into "ırelia". A test refuses `toLocaleLowerCase(...).includes(`.
- **Patch notes:** `changeTag` reads "YENİ"/"KALDIRILDI" too; the kept cards are version v5, so old patches are downloaded once more.
- **Champion Info, Accounts:** a card's content is tied to its champion, chromas close on the next one; hidden account info covers the refresh list. Left as it is: Stop during "Refresh all content" doesn't sign back in to the account it began on.
- **Store:** a search asked for from elsewhere (`storeSearch`) is taken over by the mounted page and then cleared; the cart belongs to one account (`ownedBy`); a purchase without an answer is found by its key, not its name.
- **Removed items:** `NoFile` tells "Data Dragon has none" from "didn't come"; only a whole list is kept (`removed3`).
- **Home page buttons:** `actionOf` knows the client's own action names (`lc_loot` with `moon-skin` = The Sanctum, `lc_open_your_shop`, `open_campaign`…); only Clash and TFT are left out.
- **A passing error:** `useLcuQuery` keeps its data then, so a page shows the error only when it has no data (`if (error && !data)`).
- **After `await refetch()` the screen isn't drawn again yet:** what runs right after a save still sees the old data (item set duplicate copied the unsaved-from version); read it from the client's answer instead.
- **Bench cards in Mayhem:** others' cards open at FINALIZATION (client's `waitingOnFinalizationPhase`). A swap asked for before seems to be answered without an error and without the card (installed app's
  log, 2026-12-25 19:08); `benchQueue.ts` shows a countdown on closed cards, asks for a clicked one the moment the phase changes, and counts it as taken only when it is yours. Not seen in a real game yet.
- **The queue's time** started over after a match that wasn't accepted; it is read during the ready check too. Whether the client's own count goes on then is not seen yet.
- **Spectate** in the friend menu sent too little (no `spectatorKey`, queue or permission): `lib/spectate.ts` has the client's rules and request. Worked in a real ARAM: Mayhem (2026-12-26); its champion select couldn't be left, as `dodge.ts`
  sent the player's quit call: a spectator's is `/lol-lobby/v1/lobby/custom/cancel-champ-select` (from the client's quit button), not tried yet.
- The debugging port of the maintainer's client is open for the recording below: remove `config` from `%LOCALAPPDATA%/Hexcore/data/pengu` when done.
- **Undrawn parts inside the client: one cause removed, the trigger still unknown.** Two pictures at 1600x900, silver theme: the lobby chat box (open) ends at x=415 of 445, though its frame
  and emoji button go on; honor cards 2 to 4 lack the splash from y=364 to 436 (it goes on below) and card 1, under the pointer, from x=497. `debug.log` had no "tile memory" line either
  time, so the explanation under 0.1.1 doesn't hold for these and `drawGuard.ts` never ran.
  - Looked into with the client's browser version (Chromium 108, snapshot Win_x64/1058931) set up as in the client: page zoom 1.25 at device scale 1, Hexcore in a frame of another site.
  - Found: a layer that is only a picture is drawn at the picture's own size, and after the first hover at 2.03 times, split into tiles of 480 rows for good. The split lies at y=364.1 on the
    honor cards: the cut in the picture is the second tile missing. `hover:scale` sits on a box with a colour now, never on the picture (honor cards, two in the Store;
    `noPictureZoom.test.ts`): one tile, hovered or not.
  - Not brought on there, so not proven gone: half a minute each of hovering, voting, opening the chat, players coming and going, the page hidden and shown, simulated memory pressure and a
    crashed graphics process. The chat box has no such split and nothing was changed for it. Next: a recording in the client itself while it shows (Pengu's `RemoteDebuggingPort`, then
    `Tracing` with `disabled-by-default-cc.debug`: `active_tiles` of each layer).
- **Names in ARAM: Mayhem:** the client itself hides those of players you didn't queue with (`nameVisibilityType` HIDDEN; your party is UNHIDDEN), as in Ranked Solo/Duo. They get the client's
  stand-ins now (`lib/playerNames.ts`: Gromp, Krug…, by place in the team), your party "name (stand-in)", in the list and the chat. Hidden names are never looked up.
- **Queue:** the times come from `/lol-matchmaking/v1/search` (`hooks/useQueueSearch.ts`); the lobby's search state never had them, so the estimate was missing.
- **Second position:** the client's screen asks for it while the lobby says it can start (`missingPositions` in `lib/lobbyRules.ts`): Find Match waits, a note says so, the empty pick glows.
- **A refused queue** (`GATEKEEPER_RESTRICTED`, one code for everything) was always called a penalty. `lib/startQueue.ts` asks what is wrong and says that.
- **Invited players** were "Summoner 1": a waiting invitation's summoner id isn't real, `toPuuid` is. A name the client can't give at once is asked for again (`useSummoners`).
- Tried in Chrome with made-up lobbies, the Mayhem sample and unit tests; not yet in the client.

### 0.3.0 (published 2026-12-25; branches `0.3.0` and `main`)
- **No premium and no admin any more** (the maintainer's decision: Hexcore is a wholly free project, everyone can use every feature). Gone:
  `lib/features.ts`, `stores/premium.ts`, `components/Premium.tsx`, the panel's Premium and Admin sections, `premium.rs`, `premium.pub`,
  `scripts/premium-key.mjs` and the `ed25519-dalek` crate. Settings are read directly now; one saved as on while it was closed in 0.2.0 counts again.
  A 0.2.0 install may keep an unused `premium.txt` in its data folder and `hexcore.premium` in its storage; nothing reads them.
- **Trolls are for everyone**: a section of their own in the panel (`panel/TrollsSection.tsx`). Their limits stay as they were.
- **Diagnostics** (connections and log) moved from the Admin section to a tab of the Debug window (`shell/Diagnostics.tsx`). In a release that window
  now needs the code word on the maintainer's computer too; in the dev app its button is always in Settings › Client and data.
- **Live game panel** (`features/livegame/`, logic in `lib/liveGame.ts` with tests, loading in `stores/liveGames.ts`): fills the game screen (`InGameScreen`) while the
  phase is GameStart or InProgress, so it is there on alt-tab (the maintainer's wish); Reconnect and the waiting screens stay as they were. Yours comes from the client
  (`/lol-gameflow/v1/session`: teams, spells, `teamParticipantId` as party; then summoner, ranked stats and 20 games each) and OP.GG (`opgg_live_game`, the v3 API's
  `spectates/{puuid}`); others' come from OP.GG, opened with the button in `ProfileTools`. Asked once per game, no polling. Who isn't in OP.GG's public list hides their
  name: `mergeLive` drops what the client says about them. Looked at with a real OP.GG answer and the sample (Debug › In-game screen). **Not seen with a real own game:**
  the session's fields (written from what is known of the client's API), party numbers, ARAM: Mayhem and Arena.
- **Rose** (github.com/Alban1911/Rose, a separate app the user installs; it changes the game's files, Hexcore changes none). What is sent and risked: `docs/SECURITY.md`.
  - `src-tauri/src/rose.rs`: watches for `Rose.exe`, finds its bridge on ports 50000–50099 and connects; lists of what may go out and come in; starting it and
    installing it from its GitHub releases. `lib/rose.ts` keeps its state. `lib/roseStart.ts` starts it with Hexcore (setting `roseWithHexcore`, off at first), once per run, not in champion select or a game. Rose answers all its clients at once, so an answer is matched by its kind.
  - UI: the panel's Rose section (`panel/RoseSection.tsx`), the rose in the top bar while it runs (`shell/RoseTab.tsx`), the custom mods button in champion
    select (`champselect/RoseMods.tsx`). The fields for map, font and announcer mods were read from a summary of Rose's code, not tried.
  - Skins (the maintainer's work, `ff0769c`): while Rose is connected `Finalization.tsx` lets every skin and chroma be chosen, owned or not, and sends the choice to
    Rose; the plugin also picks it in the client (`selectSkinInClient`). It leans on how Rose 1.6.3 works inside: an update of Rose or the client can break it
    without a word. The notes at the top of `rose.rs` and `RoseSection.tsx` still speak of custom mods only.
  - Rose hooks its own Pengu in as it starts, which threw Hexcore out of the client. `pengu::watch` puts the plugin into the new one and `followClientPengu`
    restarts the client's window if Hexcore isn't back, never during a game. After Rose closed, the hook was once found gone: then attach again in Settings.
- **Profile › Overview** has a button under the name that opens the player in Profile Analysis (`openInAnalysis` in `lib/links.ts`, also in the friend list's right-click menu); the token slots stand 26px lower than the client's for it.
- **Sign out** beside Quit (`QuitDialog.tsx`, `accounts_sign_out` in `accounts.rs`): League quits through its own API, the Riot Client signs out and closes, and
  Hexcore's window comes back with the sign-in screen. An account saved with only its session (no password) has the session dropped here, not ended at Riot, so the saved
  copy keeps working. Refused in champion select and games. Tried by the maintainer; not with an account saved by its session alone.
- **The Hexcore Panel is called Hexcore Settings** ("Hexcore Ayarları") in the UI since 2026-12-25; the code keeps `panel`, older notes here and in the changelog the old name.
- **View Abilities** (`champselect/AbilityPreviews.tsx`): sizes and behaviour from the client's own script (16.24); films from `lol.dyn.riotcdn.net`. The client's
  A key for it was left out (F5 is the only shortcut).
- **Choosing a skin without Rose** (`liveCalls.skin` in `champselect/model.ts`): one call, its answer is enough. Reading the session back reported a failure when
  another skin was chosen quickly after it; tested in `champSelectSkin.test.ts`.
- **Sign-in videos** follow `loginVideo` (the gear's "Play the videos", on at first), no longer `backgroundVideo`, which is the pages' background alone.
- **Honor cards** (`centeredSplashUrl` in `lib/assets.ts`): the maintainer saw champions cut in half. The card drew whatever splash path the client named; the whole (uncentered)
  splashes look just like that in it, the centred ones never do, so the centred one of the same skin is now always taken. Not reproduced with a real ballot: ask if it is gone.

### 0.2.0 (2026-12-21 to 2026-12-24, published)
- **Runes without a free slot** (`writeRunes` in `lib/runes.ts`): like the client's recommender, a `POST /lol-perks/v1/pages`
  with `isTemporary: true`, then `PUT currentpage`. A kept "Hexcore" page is written over instead. Read from the client's own
  script (16.24) and tested with a made-up client; **not yet seen with the real client**.
- `myChampion()` (`champSelectLogic.ts`) follows trades and bench swaps for automatic runes and item sets.
- Loot asks before a single disenchant; skins sorted by tier have headings; Settings were rebuilt after the client's (see Settings below).
- **Champion select's hover, focus and click details** (`features/champselect/`), after the client's script and the maintainer's
  screenshots: `RuneWindow.tsx` (recommendations and the Collection's `RuneEditor`, `inWindow`), `SpellPicker.tsx`, `ChampionCard.tsx`,
  `gridChampions.ts` (favorites, free rotation), `gridKeys.ts`, `ChromaPicker.tsx`, `Cosmetics.tsx` (ward skin, emotes), `reports.ts`,
  `Disconnected.tsx`, `SmiteNote.tsx`, `banConflict()`; `components/ContextMenu.tsx` is shared. Tried in the sample draft only.
  **To try with the real client:** favorites saving (support lane included), chroma and ward skin changes, emotes, recommended spells,
  the Smite note, the lost connection note. Never send a real report as a test.
- **Nothing settles after its animation** (CLAUDE.md, 15): `Pop`, `Modal`, `FadeSwitch`, `Reveal` and the hand-made menus fade in where they
  stand; `useWholePixels` keeps floating boxes on the pixel grid. `scripts/check-settle.mjs` films the menus of the sample draft and
  Settings in a hidden Chrome (`SCALES=1` for one window size, menu names as arguments). `MorphDialog` and `Drawer` still move and weren't measured.
- **Automation** (now a section of the Hexcore Panel) replaces the old Champion Select tab. Play has no sub-tabs: every lobby view fills the page, and
  page `champselect` is empty under `ChampSelectOverlay`, which goes to `lobby` when the draft ends. `AutomationPage` in
  `client-tools/AutomationPanel.tsx`. The old draft preparation, live list, loadout and rune edit dialog are deleted.
- **Rose** (skin changer; since 0.3.0 Hexcore works with it, see above) was read and left out of 0.2.0: it writes unowned skins into the game's archives and forges their checksums,
  which defeats the game's integrity check. The rule then was not to port, bundle or start it; now Hexcore starts and installs it, but still ports and bundles none of it.
- **Lobby** (18 items after the client's script): texts and rules in `lib/lobbyRules.ts` (tested), pieces in `client-tools/lobbyParts.tsx` (member menu
  and card, notes row, mode rewards, eligibility), `client-tools/JoinCustom.tsx`, `shell/LobbyNotices.tsx`. Seen with the real client's data: game select,
  open custom games, team switch, bots, priority lanes, Swiftplay picker. Seen with samples only: penalties, party warnings, locked modes, notices, leaving a party.
  **To try with real players:** joining a custom game (password, spectator, tournament code), inviting by Riot ID, the member menu's actions.
- **LCU events must be asked for** (`subscribe`): Rust passes on only the listed prefixes. `useLcuQuery` now asks for its own `refetchOn`; a hand-made
  `addListener` still has to call `subscribe` itself. Reading some paths sends an event
  on them (`/lol-yourshop/v1/status`): `useLcuQuery` passes over that echo (`lib/echoGuard.ts`), a hand-made listener must check for it.
- **Copies of champions** (ids 60000+) are filtered with `isRealChampionId`; the Swiftplay picker and `draftMeta.ts` had missed it.
- **Opening**: the stone's gold setting no longer stays behind as an empty ring (`coreScene.ts`); `scripts/opening-sounds.mjs` remade the five sounds,
  softer and with a quiet lightning. Not listened to yet by anyone but the meters.

#### Trolls (2026-12-23)

- Pranks on friends (only for the admin in 0.2.0): `lib/trolls.ts` (scripts over `Hands`, limits, tested on a made-up client), `stores/trolls.ts` (runs one at
  a time in the UI it was started in; practice sends nothing), `features/panel/TrollsSection.tsx`, `champselect/DraftTrolls.tsx`, `shell/TrollCard.tsx` (Stop, Escape).
- The limits are the agreement with the maintainer: one friend, at most 50 messages or 30 invites (20 and 10 to begin with; raised 2026-12-28), over when the player stops it or the friend goes offline (what the friend writes no longer ends it: the maintainer took the stop words out on 2026-12-28 and confirmed it on 2026-12-30; the tests follow; 0.3.0 also locked every prank on them for that day; the maintainer had it taken out for now in 0.3.1: it looked like a fault),
  bench dance only with a team of friends. No mass messages to the friends list.
- The player sets their own limits (`TUNING`, `tuned` in `lib/trolls.ts`; at least 0.25 s between messages, 0.5 s between invites, whose lobby takes about 1.1 s more); never past `LIMITS`, checked again in the scripts, tested.
- Seen in practice and in the sample drafts. **Not tried on real people** (never do it as a test): sending, invites, the bench with the real server.

#### The bridge (2026-12-24)

- **The bridge's door** (`origin_allowed` in `bridge.rs`): the whole address of a page is compared. Before, any page on this computer
  (`http://localhost:3000`) could call Hexcore's commands. Allowed: the client's page, `http://127.0.0.1:47311` and, in development only,
  `http://localhost:1420`. Tried against the running app, and with the client: the plugin and the UI in its frame still connect.

#### Hexcore Panel (2026-12-23)

- **Panel** (`features/panel/`, page `panel`, replaces pages `automation` and `discord`): Overview, Look, Automation, Champion select,
  Social, Accounts and Backup (`nav.ts`; Trolls since 0.3.0). Redesigned 2026-12-24: it opens on Overview (what is on,
  eight quick switches, themes), each menu entry says how it stands, Automation runs down in the order things happen (`Step`). Its look
  comes from `panel/ui.tsx` (Group, Card, Option, Line, Way, Choice): new settings there use these, not `Panel` in `Panel`. Settings › Hexcore keeps General and Client and data; its search
  also finds the panel's settings (`PLACES` in `settingsIndex.ts`). Settings' About pages are gone, at the maintainer's wish.
- **Themes**: `lib/themes.ts` moves the CSS variables to the theme's hue at the same visible brightness. The client's interface pictures (frames,
  buttons, icons) follow through one SVG filter (`lib/themeArt.ts`, 2026-12-24): gold becomes the accent, blue-green the second colour, greys, reds and
  greens stay. It finds them by address (`rcp-fe-lol-…`); `OWN_COLOURS` there lists what keeps its gold (RP, ranks, mastery, honor, rarities, artwork).
  Looked over in five themes in Chrome; in the client's own browser the start page was seen in Silver.
- **Automation profiles / lane lists**: pure rules in `lib/automationRules.ts`; the engine reads its lists through
  `forLane`. `usePersonalEngine` (app only) switches profiles by mode, then account, then the one chosen by hand.
- **App to client**: what the engine changes in a saved store by itself must be followed by `shareStore(key)` (`lib/clientBridge.ts`), or the
  UI inside the client keeps the old one and writes it back.
- **Own opening**: `shell/splash/OpeningVideo.tsx`; one that can't start within 2.5 s gives way to Hexcore's opening.
- Seen with the real client: themes, profile switch by lobby, comparison, week, whole-profile layout and back.
- Tried for real on 2026-12-24 (XLR8 to Hiraeth, inside the client): theme and automation profile change with the account, a backup is saved and
  restored through the file window, the own opening plays, skips with a click and gives way to the UI. **Not seen:** lane lists in a real draft.

#### The client's own backgrounds, off everywhere (2026-12-24)

- With "The client's own backgrounds" off, champion select (champion splash and the dimmed lane map; the opening with the lanes still plays), the end of
  game's Progression, honor voting, celebrations, The Sanctum's results, the party and invite panels and Objectives' side show Hexcore's background or a
  plain one too, and so do the LoL tab's event pages (`HomeBackdrop`; the eye button still opens a skin's splash). All go through `ClientBackground` / `useClientBackgrounds`. Kept on purpose: the skin you are choosing, banners, the ready check's dial.

#### Champion select: runes for the draft, chromas, grid (2026-12-24)

- **Runes for the draft** (`lib/runeScenarios.ts`, pure, tested; fetched in `lib/runes.ts`): up to three OP.GG pages, "Meta", "Against X" (or "If you face
  X", the matchup that usually goes worst, while yours isn't known; window only) and "For both teams". The last one weighs the pages really played by
  tanks, soft targets, burst, poke and crowd control, then changes single runes for a neighbour of the same row (`RULES`) and says why; a changed page
  shows no win rate. Matchup pages need 30 games (OP.GG gives "100% of 1 game" for rare pairings). Same runes twice = one card with both names.
- Auto runes take the marked one (teams, else counter, else meta) and follow every champion that shows; nothing is written when the page has them already.
- Tried with OP.GG's real answers in the sample draft. **Not seen:** auto runes following a real draft.
- The rune cards' light covered "The client's picks" and took its clicks; decorations over controls need `pointer-events-none`.
- **Compared with the client's own screens** (2026-12-24, seen side by side with Hexcore's layer hidden, and from its code):
  - Skins: the one in view always stands in the middle (`lib/skinTiles.ts`; not `lib/skinCarousel.ts`, which is the Collection viewer's), dots are buttons.
  - Rune editor: the client's parts (ring, grey runes on their own dark disc at half strength, line, nodes, keystone brackets) in `RuneInventory.tsx`.
  - Sounds: each spell its own (`playSpellSound`), spell box, wards, skins, chromas, runes. **Not heard yet**: check inside the client.
- With "Set the best runes by itself" on, runes, cards and the page list are locked until it is turned off (maintainer's wish).
- **Speed** (2026-12-24, measured in the client and with two production builds side by side):
  - Match rows are drawn when they come near (`hooks/useNear.ts`, `MatchRow`): Profile Analysis opens with about 40 % less script and a third of the elements.
  - The draft has one clock (`useDraftClock`); only what shows it redraws (`useClockValue`). Never read it in `ChampSelectScreen` itself.
  - Kept pages no longer redraw on every page change (`PageView` is memoized, `drawPage` never changes), and inside the client the memory limit counts the pages only (`pagesMemoryMb`). Before, the hidden own window alone was over 1 GB, so nothing was ever kept.
  - The own window, hidden while Hexcore shows inside the client, asks WebView2 for its low memory level (`window::save_memory`, back to normal in `tray::show_main_window`). In the dev app its page held 889 MB after a morning's work; freshly started and attached, 149 MB. Not looked at yet: the window coming back after the client closes.
  - Left: slow client answers (Your Shop, Store, Sanctum, Challenges) could show the last one first; the start-up file is 1.8 MB (translations, lobby screens).
- **Enemy picks** (`EnemyCard.tsx`, `lib/enemyIntel.ts`): hover card (tier in the guessed lane, your record, who beats it, your best picks, cooldowns), a click opens the assistant's Matchup page on it. A win rate under 3 games has no colour.
- **Team summaries** (`TeamSummary` in `EnemyCard.tsx`, `standsOut` in `lib/enemyIntel.ts`): under both columns; yours counts what teammates only show, too. The chat keeps its last two lines while put away and opens over yours (`CHAT_LOG` in `BottomBar.tsx`). Seen in the samples and with a made-up live draft, not yet in a real one.
- **Showing a champion outside your turn** (`intending` in `model.ts`): the client's own rule, any time your pick is open and you aren't banning. During the others' bans its small button swaps the bans for the grid. Not yet seen in a real draft.
- **Friends over the draft**: `SocialPanel draft` is its own compact list (search always open, offline friends folded, no folder tools).
- Every page, settings page and most windows were looked over at 1280×720 (2026-12-24) in Chrome, not in the client's browser: that one is Chromium 108 (CLAUDE.md, invariant 16).
- The tools drawer is now the Draft Assistant (`ToolsDrawer.tsx`), a window of the rune window's size with its pages on the left.
- Chroma button and list have the client's ring, double-lined frame and arrow (`ChromaPicker.tsx`, from champ-select's and uikit's CSS).
- Grid: tiles glide between places in sight, others fade in (`useTilesGlide`); invites open in 0.1 s.

#### Objectives, the client's missions window (2026-12-24)

- Missions is no page any more: the bottom bar opens `features/missions/ObjectivesDialog.tsx` (`stores/objectives.ts`), in the client's size
  (959×554) and places: categories with their groups on the left, the head (`ObjectivesHead.tsx`: pass, fame, Hall of Legends, new player), a card per
  mission (`ObjectiveCard.tsx`). Logic with tests: `lib/objectives.ts` (categories, counting, icons, head) and `lib/missions.ts` (state, rewards).
- Categories come from `/lol-objectives/v1/objectives/lol`, each mission's state from `/lol-missions/v1/missions`. A mission is Classic by its
  `display.locations`, not its text (26.24's Weekly Venture is worded "Classic …" but is LoL's). Missions without a place go under "Other missions".
- Written to the client: a reward taken (`PUT …/player/{id}`), new missions seen when the window closes (`PUT …/player`), "Show completed"
  (`LCUPreferences/objectives`, shared with the client). Several reward groups open `RewardChoice`; the client silently takes the first.
- The pass head doesn't open the pass: the plugin can only hide Hexcore, not bring up a page of the client.
- Tried with the real data and made-up missions, every write caught in the page: **claiming, marking as seen and the saved choice were never
  sent to a real account.** Hall of Legends, a new player's head, the error and between-seasons screens were not seen.
- One English text with two translations: `t("Objectives##window")` (`src/i18n/index.ts`).
- Settings › Hexcore › Client and data has one button, Attach or Detach; the switch that only hid the view is gone.

#### Fixes from the maintainer's tests (2026-12-23)

- **Blurred text** in dialogs and menus was real and only inside the client: `useWholePixels` moved them by a fraction with `translate` on a
  `will-change: transform` layer, which the client's older browser resamples. It now uses `left/top` or margins, and the boxes have `will-change: opacity`.
  Measured on the client by filming Settings opening at 1600×900.
- **Backgrounds**: `ClientBackground` (`components/layout/`) wraps the client's own page backgrounds; the setting `clientBackgrounds` is off, so Hexcore's
  stands behind every page. A new page with a client background goes through it. Profile, event, banner and champion pictures aren't backgrounds in this sense.
- **Profile Analysis**: a search shows the new player's name at once (`opening`), an id the client knows under the same name skips the slow search by name,
  and your own profile (`own`) loads when the client reports who is signed in, another account included.

#### Loot (2026-12-23)

- All 16 items of the difference list are in `src/features/loot/`: the chest's stage (`OpenScreen`), rewards (`RevealScreen`), contents and odds
  (`ContentsDialog`), the metered crafter (`MeterCrafter`), `Milestones`, `MassDisenchant`, `LootHelp`, `LootErrorDialog`, `LootClosed`, the tray and
  the wallet's Mythic Essence. The rules (what blocks a recipe, how many can be made, what to disenchant) are pure and tested: `src/lib/lootRules.ts`.
- **The Sanctum** is its own page (`sanctum/`, page id `sanctum`; logic and tests in `src/lib/sanctum.ts`). A purchase is polled for 15 s; one that hasn't
  answered by then says so and is never sent again by itself.
- Long texts are the client's own (`clientText`, loaded by `useClientTexts`); short labels are ours. The client's Sanctum card frames aren't on
  CommunityDragon, so the frames are drawn here.
- Samples in the Debug window ("Loot", "The Sanctum"): nothing reaches the client while one is on.
- **Never tried for real**, only with samples: opening, crafting, disenchanting, claiming a milestone, a Sanctum roll and buying sparks.

#### Profile (2026-12-22)

Eighteen differences from the client's Profile are in (changelog 0.2.0 has them for players). Where things are:
`lib/openProfile.ts` opens any player's profile (and minds hidden ones), `features/notices/RankedNotices.tsx`
with `lib/rankedNotices.ts` tells ranked news, `features/profile/HighlightsPage.tsx` plays clips through
`highlight_url` (bridge.rs, port 47311: the client's own server refuses to stream them),
`features/profile/RankedInfoDialog.tsx` is the "What is Ranked?" window. The Debug window has ranked news samples.
Ranked opens on your own league (`leagueRows`, `cutoffs` in `lib/leaderboards.ts`); the client only sends the
players of your own division. Not seen with real data yet: the promotion and demotion lines, placements, the
demotion shield, trophies and Clash banners.

#### Settings (2026-12-23)

The window copies the client's Settings (its script and a side by side look): groups Client, In-Game and About with the client's pages, and Hexcore's
own three pages (General, Features, Client and data) fixed at the bottom left. In `features/settings/`: `ClientPages.tsx`, `GamePages.tsx`, `AboutPages.tsx`,
`HexcorePages.tsx`, the client-style controls in `clientParts.tsx`, menu and search in `settingsIndex.ts`; `features/voice/VoiceSettingsTab.tsx` is the Voice page.
Values are read and written in the client's own stores (`lib/clientSettings.ts`, `hooks/useClientSettings.ts`), so both show the same. Client pages need
a signed-in client; without one the window opens on Hexcore's pages. Some options only change the client's own screens (low spec mode, background
effects, ability tooltips, friend request toasts, esports notices). `folder_pick` (Rust) chooses the replay and highlight folders.
Not tried: the microphone test, saving a push to talk key, blocking and unblocking, Practice Tool from Hotkeys, Restore Defaults on the client's pages.

The opening is one and the same everywhere (`shell/splash/`, `ClientTransition.tsx`); only Reduce motion or no 3D fades instead, and a match found,
champion select or a game shows no effect. The plugin takes its cover away in the same moment the frame turns solid (`settle` in the bridge).
In development a browser tab left on `localhost:1420/?host=client` counts as the view inside the client: Hexcore then opens none over it.

#### Collection (2026-12-22)

Fifteen differences from the client's Collection are in (changelog 0.2.0). Where things are, in `features/collection/`: `GroupedGrid.tsx`
(headings and cards of Champions and Skins), `ChampionsTab.tsx`, `EmotesTab.tsx`, `SkinViewer.tsx`, `InfoCards.tsx` (hover cards), `PurchaseHost.tsx`
(`openPurchase` from anywhere), `newItems.ts` (new marks and tab dots). Rules in `lib/championGroups.ts` and `lib/collectionGroups.ts`, carousel in
`lib/skinCarousel.ts`, rune page order in `reorderPage` (`lib/runes.ts`), dragging in `hooks/usePointerDrag.ts`. `stores/collectionPrefs.ts` keeps
sort and grouping in the client's own account settings (`/lol-settings/v2/account/LCUPreferences/...`), so both show the same.
The Progression tab is `features/champions/ChampionProgress.tsx`. The viewer doesn't sell chroma bundles.
Not seen with real data (the test account has none): rentals, owned Eternals and their three featured slots, rune pages marked "Updated",
the new dots with the account's collection notices on. A purchase was never completed.
A choice is saved at once since the last change (`changePrefs`): unit-tested only.
Test account XLR8 still has test values to put back: champions `allChampions`/`championMastery`/`none`, skins `myCollection`/`acquisitionDate`/`false`.

#### Maintainer's list of 2026-12-22 (after the 18 Profile items)

Order agreed: the banner picker and the client's customization first (they belong to Profile).
1. Done: banner picker (a tab of 2).
2. Done: the client's customization window, `features/profile/identity/` (rules and saving in `lib/identity.ts`, tested). Opened from the banner on Profile › Overview,
   saves on closing. Tried on the test account. The client sends no event for its own crest and challenge preference changes: `announceChange`
   (`stores/connection.ts`) tells open pages, and `setRegalia` first waits for the client to answer with the new crest.
3. Done (`lib/playerReport.ts`, tested; `features/report/`). The client's report window from the end-of-game menu, match details (5 days, games you played)
   and recently played; chat reports from the friend menu, the Remove/Block dialog and the chat header. **No real report was ever sent**: the calls and bodies
   follow the client's own code. Left out: the client's advice window after reporting verbal abuse (`showVerbalAbuseRemedyModal`: turn chat off, block players).
4. Done for RP and codes (`src-tauri/src/payments.rs`, `lib/payments.ts`): the client's `POST /payments/v1/pmc-start-url` gives Riot's payment page, shown in a window
   (from the wallet's + and the Store's tab row). Left out: the Store's Account page (purchase history, refunds) and the gift centre. The client reads them from the store
   server (`/storefront/...`), which refuses programs that aren't a browser (Cloudflare 1010), and the local API has no copy; don't get round that by posing as a browser.
5. Done (`components/EmojiButton.tsx`, `components/ChatText.tsx`, `lib/emoji.ts`, `lib/chatEmotes.ts`, tested). An emoji button in every chat box (the client has none): emoji with a
   search in both languages, recently used, and 50 of the game's emotes, sent as a code (`:poro:`) that Hexcore draws and others read. Never rename a released code. No real message
   was sent with it: the client opens a lobby's chat room only from two players on, and the test account has no friends.
6. Done (`src-tauri/src/own_media.rs`, `lib/ownMedia.ts`, `shell/BackdropBar.tsx`, tested). Own photos and videos on the sign-in screen: the gear's menu has "Add photo or video" and
   "Show only my own". Files are copied to `data\media` (1 GB each at most) and served on port 47311 under random ids; the file dialog is opened in Rust, the UI never names a path.
   The still picture drawn on adding is also the test whether the webview can play it. 7 can use the same store and the same dialog. Tried in the app's window (a photo through the
   dialog) and in a browser (H.264, HEVC, WebM, GIF, a broken file). Not tried: the built app, whose page rules (CSP `img-src`) got the 47311 address.
7. Done (`components/layout/PageBackground.tsx`, `features/settings/PageBackgroundPanel.tsx`). Own photo or video behind the pages instead of the smoke: Settings › Hexcore › General, with a
   darkness slider (65 % at first). Same files as the sign-in screen's. A video stops during a game and under the sign-in screen. Seen inside the real client (its CEF 108 plays H.264).
   Found on the way and fixed: (a) the frame in the client asked for the saved settings once, before the app listened; the question was lost, the frame waited 5 s, started with its old
   copy and later wrote that back over the app's (`untilAnswered` in `host/clientHost.ts`, tested; the frame's boot no longer writes settings back). (b) 11 old login screens had black
   bars at the sides (`zoom` in `lib/oldLogins.ts`; Star Guardian 2017 only in its first scene). The start of every one from 2015 on was looked at; `useBarZoom` now measures the sides
   of Riot's own videos too. For those before 2015 only three still frames each were measured.
8. **Done (2026-12-22).** File dialogs open in front of the client while Hexcore is inside it. They did open before, but behind the client and without the focus, as Hexcore's own window is hidden then. `src-tauri/src/file_dialog.rs` is the one place for them: `builder()` for Rust, `file_dialog_front` before a dialog the UI opens (accounts export and import), `json_file_open` / `json_file_save` for item sets (their `<input type="file">` and download link are gone). The dialog is owned by the client's window only after it has opened, so the client is never locked; a second press brings the open dialog forward. Any new file dialog must go through it. Tried in the real client: item set export and import, account import (cancelled), own media (cancelled), a second press, the client minimized. Not tried: account export, Hexcore detached, the installed build.
   Found on the way: the client can get stuck on its own loading screen (once, signing in while tests and a full Rust build ran: its log stops at "Waiting for Home Hubs to load", and it answers neither a UX restart nor quit). Hexcore came up under that screen; the plugin's `stayAhead` now keeps it above until the screen is gone (tried with a stand-in page, not with a client really stuck). Don't run heavy builds while the client starts.
9. A faster start and sign-in: measure every stage (Riot Client, sign-in, client, Hexcore's cover), then shorten what is ours.
   Fixed first (2026-12-22, `MAX_CONNECTIONS` in `src-tauri/src/lcu/client.rs`, tested): the client's server takes about 60 connections in all and leaves further ones hanging;
   Hexcore alone held 44 to 58 for minutes after a sign-in. Now at most 12, the rest of the requests wait their turn. The sign-in itself did not get faster:
   about 25 s until the client opens and 32 s until it is signed in, before and after.
   Then the 25 s were measured stage by stage (`Stages` in `login.rs` logs each one as "sign-in  9.4s  …"). 8 s of them were ours: `ensure_running` waited for Vanguard's `vgc` service,
   which only the Riot Client's own launch of League starts, so it always ran into its limit. Now only the tray app is checked (`ready_for_launch`), and the region is checked while
   Riot's window closes. From the start of the sign-in to signed in to League: 25 to 28 s in four sign-ins (32 s before). The path for when the tray app isn't running was not tried.
   What is left before League's process starts (about 16 s): Riot Client start 3.6, its window and form 1.5, our 1.8 s settling pause and form fill, Riot's sign-in 1.6 to 2, window closing 1,
   Riot's own launch of League 6.5. The settling pause stays: filling sooner risks a refused sign-in or a captcha. After that League itself needs about 9 s.
   **Finished (2026-12-22)**: 25 s in four more sign-ins, and what is left is Riot's own. League is asked for while Riot's window closes, once (the answer comes when League has started; the old
   3 s limit only queued the same request again), the region is read before the sign-in (right after it the Riot Client takes over a second to answer), and local connections give up after
   250 ms (Windows takes 2 s to refuse a closed port). None of it shortened the total measurably: Riot handles the launch only when its own session is ready, then takes about 6 s every time.
   Vanguard's `vgc` starts at the very end of those, so starting it earlier would gain nothing. Not tried: switching while the client is open.
10. Done: removing every friend (`lib/removeFriends.ts`). The client answers at once but drops friends seconds later, so progress follows the list itself. The new version was only tried on a made-up list.
11. **Done** (2026-12-22): Profile Analysis ("Profil Analizi", was Player Lookup / "Profil Özeti") keeps the last
    profiles on disk (`src/lib/profileStore.ts`, IndexedDB `hexcore-profiles`; 10, set in Settings › Client and data:
    `savedProfiles`). A kept one shows at once and is brought up to date in place. Season (`matchStore`), names scan and
    LP timeline go on from what is kept, on Refresh too: only an unbroken earlier read (`complete`) is built on.
12. **Done** (2026-12-22): every page measured. `useLcuQuery` can keep big answers on disk (`disk: true`, with a `pick` that trims them;
    `src/lib/answerStore.ts`, IndexedDB `hexcore-answers`, per account and client language, 3 accounts, a week): the kept one shows until
    the client's comes. Used by the Store (its lists took 3.3 s, now shown in 0.3 s from the second opening on) and Challenges. An open
    purchase and the cart follow the new prices (`storeCart.sync`). Seen players are saved in batches, not once per match.
    Players of other servers have the background and last-10 row on their card; a removed recent search stays removed.
13. Done (`lib/store.ts`; the client's Account page, Buy RP and gifts belong to 4). Store: every item the client sells is in ours too (checked against `/lol-store/v1/catalog`).
14. Done (`lib/skinGroups.ts`). Profile background picker: group by tier, set or champion, each under its heading, as the client's collection does.
15. Done (`shell/FriendColorPicker.tsx`, `stores/friendColors.ts`, `lib/rowColor.ts`). A colour of your choice behind a friend's row in the friend list.
16. Done (`lib/queueTimer.ts`, `hooks/useQueueTimer.ts`, `features/client-tools/QueueTimers.tsx`, `shell/QueueTimerCard.tsx`). Automation: timers ("start the queue in 10 minutes"; "after X, make this lobby, pick these lanes, start"). Off until turned on.
17. Done. A switch started inside the client: the app's own window follows the sign-in (`followSignIn` in `lib/clientBridge.ts`), so its sign-in screen
   says "Signing in to the account…" instead of the form. Seen with a made-up state only; a real switch not tried yet.

### 0.1.1 (2026-12-21)
- **New setup window** (`setup/`), see CLAUDE.md. Tried in a real terminal as "Hexcore Test": install, uninstall, and an update with the arguments
  the updater gives. Not tried: attaching with a real administrator approval; the update from a published 0.1.0 is first tried by the maintainer.
- **Blank or missing parts of the screen inside the client** (reported by the maintainer and several
  friends). The client's browser stops drawing a page whose layers pass 512 MB and writes "tile memory
  limits exceeded" to `debug.log` in the client's folder. Filling that budget by hand gives the same
  kind of picture; **what fills it in real use is not known**. Ordinary pages use 20 to 80 MB, and long
  tours, minimizing and window sizes didn't bring it on. `src-tauri/src/drawing.rs` watches the line,
  `src/host/drawGuard.ts` redraws (then reloads) and writes what was on screen to `Hexcore.log`.
  Reported again on 2026-12-25 without that line in the log: see "After 0.3.0".
- **Password boxes** (`components/PasswordInput.tsx`): Caps Lock note and an eye button.
- **Import accounts** takes any "<program>-accounts" file with our layout (`parse_export` in `accounts.rs`).
- Dragging is off everywhere but friend rows; only chat text can be selected.
- **Background smoke** is a shader now (`components/layout/smoke.ts`, `BackgroundSmoke.tsx`), 560 px wide
  at most and 30 frames a second: 0.2 ms a frame on an RX 7600 XT. Not tried on integrated graphics.
- **Opening sounds** (`shell/splash/sound.ts`): five files made by `scripts/opening-sounds.mjs` (all synthesized),
  each started when the scene has drawn its moment; Settings › Hexcore › General › Opening sounds. When leaving, the
  plugin keeps the unseen frame for 1.3 s so the last sound can ring out.
- **Waiting for the client**: the plugin's start cover (`showCover`) has turning frames, sparks and a line
  that says what is waited for; the sign-in panel's waiting state matches it.
  Smoke, sounds and this cover were tried in the dev app through a real sign-in and client start (2026-12-21):
  cover, opening and pages follow each other without a gap, and the maintainer approved them.

### Session handoff (2026-12-19): continuing from another Claude account
The maintainer moved to another Claude account. That account starts with no memory of earlier
sessions, so everything needed to go on is in `CLAUDE.md` and this file. Read both first.

- **Git** (as of 2026-12-20; see "At a glance" for now): work was on `main`; `git status` and `origin/main` show what is not committed or pushed
  (last work: Profile › Challenges, the new emblem and the sign-in videos, 2026-12-20). Commit and push only when the maintainer asks.
- **Last checks** (2026-12-20, with that work): `pnpm typecheck` clean, `pnpm test` 443/443 in
  74 files, `pnpm i18n:check` 3543 keys with none missing or unused, `pnpm build` and `cargo check` clean.
- **Setup and first start** (2026-12-20): our own installer (`src-tauri/installer/`), Pengu attached by it
  (`--setup-attach`, `--setup-no-attach`, `--setup-remove` in `pengu.rs`) or else at the first start
  (`hooks/useFirstAttach.ts`). A clean PC once stayed on the blank navy window, cause unknown: its log
  (`data/logs/Hexcore.log`) was asked for. `display.rs` now restarts without the graphics card when the
  page doesn't report within 40 s, then offers WebView2. Seen working with scripts turned off.
  Attaching from setup with a real administrator approval is not tried yet.
- **Review beside the real client** (2026-12-20): Loot, Your Shop, Store, Play, every
  Collection tab and the friend menu compared window by window and brought to the client's art and
  sizes (its CSS on CommunityDragon is the source). Settings regrouped with a search; seven
  clicks on the version in Settings › Client and data open a box for the developer tools' code word (`stores/developer.ts`); early bench cards
  (`features/champselect/benchQueue.ts`); animated skins and colour sort for backgrounds. The skins total is lower
  than the client's on purpose: it counts Classic skins, we don't.
  **Chat focus inside the client:** the client's own chat, hidden under Hexcore, follows
  `PUT /lol-chat/v1/conversations/active` and takes the cursor. `ChatWindow.tsx` (Composer) and the
  plugin (`keepFocus`) both give it back, after the client's own focusing. Seen working in the client.
  **Start cover:** seen on a real client start; only Riot's own small start window still shows before it.
  Plugin edits need a Rust rebuild (touch `src-tauri/src/pengu.rs`) and a client restart; in the dev app
  that rebuild also closes a client that Hexcore started.
  Still to check: an early card in a real Mayhem match. Left out: Gift, Report (both dimmed).
- **Sign-in screen videos** (2026-12-20): besides the animated skins, Riot's short cuts from the
  Media, Esports and Game Updates pages of leagueoflegends.com (`lib/loginVideos.ts`, kept for half a
  day; Yunara, Viktor and Mel are named by hand, as only other languages' pages carry them). These are
  10 to 40 s cuts; whole trailers are only on YouTube, so the name opens them in the browser.
  `lib/loginBackdrop.ts` picks and times, `shell/BackdropBar.tsx` is the bar and gear menu,
  `shell/useVideoSound.ts` the sound (off at first).
  The client's old login screens (196, `lib/oldLogins.ts`) exist only on YouTube, so they play in its
  embedded player (`shell/youtubePlayers.ts`: never remove a player that had sound, it freezes the
  others; reuse it). YouTube's terms ask not to cover its player or hide its controls, which a
  backdrop does: decide before the release whether to keep it. Every video has its own sound
  (the maintainer wants no stand-in music): with the sound on, a silent file gives way to its full video on
  YouTube. Riot's site files that are silent are known by key or found while playing (`isSilent`); skins need
  a video in `SKIN_VIDEOS` (`lib/oldLogins.ts`), so **add new animated skins there**. One without any is left
  out. Black bars are measured and cropped (`shell/useBarZoom.ts`). A video stays a minute at most. YouTube picks the quality
  by the player's size in screen pixels: 1280 wide gives 720p, 5120 ("Best video quality", off at
  first) up to 2160p, switching while it plays. What comes next is drawn from all videos alike, leaving out
  the last three quarters shown. It gets ready unseen (a YouTube player waits at a quarter of the pace:
  pausing brings its title back), as does a row the pointer rests on; any other shows a frame of
  the video (`maxres2`) at once and the video some 5 s later. One that stalls is covered by
  that frame until YouTube's writing is gone; its videos can't be cached, Riot's are by the webview. The sign-in panel hides behind a handle and moves
  to the right (many old screens keep their champion on the left); both are remembered.
  All tried in a browser, not yet in the app's own window.
- **In 0.1.0 (beta)**: everything below, and party voice chat (`features/voice/`), account notices for
  leavers, penalties and report feedback (`features/notices/`, `lib/accountNotices.ts`), muting
  in champion select (`champselect/mutes.ts`), LP change at the end of game
  (`postgame/LpChange.tsx`, `lib/lpChange.ts`), recently played players, service status, and
  mastery, challenge and honor level-up celebrations. Each has an entry near the end of "Earlier
  state, in detail", just before "Not done yet".
- **What the maintainer is doing now:** testing in the dev app (`pnpm tauri dev`) and sending
  screenshots of what is wrong. Fix what they report. Not yet seen with the real client:
  voice chat, account notices, muting, the LP change, interface sounds, the Play and Party
  sounds, Match Found's Accept and Decline, the position pins on the client's clock, service
  status, and the celebrations with their sounds (the client plays its own underneath).
- **To watch in a real game or lobby** (seen only with made-up data so far): the enemy's bans
  landing in step with the client's sound; the honor vote's sound and effect; a friend who isn't
  back from the game standing dim in the lobby and coming alive on return; the "Players are not
  ready" note; the same dimming in the Arena lobby.
- **Profile › Match History, 1:1** (2026-12-20, `features/profile/ProfileMatches.tsx`): sizes and rules
  from the client's own CSS and script, checked against the maintainer's screenshot. A row opens the
  client's match details window (`features/profile/match-details/`: Overview from the game's timeline,
  Scoreboard, Stats, Graphs, Runes; Stats, Graphs and Runes are the end-of-game screen's). Results,
  timeline and map rules are in `lib/matchOverview.ts` (tested). Ours: a champion on the right filters
  the list, the record and KDA under the meters, and "Analyse in Profile Analysis" in the window.
  Laid out in a browser with one real ARAM game and a made-up Summoner's Rift game and timeline; **to
  check with the real client:** the timeline's answer, bans, the replay button there, Arena, a friend's
  history. The client's back arrow on a friend's match is left out (× and Back close it).
- **Behavior Standing drawer** (2026-12-20): the honor badge on your card and Honor on your profile
  open it (`features/honor/HonorPanel.tsx`, rules in `lib/behaviorStanding.ts`, the client's side
  drawer in `components/Drawer.tsx`). Sizes, texts and rules come from the client's own honor-panel.
  Ours: the five level marks say what each level brings. Penalties were seen only with the Debug
  window's sample.
- **Player Lookup under Tools** (2026-12-20), its icon tab gone. Name completion is one hook and menu
  (`features/lookup/RiotIdInput.tsx`) used by Lookup, Add friend and the profile's search; matching in
  `lib/riotIdSuggest.ts`, recent searches in `stores/lookupRecent.ts`.
- **LoL tab's menu** (2026-12-20): a handle on its edge hides it (`menuHidden` in `stores/homeSeen.ts`, remembered).
- **Play button's left end** (2026-12-20): cut to the emblem's hexagon in `shell/PlayHex.tsx`; the
  client's pictures and videos are bent onto it row by row on one canvas, the edge itself a sharp
  line in screen pixels, so their light follows.
- The friend hover card's grey part is a dark see-through layer over its own art, which goes on under
  it; the card itself is solid. No second line on its right (the maintainer's choices).
- **Entrance over the client** (2026-12-20): the 3D scene draws itself through once before it starts
  (`coreScene.ready`), its clock runs by drawn frames, and the name and the cells follow it
  (`ClientTransition.tsx`), so "HEXCORE" never shows before the emblem.
- **Hover card, profile and skin page shading, 1:1** (2026-12-20): `PlayerHoverCard.tsx` follows
  the client's hover card CSS and SVG frame; presence colours are the client's (`index.css`); the
  top bar is see-through (30 % shade, no blur); the profile's backdrop sits on plain black; skin
  pages use the uncentered splash (`skinFullSplashUrl`) under the client's shrouds; honor badge by
  the bell; Blue Essence shortened from 100,000 up.
- **End-of-game screen, 1:1 with the client's screenshots** (2026-12-20): the Progression tab
  (`features/postgame/Progression.tsx`, `lib/progression.ts`: rings, the client's own choice of five
  challenge cards, the list windows), challenge hover cards (`ChallengeTip.tsx`), who is ready
  (`PartyReady.tsx`), honors received (`HonorNotice.tsx`), map art behind the scoreboard, sizes and
  column places. `components/HoverTip.tsx` is the client's tooltip frame for rich content.
  Laid out in a browser with one real match's answers; **to check after a real game:** the
  summoner level ring, the ready list filling, players
  dimmed once they leave the chat (the participants' shape is a guess), Eternals, a ranked game.
  A game's own challenge list dates every challenge to that game, so "earned on" shows only for a
  level gained. Offered, not chosen: a Report player button beside mute in champion select.
- **Friends list as in the client** (2026-12-20): online before in game, open lobbies first, "Riot
  Mobile", and your own status line shows your lobby or game.
- The **Debug window** (Settings › Client and data) has samples for most of
  the new screens (celebrations, service status, voice, notices, Match Found …). They send nothing
  to the client.

### New emblem, 3D splash, dissolve into the client (2026-12-19, in progress)
Agreed with the maintainer, one step at a time, each shown before the next:
1. **Emblem**: done, accepted by the maintainer.
2. **3D splash**: built, accepted by the maintainer. `src/shell/splash/`: `coreScene.ts` (three.js
   scene, everything a function of the time given to `render`, so a moment can be looked at on its
   own with the worker's `seek`), `core.worker.ts` (draws it on an OffscreenCanvas, ended after the
   opening), `timing.ts` (shared times and sizes). `Splash.tsx` plays it, turns it flat and
   cross-fades to the drawn mark before the glide to the sign-in screen. The flat opening stays for
   Reduce motion, no graphics card, or a scene not ready in 1.5 s. The canvas is see-through where
   nothing is drawn.
3. **Into the client**: built; coming was tried in the live client, **leaving not yet**. `src/shell/ClientTransition.tsx` (instead of `Splash` inside the client) plays
   "enter" (3.75 s; clicks do nothing) and "leave" (1.4 s); `splash/cells.ts` has the hexagon cells (the
   page cuts `#root` to them with `clip-path`, the scene lights their rims). The plugin opens the
   frame with `&intro=1`, see-through, unless the phase is Match Found, champion select or a game.
   Quitting (X, tray): Rust sends "leave", the UI plays out, the plugin removes the frame and
   answers "left", then Hexcore exits (3.6 s at most). The client reloads only when Hexcore goes
   without a word: a crash, and for now also an update's restart.
   Coming waits for the client's own start (`clientStarted` in the plugin: its loading screens,
   which lie over the frame, came and went and it draws smoothly), then the plugin sends
   "hexcore-enter". While it starts, the client **copies the elements of its page**, Hexcore's frame
   too: never keep a reference to the frame, look it up (`frameEl()`).
   F5 inside the client plays it again (the page says "up" once more, the plugin starts it).
   Pengu's own notices are hidden in Hexcore's own Pengu only (`OWN_PENGU`, set by `pengu.rs`).
   The maintainer saw the whole entrance, 3D emblem included, in the live client (2026-12-20).
   **Open:** F5 replaying it, and leaving with X, not tried live yet.
   To try it live: start the app (it writes the plugin), then restart the client's UI.

### Put off by the maintainer (2026-12-19)
Set aside for a bigger idea of theirs; come back to these when they say so.
- Profile › Ranked, 1:1: needs a screenshot from the real client.
- LoL tab's Ranked page: wide banners and rewards, needs a client screenshot.
- Clash: built for 0.4.0, the event hub button with it.
- End of game "İlerleme" tab: needs a screenshot after a real game.
- Live client checks: LoL tab pages, music button, Attach, Detach, Profile popups, item sets.

### LoL tab, Detach and Profile Overview, 1:1 (2026-12-19)
The maintainer's standard: nobody should be able to tell a page from the client's, while Hexcore
stays faster and lighter. Read the values from the client's own CSS on CommunityDragon
(`rcp-fe-lol-navigation`, `-profiles`, `-uikit`, `-shared-components`) and check against a real screenshot.
- **LoL tab** (`features/home/`): see-through menu that fits, skin pages (carousel, splash view),
  Clash schedule and tickets, music button. Left out: Clash's event hub button (Hexcore has no Clash
  page) and the Ranked page's wide banners and rewards (no screenshot yet).
- **Detach** runs at once, without our own question. Windows' administrator prompt can still appear.
- **Profile Overview:** bottom row, backdrop shading, crest and the rank, mastery and boost popups
  (`HoverPopup.tsx`) measured against the client; the backdrop was compared with the same skin.
  TFT and other non-LoL queues are left out of the rank popup, so it is smaller than the client's.
- **Tab bars** (`.nav-tab`, `.sub-tab` in `index.css`): the client's pointer, light and thin line,
  which fade instead of sliding.
- **Capitals:** headings use `.client-caps`: capitals in English, as written in Turkish, as the client does.
- Seen only on a sample page with real data, not in the live client. Profile's Ranked
  tab has not been compared yet: it needs a client screenshot.

### Client match pass (2026-12-19)
From the maintainer's tests and screenshots. They said the items up to honor looked fine; the last
two (honor sound, lobby members) they have not reported on yet.
- **Chat:** `components/ChatInput.tsx` (Shift+Enter for a new line, every chat) and
  `client-tools/LobbyChat.tsx` with `lib/lobbyChat.ts`: names, who came or left, scrolling back.
- **Lobby** (`client-tools/PlayScreen.tsx`): position picker shows every position and swaps the two
  (`lib/lanePicks.ts`); the client's art for plain and open banners, its sizes for crests, icons and
  tokens; banners are not reloaded on coming back to the page; the challenge crystal under the crest
  (`CrestCrystal`: your own and the others' sit at different heights in the client).
- **Member not back from the last game** (`showGhostedBanner`), from a screenshot of the real client:
  no banner, crest and crystal at half opacity, name and title normal, three dots, no tokens or
  positions; a light brings the banner back on return. The client's code also has a blue waiting
  video (`waiting-in-postgame`), but the real lobby doesn't show it: don't add it back.
- **"Players are not ready"** above Find Match while someone's `ready` is false and the party can't
  start; the tooltip names them.
- **Champion select:** only you have a timer while everyone bans (`clockRow` in `model.ts`); your
  team's bans stand in the middle, then the enemy's land one by one with their sound
  (`BanShowcase.tsx`, `banShowcase.css`); Ban and Lock In glow.
- **Honor** (`HonorScreen.tsx`): bigger vote icons, a clean celebration, the vote's sound.
- **Others:** profile overview no longer scrolls to the match history; the Play button stops glowing
  off the party page; sharper background smoke; Your Shop art sized as in the client; the
  friend-request badge is no longer cut.
- **Sounds:** inside the client, the client underneath plays its own event sounds, so Hexcore plays
  only those of what is pressed in it; event sounds of ours play in the Debug samples only.

### Earlier session memory, carried over (rules and know-how not written elsewhere)
- Reply in Turkish with informal "sen", short. The maintainer said not to ask before moving on to
  the next step of a plan, but each commit, push and release still needs their word.
- The maintainer is Cenk Berber, GitHub `cenkberber-tr`, repo `cenkberber-tr/hexcore` (public;
  also the updater's release source). Git's author is already set in the repo's local config.
- **Testing against the client:** it may be opened through Hexcore's Quick Sign-in, with the
  test account **Kas Adam** (since 2026-12-29); on XLR8, the maintainer's own, only look. Never type passwords. Also:
  - Don't touch the app while the maintainer is in queue or in a game.
  - Don't send friend requests, and never press "Tüm arkadaşları sil" (remove all friends).
  - Don't use "Ayır" (detach): it needs an administrator prompt.
  - Read the lockfile (`C:/Program Files/Riot Games/League of Legends/lockfile`) for GETs only,
    and never print its token.
  - In the dev app, a Rust rebuild or a restart of `pnpm tauri dev` also closes a client that
    Hexcore started (a job object kills its children). Reopen the client afterwards.
- A test champion select must not turn into a game: `cancel-champ-select` only resets the local
  phase and the game still starts. Leave with `POST /lol-lobby-team-builder/champ-select/v1/session/quit`,
  or let the pick timer run out, then check the phase stays out of GameStart/InProgress for 60 s.
- **Testing without the client:** a temporary `mock-preview.html` at the root loads a temporary
  `src/__mock.tsx`. That file imports `./index.css` and overrides `lcu.get`/`lcu.post` with made-up
  data. It sets the connection to connected with
  `useConnection.setState((s) => ({ epoch: s.epoch + 1, status: { ...s.status, state: "connected" } }))`
  and renders only the component under test. Open `http://localhost:1420/mock-preview.html` in the
  browser pane at 1280×720, and delete both files afterwards. Nothing real is sent this way.
- **Releases:** move the version one step in the three files, add notes at the top of
  `changelog.ts`, run `pnpm release` (signing key `%USERPROFILE%\.tauri\hexcore.key`), upload the
  three files in `release/<version>/` to a GitHub release `v<version>`. The
  installer is the setup window with `src-tauri/target/release/bundle/nsis/Hexcore_<version>_x64-setup.exe` in it.
  An old "Hexcore Test" installer once went up by mistake. Only with the maintainer's go-ahead.
- **Before a release, try the built UI**: it runs under a CSP that the dev server doesn't send (a `<style>` put on the page may be
  blocked: use `adoptedStyleSheets`, as `lib/themeArt.ts` does). `pnpm build`, then `HEXCORE_SERVE_UI=1 pnpm tauri dev` shows it inside
  the client with the dev app's accounts, and a browser can open `http://127.0.0.1:47311/?host=client` to look for blocked addresses.
- **Pengu plugin:** its source `pengu/hexcore-bridge/index.js` is copied in at every app start;
  the client picks it up only when its page reloads after that, so start the app, then restart it
  once more. The plugin only displays and passes shortcuts and sounds; automation stays in Hexcore.
- The client's own scripts, strings and art are on CommunityDragon
  (`raw.communitydragon.org/latest/plugins/rcp-fe-lol-*`). Its Turkish wording is the model for
  `tr.json`.


### Git and releases
- **0.2.0** went out on 2026-12-24, built from branch `0.2.0`, which `main` was moved up to.
- Until 0.3.0 each version had a branch of its name; since 2026-12-26 everything is on `main`.
- **Fresh start (2026-12-20):** the maintainer restarted the repo and the versions as a beta at
  **0.1.0**; earlier releases and history are gone from GitHub. Updates go on from here with the same
  signing key and address. A PC with an older, higher-numbered Hexcore needs one manual install.
- Commit, merge, push and publish only when the maintainer asks, each time. The repo is public.
- `C:\Users\Cenk\Desktop\Hexcore-pengu` is an unused folder; leave it alone.

### Done 2026-12-13 and 2026-12-14
- Play: client-style game select, party lobby and Play button; Arena teams, custom lobby,
  Swiftplay picks, drag to invite.
- **Hexcore runs inside the client** through Pengu Loader; this is now the main way to use it. Its
  own window is for signing in and for when it is detached. `src-tauri/src/bridge.rs` and `pengu.rs`,
  `src/lib/clientBridge.ts` (Hexcore's side), `src/host/clientHost.ts` (`?host=client`, the frame's
  side), `pengu/hexcore-bridge/index.js` (the plugin). The frame copies saved state from the app, so
  new persisted stores must use `@/stores/persist`.
- In the client: the top bar moves the client's window; F5 reloads only Hexcore's UI.
- **End-of-game screen** (`src/features/postgame/`, `src/lib/postGame.ts`), phase `EndOfGame`.
  Not checked live: `/lol-end-of-game/v1/eog-stats-block`, × and Play Again in the client, the row
  menu's requests, replays, challenge crystals.
- **Honor voting** (`src/features/honor/`, `src/lib/honor.ts`), phase `PreEndOfGame`, and the
  **in-game / reconnect screens** (`src/features/ingame/`, `src/lib/inGame.ts`).
- **Champion select**: champion, pick-order and position swaps (`champselect/swaps.ts`, `SwapUi.tsx`)
  and the ARAM: Mayhem champion cards (`CardSelect.tsx`, CSS frame, no flip). Not tested live with
  teammates.
- **Collection, compared 1:1 with the client** (2026-12-13/14): Champions (summary box, eternals,
  mastery banners), Skins, Emotes (wheel on its disc, saved wheels above it, place an emote in either
  order, Esc cancels) and Runes (`runes/RuneInventory.tsx`: the client's card gallery with path
  filter, count, Create New and delete mode; the editor covers the page column through
  `components/PageCover.tsx`, with the path's construct art). Unowned emotes can't be equipped: the
  server empties the slot (tested and put back).
- **Fonts**: the client's Beaufort and Spiegel load from CommunityDragon in every build
  (`src/clientFonts.ts`), with Montserrat / Source Sans 3 as offline fallbacks. Open decision: they
  are Riot's licensed fonts (not bundled, fetched at run time).

### 2026-12-14 to 2026-12-20
- Add a note in `src/lib/changelog.ts` for every change players will notice, under the next version.
- Champion select: the corner has Hexcore tools, chat and a friends list (no way back to the pages);
  over a draft the list can't accept invites or join lobbies (`shell/partyLock.ts`). The tools
  drawer uses a compact `PickAdvisor`. Skin carousel as in the client, greyed swap button, instant
  chat (`stores/pendingChat.ts`), also at the end of game.
- Social panel: game invites (`shell/ReceivedInvites.tsx`, measured from the client) and the join
  button on a friend's open lobby.
- Lobby: members stand from the centre outwards (`lib/partyOrder.ts`), invitees by name, crests
  centred 214px down the banner and clear of the name.
- Customize › Icons: sort and filter by colour (`lib/iconColors.ts`, read once and kept).
- Honor: a click sends the vote at once, as the client does. The log of a real game shows the server
  sends the results (`honor/post-game-ceremony`) only when the ballot is closed (all votes or Next).
- **Sounds** (trial): buttons pressed in Hexcore play the client's own sounds through the plugin
  (`lib/sounds.ts`, "Sounds" in `pengu/hexcore-bridge/index.js`): Match Found, game select, lobby,
  champion select. The plugin keeps short sounds loaded and skips the second of two plays of one
  event. Only inside the client. Measured: 0 to 20 ms from press to start. In a real custom
  draft the client's own turn and ban sounds and the lock-in sound came 40 to 55 ms after its
  session event, so they stay its own; the voice line came 0.9 s after it, so Hexcore plays it.
  The client stops that channel before its own copy, so the plugin lets our line play on then.
  The client gives a second copy of a playing file no output: pressed again, ours starts over.
  The countdown ticks come from Hexcore with the number (the client's came up to 0.33 s after it),
  and the number is rounded down as in the client (it was one too high).
  In development the
  app's log has a `sound:` line for every sound (who asked, when, how long it waited).
- **Draft opening** (`champselect/PositionIntro.tsx`, `positionPins.ts`): the client's map, lane paths
  and position pins at the start of planning, with its videos, places and times; the pins' sounds
  come with them. It lasts 5.4 s (the client's about 8) and a click skips it; then the map stays
  dimmed behind the grid until a champion is on. The lobby loads the videos (Summoner's Rift only).
  The videos play once: when the map comes back (the bans start) it is still. The pins run on the
  client's clock (it starts 0.39 s into planning), since our screen came up 0.65 s after its.
- **Grid order** (`champselect/heldOrder.ts`): a first order early (kept matches, or 3 s in), the final
  one when everything has loaded, and no change while the pointer is over the grid. The mark at the
  grid's top right turns while loading, then shows a tick.
- **Play button**: the client's sounds (`sfx-nav-button-play-*`), and its Party variant ("Grup") while the
  phase is Lobby, Matchmaking, ReadyCheck or ChampSelect, with its own pictures, videos and sounds.
- **Interface sounds** (`lib/interfaceSounds.ts`): one page-wide listener gives every control the sound
  the client's own has. A control that plays its own sound needs `data-sound="none"`; any other name
  from `lib/sounds.ts` overrides the one it would get.
- Plugin changes reach the client only when its page reloads after the app has written the file:
  start the app, then restart it once more.
- Fixed: Hexcore started while the client was open stayed in its own window (the plugin's greeting
  came before the UI listened; `client_view_missing`).
- Checked in the browser with a made-up client, not live: accepting a real invite, joining a real
  open lobby, and the friends list in a real draft.

### To do, in order (as of 2026-12-20; what is still open)
1. Style debt: the colours have their names since 0.4.0; the pixel text sizes were left on purpose.
2. Still to check by hand: the Quit dialog from the tray, and the window painting only partly after
   the administrator (UAC) prompt, if it happens again.
3. Older open items: "Not done yet / open decisions" below.

### Rules the maintainer has set (besides CLAUDE.md)
- Page reviews: make the changes and run the checks; the maintainer tests in the app and reports.
- Never buy, gift, craft or reroll while testing; no real invites or messages to friends; don't clear
  chats or change chat folders.
- Never queue, and never let a test champion select become a game: leave it with
  `POST /lol-lobby-team-builder/champ-select/v1/session/quit` (`cancel-champ-select` does not stop it).
- The client may be opened for tests through Hexcore's Quick Sign-in; never type passwords.
- Never print the client's auth token or the signing key; don't call Riot's servers with the user's
  token outside the client. Administrator prompts are the maintainer's to approve.
- No Riot or LoL logos, no WAD or game file patching, no TFT or Classic content.
- Controls in one row share one height; keep layouts aligned.

### Useful to know
- The client's own layout, strings and art can be read from CommunityDragon:
  `raw.communitydragon.org/latest/plugins/rcp-fe-lol-postgame/global/default/` (also
  `rcp-fe-lol-match-history`, `-parties`, `-champ-select`). Use its wording for the Turkish copy.
- The maintainer's client screenshots are usually 1600×900: multiply by 0.8 for our 1280×720 pixels.
- Restarting `pnpm tauri dev` also closes a client that Hexcore started.
- Browser preview (`pnpm dev`) has no client: the sign-in cover lies over the app and makes it `inert`.
- With Reduce motion on, a view holding a framer `layoutId` was seen to stay mounted after its exit
  under `AnimatePresence`; measure the rail instead (see `AdvancedDetails.tsx`).

## Earlier state, in detail (written 2026-12-12 and the morning of 2026-12-13)

Changed since, so don't look for it: Profile Studio (`profile-studio`) is Customize Your Identity, Player Lookup is Profile Analysis under Tools, Item Info is part of Items,
Champion Info is the champion's card, Hexcore Settings and the Client and data page are the one settings window, and there are two more keys than F5 (F1 and F2).

- **0.1.0** was published 2026-12-13. Crate `hexcore`, identifier `app.hexcore.desktop`, storage names
  `hexcore.*`, account export format `hexcore-accounts`.
- **Client shell** (`src/shell/`), measured from client screenshots at 1280×720:
  - `TopNav` (82px): chamfered Play button, text tabs "LoL" and Tools with a sliding underline,
    icon tabs (Missions, Profile, Collection, Loot, Store) with the client's gold column and notch,
    RP / Blue Essence wallet, player card (224px, XP ring, hover card with rank wings) with the
    client's help / minimize / settings / close icons.
  - `SubNav`: 12px gold sub-tabs from 40px in, sliding underline.
  - `SocialPanel`: "Social" with add friend / friends / search (search swaps in with a fade),
    folders "GENERAL (online/total)" that collapse, offline friends dimmed in the same folder,
    rows reorder with a layout animation; bottom bar with Friends, Missions and the version.
  - `FriendMenu`: the client's right-click menu (invite, message, spectate, profile, note,
    remove/block; Gift and Report dimmed). A left click opens the chat.
  - `ChatWindow` (`stores/chat.ts`): docked bottom right like the client, conversation list,
    messages live from `/lol-chat/v1/conversations`, unread badge on the bottom bar's chat box.
    Spectate (`/lol-spectator/v1/spectate/launch`) is untested.
  - **Profile › Overview** (`features/profile/ProfileOverview.tsx`), measured on the client:
    background splash, hanging banner (level, crest, name, token slots), bottom row Ranked /
    Honor / Mastery Score / Trophy / Banner. The icon, tokens and crest open Customize
    (`profile-studio`, the former Profile Studio) on the matching tab. Profile sub-tabs:
    Overview · Match History ("Karşılaşmalar") · Customize.
  - `ProfileSearch` in the sub-tab row (profile pages): "Player name # Tag" (typing "Name#TAG"
    fills both) looks the player up through the client (`/lol-summoner/v1/alias/lookup`, same
    region) and shows them in Overview, read-only; × goes back to you; Match History opens their
    matches. Honor is only known for yourself. Mastery Score = sum of champion mastery levels.
  - Challenges (`ProfileChallenges.tsx`, `features/profile/challenges/`, page "profile-challenges"):
    sizes, art, texts and rules from the client's own files (2026-12-20), seen with the account's real
    data in a browser, not beside the client's page. `lib/challengeCollection.ts` decides orders, headings
    and the group view. Category data: `/lol-challenges/v1/challenges/category-data`, ids 0–5 (can be
    empty right after the client starts). Title rewards: `/lol-challenges/v2/titles/all`. The
    moving light on a hovered card stands in for the client's film. Ours: "closest to next level",
    the map filter, two more orders, "Only missing" in the requirements window. Own profile only.
  - Ranked (`ProfileRanked.tsx`, page "profile-ranked"): queue select, season name and time left
    (`/lol-seasons/v1/season/product/LOL`, `current-ranked-stats` seasons), days until decay
    (queueMap warnings), next ladder update (`apex-leagues` nextApexUpdateMillis), tier tabs and
    the ladder (rows added 100 at a time while scrolling, names resolved as drawn). A row selects
    the player for the banner; double click or "View profile" opens them in Overview.
  - Page placement in `sections.ts`: Play → lobby / champion select; LoL → Events, Patch Notes;
    Tools → Accounts, Scenario Builder, Discord Presence, Advanced; Missions; Profile → Overview,
    Challenges, Match History, Ranked, Customize; Collection → Collection, Rune Pages, Item Info,
    Champion Info; Loot → Crafting, Mythic Shop; Store; Friends from the social column.
  - Loot › Crafting measured on the client (2026-12-12): 62px category rail (client order, with
    Eternals), 321px list (search 200×32, sort 117), 67px tiles in 4 columns, bottom bar on one
    line ("+ chest", orange essence, keys, chests even at 0, then our Select / Disenchant all as
    icon buttons); the item menu is 250px. The client's Sanctum (Sunak) is left out on purpose:
    it spends bought currency. Mythic Shop is its own page ("mythic-shop").
- **Window sizes** 1024×576 / 1280×720 / 1600×900, saved in settings; the UI zoom is 0.8 / 1 /
  1.25. Full screen was removed on 2026-12-14 (Hexcore runs inside the client's window); an old
  "full" setting opens at 1600×900.
- **Settings modal** like the client's: "HEXCORE / GENERAL" header, left section list with a
  sliding rail, Restore defaults at the top right, OK on the bottom edge.
- **Motion system**: `DURATION`, `useTransition`, `applyReduceMotion` in `motion.tsx`; `Modal`
  (Escape stack, focus trap and restore). ConfirmDialog, the update and Vanguard prompts, the lobby
  invite list, item / augment / champion pickers and the Mythic shop item now use `Modal`.
- Checks on 2026-12-12: typecheck clean, 256/256 tests, i18n 0 missing / 0 unused, `pnpm build`
  OK, `cargo test` 18/18.

- **Client closed** (2026-12-12): the player card shows an empty ring, "The client is closed" and
  "Open the client" (quick sign-in menu); the wallet stays in place with dashes; Collection, Loot
  and Store tabs and the social buttons are dimmed; every page that needs the client shows one
  centred welcome (`ClientWelcome` in `components/league.tsx`) with the saved accounts as tiles.

- **Store, stage 1 of 3** (2026-12-12): the client's sub-tabs (Featured, Champions, Skins, Loot,
  Accessories, Essence Emporium) are views of the `store` page (`view.storeTab`, `storeTabs.ts`,
  drawn by `shell/StoreSubNav.tsx`); the cart is a zustand store (`stores/storeCart.ts`) whose button
  sits where the client has "Buy RP". Left filter column and 4-column tiles copy the client.
  Stage 2 (same day): Essence Emporium = the store catalog's Blue-Essence-only items with an
  inactiveDate (`toEmporiumItems`); tiles open the client's purchase window (`PurchaseDialog.tsx`,
  asks `/lol-purchase-widget/v1/purchasable-item` first; price buttons buy at once, as in the client)
  and after it "Item unlocked!". The maintainer bought a champion with it and it worked.
  Stage 3: Featured from `/lol-store/v1/featured` (carousel banners → their items, the
  whatsnew/featured callouts beside it, Top sellers, Most popular, then everything on sale);
  bundles are bought through the purchase widget like loot. Gifting: the client has no local
  call that sends a gift (its Gift Center talks to Riot's store server directly), so Hexcore
  has no gift flow. Maintainer's decision (2026-12-12): no gift button for now.

- **Penalty notices** (2026-12-16): `lib/accountNotices.ts` turns the client's answers (leaver
  buster, player behaviour, remedy) into notices, `features/notices/AccountNotices.tsx` shows them
  one at a time, never from Match Found to the end of the game. OK tells the client. Penalty cards,
  behaviour warnings, suspensions and the Community Pact are never marked as read by Hexcore: it
  points to the client's own page. Seen only with samples (Debug › Penalty notices); open question:
  the client's own copy of a notice probably stays open under Hexcore.

- **Muting in champion select** (2026-12-16): `features/champselect/mutes.ts`
  (`/lol-champ-select/v1/toggle-player-muted`, list in `muted-players`), the button on a teammate's
  row (`TeamColumn.tsx`), the mark on the portrait. Players are matched by any id, the obfuscated ones
  too (ranked hides names; the chat now shows the player's alias there). A muted player's messages,
  old ones included, leave the chat until unmuted. The "is muted" line is drawn by Hexcore; the client
  posts it to the room as a "celebration" message. Tried only with a mocked client. The client has a
  report button beside it (`csr_*` texts); Hexcore has none.

- **LP after a ranked game** (2026-12-16): `lib/lpChange.ts` reads
  `/lol-ranked/v1/current-lp-change-notification` (only when its gameId is the finished game's),
  `features/postgame/LpChange.tsx` shows it on the end-of-game Progression tab. Tried only with a
  mocked client. The Aegis of Valor (LP bonus or protection) is described in plain words: the
  client's own term for it wasn't found.
- **Party voice** (`features/voice/`, `lib/voice.ts`): the client's microphone button and panel
  (`/lol-premade-voice/v1`), in the social column's bar and in champion select's corner; connect,
  who is in, speaking glow, mute and volume per player, own microphone. Its settings are Settings ›
  Client › Voice. The Riot Client carries the sound. Team voice is off in the client
  (`lol.client_settings.team_voice`), so it isn't here. The data comes from the events themselves
  (`useLive`): levels change too often for a debounced refetch. The patch and version now stand on
  two lines to make room. Debug › Voice chat is a sample that sends nothing. Tried only with a
  mocked client: no real channel was joined, and whether the `self/…` settings calls are kept was
  not checked (the client's own settings page writes through `/lol-settings` instead).
- **Recently played players** (`lib/recentPlayers.ts`, `hooks/useRecentPlayers.ts`): the client's list
  (`/lol-match-history/v1/recently-played-summoners`) in its two places: Add friend (without friends,
  blocked players and those with a request; the ones you honored first; right-click for the menu) and
  the party's invite window. Riot's own switches for each place are honoured; `RecentlyPlayedDisabled`
  in `LcuSocial` is on but the client's code never reads it. No real request or invite was sent.
- **Service status** (`lib/serviceStatus.ts`, `features/status/ServiceStatus.tsx`): the client's button
  between Play and the tabs, shown only while Riot has messages (`/lol-service-status/v1/ticker-messages`)
  or the client is closing for maintenance (`/lol-shutdown/v1/notification`, with a countdown). Opens
  by itself when red, but not in champion select or a game. Sample in the Debug window (press again to
  end it). Not seen with a real message yet.

- **Level-up celebrations** (`lib/celebrations.ts`, `features/celebrations/`): champion mastery,
  overall challenge level and honor, on the client's full-screen frame with its own art, videos and
  timing, one at a time and only in the phases the client shows each. Smaller honor news is a toast.
  Notices are taken from the websocket event, as the client under Hexcore marks a challenge one seen
  at once; shown ones are remembered (`hexcore.celebrations`). Hexcore acknowledges honor and
  challenge ones on OK. No sound of ours: the client should play its own underneath (not heard yet).
  The client's lottie extras are left out. "Level-up celebrations" in the Debug window is a sample
  that sends nothing. Tried only with a mocked client, not with a real level-up.

## Not done yet / open decisions

**Differences from the client, found in its own scripts (2026-12-16), nothing decided yet:**
- The end-of-game Progression tab: done 2026-12-20.

1. **Branding** (emblem of 2026-12-20): a gold hexagon with a carved H round a glowing hextech core
   (our own model, no Riot logos), rendered by following light in `scripts/logo/emblem.html`.
   `python scripts/make-logo.py --render` opens it; "Render and save" there writes the two renders
   (`emblem.png`, and `emblem-small.png` with a bolder letter for 48 px and less) and then every file:
   `src/assets/logo*.webp`, all of `src-tauri/icons`, and the plugin button's `MARK`. Without
   `--render` it makes the files again from the saved renders. The opening's 3D scene
   (`src/shell/splash/coreScene.ts`) builds the same shapes: change both together. `build.rs`
   re-embeds the icons whenever that folder changes.
2. **Top icons**: done, the client's own pictures, order and groups (0.4.0).
3. **Updates**: code and releases live in one public repo, `cenkberber-tr/hexcore`; the updater
   reads `releases/latest/download/latest.json` there. The signing key matching tauri.conf's
   pubkey is `%USERPROFILE%\.tauri\hexcore.key` (with `hexcore.key.pub`), where
   `scripts/release.mjs` looks for it.
4. **Riot**: the "not endorsed by Riot Games" notice stands in the README and in About. Riot's current rules on the name and
   assets weren't gone through.
5. Old badges (Live in champion select, unread patch, update available, Scenario "Beta") are not
   shown anywhere yet.
6. The profile hover card could not be checked with simulated mouse moves; check it by hand.
7. `docs/KULLANIM.md` follows the current layout (2026-12-27); `docs/SECURITY.md` had its last full review for 1.6.2, only additions since.

## Maintainer's list (2026-12-12)

The maintainer's notes, with client screenshots sent in chat. Ticked as they land.

- [x] App icon: a new Hexcore mark in our theme, inspired by the hextech core art they sent.
- [x] Hover cards (own and friends) a bit taller, like the client's; offline friends get the same
      information (background art too).
- [x] Profile › rank hover (2026-12-12, `features/profile/RankPopup.tsx`): the client's popup above
      the rank: Solo/Duo, Flex, 5v5 (highest first; "[P]" while provisional), wins and LP, and
      last season's rank in its own column. TFT and Double Up left out.
- [x] Top bar: drop the Missions and Profile icon tabs (profile = the player card, missions = the
      bottom bar button).
- [x] F5 was the only key shortcut then (F1 and F2 since 0.4.0); every development action (samples, reload, reset window) is in the dev app's Debug window (opened from Settings › Client and data).
- [x] Player card: hovering the status line opens the status menu (client), not "View profile".
- [x] Overview: the gap by the social column was the reserved scrollbar strip; full-bleed pages
      (`FULL_BLEED` in `App.tsx`: profile pages, loot, home event pages) no longer reserve it.
- [x] (Built, without gifts, Buy RP and the Account page: Riot's store server refuses programs.) Store like the client's: Featured, Champions, Skins, Loot, Accessories, Essence Emporium
      (Blue Essence shop, its filters, sort menu, purchase dialog and "Item unlocked"), gifting
      flow (recipient, gift type, gift, confirm). Never buy anything while testing.
- [x] Collection sub-tabs (2026-12-12): the sub-tab row is the client's ten tabs
  (`shell/CollectionSubNav.tsx`, `features/collection/collectionTabs.ts`); Runes and Items open
  their own pages, the rest are views of the Collection page. Champion Info moved to Tools.
  New Spells tab and the Emotes "Reactions" view (slots EMOTES_START / FIRST_BLOOD / ACE /
  VICTORY, names taken from the client's rcp-fe-lol-collections script). Framed totals with
  rarity and Legacy counts, client tile sizes and columns, purchase-year groups, champion cards
  with loading art and mastery. Known differences: the client counts 41 game-mode "Classic"
  skins (ids 60xxx301) that Hexcore leaves out on purpose (59 vs 18; maintainer: no Classic or TFT
  content, LoL only). Icons and emotes count like the client: the starter icons 0–29 and free
  emotes (inventory "owned: false", not rentals) are yours, and the emote list is the catalog
  items with a price plus what you own (97 icons, 26/182 emotes, same as the client).
- [x] Bottom bar: the patch number centred, the Hexcore version at the bottom right.
- [x] Friend folders: right-click menu with Rename and Delete.
- [x] Play button like the client's (2026-12-12, `.play-frame` / `.play-btn` in `index.css`):
  dark 35px frame round logo and button, 118×26 chevron with a teal edge and grey face; hover
  fades in a teal face, glows the edge and logo and runs one light sweep; press shrinks it.
- [x] LoL home page like the client's (2026-12-12): no sub-tabs; the client's left menu
  (`features/home/HomeRail.tsx`, from `/lol-activity-center/v1/content/client-nav`) with
  Hexcore's Patch Summary first and Patch Notes last; the client's pages open as `home-event`
  (`HomeEventPage.tsx`, `/lol-activity-center/v1/content/{tabId}`): picture behind menu and page
  (`HomeBackdrop`), supertitle, time left, title, text, buttons; skin pages turn through their
  skins. Buttons: "Play Ranked" preselects the queue on Create Lobby, skin buttons open the
  skin's purchase window in the Store (`view.storeItem`), links open in the browser, Sanctum
  buttons are left out. Unseen pages get a dot (`stores/homeSeen.ts`). No video URLs in the data.
- [x] Settings › About: About first, open-source licences below.
- [x] Bottom bar: a Discord Presence button (Discord icon) after Missions.
- [x] Loot reroll crafter like the client's (2026-12-12, `features/loot/RerollCrafter.tsx`): the
  ring, the sealed orb and the three-slot shelf, drawn with the client's own see-through videos
  (`reroll_crafter/` on CommunityDragon: rings in/loop/full, inner plate, button closed/active/
  hover/pressed/deactivate, pulse when a shard goes in, whirlpool while crafting), each anchored
  on the ring's centre. As in the client's CSS and state machine: the inner plate turns once every
  12 s, the swirl plays in every idle state, the orb opens once (hover/press only swap its glow),
  crafting plays the out clips. Picked shards show "1 (-1)" and fill the slots in picking order; the orb
  still asks for confirmation (the client doesn't). Reduce motion: videos stand still, one-off
  clips skipped. Not tested: an actual reroll (it spends shards).
- [x] Update screen and "Report a problem" (0.4.0).
- [x] Blue, orange and mythic essence icons (2026-12-12): `ESSENCE_ICON` / `essenceIconOf` in
      `lib/assets.ts` (the client's top-bar BE and RP, the loot tray's Orange Essence, the store's
      Mythic mark) used by the Store, Loot bar, Mythic Shop, Accounts and Overview (icon + amount,
      name in the tooltip).
- [x] Profile and shell pass (2026-12-12):
      - The top bar overlays the page column (see-through, blurred); pages' pictures run under it.
      - Profile › Match History (`ProfileMatches.tsx`) is the client's "Recent games (last 20)":
        `/lol-match-history` + map skin names from `/lol-maps/v2/maps`; rows open the game in
        Player Lookup, now its own icon tab left of Collection.
      - Overview: the client's backdrop (full splash, its mask, 80 %), banner skins from
        `regalia.json` (summary `bannerId`), the equipped banner flag, the emblem hover light.
      - Friend cards read crest, best rank, crystal and title from the client when offline.
      - Players with no background show their top mastery champion (`useProfileBackground`).
- [x] English names keep "I": no Turkish "İ" when upper-casing (e.g. "RİOT POİNTS"). Fixed in the
      Store; other uppercase labels need `english()` from `components/EnglishWords.tsx` as found.
- [x] Sub-tab bar transparent, so art and the hextech smoke show through. (The smoke does; page art
      still starts under the bar.)
- [x] Windows 11: no rounded window corners in windowed full screen.
- [x] Overview: the name says "Click to copy" on hover and copies; a copy button by the pencil.
- [x] Challenges show 0 instead of "none" while loading.
- [x] Ranked tab: the title block tidied: one-line queue picker, season and time left, and on the
      right two aligned lines (Decay in · days ?, Ladder update · clock).
- [x] Profile studio: Icons and Backgrounds open filtered to owned items.
- [x] Animations everywhere, honouring Reduce motion (now a rule in `CLAUDE.md`).
- [x] Friends list menu like the client's (2026-12-12, `SortMenu` in `shell/SocialPanel.tsx`):
      Alphabetical / By status, group games and servers, Riot Mobile, offline. They are the
      client's own chat settings (`/lol-chat/v1/settings`: sortBy, chatGBG, chatGroupMobile,
      chatGroupOffline); the client then puts friends in meta folders itself (`displayGroupId`,
      `isMetaGroup` folders OFFLINE / MOBILE / LOL / other games), which the list follows.
- [x] Sign-in screen and Accounts (2026-12-13):
      - The client-closed screen is the old client's login layout (`shell/ClientClosedScreen.tsx`):
        animated skin backdrop that picks new Ultimate/Exalted/Mythic skins from CommunityDragon
        by itself and turns every 30 s with a countdown ring (`lib/loginBackdrop.ts`), the
        Hexcore mark top-left (the splash glides onto it), a sign-in panel with username and
        password ("Save account" saves it to the saved accounts; `accounts_login_typed` in Rust), quick
        sign-in (4 accounts) and "Other accounts", which grows the panel into the full list.
      - Accounts is a dialog (`features/accounts/AccountsDialog.tsx`) from the account button;
        a list opened on the sign-in screen stays with that screen (`fromSignIn`).
      - Accounts list: card grid with rank crests, search, sort (custom / last signed in /
        rank / name), dimmed accounts without a password, hover tools, drag to reorder with a
        ghost preview, one joined icon toolbar.
      - After a sign-in, "connected" is held back until the summoner (and chat, ≤ 8 s) answer
        (`hooks/useLcuBridge.ts`), so pages don't load into the client's early 401/404s.
