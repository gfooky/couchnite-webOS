using Playnite.SDK;
using Playnite.SDK.Data;
using Playnite.SDK.Models;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;

namespace PlayniteWebOS.Integrations
{
    /// <summary>
    /// Read-only access to what other Playnite extensions store on disk, so the TV can show it.
    /// Each source is optional: if the extension isn't installed (or its format changed), that
    /// part is simply left out. Nothing is ever written to another extension's files.
    ///   - HowLongToBeat:   ExtensionsData/{id}/HowLongToBeat/{gameId}.json
    ///   - GameActivity:    ExtensionsData/{id}/GameActivity/{gameId}.json
    ///   - PlayniteAchievements: ExtensionsData/{id}/achievement_cache.db (SQLite)
    ///   - UniPlaySong:     ExtraMetadata/UniPlaySong/Games/{gameId}/*.mp3|ogg|...
    ///   - Screenshots:     Steam store API for Steam games (cached on disk for a week)
    /// </summary>
    public class PluginData
    {
        private static readonly ILogger logger = LogManager.GetLogger();
        private static readonly string[] AudioExtensions = { ".mp3", ".ogg", ".m4a", ".aac", ".flac", ".wav", ".opus" };
        private static readonly Guid SteamPluginId = Guid.Parse("cb91dfc9-b977-43bf-8e70-55f46e410fab");

        private readonly IPlayniteAPI api;
        private readonly string cacheDir;
        private string hltbDir;
        private string activityDir;
        private string achievementsDb;
        private bool located;

        public PluginData(IPlayniteAPI api, string cacheDir)
        {
            this.api = api;
            this.cacheDir = cacheDir;
        }

        /// <summary>Finds each extension's data folder by what it contains, not by a fixed id.</summary>
        private void Locate()
        {
            if (located)
            {
                return;
            }

            located = true;
            try
            {
                foreach (var dir in Directory.GetDirectories(api.Paths.ExtensionsDataPath))
                {
                    if (hltbDir == null && Directory.Exists(Path.Combine(dir, "HowLongToBeat")))
                    {
                        hltbDir = Path.Combine(dir, "HowLongToBeat");
                    }

                    if (activityDir == null && Directory.Exists(Path.Combine(dir, "GameActivity")))
                    {
                        activityDir = Path.Combine(dir, "GameActivity");
                    }

                    if (achievementsDb == null && File.Exists(Path.Combine(dir, "achievement_cache.db")))
                    {
                        achievementsDb = Path.Combine(dir, "achievement_cache.db");
                    }
                }
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: could not scan extension data folders");
            }
        }

        public Dictionary<string, object> Extras(Game game)
        {
            Locate();
            return new Dictionary<string, object>
            {
                { "howLongToBeat", Safe(() => HowLongToBeat(game.Id)) },
                { "activity", Safe(() => Activity(game.Id)) },
                { "achievements", Safe(() => Achievements(game.Id)) },
                { "music", MusicFile(game.Id) != null },
                { "screenshots", IsSteam(game) },
                { "steamTrailer", IsSteam(game) } // checked with Steam only when played
            };
        }

        private static object Safe(Func<object> read)
        {
            try
            {
                return read();
            }
            catch (Exception e)
            {
                logger.Debug("CouchNite: extension data skipped: " + e.Message);
                return null;
            }
        }

        /* ------------------------------------------------------------ HowLongToBeat */

        private class HltbFile
        {
            public List<HltbItem> Items { get; set; }
        }

        private class HltbItem
        {
            public HltbData GameHltbData { get; set; }
        }

        private class HltbData
        {
            public long MainStoryClassic { get; set; }
            public long MainExtraClassic { get; set; }
            public long CompletionistClassic { get; set; }
            public long SoloClassic { get; set; }
        }

        private object HowLongToBeat(Guid gameId)
        {
            if (hltbDir == null)
            {
                return null;
            }

            var path = Path.Combine(hltbDir, gameId + ".json");
            if (!File.Exists(path))
            {
                return null;
            }

            var data = Serialization.FromJson<HltbFile>(File.ReadAllText(path))?.Items?.FirstOrDefault()?.GameHltbData;
            if (data == null)
            {
                return null;
            }

            var main = data.MainStoryClassic > 0 ? data.MainStoryClassic : data.SoloClassic;
            if (main <= 0 && data.MainExtraClassic <= 0 && data.CompletionistClassic <= 0)
            {
                return null;
            }

            return new { main, extra = data.MainExtraClassic, completionist = data.CompletionistClassic };
        }

        /* ------------------------------------------------------------- GameActivity */

        private class ActivityFile
        {
            public List<ActivitySession> Items { get; set; }
        }

        private class ActivitySession
        {
            public DateTime? DateSession { get; set; }
            public long ElapsedSeconds { get; set; }
        }

        private object Activity(Guid gameId)
        {
            if (activityDir == null)
            {
                return null;
            }

            var path = Path.Combine(activityDir, gameId + ".json");
            if (!File.Exists(path))
            {
                return null;
            }

            var sessions = (Serialization.FromJson<ActivityFile>(File.ReadAllText(path))?.Items ?? new List<ActivitySession>())
                .Where(s => s.DateSession.HasValue && s.ElapsedSeconds > 0)
                .OrderByDescending(s => s.DateSession.Value)
                .ToList();
            if (sessions.Count == 0)
            {
                return null;
            }

            var since = DateTime.UtcNow.AddDays(-14);
            return new
            {
                sessions = sessions.Count,
                lastTwoWeeksSeconds = sessions.Where(s => s.DateSession.Value.ToUniversalTime() > since).Sum(s => s.ElapsedSeconds),
                recent = sessions.Take(20).Select(s => new { date = s.DateSession.Value, seconds = s.ElapsedSeconds }).ToList()
            };
        }

        /* ------------------------------------------------------- PlayniteAchievements */

        private const string AchievementsUser =
            " JOIN UserGameProgress p ON p.GameId = g.Id JOIN Users u ON u.Id = p.UserId AND u.IsCurrentUser = 1 ";

        private object Achievements(Guid gameId)
        {
            if (achievementsDb == null)
            {
                return null;
            }

            using (var db = new WinSqlite(achievementsDb))
            {
                var id = gameId.ToString();
                var totals = db.Query(
                    "SELECT p.AchievementsUnlocked, p.TotalAchievements FROM Games g" + AchievementsUser +
                    "WHERE g.PlayniteGameId = ?1 COLLATE NOCASE AND p.TotalAchievements > 0 LIMIT 1", id);
                if (totals.Count == 0)
                {
                    return null;
                }

                var recent = db.Query(
                    "SELECT d.DisplayName, d.Description, d.UnlockedIconPath, d.GlobalPercentUnlocked, a.UnlockTimeUtc " +
                    "FROM UserAchievements a JOIN AchievementDefinitions d ON d.Id = a.AchievementDefinitionId " +
                    "JOIN UserGameProgress p ON p.Id = a.UserGameProgressId JOIN Games g ON g.Id = p.GameId " +
                    "JOIN Users u ON u.Id = p.UserId AND u.IsCurrentUser = 1 " +
                    "WHERE g.PlayniteGameId = ?1 COLLATE NOCASE AND a.Unlocked = 1 ORDER BY a.UnlockTimeUtc DESC LIMIT 6", id);

                return new
                {
                    unlocked = Convert.ToInt32(totals[0][0]),
                    total = Convert.ToInt32(totals[0][1]),
                    recent = recent.Select(r => new
                    {
                        name = r[0] as string,
                        description = r[1] as string,
                        icon = r[2] as string, // relative to the achievements data folder; see AchievementIconPath
                        percent = r[3] is double pct ? (double?)Math.Round(pct, 1) : null,
                        unlockedAt = r[4] as string
                    }).ToList()
                };
            }
        }

        /// <summary>
        /// Every achievement of the game for the current user: unlocked ones first (newest first),
        /// then locked ones (most common first). Hidden locked ones come without a description.
        /// </summary>
        public List<object> AchievementList(Guid gameId)
        {
            Locate();
            var list = new List<object>();
            if (achievementsDb == null)
            {
                return list;
            }

            using (var db = new WinSqlite(achievementsDb))
            {
                var rows = db.Query(
                    "SELECT d.DisplayName, d.Description, d.UnlockedIconPath, d.LockedIconPath, d.GlobalPercentUnlocked, d.Hidden, a.Unlocked, a.UnlockTimeUtc " +
                    "FROM UserAchievements a JOIN AchievementDefinitions d ON d.Id = a.AchievementDefinitionId " +
                    "JOIN UserGameProgress p ON p.Id = a.UserGameProgressId JOIN Games g ON g.Id = p.GameId " +
                    "JOIN Users u ON u.Id = p.UserId AND u.IsCurrentUser = 1 " +
                    "WHERE g.PlayniteGameId = ?1 COLLATE NOCASE " +
                    "ORDER BY a.Unlocked DESC, a.UnlockTimeUtc DESC, d.GlobalPercentUnlocked DESC LIMIT 1000", gameId.ToString());
                foreach (var r in rows)
                {
                    var unlocked = Convert.ToInt32(r[6] ?? 0) == 1;
                    var hidden = Convert.ToInt32(r[5] ?? 0) == 1;
                    list.Add(new
                    {
                        name = r[0] as string,
                        description = !unlocked && hidden ? null : r[1] as string,
                        hidden = !unlocked && hidden,
                        icon = (unlocked ? r[2] as string : (r[3] as string ?? r[2] as string)),
                        percent = r[4] is double pct ? (double?)Math.Round(pct, 1) : null,
                        unlocked,
                        unlockedAt = unlocked ? r[7] as string : null
                    });
                }
            }
            return list;
        }

        /// <summary>Full path of an achievement icon, only if it is inside the achievements folder.</summary>
        public string AchievementIconPath(string relative)
        {
            Locate();
            if (achievementsDb == null || string.IsNullOrEmpty(relative))
            {
                return null;
            }

            var root = Path.GetFullPath(Path.GetDirectoryName(achievementsDb)) + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(Path.Combine(root, relative));
            return full.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(full) ? full : null;
        }

        /* --------------------------------------------------------------- UniPlaySong */

        public string MusicFile(Guid gameId)
        {
            var dir = Path.Combine(api.Paths.ConfigurationPath, "ExtraMetadata", "UniPlaySong", "Games", gameId.ToString());
            if (!Directory.Exists(dir))
            {
                return null;
            }

            return Directory.GetFiles(dir)
                .Where(f => AudioExtensions.Contains(Path.GetExtension(f).ToLowerInvariant()))
                .OrderBy(f => f, StringComparer.OrdinalIgnoreCase)
                .FirstOrDefault();
        }

        /* ---------------------------------------------------------------- Screenshots */

        private static bool IsSteam(Game game)
        {
            return game.PluginId == SteamPluginId && long.TryParse(game.GameId, out _);
        }

        private class SteamScreenshot
        {
            public string path_thumbnail { get; set; }
            public string path_full { get; set; }
        }

        private class SteamMovie
        {
            public string hls_h264 { get; set; }
            public bool highlight { get; set; }
        }

        private class SteamData
        {
            public List<SteamScreenshot> screenshots { get; set; }
            public List<SteamMovie> movies { get; set; }
        }

        private class SteamApp
        {
            public bool success { get; set; }
            public SteamData data { get; set; }
        }

        /// <summary>
        /// Steam screenshots of a Steam game: [{ index, url }] (url = Steam CDN). The TV loads them
        /// through /screenshot?i= instead: its clock can be wrong, which breaks HTTPS there.
        /// </summary>
        public List<object> Screenshots(Game game)
        {
            return SteamShots(game).Select((url, i) => (object)new { index = i, url }).ToList();
        }

        /// <summary>Local copy of screenshot i (downloaded from Steam once), or null.</summary>
        public string ScreenshotFile(Game game, int index)
        {
            var urls = SteamShots(game);
            if (index < 0 || index >= urls.Count)
            {
                return null;
            }

            var dir = Path.Combine(cacheDir, "steam-shots");
            var file = Path.Combine(dir, game.GameId + "-" + index + ".jpg");
            if (!File.Exists(file))
            {
                Directory.CreateDirectory(dir);
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                using (var client = new WebClient())
                {
                    client.DownloadFile(urls[index], file + ".part");
                }
                if (File.Exists(file)) File.Delete(file);
                File.Move(file + ".part", file);
            }
            return file;
        }

        /// <summary>Full-size screenshot URLs (Steam CDN) for Steam games.</summary>
        private List<string> SteamShots(Game game)
        {
            var result = new List<string>();
            var data = SteamDetails(game);
            if (data?.screenshots != null)
            {
                foreach (var shot in data.screenshots.Take(12))
                {
                    if (!string.IsNullOrEmpty(shot.path_full)) result.Add(shot.path_full);
                }
            }

            return result;
        }

        /// <summary>
        /// The game's Steam trailer as an HLS playlist URL (the highlighted one, else the first), or
        /// null. Steam only offers streaming formats now; the PC relays them (SteamVideoFile).
        /// </summary>
        public string SteamTrailerMaster(Game game)
        {
            var movies = SteamDetails(game)?.movies;
            if (movies == null)
            {
                return null;
            }

            var movie = movies.FirstOrDefault(m => m.highlight && !string.IsNullOrEmpty(m.hls_h264)) ??
                        movies.FirstOrDefault(m => !string.IsNullOrEmpty(m.hls_h264));
            return movie?.hls_h264;
        }

        private static readonly System.Text.RegularExpressions.Regex SafeVideoPath =
            new System.Text.RegularExpressions.Regex(@"^[A-Za-z0-9_\-]+(/[A-Za-z0-9_\-.]+)*\.(m3u8|m4s|mp4)$");

        /// <summary>
        /// One file of the trailer (playlist or chunk), fetched from Steam next to the playlist.
        /// Only paths that look like the trailer's own files, never "..".
        /// </summary>
        public byte[] SteamVideoFile(Game game, string relative)
        {
            var master = SteamTrailerMaster(game);
            if (master == null || relative.Contains("..") || !SafeVideoPath.IsMatch(relative))
            {
                return null;
            }

            var query = master.IndexOf('?');
            var noQuery = query >= 0 ? master.Substring(0, query) : master;
            var url = noQuery.Substring(0, noQuery.LastIndexOf('/') + 1) + relative;
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using (var client = new WebClient())
            {
                return client.DownloadData(url);
            }
        }

        /// <summary>Steam store data (screenshots, trailers) of a Steam game, cached for a week.</summary>
        private SteamData SteamDetails(Game game)
        {
            if (!IsSteam(game))
            {
                return null;
            }

            var cache = Path.Combine(cacheDir, "steam2-" + game.GameId + ".json");
            string json = null;
            if (File.Exists(cache) && File.GetLastWriteTimeUtc(cache) > DateTime.UtcNow.AddDays(-7))
            {
                json = File.ReadAllText(cache);
            }
            else
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                using (var client = new WebClient())
                {
                    client.Encoding = System.Text.Encoding.UTF8;
                    // only the app id goes to Steam
                    json = client.DownloadString("https://store.steampowered.com/api/appdetails?filters=screenshots,movies&appids=" + game.GameId);
                }

                Directory.CreateDirectory(cacheDir);
                File.WriteAllText(cache, json);
            }

            var parsed = Serialization.FromJson<Dictionary<string, SteamApp>>(json);
            return parsed != null && parsed.TryGetValue(game.GameId, out var app) && app.success ? app.data : null;
        }
    }
}
