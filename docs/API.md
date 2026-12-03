# Extension API (v1)

HTTP server of the Playnite extension, default port **7380**, on every network interface.
Every response is JSON (except images and events) and allows CORS (`*`), because the TV app runs from `file://`.

## Authentication

Every route except `/api/info` and `/api/pair/*` needs the token of a paired device:

- header `Authorization: Bearer <token>`, or
- `?token=<token>` in the URL (used by `<img>` and `EventSource`, which can't send headers).

Without a valid token: `401 {"error":"unauthorized"}`.

Errors always look like `{"error": "<code>", "message": "<English text>"}`. The TV app translates by the code; the message is only a fallback.

`/api/info` also reports `playniteLanguage` (e.g. `en_US`). The windows the extension opens on the PC follow that language (English, or Portuguese when Playnite is in Portuguese).

## Pairing

1. The TV calls `POST /api/pair/request` with `{"deviceName": "LG OLED55C1"}` and gets `{"requestId", "expiresInSeconds": 300}`.
2. Playnite shows a 4-digit code (dialog + notification).
3. The TV calls `POST /api/pair/confirm` with `{"requestId", "code"}` and gets `{"token", "deviceId", "name"}`.

Five wrong codes invalidate the request. Tokens are saved in
`%APPDATA%\Playnite\ExtensionsData\3f6a2c1e-8b4d-4e7a-9c51-2d7e0f9a6b13\config.json`.
In the Playnite menu: *Extensions → CouchNite → Unpair all TVs*.

## Routes

| Method | Route | Description |
|---|---|---|
| GET | `/api/info` | `{app:"playnite-webos", apiVersion, version, name, playniteVersion, playniteMode, authenticated, now, wake, features}`. Also used for network discovery. `now`: the PC's clock (UTC). `wake` (paired TVs only): the PC's network adapters for Wake-on-LAN, `[{mac, ip, broadcast, wifi}]`, the one the TV reached first. |
| POST | `/api/pair/request` | Starts pairing. |
| POST | `/api/pair/confirm` | Finishes pairing. |
| GET | `/api/games` | `{total, items:[Summary]}`. Filters: `installed=1`, `favorite=1`, `hidden=1` (includes hidden games), `q=text`. Order: `sort=name` (default), `lastActivity`, `added`, `playtime`. Paging: `offset`, `limit` (0 = everything). |
| GET | `/api/games/{id}` | A game's details. |
| GET | `/api/games/{id}/cover` <br> `/background` <br> `/icon` | Image. `?w=400` scales down to that width (JPEG, cached on disk). Files over 400 KB are recompressed even without scaling. Without `w`: the original file. |
| GET | `/api/games/{id}/logo` | The game's logo (from the Extra Metadata Loader extension). `?w=` scales down and keeps transparency (PNG). |
| GET | `/api/games/{id}/trailer` <br> `/microtrailer` | MP4 video from Extra Metadata Loader. Supports `Range` (206 response), so the player can seek and start before the download ends. |
| POST | `/api/games/{id}/launch` | Starts the game on the PC, or starts installing it when it isn't installed. Body (optional) `{backdrop: true}`: the PC shows the game's artwork full screen behind the game, so the TV never shows the Windows desktop around it. Response `{ok, action: "start" \| "install" \| "alreadyRunning", splash}`. `splash`: Splash Plus is installed and will show its splash for this game, so the TV can switch right away. |
| POST | `/api/backdrop/hide` | Body (optional) `{delay}`: seconds. The TV is back on CouchNite: the PC closes the artwork `delay` seconds later (default 8), once the TV no longer shows it (kept while the game still runs; it also closes 20 s after the game stops). |
| GET | `/api/sources` | `{items:[{name, icon}]}`: libraries the games come from (Steam, Epic…). `icon` is the icon's version or `null`. |
| GET | `/api/sources/icon?name=Steam&w=96` | The library's icon, taken from the library extension installed in Playnite (PNG with transparency). |
| GET | `/api/status` | `{running:[{id, name, startedAt}]}` |
| GET | `/api/events` | Server-Sent Events (see below). |

### Game summary

```json
{
  "id": "guid", "name": "…", "sortName": "…",
  "cover": "a1b2c3d4e5f6", "background": null, "icon": "…",
  "platforms": ["PC (Windows)"], "genres": ["RPG"], "source": "Steam",
  "installed": true, "favorite": false, "hidden": false,
  "lastActivity": "2026-11-28T21:14:00", "added": "2025-01-02T10:00:00",
  "playtime": 123456, "playCount": 12,
  "completionStatus": "Playing", "releaseYear": 2023
}
```

`cover`, `background`, `icon`, `logo`, `trailer` and `microtrailer` are not URLs: they are a short version of the file (it changes when the file changes), or `null` when the game has no such file.
The client builds `/api/games/{id}/cover?w=…&v=<version>&token=…`, so the browser cache stays correct.

`logo`, `trailer` and `microtrailer` come from `%APPDATA%\Playnite\ExtraMetadata\games\{id}\` (`Logo.png`, `VideoTrailer.mp4`, `VideoMicrotrailer.mp4`), the folder where the **Extra Metadata Loader** extension saves its files. Without it, these fields are always `null`.

`playtime` is in seconds.

### Game details

The summary, plus: `description` (plain text, converted from Playnite's HTML), `developers`, `publishers`,
`features`, `tags`, `categories`, `series`, `releaseDate` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`),
`criticScore`, `communityScore`, `userScore`, `isRunning`, `isLaunching`.

### Events

`GET /api/events?token=…` keeps the connection open and sends:

| Event | Data |
|---|---|
| `gameStarting` | `{id, name}`: the start request reached Playnite |
| `gameStarted` | `{id, name}` |
| `gameStopped` | `{id, name, elapsedSeconds}` |
| `gameInstalling` / `gameInstalled` | `{id, name}` |
| `libraryUpdated` | `{}`: the library changed (sent 3 s after the last change) |

A `: ping` comment is sent every 20 s to keep the connection alive.
