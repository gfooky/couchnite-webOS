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
        '<div class="ss-info"><div class="ss-title"></div><div class="ss-clock clock"></div></div>';
      stage.appendChild(el);
      this.el = el;
      this.slides = el.querySelectorAll('.ss-slide');
      this.poke();
      this.holdSystemScreensaver();
    },

    /**
     * The TV asks the app in front before starting its own screensaver. While ours is on in
     * Settings, answer no, so the TV's doesn't cover ours (or start before it).
     */
    holdSystemScreensaver: function () {
      var self = this;
      var client = PW.Platform.APP_ID;
      PW.Platform.subscribe('luna://com.webos.service.tvpower/power', 'registerScreenSaverRequest', { clientName: client }, function (message) {
        if (message.returnValue === false) {
          console.warn('screensaver request:', message.errorText);
          return;
        }
        if (!message.timestamp) return; // the subscription's first answer
        var ours = !!self.minutes() && !document.hidden;
        PW.Platform.luna('luna://com.webos.service.tvpower/power', 'responseScreenSaverRequest', {
          clientName: client,
          ack: !ours, // false = don't start the TV's screensaver
          timestamp: message.timestamp
        }).catch(function (error) {
          console.warn('screensaver response:', error);
        });
      });
    },

    minutes: function () {
      return Number(this.app.settings.screensaver) || 0;
    },

    /** Any activity: restart the idle countdown. */
    poke: function () {
      var self = this;
      clearTimeout(this.idleTimer);
      if (!this.minutes()) return;
      this.idleTimer = setTimeout(function () {
        self.maybeShow();
      }, this.minutes() * 60000);
    },

    maybeShow: function () {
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
      this.el.classList.remove('hidden');
      this.app.startClock();
      this.next();
    },

    hide: function () {
      this.active = false;
      clearTimeout(this.slideTimer);
      this.el.classList.add('hidden');
      for (var i = 0; i < this.slides.length; i++) this.slides[i].classList.remove('visible', 'moving');
      this.poke();
      var screen = PW.Screens.current();
      if (screen && screen.onResume) screen.onResume();
    },

    /** Games whose artwork the slideshow uses, per Settings (falls back to the whole library). */
    pool: function () {
      var games = this.app.games.filter(function (g) {
        return g.background;
      });
      var source = this.app.settings.screensaverSource;
      var picked = games;
      if (source === 'favorites') {
        picked = games.filter(function (g) {
          return g.favorite;
        });
      } else if (source === 'installed') {
        picked = games.filter(function (g) {
          return g.installed;
        });
      } else if (source === 'recent') {
        picked = games
          .filter(function (g) {
            return g.lastActivity;
          })
          .sort(function (a, b) {
            return a.lastActivity < b.lastActivity ? 1 : -1;
          })
          .slice(0, 30);
      }
      return picked.length ? picked : games;
    },

    /**
     * Next game: the pool is shuffled once and played through before reshuffling, so nothing
     * repeats until everything has been shown (and a reshuffle never starts with the last one).
     */
    nextGame: function () {
      var pool = this.pool();
      if (!pool.length) return null;
      var signature = this.app.settings.screensaverSource + ':' + pool.length;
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
