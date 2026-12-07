/* Home screen: hero with the focused game (and its trailer) and rows of games. */
(function () {
  'use strict';
  var PW = window.PW;
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;
  var CONTINUE_DAYS = 30; // Continue playing: installed games played this recently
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

  /* ----------------------------------------------------------------- home */

  var ROW_LIMIT = 30;

  function HomeScreen(app) {
    this.app = app;
    this.heroLayer = 0;
    this.heroGameId = null;
    this.el = el(
      'div',
      'screen home',
      '<div class="hero">' +
        '<div class="hero-bg"></div><div class="hero-bg"></div>' +
        '<div class="hero-shade"></div>' +
        '<div class="hero-info"><div class="hero-kicker"></div><div class="hero-heading"></div>' +
        '<div class="hero-meta"></div><div class="hero-genres"></div></div>' +
        '</div>' +
        topbarHtml('home') +
        '<div class="rows scroll-y" data-snap-rows data-scroll-pad="0"></div>'
    );
    this.rows = this.el.querySelector('.rows');
    this.heroLayers = this.el.querySelectorAll('.hero-bg');
    this.trailerMode = 'hero';
    bindActions(this);
    this.render();
  }

  HomeScreen.prototype.actions = ui.withTopbarActions({
    home: function () {
      // Already home: jump back to the first row.
      var first = this.rows.querySelector('.card');
      if (first) Nav.focus(first.closest('.track').lastFocused || first);
    },
    nowPlaying: function () {
      this.app.goToRunningGame();
    },
    open: function (node) {
      this.app.openDetail(node.getAttribute('data-id'));
    },
    library: function (node) {
      this.app.openLibrary(node.getAttribute('data-filter') || 'all', node.getAttribute('data-source') || 'all');
    },
    refresh: function () {
      this.app.reloadLibrary(true);
    },
    settings: function () {
      Screens.push(new PW.SettingsScreen(this.app));
    }
  });

  /** Rows in the order and with the visibility chosen in Settings (empty rows are skipped). */
  HomeScreen.prototype.buildRows = function () {
    var games = this.app.games;
    var lang = PW.i18n.current() === 'pt' ? 'pt-BR' : 'en';
    function newestFirst(field) {
      return function (a, b) {
        var x = a[field] || '';
        var y = b[field] || '';
        return x === y ? 0 : x < y ? 1 : -1;
      };
    }
    var builders = {
      continue: function () {
        // installed games played in the last month
        var since = PW.App.now() - CONTINUE_DAYS * 86400000;
        return [
          {
            key: 'continue',
            items: games
              .filter(function (g) {
                return g.installed && g.lastActivity && new Date(g.lastActivity).getTime() >= since;
              })
              .sort(newestFirst('lastActivity'))
          }
        ];
      },
      favorites: function () {
        return [{ key: 'favorites', filter: 'favorite', items: games.filter(function (g) { return g.favorite; }) }];
      },
      installed: function () {
        return [{ key: 'installed', filter: 'installed', items: games.filter(function (g) { return g.installed; }) }];
      },
      added: function () {
        return [{ key: 'added', items: games.slice().sort(newestFirst('added')) }];
      },
      // one row per library (Steam, Epic, GOG, ... and Local): recently played first, then A-Z
      sources: function () {
        return sourcesOf(games).map(function (entry) {
          return {
            key: 'source:' + entry.source,
            title: sourceLabel(entry.source),
            source: entry.source,
            items: games
              .filter(function (g) {
                return sourceOf(g) === entry.source;
              })
              .sort(function (a, b) {
                var x = a.lastActivity || '';
                var y = b.lastActivity || '';
                if (x !== y) return x < y ? 1 : -1;
                return String(a.sortName || a.name).localeCompare(String(b.sortName || b.name), lang, { sensitivity: 'base' });
              })
          };
        });
      },
      mostPlayed: function () {
        return [
          {
            key: 'mostPlayed',
            items: games
              .filter(function (g) {
                return g.playtime > 3600;
              })
              .sort(function (a, b) {
                return b.playtime - a.playtime;
              })
          }
        ];
      }
    };
    var titles = { continue: 'row.continue', favorites: 'row.favorites', installed: 'row.installed', added: 'row.added', mostPlayed: 'row.mostPlayed' };
    var rows = [];
    this.app.homeRowsConfig().forEach(function (config) {
      if (!config.on || !builders[config.key]) return;
      builders[config.key]().forEach(function (row) {
        if (!row.items.length) return;
        if (!row.title) row.title = t(titles[row.key]);
        rows.push(row);
      });
    });
    return rows;
  };

  // The hero (background, title, trailer) only follows the focus once it rests on a game,
  // so scrolling fast through a row never loads artwork for games you pass by.
  var HERO_SETTLE_MS = 450;
  var NEIGHBOUR_PRELOAD_MS = 800;
  var ROW_CHUNK = 12; // cards built per row at a time; more are added as the focus moves right
  var preloadedBackgrounds = {};

  HomeScreen.prototype.render = function () {
    var app = this.app;
    if (!app.games.length) {
      this.rows.innerHTML = '<div class="empty">' + esc(t('home.empty')) + '</div>';
      this.setHero(null);
      return;
    }
    var html = '';
    this.rowData = {};
    var self = this;
    this.buildRows().forEach(function (row) {
      self.rowData[row.key] = row;
      html +=
        '<section class="row" data-row="' +
        esc(row.key) +
        '"><h2>' +
        (row.source ? sourceBadge(row.source) : '') +
        esc(row.title) +
        ' <span class="count">' +
        row.items.length +
        '</span></h2><div class="track"></div></section>';
    });
    this.rows.innerHTML = '<div class="scroll-inner">' + html + '</div>';
    var tracks = this.rows.querySelectorAll('.track');
    for (var i = 0; i < tracks.length; i++) {
      tracks[i].rowKey = tracks[i].parentNode.getAttribute('data-row');
      tracks[i].builtCount = 0;
      this.appendCards(tracks[i]);
      preloadTrack(tracks[i], null, 10);
    }
    var first = this.rows.querySelector('.card[data-id]');
    if (first && !this.heroGameId) this.setHero(app.gameById(first.getAttribute('data-id')));
  };

  /** Builds the next chunk of a row (up to ROW_LIMIT), then its "See all" card. */
  HomeScreen.prototype.appendCards = function (track) {
    var row = this.rowData[track.rowKey];
    var limit = Math.min(row.items.length, ROW_LIMIT);
    if (track.builtCount >= limit) return;
    var app = this.app;
    var self = this;
    var html = '';
    var next = Math.min(limit, track.builtCount + ROW_CHUNK);
    for (var i = track.builtCount; i < next; i++) html += cardHtml(app, row.items[i]);
    if (next === limit && row.items.length > ROW_LIMIT && (row.filter || row.source)) {
      html +=
        '<div class="card more focusable" data-act="library" data-filter="' +
        (row.filter || 'all') +
        '" data-source="' +
        esc(row.source || 'all') +
        '"><div class="poster"><div class="poster-fallback">' +
        esc(t('home.seeAll')) +
        '<br><b>' +
        row.items.length +
        '</b></div></div><div class="card-title">&nbsp;</div></div>';
    }
    var holder = document.createElement('div');
    holder.innerHTML = html;
    var cards = Array.prototype.slice.call(holder.children);
    cards.forEach(function (card) {
      track.appendChild(card);
      if (card.hasAttribute('data-id')) card.onNavFocus = cardFocused;
    });
    track.builtCount = next;

    function cardFocused() {
      var index = Array.prototype.indexOf.call(track.children, this);
      if (index >= track.builtCount - 5) self.appendCards(track);
      preloadTrack(track, this, 9);
      self.scheduleHero(this.getAttribute('data-id'));
      self.preloadNeighbourBackgrounds(this);
    }
  };

  /** Warms the browser cache with the backgrounds of the cards next to the focused one. */
  HomeScreen.prototype.preloadNeighbourBackgrounds = function (card) {
    var app = this.app;
    clearTimeout(this.neighbourTimer);
    this.neighbourTimer = setTimeout(function () {
      [card.previousElementSibling, card.nextElementSibling].forEach(function (node) {
        var game = node && app.gameById(node.getAttribute('data-id'));
        var url = game && app.api.imageUrl(game, 'background', 1280);
        if (url && !preloadedBackgrounds[url]) {
          preloadedBackgrounds[url] = true;
          new Image().src = url;
        }
      });
    }, NEIGHBOUR_PRELOAD_MS);
  };

  /** Re-render after a library change and keep the focus on the same game when possible. */
  HomeScreen.prototype.refresh = function () {
    var current = Nav.current;
    var focusedId = current && current.getAttribute('data-id');
    var focusedRow = current && current.closest('.row') ? current.closest('.row').getAttribute('data-row') : null;
    var wasOnTop = current && !current.closest('.rows');
    this.render(); // the hero (and its trailer) stays as it is
    if (Screens.current() !== this || wasOnTop) return;
    var target = null;
    if (focusedId) {
      var row = focusedRow ? this.rows.querySelector('[data-row="' + focusedRow + '"]') : null;
      if (row) target = row.querySelector('[data-id="' + focusedId + '"]');
      if (!target) target = this.rows.querySelector('[data-id="' + focusedId + '"]');
    }
    Nav.focusFirst(target);
  };

  HomeScreen.prototype.onShow = function () {
    var self = this;
    if (!this.lastFocus) this.lastFocus = this.rows.querySelector('.card');
    // Coming back from this game's page with its trailer still playing: keep it going here.
    var kept = PW.Trailer.claimParked(this, this.heroGameId);
    setTimeout(function () {
      if (Screens.current() !== self) return; // another screen opened meanwhile
      if (self.lastFocus && self.el.contains(self.lastFocus)) Nav.focus(self.lastFocus);
      var game = self.app.gameById(self.heroGameId);
      if (game && !kept) self.scheduleHeroTrailer(game);
    }, 0);
  };

  /** The app came back to the foreground: restart the preview of the current hero. */
  HomeScreen.prototype.onResume = function () {
    var game = this.app.gameById(this.heroGameId);
    if (game && PW.Trailer.owner !== this) this.scheduleHeroTrailer(game);
  };

  HomeScreen.prototype.onHide = function () {
    clearTimeout(this.heroTimer);
    clearTimeout(this.trailerTimer);
  };

  HomeScreen.prototype.onTrailerEnded = function () {
    PW.Trailer.stop();
  };

  HomeScreen.prototype.scheduleHero = function (id) {
    var self = this;
    clearTimeout(this.heroTimer);
    this.heroTimer = setTimeout(function () {
      self.setHero(self.app.gameById(id));
    }, HERO_SETTLE_MS);
  };

  HomeScreen.prototype.setHero = function (game) {
    var info = this.el.querySelector('.hero-info');
    if (!game) {
      info.classList.add('hidden');
      this.stopHeroVideo();
      return;
    }
    info.classList.remove('hidden');
    if (this.heroGameId === game.id) return;
    this.heroGameId = game.id;
    this.stopHeroVideo();

    this.el.querySelector('.hero-heading').innerHTML = titleHtml(this.app, game, 'hero-title', 900);
    this.el.querySelector('.hero-kicker').textContent = game.lastActivity
      ? t('game.playedWhen', { when: PW.formatRelative(game.lastActivity) })
      : t(game.installed ? 'game.installed' : 'game.notInstalled');
    this.el.querySelector('.hero-meta').innerHTML = metaParts(game)
      .map(function (part) {
        return '<span>' + esc(part) + '</span>';
      })
      .join('');
    this.el.querySelector('.hero-genres').textContent = (game.genres || []).slice(0, 4).join(' · ');

    var url = this.app.api.imageUrl(game, 'background', 1280) || this.app.api.imageUrl(game, 'cover', 720);
    var layers = this.heroLayers;
    var next = layers[1 - this.heroLayer];
    var current = layers[this.heroLayer];
    var self = this;
    if (url) {
      var image = new Image();
      image.crossOrigin = 'anonymous'; // lets the canvas read it for the tint (the PC sends CORS headers)
      image.onload = function () {
        if (self.heroGameId !== game.id) return;
        var tint = PW.ui.shadeColor(image, url);
        if (tint) self.el.style.setProperty('--shade-rgb', tint);
        next.style.backgroundImage = 'url("' + url + '")';
        next.classList.toggle('blurred', !game.background);
        next.classList.add('visible');
        current.classList.remove('visible');
        self.heroLayer = 1 - self.heroLayer;
      };
      image.src = url;
    } else {
      current.classList.remove('visible');
    }
    this.scheduleHeroTrailer(game);
  };

  /** After the focus rests on a game for a moment, play its trailer muted behind the hero. */
  HomeScreen.prototype.scheduleHeroTrailer = function (game) {
    var self = this;
    clearTimeout(this.trailerTimer);
    var settings = this.app.settings;
    if (!settings.homeTrailers || settings.performance) return;
    if (!game.trailer && !game.microtrailer && !game.steam) return;
    // ask now (a Steam trailer needs a round trip), start once the focus has rested
    var source = this.app.trailerSource(game, true);
    this.trailerTimer = setTimeout(function () {
      source.then(function (url) {
        if (!url || self.heroGameId !== game.id || Screens.current() !== self) return;
        var volume = Number(settings.previewVolume) || 0;
        PW.Trailer.video.volume = volume ? volume / 100 : 1;
        PW.Trailer.attach(self, !volume);
        PW.Trailer.load(game.id, url, !volume);
      });
    }, (Number(settings.previewDelay) || 2.5) * 1000);
  };

  HomeScreen.prototype.stopHeroVideo = function () {
    clearTimeout(this.trailerTimer);
    if (PW.Trailer.owner === this) PW.Trailer.stop();
  };

  HomeScreen.prototype.onBack = function () {
    // Back from the rows jumps to the first row, then to the top bar; from the top bar it leaves the app.
    if (Nav.current && Nav.current.closest('.rows')) {
      var firstRowCard = this.rows.querySelector('.card');
      if (firstRowCard && Nav.current.closest('.row') !== firstRowCard.closest('.row')) {
        Nav.focus(firstRowCard.closest('.track').lastFocused || firstRowCard);
      } else {
        Nav.focus(this.el.querySelector('.topnav .pill'));
      }
      return true;
    }
    return false;
  };

  HomeScreen.prototype.destroy = function () {
    clearTimeout(this.heroTimer);
    clearTimeout(this.trailerTimer);
  };


  PW.HomeScreen = HomeScreen;
})();
