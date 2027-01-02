/* App state, boot, remote-key dispatch and the "play on PC" flow. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});
  var Keys = PW.Keys;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var t = PW.t;

  PW.VERSION = '0.7.3';

  var DEFAULT_SETTINGS = {
    mode: 'hdmi', // hdmi | moonlight | none
    pcInput: null, // {port, label, appId}: detected or chosen the first time you play
    moonlightAppId: 'com.limelight.webos',
    moonlightApp: 'Desktop', // the Sunshine app Moonlight opens straight into; '' = Moonlight's own home
    homeTrailers: true,
    performance: false, // no animations and no trailer previews, for slower TVs
    language: 'auto', // auto (TV language) | en | pt
    waitForGame: 45, // seconds to wait for the game to open before switching inputs (0 = no wait)
    pcBackdrop: true, // the PC shows the game's artwork, not its desktop, before and after the game
    backdropDelay: 8, // seconds the artwork stays on the PC after the TV is back (the screen lags behind)
    splashNow: true, // Splash Plus on the PC: switch right away, its splash shows while the game loads
    returnOnExit: true, // the TV comes back to CouchNite when the game closes (background service)
    wakeOnLan: true, // wake the PC with a magic packet when it doesn't answer
    clock: '24h', // 24h | 12h | off
    screensaver: 5, // minutes idle before the artwork slideshow (0 = off)
    screensaverSource: [], // any of favorites | installed | recent; empty = whole library
    holdTvScreensaver: true, // while ours is on, keep the TV's own screensaver from covering it
    accent: 'orange', // key of PW.ui.ACCENTS (orange matches the CouchNite logo)
    cardSize: 'medium', // small | medium | large
    cardStyle: 'cover', // cover (portrait) | banner (landscape artwork + logo)
    previewVolume: 0, // home trailer preview volume, % (0 = muted)
    previewDelay: 2.5, // seconds the focus rests on a game before its trailer starts
    librarySort: 'name', // name | lastActivity | added | playtime
    showHidden: false,
    detailMusic: true, // UniPlaySong music on the game page
    musicVolume: 45, // its volume, %
    parental: null, // {on, pinHash, blocked: ['rating:PEGI 18', 'tag:...']}
    homeRows: null, // [{key, on}] in display order; null = defaults
    autoUpdate: true // look for a new release on GitHub when the app opens and offer to install it
  };

  var WAKE_WAIT_S = 120; // Windows boot + Playnite start
  var UPDATE_EVERY_MS = 12 * 3600 * 1000;
  // streaming apps CouchNite knows: Moonlight and its fork with the same launch parameters
  var STREAM_APPS = [
    { id: 'com.limelight.webos', title: 'Moonlight' },
    { id: 'com.aurora.gamestream', title: 'Aurora' }
  ];

  var RELEASES_API = 'https://api.github.com/repos/gfooky/couchnite-webOS/releases/latest';
  // what's new of a release, as that version of the app has it (tv/changelog.json)
  var CHANGELOG_AT = 'https://raw.githubusercontent.com/gfooky/couchnite-webOS/v{version}/tv/changelog.json';

  function getJson(url) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url);
      xhr.timeout = 15000;
      xhr.onload = function () {
        // a packaged app reads its own files with status 0
        if (xhr.status !== 200 && xhr.status !== 0) return reject(new Error('HTTP ' + xhr.status));
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch (e) {
          reject(e);
        }
      };
      xhr.onerror = xhr.ontimeout = function () {
        reject(new Error('request failed: ' + url));
      };
      xhr.send();
    });
  }

  /** a > b for versions like "0.7.10" (-1, 0, 1). */
  function compareVersions(a, b) {
    var x = String(a || '0').split('.');
    var y = String(b || '0').split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (Number(x[i]) || 0) - (Number(y[i]) || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }
  PW.compareVersions = compareVersions;

  var App = {
    server: null,
    api: null,
    games: [],
    index: {},
    settings: null,

    start: function () {
      fitStage();
      window.addEventListener('resize', fitStage);
      Screens.init(document.getElementById('app'));
      PW.Trailer.init(document.getElementById('stage'));
      this.settings = Object.assign({}, DEFAULT_SETTINGS, PW.store.get('settings', {}));
      // before 0.6.6 the screensaver took a single group ('all' = whole library)
      var ss = this.settings.screensaverSource;
      if (!Array.isArray(ss)) this.settings.screensaverSource = ss && ss !== 'all' ? [ss] : [];
      // older versions: the home preview was either muted or at full volume
      if ('previewSound' in this.settings) {
        if (this.settings.previewSound) this.settings.previewVolume = 100;
        delete this.settings.previewSound;
      }
      PW.i18n.setLanguage(this.settings.language);
      this.applyLook();
      bindInput();
      this.startClock();
      this.loadChangelog();
      PW.Screensaver.init(this, document.getElementById('stage'));

      var saved = PW.store.get('server', null);
      if (!saved || !saved.token) {
        Screens.reset(new PW.ConnectScreen(this));
      } else {
        this.useServer(saved);
        this.openHome();
      }
      PW.Platform.watchLaunch(this.onLaunch.bind(this));
    },

    /* ------------------------------------------- opened at a game */

    /**
     * Another app opened this one with {gameId, action: 'open' | 'play'} (README, "Opening a
     * game from other apps"). Any other launch, like the service's return, has no gameId.
     */
    onLaunch: function (params) {
      var id = typeof params.gameId === 'string' ? params.gameId.trim().toLowerCase() : '';
      if (!id || !this.server || !this.server.token) return;
      // a game is already on its way to the TV: don't start another over it
      if (this.busy) return;
      this.launchTarget = { id: id, play: params.action === 'play' };
      if (this.opening) return; // openHome goes there when it is done
      this.goToLaunchTarget();
    },

    /**
     * Connects again and then opens the game: the library may be old by now, and the PC asleep.
     * Waits for the app to be on screen, because coming back cancels the return after a game.
     */
    goToLaunchTarget: function () {
      if (document.hidden) return; // visibilitychange calls it again
      if (PW.Screensaver.active) PW.Screensaver.hide();
      PW.Screensaver.poke();
      this.rediscovered = false;
      this.openHome();
    },

    /** The library is loaded and Home is open: the page of the game asked for, and Play. */
    showLaunchTarget: function () {
      var target = this.launchTarget;
      if (!target || document.hidden) return;
      this.launchTarget = null;
      var game = this.gameById(target.id); // hidden and blocked games aren't in the index
      if (!game) {
        this.toast(t('toast.gameNotFound'));
        return;
      }
      this.openDetail(game.id);
      // not installed: Play would start a download on the PC, so that stays a choice on the page
      if (target.play && game.installed) this.play(game, this.settings.mode);
    },

    /** Rebuilds every screen (used after a language change). */
    restartUi: function (reopen, focusSelector) {
      PW.i18n.setLanguage(this.settings.language);
      if (!this.server || !this.server.token) {
        Screens.reset(new PW.ConnectScreen(this));
        return;
      }
      Screens.reset(new PW.HomeScreen(this));
      if (reopen === 'settings') {
        var settings = new PW.SettingsScreen(this);
        Screens.push(settings);
        if (focusSelector) Nav.focus(settings.el.querySelector(focusSelector));
      }
    },

    useServer: function (server) {
      if (this.api) this.api.stopListening();
      this.server = server;
      this.api = new PW.Api(server.url, server.token);
      PW.store.set('server', server);
    },

    forgetServer: function () {
      var last = this.server;
      if (this.api) this.api.stopListening();
      PW.store.set('server', last ? { url: last.url, name: last.name } : null);
      PW.store.set('moonlight', null); // the cached Moonlight host belongs to that PC
      this.server = null;
      this.api = null;
      this.games = [];
      this.index = {};
      this.stopOpening();
      Screens.reset(new PW.ConnectScreen(this, { lastServer: last ? { url: last.url, name: last.name } : null }));
    },

    /**
     * Settings back to their defaults. Kept: the PC input and Moonlight app (found on this TV,
     * not preferences) and parental control (it is behind its PIN).
     */
    restoreDefaults: function () {
      var old = this.settings;
      this.settings = Object.assign({}, DEFAULT_SETTINGS, {
        pcInput: old.pcInput,
        moonlightAppId: old.moonlightAppId,
        parental: old.parental
      });
      this.saveSettings();
      PW.Screensaver.syncHold();
      this.startClock();
    },

    saveSettings: function () {
      PW.store.set('settings', this.settings);
      this.applyLook();
    },

    /** Settings that change the whole page (classes and CSS variables on <body>). */
    applyLook: function () {
      var s = this.settings;
      var body = document.body;
      body.classList.toggle('perf', !!s.performance);
      var accent = PW.ui.ACCENTS[s.accent] || PW.ui.ACCENTS.orange;
      var rgb = [1, 3, 5].map(function (i) {
        return parseInt(accent.substr(i, 2), 16);
      });
      body.style.setProperty('--accent', accent);
      body.style.setProperty('--accent-rgb', rgb.join(', '));
      // darker shade for accent text on white (focused rows)
      body.style.setProperty(
        '--accent-dark',
        'rgb(' +
          rgb
            .map(function (c) {
              return Math.round(c * 0.62);
            })
            .join(', ') +
          ')'
      );
      var layout = PW.ui.cardLayout(s);
      body.style.setProperty('--card-w', layout.width + 'px');
      body.style.setProperty('--card-h', layout.height + 'px');
      body.classList.toggle('cards-banner', s.cardStyle === 'banner');
    },

    /** Home rows in display order, with new row types added (on) at the end. */
    homeRowsConfig: function () {
      var defaults = ['continue', 'favorites', 'installed', 'added', 'sources', 'mostPlayed'];
      var saved = (this.settings.homeRows || []).filter(function (r) {
        return defaults.indexOf(r.key) >= 0;
      });
      var known = saved.map(function (r) {
        return r.key;
      });
      defaults.forEach(function (key) {
        if (known.indexOf(key) < 0) saved.push({ key: key, on: true });
      });
      return saved.map(function (r) {
        return { key: r.key, on: r.on !== false };
      });
    },

    /** Redraws every open screen with the current data and settings. */
    refreshScreens: function () {
      Screens.stack.forEach(function (screen) {
        if (screen.refresh) screen.refresh();
      });
    },

    /** Forgets the openHome under way, and the game it was going to. */
    stopOpening: function () {
      this.openRun = (this.openRun || 0) + 1;
      this.opening = false;
      this.launchTarget = null;
    },

    openHome: function () {
      var self = this;
      // called again meanwhile (the PC found by the connect screen, a launch): the last one wins
      var run = (this.openRun = (this.openRun || 0) + 1);
      this.opening = true;
      this.showOverlay(t('app.connecting'), this.server.name || this.server.url);
      // A quick hello first: if the PC moved to another address we know in 3 s, not 30.
      return this.api
        .info(3000)
        .then(function (info) {
          self.rememberWake(info);
          self.rememberFeatures(info);
          if (PW.Platform.isWebOS) {
            // fills the caches before the first Play
            self.findStreamApps().then(function () {
              self.moonlightInfo();
            });
          }
          // the TV's clock can be years off: measure "recent" against the PC's
          if (info && info.now) self.clockOffset = Date.parse(info.now) - Date.now();
          return self.loadLibrary();
        })
        .then(function () {
          if (run !== self.openRun) return;
          self.opening = false;
          self.hideOverlay();
          self.rediscovered = false;
          Screens.reset(new PW.HomeScreen(self));
          self.listen();
          self.loadRunning();
          self.scheduleUpdateCheck();
          self.showLaunchTarget();
        })
        .catch(function (error) {
          if (run !== self.openRun) return;
          self.hideOverlay();
          if (error.status === 401) {
            self.forgetServer();
            return;
          }
          // The PC may just have a new IP address: look for it by name before giving up.
          if ((error.code === 'network' || error.code === 'timeout') && !self.rediscovered) {
            self.rediscovered = true;
            return self.rediscover().then(function (found) {
              if (run !== self.openRun) return;
              if (found) return self.openHome();
              // Not on the network at all: maybe off or asleep. Wake it and wait for Playnite.
              return self.wakeAndWait().then(function (up) {
                if (run !== self.openRun) return;
                if (up) return self.openHome();
                self.showConnectError(error);
              });
            });
          }
          self.showConnectError(error);
        });
    },

    showConnectError: function (error) {
      this.stopOpening();
      Screens.reset(
        new PW.ConnectScreen(this, {
          error: t('connect.failed', { name: this.server.name || this.server.url, error: PW.errorText(error) }),
          lastServer: { url: this.server.url, name: this.server.name }
        })
      );
    },

    /** Finds the paired PC (by its name) at a new address: first by hostname, then by scanning. */
    rediscover: function () {
      var self = this;
      var name = this.server && this.server.name;
      if (!name) return Promise.resolve(false);
      this.showOverlay(t('app.searching'), name);
      function samePc(url) {
        return new PW.Api(url)
          .info(2500)
          .then(function (info) {
            return info && info.app === 'playnite-webos' && info.name === name ? url : null;
          })
          .catch(function () {
            return null;
          });
      }
      return samePc(PW.Api.normalizeBaseUrl(name))
        .then(function (url) {
          if (url) return url;
          return PW.Platform.getLocalIp()
            .catch(function () {
              return null;
            })
            .then(function (ip) {
              if (!ip) return null;
              var found = null;
              return PW.Api.scan(ip.split('.').slice(0, 3).join('.'), function (server) {
                if (!found && server.name === name) found = server.url;
              }).then(function () {
                return found;
              });
            });
        })
        .then(function (url) {
          self.hideOverlay();
          if (!url) return false;
          self.useServer(Object.assign({}, self.server, { url: url }));
          return true;
        });
    },

    /** What the PC offers beyond the basics: Splash Plus (settings show its option only then). */
    rememberFeatures: function (info) {
      var features = (info && info.features) || {};
      var splash = !!features.splashPlus;
      var backdrop = !!features.backdrop;
      var version = (info && info.version) || '';
      if (!this.server || (this.server.splashPlus === splash && this.server.backdrop === backdrop && this.server.version === version)) return;
      this.server.splashPlus = splash;
      this.server.backdrop = backdrop;
      this.server.version = version; // the Playnite extension's, shown in About
      PW.store.set('server', this.server);
    },

    /* ---------------------------------------------------------- updates */

    /**
     * The newest release on GitHub: {version, ipkUrl, pageUrl, canInstall}. On the TV the
     * background service asks (it can also install); in a browser, the page itself.
     */
    latestRelease: function () {
      var ask = PW.Platform.isWebOS
        ? PW.Platform.service('checkUpdate', {})
        : fetch(RELEASES_API)
            .then(function (r) {
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            })
            .then(function (release) {
              return { version: String(release.tag_name || '').replace(/^v/, ''), pageUrl: release.html_url, canInstall: false };
            });
      return ask.then(function (release) {
        // a newer version's what's new comes from that version's own changelog file
        var notes =
          compareVersions(release.version, PW.VERSION) > 0
            ? getJson(CHANGELOG_AT.replace('{version}', release.version)).catch(function () {
                return null;
              })
            : Promise.resolve(null);
        return notes.then(function (changelog) {
          if (Array.isArray(changelog)) release.changelog = changelog;
          PW.store.set('update', { checkedAt: Date.now(), latest: release });
          return release;
        });
      });
    },

    /** What's new in this version and before it (tv/changelog.json, shipped with the app). */
    loadChangelog: function () {
      var self = this;
      this.changelog = [];
      getJson('changelog.json').then(
        function (list) {
          if (Array.isArray(list)) self.changelog = list;
        },
        function (error) {
          console.warn('changelog', error);
        }
      );
    },

    /** The full what's new: the newest release's own list when there is one, else this app's. */
    changelogEntries: function () {
      var update = this.availableUpdate();
      return update && Array.isArray(update.changelog) && update.changelog.length ? update.changelog : this.changelog || [];
    },

    /** The entries of versions newer than this app. */
    newChanges: function () {
      return this.changelogEntries().filter(function (entry) {
        return /^\d+(\.\d+)*$/.test(entry.version) && compareVersions(entry.version, PW.VERSION) > 0;
      });
    },

    /** What the last check found, if it is newer than this app. */
    availableUpdate: function () {
      var saved = PW.store.get('update', null);
      var latest = saved && saved.latest;
      return latest && compareVersions(latest.version, PW.VERSION) > 0 ? latest : null;
    },

    /** Soon after the app opens, then twice a day while it stays open. */
    scheduleUpdateCheck: function () {
      var self = this;
      clearTimeout(this.updateTimer);
      if (!this.settings.autoUpdate) return;
      var saved = PW.store.get('update', null);
      var due = !saved || !saved.checkedAt || Date.now() - saved.checkedAt > UPDATE_EVERY_MS;
      this.updateTimer = setTimeout(
        function () {
          self
            .latestRelease()
            .then(function () {
              self.showUpdateBadge();
            })
            .catch(function (error) {
              console.warn('update check failed', error);
            })
            .then(function () {
              self.scheduleUpdateCheck();
            });
        },
        due ? 15000 : UPDATE_EVERY_MS - (Date.now() - saved.checkedAt)
      );
      this.showUpdateBadge(); // found earlier and not installed yet
    },

    /** A new version shows as a dot on the Settings button (and on About), never as a popup. */
    updateBadgeOn: function () {
      return !!(this.settings && this.settings.autoUpdate && this.availableUpdate());
    },

    showUpdateBadge: function () {
      var on = this.updateBadgeOn();
      var nodes = document.querySelectorAll('.topbar [data-act="settings"], .category[data-cat="about"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle('has-update', on);
    },

    /** Settings > About > Updates: asks whether to install the newer release. */
    offerUpdate: function () {
      var self = this;
      var release = this.availableUpdate();
      if (!release) return false;
      if (!release.canInstall || !release.ipkUrl) {
        this.toast(t('update.manualOnly', { version: release.version }));
        return true;
      }
      Screens.push(
        new PW.DialogScreen({
          title: t('update.available', { version: release.version }),
          hint: t('update.hint'),
          details: this.changesHtml(this.newChanges()),
          options: [
            { value: 'now', label: t('update.now') },
            { value: 'later', label: t('update.later') }
          ],
          onChoose: function (value) {
            if (value === 'now') self.installUpdate(release);
          }
        })
      );
      return true;
    },

    /** Lists of changes, one per version (newest first), for the update question. */
    changesHtml: function (entries) {
      var lang = PW.i18n.current() === 'pt' ? 'pt' : 'en';
      var several = entries.length > 1;
      return entries
        .map(function (entry) {
          return (
            (several ? '<b>' + PW.esc(entry.version) + '</b>' : '') +
            '<ul>' +
            (entry[lang] || entry.en || [])
              .map(function (line) {
                return '<li>' + PW.esc(line) + '</li>';
              })
              .join('') +
            '</ul>'
          );
        })
        .join('');
    },

    /** Settings > About: look now, and offer it if there is one. */
    checkUpdateNow: function () {
      var self = this;
      this.toast(t('update.checking'));
      return this.latestRelease().then(
        function () {
          self.showUpdateBadge();
          if (!self.offerUpdate()) self.toast(t('update.upToDate'));
        },
        function () {
          self.toast(t('update.checkFailed'));
        }
      );
    },

    installUpdate: function (release) {
      var self = this;
      this.showOverlay(t('update.installing', { version: release.version }), t('update.downloading'));
      PW.Platform.service('installUpdate', { url: release.ipkUrl }).then(
        function () {
          // the install closes this app; the service opens the new one
          self.setOverlayText(t('update.restarting'));
        },
        function (error) {
          self.hideOverlay();
          self.toast(t('update.failed', { error: error.message }));
        }
      );
    },

    /* ------------------------------------------------------ Wake-on-LAN */

    /** Keeps the PC's network cards (sent to paired TVs only) for waking it later. */
    rememberWake: function (info) {
      var wake = info && info.wake;
      if (!wake || !wake.length || !this.server) return;
      if (JSON.stringify(wake) === JSON.stringify(this.server.wake)) return;
      this.server.wake = wake;
      PW.store.set('server', this.server);
    },

    /** Sends magic packets to every card the PC reported. Resolves true if any went out. */
    wakePc: function () {
      var targets = (this.server && this.server.wake) || [];
      return Promise.all(
        targets.map(function (target) {
          return PW.Platform.service('wake', { mac: target.mac, broadcast: target.broadcast, ip: target.ip }).then(
            function () {
              return true;
            },
            function (error) {
              console.warn('wake failed', error);
              return false;
            }
          );
        })
      ).then(function (sent) {
        return sent.indexOf(true) >= 0;
      });
    },

    /** Wakes the PC and waits (Back cancels) until Playnite answers. Resolves true when it does. */
    wakeAndWait: function () {
      var self = this;
      var server = this.server;
      if (!this.settings.wakeOnLan || !server || !server.wake || !server.wake.length || !PW.Platform.isWebOS) {
        return Promise.resolve(false);
      }
      return this.wakePc().then(function (sent) {
        if (!sent) return false;
        return new Promise(function (resolve) {
          var left = WAKE_WAIT_S;
          var stopped = false;
          var byName = PW.Api.normalizeBaseUrl(server.name);
          self.showOverlay(t('wake.title'), server.name);
          function hint() {
            self.setOverlayHint(t('wake.hint', { s: left }));
          }
          function done(url) {
            if (stopped) return;
            stopped = true;
            clearInterval(timer);
            self.overlayKeys = null;
            self.setOverlayHint('');
            self.hideOverlay();
            if (url && url !== server.url) self.useServer(Object.assign({}, server, { url: url }));
            resolve(!!url);
          }
          hint();
          var timer = setInterval(function () {
            left--;
            if (left <= 0) return done(null);
            if (left % 30 === 0) self.wakePc(); // packets get lost; a few more don't hurt
            hint();
          }, 1000);
          self.overlayKeys = function (key) {
            if (key === Keys.BACK || key === Keys.ESC) done(null);
          };
          // Windows boots, then Playnite starts: ask at the saved address and by the PC's name
          // (it may come back with another IP).
          function answers(url) {
            return new PW.Api(url)
              .info(2500)
              .then(function (info) {
                return info && info.app === 'playnite-webos' && info.name === server.name ? url : null;
              })
              .catch(function () {
                return null;
              });
          }
          (function probe() {
            if (stopped) return;
            answers(server.url)
              .then(function (url) {
                return url || answers(byName);
              })
              .then(function (url) {
                if (url) done(url);
                else setTimeout(probe, 2000);
              });
          })();
        });
      });
    },

    loadLibrary: function () {
      var self = this;
      return this.api.games(this.settings.showHidden).then(function (result) {
        // allGames keeps everything (the parental list is built from it); games is what shows
        self.allGames = result.items || [];
        self.games = self.allGames.filter(function (game) {
          return !PW.Parental.blocks(self, game);
        });
        self.index = {};
        self.games.forEach(function (game) {
          self.index[game.id] = game;
        });
      });
    },

    reloadLibrary: function (announce) {
      var self = this;
      return this.loadLibrary()
        .then(function () {
          Screens.stack.forEach(function (screen) {
            if (screen.refresh) screen.refresh();
          });
          if (announce) self.toast(t('toast.libraryUpdated', { n: self.games.length }));
        })
        .catch(function (error) {
          self.handleError(error);
        });
    },

    listen: function () {
      var self = this;
      var reloadTimer = null;
      function reloadSoon() {
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(function () {
          self.reloadLibrary(false);
        }, 800);
      }
      function nameOf(data) {
        return data && data.name ? data.name : t('toast.game');
      }
      this.api.listen({
        gameStarted: function (data) {
          self.toast(t('toast.started', { name: nameOf(data) }));
          if (data && data.id) self.running[data.id] = nameOf(data);
          self.updateNowPlaying();
          if (self.gameStartedWaiter) self.gameStartedWaiter(data && data.id);
        },
        gameStopped: function (data) {
          if (data && data.id) delete self.running[data.id];
          // Without the background service, try from here (works if the TV kept the app alive).
          if (self.returnGame && data && data.id === self.returnGame && document.hidden) {
            self.returnGame = null;
            PW.Platform.launchApp(PW.Platform.APP_ID).catch(function () {});
          }
          self.updateNowPlaying();
          var time = data ? PW.formatPlaytime(data.elapsedSeconds) : null;
          self.toast(t('toast.stopped', { name: nameOf(data) }) + (time ? ' · ' + time : ''));
          reloadSoon();
        },
        gameInstalled: function (data) {
          self.toast(t('toast.installed', { name: nameOf(data) }));
          reloadSoon();
        },
        libraryUpdated: reloadSoon
      });
    },

    /* ---------------------------------------------- running game / clock */

    running: {}, // id -> name of games open on the PC

    loadRunning: function () {
      var self = this;
      this.api
        .status()
        .then(function (status) {
          self.running = {};
          (status.running || []).forEach(function (game) {
            self.running[game.id] = game.name;
          });
          self.updateNowPlaying();
        })
        .catch(function () {});
    },

    /** "Playing now" button for the top bar, or empty. */
    nowPlayingHtml: function () {
      var ids = Object.keys(this.running);
      if (!ids.length) return '';
      return (
        '<button class="pill focusable now-playing-btn" data-act="nowPlaying" data-id="' +
        PW.esc(ids[0]) +
        '">' +
        PW.ui.ICONS.play +
        '<span>' +
        PW.esc(t('nowPlaying.label', { name: this.running[ids[0]] })) +
        '</span></button>'
      );
    },

    updateNowPlaying: function () {
      var html = this.nowPlayingHtml();
      var slots = document.querySelectorAll('.now-playing');
      var refocus = false;
      for (var i = 0; i < slots.length; i++) {
        if (Nav.current && slots[i].contains(Nav.current)) refocus = true;
        slots[i].innerHTML = html;
      }
      if (refocus) Nav.focusFirst();
    },

    /** Takes the TV to the PC where a game is already running. */
    goToRunningGame: function () {
      var self = this;
      var id = Object.keys(this.running)[0];
      if (!id) return;
      var mode = this.settings.mode;
      var game = this.gameById(id) || { id: id, name: this.running[id], installed: true };
      (mode === 'hdmi' ? this.resolvePcInput() : Promise.resolve()).then(
        function () {
          self.showOverlay(t('play.opening'), game.name);
          self.switchToPc(mode, game);
        },
        function () {}
      );
    },

    /** The time as the top bar shows it (format: '24h' | '12h' | 'off'; default: the setting). */
    clockText: function (format) {
      format = format || this.settings.clock;
      if (format === 'off') return '';
      var now = new Date();
      var h = now.getHours();
      var m = now.getMinutes();
      var mm = (m < 10 ? '0' : '') + m;
      if (format === '12h') return ((h + 11) % 12) + 1 + ':' + mm + (h < 12 ? ' AM' : ' PM');
      return (h < 10 ? '0' : '') + h + ':' + mm;
    },

    startClock: function () {
      var self = this;
      function tick() {
        var text = self.clockText();
        var clocks = document.querySelectorAll('.clock');
        for (var i = 0; i < clocks.length; i++) clocks[i].textContent = text;
      }
      tick();
      clearInterval(this.clockTimer);
      this.clockTimer = setInterval(tick, 10000);
    },

    /* ------------------------------------------- waiting for the game */

    /**
     * Waits until the PC says the game started, so the TV does not switch to a launcher
     * screen. Resolves true to switch (started, timed out, or OK) and false to stay (Back).
     * The timeout matters: a launcher waiting for an update confirmation never "starts".
     */
    waitForGame: function (game, mode, alreadyRunning) {
      var self = this;
      var seconds = Number(this.settings.waitForGame) || 0;
      if (mode === 'none' || alreadyRunning || seconds <= 0 || this.running[game.id]) return Promise.resolve(true);
      return new Promise(function (resolve) {
        var left = seconds;
        var timer = null;
        self.showOverlay(t('play.waiting'), game.name);
        function hint() {
          self.setOverlayHint(t('play.waitingHint', { s: left }));
        }
        function done(go) {
          clearInterval(timer);
          self.gameStartedWaiter = null;
          self.overlayKeys = null;
          self.setOverlayHint('');
          resolve(go);
        }
        hint();
        timer = setInterval(function () {
          left--;
          if (left <= 0) done(true);
          else hint();
        }, 1000);
        self.gameStartedWaiter = function (id) {
          if (id === game.id) done(true);
        };
        self.overlayKeys = function (key) {
          if (key === Keys.ENTER) done(true);
          else if (key === Keys.BACK || key === Keys.ESC) done(false);
        };
      });
    },

    steamTrailers: {}, // game id -> relayed Steam trailer URL, or null (none)

    /**
     * Where a game's trailer plays from: the one downloaded on the PC, else (Steam games) the
     * Steam one relayed by the PC. Resolves null when there is none.
     */
    trailerSource: function (game, preferShort) {
      var local = this.api.trailerUrl(game, preferShort);
      if (local) return Promise.resolve(local);
      if (!game || !game.steam) return Promise.resolve(null);
      var cache = this.steamTrailers;
      if (game.id in cache) return Promise.resolve(cache[game.id]);
      var api = this.api;
      return api.request('GET', '/api/games/' + encodeURIComponent(game.id) + '/steam-trailer').then(
        function (result) {
          cache[game.id] = api.baseUrl + result.url;
          return cache[game.id];
        },
        function (error) {
          if (error && error.status === 404) cache[game.id] = null; // only "none" is remembered
          return null;
        }
      );
    },

    /** Now, by the PC's clock (the TV's may be wrong). */
    now: function () {
      return Date.now() + (this.clockOffset || 0);
    },

    gameById: function (id) {
      return (id && this.index[id]) || null;
    },

    openDetail: function (id) {
      var game = this.gameById(id);
      if (game) Screens.push(new PW.DetailScreen(this, game));
    },

    /** Search lives in the Library: open it (or stay in it) with the focus on the search field. */
    openSearch: function () {
      var current = Screens.current();
      if (current instanceof PW.LibraryScreen) {
        current.focusSearch();
        return;
      }
      var library = new PW.LibraryScreen(this, 'all', 'all');
      library.searchOnShow = true;
      Screens.push(library);
    },

    openLibrary: function (filter, source) {
      var current = Screens.current();
      // Library and Favorites are the same screen: switch its filter instead of stacking another
      if (current instanceof PW.LibraryScreen) {
        current.setFilter(filter || 'all', source);
        return;
      }
      Screens.push(new PW.LibraryScreen(this, filter, source));
    },

    modeLabel: function (mode) {
      if (mode === 'moonlight') return this.streamAppName();
      if (mode === 'none') return t('mode.none');
      var input = this.settings.pcInput;
      return input ? t('mode.hdmi', { input: input.label }) : t('mode.hdmiUnset');
    },

    /* -------------------------------------------------- the PC's input */

    /** The HDMI input the PC is on: saved choice, else detected, else asked once. */
    resolvePcInput: function () {
      var self = this;
      if (this.settings.pcInput) return Promise.resolve(this.settings.pcInput);
      return PW.Platform.getInputs()
        .catch(function () {
          return null;
        })
        .then(function (inputs) {
          var guess = guessPcInput(inputs);
          if (guess) {
            self.savePcInput(guess);
            self.toast(t('hdmi.detected', { input: guess.label }));
            return guess;
          }
          return self.askPcInput(inputs);
        });
    },

    /** Lets the user pick the PC's input. Resolves with it, rejects when cancelled. */
    askPcInput: function (inputs) {
      var self = this;
      var list =
        inputs && inputs.length
          ? inputs
          : [1, 2, 3, 4].map(function (port) {
              return { port: port, label: 'HDMI ' + port, appId: 'com.webos.app.hdmi' + port, connected: true };
            });
      return new Promise(function (resolve, reject) {
        Screens.push(
          new PW.DialogScreen({
            title: t('hdmi.pickTitle'),
            options: list.map(function (input) {
              var name = input.label === 'HDMI ' + input.port ? input.label : 'HDMI ' + input.port + ' · ' + input.label;
              return { value: String(input.port), label: name + (inputs && !input.connected ? ' — ' + t('hdmi.notConnected') : '') };
            }),
            onChoose: function (port) {
              var chosen = list.filter(function (input) {
                return String(input.port) === port;
              })[0];
              if (!chosen) {
                reject(new Error('cancelled'));
                return;
              }
              self.savePcInput(chosen);
              resolve(self.settings.pcInput);
            }
          })
        );
      });
    },

    /**
     * "Play with…": every HDMI input, Moonlight and "just open on PC", the current one marked.
     * The pick becomes the default (settings.mode / pcInput). Resolves the mode, or null (Back).
     */
    choosePlayTarget: function () {
      var self = this;
      var settings = this.settings;
      return PW.Platform.getInputs()
        .catch(function () {
          return null;
        })
        .then(function (inputs) {
          var list =
            inputs && inputs.length
              ? inputs
              : [1, 2, 3, 4].map(function (port) {
                  return { port: port, label: 'HDMI ' + port, appId: 'com.webos.app.hdmi' + port, connected: true };
                });
          var options = list.map(function (input) {
            var name = input.label === 'HDMI ' + input.port ? input.label : 'HDMI ' + input.port + ' · ' + input.label;
            return {
              value: 'hdmi:' + input.port,
              label: name + (inputs && !input.connected ? ' — ' + t('hdmi.notConnected') : ''),
              current: settings.mode === 'hdmi' && !!settings.pcInput && Number(settings.pcInput.port) === Number(input.port)
            };
          });
          options.push({ value: 'moonlight', label: self.streamAppName(), current: settings.mode === 'moonlight' });
          options.push({ value: 'none', label: t('mode.none'), current: settings.mode === 'none' });
          return new Promise(function (resolve) {
            Screens.push(
              new PW.DialogScreen({
                title: t('detail.playWith'),
                options: options,
                onChoose: function (value) {
                  if (!value) return resolve(null);
                  if (value.indexOf('hdmi:') === 0) {
                    var port = Number(value.slice(5));
                    var chosen = list.filter(function (input) {
                      return Number(input.port) === port;
                    })[0];
                    self.savePcInput(chosen);
                    settings.mode = 'hdmi';
                  } else {
                    settings.mode = value;
                  }
                  self.saveSettings();
                  resolve(settings.mode);
                }
              })
            );
          });
        });
    },

    savePcInput: function (input) {
      this.settings.pcInput = { port: input.port, label: input.label, appId: input.appId };
      this.saveSettings();
    },

    /* --------------------------------------------------------- play flow */

    play: function (game, mode) {
      var self = this;
      if (this.busy) return;
      // Know where to switch before anything starts (it may ask, the first time).
      var ready = mode === 'hdmi' && game.installed ? this.resolvePcInput() : Promise.resolve(null);
      ready.then(
        function () {
          self.launch(game, mode);
        },
        function () {
          /* cancelled the input question: don't start the game */
        }
      );
    },

    launch: function (game, mode) {
      var self = this;
      this.busy = true;
      this.showOverlay(t(game.installed ? 'play.opening' : 'play.installing'), game.name);
      var backdrop = game.installed && mode !== 'none' && !!this.settings.pcBackdrop && !!(this.server && this.server.backdrop);
      if (backdrop) this.backdropShown = true;
      this.api
        .launch(game.id, { backdrop: backdrop })
        .then(function (result) {
          if (result.action === 'install') {
            self.setOverlayText(t('play.installStarted'));
            self.hideOverlay(2500);
            return;
          }
          if (result.action === 'alreadyRunning') self.setOverlayText(t('play.alreadyRunning'));
          var skipWait = result.action === 'alreadyRunning' || (result.splash && self.settings.splashNow);
          return self.waitForGame(game, mode, skipWait).then(function (go) {
            if (go) return self.switchToPc(mode, game);
            self.hideOverlay();
          });
        })
        .catch(function (error) {
          self.hideOverlay();
          self.handleError(error);
        })
        .then(function () {
          self.busy = false;
        });
    },

    /** After the PC starts the game, take the TV to it. */
    switchToPc: function (mode, game) {
      var self = this;
      var input = this.settings.pcInput || { port: 1, label: 'HDMI 1', appId: 'com.webos.app.hdmi1' };
      if (!game) this.showOverlay(t('play.testing'), this.modeLabel(mode));
      if (mode === 'none') {
        this.setOverlayText(t(game ? 'play.opened' : 'play.nothing'));
        this.hideOverlay(1800);
        return Promise.resolve();
      }
      var appId = mode === 'moonlight' ? this.streamAppId() : input.appId;
      this.setOverlayText(mode === 'moonlight' ? t('play.openingMoonlight', { app: this.streamAppName() }) : t('play.switchingHdmi', { input: input.label }));
      if (!PW.Platform.isWebOS) {
        this.setOverlayText(t('play.browser', { app: appId }));
        this.hideOverlay(2500);
        return Promise.resolve();
      }
      // Arm the return before switching: once the app is in the background it may be frozen.
      var armed = game ? this.armReturn(game, appId) : Promise.resolve();
      var params = mode === 'moonlight' ? this.moonlightParams() : Promise.resolve({});
      return Promise.all([armed, params])
        .then(function (ready) {
          return PW.Platform.launchApp(appId, ready[1]);
        })
        .then(
          function () {
            self.hideOverlay(1500);
          },
          function (error) {
            self.disarmReturn();
            self.setOverlayText(mode === 'moonlight' ? t('play.moonlightFailed', { app: self.streamAppName() }) : t('play.hdmiFailed', { input: input.label }));
            console.warn('launch failed', error);
            self.hideOverlay(4500);
          }
        );
    },

    /** Looks for Moonlight and its forks on this TV. Resolves the list (see streamApps). */
    findStreamApps: function () {
      var self = this;
      return PW.Platform.service('streamApps', {})
        .then(function (found) {
          // not readable (service not elevated): keep offering the known ones
          PW.store.set('streamApps', found && found.readable ? found.apps || [] : null);
        })
        .catch(function (error) {
          console.warn('streaming apps unavailable', error);
        })
        .then(function () {
          return self.streamApps();
        });
    },

    /** The streaming apps found on this TV; the known ones when the TV could not be asked. */
    streamApps: function () {
      return PW.store.get('streamApps', null) || STREAM_APPS;
    },

    /** The streaming app to use: the chosen one, or one that is installed when that one is gone. */
    streamAppId: function () {
      var chosen = this.settings.moonlightAppId;
      var found = PW.store.get('streamApps', null);
      if (!found || !found.length) return chosen;
      var there = found.some(function (a) {
        return a.id === chosen;
      });
      return there ? chosen : found[0].id;
    },

    streamAppName: function () {
      var id = this.streamAppId();
      var app = this.streamApps()
        .concat(STREAM_APPS)
        .filter(function (a) {
          return a.id === id;
        })[0];
      return app ? app.title : id;
    },

    /**
     * This PC as Moonlight knows it, and its Sunshine apps: {hostUuid, hostName, apps:[{id, title}]}.
     * Read by the background service from Moonlight's own files (needs it elevated). Null when unknown.
     */
    moonlightInfo: function () {
      var self = this;
      var server = this.server || {};
      var ip = null;
      try {
        ip = new URL(server.url).hostname;
      } catch (e) {
        /* no url */
      }
      var appId = this.streamAppId();
      var ask = PW.Platform.service('moonlight', {
        appId: appId,
        macs: (server.wake || []).map(function (w) {
          return w.mac;
        }),
        name: server.name || '',
        ip: ip
      });
      var timeout = new Promise(function (resolve) {
        setTimeout(function () {
          resolve(null);
        }, 6000);
      });
      return Promise.race([ask, timeout])
        .catch(function (error) {
          console.warn('moonlight info unavailable', error);
          return null;
        })
        .then(function (info) {
          // The app list can fail at the worst moment (Sunshine busy starting the game):
          // keep the last good one and use it then.
          var cached = self.cachedMoonlight(appId);
          if (info && info.hostUuid && info.apps && info.apps.length) {
            PW.store.set('moonlight', { appId: appId, hostUuid: info.hostUuid, hostName: info.hostName, apps: info.apps });
            return info;
          }
          if (cached && (!info || !info.hostUuid || info.hostUuid === cached.hostUuid)) return cached;
          return info;
        });
    },

    /** The last answer of moonlightInfo for a streaming app (each one is paired on its own). */
    cachedMoonlight: function (appId) {
      var cached = PW.store.get('moonlight');
      return cached && (cached.appId || STREAM_APPS[0].id) === appId ? cached : null;
    },

    /** Launch params that take Moonlight straight into the chosen app of this PC ({} = its home). */
    moonlightParams: function () {
      var wanted = this.settings.moonlightApp;
      if (!wanted) return Promise.resolve({});
      return this.moonlightInfo().then(function (info) {
        if (!info || !info.hostUuid) return {};
        var params = { host_uuid: info.hostUuid };
        var apps = info.apps || [];
        var app =
          apps.filter(function (a) {
            return a.title === wanted;
          })[0] ||
          apps.filter(function (a) {
            return a.title === 'Desktop';
          })[0];
        if (app) params.host_app_id = app.id; // without one Moonlight opens on the PC's app list
        return params;
      });
    },

    /** Back on CouchNite: the PC can drop the game's artwork (it keeps it while the game runs). */
    hideBackdrop: function () {
      if (!this.backdropShown || !this.api) return;
      this.backdropShown = false;
      this.api.request('POST', '/api/backdrop/hide', { delay: Number(this.settings.backdropDelay) || 0 }).catch(function () {});
    },

    /** Asks the background service to bring the app back when this game closes. */
    armReturn: function (game, appId) {
      var self = this;
      this.returnGame = null;
      if (!this.settings.returnOnExit) return Promise.resolve();
      return PW.Platform.service('arm', {
        baseUrl: this.server.url,
        token: this.server.token,
        gameId: game.id,
        appId: PW.Platform.APP_ID,
        expect: [appId]
      }).catch(function (error) {
        console.warn('return service unavailable', error);
        self.returnGame = game.id;
      });
    },

    disarmReturn: function () {
      this.returnGame = null;
      if (PW.Platform.isWebOS) PW.Platform.service('disarm', {}).catch(function () {});
    },

    handleError: function (error) {
      if (error && error.status === 401) {
        this.toast(t('toast.unpaired'));
        this.forgetServer();
        return;
      }
      this.toast(PW.errorText(error));
    },

    /* ------------------------------------------------- overlay and toast */

    showOverlay: function (title, text) {
      clearTimeout(this.overlayTimer);
      var overlay = document.getElementById('overlay');
      overlay.querySelector('.overlay-title').textContent = title || '';
      overlay.querySelector('.overlay-text').textContent = text || '';
      overlay.classList.remove('hidden');
    },

    setOverlayHint: function (text) {
      document.querySelector('#overlay .overlay-hint').textContent = text || '';
    },

    setOverlayText: function (text) {
      document.querySelector('#overlay .overlay-text').textContent = text;
    },

    hideOverlay: function (delayMs) {
      clearTimeout(this.overlayTimer);
      this.overlayTimer = setTimeout(function () {
        document.getElementById('overlay').classList.add('hidden');
      }, delayMs || 0);
    },

    overlayVisible: function () {
      return !document.getElementById('overlay').classList.contains('hidden');
    },

    toast: function (text) {
      var toast = document.getElementById('toast');
      toast.textContent = text;
      toast.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(function () {
        toast.classList.add('hidden');
      }, 3500);
    }
  };

  /* ------------------------------------------------------------ input */

  var DIRECTIONS = {};
  DIRECTIONS[Keys.LEFT] = 'left';
  DIRECTIONS[Keys.RIGHT] = 'right';
  DIRECTIONS[Keys.UP] = 'up';
  DIRECTIONS[Keys.DOWN] = 'down';

  var REPEAT_INTERVAL_MS = 120;
  var lastMoveAt = 0;

  function isBack(keyCode) {
    return keyCode === Keys.BACK || keyCode === Keys.ESC;
  }

  function bindInput() {
    document.addEventListener('keydown', function (event) {
      var key = event.keyCode;
      var active = document.activeElement;
      var editing = active && active.tagName === 'INPUT';
      var screen = Screens.current();

      // The screensaver eats the key that wakes the app up.
      // OK opens the page of the game on screen.
      if (PW.Screensaver.active) {
        event.preventDefault();
        if (key === Keys.ENTER) PW.Screensaver.openCurrent();
        else PW.Screensaver.hide();
        return;
      }
      PW.Screensaver.poke();

      if (App.overlayVisible()) {
        event.preventDefault();
        if (App.overlayKeys) App.overlayKeys(key);
        return;
      }

      if (editing) {
        if (key === Keys.UP || key === Keys.DOWN) {
          event.preventDefault();
          Nav.move(DIRECTIONS[key]);
          return;
        }
        if (key === Keys.ENTER) {
          event.preventDefault();
          var act = active.getAttribute('data-submit');
          var target = act && screen && screen.el.querySelector('[data-act="' + act + '"]');
          if (target) target.click();
          else if (act && screen && screen.actions && screen.actions[act]) screen.actions[act].call(screen, active);
          return;
        }
        if (isBack(key)) {
          event.preventDefault();
          active.blur();
          return;
        }
        return; // typing, caret movement
      }

      if (screen && screen.onKey && screen.onKey(key)) {
        event.preventDefault();
        return;
      }

      if (DIRECTIONS[key]) {
        event.preventDefault();
        // Holding an arrow fires keydown very fast; the TV can't redraw that often.
        var now = Date.now();
        if (event.repeat && now - lastMoveAt < REPEAT_INTERVAL_MS) return;
        lastMoveAt = now;
        Nav.move(DIRECTIONS[key]);
        return;
      }

      if (key === Keys.ENTER) {
        event.preventDefault();
        if (Nav.current) Nav.current.click();
        return;
      }

      if (isBack(key) || key === Keys.BACKSPACE) {
        event.preventDefault();
        if (screen && screen.onBack && screen.onBack()) return;
        if (!Screens.pop()) PW.Platform.exitApp();
      }
    });

    // Magic Remote / mouse: pointing at something focuses it.
    document.addEventListener('mousemove', function () {
      if (PW.Screensaver.active) PW.Screensaver.hide();
      else PW.Screensaver.poke();
    });

    document.addEventListener('mouseover', function (event) {
      var node = event.target.closest('.focusable');
      if (node && Nav.scope && Nav.scope.contains(node) && node !== Nav.current) Nav.focus(node, { noScroll: true });
    });

    // Leaving the app stops media. Coming back after a while (e.g. from the game on the HDMI
    // input) refreshes the library, since playtime and "last played" changed.
    var hiddenAt = 0;
    document.addEventListener('visibilitychange', function () {
      var screen = Screens.current();
      if (document.hidden) {
        hiddenAt = Date.now();
        PW.Screensaver.onHidden();
        PW.Trailer.stop();
        if (screen && screen.onHide) screen.onHide();
        return;
      }
      PW.Screensaver.onVisible();
      // Back in the app (by itself or brought back): nothing left to watch.
      App.disarmReturn();
      App.hideBackdrop();
      if (screen && screen.onResume) screen.onResume();
      if (App.launchTarget) {
        if (!App.opening) App.goToLaunchTarget(); // reloads the library too
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > 15000 && App.api && App.server && App.server.token) App.reloadLibrary(false);
    });
  }

  /** The UI is laid out for 1920x1080. In a desktop browser, scale it to the window. */
  function fitStage() {
    var stage = document.getElementById('stage');
    var scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    if (PW.Platform.isWebOS || Math.abs(scale - 1) < 0.01) {
      stage.style.transform = '';
      return;
    }
    stage.style.transform = 'scale(' + scale + ')';
  }

  /** The PC input without asking: one named like a PC, or the only one connected. */
  function guessPcInput(inputs) {
    if (!inputs || !inputs.length) return null;
    var connected = inputs.filter(function (input) {
      return input.connected;
    });
    var named = connected.filter(function (input) {
      return /(pc|computer|computador|desktop|windows|gaming)/i.test(input.hint || input.label);
    });
    if (named.length === 1) return named[0];
    if (connected.length === 1) return connected[0];
    return null;
  }

  PW.App = App;
  document.addEventListener('DOMContentLoaded', function () {
    App.start();
  });
})();
