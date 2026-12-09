using Playnite.SDK;
using Playnite.SDK.Events;
using Playnite.SDK.Plugins;
using PlayniteWebOS.Api;
using PlayniteWebOS.Http;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows;

namespace PlayniteWebOS
{
    public class PlayniteWebOSPlugin : GenericPlugin
    {
        private const string MenuSection = "@CouchNite";
        private static readonly ILogger logger = LogManager.GetLogger();

        private ConfigStore config;
        private PairingManager pairing;
        private EventHub events;
        private ApiController controller;
        private MiniHttpServer server;
        private Timer libraryChangedDebounce;
        private ImageService images;
        private ExtraMetadata extras;
        private Timer warmTimer;
        private int warming;
        private volatile bool stopping;

        public override Guid Id { get; } = Guid.Parse("3f6a2c1e-8b4d-4e7a-9c51-2d7e0f9a6b13");

        public PlayniteWebOSPlugin(IPlayniteAPI api) : base(api)
        {
            Properties = new GenericPluginProperties { HasSettings = false };
            Loc.Init(api.ApplicationSettings.Language);
        }

        public override void OnApplicationStarted(OnApplicationStartedEventArgs args)
        {
            try
            {
                var dataPath = GetPluginUserDataPath();
                config = new ConfigStore(Path.Combine(dataPath, "config.json"));
                pairing = new PairingManager(PlayniteApi, config);
                events = new EventHub();
                images = new ImageService(PlayniteApi, Path.Combine(dataPath, "imagecache"));
                extras = new ExtraMetadata(PlayniteApi);
                var version = GetType().Assembly.GetName().Version.ToString(3);
                controller = new ApiController(PlayniteApi, pairing, events, images, extras, version);

                server = new MiniHttpServer(config.Config.Port, controller.Handle);
                server.Start();

                libraryChangedDebounce = new Timer(_ =>
                {
                    events.Publish("libraryUpdated", new { });
                    ScheduleWarmUp(5000);
                }, null, Timeout.Infinite, Timeout.Infinite);
                warmTimer = new Timer(_ => WarmUp(), null, Timeout.Infinite, Timeout.Infinite);
                ScheduleWarmUp(20000); // after Playnite has finished starting
                PlayniteApi.Database.Games.ItemCollectionChanged += (s, e) => LibraryChanged();
                PlayniteApi.Database.Games.ItemUpdated += (s, e) => LibraryChanged();

                logger.Info($"CouchNite: listening on port {config.Config.Port}");

                new Updates(PlayniteApi, GetType().Assembly.GetName().Version).CheckLater(30000);
            }
            catch (Exception e)
            {
                logger.Error(e, "CouchNite: failed to start server");
                PlayniteApi.Notifications.Add(new NotificationMessage(
                    "pnwebos-start-error",
                    Loc.T(
                        $"CouchNite: could not start the server on port {config?.Config.Port}. {e.Message}",
                        $"CouchNite: não foi possível iniciar o servidor na porta {config?.Config.Port}. {e.Message}"),
                    NotificationType.Error));
            }
        }

        public override void OnApplicationStopped(OnApplicationStoppedEventArgs args)
        {
            stopping = true;
            warmTimer?.Dispose();
            libraryChangedDebounce?.Dispose();
            server?.Dispose();
            events?.Dispose();
        }

        public override void OnGameStarted(OnGameStartedEventArgs args)
        {
            if (controller == null)
            {
                return;
            }

            controller.Backdrop.GameStarted(args.Game.Id);
            controller.Running[args.Game.Id] = new RunningGame { Id = args.Game.Id, Name = args.Game.Name, StartedAt = DateTime.Now };
            events.Publish("gameStarted", new { id = args.Game.Id, name = args.Game.Name });
        }

        public override void OnGameStopped(OnGameStoppedEventArgs args)
        {
            if (controller == null)
            {
                return;
            }

            controller.Running.TryRemove(args.Game.Id, out _);
            controller.Backdrop.GameStopped(args.Game.Id);
            events.Publish("gameStopped", new { id = args.Game.Id, name = args.Game.Name, elapsedSeconds = args.ElapsedSeconds });
        }

        public override void OnGameStartupCancelled(OnGameStartupCancelledEventArgs args)
        {
            controller?.Backdrop.Hide();
        }

        public override void OnGameInstalled(OnGameInstalledEventArgs args)
        {
            events?.Publish("gameInstalled", new { id = args.Game.Id, name = args.Game.Name });
        }

        private void ScheduleWarmUp(int delayMs)
        {
            warmTimer?.Change(delayMs, Timeout.Infinite);
        }

        /// <summary>Resizes every game's images ahead of time, one run at a time, at low priority.</summary>
        private void WarmUp()
        {
            if (stopping || Interlocked.Exchange(ref warming, 1) == 1)
            {
                return;
            }

            var thread = new Thread(() =>
            {
                try
                {
                    var games = PlayniteApi.Database.Games.Where(g => !g.Hidden).ToList();
                    images.Warm(games, extras, () => stopping);
                }
                catch (Exception e)
                {
                    logger.Warn(e, "CouchNite: image warm-up failed");
                }
                finally
                {
                    Interlocked.Exchange(ref warming, 0);
                }
            })
            {
                IsBackground = true,
                Priority = ThreadPriority.BelowNormal,
                Name = "PlayniteWebOS image warm-up"
            };
            thread.Start();
        }

        private void LibraryChanged()
        {
            // Library scans fire hundreds of updates: send one event when they settle.
            libraryChangedDebounce?.Change(3000, Timeout.Infinite);
        }

        public override IEnumerable<MainMenuItem> GetMainMenuItems(GetMainMenuItemsArgs args)
        {
            yield return new MainMenuItem
            {
                MenuSection = MenuSection,
                Description = Loc.T("Server address and paired TVs", "Endereço do servidor e TVs pareadas"),
                Action = _ => ShowServerInfo()
            };
            yield return new MainMenuItem
            {
                MenuSection = MenuSection,
                Description = Loc.T("Unpair all TVs", "Desparear todas as TVs"),
                Action = _ => UnpairAll()
            };
        }

        private void ShowServerInfo()
        {
            if (config == null)
            {
                PlayniteApi.Dialogs.ShowErrorMessage(Loc.T("The server did not start. Check the Playnite extensions.log.", "O servidor não foi iniciado. Veja o extensions.log do Playnite."), "CouchNite");
                return;
            }

            var sb = new StringBuilder();
            sb.AppendLine(Loc.T("On the TV, use \"Search network\" or type one of these addresses:", "Na TV, use \"Procurar na rede\" ou digite um destes endereços:"));
            sb.AppendLine();
            foreach (var ip in LocalAddresses())
            {
                sb.AppendLine($"    {ip}:{config.Config.Port}");
            }

            sb.AppendLine();
            var devices = config.DevicesSnapshot();
            if (devices.Count == 0)
            {
                sb.AppendLine(Loc.T("No paired TVs yet.", "Nenhuma TV pareada ainda."));
            }
            else
            {
                sb.AppendLine(Loc.T("Paired TVs:", "TVs pareadas:"));
                foreach (var d in devices)
                {
                    var seen = d.LastSeen.HasValue ? d.LastSeen.Value.ToString("g") : Loc.T("never", "nunca");
                    sb.AppendLine(Loc.T($"    • {d.Name} (last seen: {seen})", $"    • {d.Name} (último acesso: {seen})"));
                }
            }

            sb.AppendLine();
            sb.AppendLine(Loc.T($"Open event connections: {events.Count}", $"Conexões de eventos abertas: {events.Count}"));
            PlayniteApi.Dialogs.ShowMessage(sb.ToString(), "CouchNite");
        }

        private void UnpairAll()
        {
            if (pairing == null)
            {
                return;
            }

            var answer = PlayniteApi.Dialogs.ShowMessage(
                Loc.T("Every TV will need to pair again. Continue?", "Todas as TVs vão precisar parear de novo. Continuar?"),
                "CouchNite",
                MessageBoxButton.YesNo,
                MessageBoxImage.Question);
            if (answer == MessageBoxResult.Yes)
            {
                pairing.RemoveAllDevices();
            }
        }

        private static IEnumerable<string> LocalAddresses()
        {
            return NetworkInterface.GetAllNetworkInterfaces()
                .Where(n => n.OperationalStatus == OperationalStatus.Up &&
                            n.NetworkInterfaceType != NetworkInterfaceType.Loopback &&
                            n.NetworkInterfaceType != NetworkInterfaceType.Tunnel)
                .SelectMany(n => n.GetIPProperties().UnicastAddresses)
                .Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork)
                .Select(a => a.Address.ToString())
                .Where(a => !a.StartsWith("169.254."))
                .Distinct()
                .ToList();
        }
    }
}
