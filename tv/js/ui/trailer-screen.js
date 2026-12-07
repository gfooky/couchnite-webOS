/* Fullscreen trailer player. */
(function () {
  'use strict';
  var PW = window.PW;
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var ui = PW.ui;
  var bindActions = ui.bindActions;
  var cardHtml = ui.cardHtml;
  var ICONS = ui.ICONS;
  var titleHtml = ui.titleHtml;
  var loadImage = ui.loadImage;
  var preloadTrack = ui.preloadTrack;
  var lazyImages = ui.lazyImages;
  var clock = ui.clock;
  var LOCAL_SOURCE = ui.LOCAL_SOURCE;
  var sourceOf = ui.sourceOf;
  var sourceLabel = ui.sourceLabel;
  var sourceBadge = ui.sourceBadge;
  var sourcesOf = ui.sourcesOf;
  var metaParts = ui.metaParts;
  var topbarHtml = ui.topbarHtml;

  /* -------------------------------------------------------------- trailer */

  var SEEK_SECONDS = 10;

  /** Fullscreen trailer with sound. Takes over the shared video if it's already this game's. */
  function TrailerScreen(app, game, options) {
    options = options || {};
    this.app = app;
    this.game = game;
    this.el = el(
      'div',
      'screen trailer',
      '<div class="trailer-ui">' +
        '<div class="trailer-top">' +
        titleHtml(app, game, 'trailer-title', 900) +
        '</div>' +
        '<div class="trailer-bottom">' +
        '<div class="trailer-state"></div>' +
        '<div class="trailer-bar"><div class="trailer-progress"></div></div>' +
        '<div class="trailer-times"><span class="trailer-now">0:00</span><span class="trailer-hint">' +
        esc(t('trailer.hint')) +
        '</span><span class="trailer-total">0:00</span></div>' +
        '</div></div>'
    );
    this.ui = this.el.querySelector('.trailer-ui');
    var trailer = PW.Trailer;
    var continuing = trailer.isFor(game.id);
    this.trailerMode = 'fullscreen';
    trailer.attach(this, false);
    trailer.video.volume = 1; // the home preview may have turned it down
    if (continuing) {
      if (options.fromStart) trailer.video.currentTime = 0;
      trailer.video.muted = false;
      trailer.play();
    } else {
      // options.url: a trailer from elsewhere (the Steam one, relayed by the PC)
      trailer.load(game.id, options.url || app.api.trailerUrl(game, false), false);
    }

    var self = this;
    this.listeners = {
      timeupdate: function () {
        self.updateProgress();
      },
      loadedmetadata: function () {
        self.updateProgress();
      },
      play: function () {
        self.updateState();
        self.showUi();
      },
      pause: function () {
        self.updateState();
        self.showUi(true);
      }
    };
    Object.keys(this.listeners).forEach(function (name) {
      trailer.video.addEventListener(name, self.listeners[name]);
    });
    this.updateProgress();
    this.updateState();
    this.showUi();
  }

  TrailerScreen.prototype.onTrailerEnded = function () {
    PW.Trailer.stop();
    if (Screens.current() === this) Screens.pop();
  };

  TrailerScreen.prototype.onTrailerError = function () {
    PW.Trailer.stop();
    this.app.toast(t('trailer.error'));
    if (Screens.current() === this) Screens.pop();
  };

  TrailerScreen.prototype.updateProgress = function () {
    var video = PW.Trailer.video;
    var duration = video.duration || 0;
    this.el.querySelector('.trailer-progress').style.width = duration ? (video.currentTime / duration) * 100 + '%' : '0';
    this.el.querySelector('.trailer-now').textContent = clock(video.currentTime);
    this.el.querySelector('.trailer-total').textContent = clock(duration);
  };

  TrailerScreen.prototype.updateState = function () {
    this.el.querySelector('.trailer-state').innerHTML = PW.Trailer.video.paused ? ICONS.pause : '';
  };

  /** Controls show on any key and fade out after 3 s while playing. */
  TrailerScreen.prototype.showUi = function (stay) {
    var self = this;
    this.ui.classList.remove('faded');
    clearTimeout(this.uiTimer);
    if (stay) return;
    this.uiTimer = setTimeout(function () {
      if (!PW.Trailer.video.paused) self.ui.classList.add('faded');
    }, 3000);
  };

  TrailerScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    var video = PW.Trailer.video;
    if (keyCode === Keys.ENTER) {
      if (video.paused) PW.Trailer.play();
      else video.pause();
      return true;
    }
    if (keyCode === Keys.LEFT || keyCode === Keys.RIGHT) {
      var delta = keyCode === Keys.LEFT ? -SEEK_SECONDS : SEEK_SECONDS;
      var target = Math.max(0, Math.min((video.duration || 0) - 0.5, video.currentTime + delta));
      if (!isNaN(target)) video.currentTime = target;
      this.updateProgress();
      this.showUi(video.paused);
      return true;
    }
    if (keyCode === Keys.UP || keyCode === Keys.DOWN) {
      this.showUi(video.paused);
      return true;
    }
    return false;
  };

  /** Leaving fullscreen: if still playing, Screens.pop() parks it and the game page takes it back, muted. */
  TrailerScreen.prototype.destroy = function () {
    var video = PW.Trailer.video;
    var listeners = this.listeners;
    clearTimeout(this.uiTimer);
    Object.keys(listeners).forEach(function (name) {
      video.removeEventListener(name, listeners[name]);
    });
  };


  PW.TrailerScreen = TrailerScreen;
})();
