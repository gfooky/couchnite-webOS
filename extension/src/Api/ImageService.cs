using Playnite.SDK;
using Playnite.SDK.Models;
using PlayniteWebOS.Http;
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace PlayniteWebOS.Api
{
    /// <summary>
    /// Serves cover/background/icon files. With ?w= the image is scaled down to a JPEG
    /// and cached on disk, so the TV never downloads 4K backgrounds for a 300px card.
    /// </summary>
    public class ImageService
    {
        private const int CacheSeconds = 7 * 24 * 3600;
        private const long RecompressAboveBytes = 400 * 1024;
        private static readonly ILogger logger = LogManager.GetLogger();
        private static readonly ImageCodecInfo jpegCodec =
            ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);

        private readonly IPlayniteAPI api;
        private readonly string cacheDir;

        public string CacheDir => cacheDir;

        public ImageService(IPlayniteAPI api, string cacheDir)
        {
            this.api = api;
            this.cacheDir = cacheDir;
        }

        public static string GetFileRef(Game game, string kind)
        {
            switch (kind)
            {
                case "cover": return game.CoverImage;
                case "background": return game.BackgroundImage;
                case "icon": return game.Icon;
                default: return null;
            }
        }

        public HttpResponse Serve(Game game, string kind, int width)
        {
            var fileRef = GetFileRef(game, kind);
            if (string.IsNullOrEmpty(fileRef))
            {
                return HttpResponse.Error(404, "no_image", "This game has no such image.");
            }

            if (fileRef.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                fileRef.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                return HttpResponse.Redirect(fileRef);
            }

            return ServeFile(api.Database.GetFullFilePath(fileRef), width, false);
        }

        /// <summary>
        /// Serves a local image. keepAlpha keeps transparency (PNG out) for logos;
        /// otherwise resized images are JPEG.
        /// </summary>
        public HttpResponse ServeFile(string path, int width, bool keepAlpha)
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path))
            {
                return HttpResponse.Error(404, "no_image", "Image file not found.");
            }

            if (width > 0)
            {
                var resized = GetResized(path, Math.Max(32, Math.Min(3840, width)), keepAlpha);
                if (resized != null)
                {
                    return HttpResponse.Bytes(resized, keepAlpha ? "image/png" : "image/jpeg", CacheSeconds);
                }
            }

            return HttpResponse.Bytes(File.ReadAllBytes(path), MimeFor(path), CacheSeconds);
        }

        /// <summary>
        /// Sizes the TV asks for (tv/js: cover 264 in cards, 520 on the game page, backgrounds 1280,
        /// logos 900). Keep these in sync so the warm-up below hits the same cache entries.
        /// </summary>
        public static readonly int[] CoverWidths = { 264, 520 };
        public const int BackgroundWidth = 1280;
        public const int LogoWidth = 900;
        // Artwork-style cards (landscape): background and logo
        public const int BannerWidth = 480;
        public const int BannerLogoWidth = 400;

        /// <summary>
        /// Prepares the resized images of every game ahead of time, so the TV never waits for a
        /// resize. Already-cached sizes are skipped quickly. Meant for a low-priority thread.
        /// </summary>
        public void Warm(IEnumerable<Game> games, ExtraMetadata extras, Func<bool> cancelled)
        {
            var done = 0;
            foreach (var game in games)
            {
                if (cancelled())
                {
                    return;
                }

                try
                {
                    var cover = ResolveLocal(game.CoverImage);
                    if (cover != null)
                    {
                        foreach (var width in CoverWidths)
                        {
                            GetResized(cover, width, false);
                        }
                    }

                    var background = ResolveLocal(game.BackgroundImage);
                    if (background != null)
                    {
                        GetResized(background, BackgroundWidth, false);
                        GetResized(background, BannerWidth, false);
                    }

                    var logo = extras.PathFor(game.Id, ExtraMetadata.Logo);
                    if (File.Exists(logo))
                    {
                        GetResized(logo, LogoWidth, true);
                        GetResized(logo, BannerLogoWidth, true);
                    }
                }
                catch (Exception e)
                {
                    logger.Debug($"Playnite webOS: warm-up skipped {game.Name}: {e.Message}");
                }

                done++;
            }

            logger.Info($"Playnite webOS: image cache ready for {done} games");
        }

        private string ResolveLocal(string fileRef)
        {
            if (string.IsNullOrEmpty(fileRef) || fileRef.StartsWith("http", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var path = api.Database.GetFullFilePath(fileRef);
            return !string.IsNullOrEmpty(path) && File.Exists(path) ? path : null;
        }

        private byte[] GetResized(string path, int width, bool keepAlpha)
        {
            try
            {
                var info = new FileInfo(path);
                var extension = keepAlpha ? ".png" : ".jpg";
                var cachePath = Path.Combine(cacheDir, Hash($"{path}|{info.LastWriteTimeUtc.Ticks}|{width}|{keepAlpha}") + extension);
                if (File.Exists(cachePath))
                {
                    return File.ReadAllBytes(cachePath);
                }

                byte[] result;
                using (var input = new MemoryStream(File.ReadAllBytes(path)))
                using (var source = Image.FromStream(input))
                {
                    if (source.Width <= width)
                    {
                        // Already small enough in pixels; still re-encode heavy files
                        // (1-2 MB backgrounds are common and slow on TV Wi-Fi).
                        if (keepAlpha || info.Length < RecompressAboveBytes)
                        {
                            return null;
                        }

                        width = source.Width;
                    }

                    var height = Math.Max(1, (int)Math.Round(source.Height * (double)width / source.Width));
                    using (var bitmap = new Bitmap(width, height, PixelFormat.Format32bppArgb))
                    using (var graphics = Graphics.FromImage(bitmap))
                    using (var output = new MemoryStream())
                    {
                        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
                        graphics.CompositingQuality = CompositingQuality.HighQuality;
                        graphics.SmoothingMode = SmoothingMode.HighQuality;
                        if (!keepAlpha)
                        {
                            graphics.Clear(Color.Black);
                        }

                        graphics.DrawImage(source, 0, 0, width, height);

                        if (keepAlpha)
                        {
                            bitmap.Save(output, ImageFormat.Png);
                        }
                        else
                        {
                            var parameters = new EncoderParameters(1);
                            parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 80L);
                            bitmap.Save(output, jpegCodec, parameters);
                        }

                        result = output.ToArray();
                    }
                }

                Directory.CreateDirectory(cacheDir);
                var temp = cachePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
                File.WriteAllBytes(temp, result);
                try
                {
                    File.Move(temp, cachePath);
                }
                catch (IOException)
                {
                    File.Delete(temp); // another request cached it first
                }

                return result;
            }
            catch (Exception e)
            {
                // e.g. WebP, which GDI+ can't decode: fall back to the original file
                logger.Debug($"Playnite webOS: could not resize {path}: {e.Message}");
                return null;
            }
        }

        private static string MimeFor(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".gif": return "image/gif";
                case ".bmp": return "image/bmp";
                case ".ico": return "image/x-icon";
                default: return "application/octet-stream";
            }
        }

        private static string Hash(string value)
        {
            using (var sha = SHA1.Create())
            {
                var bytes = sha.ComputeHash(Encoding.UTF8.GetBytes(value));
                return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
            }
        }
    }
}
