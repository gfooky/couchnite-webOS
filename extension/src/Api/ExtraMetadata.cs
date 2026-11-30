using Playnite.SDK;
using System;
using System.IO;

namespace PlayniteWebOS.Api
{
    /// <summary>
    /// Files that the Extra Metadata Loader extension downloads next to Playnite's data:
    /// %APPDATA%\Playnite\ExtraMetadata\games\{gameId}\Logo.png, VideoTrailer.mp4, VideoMicrotrailer.mp4.
    /// Nothing here depends on that extension being installed: missing files just mean "no logo/trailer".
    /// </summary>
    public class ExtraMetadata
    {
        public const string Logo = "Logo.png";
        public const string Trailer = "VideoTrailer.mp4";
        public const string Microtrailer = "VideoMicrotrailer.mp4";

        private readonly string gamesRoot;

        public ExtraMetadata(IPlayniteAPI api)
        {
            gamesRoot = Path.Combine(api.Paths.ConfigurationPath, "ExtraMetadata", "games");
        }

        public string PathFor(Guid gameId, string fileName)
        {
            return Path.Combine(gamesRoot, gameId.ToString(), fileName);
        }

        /// <summary>Short token that changes when the file changes, or null when there is no file.</summary>
        public string Version(Guid gameId, string fileName)
        {
            var info = new FileInfo(PathFor(gameId, fileName));
            if (!info.Exists || info.Length == 0)
            {
                return null;
            }

            return (info.LastWriteTimeUtc.Ticks ^ info.Length).ToString("x");
        }
    }
}
