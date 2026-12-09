/* Shared UI pieces: the screen stack, cards, titles/logos, images, library icons, top bar.
   Each screen lives in its own file in this folder and reads these from PW.ui. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;

  /* ---------------------------------------------------------------- stack */

  var Screens = {
    stack: [],
    root: null,

    init: function (root) {
      this.root = root;
    },

    current: function () {
      return this.stack[this.stack.length - 1] || null;
    },

    /** Overlay screens (dialogs) sit on top of the current one without hiding it. */
    push: function (screen) {
      var previous = this.current();
      if (previous) {
        previous.lastFocus = Nav.current;
        if (!screen.overlay) {
          previous.el.classList.add('hidden');
          if (previous.onHide) previous.onHide();
        }
      }
      this.stack.push(screen);
      this.root.appendChild(screen.el);
      // A new full screen that didn't take the trailer in its constructor ends it.
      if (!screen.overlay && PW.Trailer.owner && PW.Trailer.owner !== screen) PW.Trailer.stop();
      this.activate(screen, null);
    },

    pop: function () {
      if (this.stack.length <= 1) return false;
      var screen = this.stack.pop();
      if (PW.Trailer.owner === screen) PW.Trailer.park();
      if (screen.onHide) screen.onHide();
      if (screen.destroy) screen.destroy();
      this.root.removeChild(screen.el);
      var previous = this.current();
      previous.el.classList.remove('hidden');
      this.activate(previous, previous.lastFocus); // its onShow may take the parked trailer
      if (PW.Trailer.parked) PW.Trailer.stop();
      return true;
    },

    reset: function (screen) {
      PW.Trailer.stop();
      while (this.stack.length) {
        var old = this.stack.pop();
        if (old.onHide) old.onHide();
        if (old.destroy) old.destroy();
        if (old.el.parentNode) old.el.parentNode.removeChild(old.el);
      }
      this.push(screen);
    },

    activate: function (screen, focusNode) {
      Nav.clear();
      Nav.setScope(screen.el);
      if (screen.onShow) screen.onShow();
      // onShow may have redrawn the screen and pointed lastFocus at the new element
      var live = screen.lastFocus && screen.el.contains(screen.lastFocus) ? screen.lastFocus : focusNode;
      Nav.focusFirst(live);
    }
  };

  /** Click delegation: every [data-act] inside a screen calls screen.actions[act](node). */
  function bindActions(screen) {
    screen.el.addEventListener('click', function (event) {
      var node = event.target.closest('[data-act]');
      if (!node || !screen.el.contains(node)) return;
      var handler = screen.actions && screen.actions[node.getAttribute('data-act')];
      if (handler) handler.call(screen, node, event);
    });
  }

  /* ---------------------------------------------------------------- media */

  /** Cover size requested from the PC: 220px cards, a bit more for the focus zoom. */
  var COVER_WIDTH = 264;
  /** Banner cards: background and logo sizes (the PC pre-resizes these too). */
  var BANNER_WIDTH = 480;
  var BANNER_LOGO_WIDTH = 400;

  var ACCENTS = {
    violet: '#8c7bff',
    blue: '#4c8dff',
    teal: '#2ec4b6',
    green: '#5cc86f',
    yellow: '#f2c94c',
    orange: '#fe6c06', // the CouchNite sofa
    red: '#ff5d6c',
    pink: '#ff6fb5'
  };

  var CARD_SIZES = {
    cover: { small: [180, 270], medium: [220, 330], large: [260, 390] },
    banner: { small: [300, 169], medium: [360, 203], large: [420, 236] }
  };

  /** Card size for the settings, plus the library grid geometry derived from it. */
  function cardLayout(settings) {
    var style = CARD_SIZES[settings.cardStyle] ? settings.cardStyle : 'cover';
    var size = CARD_SIZES[style][settings.cardSize] || CARD_SIZES[style].medium;
    var colStep = size[0] + 36;
    return {
      width: size[0],
      height: size[1],
      colStep: colStep,
      rowStep: size[1] + 44 + 40, // poster + title + gap
      columns: Math.max(1, Math.floor((1920 - 96 - 30 + 36) / colStep)) // 96px left margin, at least 30px right
    };
  }

  /** Shown over the cover while the card has focus: time played and store. */
  function cardInfoHtml(game) {
    var parts = [];
    var played = PW.formatPlaytime(game.playtime);
    parts.push(played ? t('game.played', { time: played }) : t('detail.neverPlayed'));
    if (game.source) parts.push(game.source);
    return '<div class="card-info">' + esc(parts.join(' · ')) + '</div>';
  }

  var colorCache = {};

  /**
   * Average color of an image (sampled tiny on a canvas), darkened to sit behind text.
   * Returns "r, g, b" for CSS rgba(var(--shade-rgb), a), or null if the image can't be read.
   */
  function shadeColor(image, url) {
    if (url && colorCache[url]) return colorCache[url];
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 24;
      canvas.height = 14;
      var ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, 24, 14);
      var data = ctx.getImageData(0, 0, 24, 14).data;
      var r = 0;
      var g = 0;
      var b = 0;
      var weight = 0;
      for (var i = 0; i < data.length; i += 4) {
        // favour colourful pixels over greys, so the tint has some character
        var max = Math.max(data[i], data[i + 1], data[i + 2]);
        var min = Math.min(data[i], data[i + 1], data[i + 2]);
        var w = 1 + (max - min) / 32;
        r += data[i] * w;
        g += data[i + 1] * w;
        b += data[i + 2] * w;
        weight += w;
      }
      // mix with the app background (12, 14, 19) so text stays readable
      var mix = function (value, base) {
        return Math.round((value / weight) * 0.32 + base * 0.68);
      };
      var result = mix(r, 12) + ', ' + mix(g, 14) + ', ' + mix(b, 19);
      if (url) colorCache[url] = result;
      return result;
    } catch (e) {
      return null; // canvas tainted or not supported
    }
  }

  function cardHtml(app, game, imageWidth) {
    var poster;
    if (app.settings.cardStyle === 'banner') {
      // landscape: the game's background with its logo on top
      var art = app.api.imageUrl(game, 'background', BANNER_WIDTH) || app.api.imageUrl(game, 'cover', BANNER_WIDTH);
      var logo = app.api.imageUrl(game, 'logo', BANNER_LOGO_WIDTH);
      poster =
        (art ? '<img alt="" data-src="' + esc(art) + '">' : '') +
        (logo
          ? '<img class="banner-logo" alt="" data-src="' + esc(logo) + '">'
          : '<div class="poster-fallback banner-name">' + esc(game.name) + '</div>');
    } else {
      var url = app.api.imageUrl(game, 'cover', imageWidth || COVER_WIDTH);
      poster = url ? '<img alt="" data-src="' + esc(url) + '">' : '<div class="poster-fallback">' + esc(game.name) + '</div>';
    }
    return (
      '<div class="card focusable" data-act="open" data-id="' +
      esc(game.id) +
      '">' +
      '<div class="poster">' +
      poster +
      (game.installed ? '' : '<span class="badge">' + esc(t('game.notInstalled')) + '</span>') +
      cardInfoHtml(game) +
      '</div>' +
      '<div class="card-title">' +
      esc(game.name) +
      '</div></div>'
    );
  }

  /* Button icons as SVG: TV fonts lack many symbol characters (e.g. the install arrow). */
  var ICONS = {
    play: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.4-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>',
    install: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3zM4 18h16v2H4v-2z"/></svg>',
    trailer: '<svg class="btn-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v10h16V7H4zm6 2.5 5 2.5-5 2.5v-5z"/></svg>',
    pause: '<svg class="state-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>'
  };

  // small inline icons (TV fonts lack these symbols)
  PW.ICON_CLOCK =
    '<svg class="inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/></svg>';
  PW.ICON_TROPHY =
    '<svg class="inline-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1a5 5 0 0 0 4.4 4.96A5 5 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5 5 0 0 0 3.6-2.94A5 5 0 0 0 21 8V7a2 2 0 0 0-2-2zM5 8V7h2v3.82A3 3 0 0 1 5 8zm14 0a3 3 0 0 1-2 2.82V7h2v1z"/></svg>';

  /** Title as the game's logo when Extra Metadata Loader has one. While the logo loads its
      space stays empty (no flash of the name); the name only shows if there is no logo or
      it fails to load. */
  function titleHtml(app, game, className, logoWidth) {
    var logo = app.api.imageUrl(game, 'logo', logoWidth);
    var text = '<h1 class="' + className + '">' + esc(game.name) + '</h1>';
    if (!logo) return text;
    return (
      '<div class="title-logo ' +
      className +
      '-logo"><img alt="' +
      esc(game.name) +
      '" src="' +
      esc(logo) +
      '" onload="this.parentNode.classList.add(\'ready\')" onerror="this.parentNode.classList.add(\'failed\')"></div>' +
      text.replace('<h1 class="', '<h1 class="logo-fallback ')
    );
  }

  function loadImage(img) {
    if (!img || !img.hasAttribute('data-src')) return;
    img.onerror = function () {
      if (img.classList.contains('banner-logo')) {
        img.outerHTML = '<div class="poster-fallback banner-name">' + esc(img.closest('.card').querySelector('.card-title').textContent) + '</div>';
        return;
      }
      var poster = img.parentNode;
      var card = img.closest('.card');
      if (poster && card) {
        poster.innerHTML = '<div class="poster-fallback">' + esc(card.querySelector('.card-title').textContent) + '</div>';
      }
    };
    img.onload = function () {
      img.classList.add('loaded');
    };
    img.src = img.getAttribute('data-src');
    img.removeAttribute('data-src');
  }

  /** Home rows: load the first cards now, and the next ones ahead of the focus. */
  function preloadTrack(track, fromCard, count) {
    var cards = track.children;
    var start = fromCard ? Array.prototype.indexOf.call(cards, fromCard) : 0;
    for (var i = Math.max(0, start); i < cards.length && i < start + count; i++) {
      var images = cards[i].querySelectorAll('img[data-src]');
      for (var j = 0; j < images.length; j++) loadImage(images[j]);
    }
  }

  /** Library grid: loads <img data-src> when it nears the visible area of `root`. */
  function lazyImages(container, root) {
    var images = container.querySelectorAll('img[data-src]');
    if (typeof IntersectionObserver === 'undefined') {
      for (var i = 0; i < images.length; i++) loadImage(images[i]);
      return null;
    }
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            observer.unobserve(entry.target);
            loadImage(entry.target);
          }
        });
      },
      { root: root || null, rootMargin: '600px 900px' }
    );
    for (var j = 0; j < images.length; j++) observer.observe(images[j]);
    return observer;
  }

  function clock(seconds) {
    seconds = Math.max(0, Math.floor(seconds || 0));
    var s = seconds % 60;
    return Math.floor(seconds / 60) + ':' + (s < 10 ? '0' : '') + s;
  }

  /** Library ("source") of a game; games without one are "Local". */
  var LOCAL_SOURCE = '__local';
  function sourceOf(game) {
    return game.source || LOCAL_SOURCE;
  }
  function sourceLabel(source) {
    return source === LOCAL_SOURCE ? t('source.local') : source;
  }
  var LOCAL_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6v2h3v2H7v-2h3v-2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v9h16V6H4z"/></svg>';

  var STORE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 6V5a5 5 0 0 1 10 0v1h3a1 1 0 0 1 1 1l-1 13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2L3 7a1 1 0 0 1 1-1h3zm2 0h6V5a3 3 0 0 0-6 0v1z"/></svg>';

  /** Monochrome icon of a library (Simple Icons), a PC for Local, a shopping bag for others. */
  function sourceBadge(source) {
    var icon = source === LOCAL_SOURCE ? LOCAL_ICON : PW.sourceIcon(source) || STORE_ICON;
    return '<span class="source-icon">' + icon + '</span>';
  }

  /** [{source, count}] sorted by number of games. */
  function sourcesOf(games) {
    var counts = {};
    games.forEach(function (g) {
      var s = sourceOf(g);
      counts[s] = (counts[s] || 0) + 1;
    });
    return Object.keys(counts)
      .map(function (s) {
        return { source: s, count: counts[s] };
      })
      .sort(function (a, b) {
        return b.count - a.count || sourceLabel(a.source).localeCompare(sourceLabel(b.source));
      });
  }

  function metaParts(game) {
    var parts = [];
    if (game.platforms && game.platforms.length) parts.push(game.platforms[0]);
    if (game.source) parts.push(game.source);
    if (game.releaseYear) parts.push(String(game.releaseYear));
    var playtime = PW.formatPlaytime(game.playtime);
    if (playtime) parts.push(t('game.played', { time: playtime }));
    return parts;
  }


  var REFRESH_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';
  var SETTINGS_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.14 12.94a7.4 7.4 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.72 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.4 7.4 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .45-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/></svg>';

  var SEARCH_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 3a7 7 0 0 1 5.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1 1 10 3zm0 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>';

  /** Top bar shared by the main screens. `active` is "home", "library" or nothing. */
  function topbarHtml(active) {
    function tab(act, label) {
      return '<button class="pill focusable' + (act === active ? ' active' : '') + '" data-act="' + act + '">' + esc(t(label)) + '</button>';
    }
    function iconButton(act, label, icon, badge) {
      // round icon; the name slides out while it has the focus; badge: a dot (new version)
      return (
        '<button class="icon-btn focusable' +
        (badge ? ' has-update' : '') +
        '" data-act="' +
        act +
        '" aria-label="' +
        esc(t(label)) +
        '">' +
        icon +
        '<span class="icon-label">' +
        esc(t(label)) +
        '</span></button>'
      );
    }
    return (
      '<header class="topbar">' +
      // settings and search first, on the left, then Home, Library and Favorites
      '<div class="topbar-start">' +
      iconButton('settings', 'home.settings', SETTINGS_ICON, PW.App && PW.App.updateBadgeOn()) +
      iconButton('search', 'home.search', SEARCH_ICON) +
      '</div>' +
      '<nav class="topnav">' +
      tab('home', 'home.home') +
      tab('library', 'home.library') +
      tab('favorites', 'library.favorites') +
      '</nav>' +
      '<div class="now-playing">' +
      PW.App.nowPlayingHtml() +
      '</div>' +
      '<div class="topbar-actions">' +
      '<div class="clock">' +
      esc(PW.App.clockText()) +
      '</div>' +
      '</div>' +
      '</header>'
    );
  }


  /** Adds the top bar's buttons to a screen's actions; a screen can override any of them. */
  function withTopbarActions(actions) {
    var shared = {
      home: function () {
        while (Screens.stack.length > 1) Screens.pop();
      },
      library: function () {
        this.app.openLibrary('all', 'all');
      },
      favorites: function () {
        this.app.openLibrary('favorite', 'all');
      },
      search: function () {
        this.app.openSearch();
      },
      refresh: function () {
        this.app.reloadLibrary(true);
      },
      settings: function () {
        Screens.push(new PW.SettingsScreen(this.app));
      },
      nowPlaying: function () {
        this.app.goToRunningGame();
      }
    };
    Object.keys(shared).forEach(function (name) {
      if (!actions[name]) actions[name] = shared[name];
    });
    return actions;
  }

  PW.Screens = Screens;
  PW.ui = {
    withTopbarActions: withTopbarActions,
    bindActions: bindActions,
    cardHtml: cardHtml,
    cardLayout: cardLayout,
    ACCENTS: ACCENTS,
    shadeColor: shadeColor,
    ICONS: ICONS,
    titleHtml: titleHtml,
    loadImage: loadImage,
    preloadTrack: preloadTrack,
    lazyImages: lazyImages,
    clock: clock,
    LOCAL_SOURCE: LOCAL_SOURCE,
    sourceOf: sourceOf,
    sourceLabel: sourceLabel,
    sourceBadge: sourceBadge,
    sourcesOf: sourcesOf,
    metaParts: metaParts,
    topbarHtml: topbarHtml
  };
})();
