using Playnite.SDK.Data;
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Text;

namespace PlayniteWebOS.Http
{
    public class HttpRequest
    {
        public string Method { get; set; }
        public string Path { get; set; }
        public Dictionary<string, string> Query { get; set; }
        public Dictionary<string, string> Headers { get; set; }
        public string Body { get; set; }
        public string RemoteAddress { get; set; }
        public string LocalAddress { get; set; }

        /// <summary>Raw connection, used by handlers that keep it open (Server-Sent Events).</summary>
        public TcpClient Client { get; set; }
        public Stream Stream { get; set; }

        public string Q(string key)
        {
            return Query != null && Query.TryGetValue(key, out var value) ? value : null;
        }

        public string Header(string key)
        {
            return Headers != null && Headers.TryGetValue(key, out var value) ? value : null;
        }

        public T ReadJson<T>() where T : class, new()
        {
            if (string.IsNullOrWhiteSpace(Body))
            {
                return new T();
            }

            try
            {
                return Serialization.FromJson<T>(Body) ?? new T();
            }
            catch (Exception)
            {
                throw new ApiException(400, "invalid_json", "Request body is not valid JSON.");
            }
        }
    }

    public class HttpResponse
    {
        public int Status { get; set; } = 200;
        public string ContentType { get; set; } = "application/json; charset=utf-8";
        public byte[] Body { get; set; }
        public Dictionary<string, string> Headers { get; } = new Dictionary<string, string>();

        /// <summary>For large files: streamed instead of Body. The server disposes it.</summary>
        public Stream BodyStream { get; set; }
        public long BodyLength { get; set; }

        /// <summary>True when the handler took ownership of the connection.</summary>
        public bool Hijacked { get; set; }

        public static HttpResponse Json(object value, int status = 200)
        {
            var response = new HttpResponse
            {
                Status = status,
                Body = Encoding.UTF8.GetBytes(Serialization.ToJson(value))
            };
            response.Headers["Cache-Control"] = "no-store";
            return response;
        }

        public static HttpResponse Error(int status, string code, string message)
        {
            return Json(new { error = code, message }, status);
        }

        public static HttpResponse Bytes(byte[] data, string contentType, int cacheSeconds)
        {
            var response = new HttpResponse { Body = data, ContentType = contentType };
            response.Headers["Cache-Control"] = cacheSeconds > 0 ? $"public, max-age={cacheSeconds}" : "no-store";
            return response;
        }

        public static HttpResponse Redirect(string location)
        {
            var response = new HttpResponse { Status = 302, ContentType = null };
            response.Headers["Location"] = location;
            return response;
        }
    }

    public class ApiException : Exception
    {
        public int Status { get; }
        public string Code { get; }

        public ApiException(int status, string code, string message) : base(message)
        {
            Status = status;
            Code = code;
        }
    }
}
