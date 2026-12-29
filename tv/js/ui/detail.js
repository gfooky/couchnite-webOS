/* Game page: artwork, description (opens in place), play/install, favorite, trailer,
   screenshots, and what other Playnite extensions know about the game (HowLongToBeat,
   achievements, recent sessions, music), then related games. The column scrolls; the
   extension data loads after the page opens. */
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

  var RELATED_COUNT = 16;
  var MAX_ACHIEVEMENTS = 300; // keeps the page light; the rest is counted
  var HEART = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21.35 10.55 20C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35zM7.5 5C5.5 5 4 6.5 4 8.5c0 2.89 3.14 5.74 7.9 10.05l.1.1.1-.1C16.86 14.24 20 11.39 20 8.5 20 6.5 18.5 5 16.5 5c-1.54 0-3.04.99-3.57 2.36h-1.87C10.54 5.99 9.04 5 7.5 5z"/></svg>';
  var HEART_FULL = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21.35 10.55 20C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
  var IMAGES = '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 17V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2zM7 5h12v8.6l-3.3-3.3-4.2 4.2-2-2L7 15V5zm-4 2v14a2 2 0 0 0 2 2h14v-2H5V7H3zm7.5 1A1.5 1.5 0 1 0 9 9.5 1.5 1.5 0 0 0 10.5 8z"/></svg>';
  var PLAY_ARROW = '<svg class="play-arrow" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>';
  var CHEVRON = '<svg class="tile-chevron" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>';

  /* ------------------------------------------------------------------ music */

  /** One <audio> for game music (UniPlaySong). Paused while a trailer plays with sound. */
  var Music = {
    audio: null,
    gameId: null,
    play: function (url, gameId) {
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.loop = true;
      }
      this.audio.volume = Math.max(0.05, Math.min(1, (Number(PW.App.settings.musicVolume) || 45) / 100));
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
    var mode = app.settings.mode;
    var background = app.api.imageUrl(game, 'background', 1280) || app.api.imageUrl(game, 'cover', 720);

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
    // Installed: Play goes where the last game went (input or Moonlight); the arrow picks another.
    var actions = game.installed
      ? '<div class="play-split">' +
        button('play', ICONS.play + esc(t('detail.play')), app.modeLabel(mode), ' primary play-main" data-autofocus="1') +
        '<button class="btn big primary focusable play-more" data-act="playMenu" aria-label="' +
        esc(t('detail.playWith')) +
        '">' +
        PLAY_ARROW +
        '</button></div>'
      : button('play', ICONS.install + esc(t('detail.install')), t('detail.installHint'), ' primary" data-autofocus="1');
    actions += button(
      'favorite',
      (game.favorite ? HEART_FULL : HEART) + esc(t(game.favorite ? 'detail.favorited' : 'detail.favorite')),
      t(game.favorite ? 'detail.unfavoriteHint' : 'detail.favoriteHint'),
      game.favorite ? ' is-favorite' : ''
    );
    var steamTrailer = !game.trailer && (game.steam || (this.extras && this.extras.steamTrailer));
    if (game.trailer || steamTrailer) actions += button('trailer', ICONS.trailer + esc(t('detail.trailer')), steamTrailer ? 'Steam' : null);
    if (this.screenshots && this.screenshots.length) {
      actions += button('screenshots', IMAGES + esc(t('detail.screenshots')), t('detail.screenshotsCount', { n: this.screenshots.length }));
    }

    this.el.innerHTML =
      '<div class="detail-bg' +
      (game.background ? '' : ' blurred') +
      '"' +
      (background ? ' style="background-image:url(&quot;' + esc(background) + '&quot;)"' : '') +
      '></div>' +
      '<div class="detail-shade"></div>' +
      ui.topbarHtml('') +
      '<div class="detail-scroll scroll-y" data-scroll-pad="40"><div class="scroll-inner">' +
      // first screen: who/what, the description and the buttons, over the artwork
      '<section class="detail-hero">' +
      '<div class="hero-kicker">' +
      esc(this.kickerText(game)) +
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
      this.descriptionHtml(game, partial) +
      '<div class="actions">' +
      actions +
      '</div>' +
      '</section>' +
      // below: numbers (each opens its details), then games like this one
      '<div class="detail-lower">' +
      this.tilesHtml(game) +
      this.panelHtml(game) +
      this.relatedHtml(game) +
      '</div>' +
      '</div></div>';
    this.applyTint(background);
    var track = this.el.querySelector('.related .track');
    if (track) ui.preloadTrack(track, null, 40);
    var icons = this.el.querySelectorAll('.detail-panel img[data-src]');
    for (var i = 0; i < icons.length; i++) ui.loadImage(icons[i]);
  };

  DetailScreen.prototype.kickerText = function (game) {
    return t(game.installed ? 'game.installed' : 'game.notInstalled') + (game.favorite ? ' · ' + t('game.favorite') : '');
  };

  /**
   * Favorite changed: swap only the button's heart and text and the line above the title, so
   * the page (logo, artwork, focus) stays as it is. `animate` plays the heart pop.
   */
  DetailScreen.prototype.showFavorite = function (animate) {
    var game = this.game;
    var kicker = this.el.querySelector('.hero-kicker');
    if (kicker) kicker.textContent = this.kickerText(game);
    var node = this.el.querySelector('[data-act="favorite"]');
    if (!node) return;
    node.querySelector('span').innerHTML = (game.favorite ? HEART_FULL : HEART) + esc(t(game.favorite ? 'detail.favorited' : 'detail.favorite'));
    node.querySelector('small').textContent = t(game.favorite ? 'detail.unfavoriteHint' : 'detail.favoriteHint');
    node.classList.toggle('is-favorite', !!game.favorite);
    if (!animate) return;
    node.classList.remove('fav-pop', 'fav-drop');
    void node.offsetWidth; // restart the animation
    node.classList.add(game.favorite ? 'fav-pop' : 'fav-drop');
    clearTimeout(this.favTimer);
    this.favTimer = setTimeout(function () {
      node.classList.remove('fav-pop', 'fav-drop');
    }, 900);
  };

  /** Three lines of description and "More": OK opens all of it (with cover and credits) on top. */
  DetailScreen.prototype.descriptionHtml = function (game, partial) {
    if (partial) return '<p class="detail-synopsis"><span class="synopsis-text">' + esc(t('detail.loading')) + '</span></p>';
    return (
      '<button class="detail-synopsis focusable" data-act="description" data-index="synopsis"><span class="synopsis-text">' +
      esc(game.description || t('detail.noDescription')) +
      '</span><span class="synopsis-more">' +
      esc(t('detail.readMore')) +
      '</span></button>'
    );
  };

  /** Played time (against HowLongToBeat), last played and achievements; OK opens each one's details. */
  DetailScreen.prototype.tilesHtml = function (game) {
    var self = this;
    var extras = this.extras || {};
    var hltb = extras.howLongToBeat;
    var achievements = extras.achievements;
    var activity = extras.activity;
    function tile(key, label, value, bar, opens) {
      var open = self.panel === key;
      return (
        '<button class="tile focusable' +
        (open ? ' open' : '') +
        (opens ? '' : ' static') +
        '" data-act="panel" data-index="' +
        key +
        '"><small>' +
        esc(label) +
        (opens ? CHEVRON : '') +
        '</small><b>' +
        value +
        '</b>' +
        (bar !== undefined ? '<div class="progress"><i style="width:' + bar + '%"></i></div>' : '') +
        '</button>'
      );
    }
    var target = hltb ? hltb.main || hltb.extra || hltb.completionist : 0;
    var played = PW.formatPlaytime(game.playtime) || t('detail.neverPlayed');
    var html = tile(
      'time',
      t('detail.playtime'),
      esc(played) + (target ? '<span class="tile-of"> / ' + esc(PW.formatPlaytime(target)) + '</span>' : ''),
      target ? Math.min(100, Math.round(((game.playtime || 0) / target) * 100)) : undefined,
      true
    );
    if (game.lastActivity) {
      html += tile('sessions', t('detail.lastPlayed'), esc(PW.formatRelative(game.lastActivity)), undefined, !!(activity && activity.recent && activity.recent.length));
    }
    if (achievements) {
      html += tile(
        'achievements',
        t('detail.achievements'),
        achievements.unlocked + '/' + achievements.total,
        achievements.total ? Math.round((achievements.unlocked / achievements.total) * 100) : 0,
        true
      );
    }
    return '<div class="tiles">' + html + '</div>';
  };

  /** Details of the open tile: HowLongToBeat times, recent sessions or every achievement. */
  DetailScreen.prototype.panelHtml = function (game) {
    var key = this.panel;
    if (!key) return '';
    var app = this.app;
    var extras = this.extras || {};
    var title = '';
    var body = '';
    function item(index, label, value, bar) {
      return (
        '<div class="panel-item focusable" data-act="panelItem" data-index="' +
        key +
        index +
        '"><small>' +
        esc(label) +
        '</small><b>' +
        esc(value) +
        '</b>' +
        (bar !== undefined ? '<div class="progress"><i style="width:' + bar + '%"></i></div>' : '') +
        '</div>'
      );
    }

    if (key === 'time') {
      var h = extras.howLongToBeat || {};
      title = t('detail.timeToBeat') + ' <span class="muted">HowLongToBeat</span>';
      var played = game.playtime || 0;
      body =
        '<div class="panel-items">' +
        item(0, t('detail.yourTime'), PW.formatPlaytime(played) || t('detail.neverPlayed')) +
        [
          ['detail.hltbMain', h.main],
          ['detail.hltbExtra', h.extra],
          ['detail.hltbAll', h.completionist]
        ]
          .filter(function (x) {
            return x[1] > 0;
          })
          .map(function (x, i) {
            return item(i + 1, t(x[0]), PW.formatPlaytime(x[1]), Math.min(100, Math.round((played / x[1]) * 100)));
          })
          .join('') +
        '</div>' +
        (h.main || h.extra || h.completionist ? '' : '<p class="muted panel-note">' + esc(t('detail.noHltb')) + '</p>');
    } else if (key === 'sessions') {
      var activity = extras.activity || {};
      title =
        esc(t('detail.sessions')) +
        ' <span class="muted">' +
        esc(t('detail.sessionsCount', { n: activity.sessions || 0 })) +
        (activity.lastTwoWeeksSeconds ? ' · ' + esc(t('detail.lastTwoWeeks', { time: PW.formatPlaytime(activity.lastTwoWeeksSeconds) || '0' })) : '') +
        '</span>';
      var locale = PW.i18n.current() === 'pt' ? 'pt-BR' : 'en';
      body =
        '<div class="panel-items sessions-list">' +
        (activity.recent || [])
          .map(function (s, i) {
            var date = new Date(s.date);
            return item(i, date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), PW.formatPlaytime(s.seconds) || '< 1 min');
          })
          .join('') +
        '</div>';
    } else if (key === 'achievements') {
      var summary = extras.achievements || { unlocked: 0, total: 0 };
      title = esc(t('detail.achievements')) + ' <span class="muted">' + summary.unlocked + '/' + summary.total + '</span>';
      var list = this.achievementList;
      if (!list) {
        body = '<p class="muted panel-loading">' + esc(t('detail.loading')) + '</p>';
      } else {
        var shown = list.slice(0, MAX_ACHIEVEMENTS);
        body =
          '<div class="achievement-grid">' +
          shown
            .map(function (a, i) {
              var icon = a.icon
                ? app.api.baseUrl +
                  '/api/games/' +
                  encodeURIComponent(game.id) +
                  '/achievement-icon?p=' +
                  encodeURIComponent(a.icon) +
                  '&token=' +
                  encodeURIComponent(app.api.token)
                : null;
              var note = a.hidden ? t('detail.hiddenAchievement') : a.description || '';
              if (a.percent !== null && a.percent !== undefined) note += (note ? ' · ' : '') + t('detail.rarity', { n: a.percent });
              return (
                '<div class="achievement focusable' +
                (a.unlocked ? '' : ' locked') +
                '" data-act="panelItem" data-index="a' +
                i +
                '">' +
                (icon ? '<img data-src="' + esc(icon) + '" alt="">' : '<span class="achievement-icon"></span>') +
                '<div><b>' +
                esc(a.hidden ? t('detail.secretAchievement') : a.name || '') +
                '</b><small>' +
                esc(note) +
                '</small></div></div>'
              );
            })
            .join('') +
          '</div>' +
          (list.length > shown.length ? '<p class="muted">' + esc(t('detail.moreAchievements', { n: list.length - shown.length })) + '</p>' : '');
      }
    }
    return '<section class="detail-panel" data-panel="' + key + '"><h3>' + title + '</h3>' + body + '</section>';
  };

  /** Games most like this one: same series, developer, genres and tags (and name). */
  DetailScreen.prototype.relatedGames = function (game) {
    function set(list) {
      var out = {};
      (list || []).forEach(function (x) {
        out[String(x).toLowerCase()] = true;
      });
      return out;
    }
    function shared(a, list) {
      var n = 0;
      (list || []).forEach(function (x) {
        if (a[String(x).toLowerCase()]) n++;
      });
      return n;
    }
    function firstWord(name) {
      var word = String(name || '')
        .toLowerCase()
        .replace(/^(the|a|an|o|os|a|as)\s+/, '')
        .split(/[\s:-]+/)[0];
      return word && word.length >= 4 ? word : null;
    }
    var series = set(game.series);
    var developers = set(game.developers);
    var genres = set(game.genres);
    var tags = set(game.tags);
    var word = firstWord(game.name);
    return this.app.games
      .filter(function (g) {
        return g.id !== game.id;
      })
      .map(function (g) {
        var score =
          6 * shared(series, g.series) +
          3 * shared(developers, g.developers) +
          2 * shared(genres, g.genres) +
          Math.min(4, shared(tags, g.tags)) +
          (word && firstWord(g.name) === word ? 3 : 0);
        return { game: g, score: score };
      })
      .filter(function (x) {
        return x.score >= 4;
      })
      .sort(function (a, b) {
        return b.score - a.score || (b.game.playtime || 0) - (a.game.playtime || 0);
      })
      .slice(0, RELATED_COUNT)
      .map(function (x) {
        return x.game;
      });
  };

  DetailScreen.prototype.relatedHtml = function (game) {
    var app = this.app;
    if (!this.related || this.related.id !== game.id) this.related = { id: game.id, games: this.relatedGames(game) };
    var games = this.related.games;
    if (!games.length) return '';
    return (
      '<section class="row related"><h2>' +
      esc(t('detail.related')) +
      '</h2><div class="track">' +
      games
        .map(function (g) {
          return ui.cardHtml(app, g);
        })
        .join('') +
      '</div></section>'
    );
  };

  /** No trailer on the PC: the Steam one, streamed through the PC (the TV can't reach Steam itself). */
  DetailScreen.prototype.playSteamTrailer = function () {
    var app = this.app;
    var game = this.game;
    app.trailerSource(game, false).then(function (url) {
      if (url) Screens.push(new PW.TrailerScreen(app, game, { url: url, fromStart: true }));
      else app.toast(t('detail.noSteamTrailer'));
    });
  };

  /** Back closes an open panel before leaving the page. */
  DetailScreen.prototype.onBack = function () {
    var current = Nav.current;
    if (this.panel && current && (current.closest('.detail-panel') || current.closest('.tiles'))) {
      this.togglePanel(this.panel);
      return true;
    }
    return false;
  };

  DetailScreen.prototype.togglePanel = function (key) {
    var self = this;
    this.panel = this.panel === key ? null : key;
    if (this.panel === 'achievements' && !this.achievementList) {
      this.app.api
        .request('GET', '/api/games/' + encodeURIComponent(this.game.id) + '/achievements')
        .then(function (result) {
          self.achievementList = (result && result.items) || [];
          if (self.panel === 'achievements') self.rerender();
        })
        .catch(function () {
          self.achievementList = [];
          if (self.panel === 'achievements') self.rerender();
        });
    }
    this.rerender();
    var tile = this.el.querySelector('.tile[data-index="' + key + '"]');
    Nav.focus(tile);
    if (this.panel) this.scrollTilesUp(tile);
  };

  /** An opened panel is below the cards: bring the cards near the top so it shows. */
  DetailScreen.prototype.scrollTilesUp = function (tile) {
    var scroller = this.el.querySelector('.detail-scroll');
    var inner = scroller && scroller.querySelector('.scroll-inner');
    if (!inner || !tile) return;
    var current = inner.translateY || 0;
    var top = Nav.offsetWithin(tile, inner);
    var maxY = Math.max(0, inner.offsetHeight - scroller.clientHeight);
    var y = Math.max(0, Math.min(maxY, top - 150));
    if (y <= current) return;
    inner.translateY = y;
    inner.style.transform = 'translate3d(0,' + -y + 'px,0)';
  };

  DetailScreen.prototype.actions = ui.withTopbarActions({
    play: function () {
      this.app.play(this.game, this.app.settings.mode);
    },
    playMenu: function () {
      var self = this;
      this.app.choosePlayTarget(this.game).then(function (mode) {
        if (!mode) return;
        self.rerender(); // the button now shows the new target
        self.app.play(self.game, mode);
      });
    },
    trailer: function () {
      var app = this.app;
      var game = this.game;
      // no downloaded trailer and none playing behind the page: the Steam one
      if (!game.trailer && !PW.Trailer.isFor(game.id)) return this.playSteamTrailer();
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
      Screens.push(new DescriptionScreen(this.app, this.game));
    },
    panel: function (node) {
      if (node.classList.contains('static')) return;
      this.togglePanel(node.getAttribute('data-index'));
    },
    panelItem: function () {},
    favorite: function () {
      var self = this;
      var app = this.app;
      var game = this.game;
      var wanted = !game.favorite;
      if (this.favoriteBusy) return;
      this.favoriteBusy = true;
      // show it right away; the PC's answer only corrects it if it disagrees
      game.favorite = wanted;
      this.showFavorite(true);
      app.api
        .request('POST', '/api/games/' + encodeURIComponent(game.id) + '/favorite', { favorite: wanted })
        .then(function (result) {
          var value = result && typeof result.favorite === 'boolean' ? result.favorite : wanted;
          self.favoriteBusy = false;
          if (game.favorite !== value) {
            game.favorite = value;
            self.showFavorite(false);
          }
          var summary = app.gameById(game.id);
          if (summary) summary.favorite = value;
          app.toast(t(value ? 'toast.favorited' : 'toast.unfavorited', { name: game.name }));
          app.reloadLibrary(false); // the Favorites row
        })
        .catch(function (error) {
          self.favoriteBusy = false;
          game.favorite = !wanted;
          self.showFavorite(false);
          app.handleError(error);
        });
    },
    screenshots: function () {
      if (this.screenshots && this.screenshots.length) Screens.push(new ScreenshotScreen(this.app, this.game, this.screenshots.length, 0));
    },
    open: function (node) {
      this.app.openDetail(node.getAttribute('data-id'));
    },
    back: function () {
      Screens.pop();
    },
    noop: function () {}
  });

  /** The library reloaded: redraw only when something shown here changed (a full redraw blinks the logo). */
  DetailScreen.prototype.refresh = function () {
    var fresh = this.app.gameById(this.game.id);
    if (!fresh) return;
    var merged = {};
    var changed = [];
    var key;
    for (key in this.game) merged[key] = this.game[key];
    for (key in fresh) {
      if (JSON.stringify(fresh[key]) !== JSON.stringify(this.game[key])) changed.push(key);
      merged[key] = fresh[key];
    }
    this.game = merged;
    if (!changed.length) return;
    if (changed.length === 1 && changed[0] === 'favorite') this.showFavorite(false);
    else this.rerender();
  };

  /* ------------------------------------------------------------ description */

  /** The whole description over the page, with cover, genres and credits. Up/Down scroll it. */
  function DescriptionScreen(app, game) {
    this.overlay = true;
    this.offset = 0;
    var cover = app.api.imageUrl(game, 'cover', 520);
    var people = [];
    if (game.developers && game.developers.length) people.push('<div><b>' + esc(t('detail.developer')) + '</b> ' + esc(game.developers.join(', ')) + '</div>');
    if (game.publishers && game.publishers.length) people.push('<div><b>' + esc(t('detail.publisher')) + '</b> ' + esc(game.publishers.join(', ')) + '</div>');
    var genres = (game.genres || [])
      .map(function (g) {
        return '<span>' + esc(g) + '</span>';
      })
      .join('');
    this.el = el(
      'div',
      'screen dialog description-dialog',
      '<div class="dialog-card description-card">' +
        '<div class="description-side">' +
        (cover ? '<div class="about-cover"><img src="' + esc(cover) + '" alt=""></div>' : '') +
        (genres ? '<div class="tags">' + genres + '</div>' : '') +
        (people.length ? '<div class="people people-list">' + people.join('') + '</div>' : '') +
        '</div>' +
        '<div class="description-main"><h2>' +
        esc(game.name) +
        '</h2><div class="description-view"><div class="description-text">' +
        esc(game.description || t('detail.noDescription')) +
        '</div></div><div class="description-hint muted"><span>' +
        esc(t('detail.descriptionHint')) +
        '</span><span>' +
        esc(t('detail.gameId')) +
        ': ' +
        esc(game.id) +
        '</span></div></div></div>'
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
      this.scroll(keyCode === Keys.DOWN ? 180 : -180);
      return true;
    }
    if (keyCode === Keys.ENTER) {
      Screens.pop();
      return true;
    }
    return keyCode === Keys.LEFT || keyCode === Keys.RIGHT;
  };

  /* ------------------------------------------------------------ screenshots */

  function shotUrl(app, game, index, width) {
    return (
      app.api.baseUrl +
      '/api/games/' +
      encodeURIComponent(game.id) +
      '/screenshot?i=' +
      index +
      '&w=' +
      width +
      '&token=' +
      encodeURIComponent(app.api.token || '')
    );
  }

  /** Screenshots over the page: the picture, and every thumbnail in a row below. Left/Right. */
  function ScreenshotScreen(app, game, count, index) {
    this.overlay = true;
    this.count = count;
    this.index = index || 0;
    var thumbs = '';
    for (var i = 0; i < count; i++) {
      thumbs += '<div class="shot-thumb" data-index="' + i + '"><img alt="" src="' + esc(shotUrl(app, game, i, 320)) + '"></div>';
    }
    this.urls = [];
    for (var j = 0; j < count; j++) this.urls.push(shotUrl(app, game, j, 1600));
    this.el = el(
      'div',
      'screen shot-overlay',
      '<div class="shot-stage"><img class="shot-main" alt=""><div class="shot-count"></div></div>' +
        '<div class="shot-strip"><div class="shot-track">' +
        thumbs +
        '</div></div>'
    );
    this.show();
  }

  ScreenshotScreen.prototype.show = function () {
    var self = this;
    var main = this.el.querySelector('.shot-main');
    main.classList.add('loading');
    main.onload = function () {
      main.classList.remove('loading');
    };
    main.src = this.urls[this.index];
    this.el.querySelector('.shot-count').textContent = this.index + 1 + ' / ' + this.count;
    var thumbs = this.el.querySelectorAll('.shot-thumb');
    for (var i = 0; i < thumbs.length; i++) thumbs[i].classList.toggle('current', i === this.index);
    // keep the current thumbnail in view
    var track = this.el.querySelector('.shot-track');
    var strip = this.el.querySelector('.shot-strip');
    var current = thumbs[this.index];
    if (current && track) {
      var x = Math.max(0, Math.min(track.scrollWidth - strip.clientWidth, current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2));
      track.style.transform = 'translateX(' + -x + 'px)';
    }
    // the next picture, ready for Right
    var next = new Image();
    next.src = self.urls[(this.index + 1) % this.count];
  };

  ScreenshotScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    if (keyCode === Keys.LEFT || keyCode === Keys.RIGHT) {
      this.index = (this.index + (keyCode === Keys.RIGHT ? 1 : -1) + this.count) % this.count;
      this.show();
      return true;
    }
    if (keyCode === Keys.ENTER || keyCode === Keys.UP || keyCode === Keys.DOWN) return true;
    return false;
  };

  PW.DetailScreen = DetailScreen;
  PW.ScreenshotScreen = ScreenshotScreen;
  PW.Music = Music;
})();
