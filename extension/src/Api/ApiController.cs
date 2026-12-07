using Playnite.SDK;
using Playnite.SDK.Models;
using PlayniteWebOS.Http;
using PlayniteWebOS.Integrations;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;

namespace PlayniteWebOS.Api
{
    public class RunningGame
    {
        public Guid Id { get; set; }
        public string Name { get; set; }
        public DateTime StartedAt { get; set; }
    }

    /// <summary>Routes /api/* requests. Everything except info and pairing needs a paired device token.</summary>
    public class ApiController
    {
        public const int ApiVersion = 1;

        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly IPlayniteAPI api;
        private readonly PairingManager pairing;
        private readonly EventHub events;
        private readonly ImageService images;
        private readonly ExtraMetadata extras;
        private readonly LibraryIcons libraryIcons;
        private readonly PluginData pluginData;
        private readonly SplashPlus splashPlus;
        private readonly string version;

        public ConcurrentDictionary<Guid, RunningGame> Running { get; } = new ConcurrentDictionary<Guid, RunningGame>();

        /// <summary>The game's artwork behind the game on the PC (games started from the TV).</summary>
        public Backdrop Backdrop { get; }

        public ApiController(IPlayniteAPI api, PairingManager pairing, EventHub events, ImageService images, ExtraMetadata extras, string version)
        {
            this.api = api;
            this.pairing = pairing;
            this.events = events;
            this.images = images;
            this.extras = extras;
            this.version = version;
            libraryIcons = new LibraryIcons(api);
            splashPlus = new SplashPlus(api);
            Backdrop = new Backdrop(api, extras);
            pluginData = new PluginData(api, System.IO.Path.Combine(images.CacheDir, "..", "extensions"));
        }

        private class PairRequestBody
        {
            public string deviceName { get; set; }
        }

        private class BackdropBody
        {
            public int? delay { get; set; }
        }

        private class LaunchBody
        {
            public bool? backdrop { get; set; }
        }

        private class FavoriteBody
        {
            public bool? favorite { get; set; }
        }

        private class PairConfirmBody
        {
            public string requestId { get; set; }
            public string code { get; set; }
        }

        public HttpResponse Handle(HttpRequest request)
        {
            try
            {
                return Route(request);
            }
            catch (ApiException e)
            {
                return HttpResponse.Error(e.Status, e.Code, e.Message);
            }
        }

        private HttpResponse Route(HttpRequest request)
        {
            var path = request.Path.TrimEnd('/');
            if (path == "")
            {
                return HttpResponse.Json(new { app = "playnite-webos", info = "/api/info" });
            }

            var segments = path.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length < 2 || segments[0] != "api")
            {
                return NotFound();
            }

            // --- public endpoints ---
            if (segments.Length == 2 && segments[1] == "info")
            {
                RequireMethod(request, "GET");
                return Info(Authenticate(request), request);
            }

            if (segments.Length == 3 && segments[1] == "pair")
            {
                RequireMethod(request, "POST");
                if (segments[2] == "request")
                {
                    var body = request.ReadJson<PairRequestBody>();
                    var requestId = pairing.RequestPairing(body.deviceName);
                    logger.Info($"CouchNite: pairing requested by {request.RemoteAddress}");
                    return HttpResponse.Json(new { requestId, expiresInSeconds = 300 });
                }

                if (segments[2] == "confirm")
                {
                    var body = request.ReadJson<PairConfirmBody>();
                    var device = pairing.ConfirmPairing(body.requestId, body.code);
                    return HttpResponse.Json(new { token = device.Token, deviceId = device.Id, name = Environment.MachineName });
                }

                return NotFound();
            }

            // Steam trailer files, relayed for the TV. The token is in the path: the playlists
            // point at each other with relative links, which would drop a ?token=.
            if (segments.Length >= 5 && segments[1] == "steam-video")
            {
                return SteamVideo(request, segments);
            }

            // --- everything below needs a token ---
            var client = Authenticate(request);
            if (client == null)
            {
                return HttpResponse.Error(401, "unauthorized", "Device is not paired or the token is invalid.");
            }

            switch (segments[1])
            {
                case "games":
                    return Games(request, segments);
                case "sources":
                    RequireMethod(request, "GET");
                    if (segments.Length == 2)
                    {
                        return HttpResponse.Json(new { items = libraryIcons.List() });
                    }

                    if (segments.Length == 3 && segments[2] == "icon")
                    {
                        int.TryParse(request.Q("w"), out var iconWidth);
                        var iconPath = libraryIcons.PathFor(request.Q("name"));
                        return iconPath == null
                            ? HttpResponse.Error(404, "no_image", "This library has no icon.")
                            : images.ServeFile(iconPath, iconWidth, true);
                    }

                    return NotFound();
                case "status":
                    RequireMethod(request, "GET");
                    return HttpResponse.Json(new
                    {
                        running = Running.Values
                            .OrderBy(r => r.StartedAt)
                            .Select(r => new { id = r.Id, name = r.Name, startedAt = r.StartedAt })
                            .ToList()
                    });
                case "backdrop":
                    // POST /api/backdrop/hide: the TV is back on CouchNite
                    RequireMethod(request, "POST");
                    Backdrop.TvReturned(request.ReadJson<BackdropBody>()?.delay);
                    return HttpResponse.Json(new { ok = true });
                case "events":
                    RequireMethod(request, "GET");
                    events.Attach(request.Client, request.Stream);
                    return new HttpResponse { Hijacked = true };
                default:
                    return NotFound();
            }
        }

        private HttpResponse Info(PairedDevice device, HttpRequest request)
        {
            return HttpResponse.Json(new
            {
                app = "playnite-webos",
                apiVersion = ApiVersion,
                version,
                name = Environment.MachineName,
                playniteVersion = api.ApplicationInfo.ApplicationVersion.ToString(),
                playniteMode = api.ApplicationInfo.Mode.ToString(),
                playniteLanguage = api.ApplicationSettings.Language,
                authenticated = device != null,
                now = DateTime.UtcNow, // the TV's own clock may be wrong

                // Only paired TVs learn the network card, for Wake-on-LAN.
                wake = device != null ? NetworkInfo.WakeTargets(request.LocalAddress) : null,
                features = new { launch = true, install = true, events = true, imageResize = true, logos = true, trailers = true, sourceIcons = true, splashPlus = splashPlus.Installed, backdrop = true }
            });
        }

        private HttpResponse Games(HttpRequest request, string[] segments)
        {
            // GET /api/games
            if (segments.Length == 2)
            {
                RequireMethod(request, "GET");
                return ListGames(request);
            }

            if (!Guid.TryParse(segments[2], out var id))
            {
                return NotFound();
            }

            var game = api.Database.Games.Get(id);
            if (game == null)
            {
                return HttpResponse.Error(404, "game_not_found", "Game not found.");
            }

            // GET /api/games/{id}
            if (segments.Length == 3)
            {
                RequireMethod(request, "GET");
                return HttpResponse.Json(GameMapper.Detail(game, extras));
            }

            if (segments.Length == 4)
            {
                int width;
                switch (segments[3])
                {
                    case "cover":
                    case "background":
                    case "icon":
                        RequireMethod(request, "GET");
                        int.TryParse(request.Q("w"), out width);
                        return images.Serve(game, segments[3], width);
                    case "logo":
                        RequireMethod(request, "GET");
                        int.TryParse(request.Q("w"), out width);
                        return images.ServeFile(extras.PathFor(game.Id, ExtraMetadata.Logo), width, true);
                    case "extras":
                        RequireMethod(request, "GET");
                        return HttpResponse.Json(pluginData.Extras(game));
                    case "screenshots":
                        RequireMethod(request, "GET");
                        return HttpResponse.Json(new { items = pluginData.Screenshots(game) });
                    case "steam-trailer":
                        // where the TV plays this game's Steam trailer from (or 404)
                        RequireMethod(request, "GET");
                        var master = pluginData.SteamTrailerMaster(game);
                        if (master == null)
                        {
                            return HttpResponse.Error(404, "no_trailer", "This game has no Steam trailer.");
                        }
                        var masterFile = master.Split('?')[0];
                        masterFile = masterFile.Substring(masterFile.LastIndexOf('/') + 1);
                        return HttpResponse.Json(new { url = "/api/steam-video/" + Authenticate(request).Token + "/" + game.Id + "/" + masterFile });
                    case "screenshot":
                        // GET ?i=N&w=width: one screenshot, downloaded once and resized here
                        RequireMethod(request, "GET");
                        int.TryParse(request.Q("i"), out var shotIndex);
                        int.TryParse(request.Q("w"), out width);
                        var shot = pluginData.ScreenshotFile(game, shotIndex);
                        return shot == null ? HttpResponse.Error(404, "no_image", "No such screenshot.") : images.ServeFile(shot, width, false);
                    case "music":
                        RequireMethod(request, "GET");
                        var music = pluginData.MusicFile(game.Id);
                        return music == null
                            ? HttpResponse.Error(404, "no_music", "This game has no music.")
                            : VideoService.Serve(music, request.Header("Range"), AudioType(music));
                    case "achievement-icon":
                        RequireMethod(request, "GET");
                        var icon = pluginData.AchievementIconPath(request.Q("p"));
                        return icon == null ? HttpResponse.Error(404, "no_image", "No such icon.") : images.ServeFile(icon, 96, true);
                    case "trailer":
                    case "microtrailer":
                        RequireMethod(request, "GET");
                        var file = segments[3] == "trailer" ? ExtraMetadata.Trailer : ExtraMetadata.Microtrailer;
                        return VideoService.Serve(extras.PathFor(game.Id, file), request.Header("Range"));
                    case "launch":
                        // POST {backdrop: true}: cover the PC desktop with the game's artwork around the game
                        RequireMethod(request, "POST");
                        return Launch(game, request.ReadJson<LaunchBody>()?.backdrop == true);
                    case "favorite":
                        // POST {favorite: true|false} (no body: toggle)
                        RequireMethod(request, "POST");
                        var wanted = request.ReadJson<FavoriteBody>()?.favorite;
                        api.MainView.UIDispatcher.Invoke(() =>
                        {
                            game.Favorite = wanted ?? !game.Favorite;
                            api.Database.Games.Update(game);
                        });
                        return HttpResponse.Json(new { ok = true, favorite = game.Favorite });
                    case "achievements":
                        RequireMethod(request, "GET");
                        return HttpResponse.Json(new { items = pluginData.AchievementList(game.Id) });
                }
            }

            return NotFound();
        }

        private HttpResponse ListGames(HttpRequest request)
        {
            IEnumerable<Game> games = api.Database.Games.ToList();
            if (request.Q("hidden") != "1")
            {
                games = games.Where(g => !g.Hidden);
            }

            if (request.Q("installed") == "1")
            {
                games = games.Where(g => g.IsInstalled);
            }

            if (request.Q("favorite") == "1")
            {
                games = games.Where(g => g.Favorite);
            }

            var query = request.Q("q");
            if (!string.IsNullOrWhiteSpace(query))
            {
                games = games.Where(g => g.Name != null && g.Name.IndexOf(query.Trim(), StringComparison.OrdinalIgnoreCase) >= 0);
            }

            switch (request.Q("sort"))
            {
                case "lastActivity":
                    games = games.OrderByDescending(g => g.LastActivity ?? DateTime.MinValue);
                    break;
                case "added":
                    games = games.OrderByDescending(g => g.Added ?? DateTime.MinValue);
                    break;
                case "playtime":
                    games = games.OrderByDescending(g => g.Playtime);
                    break;
                default:
                    games = games.OrderBy(g => string.IsNullOrEmpty(g.SortingName) ? g.Name : g.SortingName, StringComparer.CurrentCultureIgnoreCase);
                    break;
            }

            var list = games.ToList();
            int.TryParse(request.Q("offset"), out var offset);
            int.TryParse(request.Q("limit"), out var limit);
            IEnumerable<Game> page = list.Skip(Math.Max(0, offset));
            if (limit > 0)
            {
                page = page.Take(limit);
            }

            return HttpResponse.Json(new
            {
                total = list.Count,
                items = page.Select(g => GameMapper.Summary(g, extras)).ToList()
            });
        }

        private HttpResponse Launch(Game game, bool backdrop)
        {
            if (game.IsRunning || game.IsLaunching)
            {
                return HttpResponse.Json(new { ok = true, action = "alreadyRunning" });
            }

            var action = game.IsInstalled ? "start" : "install";
            // a splash will cover the PC screen while the game loads: the TV can switch right away
            var splash = game.IsInstalled && splashPlus.WillShow(game);
            if (backdrop && game.IsInstalled)
            {
                Backdrop.Show(game); // before the game (and any splash) so they open on top of it
            }

            // Queued, not waited for: starting can stop on a Playnite dialog (several play actions,
            // an emulator to pick, an error) or a slow pre-launch script, and the TV would time out.
            // The TV learns that the game started from the event stream.
            api.MainView.UIDispatcher.BeginInvoke((Action)(() =>
            {
                try
                {
                    if (game.IsInstalled)
                    {
                        api.StartGame(game.Id);
                    }
                    else
                    {
                        api.InstallGame(game.Id);
                    }
                }
                catch (Exception e)
                {
                    logger.Error(e, $"CouchNite: could not {action} {game.Name}");
                    Backdrop.Hide();
                }
            }));

            logger.Info($"CouchNite: {action} requested for {game.Name}");
            events.Publish(action == "start" ? "gameStarting" : "gameInstalling", new { id = game.Id, name = game.Name });
            return HttpResponse.Json(new { ok = true, action, splash });
        }

        private static string AudioType(string path)
        {
            switch (System.IO.Path.GetExtension(path).ToLowerInvariant())
            {
                case ".ogg":
                case ".opus": return "audio/ogg";
                case ".m4a":
                case ".aac": return "audio/mp4";
                case ".flac": return "audio/flac";
                case ".wav": return "audio/wav";
                default: return "audio/mpeg";
            }
        }

        private HttpResponse SteamVideo(HttpRequest request, string[] segments)
        {
            RequireMethod(request, "GET");
            if (pairing.Authenticate(segments[2]) == null)
            {
                return HttpResponse.Error(401, "unauthorized", "Device is not paired or the token is invalid.");
            }

            if (!Guid.TryParse(segments[3], out var id) || api.Database.Games.Get(id) == null)
            {
                return NotFound();
            }

            var relative = string.Join("/", segments.Skip(4));
            byte[] data;
            try
            {
                data = pluginData.SteamVideoFile(api.Database.Games.Get(id), relative);
            }
            catch (System.Net.WebException e)
            {
                logger.Warn("CouchNite: Steam trailer file failed: " + e.Message);
                return HttpResponse.Error(502, "steam_failed", "Steam did not send the trailer.");
            }

            if (data == null)
            {
                return NotFound();
            }

            var type = relative.EndsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp4";
            return HttpResponse.Bytes(data, type, relative.EndsWith(".m3u8") ? 60 : 86400);
        }

        private PairedDevice Authenticate(HttpRequest request)
        {
            var token = request.Q("token");
            var header = request.Header("Authorization");
            if (header != null && header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            {
                token = header.Substring(7).Trim();
            }

            return pairing.Authenticate(token);
        }

        private static void RequireMethod(HttpRequest request, string method)
        {
            if (request.Method != method && !(method == "GET" && request.Method == "HEAD"))
            {
                throw new ApiException(405, "method_not_allowed", $"Use {method}.");
            }
        }

        private static HttpResponse NotFound()
        {
            return HttpResponse.Error(404, "not_found", "Route not found.");
        }
    }
}
