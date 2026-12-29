# CouchNite

<p align="center"><img src="tv/img/logo.png" alt="CouchNite" width="200"></p>

Your [Playnite](https://playnite.link) library on an LG TV (webOS). Browse your games from the couch with the remote; pick one and it starts on your gaming PC while the TV switches to it, either to the PC's HDMI input or to Moonlight streaming. When you quit the game, the TV comes back to CouchNite.

> Independent project, not affiliated with Playnite or LG.

## Screenshots

<p align="center"><img src="docs/screenshots/home.jpg" alt="Home: the last played game over its artwork, with rows of games below" width="100%"></p>

| | |
|---|---|
| <img src="docs/screenshots/game.jpg" alt="Game page with Play, the play-with arrow and Favorite"> | <img src="docs/screenshots/play-with.jpg" alt="Play with menu: HDMI inputs, Moonlight or just open on PC"> |
| **Game page**: Play goes where the last game went | **Play with…**: pick an HDMI input, Moonlight or just the PC |
| <img src="docs/screenshots/library.jpg" alt="Library with search, status, platform, genre and store filters"> | <img src="docs/screenshots/settings.jpg" alt="Settings, Playing section"> |
| **Library**: search plus status, platform, genre and store filters | **Settings** |

## Contents

- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Features](#features)
- [Requirements](#requirements)
- [Installing the Playnite extension](#installing-the-playnite-extension)
- [Installing the TV app](#installing-the-tv-app)
- [First run and pairing](#first-run-and-pairing)
- [Play modes](#play-modes)
- [Coming back after the game and waking the PC](#coming-back-after-the-game-and-waking-the-pc)
- [Opening a game from other apps](#opening-a-game-from-other-apps)
- [Optional Playnite extensions](#optional-playnite-extensions)
- [Settings](#settings)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [About AI use](#about-ai-use)
- [Support](#support)

## How it works

```
 LG TV (webOS)                              PC (Windows)
┌─────────────────────────┐   HTTP + SSE   ┌──────────────────────────────┐
│ CouchNite app  (tv/)    │ ──────────────▶│ Playnite                     │
│  covers, game pages,    │   port 7380    │  └ CouchNite extension       │
│  "Play"                 │ ◀──────────────│     (extension/): API,       │
│ background service      │                │     images, videos, events   │
│  (tv-service/)          │                └──────────────────────────────┘
└─────────────────────────┘
        │ once the game is open
        └─▶ switches to the PC's HDMI input, or opens Moonlight
```

The project has three parts:

| Folder | What it is |
|---|---|
| [`extension/`](extension/) | Playnite extension (C#, .NET Framework 4.6.2). Runs its own small HTTP server (no admin rights needed), exposes the library, serves resized covers and artwork, relays trailers and screenshots, starts or installs games, and tells the TV when a game starts or stops. API reference: [docs/API.md](docs/API.md). |
| [`tv/`](tv/) | The webOS app, plain JavaScript (ES5) with no framework and no build step. Targets webOS 5+ (Chromium 68). |
| [`tv-service/`](tv-service/) | A small Node background service packaged with the app. It does what the web app can't while the TV shows another input: brings CouchNite back when the game closes, sends Wake-on-LAN packets, and holds off the TV's own screensaver. |
| [`tools/`](tools/) | Mock server, install scripts, icon generation. |

The TV and the PC talk over the local network only. Nothing goes to the internet except the Steam store lookups described under [Steam trailers and screenshots](#steam-trailers-and-screenshots), which the PC does.

## Features

**Home screen**
- A large hero with the selected game's artwork, logo and a muted trailer preview.
- Rows: Continue playing (installed games played in the last 30 days), Favorites, Installed, Recently added, Most played, plus one row per library (Steam, Epic, GOG, …; games without one show as "Local"). Rows can be turned on/off and reordered.
- Top bar: Settings, Search, Home, Library and Favorites. The clock is optional.

**Library**
- A grid of every game, sorted by name, last played, date added or time played.
- **Search** at the top of the Library: type with the remote (the TV keyboard opens) and the grid narrows as you type, best matches first. It matches name, genre, library, platform and tags, ignoring case and accents, and combines with the filters below. The search icon in the top bar opens the Library with the field ready; Back goes from the results to the field, then clears it.
- Filters that combine: status (All, Installed, Favorites, Not installed), **platform**, **genre** and library. Platform and genre open a list with a game count for each value; every count already applies the other filters, so a choice never leads to an empty grid.

**Game page**
- Play (with an arrow to pick the HDMI input, Moonlight or "just open on PC"), Favorite (add/remove, saved in Playnite), Trailer and Screenshots buttons.
- The description opens in an overlay with the cover, genres, developer and publisher.
- Cards you can open: **Time played** against HowLongToBeat (main story, main + extras, completionist), **Last played** with recent sessions, and **Achievements** with the full list.
- A row of related games (same series, developer, genres and tags) at the bottom.
- The game's music plays on its page when UniPlaySong has it.

**Screensaver**: an artwork slideshow after a chosen idle time, with time played and achievements for each game. OK opens the game's page.

**Parental control**: a 4-digit PIN protects a list of age ratings and tags whose games are hidden on the TV.

**Languages**: English and Portuguese (follows the TV, or pick one in Settings). The extension's windows on the PC follow Playnite's language.

## Requirements

- **PC**: Windows with [Playnite](https://playnite.link) 10, on the same network as the TV. Building the extension needs the .NET SDK 8+ (`winget install Microsoft.DotNet.SDK.8`).
- **TV**: an LG webOS TV (webOS 5 or newer is the target) with either
  - **Developer Mode** (official LG app; needs a free LG developer account; expires every ~50 hours unless renewed), or
  - **Homebrew Channel** (rooted TV). Recommended: it doesn't expire, installs are a single script, and the background service can be elevated so it can hold the TV's screensaver.
- **Moonlight mode** (optional): the Moonlight app on the TV, and Sunshine or Apollo on the PC.

## Installing the Playnite extension

Download `CouchNite_<version>.pext` from the [latest release](https://github.com/gfooky/couchnite-webOS/releases/latest) and double-click it (or drag it into Playnite). Playnite installs it and asks to restart.

From the source code instead: close Playnite and run `powershell -ExecutionPolicy Bypass -File tools/install-extension.ps1` (builds the extension and copies it into Playnite's extensions folder), then start Playnite.

The first time, Windows may ask whether Playnite can accept network connections: allow it on **private networks**.

If the TV can't find the PC, open the port manually (PowerShell as administrator):

```powershell
New-NetFirewallRule -DisplayName "CouchNite" -Direction Inbound -Protocol TCP -LocalPort 7380 -Action Allow -Profile Private
```

If your network is set to **Public** in Windows, either change it to Private or use `-Profile Any` in the rule above.

In Playnite, *Menu → Extensions → CouchNite* shows the server address and the paired TVs, and can unpair all TVs.

## Installing the TV app

The TV package, `com.playnitewebos.app_<version>_all.ipk`, is on the [latest release](https://github.com/gfooky/couchnite-webOS/releases/latest). The steps below install that file; to build it from the source instead, run `npm install` and leave out `-Ipk` (Homebrew Channel) or run `npm run package:tv` first (Developer Mode).

After installing, both sides tell you about new versions: Playnite shows a notification you click to install the new extension, and on the TV a dot appears on the Settings button. On a TV with Homebrew Channel, *Settings → About → Updates* installs the new version by itself; with Developer Mode, install it again as below.

### With Homebrew Channel (rooted TV)

1. In the Homebrew Channel settings, turn on **SSH Server**.
2. Once, authorize your SSH key on the TV (it asks for the TV's SSH password):

   ```powershell
   powershell -ExecutionPolicy Bypass -File tools/authorize-tv-key.ps1 -Tv TV_IP
   ```

3. To install or update (copies the package, installs it, elevates the service and starts the app):

   ```powershell
   powershell -ExecutionPolicy Bypass -File tools/install-tv.ps1 -Tv TV_IP -Ipk com.playnitewebos.app_<version>_all.ipk
   ```

   The scripts are in this repository (`tools/`): download it as a ZIP or clone it.

### With Developer Mode

1. On the TV, install **Developer Mode** from the LG Content Store and turn it on.
2. On the PC:

   ```powershell
   npm install
   npx ares-setup-device   # add the TV with the name "tv" (IP and passphrase come from the Developer Mode app)
   npx ares-install -d tv com.playnitewebos.app_<version>_all.ipk
   ```

   The webOS Dev Manager app can install the same `.ipk` without the command line.

In Developer Mode the service can't be elevated, so the TV's own screensaver may still appear over CouchNite's.

## First run and pairing

1. Open CouchNite on the TV. It searches the network for PCs running the extension (and keeps searching every 20 seconds). You can also type the PC's address.
2. Choose your PC. Playnite shows a 4-digit code in a dialog and a notification.
3. Type the code with the remote's number keys.

The TV keeps its token. If the PC's IP changes, the app finds it again by name without pairing again. To avoid depending on that, reserve fixed IPs for the PC and the TV in your router.

## Play modes

The **Play** button goes where the last game went. The arrow next to it lists every HDMI input, Moonlight and "just open on PC": the pick starts the game and becomes the new default. The same choice is in *Settings → Playing*:

| Mode | What happens |
|---|---|
| Switch to HDMI *n* | Starts the game on the PC and switches the TV to the PC's HDMI input. |
| Moonlight | Starts the game on the PC and opens Moonlight (or its fork [Aurora](https://github.com/GuiDev1994/aurora-tv)) on the TV, already streaming: it connects to this PC and starts its **Desktop** app (or another Sunshine/Apollo app chosen in *Settings → Playing*). The PC must be paired in that app first. The TV service reads the PC from Moonlight's own files, so this needs the Homebrew Channel install; otherwise Moonlight opens on its home screen. CouchNite finds which of them are installed; pick one in *Settings → Playing → Streaming app*. |
| Only start on the PC | Just starts the game. |

With **Game artwork on the PC** (*Settings → Playing*, on by default), a game started from the TV opens a full-screen window with its artwork on the PC, behind the game. The TV then never shows the Windows desktop: not while the game loads (between a splash and the game), not after it closes. It goes away a few seconds after the TV is back on CouchNite (*Keep the artwork after coming back*, 8 s by default: raise it if the desktop still flashes during the switch), 20 s after the game stops, or with Esc or a click on the PC.

The PC's HDMI input is detected by the TV (an input named "PC", or the only one connected), or asked the first time. Before switching, the app waits for Playnite to report that the game started, with a time limit (45 s by default). If a launcher is waiting for you (an update, a login), the TV switches anyway so you can deal with it on the PC.

Games that aren't installed show **Install on PC** instead of Play, which starts the install on the PC.

## Coming back after the game and waking the PC

Both use the background service in [`tv-service/`](tv-service/), because the web app is frozen while the TV shows the HDMI input.

- **Come back when the game closes** (*Settings → Playing*): when the TV switches to the PC, the app asks the service to watch that game. When Playnite reports that it stopped, the TV goes back to CouchNite, but only if it is still on the PC's input or Moonlight (if you went to watch something else, nothing happens).
  Games started through a launcher that closes itself after starting the real game may look "stopped" too early to Playnite; how Playnite tracks those depends on the library plugin.
- **Wake the PC** (*Settings → PC*): when the PC doesn't answer, even by name, the service sends a Wake-on-LAN magic packet to the network card the extension reported, and the app waits up to 2 minutes for Playnite to answer (Back cancels). For this to work: Wake-on-LAN on in the BIOS and in the network card's properties in Windows ("Wake on Magic Packet"), Playnite starting with Windows, and preferably a wired connection; few PCs wake up over Wi-Fi.

## Opening a game from other apps

Another launcher, Home Assistant or a remote button can open CouchNite straight at a game, with webOS launch parameters:

```
luna://com.webos.applicationManager/launch
{"id": "com.playnitewebos.app", "params": {"gameId": "<Playnite game id>", "action": "open"}}
```

| `action` | What happens |
|---|---|
| `open` (default) | Opens the game's page. |
| `play` | Opens the page and starts the game, same as pressing **Play**. A game that isn't installed only opens its page, so nothing is downloaded without asking. |

It works with CouchNite closed or already open, and wakes the PC first when that is on. Back goes from the game's page to Home. Games hidden in Playnite or by parental control answer "Game not found". While a game is already being started from the TV, the request is ignored.

**The game's ID** is at the bottom of its full description: open the game's page and press OK on the description. Every ID is also in the answer of `GET /api/games` ([docs/API.md](docs/API.md)).

To try it from the TV's shell (Homebrew Channel, SSH; Ctrl+C ends the command, and `-n 1` instead of `-i` does nothing on some TVs):

```sh
luna-send -i luna://com.webos.applicationManager/launch '{"id":"com.playnitewebos.app","params":{"gameId":"<id>","action":"open"}}'
```

## Optional Playnite extensions

CouchNite reads data from these extensions when they are installed. It only reads; nothing is changed in them.

| Extension | What CouchNite shows |
|---|---|
| **Extra Metadata Loader** | Logos instead of text titles; downloaded trailers and microtrailers (home preview, game page, full-screen player). |
| **HowLongToBeat** | Time to beat: main story, main + extras, completionist. |
| **PlayniteAchievements** | Unlocked achievements, the full list with icons and rarity. |
| **GameActivity** | Recent play sessions. |
| **UniPlaySong** | The game's music on its page (can be turned off). |
| **[Splash Plus](https://github.com/Ad1Bb/Splash-Plus)** | Shows the game's artwork on the PC while it loads. With it, the TV switches to the PC right away instead of waiting for the game (*Settings → Playing → Switch right away with Splash Plus*), so you watch the splash on the TV. Games excluded in Splash Plus keep the usual wait. |

Library icons come from [Simple Icons](https://simpleicons.org) (CC0; see [tv/img/sources/CREDITS.md](tv/img/sources/CREDITS.md)).

### Steam trailers and screenshots

For Steam games, the extension looks up the game on the Steam store using only its Steam app ID, and caches the answer for a week:

- **Screenshots**: downloaded once by the PC, resized and served to the TV.
- **Trailers**: when no trailer was downloaded by Extra Metadata Loader, the Steam trailer is streamed **through the PC** (the TV can't reach Steam's HTTPS servers directly). It plays on the game page and in the home preview.

### The trailer player

There is a single video that follows you: the home preview keeps playing behind the game page, and the Trailer button takes the same video full screen with sound, asking whether to resume or start over. OK pauses, ◀ ▶ skip 10 s, Back returns it to the background.

## Settings

| Category | Options |
|---|---|
| Playing | Play mode, PC HDMI input, wait for the game to open, switch right away with Splash Plus (when installed), come back when the game closes, streaming app (Moonlight or Aurora) and what it opens, test switching |
| Look | Accent color, card size, card style (cover or artwork with logo), language, clock, screensaver time and images (one or more groups: favorites, installed, recently played), game music, performance mode (no animations or previews) |
| Home screen | Which rows show and their order, trailer previews, preview sound, preview delay |
| Library | Sync library, sort order, show hidden games |
| Parental control | PIN on/off, hidden age ratings and tags |
| PC | Connected PC (switch or pair again), Wake the PC |

Options with several values open a list with the current value marked; nothing changes until you pick another one, and Back cancels.

## Development

### Running without a TV or Playnite

```powershell
npm run mock
```

This starts [`tools/mock-server.mjs`](tools/mock-server.mjs), a fake extension with the same API and a made-up library, and serves the TV app at <http://localhost:7380/>. Use the arrow keys, Enter and Esc (= Back). The pairing code is printed in the terminal. Set `PORT` to use another port.

### Releasing

1. Bump the version in `package.json`, `tv/appinfo.json`, `tv/js/main.js` (`PW.VERSION`), `tv-service/package.json`, `extension/extension.yaml` and `extension/PlayniteWebOS.csproj`. The TV app and the extension always share one version number (the packaging script checks it).
2. Check the packages locally: `powershell -ExecutionPolicy Bypass -File tools/package-release.ps1` writes the `.pext` and the `.ipk` to `dist/`.
3. Push a tag: `git tag v0.6.9` then `git push origin v0.6.9`. The [release workflow](.github/workflows/release.yml) builds both files and publishes the release.

### Layout

```
extension/src/
  PlayniteWebOSPlugin.cs   plugin entry, menu, server start
  Pairing.cs, Config.cs    pairing codes and saved tokens
  Http/                    HTTP server, Server-Sent Events
  Api/                     routes, game mapping, images, videos, network info
  Integrations/            reading other extensions' data, Steam lookups
tv/
  js/main.js               app state, settings, connection, play flow
  js/nav.js                remote-control focus navigation
  js/api.js, platform.js   HTTP client, webOS (luna) calls
  js/ui/*.js               one file per screen
  js/i18n.js               English and Portuguese strings
  css/app.css              all styles (1920×1080)
tv-service/service.js      background service (Node, runs on the TV)
```

### Notes

- The TV app is ES5 only (no arrow functions, `let`, classes or template strings) because of Chromium 68.
- The TV's clock may be wrong; the app uses the PC's time from `/api/info` for anything date-based.
- To add a language, copy the `en` block in [tv/js/i18n.js](tv/js/i18n.js). Code, comments and developer docs are in English.
- Debug the app on the TV with `npm run inspect:tv` (Developer Mode).

## Troubleshooting

| Problem | What to check |
|---|---|
| The TV doesn't find the PC | Playnite is open; the firewall rule above; TV and PC on the same network; try typing the address shown in *Playnite → Extensions → CouchNite*. |
| "Unauthorized" after reinstalling | Pair again from *Settings → PC*. |
| The TV doesn't switch input | Set the PC input in *Settings → Playing → PC HDMI input*, then use *Test switching*. |
| No trailers or logos | Extra Metadata Loader must have downloaded them in Playnite; Steam games fall back to the Steam trailer. |
| The TV's screensaver covers CouchNite's | Needs the Homebrew Channel install, which elevates the background service. |
| Developer Mode app stopped working | Developer Mode expired; renew it in the LG app and reinstall. |

## About AI use

CouchNite was written with the help of an AI coding assistant. However, I have more than 20 years of experience with software development. I direct the design, review the changes and test every release on my own LG TV and Playnite setup. Bug reports and pull requests are welcome.

## Support

If CouchNite is useful to you, you can support it on Ko-fi (it's also where my music lives):

<a href="https://ko-fi.com/C0C02463I" target="_blank"><img height="36" style="border:0px;height:36px;" src="https://storage.ko-fi.com/cdn/kofi6.png?v=6" border="0" alt="Buy Me a Coffee at ko-fi.com"></a>
