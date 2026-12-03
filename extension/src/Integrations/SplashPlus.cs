using Playnite.SDK;
using Playnite.SDK.Data;
using Playnite.SDK.Models;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace PlayniteWebOS.Integrations
{
    /// <summary>
    /// Splash Plus (github.com/Ad1Bb/Splash-Plus) covers the PC screen with the game's artwork
    /// while it loads. When it will show, the TV can switch to the PC right away instead of
    /// waiting for the game: the splash is what the player sees. Read-only: its settings
    /// (ExtensionsData/{id}/config.json) are only read for the games it skips.
    /// </summary>
    public class SplashPlus
    {
        private static readonly ILogger logger = LogManager.GetLogger();

        // Splash Plus, and the Splash Addon it was forked from (same behavior, same settings key)
        private static readonly Guid[] Ids =
        {
            Guid.Parse("586357a7-11fe-488d-999e-ad9cb2070621"),
            Guid.Parse("550e8400-e29b-41d4-a716-446655440000")
        };

        private class SplashConfig
        {
            public List<string> ExcludedGameIds { get; set; }
        }

        private readonly IPlayniteAPI api;

        public SplashPlus(IPlayniteAPI api)
        {
            this.api = api;
        }

        /// <summary>The loaded (installed and enabled) splash extension's id, or null.</summary>
        private Guid? LoadedId()
        {
            try
            {
                var plugin = api.Addons.Plugins.FirstOrDefault(p => Ids.Contains(p.Id));
                return plugin?.Id;
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: could not list extensions");
                return null;
            }
        }

        public bool Installed => LoadedId() != null;

        /// <summary>Whether a splash will cover the PC screen when this game starts.</summary>
        public bool WillShow(Game game)
        {
            var id = LoadedId();
            if (id == null)
            {
                return false;
            }

            try
            {
                var path = Path.Combine(api.Paths.ExtensionsDataPath, id.Value.ToString(), "config.json");
                if (!File.Exists(path))
                {
                    return true; // default settings: every game gets a splash
                }

                var config = Serialization.FromJson<SplashConfig>(File.ReadAllText(path));
                var excluded = config?.ExcludedGameIds;
                return excluded == null || !excluded.Any(x => string.Equals(x, game.Id.ToString(), StringComparison.OrdinalIgnoreCase));
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: could not read the Splash Plus settings");
                return true;
            }
        }
    }
}
