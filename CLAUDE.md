# CLAUDE.md — Hexcore

**Hexcore**, v0.4.3 (beta): a Windows desktop companion for League of Legends. "Hex" is Hextech, "core" a
lean core client: the original client is heavy, Hexcore is the light one. Hexcore is its only name:
no earlier name appears anywhere (code, UI, docs, import formats).
Tauri v2 (Rust) + React + Vite + Tailwind CSS + TypeScript. It talks to the League client (LCU) and the
Riot Client on this computer, to Riot's regional match history service (SGP), and to OP.GG and U.GG.

The maintainer writes Turkish (informal "sen"): reply in Turkish, concisely. Code, comments, commit
messages and this file are English. UI strings are English keys translated in `src/i18n/tr.json`.

Current state, recent work and what to do next: see `HANDOFF.md`.

## The goal: the client's layout, 1:1

Hexcore copies the League client's layout as closely as possible, so players' muscle memory works
and familiar menus are where they expect them; our features improve on what is there. Before placing
anything, ask where the real client puts it. The maintainer sends client screenshots when needed.
**Take sizes, colours, motion, texts and rules from the client's own files, never by eye** (the maintainer's rule, 2026-12-31):
`https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-<part>/global/default/rcp-fe-lol-<part>.css` and `.js` (navigation, social,
profiles, collections, shared-components…; `trans.json` for texts). Then compare pixels with a client screenshot: a rule in the
CSS may not apply where you think. What we added on purpose stays.
**Not its flaws** (the maintainer's rule, 2026-12-31): where the client itself looks broken (crooked, crowded, out of line), keep its layout and put that part right our own way.

- The UI is laid out for **1280×720** (the client's default) and the whole webview is zoomed with
  the window (`src-tauri/src/window.rs`, `apply_zoom`): measure client screenshots at 1280×720 and
  use those pixel sizes as they are.
- The shell is `src/shell/`: `TopNav` (Play button, text tabs, icon tabs, wallet, player card and
  window buttons), `SubNav` (sub-tabs), `SocialPanel` (friend folders). `sections.ts` says which
  top tab and sub-tab every page sits under; a test checks every page is placed once.
- Window sizes are the client's 1024×576, 1280×720, 1600×900 (Settings › App and data;
  `window_set_size` falls back to the largest size that fits the screen). No full screen: Hexcore
  mostly runs inside the client's window.
- Quitting (the X, the tray's Quit) closes Hexcore only, as Rose does: the client stays open, Hexcore
  plays its way off the client's own screens (`src/shell/ClientTransition.tsx`), and the Pengu
  plugin lays Hexcore over them again when it starts. The plugin reloads them only after a crash.
- Missions are the client's Objectives window (`features/missions/ObjectivesDialog.tsx`), opened from the bottom bar, not a page.
- The event pass is the client's own page, seen and clicked through an opening in Hexcore's view (`features/pass/`, "The client's own page
  through Hexcore" in the plugin): never copied. What opens over it is found by itself (`floats.ts`); what stands behind the pages gets `data-behind`.
- Keys: F5 (reload the UI), F2 (out of the client and back in, `stores/attachment.ts`) and F1 (Hexcore's view aside at once and back, also when it is stuck: `host/peek.ts` and the plugin) and Ctrl+Up / Ctrl+Down (one window size larger or smaller, the client's own when inside it: `lib/windowStep.ts`) are the only shortcuts; the player can choose other keys for F2 and F1. Tab goes only between the text boxes of a form or dialog (`src/host/tabKey.ts`), and only text boxes show a focus border. Development-only actions (samples of
  champion select, Match Found, in-game, end of game, honor) go in the Debug window
  (`src/shell/DebugDialog.tsx`, opened from Settings › App and data: always in the dev app, with the
  code word in a release; there is no floating button), never on a key. Its Diagnostics tab has the connections and the log, its API Console any request to the client.
- Settings are one modal (`features/settings/SettingsDialog.tsx`, opened with `openSettings(section?, settingId?)`) and the only
  place for settings: three tabs (Hexcore, the client's, the game's), their sections in `settingsIndex.ts`, one search over all.
  Hexcore's sections are in `features/panel/` and `features/settings/`, their groups and rows made of `panel/ui.tsx`. No
  "frequently used" section: each setting has one place. Except automation (the maintainer's wish): the same switches (`client-tools/AutomationPanel.tsx`)
  are a list in Settings, a page under Tools with Trolls on it (`features/automation/`), and in champion select only what the mode has.
- Statistics (Profile Analysis) stand on panels with a background, in an even grid, with charts and bars.
- Hexcore is wholly free: every feature is open to everyone. No premium, codes, tiers or admin-only parts.
- Colours: use the Tailwind tones (`gold-*`, `teal-*`, `hex-*`) or `rgb(var(--gold-2))`, never their hex codes:
  themes move the variables (`src/lib/themes.ts`, `src/index.css`). The client's interface pictures are coloured by a
  filter (`src/lib/themeArt.ts`) that finds them by itself; one with content on top goes in `ArtBack`, one the filter
  misses gets the class `theme-art`, one that must keep its colours `own-art`.

## Motion

Every change animates briefly; nothing switches instantly, and everything honours Reduce motion
(`applyReduceMotion` sets framer's `skipAnimations` and `html.reduce-motion` zeroes CSS
transitions). Use the shared pieces in `src/components/motion.tsx` (durations in `DURATION`,
`useTransition`, Pop, Collapse, AutoHeight, FadeSwitch, `layoutId` rails) and for dialogs
`Modal` (`src/components/Modal.tsx`) or `MorphDialog` (a card that grows into a dialog). Never
hand-roll a `fixed inset-0` overlay. Layers: dialogs z-120 < dropdowns/popovers 150 < toasts 180 <
tooltips 200.

## Commands

Windows, PowerShell 5.1: no `&&` / `||`; chain with `;` and check `$LASTEXITCODE`.

| Task | Command |
|---|---|
| Dev app | `pnpm tauri dev` (`src/` edits hot-reload; Rust changes need a restart) |
| Type check | `pnpm typecheck` |
| Tests | `pnpm test` |
| Translations | `pnpm i18n:check` (`node scripts/check-i18n.mjs --prune` deletes unused keys) |
| Bundle | `pnpm build` |
| Rust check | `cargo check --no-default-features` in `src-tauri/` |
| Flicker check | `node scripts/check-flicker.mjs [screen…]`: films every screen inside the client in the hardest case. The client open and in front, a few minutes. Only when the maintainer reports a flicker, no longer before releases (their word, 2027-01-01) |
| The maintainer's own copy | `node scripts/release.mjs --local` (an installer that never looks for updates) |
| The farewell version | `node scripts/release.mjs --farewell` (one page, then it removes Hexcore: `src/farewell/`, `src-tauri/src/farewell.rs`) |
| Signed release | `pnpm release` (see `scripts/release.mjs`); none since 2027-01, only if the maintainer opens Hexcore to everyone again |
| Try a release build | `pnpm tauri build --no-bundle`, then `src-tauri/target/release/hexcore.exe`, own window and inside the client. **Before every release:** the page rules (CSP) hold only there, the dev app has none |

Before reporting work as done: `pnpm typecheck; pnpm test; pnpm i18n:check; pnpm build` (plus
`cargo check` after Rust changes), and report what each run actually returned.

pnpm is pinned to 12.26.0 (`packageManager`); another pnpm version rebuilds `node_modules`.
The version (0.4.3) lives in three places that must match: `package.json`, `src-tauri/Cargo.toml`,
`src-tauri/tauri.conf.json`.

Versions are MAJOR.MINOR.PATCH and each release moves exactly one part up by one, the lower
parts back to 0: MAJOR a new generation of the app, MINOR quality and feature updates, PATCH
bug-fix releases. Every release gets its notes at the top of `src/lib/changelog.ts` (shown in
the version notes dialog, which opens on the new version after an update); a test and
`scripts/release.mjs` refuse a version that breaks the rule or has no notes.

The setup window is ours (`setup/`, a small Rust program that draws itself, EN/TR texts in
`words.rs`, art from `scripts/setup-art.py`). `scripts/release.mjs` appends Tauri's NSIS installer to
it and signs the whole; the window runs that unseen (`/S`), attaches Hexcore to the client, shows
updates (the updater's `/P /UPDATE`) and is the uninstaller's window. The NSIS template with our
changes marked "Hexcore" is in `src-tauri/installer/`; its own pages are no longer seen.
After a Tauri CLI upgrade, compare the template with the new one. Test installs from a real terminal,
not from an agent's shell: that one can see a private AppData and registry.

## Layout

- `src/shell/`: the client-style frame (see above).
- `src/features/<page>/`: one folder per page or screen: `accounts`, `automation`, `champions` (the champion's card), `clash`,
  `client-tools` (game select, lobby), `champselect`, `readycheck`, `ingame`, `livegame`, `postgame`, `honor`, `celebrations`, `collection`,
  `home`, `items`, `item-sets`, `lookup` (Profile Analysis), `loot`, `matches`, `missions`, `pass`, `patchnotes`, `profile`, `runes`,
  `scenario`, `settings`, `panel` (Hexcore's settings), `trolls`, and the small `discord`, `notices`, `report`, `status`, `voice`.
- `src/components/`: shared UI. `ui.tsx` (Panel, Tabs, Select, ConfirmDialog…), `league.tsx`
  (SummonerIcon, ChampionIcon), `RequiresClient.tsx`, `PlayerMenu.tsx` (right-click on a player: every name gets `playerMenu()`), `motion.tsx` (Collapse, FadeSwitch, AutoHeight),
  `QuickSignIn.tsx`, `layout/` (tooltips, toasts, logo, backgrounds).
- `src/lib/`: logic and data. `lcu.ts` (client calls), `externalProfile.ts` (OP.GG / U.GG; its readers are in `external/`),
  `matchAnalytics.ts` (SGP pages, match detail cache), `seasonMatchLoader.ts` (a player's season from
  all sources), `matchStore.ts` (season matches kept in IndexedDB), `champSelectLogic.ts`, `dodge.ts`,
  `laneMeta.ts`, `profileActions.ts`, `assets.ts` (CommunityDragon URLs).
- `src/stores/` (zustand, many persisted), `src/hooks/` (`useLcuQuery`, `useAutomationEngine`…).
- `src/lib/__tests__/`: vitest suites.
- `setup/`: the setup, update and uninstall window.
- `src-tauri/src/`: Rust commands (`commands.rs`, `accounts.rs`, `lcu/`, `riotclient.rs`…).
- `docs/`: user guide (`KULLANIM.md`, Turkish) and `SECURITY.md` (what the app talks to). Keep
  `SECURITY.md` in step when a new outside service is added.

Components never import each other in a circle: one save then sends the dev app round for ever (`noImportCircles.test.ts`).
What a page shares with its parts goes in a file of its own (`play/queueInfo.tsx`, `widgets/shared.tsx`).

## Working agreements

- The maintainer tests page by page in their own dev app and sends screenshots. The window opens
  at 1280×720; screenshots may be downscaled, so compare proportions, not raw pixels.
- For a page review: propose a short numbered list (bugs, layout and look, animations), wait for the
  go-ahead, implement, test in the running app, then report.
- **Always work on `main`, and only on `main`** (the maintainer's rule, 2026-12-31): no other branch, no worktree, in this
  folder or in a cloud or project session. If a tool puts you on a branch of its own, say so and don't build on it.
  Before starting, `git fetch` and check that you are on the newest `main`: work once went on from the published 0.3.4
  because 0.4.0 hadn't been pushed. When `main` has commits GitHub doesn't, say so, as other sessions start from GitHub.
- Commit only when asked, push only when asked.
- **Hexcore goes on only on the maintainer's computer** (their word, 2027-01-02). Builds don't look for updates unless made as a public release (`src/lib/edition.ts`).
  The farewell version removes Hexcore ten seconds after it opens, without asking again: its update note says so first, and must. What the player saved stays unless they tick the box.
- Changes apply instantly where possible (no Apply/Reset-all footers); a Reset button only where it
  restores the real value.
- Smooth, short animations; no jumps, flicker or empty gaps.

## Invariants and pitfalls

1. **No native `<select>`**: use `Select` from `src/components/ui.tsx`. Don't write that tag even in
   `.tsx` comments: `noNativeSelect.test.ts` scans source text.
2. **Never show "SGP" in the UI**: Riot SGP data is shown as "Client" / "İstemci".
3. **Turkish copy**: use the Turkish client's own terms, word for word (its texts: CommunityDragon `plugins/rcp-fe-*/global/{default,tr_tr}/trans*.json`; abilities, runes and items: the game data), never a translation of the English name; keep English gameplay terms (Diver, Burst,
   Peel, Tank…) in champion select explanations. The League client is "istemci" in Turkish and
   "client" in English, never "League" or "LoL" ("İstemciyi aç", "The client is closed"); proper
   names (League of Legends, League of Graphs) stay.
4. **i18n keys** are double-quoted string literals inside `t("…")` / `tk("…")` (the checker only finds
   those). `tk()` for module-level constants, `t()` at render time. New text needs a `tr.json` entry. One English
   text with two translations: `t("Objectives##window")`, the part after `##` is never shown.
5. **PUUIDs differ per provider** (LCU/SGP vs OP.GG vs U.GG, plus synthetic `ext:name#tag`). Resolve
   with `resolveOpggPuuid()` before `opgg_v3_*`; match players with `findMyParticipantInDetail()`;
   match games across sources with `sameExternalMatch()` (OP.GG uses hashed ids and end times).
6. **Unowned things go through chat presence** (`/lol-chat/v1/me`): the real profile rejects unowned
   icons, titles and tokens, and the client resets presence on restart. Keep the "outside Riot's
   rules, use at your own risk" notice wherever such an option is offered.
7. **Challenge preferences** share one endpoint: `updateChallengePrefs` re-sends tokens, title,
   banner accent, crest and prestige level every time, because omitted fields are reset.
8. **Dodging**: the client's own quit call first. Where the server refuses it (modes without a quit
   button, e.g. ARAM: Mayhem), the client is closed gracefully with `/process-control/v1/process/quit`
   (it signs out, which ends champion select) and stays closed: Hexcore's window comes back with the sign-in screen. Never kill the processes for it: without
   the sign-out the game starts and the player joins late or AFK.
9. **Heavy pages**: nothing that stays on screen may animate without an end by painting (box-shadow, filter, background): a 6 px dot cost most of a core. long lists draw a row when it comes near (`useNear`); a clock redraws only what
   shows it, never a whole screen; pages kept behind the open one must not redraw. SGP pages are trimmed in Rust to the fields the app reads; season progress is
   throttled; the match list is memoized and needs stable props (`useStableCallback`,
   `useStableList` in `PlayerLookupPage.tsx`).
10. **Portaled dropdowns** that close on window scroll must ignore scrolls inside themselves.
11. **Encoding**: files are UTF-8 with LF (see `.gitattributes`). In PowerShell use `-Encoding UTF8` or
    `[IO.File]::ReadAllText(path, [Text.Encoding]::UTF8)`; plain `Set-Content` breaks Turkish text.
12. **Round champion portraits** go through `RoundChampionIcon` (`src/components/league.tsx`):
    the art is clipped to the circle and zoomed past its dark edge, the ring drawn on top, so
    nothing spills out of the frame and no gap shows inside it (as on Profile › Overview).
    Never put `rounded-full` straight on a champion image.
13. **This app never reads game memory or network traffic** (Vanguard). Don't add features that
    need hidden game information, such as other players' augment offers.
14. **No scrollbar that comes and goes.** A brief entrance must never make a scroll box
    overflow for its duration (a y-rise, a scale-up, a crossfade that stacks old and new
    content). The page root in `shell/PageCache.tsx` clips overflow that isn't layout (`overflow-y: clip`)
    and runs the page's rise on an inner box; do the same for any inner scroll area that
    animates its content (clip it, or enter without moving past the bottom). Space for a
    scrollbar that can appear for real is reserved (`scrollbar-gutter: stable`), so content
    doesn't shift when it shows. Check every new screen while switching views, not only at rest.
15. **Nothing settles after its animation.** A menu, popover or dialog must never jump a pixel into
    place once its entrance ends. Entrances use the shared pieces (`Pop`, `Modal`…), which fade a box in
    where it stands: never slide or scale a menu, dialog or page. A box's resting place must be on whole pixels at every window size
    (0.8, 1 and 1.25): `useWholePixels` puts it there by layout. Never with a transform, and never
    `will-change: transform` on a box with text: the client's browser then blurs every letter in it.
    Content that arrives late must not change the box's size or place either.
    Check a new menu with `node scripts/check-settle.mjs`: it compares the last moment of the
    entrance with the resting picture and lists every box that moved.
16. **The client's browser is Chromium 108**, much older than the one we test in. What is inside a
    `<button>` isn't stretched there: give a button's halves and backgrounds their own height, never
    rely on `items-stretch`. Newer CSS and JS (`color-mix`, `text-wrap`, unprefixed `mask` alone,
    `toSorted`, `Object.groupBy`) doesn't exist there either.
    `backdrop-filter` is there but leaves rectangles behind when something moves under it: never use it (`BarBlur.tsx` blurs a still copy).
    Never an SVG filter (`filter: url(#…)`) over a playing film: parts of the window go black. CSS's own filters are fine (`filmTint`; a small film with two colours: `ColouredFilm`). The same for a
    canvas drawn anew all the while: colour it while drawing (`PlayHex.tsx`).
