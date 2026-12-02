using Playnite.SDK.Models;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;

namespace PlayniteWebOS.Api
{
    /// <summary>Turns Playnite games into the JSON shapes the TV reads (camelCase, see docs/API.md).</summary>
    public static class GameMapper
    {
        private static readonly Guid SteamPluginId = Guid.Parse("cb91dfc9-b977-43bf-8e70-55f46e410fab");

        public static Dictionary<string, object> Summary(Game game, ExtraMetadata extras)
        {
            return new Dictionary<string, object>
            {
                { "id", game.Id },
                { "name", game.Name },
                { "sortName", string.IsNullOrEmpty(game.SortingName) ? game.Name : game.SortingName },
                { "cover", ImageVersion(game, "cover") },
                { "background", ImageVersion(game, "background") },
                { "icon", ImageVersion(game, "icon") },
                { "logo", extras.Version(game.Id, ExtraMetadata.Logo) },
                { "trailer", extras.Version(game.Id, ExtraMetadata.Trailer) },
                { "microtrailer", extras.Version(game.Id, ExtraMetadata.Microtrailer) },
                { "platforms", Names(game.Platforms) },
                { "genres", Names(game.Genres) },
                { "ageRatings", Names(game.AgeRatings) }, // parental control on the TV
                { "tags", Names(game.Tags) },
                { "series", Names(game.Series) }, // related games on the TV
                { "developers", Names(game.Developers) },
                { "source", game.Source?.Name },
                // a Steam game: its Steam trailer can play on the TV (relayed by the PC)
                { "steam", game.PluginId == SteamPluginId && long.TryParse(game.GameId, out _) },
                { "installed", game.IsInstalled },
                { "favorite", game.Favorite },
                { "hidden", game.Hidden },
                { "lastActivity", game.LastActivity },
                { "added", game.Added },
                { "playtime", game.Playtime },
                { "playCount", game.PlayCount },
                { "completionStatus", game.CompletionStatus?.Name },
                { "releaseYear", game.ReleaseYear }
            };
        }

        public static Dictionary<string, object> Detail(Game game, ExtraMetadata extras)
        {
            var result = Summary(game, extras);
            result["description"] = HtmlToText(game.Description);
            result["publishers"] = Names(game.Publishers);
            result["features"] = Names(game.Features);
            result["categories"] = Names(game.Categories);
            result["releaseDate"] = FormatReleaseDate(game.ReleaseDate);
            result["criticScore"] = game.CriticScore;
            result["communityScore"] = game.CommunityScore;
            result["userScore"] = game.UserScore;
            result["isRunning"] = game.IsRunning;
            result["isLaunching"] = game.IsLaunching;
            return result;
        }

        /// <summary>
        /// Short token that changes whenever the image file changes (Playnite gives every new
        /// image a new file name). The TV appends it to the URL so caching stays correct.
        /// Null means the game has no such image.
        /// </summary>
        private static string ImageVersion(Game game, string kind)
        {
            var fileRef = ImageService.GetFileRef(game, kind);
            if (string.IsNullOrEmpty(fileRef))
            {
                return null;
            }

            var name = Path.GetFileNameWithoutExtension(fileRef.Split('?')[0]);
            return string.IsNullOrEmpty(name) ? "1" : (name.Length > 12 ? name.Substring(0, 12) : name);
        }

        private static List<string> Names<T>(IEnumerable<T> items) where T : DatabaseObject
        {
            return items == null
                ? new List<string>()
                : items.Where(i => i != null && !string.IsNullOrEmpty(i.Name)).Select(i => i.Name).ToList();
        }

        private static string FormatReleaseDate(ReleaseDate? date)
        {
            if (date == null)
            {
                return null;
            }

            var d = date.Value;
            if (d.Month == null)
            {
                return d.Year.ToString("0000");
            }

            if (d.Day == null)
            {
                return $"{d.Year:0000}-{d.Month.Value:00}";
            }

            return $"{d.Year:0000}-{d.Month.Value:00}-{d.Day.Value:00}";
        }

        private static readonly Regex BreakTags = new Regex(@"<\s*(br|/p|/div|/li|/h[1-6])\s*/?\s*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex ListItem = new Regex(@"<\s*li[^>]*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
        private static readonly Regex AnyTag = new Regex(@"<[^>]+>", RegexOptions.Compiled);
        private static readonly Regex Spaces = new Regex(@"[ \t\f\v]+", RegexOptions.Compiled);
        private static readonly Regex BlankLines = new Regex(@"\n\s*\n\s*(\n\s*)+", RegexOptions.Compiled);

        /// <summary>Playnite descriptions are HTML; the TV shows plain text.</summary>
        public static string HtmlToText(string html)
        {
            if (string.IsNullOrWhiteSpace(html))
            {
                return null;
            }

            var text = BreakTags.Replace(html, "\n");
            text = ListItem.Replace(text, "\n• ");
            text = AnyTag.Replace(text, "");
            text = WebUtility.HtmlDecode(text);
            text = Spaces.Replace(text, " ");
            text = string.Join("\n", text.Split('\n').Select(l => l.Trim()));
            text = BlankLines.Replace(text, "\n\n");
            return text.Trim();
        }
    }
}
