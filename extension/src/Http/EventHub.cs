using Playnite.SDK;
using Playnite.SDK.Data;
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Text;
using System.Threading;

namespace PlayniteWebOS.Http
{
    /// <summary>
    /// Server-Sent Events broadcaster. The TV uses EventSource, which reconnects by itself,
    /// so a dropped client is simply discarded.
    /// </summary>
    public class EventHub : IDisposable
    {
        private class Subscriber
        {
            public TcpClient Client;
            public Stream Stream;
        }

        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly List<Subscriber> subscribers = new List<Subscriber>();
        private readonly object sync = new object();
        private readonly Timer heartbeat;

        public EventHub()
        {
            heartbeat = new Timer(_ => Broadcast(Encoding.UTF8.GetBytes(": ping\n\n")), null, 20000, 20000);
        }

        public int Count
        {
            get { lock (sync) { return subscribers.Count; } }
        }

        public void Attach(TcpClient client, Stream stream)
        {
            client.ReceiveTimeout = 0;
            var headers = new Dictionary<string, string> { { "Cache-Control", "no-cache" } };
            MiniHttpServer.WriteHead(stream, 200, "text/event-stream; charset=utf-8", null, headers);
            var hello = Encoding.UTF8.GetBytes("retry: 3000\n: connected\n\n");
            stream.Write(hello, 0, hello.Length);
            stream.Flush();
            lock (sync)
            {
                subscribers.Add(new Subscriber { Client = client, Stream = stream });
            }
        }

        public void Publish(string eventName, object data)
        {
            var payload = $"event: {eventName}\ndata: {Serialization.ToJson(data)}\n\n";
            Broadcast(Encoding.UTF8.GetBytes(payload));
        }

        private void Broadcast(byte[] payload)
        {
            List<Subscriber> snapshot;
            lock (sync)
            {
                snapshot = new List<Subscriber>(subscribers);
            }

            foreach (var subscriber in snapshot)
            {
                try
                {
                    lock (subscriber)
                    {
                        subscriber.Stream.Write(payload, 0, payload.Length);
                        subscriber.Stream.Flush();
                    }
                }
                catch (Exception)
                {
                    Drop(subscriber);
                }
            }
        }

        private void Drop(Subscriber subscriber)
        {
            lock (sync)
            {
                subscribers.Remove(subscriber);
            }

            try { subscriber.Client.Close(); } catch { }
            logger.Debug("Playnite webOS: event subscriber disconnected");
        }

        public void Dispose()
        {
            heartbeat.Dispose();
            lock (sync)
            {
                foreach (var subscriber in subscribers)
                {
                    try { subscriber.Client.Close(); } catch { }
                }

                subscribers.Clear();
            }
        }
    }
}
