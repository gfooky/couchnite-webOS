/* Library screen: grid of every game, with search (type with the remote; the TV keyboard opens on
   the field) and status, platform, genre and store filters, all combined. */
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

  /* -------------------------------------------------------------- library */

  var FILTERS = [
    { id: 'all', label: 'library.all' },
    { id: 'installed', label: 'library.installed' },
    { id: 'favorite', label: 'library.favorites' },
    { id: 'notInstalled', label: 'library.notInstalled' }
  ];

  function matchesFilter(game, filter) {
    if (filter === 'installed') return game.installed;
    if (filter === 'favorite') return game.favorite;
    if (filter === 'notInstalled') return !game.installed;
    return true;
  }

  /* Platform and genre: picked from a list (there can be dozens). null = any. */
  var PICKS = {
    platform: { field: 'platforms', label: 'library.platform', any: 'library.allPlatforms' },
    genre: { field: 'genres', label: 'library.genre', any: 'library.allGenres' }
  };

  var CHEVRON =
    '<svg class="chip-chevron" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>';

  function hasValue(game, field, value) {
    var list = game[field];
    return !!list && list.indexOf(value) >= 0;
  }

  /** Every value of a field across the games, with how many games have it, by name. */
  function valuesOf(games, field, lang) {
    var counts = {};
    games.forEach(function (g) {
      (g[field] || []).forEach(function (v) {
        if (v) counts[v] = (counts[v] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .sort(function (a, b) {
        return a.localeCompare(b, lang, { sensitivity: 'base' });
      })
      .map(function (v) {
        return { value: v, count: counts[v] };
      });
  }

  var SEARCH_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>';

  /** "Pokémon" -> "pokemon", so accents and case never matter. */
  function fold(text) {
    var s = String(text || '').toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s;
  }

  /** Higher is better; 0 = no match. Name matches beat genre/store/platform/tag matches. */
  function score(game, query) {
    var name = fold(game.name);
    if (name.indexOf(query) === 0) return 100;
    if (name.indexOf(' ' + query) >= 0) return 80;
    if (name.indexOf(query) >= 0) return 60;
    var others = [game.source].concat(game.genres || [], game.tags || [], game.platforms || []);
    for (var i = 0; i < others.length; i++) {
      if (fold(others[i]).indexOf(query) >= 0) return 20;
    }
    return 0;
  }

  function LibraryScreen(app, filter, source) {
    this.app = app;
    this.filter = filter || 'all';
    this.source = source || 'all';
    this.picked = { platform: null, genre: null };
    this.el = el(
      'div',
      'screen library',
      topbarHtml(this.filter === 'favorite' ? 'favorites' : 'library') +
        '<div class="library-filters">' +
        '<div class="filter-line">' +
        '<label class="lib-search">' +
        SEARCH_ICON +
        '<input class="field search-field focusable" data-submit="firstResult" type="text" spellcheck="false" autocomplete="off" placeholder="' +
        esc(t('search.placeholder')) +
        '"></label>' +
        '<div class="chips status-chips"></div><div class="chips pick-chips"></div></div>' +
        '<div class="filter-line source-line"><div class="chips source-chips"></div><div class="total muted"></div></div>' +
        '</div>' +
        '<div class="grid scroll-y" data-scroll-pad="60"><div class="scroll-inner grid-inner"></div></div>'
    );
    this.grid = this.el.querySelector('.grid');
    this.gridInner = this.el.querySelector('.grid-inner');
    this.input = this.el.querySelector('.search-field');
    this.query = '';
    this.scores = {};
    var self = this;
    this.input.addEventListener('input', function () {
      clearTimeout(self.typingTimer);
      self.typingTimer = setTimeout(function () {
        self.setQuery(self.input.value);
      }, 200);
    });
    bindActions(this);
    this.render();
  }

  LibraryScreen.prototype.actions = ui.withTopbarActions({
    home: function () {
      while (Screens.stack.length > 1) Screens.pop();
    },
    library: function (node) {
      // Already on the whole library: jump to the first game.
      if (this.filter !== 'favorite') return this.focusIndex(0);
      this.setFilter('all');
      Nav.focus(node);
    },
    favorites: function (node) {
      if (this.filter === 'favorite') return this.focusIndex(0);
      this.setFilter('favorite');
      Nav.focus(node);
    },
    refresh: function () {
      this.app.reloadLibrary(true);
    },
    settings: function () {
      Screens.push(new PW.SettingsScreen(this.app));
    },
    nowPlaying: function () {
      this.app.goToRunningGame();
    },
    open: function (node) {
      this.app.openDetail(node.getAttribute('data-id'));
    },
    search: function () {
      this.focusSearch();
    },
    firstResult: function () {
      this.focusIndex(0);
    },
    filter: function (node) {
      this.filter = node.getAttribute('data-filter');
      this.render();
      Nav.focus(this.el.querySelector('.chip[data-filter="' + this.filter + '"]'));
    },
    pick: function (node) {
      var self = this;
      var kind = node.getAttribute('data-pick');
      var def = PICKS[kind];
      var lang = PW.i18n.current() === 'pt' ? 'pt-BR' : 'en';
      // counts follow every other filter, so a choice never leads to an empty grid
      var others = this.app.games.filter(function (g) {
        return self.passes(g, kind);
      });
      var current = this.picked[kind];
      var options = [{ value: '', label: t(def.any) + ' · ' + others.length, current: !current }].concat(
        valuesOf(others, def.field, lang).map(function (v) {
          return { value: v.value, label: v.value + ' · ' + v.count, current: v.value === current };
        })
      );
      Screens.push(
        new PW.DialogScreen({
          title: t(def.label),
          options: options,
          onChoose: function (value) {
            if (value === null) return; // Back: nothing changes
            self.picked[kind] = value || null;
            self.render();
            Nav.focus(self.el.querySelector('.chip[data-pick="' + kind + '"]'));
          }
        })
      );
    },
    source: function (node) {
      this.source = node.getAttribute('data-source');
      this.render();
      var chips = this.el.querySelectorAll('.source-chips .chip');
      for (var i = 0; i < chips.length; i++) {
        if (chips[i].getAttribute('data-source') === this.source) Nav.focus(chips[i]);
      }
    }
  });

  function chipHtml(act, attr, value, label, count, active, badge) {
    return (
      '<button class="chip focusable' +
      (active ? ' active' : '') +
      '" data-act="' +
      act +
      '" data-' +
      attr +
      '="' +
      esc(value) +
      '">' +
      (badge || '') +
      esc(label) +
      ' <span>' +
      count +
      '</span></button>'
    );
  }

  /** Whether a game passes every filter, except the one named by skip ('status', 'source', 'platform', 'genre'). */
  LibraryScreen.prototype.passes = function (game, skip) {
    if (this.query && !this.scores[game.id]) return false;
    if (skip !== 'status' && !matchesFilter(game, this.filter)) return false;
    if (skip !== 'source' && this.source !== 'all' && sourceOf(game) !== this.source) return false;
    for (var kind in PICKS) {
      if (skip !== kind && this.picked[kind] && !hasValue(game, PICKS[kind].field, this.picked[kind])) return false;
    }
    return true;
  };

  /** Narrows the grid to games matching the text (empty = no search). */
  LibraryScreen.prototype.setQuery = function (text) {
    var query = fold(String(text || '').trim());
    if (query === this.query) return;
    this.query = query;
    var scores = {};
    if (query) {
      this.app.games.forEach(function (g) {
        var s = score(g, query);
        if (s) scores[g.id] = s;
      });
    }
    this.scores = scores;
    this.render();
  };

  /** Puts the focus on the search field (the TV keyboard opens). */
  LibraryScreen.prototype.focusSearch = function () {
    Nav.focus(this.input);
  };

  /* Back: from the results of a search, to the field; on the field, clears the text; then leaves. */
  LibraryScreen.prototype.onBack = function () {
    if (!this.query) return false;
    if (Nav.current !== this.input) {
      this.focusSearch();
      return true;
    }
    this.input.value = '';
    this.setQuery('');
    return true;
  };

  /** Changes the status filter (the Library and Favorites tabs use it too). */
  LibraryScreen.prototype.setFilter = function (filter, source) {
    this.filter = filter;
    if (source) this.source = source;
    this.render();
  };

  LibraryScreen.prototype.render = function () {
    var app = this.app;
    // the top bar tab follows the filter: Favorites while it shows only favorites
    var tabs = this.el.querySelectorAll('.topnav .pill');
    for (var k = 0; k < tabs.length; k++) {
      var act = tabs[k].getAttribute('data-act');
      tabs[k].classList.toggle('active', act === (this.filter === 'favorite' ? 'favorites' : 'library'));
    }
    var games = this.app.games;
    var self = this;
    // a picked platform/genre that no game has any more (library changed) is dropped
    Object.keys(PICKS).forEach(function (kind) {
      var value = self.picked[kind];
      if (value && !games.some(function (g) { return hasValue(g, PICKS[kind].field, value); })) self.picked[kind] = null;
    });
    // All filters combine: each row's counts already apply the other rows' choices.
    var inSource = games.filter(function (g) {
      return self.passes(g, 'status');
    });
    var inStatus = games.filter(function (g) {
      return self.passes(g, 'source');
    });
    this.el.querySelector('.pick-chips').innerHTML = Object.keys(PICKS)
      .map(function (kind) {
        var value = self.picked[kind];
        return (
          '<button class="chip pick-chip focusable' +
          (value ? ' active' : '') +
          '" data-act="pick" data-pick="' +
          kind +
          '">' +
          esc(value || t(PICKS[kind].label)) +
          CHEVRON +
          '</button>'
        );
      })
      .join('');
    this.el.querySelector('.status-chips').innerHTML = FILTERS.map(function (f) {
      var count = inSource.filter(function (g) {
        return matchesFilter(g, f.id);
      }).length;
      return chipHtml('filter', 'filter', f.id, t(f.label), count, f.id === self.filter);
    }).join('');
    var sources = sourcesOf(games);
    if (this.source !== 'all' && !sources.some(function (s) { return s.source === self.source; })) this.source = 'all';
    // libraries left without games under the other filters still show (count 0), so the row stays put
    this.el.querySelector('.source-chips').innerHTML =
      chipHtml('source', 'source', 'all', t('library.allSources'), inStatus.length, this.source === 'all') +
      sources
        .map(function (s) {
          var count = inStatus.filter(function (g) {
            return sourceOf(g) === s.source;
          }).length;
          return chipHtml('source', 'source', s.source, sourceLabel(s.source), count, s.source === self.source, sourceBadge(s.source));
        })
        .join('');
    var lang = PW.i18n.current() === 'pt' ? 'pt-BR' : 'en';
    var list = games
      .filter(function (g) {
        return self.passes(g);
      })
      .sort(function (a, b) {
        // while searching, the best matches come first
        if (self.query && self.scores[a.id] !== self.scores[b.id]) return self.scores[b.id] - self.scores[a.id];
        var by = app.settings.librarySort;
        if (by === 'lastActivity' || by === 'added') {
          var x = a[by] || '';
          var y = b[by] || '';
          if (x !== y) return x < y ? 1 : -1;
        } else if (by === 'playtime' && a.playtime !== b.playtime) {
          return b.playtime - a.playtime;
        }
        return String(a.sortName || a.name).localeCompare(String(b.sortName || b.name), lang, { sensitivity: 'base' });
      });
    this.el.querySelector('.total').textContent = t(list.length === 1 ? 'library.count.one' : 'library.count.other', { n: list.length });
    var layout = PW.ui.cardLayout(app.settings);
    COLUMNS = layout.columns;
    COL_STEP = layout.colStep;
    ROW_STEP = layout.rowStep;
    this.list = list;
    this.built = {};
    this.lastIndex = 0;
    var emptyText = this.query ? t('search.none', { q: this.input.value.trim() }) : t('library.empty');
    this.gridInner.innerHTML = list.length ? '' : '<div class="empty">' + esc(emptyText) + '</div>';
    this.gridInner.style.height = list.length ? GRID_TOP + Math.ceil(list.length / COLUMNS) * ROW_STEP + GRID_BOTTOM + 'px' : '';
    Nav.resetScroll(this.grid);
    this.renderWindow(0);
  };

  /* The grid only builds the cards around the focus (a few rows up and down); the rest are
     empty space with the right height, so the TV never holds hundreds of cards and images. */
  // Columns and steps come from the card size in Settings (PW.ui.cardLayout).
  var COLUMNS = 7;
  var COL_STEP = 256;
  var ROW_STEP = 414;
  var GRID_TOP = 24;
  var GRID_LEFT = 96;
  var GRID_BOTTOM = 120;
  var ROWS_AROUND = 3;

  LibraryScreen.prototype.renderWindow = function (centerIndex) {
    if (!this.list || !this.list.length) return;
    var app = this.app;
    var centerRow = Math.floor(centerIndex / COLUMNS);
    var first = Math.max(0, (centerRow - ROWS_AROUND) * COLUMNS);
    var last = Math.min(this.list.length - 1, (centerRow + ROWS_AROUND + 2) * COLUMNS - 1);
    var built = this.built;
    Object.keys(built).forEach(function (key) {
      var index = Number(key);
      if (index < first || index > last) {
        if (built[key] !== Nav.current) {
          built[key].parentNode.removeChild(built[key]);
          delete built[key];
        }
      }
    });
    var holder = document.createElement('div');
    for (var i = first; i <= last; i++) {
      if (built[i]) continue;
      holder.innerHTML = cardHtml(app, this.list[i]);
      var card = holder.firstChild;
      card.setAttribute('data-index', i);
      card.style.top = GRID_TOP + Math.floor(i / COLUMNS) * ROW_STEP + 'px';
      card.style.left = GRID_LEFT + (i % COLUMNS) * COL_STEP + 'px';
      this.gridInner.appendChild(card);
      var images = card.querySelectorAll('img[data-src]');
      for (var k = 0; k < images.length; k++) loadImage(images[k]);
      built[i] = card;
    }
  };

  LibraryScreen.prototype.focusIndex = function (index) {
    if (!this.list || !this.list.length) return false;
    index = Math.max(0, Math.min(this.list.length - 1, index));
    this.renderWindow(index);
    this.lastIndex = index;
    Nav.focus(this.built[index]);
    return true;
  };

  /** Arrow keys inside the grid move by list position (cards may not be built yet). */
  LibraryScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    var node = Nav.current;
    if (!node) return false;
    if (keyCode === Keys.DOWN && node.closest('.source-chips')) return this.focusIndex(this.lastIndex || 0);
    if (!node.hasAttribute('data-index')) return false;
    var index = Number(node.getAttribute('data-index'));
    var count = this.list.length;
    var column = index % COLUMNS;
    if (keyCode === Keys.LEFT) return column > 0 ? this.focusIndex(index - 1) : true;
    if (keyCode === Keys.RIGHT) return column < COLUMNS - 1 && index + 1 < count ? this.focusIndex(index + 1) : true;
    if (keyCode === Keys.DOWN) {
      if (index + COLUMNS < count) return this.focusIndex(index + COLUMNS);
      var lastRow = Math.floor((count - 1) / COLUMNS);
      return Math.floor(index / COLUMNS) < lastRow ? this.focusIndex(count - 1) : true;
    }
    if (keyCode === Keys.UP) {
      if (index - COLUMNS >= 0) return this.focusIndex(index - COLUMNS);
      this.lastIndex = index;
      var chip = this.el.querySelector('.source-chips .chip.active');
      if (chip) Nav.focus(chip);
      return true;
    }
    return false;
  };

  LibraryScreen.prototype.refresh = function () {
    // the library changed: score the games again
    if (this.query) {
      var query = this.query;
      this.query = '';
      this.setQuery(query);
    }
    var focusedId = Nav.current && Nav.current.getAttribute('data-id');
    var inGrid = Nav.current && Nav.current.hasAttribute('data-index');
    this.render();
    if (Screens.current() !== this || !inGrid) return;
    var index = 0;
    for (var i = 0; i < this.list.length; i++) {
      if (this.list[i].id === focusedId) index = i;
    }
    this.focusIndex(index);
  };

  LibraryScreen.prototype.onShow = function () {
    var self = this;
    var target = this.lastFocus;
    var toSearch = this.searchOnShow;
    this.searchOnShow = false;
    setTimeout(function () {
      if (Screens.current() !== self) return; // another screen opened meanwhile
      if (toSearch) self.focusSearch();
      else if (target && self.el.contains(target)) Nav.focus(target);
      else if (!self.focusIndex(self.lastIndex || 0)) Nav.focusFirst(self.el.querySelector('.status-chips .chip.active'));
    }, 0);
  };

  LibraryScreen.prototype.destroy = function () {
    clearTimeout(this.typingTimer);
  };

  PW.LibraryScreen = LibraryScreen;
})();
