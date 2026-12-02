/* Game page: artwork, info, play/install, trailer, and what other Playnite extensions know
   about the game (HowLongToBeat, achievements, recent sessions, music, Steam screenshots).
   The info column scrolls; the extra sections load after the page opens. */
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
  var ICONS = ui.ICONS;
  var titleHtml = ui.titleHtml;
  var clock = ui.clock;
  var metaParts = ui.metaParts;

  /* ------------------------------------------------------------------ music */

  /** One <audio> for game music (UniPlaySong). Paused while a trailer plays with sound. */
  var Music = {
    audio: null,
    gameId: null,
    play: function (url, gameId) {
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.loop = true;
        this.audio.volume = 0.45;
      }
      if (this.gameId !== gameId) {
        this.audio.src = url;
        this.gameId = gameId;
      }
      var playing = this.audio.play();
      if (playing && playing.catch) playing.catch(function () {});
    },
    pause: function () {
      if (this.audio) this.audio.pause();
    },
    stop: function () {
      if (!this.audio) return;
      this.audio.pause();
      this.audio.removeAttribute('src');
      try {
        this.audio.load();
      } catch (e) {
        /* ignore */
      }
      this.gameId = null;
    }
  };

  /* ----------------------------------------------------------------- detail */

  function DetailScreen(app, summary) {
    this.app = app;
    this.game = summary;
    this.extras = null;
    this.screenshots = null;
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
        return app.api.request('GET', '/api/games/' + encodeURIComponent(summary.id) + '/extras');
      })
      .then(function (extras) {
        if (!extras) return;
        self.extras = extras;
        self.rerender();
        self.startMusic();
        if (extras.screenshots) return app.api.request('GET', '/api/games/' + encodeURIComponent(summary.id) + '/screenshots');
      })
      .then(function (shots) {
        if (shots && shots.items && shots.items.length) {
          self.screenshots = shots.items;
          self.rerender();
        }
      })
      .catch(function (error) {
        // extras are optional (older extension, offline Steam...): only the main data is an error
        if (!self.game.description && error) app.handleError(error);
      });
  }

  /** Back from fullscreen (or another screen) with the trailer still playing: keep it behind. */
  DetailScreen.prototype.onShow = function () {
    PW.Trailer.claimParked(this, this.game.id);
    this.startMusic();
  };

  DetailScreen.prototype.onHide = function () {
    Music.stop();
  };

  DetailScreen.prototype.destroy = function () {
    Music.stop();
  };

  DetailScreen.prototype.startMusic = function () {
    var app = this.app;
    if (!this.extras || !this.extras.music || !app.settings.detailMusic || Screens.current() !== this) return;
    var url = app.api.baseUrl + '/api/games/' + encodeURIComponent(this.game.id) + '/music?token=' + encodeURIComponent(app.api.token);
    Music.play(url, this.game.id);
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
      var tint = ui.shadeColor(image, url);
      if (tint) self.el.style.setProperty('--shade-rgb', tint);
    };
    image.src = url;
  };

  /** Redraws, keeping the focus on the same button / item and the column at the same place. */
  DetailScreen.prototype.rerender = function () {
    var current = Nav.current;
    var selector = null;
    if (current && this.el.contains(current)) {
      var act = current.getAttribute('data-act');
      var index = current.getAttribute('data-index');
      selector = act ? '[data-act="' + act + '"]' + (index ? '[data-index="' + index + '"]' : '') : null;
    }
    var inner = this.el.querySelector('.detail-scroll .scroll-inner');
    var scrolled = inner ? inner.translateY || 0 : 0;
    this.render(this.game, false);
    var newInner = this.el.querySelector('.detail-scroll .scroll-inner');
    if (newInner && scrolled) {
      newInner.translateY = scrolled;
      newInner.style.transform = 'translate3d(0,' + -scrolled + 'px,0)';
    }
    if (Screens.current() === this) Nav.focusFirst(selector ? this.el.querySelector(selector) : null);
  };

  DetailScreen.prototype.render = function (game, partial) {
    var app = this.app;
    var extras = this.extras || {};
    var mode = app.settings.mode;
    var altMode = mode === 'moonlight' ? 'hdmi' : 'moonlight';
    var background = app.api.imageUrl(game, 'background', 1280) || app.api.imageUrl(game, 'cover', 720);
    var cover = app.api.imageUrl(game, 'cover', 520);
    var hltb = extras.howLongToBeat;
    var achievements = extras.achievements;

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

    // stat tiles (the achievements one has a progress bar)
    var tiles = [];
    function tile(label, value, bar) {
      tiles.push(
        '<div class="tile"><small>' +
          esc(label) +
          '</small><b>' +
          esc(value) +
          '</b>' +
          (bar !== undefined ? '<div class="progress"><i style="width:' + bar + '%"></i></div>' : '') +
          '</div>'
      );
    }
    tile(t('detail.playtime'), PW.formatPlaytime(game.playtime) || t('detail.neverPlayed'));
    if (game.lastActivity) tile(t('detail.lastPlayed'), PW.formatRelative(game.lastActivity));
    if (hltb && (hltb.main || hltb.extra)) tile(t('detail.timeToBeat'), PW.formatPlaytime(hltb.main || hltb.extra));
    if (achievements) {
      tile(t('detail.achievements'), achievements.unlocked + '/' + achievements.total, achievements.total ? Math.round((achievements.unlocked / achievements.total) * 100) : 0);
    }
    if (game.completionStatus) tile(t('detail.status'), game.completionStatus);
    if (game.criticScore) tile(t('detail.critics'), game.criticScore + '/100');
    else if (game.communityScore) tile(t('detail.community'), game.communityScore + '/100');
    if (game.releaseDate || game.releaseYear) tile(t('detail.released'), String(game.releaseDate || game.releaseYear));

    var people = [];
    if (game.developers && game.developers.length) people.push('<b>' + esc(t('detail.developer')) + '</b> ' + esc(game.developers.join(', ')));
    if (game.publishers && game.publishers.length) people.push('<b>' + esc(t('detail.publisher')) + '</b> ' + esc(game.publishers.join(', ')));
    var description = partial ? t('detail.loading') : game.description || t('detail.noDescription');

    this.el.innerHTML =
      '<div class="detail-bg' +
      (game.background ? '' : ' blurred') +
      '"' +
      (background ? ' style="background-image:url(&quot;' + esc(background) + '&quot;)"' : '') +
      '></div>' +
      '<div class="detail-shade"></div>' +
      ui.topbarHtml('') +
      '<div class="detail-scroll scroll-y" data-scroll-pad="40"><div class="scroll-inner">' +
      // first screen: who/what, a short synopsis and the buttons, over the artwork
      '<section class="detail-hero">' +
      '<div class="hero-kicker">' +
      esc(t(game.installed ? 'game.installed' : 'game.notInstalled')) +
      (game.favorite ? ' · ' + esc(t('game.favorite')) : '') +
      '</div>' +
      titleHtml(app, game, 'detail-title', 900) +
      '<div class="hero-meta">' +
      metaParts(game)
        .slice(0, 4)
        .map(function (part) {
          return '<span>' + esc(part) + '</span>';
        })
        .join('') +
      '</div>' +
      // the only description on the page: a few lines here, OK opens all of it
      (game.description && !partial
        ? '<button class="detail-synopsis focusable" data-act="description"><span class="synopsis-text">' +
          esc(description) +
          '</span><span class="synopsis-more">' +
          esc(t('detail.readMore')) +
          '</span></button>'
        : '<p class="detail-synopsis"><span class="synopsis-text">' + esc(description) + '</span></p>') +
      '<div class="actions">' +
      actions +
      '</div>' +
      '</section>' +
      // below: numbers, about, and what other extensions know
      '<div class="detail-lower">' +
      '<div class="tiles focusable" data-act="noop" data-index="tiles">' +
      tiles.join('') +
      '</div>' +
      '<section class="detail-section about focusable" data-act="noop" data-index="about">' +
      (cover ? '<div class="about-cover"><img src="' + esc(cover) + '" alt=""></div>' : '') +
      '<div class="about-text"><h3>' +
      esc(t('detail.about')) +
      '</h3>' +
      (game.genres && game.genres.length
        ? '<div class="tags">' +
          game.genres
            .map(function (g) {
              return '<span>' + esc(g) + '</span>';
            })
            .join('') +
          '</div>'
        : '') +
      (people.length ? '<div class="people">' + people.join('<span class="sep"></span>') + '</div>' : '') +
      '</div></section>' +
      this.extraSectionsHtml(game) +
      '</div>' +
      '</div></div>';
    this.applyTint(background);
  };

  /** Achievements, time to beat, recent sessions and screenshots (when the extensions have them). */
  DetailScreen.prototype.extraSectionsHtml = function (game) {
    var app = this.app;
    var extras = this.extras || {};
    var html = '';

    var achievements = extras.achievements;
    if (achievements) {
      var percent = achievements.total ? Math.round((achievements.unlocked / achievements.total) * 100) : 0;
      html +=
        '<section class="detail-section focusable" data-act="noop" data-index="achievements"><h3>' +
        esc(t('detail.achievements')) +
        ' <span class="muted">' +
        achievements.unlocked +
        '/' +
        achievements.total +
        ' · ' +
        percent +
        '%</span></h3>' +
        '<div class="progress"><i style="width:' +
        percent +
        '%"></i></div>' +
        '<div class="achievement-list">' +
        (achievements.recent || [])
          .map(function (a) {
            var icon = a.icon
              ? app.api.baseUrl +
                '/api/games/' +
                encodeURIComponent(game.id) +
                '/achievement-icon?p=' +
                encodeURIComponent(a.icon) +
                '&token=' +
                encodeURIComponent(app.api.token)
              : null;
            return (
              '<div class="achievement">' +
              (icon ? '<img src="' + esc(icon) + '" alt="">' : '<span class="achievement-icon"></span>') +
              '<div><b>' +
              esc(a.name || '') +
              '</b><small>' +
              esc(a.description || '') +
              (a.percent !== null && a.percent !== undefined ? ' · ' + esc(t('detail.rarity', { n: a.percent })) : '') +
              '</small></div></div>'
            );
          })
          .join('') +
        '</div></section>';
    }

    var hltb = extras.howLongToBeat;
    if (hltb) {
      var times = [
        ['detail.hltbMain', hltb.main],
        ['detail.hltbExtra', hltb.extra],
        ['detail.hltbAll', hltb.completionist]
      ].filter(function (x) {
        return x[1] > 0;
      });
      if (times.length) {
        html +=
          '<section class="detail-section focusable" data-act="noop" data-index="hltb"><h3>' +
          esc(t('detail.timeToBeat')) +
          ' <span class="muted">HowLongToBeat</span></h3><div class="stats">' +
          times
            .map(function (x) {
              return '<div><small>' + esc(t(x[0])) + '</small><b>' + esc(PW.formatPlaytime(x[1])) + '</b></div>';
            })
            .join('') +
          '</div></section>';
      }
    }

    var activity = extras.activity;
    if (activity && activity.recent && activity.recent.length) {
      html +=
        '<section class="detail-section focusable" data-act="noop" data-index="activity"><h3>' +
        esc(t('detail.sessions')) +
        ' <span class="muted">' +
        esc(t('detail.sessionsCount', { n: activity.sessions })) +
        (activity.lastTwoWeeksSeconds ? ' · ' + esc(t('detail.lastTwoWeeks', { time: PW.formatPlaytime(activity.lastTwoWeeksSeconds) || '0' })) : '') +
        '</span></h3><div class="sessions">' +
        activity.recent
          .map(function (s) {
            return (
              '<div><span>' +
              esc(new Date(s.date).toLocaleDateString(PW.i18n.current() === 'pt' ? 'pt-BR' : 'en')) +
              '</span><b>' +
              esc(PW.formatPlaytime(s.seconds) || '< 1 min') +
              '</b></div>'
            );
          })
          .join('') +
        '</div></section>';
    }

    if (this.screenshots && this.screenshots.length) {
      html +=
        '<section class="detail-section"><h3>' +
        esc(t('detail.screenshots')) +
        '</h3><div class="shots">' +
        this.screenshots
          .map(function (s, i) {
            return '<button class="shot focusable" data-act="shot" data-index="' + i + '"><img src="' + esc(s.thumb) + '" alt=""></button>';
          })
          .join('') +
        '</div></section>';
    }
    return html;
  };

  DetailScreen.prototype.actions = ui.withTopbarActions({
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
    description: function () {
      Screens.push(new DescriptionScreen(this.game));
    },
    shot: function (node) {
      Screens.push(new ScreenshotScreen(this.screenshots, Number(node.getAttribute('data-index'))));
    },
    back: function () {
      Screens.pop();
    },
    noop: function () {}
  });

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

  /* ------------------------------------------------------------ screenshots */

  /** Fullscreen screenshot viewer: Left/Right change image, Back closes. */
  function ScreenshotScreen(shots, index) {
    this.shots = shots;
    this.index = index || 0;
    this.el = el('div', 'screen shot-viewer', '<img alt=""><div class="shot-count"></div>');
    this.show();
  }

  ScreenshotScreen.prototype.show = function () {
    this.el.querySelector('img').src = this.shots[this.index].full;
    this.el.querySelector('.shot-count').textContent = this.index + 1 + ' / ' + this.shots.length;
  };

  ScreenshotScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    if (keyCode === Keys.LEFT || keyCode === Keys.RIGHT) {
      this.index = (this.index + (keyCode === Keys.RIGHT ? 1 : -1) + this.shots.length) % this.shots.length;
      this.show();
      return true;
    }
    if (keyCode === Keys.ENTER || keyCode === Keys.UP || keyCode === Keys.DOWN) return true;
    return false;
  };

  /* ------------------------------------------------------------ description */

  /** The whole description over the game page: Up/Down scroll it, OK or Back close it. */
  function DescriptionScreen(game) {
    this.overlay = true;
    this.offset = 0;
    this.el = el(
      'div',
      'screen dialog description-dialog',
      '<div class="dialog-card description-card"><h2>' +
        esc(game.name) +
        '</h2><div class="description-view"><div class="description-text">' +
        esc(game.description) +
        '</div></div><div class="description-hint muted">' +
        esc(t('detail.descriptionHint')) +
        '</div></div>'
    );
  }

  DescriptionScreen.prototype.scroll = function (step) {
    var view = this.el.querySelector('.description-view');
    var text = this.el.querySelector('.description-text');
    var max = Math.max(0, text.offsetHeight - view.clientHeight);
    this.offset = Math.max(0, Math.min(max, this.offset + step));
    text.style.transform = 'translateY(' + -this.offset + 'px)';
  };

  DescriptionScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    if (keyCode === Keys.UP || keyCode === Keys.DOWN) {
      this.scroll(keyCode === Keys.DOWN ? 160 : -160);
      return true;
    }
    if (keyCode === Keys.ENTER) {
      Screens.pop();
      return true;
    }
    return keyCode === Keys.LEFT || keyCode === Keys.RIGHT;
  };

  PW.DetailScreen = DetailScreen;
  PW.ScreenshotScreen = ScreenshotScreen;
  PW.Music = Music;
})();
