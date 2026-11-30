using Playnite.SDK;
using PlayniteWebOS.Http;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace PlayniteWebOS
{
    /// <summary>
    /// Pairing: the TV asks, the PC shows a 4-digit code, the user types it on the TV,
    /// the TV gets a long-lived token. Every other API call needs that token.
    /// </summary>
    public class PairingManager
    {
        private class PendingPair
        {
            public string Id;
            public string Code;
            public string DeviceName;
            public DateTime ExpiresAt;
            public int Attempts;
        }

        private const int MaxAttempts = 5;
        private static readonly TimeSpan PairTimeout = TimeSpan.FromMinutes(5);
        private static readonly TimeSpan LastSeenResolution = TimeSpan.FromMinutes(10);

        private readonly IPlayniteAPI api;
        private readonly ConfigStore config;
        private readonly Dictionary<string, PendingPair> pending = new Dictionary<string, PendingPair>();
        private readonly object sync = new object();

        public PairingManager(IPlayniteAPI api, ConfigStore config)
        {
            this.api = api;
            this.config = config;
        }

        public string RequestPairing(string deviceName)
        {
            deviceName = CleanName(deviceName);
            PendingPair request;
            lock (sync)
            {
                foreach (var expired in pending.Values.Where(p => p.ExpiresAt < DateTime.UtcNow).ToList())
                {
                    pending.Remove(expired.Id);
                }

                if (pending.Count >= 5)
                {
                    throw new ApiException(429, "too_many_requests", "Too many pending pairing requests. Wait a few minutes.");
                }

                request = new PendingPair
                {
                    Id = Guid.NewGuid().ToString("N"),
                    Code = Crypto.RandomDigits(4),
                    DeviceName = deviceName,
                    ExpiresAt = DateTime.UtcNow + PairTimeout
                };
                pending[request.Id] = request;
            }

            ShowCode(request);
            return request.Id;
        }

        public PairedDevice ConfirmPairing(string requestId, string code)
        {
            PendingPair request;
            lock (sync)
            {
                if (requestId == null || !pending.TryGetValue(requestId, out request) || request.ExpiresAt < DateTime.UtcNow)
                {
                    if (requestId != null)
                    {
                        pending.Remove(requestId);
                    }

                    throw new ApiException(404, "pairing_expired", "The pairing request expired. Start again.");
                }

                if (!Crypto.FixedTimeEquals(request.Code, (code ?? "").Trim()))
                {
                    request.Attempts++;
                    if (request.Attempts >= MaxAttempts)
                    {
                        pending.Remove(request.Id);
                        throw new ApiException(403, "pairing_locked", "Wrong code too many times. Start again.");
                    }

                    throw new ApiException(403, "invalid_code", "Wrong code.");
                }

                pending.Remove(request.Id);
            }

            var device = new PairedDevice
            {
                Id = Guid.NewGuid().ToString("N"),
                Name = request.DeviceName,
                Token = Crypto.RandomToken(),
                PairedAt = DateTime.Now,
                LastSeen = DateTime.Now
            };
            config.Update(c => c.Devices.Add(device));

            api.Notifications.Remove(NotificationId(request.Id));
            api.Notifications.Add(new NotificationMessage(
                "pnwebos-paired-" + device.Id,
                Loc.T($"Playnite webOS: \"{device.Name}\" is now paired.", $"Playnite webOS: \"{device.Name}\" foi pareado."),
                NotificationType.Info));
            return device;
        }

        public PairedDevice Authenticate(string token)
        {
            if (string.IsNullOrEmpty(token))
            {
                return null;
            }

            var device = config.DevicesSnapshot().FirstOrDefault(d => Crypto.FixedTimeEquals(d.Token, token));
            if (device != null && (device.LastSeen == null || DateTime.Now - device.LastSeen.Value > LastSeenResolution))
            {
                config.Update(c =>
                {
                    var stored = c.Devices.FirstOrDefault(d => d.Id == device.Id);
                    if (stored != null)
                    {
                        stored.LastSeen = DateTime.Now;
                    }
                });
            }

            return device;
        }

        public void RemoveDevice(string deviceId)
        {
            config.Update(c => c.Devices.RemoveAll(d => d.Id == deviceId));
        }

        public void RemoveAllDevices()
        {
            config.Update(c => c.Devices.Clear());
        }

        private void ShowCode(PendingPair request)
        {
            var text = Loc.T(
                $"Playnite webOS: \"{request.DeviceName}\" wants to connect. Code: {request.Code}",
                $"Playnite webOS: \"{request.DeviceName}\" quer se conectar. Código: {request.Code}");
            api.Notifications.Add(new NotificationMessage(NotificationId(request.Id), text, NotificationType.Info));
            api.MainView.UIDispatcher.BeginInvoke(new Action(() =>
                api.Dialogs.ShowMessage(
                    Loc.T(
                        $"\"{request.DeviceName}\" wants to connect to this Playnite.\n\nEnter this code on the TV:\n\n{request.Code}\n\nIf this wasn't you, ignore it. The code expires in 5 minutes.",
                        $"\"{request.DeviceName}\" quer se conectar a este Playnite.\n\nDigite este código na TV:\n\n{request.Code}\n\nSe não foi você, ignore. O código expira em 5 minutos."),
                    Loc.T("Playnite webOS — pairing", "Playnite webOS — pareamento"))));
        }

        private static string NotificationId(string requestId)
        {
            return "pnwebos-pair-" + requestId;
        }

        private static string CleanName(string name)
        {
            name = (name ?? "").Trim();
            var sb = new StringBuilder();
            foreach (var ch in name)
            {
                if (!char.IsControl(ch))
                {
                    sb.Append(ch);
                }
            }

            name = sb.ToString();
            if (name.Length == 0)
            {
                name = "TV";
            }

            return name.Length > 40 ? name.Substring(0, 40) : name;
        }
    }

    internal static class Crypto
    {
        private static readonly RandomNumberGenerator rng = RandomNumberGenerator.Create();

        public static string RandomDigits(int count)
        {
            var sb = new StringBuilder();
            var buffer = new byte[1];
            while (sb.Length < count)
            {
                lock (rng)
                {
                    rng.GetBytes(buffer);
                }

                if (buffer[0] < 250)
                {
                    sb.Append((char)('0' + buffer[0] % 10));
                }
            }

            return sb.ToString();
        }

        public static string RandomToken()
        {
            var bytes = new byte[32];
            lock (rng)
            {
                rng.GetBytes(bytes);
            }

            return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        }

        public static bool FixedTimeEquals(string a, string b)
        {
            if (a == null || b == null || a.Length != b.Length)
            {
                return false;
            }

            var diff = 0;
            for (var i = 0; i < a.Length; i++)
            {
                diff |= a[i] ^ b[i];
            }

            return diff == 0;
        }
    }
}
