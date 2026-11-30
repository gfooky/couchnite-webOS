/* Screens: connect, pair, home, library, detail, trailer, settings.
   Each screen owns one root element; PW.Screens keeps them in a stack. */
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
      Nav.focusFirst(focusNode);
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

  function cardHtml(app, game, imageWidth) {
    var url = app.api.imageUrl(game, 'cover', imageWidth || 360);
    var poster = url ? '<img alt="" data-src="' + esc(url) + '">' : '<div class="poster-fallback">' + esc(game.name) + '</div>';
    return (
      '<div class="card focusable" data-act="open" data-id="' +
      esc(game.id) +
      '">' +
      '<div class="poster">' +
      poster +
      (game.installed ? '' : '<span class="badge">' + esc(t('game.notInstalled')) + '</span>') +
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
      loadImage(cards[i].querySelector('img[data-src]'));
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

  /* -------------------------------------------------------------- connect */

  function ConnectScreen(app, options) {
    options = options || {};
    this.app = app;
    this.found = {};
    this.el = el(
      'div',
      'screen center connect',
      '<div class="panel">' +
        '<div class="brand big"><span class="brand-mark"></span><span>Playnite webOS</span></div>' +
        '<h1>' +
        esc(t('connect.title')) +
        '</h1>' +
        '<p class="lead">' +
        t('connect.lead') +
        '</p>' +
        '<div class="server-list"></div>' +
        '<div class="scan-status muted"></div>' +
        '<div class="actions"><button class="btn focusable" data-act="scan">' +
        esc(t('connect.search')) +
        '</button></div>' +
        '<div class="manual">' +
        '<label>' +
        esc(t('connect.manualLabel')) +
        '</label>' +
        '<div class="inline"><input class="field focusable" data-submit="connect" type="text" spellcheck="false" placeholder="192.168.0.10">' +
        '<button class="btn focusable" data-act="connect">' +
        esc(t('connect.connect')) +
        '</button></div>' +
        '</div>' +
        '<div class="error-text"></div>' +
        '</div>'
    );
    this.input = this.el.querySelector('input');
    this.list = this.el.querySelector('.server-list');
    this.statusText = this.el.querySelector('.scan-status');
    this.errorText = this.el.querySelector('.error-text');
    if (options.error) this.errorText.textContent = options.error;
    if (options.lastServer) this.addServer(options.lastServer, true);
    bindActions(this);
    var self = this;
    setTimeout(function () {
      self.scan();
    }, 50);
  }

  ConnectScreen.prototype.actions = {
    scan: function () {
      this.scan();
    },
    connect: function () {
      var url = PW.Api.normalizeBaseUrl(this.input.value);
      if (!url) {
        this.errorText.textContent = t('connect.typeIp');
        return;
      }
      this.connect({ url: url, name: null });
    },
    server: function (node) {
      this.connect(this.found[node.getAttribute('data-url')]);
    }
  };

  ConnectScreen.prototype.addServer = function (server, saved) {
    if (this.found[server.url]) return;
    this.found[server.url] = server;
    var button = el(
      'button',
      'server-item focusable',
      '<span class="server-icon"></span><span><b>' +
        esc(server.name || 'PC') +
        '</b><small>' +
        esc(server.url.replace(/^https?:\/\//, '')) +
        (saved ? ' · ' + esc(t('connect.lastUsed')) : '') +
        '</small></span>'
    );
    button.setAttribute('data-act', 'server');
    button.setAttribute('data-url', server.url);
    var first = !this.list.children.length;
    this.list.appendChild(button);
    if (first && (!Nav.current || Nav.current.getAttribute('data-act') === 'scan')) Nav.focus(button);
  };

  ConnectScreen.prototype.scan = function () {
    var self = this;
    if (this.scanning) return;
    this.scanning = true;
    this.statusText.textContent = t('connect.searching');
    var onFound = function (server) {
      self.addServer(server);
    };
    // Outside the TV (browser testing) the PC is this machine.
    var hosts = PW.Platform.isWebOS ? [] : [location.hostname || '127.0.0.1'];
    PW.Api.probeMany(hosts, onFound)
      .then(function () {
        return PW.Platform.getLocalIp().catch(function () {
          return null;
        });
      })
      .then(function (ip) {
        if (!ip) return [];
        var prefix = ip.split('.').slice(0, 3).join('.');
        return PW.Api.scan(prefix, onFound, function (done, total) {
          self.statusText.textContent = t('connect.searchingPrefix', { prefix: prefix, percent: Math.round((done / total) * 100) });
        });
      })
      .then(function () {
        self.statusText.textContent = Object.keys(self.found).length ? t('connect.pick') : t('connect.none');
        self.scanning = false;
      });
  };

  ConnectScreen.prototype.connect = function (server) {
    var self = this;
    var app = this.app;
    this.errorText.textContent = '';
    this.statusText.textContent = t('connect.connecting');
    var saved = PW.store.get('server', null);
    new PW.Api(server.url)
      .info(5000)
      .then(function (info) {
        if (info.app !== 'playnite-webos') throw new Error(t('connect.notPlaynite'));
        server.name = info.name;
        // Same PC (same name) at a new address: reuse the pairing instead of pairing again.
        var token = saved && saved.token && (saved.url === server.url || saved.name === info.name) ? saved.token : null;
        if (!token) return false;
        return new PW.Api(server.url, token).info(5000).then(function (checked) {
          return checked.authenticated ? token : false;
        });
      })
      .then(function (token) {
        if (token) {
          app.useServer({ url: server.url, name: server.name, token: token });
          return app.openHome();
        }
        Screens.push(new PairScreen(app, server));
      })
      .catch(function (error) {
        self.statusText.textContent = '';
        self.errorText.textContent = PW.errorText(error);
      });
  };

  /* ----------------------------------------------------------------- pair */

  function PairScreen(app, server) {
    this.app = app;
    this.server = server;
    this.api = new PW.Api(server.url);
    this.el = el(
      'div',
      'screen center pair',
      '<div class="panel">' +
        '<h1>' +
        esc(t('pair.title', { name: server.name || t('pair.thePc') })) +
        '</h1>' +
        '<p class="lead">' +
        esc(t('pair.lead')) +
        '</p>' +
        '<input class="field code focusable" data-submit="confirm" data-autofocus type="tel" maxlength="4" inputmode="numeric" placeholder="••••">' +
        '<div class="actions">' +
        '<button class="btn primary focusable" data-act="confirm">' +
        esc(t('pair.confirm')) +
        '</button>' +
        '<button class="btn focusable" data-act="retry">' +
        esc(t('pair.newCode')) +
        '</button>' +
        '<button class="btn focusable" data-act="cancel">' +
        esc(t('pair.cancel')) +
        '</button>' +
        '</div>' +
        '<div class="muted status-text"></div>' +
        '<div class="error-text"></div>' +
        '</div>'
    );
    this.input = this.el.querySelector('input');
    this.statusText = this.el.querySelector('.status-text');
    this.errorText = this.el.querySelector('.error-text');
    bindActions(this);
    this.requestCode();
  }

  PairScreen.prototype.requestCode = function () {
    var self = this;
    this.requestId = null;
    this.errorText.textContent = '';
    this.statusText.textContent = t('pair.requesting');
    PW.Platform.getDeviceName()
      .then(function (name) {
        return self.api.pairRequest(name);
      })
      .then(function (result) {
        self.requestId = result.requestId;
        self.statusText.textContent = t('pair.sent');
      })
      .catch(function (error) {
        self.statusText.textContent = '';
        self.errorText.textContent = PW.errorText(error);
      });
  };

  PairScreen.prototype.actions = {
    confirm: function () {
      var self = this;
      var code = this.input.value.replace(/\D/g, '');
      if (code.length !== 4) {
        this.errorText.textContent = t('pair.fourDigits');
        return;
      }
      if (!this.requestId) {
        this.errorText.textContent = t('pair.noCode');
        return;
      }
      this.statusText.textContent = t('pair.pairing');
      this.api
        .pairConfirm(this.requestId, code)
        .then(function (result) {
          self.app.useServer({ url: self.server.url, name: result.name || self.server.name, token: result.token });
          self.app.openHome();
        })
        .catch(function (error) {
          self.statusText.textContent = '';
          self.errorText.textContent = PW.errorText(error);
          self.input.value = '';
          if (error.code === 'pairing_expired' || error.code === 'pairing_locked') self.requestId = null;
        });
    },
    retry: function () {
      this.requestCode();
    },
    cancel: function () {
      Screens.pop();
    }
  };

  /* ----------------------------------------------------------------- home */

  var ROW_LIMIT = 30;
  var HERO_TRAILER_DELAY_MS = 2500;

  var REFRESH_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';
  var SETTINGS_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.14 12.94a7.4 7.4 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7 7 0 0 0-1.62-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.72 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.4 7.4 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .45-.18.49-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"/></svg>';

  /** Top bar shared by Home and Library. `active` is "home" or "library". */
  function topbarHtml(active) {
    function tab(act, label) {
      return '<button class="pill focusable' + (act === active ? ' active' : '') + '" data-act="' + act + '">' + esc(t(label)) + '</button>';
    }
    function iconButton(act, label, icon) {
      return '<button class="icon-btn focusable" data-act="' + act + '" aria-label="' + esc(t(label)) + '">' + icon + '</button>';
    }
    return (
      '<header class="topbar">' +
      '<nav class="topnav">' +
      tab('home', 'home.home') +
      tab('library', 'home.library') +
      '</nav>' +
      '<div class="topbar-actions">' +
      iconButton('refresh', 'home.refresh', REFRESH_ICON) +
      iconButton('settings', 'home.settings', SETTINGS_ICON) +
      '</div>' +
      '</header>'
    );
  }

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

  HomeScreen.prototype.actions = {
    home: function () {
      // Already home: jump back to the first row.
      var first = this.rows.querySelector('.card');
      if (first) Nav.focus(first.closest('.track').lastFocused || first);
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
      Screens.push(new SettingsScreen(this.app));
    }
  };

  HomeScreen.prototype.buildRows = function () {
    var games = this.app.games;
    function newestFirst(field) {
      return function (a, b) {
        var x = a[field] || '';
        var y = b[field] || '';
        return x === y ? 0 : x < y ? 1 : -1;
      };
    }
    var rows = [];
    rows.push({
      key: 'continue',
      items: games
        .filter(function (g) {
          return g.lastActivity;
        })
        .sort(newestFirst('lastActivity'))
    });
    rows.push({
      key: 'favorites',
      filter: 'favorite',
      items: games.filter(function (g) {
        return g.favorite;
      })
    });
    rows.push({
      key: 'installed',
      filter: 'installed',
      items: games.filter(function (g) {
        return g.installed;
      })
    });
    rows.push({ key: 'added', items: games.slice().sort(newestFirst('added')) });

    // One row per library (Steam, Epic, GOG, … and Local): recently played first, then A–Z.
    var lang = PW.i18n.current() === 'pt' ? 'pt-BR' : 'en';
    sourcesOf(games).forEach(function (entry) {
      rows.push({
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
      });
    });

    rows.push({
      key: 'mostPlayed',
      items: games
        .filter(function (g) {
          return g.playtime > 3600;
        })
        .sort(function (a, b) {
          return b.playtime - a.playtime;
        })
    });
    var titles = { continue: 'row.continue', favorites: 'row.favorites', installed: 'row.installed', added: 'row.added', mostPlayed: 'row.mostPlayed' };
    return rows
      .filter(function (row) {
        return row.items.length > 0;
      })
      .map(function (row) {
        if (!row.title) row.title = t(titles[row.key]);
        return row;
      });
  };

  HomeScreen.prototype.render = function () {
    var app = this.app;
    if (!app.games.length) {
      this.rows.innerHTML = '<div class="empty">' + esc(t('home.empty')) + '</div>';
      this.setHero(null);
      return;
    }
    var html = '';
    this.buildRows().forEach(function (row) {
      html +=
        '<section class="row" data-row="' +
        esc(row.key) +
        '"><h2>' +
        (row.source ? sourceBadge(row.source) : '') +
        esc(row.title) +
        ' <span class="count">' +
        row.items.length +
        '</span></h2><div class="track">';
      row.items.slice(0, ROW_LIMIT).forEach(function (game) {
        html += cardHtml(app, game);
      });
      if (row.items.length > ROW_LIMIT && (row.filter || row.source)) {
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
      html += '</div></section>';
    });
    this.rows.innerHTML = '<div class="scroll-inner">' + html + '</div>';
    var self = this;
    var tracks = this.rows.querySelectorAll('.track');
    for (var i = 0; i < tracks.length; i++) preloadTrack(tracks[i], null, 10);
    var cards = this.rows.querySelectorAll('.card[data-id]');
    for (var j = 0; j < cards.length; j++) {
      cards[j].onNavFocus = function () {
        preloadTrack(this.parentNode, this, 9);
        self.scheduleHero(this.getAttribute('data-id'));
      };
    }
    var first = this.rows.querySelector('.card[data-id]');
    if (first && !this.heroGameId) this.setHero(app.gameById(first.getAttribute('data-id')));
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
    }, 180);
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
      image.onload = function () {
        if (self.heroGameId !== game.id) return;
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
    if (!this.app.settings.homeTrailers) return;
    var url = this.app.api.trailerUrl(game, true);
    if (!url) return;
    this.trailerTimer = setTimeout(function () {
      if (self.heroGameId !== game.id || Screens.current() !== self) return;
      PW.Trailer.attach(self, true);
      PW.Trailer.load(game.id, url, true);
    }, HERO_TRAILER_DELAY_MS);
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
      Screens.push(new SettingsScreen(this.app));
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
    var background = app.api.imageUrl(game, 'background', 1920) || app.api.imageUrl(game, 'cover', 900);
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
      titleHtml(app, game, 'detail-title', 1100) +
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
        Screens.push(new TrailerScreen(app, game, { fromStart: !PW.Trailer.isFor(game.id) }));
        return;
      }
      // Already playing in the background: ask. It keeps playing (muted) while the question is up.
      Screens.push(
        new DialogScreen({
          title: t('trailer.resumeTitle'),
          options: [
            { value: 'resume', label: t('trailer.resume', { time: clock(position) }) },
            { value: 'restart', label: t('trailer.restart') }
          ],
          onChoose: function (choice) {
            if (choice) Screens.push(new TrailerScreen(app, game, { fromStart: choice === 'restart' }));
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

  /* -------------------------------------------------------------- trailer */

  var SEEK_SECONDS = 10;

  /** Fullscreen trailer with sound. Takes over the shared video if it's already this game's. */
  function TrailerScreen(app, game, options) {
    options = options || {};
    this.app = app;
    this.game = game;
    this.el = el(
      'div',
      'screen trailer',
      '<div class="trailer-ui">' +
        '<div class="trailer-top">' +
        titleHtml(app, game, 'trailer-title', 700) +
        '</div>' +
        '<div class="trailer-bottom">' +
        '<div class="trailer-state"></div>' +
        '<div class="trailer-bar"><div class="trailer-progress"></div></div>' +
        '<div class="trailer-times"><span class="trailer-now">0:00</span><span class="trailer-hint">' +
        esc(t('trailer.hint')) +
        '</span><span class="trailer-total">0:00</span></div>' +
        '</div></div>'
    );
    this.ui = this.el.querySelector('.trailer-ui');
    var trailer = PW.Trailer;
    var continuing = trailer.isFor(game.id);
    this.trailerMode = 'fullscreen';
    trailer.attach(this, false);
    if (continuing) {
      if (options.fromStart) trailer.video.currentTime = 0;
      trailer.video.muted = false;
      trailer.play();
    } else {
      trailer.load(game.id, app.api.trailerUrl(game, false), false);
    }

    var self = this;
    this.listeners = {
      timeupdate: function () {
        self.updateProgress();
      },
      loadedmetadata: function () {
        self.updateProgress();
      },
      play: function () {
        self.updateState();
        self.showUi();
      },
      pause: function () {
        self.updateState();
        self.showUi(true);
      }
    };
    Object.keys(this.listeners).forEach(function (name) {
      trailer.video.addEventListener(name, self.listeners[name]);
    });
    this.updateProgress();
    this.updateState();
    this.showUi();
  }

  TrailerScreen.prototype.onTrailerEnded = function () {
    PW.Trailer.stop();
    if (Screens.current() === this) Screens.pop();
  };

  TrailerScreen.prototype.onTrailerError = function () {
    PW.Trailer.stop();
    this.app.toast(t('trailer.error'));
    if (Screens.current() === this) Screens.pop();
  };

  TrailerScreen.prototype.updateProgress = function () {
    var video = PW.Trailer.video;
    var duration = video.duration || 0;
    this.el.querySelector('.trailer-progress').style.width = duration ? (video.currentTime / duration) * 100 + '%' : '0';
    this.el.querySelector('.trailer-now').textContent = clock(video.currentTime);
    this.el.querySelector('.trailer-total').textContent = clock(duration);
  };

  TrailerScreen.prototype.updateState = function () {
    this.el.querySelector('.trailer-state').innerHTML = PW.Trailer.video.paused ? ICONS.pause : '';
  };

  /** Controls show on any key and fade out after 3 s while playing. */
  TrailerScreen.prototype.showUi = function (stay) {
    var self = this;
    this.ui.classList.remove('faded');
    clearTimeout(this.uiTimer);
    if (stay) return;
    this.uiTimer = setTimeout(function () {
      if (!PW.Trailer.video.paused) self.ui.classList.add('faded');
    }, 3000);
  };

  TrailerScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    var video = PW.Trailer.video;
    if (keyCode === Keys.ENTER) {
      if (video.paused) PW.Trailer.play();
      else video.pause();
      return true;
    }
    if (keyCode === Keys.LEFT || keyCode === Keys.RIGHT) {
      var delta = keyCode === Keys.LEFT ? -SEEK_SECONDS : SEEK_SECONDS;
      var target = Math.max(0, Math.min((video.duration || 0) - 0.5, video.currentTime + delta));
      if (!isNaN(target)) video.currentTime = target;
      this.updateProgress();
      this.showUi(video.paused);
      return true;
    }
    if (keyCode === Keys.UP || keyCode === Keys.DOWN) {
      this.showUi(video.paused);
      return true;
    }
    return false;
  };

  /** Leaving fullscreen: if still playing, Screens.pop() parks it and the game page takes it back, muted. */
  TrailerScreen.prototype.destroy = function () {
    var video = PW.Trailer.video;
    var listeners = this.listeners;
    clearTimeout(this.uiTimer);
    Object.keys(listeners).forEach(function (name) {
      video.removeEventListener(name, listeners[name]);
    });
  };

  /* --------------------------------------------------------------- dialog */

  /** Small question on top of the current screen. Back cancels (onChoose(null)). */
  function DialogScreen(options) {
    this.overlay = true;
    this.options = options;
    this.el = el(
      'div',
      'screen dialog',
      '<div class="dialog-card"><h2>' +
        esc(options.title) +
        '</h2><div class="dialog-options">' +
        options.options
          .map(function (o, i) {
            return (
              '<button class="btn big focusable"' +
              (i === 0 ? ' data-autofocus="1"' : '') +
              ' data-act="choose" data-value="' +
              esc(o.value) +
              '"><span>' +
              esc(o.label) +
              '</span></button>'
            );
          })
          .join('') +
        '</div></div>'
    );
    bindActions(this);
  }

  DialogScreen.prototype.actions = {
    choose: function (node) {
      this.close(node.getAttribute('data-value'));
    }
  };

  DialogScreen.prototype.close = function (value) {
    if (Screens.current() === this) Screens.pop();
    if (this.options.onChoose) this.options.onChoose(value);
  };

  DialogScreen.prototype.onBack = function () {
    this.close(null);
    return true;
  };

  /* ------------------------------------------------------------- settings */

  function SettingsScreen(app) {
    this.app = app;
    this.el = el('div', 'screen center settings');
    bindActions(this);
    this.render();
  }

  SettingsScreen.prototype.render = function () {
    var app = this.app;
    var s = app.settings;
    function row(act, label, value, hint) {
      return (
        '<button class="setting focusable" data-act="' +
        act +
        '"><span class="setting-label">' +
        esc(label) +
        (hint ? '<small>' + esc(hint) + '</small>' : '') +
        '</span><span class="setting-value">' +
        esc(value) +
        '</span></button>'
      );
    }
    var languageValue = s.language === 'auto' ? t('lang.auto') + ' (' + PW.i18n.nameOf(PW.i18n.current()) + ')' : PW.i18n.nameOf(s.language);
    this.el.innerHTML =
      '<div class="panel wide"><h1>' +
      esc(t('settings.title')) +
      '</h1>' +
      '<div class="settings-list">' +
      row('mode', t('settings.mode'), app.modeLabel(s.mode), t('settings.modeHint')) +
      row('hdmi', t('settings.hdmi'), s.pcInput ? s.pcInput.label : t('settings.hdmiAuto'), t('settings.hdmiHint')) +
      '<div class="setting input-row"><span class="setting-label">' +
      esc(t('settings.moonlight')) +
      '<small>' +
      esc(t('settings.moonlightHint')) +
      '</small></span>' +
      '<input class="field focusable" data-submit="saveMoonlight" type="text" spellcheck="false" value="' +
      esc(s.moonlightAppId) +
      '"></div>' +
      row('homeTrailers', t('settings.homeTrailers'), t(s.homeTrailers ? 'settings.on' : 'settings.off'), t('settings.homeTrailersHint')) +
      row('language', t('settings.language'), languageValue, t('settings.languageHint')) +
      row('testSwitch', t('settings.test'), '›', t('settings.testHint')) +
      row('unpair', t('settings.pc'), app.server ? app.server.name : '—', t('settings.pcHint')) +
      '</div>' +
      '<div class="actions"><button class="btn focusable" data-act="back">' +
      esc(t('settings.back')) +
      '</button></div>' +
      '<div class="muted version">Playnite webOS ' +
      PW.VERSION +
      ' · ' +
      esc(app.server ? app.server.url : '') +
      '</div></div>';
  };

  SettingsScreen.prototype.actions = {
    mode: function () {
      var order = ['hdmi', 'moonlight', 'none'];
      var s = this.app.settings;
      s.mode = order[(order.indexOf(s.mode) + 1) % order.length];
      this.save('mode');
    },
    hdmi: function () {
      var self = this;
      var app = this.app;
      PW.Platform.getInputs()
        .catch(function () {
          return null;
        })
        .then(function (inputs) {
          return app.askPcInput(inputs);
        })
        .then(
          function () {
            self.save('hdmi');
          },
          function () {}
        );
    },
    homeTrailers: function () {
      this.app.settings.homeTrailers = !this.app.settings.homeTrailers;
      this.save('homeTrailers');
    },
    language: function () {
      var order = ['auto'].concat(PW.i18n.languages);
      var s = this.app.settings;
      s.language = order[(order.indexOf(s.language) + 1) % order.length];
      this.app.saveSettings();
      this.app.restartUi('settings');
    },
    saveMoonlight: function () {
      var value = this.el.querySelector('input').value.trim();
      if (value) {
        this.app.settings.moonlightAppId = value;
        this.app.saveSettings();
        this.app.toast(t('settings.moonlightSaved'));
      }
    },
    testSwitch: function () {
      this.app.switchToPc(this.app.settings.mode, null);
    },
    unpair: function () {
      this.app.forgetServer();
    },
    back: function () {
      Screens.pop();
    }
  };

  SettingsScreen.prototype.save = function (act) {
    this.app.saveSettings();
    this.render();
    Nav.focus(this.el.querySelector('[data-act="' + act + '"]'));
  };

  SettingsScreen.prototype.onHide = function () {
    var input = this.el.querySelector('input');
    if (input && input.value.trim() && input.value.trim() !== this.app.settings.moonlightAppId) {
      this.app.settings.moonlightAppId = input.value.trim();
      this.app.saveSettings();
    }
  };

  PW.Screens = Screens;
  PW.ConnectScreen = ConnectScreen;
  PW.PairScreen = PairScreen;
  PW.HomeScreen = HomeScreen;
  PW.LibraryScreen = LibraryScreen;
  PW.DetailScreen = DetailScreen;
  PW.TrailerScreen = TrailerScreen;
  PW.DialogScreen = DialogScreen;
  PW.SettingsScreen = SettingsScreen;
})();
