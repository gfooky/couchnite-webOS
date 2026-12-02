/* Connect and pair screens: find the PC on the network and pair with a code. */
(function () {
  'use strict';
  var PW = window.PW;
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var RESCAN_MS = 20000; // search again while the connect screen is up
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

  /* -------------------------------------------------------------- connect */

  function ConnectScreen(app, options) {
    options = options || {};
    this.app = app;
    this.found = {};
    this.el = el(
      'div',
      'screen center connect',
      '<div class="panel">' +
        '<div class="brand big"><img class="brand-logo" src="img/logo.png" alt=""><span>CouchNite</span></div>' +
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
    var saved = PW.store.get('server', null);
    var onFound = function (server) {
      self.addServer(server);
      // The PC this TV is paired with (same name, maybe a new address): go straight in.
      if (saved && saved.token && server.name === saved.name && !self.autoConnecting && Screens.current() === self) {
        self.autoConnecting = true;
        self.connect(server);
      }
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
        // Keep looking while this screen is up: the PC may still be starting (Windows, Playnite).
        clearTimeout(self.rescanTimer);
        self.rescanTimer = setTimeout(function () {
          if (Screens.current() === self && !self.autoConnecting) self.scan();
        }, RESCAN_MS);
      });
  };

  ConnectScreen.prototype.destroy = function () {
    clearTimeout(this.rescanTimer);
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
        self.autoConnecting = false;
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


  PW.ConnectScreen = ConnectScreen;
  PW.PairScreen = PairScreen;
})();
