/* Library screen: grid of every game with status and store filters. */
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

  function LibraryScreen(app, filter, source) {
    this.app = app;
    this.filter = filter || 'all';
    this.source = source || 'all';
    this.el = el(
      'div',
      'screen library',
      topbarHtml('library') +
        '<div class="library-filters">' +
        '<div class="filter-line"><div class="chips status-chips"></div><div class="total muted"></div></div>' +
        '<div class="chips source-chips"></div>' +
        '</div>' +
        '<div class="grid scroll-y" data-scroll-pad="60"><div class="scroll-inner grid-inner"></div></div>'
    );
    this.grid = this.el.querySelector('.grid');
    this.gridInner = this.el.querySelector('.grid-inner');
    bindActions(this);
    this.render();
  }

  LibraryScreen.prototype.actions = {
    home: function () {
      while (Screens.stack.length > 1) Screens.pop();
    },
    library: function () {
      // Already here: jump to the first game.
      var first = this.grid.querySelector('.card');
      if (first) Nav.focus(first);
    },
    refresh: function () {
      this.app.reloadLibrary(true);
    },
    settings: function () {
      Screens.push(new PW.SettingsScreen(this.app));
    },
    open: function (node) {
      this.app.openDetail(node.getAttribute('data-id'));
    },
    filter: function (node) {
      this.filter = node.getAttribute('data-filter');
      this.render();
      Nav.focus(this.el.querySelector('.chip[data-filter="' + this.filter + '"]'));
    },
    source: function (node) {
      this.source = node.getAttribute('data-source');
      this.render();
      var chips = this.el.querySelectorAll('.source-chips .chip');
      for (var i = 0; i < chips.length; i++) {
        if (chips[i].getAttribute('data-source') === this.source) Nav.focus(chips[i]);
      }
    }
  };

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

  LibraryScreen.prototype.render = function () {
    var app = this.app;
    var games = this.app.games;
    var self = this;
    // The two filter rows combine: each row's counts already apply the other row's choice.
    var inSource = games.filter(function (g) {
      return self.source === 'all' || sourceOf(g) === self.source;
    });
    var inStatus = games.filter(function (g) {
      return matchesFilter(g, self.filter);
    });
    this.el.querySelector('.status-chips').innerHTML = FILTERS.map(function (f) {
      var count = inSource.filter(function (g) {
        return matchesFilter(g, f.id);
      }).length;
      return chipHtml('filter', 'filter', f.id, t(f.label), count, f.id === self.filter);
    }).join('');
    var sources = sourcesOf(games);
    if (this.source !== 'all' && !sources.some(function (s) { return s.source === self.source; })) this.source = 'all';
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
    var list = inSource
      .filter(function (g) {
        return matchesFilter(g, self.filter);
      })
      .sort(function (a, b) {
        return String(a.sortName || a.name).localeCompare(String(b.sortName || b.name), lang, { sensitivity: 'base' });
      });
    this.el.querySelector('.total').textContent = t(list.length === 1 ? 'library.count.one' : 'library.count.other', { n: list.length });
    this.gridInner.innerHTML = list.length
      ? list
          .map(function (game) {
            return cardHtml(app, game, 360);
          })
          .join('')
      : '<div class="empty">' + esc(t('library.empty')) + '</div>';
    Nav.resetScroll(this.grid);
    if (this.observer) this.observer.disconnect();
    this.observer = lazyImages(this.gridInner, this.grid);
  };

  LibraryScreen.prototype.refresh = function () {
    var focusedId = Nav.current && Nav.current.getAttribute('data-id');
    this.render();
    if (Screens.current() === this && focusedId) Nav.focusFirst(this.grid.querySelector('[data-id="' + focusedId + '"]'));
  };

  LibraryScreen.prototype.onShow = function () {
    if (!this.lastFocus) this.lastFocus = this.grid.querySelector('.card') || this.el.querySelector('.status-chips .chip.active');
    var target = this.lastFocus;
    setTimeout(function () {
      if (target) Nav.focus(target);
    }, 0);
  };

  LibraryScreen.prototype.destroy = function () {
    if (this.observer) this.observer.disconnect();
  };


  PW.LibraryScreen = LibraryScreen;
})();
