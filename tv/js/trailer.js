/* One shared trailer <video> for the whole app.
   It moves between "slots" (home hero, detail background, fullscreen player) instead of each
   screen having its own, so a trailer keeps playing, from the same second, as you go from the
   home screen to the game page and to fullscreen.

   Ownership: the screen showing the video is its `owner`. When that screen closes, the video is
   "parked" (still playing, muted, off-screen); the screen that becomes visible may take it back
   in onShow(), otherwise PW.Screens stops it. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  var Trailer = {
    video: null,
    parking: null,
    gameId: null,
    owner: null,
    parked: false,

    init: function (stage) {
      var video = document.createElement('video');
      video.className = 'shared-trailer';
      video.setAttribute('playsinline', '');
      video.preload = 'auto';
      video.muted = true;
      video.defaultMuted = true;
      this.video = video;

      var parking = document.createElement('div');
      parking.className = 'trailer-parking';
      stage.appendChild(parking);
      parking.appendChild(video);
      this.parking = parking;

      var self = this;
      video.addEventListener('playing', function () {
        video.classList.add('visible');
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
        this.video.classList.remove('visible');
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

    /** Moves the video into `slot` (a container element) and gives it to `owner`. */
    attach: function (owner, slot, muted) {
      this.owner = owner;
      this.parked = false;
      if (this.video.parentNode !== slot) {
        var wasPlaying = this.isPlaying();
        slot.appendChild(this.video); // moving a playing video in the same task keeps it playing
        if (wasPlaying && this.video.paused) this.play();
      }
      if (muted !== undefined) this.video.muted = !!muted;
    },

    /** Its screen closed: keep playing muted, off-screen, until another screen claims it. */
    park: function () {
      this.owner = null;
      this.parked = true;
      this.video.muted = true;
      if (this.video.parentNode !== this.parking) {
        var wasPlaying = this.isPlaying();
        this.parking.appendChild(this.video);
        if (wasPlaying && this.video.paused) this.play();
      }
    },

    /** Takes a parked trailer back if it belongs to gameId and is still playing. */
    claimParked: function (owner, slot, gameId) {
      if (!this.parked || !this.isFor(gameId) || this.video.paused) return false;
      this.attach(owner, slot, true);
      return true;
    },

    stop: function () {
      var video = this.video;
      if (!video) return;
      video.classList.remove('visible');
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
      if (video.parentNode !== this.parking) this.parking.appendChild(video);
      this.gameId = null;
      this.owner = null;
      this.parked = false;
    }
  };

  PW.Trailer = Trailer;
})();
