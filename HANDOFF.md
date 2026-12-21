# HANDOFF — where Hexcore stands (2026-12-20)

Read `CLAUDE.md` first (commands, layout, motion, invariants, the 1:1 client goal). "Start here"
is the current state and what comes next; everything below it is the record of earlier work.

## Start here

### 0.1.1 (2026-12-21)
- **New setup window** (`setup/`), see CLAUDE.md. Tried in a real terminal as "Hexcore Test": install, uninstall, and an update with the arguments
  the updater gives. Not tried: attaching with a real administrator approval; the update from a published 0.1.0 is first tried by the maintainer.
- **Blank or missing parts of the screen inside the client** (reported by the maintainer and several
  friends). The client's browser stops drawing a page whose layers pass 512 MB and writes "tile memory
  limits exceeded" to `debug.log` in the client's folder. Filling that budget by hand gives the same
  kind of picture; **what fills it in real use is not known**. Ordinary pages use 20 to 80 MB, and long
  tours, minimizing and window sizes didn't bring it on. `src-tauri/src/drawing.rs` watches the line,
  `src/host/drawGuard.ts` redraws (then reloads) and writes what was on screen to `Hexcore.log`:
  ask for that log when it is reported again.
- **Password boxes** (`components/PasswordInput.tsx`): Caps Lock note and an eye button.
- **Import accounts** takes any "<program>-accounts" file with our layout (`parse_export` in `accounts.rs`).
- Dragging is off everywhere but friend rows; only chat text can be selected.
- **Background smoke** is a shader now (`components/layout/smoke.ts`, `BackgroundSmoke.tsx`), 560 px wide
  at most and 30 frames a second: 0.2 ms a frame on an RX 7600 XT. Not tried on integrated graphics.
- **Opening sounds** (`shell/splash/sound.ts`): five files made by `scripts/opening-sounds.mjs` (all synthesized),
  each started when the scene has drawn its moment; Settings › Appearance › Opening sounds. When leaving, the
  plugin keeps the unseen frame for 1.3 s so the last sound can ring out.
- **Waiting for the client**: the plugin's start cover (`showCover`) has turning frames, sparks and a line
  that says what is waited for; the sign-in panel's waiting state matches it.
  Smoke, sounds and this cover were tried in the dev app through a real sign-in and client start (2026-12-21):
  cover, opening and pages follow each other without a gap, and the maintainer approved them.

### Session handoff (2026-12-19): continuing from another Claude account
The maintainer moved to another Claude account. That account starts with no memory of earlier
sessions, so everything needed to go on is in `CLAUDE.md` and this file. Read both first.

- **Git:** work is on `main`; `git status` and `origin/main` show what is not committed or pushed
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
  clicks on the version in Settings › About open a box for the developer tools' code word (`stores/developer.ts`); early bench cards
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
  the list, the record and KDA under the meters, and "Analyse in Player Lookup" in the window.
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
- The **Debug window** (the bug button at the top left of the dev app) has samples for most of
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
- Clash: Hexcore has no Clash page, so the event hub button is missing.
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
  account **XLR8** when several are listed. Never type passwords. Also:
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
- **Pengu plugin:** its source `pengu/hexcore-bridge/index.js` is copied in at every app start;
  the client picks it up only when its page reloads after that, so start the app, then restart it
  once more. The plugin only displays and passes shortcuts and sounds; automation stays in Hexcore.
- The client's own scripts, strings and art are on CommunityDragon
  (`raw.communitydragon.org/latest/plugins/rcp-fe-lol-*`). Its Turkish wording is the model for
  `tr.json`.


### Git and releases
- All work is on **`main`**, pushed to `origin`. The `lobby-leftovers` branch was merged and is gone.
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

### To do, in order
1. Collection: Icons, Wards, Chromas and Finishers now follow the client (`CollectibleTab.tsx`,
   `lib/collectionGroups.ts`; tried with sample data only, putting an icon or finisher
   on not yet tried in the live client). Spells has no difference. Items is the client's item set
   manager now (`features/item-sets/`, `lib/itemSets.ts`), with Hexcore's own "Recommend a set"
   (`recommendedBlocks` in `lib/itemAdvice.ts`); Item Info moved to Tools. Tried with
   sample data only: no set was saved in the live client, and no set made from real OP.GG data.
   - The LoL tab's Overview page is removed (`features/dashboard/`); Patch Summary
     (`features/home/PatchSummaryPage.tsx`, `lib/patchSummary.ts`, `hooks/useMyPlay.ts`) took its
     place: your champions and items against the official notes, buffed or nerfed by their numbers.
   - Attach (`lib/clientIntegration.ts`) restarts the client's window process
     (`kill-and-restart-ux`) so Hexcore goes straight into the open client; in a queue pop, draft
     or game it waits until that is over. Not yet tried in the live client.
2. The maintainer tries honor voting, the in-game screens and the end-of-game screen after real
   games; fix what they report.
3. The Progression tab of the end-of-game screen: built, to be checked after a real game.
4. Style debt, to agree on before starting: about 1100 hard-coded colour classes (109 colours) to
   named colours; about 1400 pixel text sizes to a small named scale; very large files
   (`externalProfile.ts` 4000 lines, `PlayerLookupPage.tsx`, `PlayerProfileWidgets.tsx`) split when
   those pages are worked on.
5. Still to check by hand: the Quit dialog from the tray, and the window painting only partly after
   the administrator (UAC) prompt, if it happens again.
6. Older open items: "Not done yet / open decisions" and the unticked boxes in the list below.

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
2. **Top icons**: the client's first two icon tabs are Events (cards) and Clash (laurel with a
   sword); lucide stand-ins for now, left for later by the maintainer.
3. **Updates**: code and releases live in one public repo, `cenkberber-tr/hexcore`; the updater
   reads `releases/latest/download/latest.json` there. The signing key matching tauri.conf's
   pubkey is `%USERPROFILE%\.tauri\hexcore.key` (with `hexcore.key.pub`), where
   `scripts/release.mjs` looks for it.
4. **Riot**: before a public release, add a "not endorsed by Riot Games" notice and check Riot's
   current rules on the name and assets.
5. Old badges (Live in champion select, unread patch, update available, Scenario "Beta") are not
   shown anywhere yet.
6. The profile hover card could not be checked with simulated mouse moves; check it by hand.
7. `docs/SECURITY.md` and `docs/KULLANIM.md` still describe the old layout.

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
- [x] F5 is the only key shortcut for now; every development action (samples, reload, reset window) is in the dev app's Debug window (bug button, top left corner).
- [x] Player card: hovering the status line opens the status menu (client), not "View profile".
- [x] Overview: the gap by the social column was the reserved scrollbar strip; full-bleed pages
      (`FULL_BLEED` in `App.tsx`: profile pages, loot, home event pages) no longer reserve it.
- [ ] Store like the client's: Featured, Champions, Skins, Loot, Accessories, Essence Emporium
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
- [ ] Update and error-report system: to be discussed in detail first.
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
- [ ] Animations everywhere, honouring Reduce motion.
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
