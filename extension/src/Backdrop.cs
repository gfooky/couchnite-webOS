using Playnite.SDK;
using Playnite.SDK.Models;
using PlayniteWebOS.Api;
using System;
using System.IO;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace PlayniteWebOS
{
    /// <summary>
    /// The game's artwork full screen on the PC, behind everything, for games started from the TV.
    /// It fills the moments the TV would otherwise show the Windows desktop: between a splash
    /// (Splash Plus) closing and the game appearing, and after the game closes until the TV is
    /// back on CouchNite. Not topmost, so the splash and the game cover it.
    /// Closed by the TV (POST /api/backdrop/hide), some seconds after the game stops, if the game
    /// never starts, or with Esc / a click on the PC.
    /// </summary>
    public class Backdrop
    {
        private const int AfterStopMs = 20000;
        private const int NeverStartedMs = 180000;
        // The TV reports it is back as soon as CouchNite is in front, but the screen still shows
        // the PC for a few seconds (Moonlight closing its stream, the input switching).
        private const int AfterReturnMs = 8000; // when the TV doesn't say (older TV app)

        private static readonly ILogger logger = LogManager.GetLogger();
        private readonly IPlayniteAPI api;
        private readonly ExtraMetadata extras;
        private Window window;
        private Guid gameId;
        private bool started;
        private Timer timer;

        public Backdrop(IPlayniteAPI api, ExtraMetadata extras)
        {
            this.api = api;
            this.extras = extras;
            timer = new Timer(_ => Hide(), null, Timeout.Infinite, Timeout.Infinite);
        }

        public void Show(Game game)
        {
            OnUi(() =>
            {
                CloseWindow();
                gameId = game.Id;
                started = false;
                try
                {
                    window = Build(game);
                    window.Show();
                    window.Activate(); // the foreground full-screen window hides the taskbar
                    timer.Change(NeverStartedMs, Timeout.Infinite);
                }
                catch (Exception e)
                {
                    logger.Warn(e, "CouchNite: could not show the backdrop");
                    window = null;
                }
            });
        }

        public void GameStarted(Guid id)
        {
            if (id != gameId)
            {
                return;
            }

            started = true;
            timer.Change(Timeout.Infinite, Timeout.Infinite); // stays while the game runs
        }

        public void GameStopped(Guid id)
        {
            if (id == gameId)
            {
                timer.Change(AfterStopMs, Timeout.Infinite);
            }
        }

        /// <summary>The TV is back on CouchNite. While the game still runs, keep it for its end.</summary>
        /// <param name="delaySeconds">how long to keep it (TV setting); null = the default</param>
        public void TvReturned(int? delaySeconds)
        {
            if (!started || api.Database.Games.Get(gameId)?.IsRunning != true)
            {
                var ms = delaySeconds.HasValue ? Math.Max(0, Math.Min(60, delaySeconds.Value)) * 1000 : AfterReturnMs;
                timer.Change(ms, Timeout.Infinite);
            }
        }

        public void Hide()
        {
            timer.Change(Timeout.Infinite, Timeout.Infinite);
            OnUi(CloseWindow);
        }

        private void CloseWindow()
        {
            if (window == null)
            {
                return;
            }

            var closing = window;
            window = null;
            try
            {
                closing.Close();
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: could not close the backdrop");
            }
        }

        private void OnUi(Action action)
        {
            try
            {
                // queued: never hold the caller (an HTTP request) while Playnite's UI is busy
                api.MainView.UIDispatcher.BeginInvoke((Action)(() =>
                {
                    try
                    {
                        action();
                    }
                    catch (Exception e)
                    {
                        logger.Warn(e, "CouchNite: backdrop");
                    }
                }));
            }
            catch (Exception e)
            {
                logger.Warn(e, "CouchNite: backdrop");
            }
        }

        private Window Build(Game game)
        {
            var grid = new Grid { Background = Brushes.Black };

            var art = Image(api.Database.GetFullFilePath(game.BackgroundImage)) ?? Image(api.Database.GetFullFilePath(game.CoverImage));
            if (art != null)
            {
                grid.Children.Add(new System.Windows.Controls.Image { Source = art, Stretch = Stretch.UniformToFill, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center });
            }

            // darker toward the bottom left, where the logo sits
            var shade = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(0.6, 1) };
            shade.GradientStops.Add(new GradientStop(Color.FromArgb(40, 0, 0, 0), 0));
            shade.GradientStops.Add(new GradientStop(Color.FromArgb(190, 0, 0, 0), 1));
            grid.Children.Add(new Border { Background = shade });

            var logo = Image(extras.PathFor(game.Id, ExtraMetadata.Logo));
            if (logo != null)
            {
                grid.Children.Add(new System.Windows.Controls.Image
                {
                    Source = logo,
                    Stretch = Stretch.Uniform,
                    MaxWidth = 640,
                    MaxHeight = 280,
                    Margin = new Thickness(96),
                    HorizontalAlignment = HorizontalAlignment.Left,
                    VerticalAlignment = VerticalAlignment.Bottom
                });
            }
            else
            {
                grid.Children.Add(new TextBlock
                {
                    Text = game.Name,
                    Foreground = Brushes.White,
                    FontSize = 64,
                    FontWeight = FontWeights.Bold,
                    TextWrapping = TextWrapping.Wrap,
                    MaxWidth = 1200,
                    Margin = new Thickness(96),
                    HorizontalAlignment = HorizontalAlignment.Left,
                    VerticalAlignment = VerticalAlignment.Bottom
                });
            }

            var w = new Window
            {
                Title = "CouchNite",
                WindowStyle = WindowStyle.None,
                ResizeMode = ResizeMode.NoResize,
                ShowInTaskbar = false,
                Topmost = false,
                Background = Brushes.Black,
                Cursor = Cursors.None,
                Left = 0,
                Top = 0,
                Width = SystemParameters.PrimaryScreenWidth,
                Height = SystemParameters.PrimaryScreenHeight,
                WindowStartupLocation = WindowStartupLocation.Manual,
                Content = grid
            };
            w.KeyDown += (s, e) =>
            {
                if (e.Key == Key.Escape)
                {
                    Hide();
                }
            };
            w.MouseDown += (s, e) => Hide();
            return w;
        }

        private static BitmapImage Image(string path)
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path))
            {
                return null;
            }

            try
            {
                var image = new BitmapImage();
                image.BeginInit();
                image.CacheOption = BitmapCacheOption.OnLoad; // don't keep the file locked
                image.UriSource = new Uri(path);
                image.EndInit();
                image.Freeze();
                return image;
            }
            catch (Exception e)
            {
                logger.Warn(e, $"CouchNite: backdrop image {path}");
                return null;
            }
        }
    }
}
