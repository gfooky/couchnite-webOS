using Playnite.SDK;
using Playnite.SDK.Data;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading.Tasks;

namespace PlayniteWebOS
{
    /// <summary>
    /// Looks for a newer CouchNite release on GitHub once Playnite has started, and says so in
    /// Playnite's notifications. Clicking it downloads the .pext and opens it, so Playnite offers
    /// to install it (it applies after a restart). The TV app updates itself the same way.
    /// </summary>
    public class Updates
    {
        private const string LatestApi = "https://api.github.com/repos/gfooky/couchnite-webOS/releases/latest";
        private const string NotificationId = "couchnite-update";
        private static readonly ILogger logger = LogManager.GetLogger();

        // GitHub's names, as the API returns them
        private class Release
        {
            public string tag_name { get; set; }
            public string html_url { get; set; }
            public List<Asset> assets { get; set; }
        }

        private class Asset
        {
            public string name { get; set; }
            public string browser_download_url { get; set; }
        }

        private readonly IPlayniteAPI api;
        private readonly Version current;

        public Updates(IPlayniteAPI api, Version current)
        {
            this.api = api;
            this.current = Normalize(current);
        }

        public void CheckLater(int delayMs)
        {
            Task.Delay(delayMs).ContinueWith(_ => Check());
        }

        private void Check()
        {
            try
            {
                var release = Serialization.FromJson<Release>(Download(LatestApi));
                if (!Version.TryParse((release?.tag_name ?? "").TrimStart('v'), out var parsed) || Normalize(parsed) <= current)
                {
                    return;
                }

                var latest = Normalize(parsed);
                var pext = release.assets?.FirstOrDefault(a => a.name != null && a.name.EndsWith(".pext", StringComparison.OrdinalIgnoreCase));
                var shown = latest.ToString(3);
                logger.Info($"CouchNite: version {shown} is available (this is {current.ToString(3)})");
                api.Notifications.Add(new NotificationMessage(
                    NotificationId,
                    Loc.T(
                        $"CouchNite {shown} is available. Click to install it (Playnite restarts to apply it).",
                        $"CouchNite {shown} está disponível. Clique para instalar (o Playnite reinicia para aplicar)."),
                    NotificationType.Info,
                    () => Install(pext?.browser_download_url, release.html_url, shown)));
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: could not look for updates");
            }
        }

        private void Install(string pextUrl, string pageUrl, string version)
        {
            api.Notifications.Remove(NotificationId);
            Task.Run(() =>
            {
                try
                {
                    if (string.IsNullOrEmpty(pextUrl))
                    {
                        throw new InvalidOperationException("the release has no .pext");
                    }

                    var path = Path.Combine(Path.GetTempPath(), $"CouchNite_{version}.pext");
                    ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                    using (var client = new WebClient())
                    {
                        client.Headers[HttpRequestHeader.UserAgent] = "CouchNite-Playnite";
                        client.DownloadFile(pextUrl, path);
                    }

                    Process.Start(path); // Playnite opens .pext files: it asks to install it
                }
                catch (Exception e)
                {
                    logger.Warn(e, "CouchNite: could not download the update, opening the release page");
                    if (!string.IsNullOrEmpty(pageUrl))
                    {
                        Process.Start(pageUrl);
                    }
                }
            });
        }

        /// <summary>major.minor.build: the assembly says 0.7.0.0, the release tag 0.7.0.</summary>
        private static Version Normalize(Version v)
        {
            return new Version(v.Major, v.Minor, Math.Max(0, v.Build));
        }

        private static string Download(string url)
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using (var client = new WebClient())
            {
                client.Headers[HttpRequestHeader.UserAgent] = "CouchNite-Playnite";
                client.Headers[HttpRequestHeader.Accept] = "application/vnd.github+json";
                client.Encoding = System.Text.Encoding.UTF8;
                return client.DownloadString(url);
            }
        }
    }
}
