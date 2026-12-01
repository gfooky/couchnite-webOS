using PlayniteWebOS.Http;
using System;
using System.IO;

namespace PlayniteWebOS.Api
{
    /// <summary>
    /// Streams video files with HTTP Range support, which the TV's video player needs to seek
    /// and to start playing before the whole file has arrived.
    /// </summary>
    public static class VideoService
    {
        public static HttpResponse Serve(string path, string rangeHeader, string contentType = "video/mp4")
        {
            if (!File.Exists(path))
            {
                return HttpResponse.Error(404, "no_video", "This game has no trailer.");
            }

            var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 64 * 1024, FileOptions.SequentialScan);
            var total = file.Length;
            long start = 0;
            var end = total - 1;
            var partial = false;

            if (!string.IsNullOrEmpty(rangeHeader) && rangeHeader.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
            {
                // Only the first range of "bytes=a-b[,c-d]" is honoured; browsers ask for one.
                var spec = rangeHeader.Substring(6).Split(',')[0].Trim();
                var dash = spec.IndexOf('-');
                if (dash >= 0)
                {
                    var first = spec.Substring(0, dash).Trim();
                    var last = spec.Substring(dash + 1).Trim();
                    long a, b;
                    if (first.Length == 0 && long.TryParse(last, out b))
                    {
                        start = Math.Max(0, total - b); // suffix range: last b bytes
                        partial = true;
                    }
                    else if (long.TryParse(first, out a))
                    {
                        start = a;
                        if (last.Length > 0 && long.TryParse(last, out b))
                        {
                            end = Math.Min(b, total - 1);
                        }

                        partial = true;
                    }
                }

                if (partial && (start >= total || start > end))
                {
                    file.Dispose();
                    var invalid = new HttpResponse { Status = 416, ContentType = null };
                    invalid.Headers["Content-Range"] = $"bytes */{total}";
                    return invalid;
                }
            }

            file.Seek(start, SeekOrigin.Begin);
            var response = new HttpResponse
            {
                Status = partial ? 206 : 200,
                ContentType = contentType,
                BodyStream = file,
                BodyLength = end - start + 1
            };
            response.Headers["Accept-Ranges"] = "bytes";
            response.Headers["Cache-Control"] = "public, max-age=86400";
            if (partial)
            {
                response.Headers["Content-Range"] = $"bytes {start}-{end}/{total}";
            }

            return response;
        }
    }
}
