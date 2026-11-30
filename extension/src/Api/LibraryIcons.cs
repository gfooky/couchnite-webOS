using Playnite.SDK;
using Playnite.SDK.Plugins;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace PlayniteWebOS.Api
{
    /// <summary>
    /// Icons for game libraries (Steam, Epic, GOG…), taken from the library plugins installed in
    /// Playnite (the same icons Playnite shows). A game's source is matched to the plugin by name.
    /// </summary>
    public class LibraryIcons
    {
        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly IPlayniteAPI api;
        private Dictionary<string, string> iconsByName;

        public LibraryIcons(IPlayniteAPI api)
        {
            this.api = api;
        }

        private Dictionary<string, string> Icons
        {
            get
            {
                if (iconsByName != null)
                {
                    return iconsByName;
                }

                var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    foreach (var plugin in api.Addons.Plugins.OfType<LibraryPlugin>())
                    {
                        var icon = plugin.LibraryIcon;
                        if (!string.IsNullOrEmpty(plugin.Name) && !string.IsNullOrEmpty(icon) && File.Exists(icon))
                        {
                            map[plugin.Name] = icon;
                        }
                    }
                }
                catch (Exception e)
                {
                    logger.Warn(e, "Playnite webOS: could not read library plugin icons");
                }

                iconsByName = map;
                return map;
            }
        }

        public string PathFor(string sourceName)
        {
            if (string.IsNullOrEmpty(sourceName))
            {
                return null;
            }

            if (Icons.TryGetValue(sourceName, out var path))
            {
                return path;
            }

            // e.g. source "Epic" and plugin "Epic Games", or the other way around
            var match = Icons.FirstOrDefault(p =>
                p.Key.StartsWith(sourceName, StringComparison.OrdinalIgnoreCase) ||
                sourceName.StartsWith(p.Key, StringComparison.OrdinalIgnoreCase));
            return match.Value;
        }

        public string Version(string sourceName)
        {
            var path = PathFor(sourceName);
            if (path == null)
            {
                return null;
            }

            var info = new FileInfo(path);
            return (info.LastWriteTimeUtc.Ticks ^ info.Length).ToString("x");
        }

        /// <summary>Every source used by at least one game, with its icon version (null when none).</summary>
        public List<Dictionary<string, object>> List()
        {
            return api.Database.Games
                .Where(g => g.Source != null && !string.IsNullOrEmpty(g.Source.Name))
                .Select(g => g.Source.Name)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(n => n, StringComparer.CurrentCultureIgnoreCase)
                .Select(n => new Dictionary<string, object> { { "name", n }, { "icon", Version(n) } })
                .ToList();
        }
    }
}
