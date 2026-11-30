/* One shared trailer <video> for the whole app, in a fixed layer behind every screen.
   The video element never moves in the DOM (moving it makes the TV's hardware player restart),
   so a trailer keeps playing from the same second as you go from the home screen to the game
   page and to fullscreen. Each screen just becomes see-through where the video shows.

   Ownership: the screen showing the video is its `owner` (its element gets "trailer-on").
   When that screen closes, the trailer is "parked": still playing, muted and hidden; the screen
   that becomes visible may take it back in onShow(), otherwise PW.Screens stops it. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  var MODES = ['mode-hero', 'mode-detail', 'mode-fullscreen'];

  var Trailer = {
    stage: null,
    layer: null,
    video: null,
    gameId: null,
    owner: null,
    parked: false,

    init: function (stage) {
      var layer = document.createElement('div');
      layer.className = 'trailer-layer';
      var video = document.createElement('video');
      video.className = 'shared-trailer';
      video.setAttribute('playsinline', '');
      video.preload = 'auto';
      video.muted = true;
      video.defaultMuted = true;
      layer.appendChild(video);
      stage.insertBefore(layer, stage.firstChild);
      this.stage = stage;
      this.layer = layer;
      this.video = video;

      var self = this;
      video.addEventListener('playing', function () {
        self.updateVisibility();
      });
      video.addEventListener('ended', function () {
        var owner = self.owner;
        if (owner && owner.onTrailerEnded) owner.onTrailerEnded();
        else self.stop();
      });
      video.addEventListener('error', function () {
        if (!video.getAttribute('src')) return; // error from stop() clearing the source
        var owner = self.owner;
        if (owner && owner.onTrailerError) owner.onTrailerError();
        else self.stop();
      });
    },

    /** Shown only while it has an owner and has actually started (no black flash before). */
    updateVisibility: function () {
      var visible = !!this.owner && !this.parked && !!this.video.getAttribute('src') && this.video.readyState >= 2;
      this.stage.classList.toggle('trailer-visible', visible);
    },

    /** True when this game's trailer is loaded and not finished (playing or paused). */
    isFor: function (gameId) {
      return !!gameId && this.gameId === gameId && !!this.video.getAttribute('src') && !this.video.ended;
    },

    isPlaying: function () {
      return !!this.video.getAttribute('src') && !this.video.paused && !this.video.ended;
    },

    position: function () {
      return this.video.currentTime || 0;
    },

    /** Starts (or keeps) this game's trailer. */
    load: function (gameId, url, muted) {
      if (!this.isFor(gameId)) {
        this.stage.classList.remove('trailer-visible');
        this.video.src = url;
        this.gameId = gameId;
      }
      this.video.muted = !!muted;
      this.play();
    },

    play: function () {
      var playing = this.video.play();
      if (playing && playing.catch) playing.catch(function () {});
    },

    /** Gives the trailer to `owner` (a screen with trailerMode "hero" | "detail" | "fullscreen"). */
    attach: function (owner, muted) {
      if (this.owner && this.owner !== owner && this.owner.el) this.owner.el.classList.remove('trailer-on');
      this.owner = owner;
      this.parked = false;
      owner.el.classList.add('trailer-on');
      var layer = this.layer;
      MODES.forEach(function (mode) {
        layer.classList.remove(mode);
      });
      layer.classList.add('mode-' + (owner.trailerMode || 'hero'));
      if (muted !== undefined) this.video.muted = !!muted;
      this.updateVisibility();
    },

    /** Its screen closed: keep playing muted and hidden until another screen claims it. */
    park: function () {
      if (this.owner && this.owner.el) this.owner.el.classList.remove('trailer-on');
      this.owner = null;
      this.parked = true;
      this.video.muted = true;
      this.updateVisibility();
    },

    /** Takes a parked trailer back if it belongs to gameId and is still playing. */
    claimParked: function (owner, gameId) {
      if (!this.parked || !this.isFor(gameId) || this.video.paused) return false;
      this.attach(owner, true);
      return true;
    },

    stop: function () {
      var video = this.video;
      if (!video) return;
      if (this.owner && this.owner.el) this.owner.el.classList.remove('trailer-on');
      try {
        video.pause();
      } catch (e) {
        /* ignore */
      }
      if (video.getAttribute('src')) {
        video.removeAttribute('src');
        try {
          video.load(); // releases the connection and the decoder
        } catch (e) {
          /* ignore */
        }
      }
      video.muted = true;
      this.gameId = null;
      this.owner = null;
      this.parked = false;
      this.updateVisibility();
    }
  };

  PW.Trailer = Trailer;
})();
