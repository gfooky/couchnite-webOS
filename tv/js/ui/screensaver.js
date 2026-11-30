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

    next: function () {
      var self = this;
      var app = this.app;
      var pool = app.games.filter(function (g) {
        return g.background;
      });
      if (!pool.length) return;
      var game = pool[Math.floor(Math.random() * pool.length)];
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
