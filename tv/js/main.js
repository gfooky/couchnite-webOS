/* App state, boot, remote-key dispatch and the "play on PC" flow. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});
  var Keys = PW.Keys;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var t = PW.t;

  PW.VERSION = '0.2.0';

  var DEFAULT_SETTINGS = {
    mode: 'hdmi', // hdmi | moonlight | none
    pcInput: null, // {port, label, appId}: detected or chosen the first time you play
    moonlightAppId: 'com.limelight.webos',
    homeTrailers: true,
    performance: false, // no animations and no trailer previews, for slower TVs
    language: 'auto' // auto (TV language) | en | pt
  };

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
      PW.i18n.setLanguage(this.settings.language);
      this.applyLook();
      bindInput();

      var saved = PW.store.get('server', null);
      if (!saved || !saved.token) {
        Screens.reset(new PW.ConnectScreen(this));
        return;
      }
      this.useServer(saved);
      this.openHome();
    },

    /** Rebuilds every screen (used after a language change). */
    restartUi: function (reopen) {
      PW.i18n.setLanguage(this.settings.language);
      if (!this.server || !this.server.token) {
        Screens.reset(new PW.ConnectScreen(this));
        return;
      }
      Screens.reset(new PW.HomeScreen(this));
      if (reopen === 'settings') Screens.push(new PW.SettingsScreen(this));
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
      this.server = null;
      this.api = null;
      this.games = [];
      this.index = {};
      Screens.reset(new PW.ConnectScreen(this, { lastServer: last ? { url: last.url, name: last.name } : null }));
    },

    saveSettings: function () {
      PW.store.set('settings', this.settings);
      this.applyLook();
    },

    /** Settings that change the whole page (classes and CSS variables on <body>). */
    applyLook: function () {
      document.body.classList.toggle('perf', !!this.settings.performance);
    },

    openHome: function () {
      var self = this;
      this.showOverlay(t('app.connecting'), this.server.name || this.server.url);
      // A quick hello first: if the PC moved to another address we know in 3 s, not 30.
      return this.api
        .info(3000)
        .then(function () {
          return self.loadLibrary();
        })
        .then(function () {
          self.hideOverlay();
          self.rediscovered = false;
          Screens.reset(new PW.HomeScreen(self));
          self.listen();
        })
        .catch(function (error) {
          self.hideOverlay();
          if (error.status === 401) {
            self.forgetServer();
            return;
          }
          // The PC may just have a new IP address: look for it by name before giving up.
          if ((error.code === 'network' || error.code === 'timeout') && !self.rediscovered) {
            self.rediscovered = true;
            return self.rediscover().then(function (found) {
              if (found) return self.openHome();
              self.showConnectError(error);
            });
          }
          self.showConnectError(error);
        });
    },

    showConnectError: function (error) {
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
          self.useServer({ url: url, name: name, token: self.server.token });
          return true;
        });
    },


    loadLibrary: function () {
      var self = this;
      return this.api.games().then(function (result) {
        self.games = result.items || [];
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
        },
        gameStopped: function (data) {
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

    gameById: function (id) {
      return (id && this.index[id]) || null;
    },

    openDetail: function (id) {
      var game = this.gameById(id);
      if (game) Screens.push(new PW.DetailScreen(this, game));
    },

    openLibrary: function (filter, source) {
      if (Screens.current() instanceof PW.LibraryScreen) return;
      Screens.push(new PW.LibraryScreen(this, filter, source));
    },

    modeLabel: function (mode) {
      if (mode === 'moonlight') return t('mode.moonlight');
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
      this.api
        .launch(game.id)
        .then(function (result) {
          if (result.action === 'install') {
            self.setOverlayText(t('play.installStarted'));
            self.hideOverlay(2500);
            return;
          }
          if (result.action === 'alreadyRunning') self.setOverlayText(t('play.alreadyRunning'));
          return self.switchToPc(mode, game);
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
      var appId = mode === 'moonlight' ? this.settings.moonlightAppId : input.appId;
      this.setOverlayText(mode === 'moonlight' ? t('play.openingMoonlight') : t('play.switchingHdmi', { input: input.label }));
      if (!PW.Platform.isWebOS) {
        this.setOverlayText(t('play.browser', { app: appId }));
        this.hideOverlay(2500);
        return Promise.resolve();
      }
      return PW.Platform.launchApp(appId).then(
        function () {
          self.hideOverlay(1500);
        },
        function (error) {
          self.setOverlayText(mode === 'moonlight' ? t('play.moonlightFailed', { app: appId }) : t('play.hdmiFailed', { input: input.label }));
          console.warn('launch failed', error);
          self.hideOverlay(4500);
        }
      );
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

      if (App.overlayVisible()) {
        event.preventDefault();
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
        PW.Trailer.stop();
        if (screen && screen.onHide) screen.onHide();
        return;
      }
      if (screen && screen.onResume) screen.onResume();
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
