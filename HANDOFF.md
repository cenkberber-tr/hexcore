# HANDOFF — where Hexcore stands (2026-12-12)

Read `CLAUDE.md` first (commands, layout, motion, invariants, the 1:1 client goal). This file is
the current state and what comes next.

## Current state

- **0.1.0.** `git init` done, nothing committed yet. Crate `hexcore`, identifier
  `app.hexcore.desktop`, storage names `hexcore.*`, account export format `hexcore-accounts`.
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
  - Challenges (`ProfileChallenges.tsx`, page "profile-challenges"): crystal ring + categories on
    the left; category header and bar (`/lol-challenges/v1/challenges/category-data`, ids 0–5),
    search, sort, level chips (filters) and capstone group rows with sub-group icons (click opens
    the group) or cards. Group order copies the client: newest first, x10000 groups last. Title
    rewards come from `/lol-challenges/v2/titles/all` (challengeTitleData). Own profile only.
  - Ranked (`ProfileRanked.tsx`, page "profile-ranked"): queue select, season name and time left
    (`/lol-seasons/v1/season/product/LOL`, `current-ranked-stats` seasons), days until decay
    (queueMap warnings), next ladder update (`apex-leagues` nextApexUpdateMillis), tier tabs and
    the ladder (rows added 100 at a time while scrolling, names resolved as drawn). A row selects
    the player for the banner; double click or "View profile" opens them in Overview.
  - Page placement in `sections.ts`: Play → lobby / champion select; LoL → Overview, Patch Notes;
    Tools → Accounts, Scenario Builder, Discord Presence, Advanced; Missions; Profile → Overview,
    Challenges, Match History, Ranked, Customize; Collection → Collection, Rune Pages, Item Info,
    Champion Info; Loot → Crafting, Mythic Shop; Store; Friends from the social column.
  - Loot › Crafting measured on the client (2026-12-12): 62px category rail (client order, with
    Eternals), 321px list (search 200×32, sort 117), 67px tiles in 4 columns, bottom bar on one
    line ("+ chest", orange essence, keys, chests even at 0, then our Select / Disenchant all as
    icon buttons); the item menu is 250px. The client's Sanctum (Sunak) is left out on purpose:
    it spends bought currency. Mythic Shop is its own page ("mythic-shop").
- **Window sizes** 1024×576 / 1280×720 / 1600×900 / full screen, saved in settings; the UI zoom
  is 0.8 / 1 / 1.25, and in full screen it fits the monitor. All four tested in the running app.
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

## Not done yet / open decisions

1. **Branding** (2026-12-13): the Hexcore mark is a hextech core of our own (gold-framed blue
   facets round a glowing hexagon; no Riot runes or logos): `src/assets/logo.svg` (app icon, Play
   button, client-closed screen) and `logo-glow.svg` (with its halo, for the splash). The icon set
   is `pnpm tauri icon src-tauri/icons/source.svg`: logo.svg framed tighter (viewBox
   72 72 368 368) so the mark fills the taskbar and tray icons (delete the android/ios folders
   it adds). `build.rs` re-embeds the icons in the exe whenever that folder changes.
2. **Top icons**: the client's first two icon tabs are Events (cards) and Clash (laurel with a
   sword); lucide stand-ins for now, left for later by the maintainer.
3. **Updates**: code and releases live in one public repo, `cenkberber-tr/hexcore`; the updater
   reads `releases/latest/download/latest.json` there. The signing key matching tauri.conf's
   pubkey is still in `%USERPROFILE%\.tauri\` under its earlier file name (with its `.pub`);
   `scripts/release.mjs` expects `hexcore.key`: rename the pair (or set
   TAURI_SIGNING_PRIVATE_KEY_PATH) before the first release.
4. **Riot**: before a public release, add a "not endorsed by Riot Games" notice and check Riot's
   current rules on the name and assets.
5. Old badges (Live in champion select, unread patch, update available, Scenario "Beta") are not
   shown anywhere yet.
6. The profile hover card could not be checked with simulated mouse moves; check it by hand.
7. `docs/SECURITY.md` and `docs/KULLANIM.md` still describe the old layout.

## What to work on next

Go page by page with the maintainer's screenshots: move each page's contents to where the client
shows the same thing (e.g. the Collection page's own tabs become Collection sub-tabs, Match History
looks like the client's), each with the shared motion pieces.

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
- [x] Ctrl+Up / Ctrl+Down step through the four window sizes, as in the client.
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
  Hexcore's Overview first and Patch Notes last; the client's pages open as `home-event`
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
        password ("Remember me" saves the account; `accounts_login_typed` in Rust), quick
        sign-in (4 accounts) and "Other accounts", which grows the panel into the full list.
      - Accounts is a dialog (`features/accounts/AccountsDialog.tsx`) from the account button;
        a list opened on the sign-in screen stays with that screen (`fromSignIn`).
      - Accounts list: card grid with rank crests, search, sort (custom / last signed in /
        rank / name), dimmed accounts without a password, hover tools, drag to reorder with a
        ghost preview, one joined icon toolbar.
      - After a sign-in, "connected" is held back until the summoner (and chat, ≤ 8 s) answer
        (`hooks/useLcuBridge.ts`), so pages don't load into the client's early 401/404s.
