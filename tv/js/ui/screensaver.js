/* Screensaver: after some idle minutes (Settings), a slow slideshow of the library's artwork
   with the game's logo and the clock. Any key or pointer move brings the app back. */
(function () {
  'use strict';
  var PW = window.PW;
  var esc = PW.esc;

  var SLIDE_MS = 9000;

  var Screensaver = {
    app: null,
    el: null,
    active: false,
    idleTimer: null,
    slideTimer: null,
    layer: 0,

    init: function (app, stage) {
      this.app = app;
      var el = document.createElement('div');
      el.className = 'screensaver hidden';
      el.innerHTML =
        '<div class="ss-slide"></div><div class="ss-slide"></div><div class="ss-shade"></div>' +
        '<div class="ss-info"><div class="ss-left"><div class="ss-title"></div><div class="ss-stats"></div>' +
        '<div class="ss-open"><span class="ss-key">OK</span><span class="ss-open-label"></span></div></div>' +
        '<div class="ss-clock clock"></div></div>';
      stage.appendChild(el);
      this.el = el;
      this.slides = el.querySelectorAll('.ss-slide');
      this.poke();
      this.holdSystemScreensaver();
    },

    /**
     * While ours is on in Settings, the TV's own screensaver must not start (it would cover ours).
     * The app may not talk to the TV's power service, so the background service answers the TV
     * for us; this subscription tells it we're running (it ends when the app closes).
     */
    holdSystemScreensaver: function () {
      this.heldFor = this.wantsHold();
      PW.Platform.subscribe('luna://' + PW.Platform.APP_ID + '.service', 'holdScreensaver', { hold: this.heldFor }, function (message) {
        if (message.returnValue === false) console.warn('screensaver hold:', message.errorText);
      });
    },

    /** Settings changed: tell the service whether to keep holding. */
    syncHold: function () {
      var wanted = this.wantsHold();
      if (wanted === this.heldFor || !PW.Platform.isWebOS) return;
      this.heldFor = wanted;
      PW.Platform.service('holdScreensaver', { hold: wanted }).catch(function () {});
    },

    /** Hold the TV's screensaver: ours is on, and the setting allows it. */
    wantsHold: function () {
      return !!this.minutes() && this.app.settings.holdTvScreensaver !== false;
    },

    minutes: function () {
      return Number(this.app.settings.screensaver) || 0;
    },

    /** Any activity: restart the idle countdown. */
    poke: function () {
      var self = this;
      clearTimeout(this.idleTimer);
      this.syncHold();
      if (!this.minutes()) return;
      this.idleTimer = setTimeout(function () {
        self.maybeShow();
      }, this.minutes() * 60000);
    },

    maybeShow: function () {
      if (document.hidden) return; // in a game: onVisible starts a new countdown
      var app = this.app;
      var screen = PW.Screens.current();
      // Not over a trailer being watched, a dialog, or while there is nothing to show.
      if (!app.api || !app.games.length || app.overlayVisible() || screen instanceof PW.TrailerScreen || screen instanceof PW.DialogScreen) {
        this.poke();
        return;
      }
      if (PW.Trailer.isPlaying() && !PW.Trailer.video.muted) {
        this.poke();
        return;
      }
      this.show();
    },

    show: function () {
      this.active = true;
      PW.Trailer.stop();
      this.el.querySelector('.ss-open-label').textContent = PW.t('screensaver.open');
      this.el.classList.remove('hidden');
      this.app.startClock();
      this.next();
    },

    /** The app left the screen (a game, another app): that time is not idle time. */
    onHidden: function () {
      clearTimeout(this.idleTimer);
      if (this.active) this.close();
    },

    /**
     * The app is back on screen: count from now. The TV may freeze the app in the background
     * and run an overdue countdown before telling it is visible, so close what that opened.
     */
    onVisible: function () {
      if (this.active) this.close();
      this.poke();
    },

    close: function () {
      this.active = false;
      clearTimeout(this.slideTimer);
      this.el.classList.add('hidden');
      for (var i = 0; i < this.slides.length; i++) this.slides[i].classList.remove('visible', 'moving');
    },

    hide: function () {
      this.close();
      this.poke();
      var screen = PW.Screens.current();
      if (screen && screen.onResume) screen.onResume();
    },

    /** Games whose artwork the slideshow uses, per Settings (falls back to the whole library). */
    pool: function () {
      var games = this.app.games.filter(function (g) {
        return g.background;
      });
      var groups = this.app.settings.screensaverSource || [];
      if (!groups.length) return games;
      // the groups add up: a game in any picked group is in
      var recent = {};
      if (groups.indexOf('recent') >= 0) {
        games
          .filter(function (g) {
            return g.lastActivity;
          })
          .sort(function (a, b) {
            return a.lastActivity < b.lastActivity ? 1 : -1;
          })
          .slice(0, 30)
          .forEach(function (g) {
            recent[g.id] = true;
          });
      }
      var picked = games.filter(function (g) {
        return (
          (groups.indexOf('favorites') >= 0 && g.favorite) ||
          (groups.indexOf('installed') >= 0 && g.installed) ||
          recent[g.id]
        );
      });
      return picked.length ? picked : games;
    },

    /**
     * Next game: the pool is shuffled once and played through before reshuffling, so nothing
     * repeats until everything has been shown (and a reshuffle never starts with the last one).
     */
    nextGame: function () {
      var pool = this.pool();
      if (!pool.length) return null;
      var signature = (this.app.settings.screensaverSource || []).join('+') + ':' + pool.length;
      if (!this.queue || !this.queue.length || this.queueSignature !== signature) {
        var ids = pool.map(function (g) {
          return g.id;
        });
        for (var i = ids.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = ids[i];
          ids[i] = ids[j];
          ids[j] = tmp;
        }
        if (ids.length > 1 && ids[ids.length - 1] === this.lastId) ids.unshift(ids.pop());
        this.queue = ids;
        this.queueSignature = signature;
      }
      var id = this.queue.pop();
      this.lastId = id;
      return this.app.gameById(id) || this.nextGame();
    },

    /** Time played and achievements of the game on screen (achievements come from the PC). */
    showStats: function (game) {
      var self = this;
      var box = this.el.querySelector('.ss-stats');
      function draw(achievements) {
        var parts = [];
        var played = PW.formatPlaytime(game.playtime);
        if (played) parts.push('<span>' + PW.ICON_CLOCK + esc(PW.t('screensaver.playtime', { time: played })) + '</span>');
        if (achievements && achievements.total) {
          parts.push('<span>' + PW.ICON_TROPHY + esc(achievements.unlocked + '/' + achievements.total) + '</span>');
        }
        box.innerHTML = parts.join('');
      }
      this.statsCache = this.statsCache || {};
      if (game.id in this.statsCache) return draw(this.statsCache[game.id]);
      draw(null);
      this.app.api
        .request('GET', '/api/games/' + encodeURIComponent(game.id) + '/extras')
        .then(function (extras) {
          self.statsCache[game.id] = (extras && extras.achievements) || null;
          if (self.active && self.currentId === game.id) draw(self.statsCache[game.id]);
        })
        .catch(function () {});
    },

    /** OK on the screensaver: the game on screen, its page. */
    openCurrent: function () {
      var id = this.currentId;
      this.hide();
      var screen = PW.Screens.current();
      if (id && !(screen instanceof PW.DetailScreen && screen.game.id === id)) this.app.openDetail(id);
    },

    next: function () {
      var self = this;
      var app = this.app;
      var game = this.nextGame();
      if (!game) return;
      var url = app.api.imageUrl(game, 'background', 1280);
      var image = new Image();
      image.onload = function () {
        if (!self.active) return;
        var incoming = self.slides[1 - self.layer];
        var outgoing = self.slides[self.layer];
        incoming.style.backgroundImage = 'url("' + url + '")';
        incoming.classList.remove('moving');
        // restart the slow zoom on the incoming slide
        void incoming.offsetWidth;
        incoming.classList.add('visible', 'moving');
        outgoing.classList.remove('visible');
        self.layer = 1 - self.layer;
        var logo = app.api.imageUrl(game, 'logo', 900);
        self.currentId = game.id;
        self.showStats(game);
        self.el.querySelector('.ss-title').innerHTML = logo
          ? '<img alt="' + esc(game.name) + '" src="' + esc(logo) + '">'
          : '<span>' + esc(game.name) + '</span>';
        self.slideTimer = setTimeout(function () {
          self.next();
        }, SLIDE_MS);
      };
      image.onerror = function () {
        self.slideTimer = setTimeout(function () {
          self.next();
        }, 1000);
      };
      image.src = url;
    }
  };

  PW.Screensaver = Screensaver;
})();
