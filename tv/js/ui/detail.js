/* Game page: artwork, info, play/install, trailer. */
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

  /* --------------------------------------------------------------- detail */

  function DetailScreen(app, summary) {
    this.app = app;
    this.game = summary;
    this.el = el('div', 'screen detail');
    this.trailerMode = 'detail';
    bindActions(this);
    this.render(summary, true);
    // Opened while this game's trailer plays behind the home hero: keep it playing here.
    if (PW.Trailer.owner && PW.Trailer.isFor(summary.id) && PW.Trailer.isPlaying()) {
      PW.Trailer.attach(this, true);
    }
    var self = this;
    app.api
      .game(summary.id)
      .then(function (detail) {
        self.game = detail;
        self.rerender();
      })
      .catch(function (error) {
        app.handleError(error);
      });
  }

  /** Back from fullscreen (or another screen) with the trailer still playing: keep it behind. */
  DetailScreen.prototype.onShow = function () {
    PW.Trailer.claimParked(this, this.game.id);
  };

  DetailScreen.prototype.onTrailerEnded = function () {
    PW.Trailer.stop();
  };

  /** Tints the page with the color of the game's artwork. */
  DetailScreen.prototype.applyTint = function (url) {
    var self = this;
    if (!url || this.tintUrl === url) return;
    this.tintUrl = url;
    var image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = function () {
      var tint = PW.ui.shadeColor(image, url);
      if (tint) self.el.style.setProperty('--shade-rgb', tint);
    };
    image.src = url;
  };

  DetailScreen.prototype.rerender = function () {
    var focusedAct = Nav.current && Nav.current.getAttribute('data-act');
    this.render(this.game, false);
    if (Screens.current() === this) {
      Nav.focusFirst(focusedAct ? this.el.querySelector('[data-act="' + focusedAct + '"]') : null);
    }
  };

  DetailScreen.prototype.render = function (game, partial) {
    var app = this.app;
    var mode = app.settings.mode;
    var altMode = mode === 'moonlight' ? 'hdmi' : 'moonlight';
    var background = app.api.imageUrl(game, 'background', 1280) || app.api.imageUrl(game, 'cover', 720);
    var cover = app.api.imageUrl(game, 'cover', 520);

    var stats = [];
    stats.push([t('detail.playtime'), PW.formatPlaytime(game.playtime) || t('detail.neverPlayed')]);
    if (game.lastActivity) stats.push([t('detail.lastPlayed'), PW.formatRelative(game.lastActivity)]);
    if (game.completionStatus) stats.push([t('detail.status'), game.completionStatus]);
    if (game.criticScore) stats.push([t('detail.critics'), game.criticScore + '/100']);
    else if (game.communityScore) stats.push([t('detail.community'), game.communityScore + '/100']);

    var people = [];
    if (game.developers && game.developers.length) people.push('<b>' + esc(t('detail.developer')) + '</b> ' + esc(game.developers.join(', ')));
    if (game.publishers && game.publishers.length) people.push('<b>' + esc(t('detail.publisher')) + '</b> ' + esc(game.publishers.join(', ')));

    function button(act, label, hint, extra) {
      return (
        '<button class="btn big focusable' +
        (extra || '') +
        '" data-act="' +
        act +
        '"><span>' +
        label +
        '</span><small>' +
        (hint ? esc(hint) : '&nbsp;') +
        '</small></button>'
      );
    }

    var actions = game.installed
      ? button('play', ICONS.play + esc(t('detail.play')), app.modeLabel(mode), ' primary" data-autofocus="1')
      : button('play', ICONS.install + esc(t('detail.install')), t('detail.installHint'), ' primary" data-autofocus="1');
    if (game.installed) {
      actions += button('playAlt" data-mode="' + altMode, esc(t(altMode === 'moonlight' ? 'detail.viaMoonlight' : 'detail.viaHdmi')), app.modeLabel(altMode));
    }
    if (game.trailer) actions += button('trailer', ICONS.trailer + esc(t('detail.trailer')), null);
    actions += button('back', esc(t('detail.back')), null);

    this.el.innerHTML =
      '<div class="detail-bg' +
      (game.background ? '' : ' blurred') +
      '"' +
      (background ? ' style="background-image:url(&quot;' + esc(background) + '&quot;)"' : '') +
      '></div>' +
      '<div class="detail-shade"></div>' +
      '<div class="detail-body">' +
      '<div class="detail-cover">' +
      (cover ? '<img src="' + esc(cover) + '" alt="">' : '<div class="poster-fallback">' + esc(game.name) + '</div>') +
      '</div>' +
      '<div class="detail-main">' +
      '<div class="hero-kicker">' +
      esc(t(game.installed ? 'game.installed' : 'game.notInstalled')) +
      (game.favorite ? ' · ' + esc(t('game.favorite')) : '') +
      '</div>' +
      titleHtml(app, game, 'detail-title', 900) +
      '<div class="hero-meta">' +
      metaParts(game)
        .slice(0, 3)
        .map(function (part) {
          return '<span>' + esc(part) + '</span>';
        })
        .join('') +
      '</div>' +
      '<div class="actions">' +
      actions +
      '</div>' +
      '<div class="stats">' +
      stats
        .map(function (s) {
          return '<div><small>' + esc(s[0]) + '</small><b>' + esc(s[1]) + '</b></div>';
        })
        .join('') +
      '</div>' +
      (game.genres && game.genres.length
        ? '<div class="tags">' +
          game.genres
            .map(function (g) {
              return '<span>' + esc(g) + '</span>';
            })
            .join('') +
          '</div>'
        : '') +
      '<div class="description focusable" data-act="noop">' +
      (partial ? '<span class="muted">' + esc(t('detail.loading')) + '</span>' : esc(game.description || t('detail.noDescription'))) +
      '</div>' +
      (people.length ? '<div class="people">' + people.join('<span class="sep"></span>') + '</div>' : '') +
      '</div></div>';
    this.applyTint(background);
  };

  DetailScreen.prototype.actions = {
    play: function () {
      this.app.play(this.game, this.app.settings.mode);
    },
    playAlt: function (node) {
      this.app.play(this.game, node.getAttribute('data-mode'));
    },
    trailer: function () {
      var app = this.app;
      var game = this.game;
      var position = PW.Trailer.position();
      if (!PW.Trailer.isFor(game.id) || position < 2) {
        Screens.push(new PW.TrailerScreen(app, game, { fromStart: !PW.Trailer.isFor(game.id) }));
        return;
      }
      // Already playing in the background: ask. It keeps playing (muted) while the question is up.
      Screens.push(
        new PW.DialogScreen({
          title: t('trailer.resumeTitle'),
          options: [
            { value: 'resume', label: t('trailer.resume', { time: clock(position) }) },
            { value: 'restart', label: t('trailer.restart') }
          ],
          onChoose: function (choice) {
            if (choice) Screens.push(new PW.TrailerScreen(app, game, { fromStart: choice === 'restart' }));
          }
        })
      );
    },
    back: function () {
      Screens.pop();
    },
    noop: function () {}
  };

  /** Up/Down scroll the description while it has focus, then move on at its ends. */
  DetailScreen.prototype.onKey = function (keyCode) {
    var node = Nav.current;
    if (!node || !node.classList.contains('description')) return false;
    if (keyCode === PW.Keys.DOWN && node.scrollTop + node.clientHeight < node.scrollHeight - 2) {
      node.scrollTop += 120;
      return true;
    }
    if (keyCode === PW.Keys.UP && node.scrollTop > 0) {
      node.scrollTop -= 120;
      return true;
    }
    return false;
  };

  DetailScreen.prototype.refresh = function () {
    var fresh = this.app.gameById(this.game.id);
    if (!fresh) return;
    var merged = {};
    var key;
    for (key in this.game) merged[key] = this.game[key];
    for (key in fresh) merged[key] = fresh[key];
    this.game = merged;
    this.rerender();
  };


  PW.DetailScreen = DetailScreen;
})();
