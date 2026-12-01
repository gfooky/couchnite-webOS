/* Search: type with the remote (the TV's on-screen keyboard opens on the field); results
   update as you type. Matches name, genres, store and tags, ignoring case and accents. */
(function () {
  'use strict';
  var PW = window.PW;
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var ui = PW.ui;

  var RESULT_ROWS = 4;

  /** "Pokémon" -> "pokemon", so accents and case never matter. */
  function fold(text) {
    var s = String(text || '').toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return s;
  }

  /** Higher is better; 0 = no match. Name matches beat genre/store/tag matches. */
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

  function SearchScreen(app) {
    this.app = app;
    this.el = el(
      'div',
      'screen search',
      ui.topbarHtml('') +
        '<div class="search-head">' +
        '<label class="search-box">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>' +
        '<input class="field search-field focusable" data-autofocus data-submit="firstResult" type="text" spellcheck="false" autocomplete="off" placeholder="' +
        esc(t('search.placeholder')) +
        '"></label>' +
        '<div class="search-status muted"></div>' +
        '</div>' +
        '<div class="search-results scroll-y" data-scroll-pad="30"><div class="scroll-inner"></div></div>'
    );
    this.input = this.el.querySelector('input');
    this.scroller = this.el.querySelector('.search-results');
    this.results = this.el.querySelector('.search-results .scroll-inner');
    this.status = this.el.querySelector('.search-status');
    var self = this;
    this.input.addEventListener('input', function () {
      clearTimeout(self.timer);
      self.timer = setTimeout(function () {
        self.render();
      }, 200);
    });
    ui.bindActions(this);
    this.render();
  }

  SearchScreen.prototype.actions = ui.withTopbarActions({
    open: function (node) {
      this.app.openDetail(node.getAttribute('data-id'));
    },
    firstResult: function () {
      var first = this.results.querySelector('.card');
      if (first) Nav.focus(first);
    }
  });

  SearchScreen.prototype.render = function () {
    var app = this.app;
    var query = fold(this.input.value.trim());
    var layout = ui.cardLayout(app.settings);
    var max = layout.columns * RESULT_ROWS;
    var list;
    if (!query) {
      // nothing typed yet: recently played, as a starting point
      list = app.games
        .filter(function (g) {
          return g.lastActivity;
        })
        .sort(function (a, b) {
          return a.lastActivity < b.lastActivity ? 1 : -1;
        });
      this.status.textContent = list.length ? t('search.recent') : '';
    } else {
      list = app.games
        .map(function (g) {
          return { game: g, score: score(g, query) };
        })
        .filter(function (r) {
          return r.score > 0;
        })
        .sort(function (a, b) {
          return b.score - a.score || String(a.game.sortName || a.game.name).localeCompare(String(b.game.sortName || b.game.name));
        })
        .map(function (r) {
          return r.game;
        });
      this.status.textContent = list.length
        ? t(list.length > max ? 'search.more' : 'search.results', { n: list.length, max: max })
        : t('search.none', { q: this.input.value.trim() });
    }
    this.results.innerHTML = list
      .slice(0, max)
      .map(function (game) {
        return ui.cardHtml(app, game);
      })
      .join('');
    Nav.resetScroll(this.scroller);
    var images = this.results.querySelectorAll('img[data-src]');
    for (var i = 0; i < images.length; i++) ui.loadImage(images[i]);
  };

  SearchScreen.prototype.refresh = function () {
    this.render();
  };

  SearchScreen.prototype.onShow = function () {
    // back from a game page: keep the focus on that result
    if (this.lastFocus && this.el.contains(this.lastFocus)) return;
    this.lastFocus = this.input;
  };

  SearchScreen.prototype.destroy = function () {
    clearTimeout(this.timer);
  };

  PW.SearchScreen = SearchScreen;
})();
