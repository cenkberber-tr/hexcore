<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="128" height="128" alt="Hexcore">
</p>

<h1 align="center">Hexcore</h1>

<p align="center">
  A light companion for the League of Legends client on Windows.<br>
  Familiar where you expect it, better where it counts.
</p>

---

## Mission

The League client does a lot, and it is heavy doing it. Hexcore is the light core beside it: a
small, fast desktop app that shows what the client knows, lets you act on it in fewer clicks, and
adds the tools players otherwise piece together from websites and spreadsheets: accounts, profile
customization, champion select help, match history and loot.

## Vision

Hexcore copies the client's own layout, 1:1: the Play button, the top tabs, the sub-tabs and the
social column sit where they sit in the client, so your muscle memory works from the first click.
Where the client stops, Hexcore goes on, with every change animated briefly and smoothly, and
nothing that reads the game's memory or network traffic. The goal is a client you would rather keep
open.

## Features

- **Sign-in screen and accounts**: a login screen in the style of the old client, with the newest
  animated skins turning in the background. Save your accounts (passwords sealed with Windows),
  sign in with one click, see every account's rank, wallet and collection at a glance, search
  across them, sort them or drag them into your own order.
- **The client's layout**: top bar, sub-tabs, friends and chat in the social column, missions,
  patch notes and the client's own event pages.
- **Profile**: overview with your banner and crest, challenges, recent games, ranked ladders and a
  customization studio for icons, backgrounds, titles, tokens and status.
- **Play**: lobby tools, custom games, and a champion select overlay with automatic ban, pick and
  lock, summoner spells, rune pages and lane matchup tips (all off by default).
- **Player Lookup**: any Riot ID's season, built from the client and OP.GG / U.GG.
- **Collection, Loot and Store**: champions, skins, icons and emotes laid out like the client's;
  crafting with the client's own animations, the Mythic Shop and the store.
- **Discord presence**: show what you are doing in the client on Discord.
- **Updates**: Hexcore checks for new versions, asks before installing and verifies every update's
  signature.
- **English and Turkish**, the client's window sizes (1024×576, 1280×720 and 1600×900) and a Reduce
  motion setting.

## Safety

Hexcore talks only to the League client and the Riot Client on your computer, to Riot's regional
match history service, and to OP.GG and U.GG. It never reads game memory or network traffic and
never touches the game itself. Your data stays on your computer. See
[docs/SECURITY.md](docs/SECURITY.md) for the full list of what it connects to and why.

To open inside the client, Hexcore uses [Pengu Loader](https://github.com/PenguLoader/PenguLoader), which changes the client in a way
Riot does not approve. It is on by default; untick it during setup, or detach in Settings › Window
and connection, to keep Hexcore in its own window.

Some options (showing items you do not own through chat presence, champion select automation) are
outside Riot's usual rules; Hexcore says so wherever they are offered, and they are off by
default. Use them at your own risk.

## Install

Download `Hexcore_<version>_x64-setup.exe` from the
[latest release](https://github.com/cenkberber-tr/hexcore/releases/latest) and run it. Setup
speaks English and Turkish, installs for your Windows user only and adds WebView2 if it is missing.
Windows asks for administrator approval once, only to open Hexcore inside the client. Windows 10 or
11. **Hexcore is in beta.** Later versions arrive through the app's own updater.

The user guide is in Turkish: [docs/KULLANIM.md](docs/KULLANIM.md).

## Build from source

Requirements: Node.js, pnpm 12.26.0, Rust (stable) and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for Windows.

```powershell
pnpm install
pnpm tauri dev
```

Checks: `pnpm typecheck`, `pnpm test`, `pnpm i18n:check`, `pnpm build`. Built with Tauri v2
(Rust), React, Vite, Tailwind CSS and TypeScript.

## Credits

Game assets and data come from [CommunityDragon](https://www.communitydragon.org/), Riot's Data
Dragon and Meraki Analytics. The Riot Client sign-in method is adapted from
[LeagueAccounts](https://github.com/Tariolle/LeagueAccounts) (MIT), and the Discord presence draws
on ideas from [league-rpc](https://github.com/Its-Haze/league-rpc).

## License

[MIT](LICENSE)

Hexcore isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or
anyone officially involved in producing or managing Riot Games properties. Riot Games and all
associated properties are trademarks or registered trademarks of Riot Games, Inc.
