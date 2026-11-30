using Playnite.SDK;
using Playnite.SDK.Data;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace PlayniteWebOS
{
    public class PluginConfig
    {
        public int Port { get; set; } = 7380;
        public List<PairedDevice> Devices { get; set; } = new List<PairedDevice>();
    }

    public class PairedDevice
    {
        public string Id { get; set; }
        public string Name { get; set; }
        public string Token { get; set; }
        public DateTime PairedAt { get; set; }
        public DateTime? LastSeen { get; set; }
    }

    /// <summary>Plain JSON file in the extension's data folder. Every write goes through Update().</summary>
    public class ConfigStore
    {
        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly string path;
        private readonly object sync = new object();

        public PluginConfig Config { get; private set; }

        public ConfigStore(string path)
        {
            this.path = path;
            Config = Load();
        }

        private PluginConfig Load()
        {
            try
            {
                if (File.Exists(path))
                {
                    var config = Serialization.FromJson<PluginConfig>(File.ReadAllText(path)) ?? new PluginConfig();
                    if (config.Devices == null)
                    {
                        config.Devices = new List<PairedDevice>();
                    }

                    if (config.Port <= 0 || config.Port > 65535)
                    {
                        config.Port = 7380;
                    }

                    return config;
                }
            }
            catch (Exception e)
            {
                logger.Error(e, "Playnite webOS: failed to read config, using defaults");
            }

            return new PluginConfig();
        }

        public void Update(Action<PluginConfig> change)
        {
            lock (sync)
            {
                change(Config);
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                var temp = path + ".tmp";
                File.WriteAllText(temp, Serialization.ToJson(Config, true));
                if (File.Exists(path))
                {
                    File.Delete(path);
                }

                File.Move(temp, path);
            }
        }

        public List<PairedDevice> DevicesSnapshot()
        {
            lock (sync)
            {
                return Config.Devices.ToList();
            }
        }
    }
}
