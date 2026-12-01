using Playnite.SDK;
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace PlayniteWebOS.Http
{
    /// <summary>
    /// Minimal HTTP/1.1 server on a raw TcpListener.
    /// HttpListener would need an admin-registered URL ACL to listen on the LAN,
    /// this does not. One request per connection (Connection: close).
    /// </summary>
    public class MiniHttpServer : IDisposable
    {
        private const int MaxHeaderBytes = 16 * 1024;
        private const int MaxBodyBytes = 64 * 1024;

        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly Func<HttpRequest, HttpResponse> handler;
        private TcpListener listener;
        private CancellationTokenSource cts;

        public int Port { get; }

        public MiniHttpServer(int port, Func<HttpRequest, HttpResponse> handler)
        {
            Port = port;
            this.handler = handler;
        }

        public void Start()
        {
            cts = new CancellationTokenSource();
            listener = new TcpListener(IPAddress.Any, Port);
            listener.Start();
            Task.Run(AcceptLoop);
        }

        public void Dispose()
        {
            try { cts?.Cancel(); } catch { }
            try { listener?.Stop(); } catch { }
        }

        private async Task AcceptLoop()
        {
            while (!cts.IsCancellationRequested)
            {
                TcpClient client;
                try
                {
                    client = await listener.AcceptTcpClientAsync().ConfigureAwait(false);
                }
                catch (Exception e)
                {
                    if (cts.IsCancellationRequested || e is ObjectDisposedException)
                    {
                        break;
                    }

                    logger.Error(e, "CouchNite: accept failed");
                    continue;
                }

                _ = Task.Run(() => HandleClient(client));
            }
        }

        private void HandleClient(TcpClient client)
        {
            var hijacked = false;
            try
            {
                client.NoDelay = true;
                client.ReceiveTimeout = 10000;
                client.SendTimeout = 10000;
                var stream = client.GetStream();
                var request = ReadRequest(stream);
                if (request == null)
                {
                    return;
                }

                request.Client = client;
                request.Stream = stream;
                request.RemoteAddress = (client.Client.RemoteEndPoint as IPEndPoint)?.Address.ToString();
                request.LocalAddress = (client.Client.LocalEndPoint as IPEndPoint)?.Address.ToString();

                HttpResponse response;
                if (request.Method == "OPTIONS")
                {
                    response = new HttpResponse { Status = 204, ContentType = null };
                }
                else
                {
                    try
                    {
                        response = handler(request);
                    }
                    catch (Exception e)
                    {
                        logger.Error(e, $"CouchNite: error handling {request.Method} {request.Path}");
                        response = HttpResponse.Error(500, "internal_error", e.Message);
                    }
                }

                if (response.Hijacked)
                {
                    hijacked = true;
                    return;
                }

                if (response.BodyStream != null)
                {
                    // A paused video player stops reading for a while; don't drop it too early.
                    client.SendTimeout = 60000;
                }

                WriteResponse(stream, response, request.Method == "HEAD");
            }
            catch (IOException)
            {
                // client went away
            }
            catch (Exception e)
            {
                logger.Debug($"CouchNite: connection error: {e.Message}");
            }
            finally
            {
                if (!hijacked)
                {
                    try { client.Close(); } catch { }
                }
            }
        }

        private static HttpRequest ReadRequest(NetworkStream stream)
        {
            var buffer = new byte[8192];
            var head = new MemoryStream();
            var headerEnd = -1;
            while (headerEnd < 0)
            {
                var read = stream.Read(buffer, 0, buffer.Length);
                if (read <= 0)
                {
                    return null;
                }

                head.Write(buffer, 0, read);
                if (head.Length > MaxHeaderBytes)
                {
                    throw new InvalidDataException("Request headers too large");
                }

                headerEnd = IndexOfHeaderEnd(head.GetBuffer(), (int)head.Length);
            }

            var all = head.ToArray();
            var lines = Encoding.ASCII.GetString(all, 0, headerEnd).Split(new[] { "\r\n" }, StringSplitOptions.None);
            var requestLine = lines[0].Split(' ');
            if (requestLine.Length < 2)
            {
                return null;
            }

            var request = new HttpRequest
            {
                Method = requestLine[0].ToUpperInvariant(),
                Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase),
                Query = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            };

            for (var i = 1; i < lines.Length; i++)
            {
                var colon = lines[i].IndexOf(':');
                if (colon > 0)
                {
                    request.Headers[lines[i].Substring(0, colon).Trim()] = lines[i].Substring(colon + 1).Trim();
                }
            }

            var target = requestLine[1];
            var questionMark = target.IndexOf('?');
            var pathPart = questionMark >= 0 ? target.Substring(0, questionMark) : target;
            request.Path = Uri.UnescapeDataString(pathPart);
            if (questionMark >= 0)
            {
                foreach (var pair in target.Substring(questionMark + 1).Split('&'))
                {
                    if (pair.Length == 0)
                    {
                        continue;
                    }

                    var eq = pair.IndexOf('=');
                    var key = eq >= 0 ? pair.Substring(0, eq) : pair;
                    var value = eq >= 0 ? pair.Substring(eq + 1) : "";
                    request.Query[Unescape(key)] = Unescape(value);
                }
            }

            int contentLength;
            int.TryParse(request.Header("Content-Length"), out contentLength);
            if (contentLength > MaxBodyBytes)
            {
                throw new InvalidDataException("Request body too large");
            }

            var bodyStart = headerEnd + 4;
            var body = new byte[Math.Max(0, contentLength)];
            var have = Math.Min(all.Length - bodyStart, body.Length);
            Array.Copy(all, bodyStart, body, 0, have);
            while (have < body.Length)
            {
                var read = stream.Read(body, have, body.Length - have);
                if (read <= 0)
                {
                    break;
                }

                have += read;
            }

            request.Body = Encoding.UTF8.GetString(body, 0, have);
            return request;
        }

        private static string Unescape(string value)
        {
            return Uri.UnescapeDataString(value.Replace('+', ' '));
        }

        private static int IndexOfHeaderEnd(byte[] data, int length)
        {
            for (var i = 0; i + 3 < length; i++)
            {
                if (data[i] == '\r' && data[i + 1] == '\n' && data[i + 2] == '\r' && data[i + 3] == '\n')
                {
                    return i;
                }
            }

            return -1;
        }

        private static void WriteResponse(Stream stream, HttpResponse response, bool headOnly)
        {
            if (response.BodyStream != null)
            {
                using (var source = response.BodyStream)
                {
                    WriteHead(stream, response.Status, response.ContentType, response.BodyLength, response.Headers);
                    if (!headOnly)
                    {
                        var buffer = new byte[64 * 1024];
                        var remaining = response.BodyLength;
                        while (remaining > 0)
                        {
                            var read = source.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
                            if (read <= 0)
                            {
                                break;
                            }

                            stream.Write(buffer, 0, read);
                            remaining -= read;
                        }
                    }
                }

                stream.Flush();
                return;
            }

            var body = response.Body ?? new byte[0];
            WriteHead(stream, response.Status, response.ContentType, body.Length, response.Headers);
            if (body.Length > 0 && !headOnly)
            {
                stream.Write(body, 0, body.Length);
            }

            stream.Flush();
        }

        /// <summary>Writes the status line and headers (CORS included: the TV app runs from file://).</summary>
        public static void WriteHead(Stream stream, int status, string contentType, long? contentLength, IDictionary<string, string> extraHeaders)
        {
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 ").Append(status).Append(' ').Append(ReasonPhrase(status)).Append("\r\n");
            if (contentType != null)
            {
                sb.Append("Content-Type: ").Append(contentType).Append("\r\n");
            }

            if (contentLength.HasValue)
            {
                sb.Append("Content-Length: ").Append(contentLength.Value).Append("\r\n");
            }

            sb.Append("Connection: close\r\n");
            sb.Append("Access-Control-Allow-Origin: *\r\n");
            sb.Append("Access-Control-Allow-Headers: Authorization, Content-Type, Range\r\n");
            sb.Append("Access-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\n");
            sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            sb.Append("Access-Control-Max-Age: 600\r\n");
            if (extraHeaders != null)
            {
                foreach (var header in extraHeaders)
                {
                    sb.Append(header.Key).Append(": ").Append(header.Value).Append("\r\n");
                }
            }

            sb.Append("\r\n");
            var bytes = Encoding.UTF8.GetBytes(sb.ToString());
            stream.Write(bytes, 0, bytes.Length);
        }

        private static string ReasonPhrase(int status)
        {
            switch (status)
            {
                case 200: return "OK";
                case 204: return "No Content";
                case 302: return "Found";
                case 400: return "Bad Request";
                case 401: return "Unauthorized";
                case 403: return "Forbidden";
                case 404: return "Not Found";
                case 405: return "Method Not Allowed";
                case 409: return "Conflict";
                case 206: return "Partial Content";
                case 416: return "Range Not Satisfiable";
                case 429: return "Too Many Requests";
                default: return status >= 500 ? "Internal Server Error" : "Unknown";
            }
        }
    }
}
