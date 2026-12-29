/* Settings: categories on the left, their options on the right.
   - "choice" options open a list of their values (current one marked); nothing changes until
     a value is picked, and Back cancels. Some show a preview of each value (card size, style).
   - "multi" options open a list of check boxes.
   - Options that only matter when another one is on sit indented under it, and only show then.
   - "toggle" options flip on OK.
   - other rows run an action (pick the PC input, edit home rows, parental control…). */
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

  /** type, values, how to show a value, and what to do after a change ('rebuild' = redraw all screens). */
  var OPTIONS = {
    mode: {
      type: 'choice',
      values: ['hdmi', 'moonlight', 'none'],
      show: function (v, app) {
        return app.modeLabel(v);
      }
    },
    waitForGame: {
      type: 'choice',
      values: [0, 20, 45, 90],
      show: function (v) {
        return v > 0 ? t('settings.seconds', { n: v }) : t('settings.waitOff');
      }
    },
    accent: {
      type: 'choice',
      values: Object.keys(ui.ACCENTS),
      show: function (v) {
        return t('accent.' + v);
      },
      swatch: function (v) {
        return ui.ACCENTS[v];
      }
    },
    cardSize: {
      type: 'choice',
      values: ['small', 'medium', 'large'],
      show: function (v) {
        return t('cardSize.' + v);
      },
      preview: function (v, app) {
        return cardPreview(app, app.settings.cardStyle, v);
      },
      after: 'rebuild'
    },
    cardStyle: {
      type: 'choice',
      values: ['cover', 'banner'],
      show: function (v) {
        return t('cardStyle.' + v);
      },
      preview: function (v, app) {
        return cardPreview(app, v, app.settings.cardSize);
      },
      after: 'rebuild'
    },
    language: {
      type: 'choice',
      values: ['auto'].concat(PW.i18n.languages),
      show: function (v) {
        return v === 'auto' ? t('lang.auto') + ' (' + PW.i18n.nameOf(PW.i18n.current()) + ')' : PW.i18n.nameOf(v);
      },
      after: 'rebuild'
    },
    clock: {
      type: 'choice',
      values: ['24h', '12h', 'off'],
      show: function (v, app) {
        return v === 'off' ? t('settings.off') : v + '  ·  ' + app.clockText(v);
      },
      after: function (app) {
        app.startClock();
      }
    },
    screensaver: {
      type: 'choice',
      values: [0, 3, 5, 10, 20],
      show: function (v) {
        return v > 0 ? t('settings.minutes', { n: v }) : t('settings.off');
      },
      after: function () {
        PW.Screensaver.poke();
        PW.Screensaver.syncHold();
      }
    },
    holdTvScreensaver: {
      type: 'toggle',
      after: function () {
        PW.Screensaver.syncHold();
      }
    },
    screensaverSource: {
      type: 'multi', // a list of values; empty = 'all'
      values: ['all', 'favorites', 'installed', 'recent'],
      show: function (v) {
        if (Array.isArray(v)) {
          if (!v.length) return t('screensaverSource.all');
          // a long list would wrap the row: the first group and how many more
          return t('screensaverSource.' + v[0]) + (v.length > 1 ? ' +' + (v.length - 1) : '');
        }
        return t('screensaverSource.' + v);
      }
    },
    previewDelay: {
      type: 'choice',
      values: [1.5, 2.5, 4, 6],
      show: function (v) {
        return t('settings.seconds', { n: v });
      }
    },
    librarySort: {
      type: 'choice',
      values: ['name', 'lastActivity', 'added', 'playtime'],
      show: function (v) {
        return t('sort.' + v);
      },
      after: function (app) {
        app.refreshScreens();
      }
    },
    performance: { type: 'toggle' },
    returnOnExit: { type: 'toggle' },
    splashNow: { type: 'toggle' },
    pcBackdrop: { type: 'toggle' },
    backdropDelay: {
      type: 'choice',
      values: [0, 3, 5, 8, 12, 20],
      show: function (v) {
        return v > 0 ? t('settings.seconds', { n: v }) : t('settings.backdropNow');
      }
    },
    wakeOnLan: { type: 'toggle' },
    detailMusic: { type: 'toggle' },
    homeTrailers: { type: 'toggle' },
    previewVolume: {
      type: 'choice',
      values: [0, 25, 50, 75, 100],
      show: function (v) {
        return v > 0 ? v + '%' : t('settings.mute');
      }
    },
    musicVolume: {
      type: 'choice',
      values: [20, 45, 70, 100],
      show: function (v) {
        return v + '%';
      }
    },
    autoUpdate: {
      type: 'toggle',
      after: function (app) {
        app.scheduleUpdateCheck();
        app.showUpdateBadge();
      }
    },
    showHidden: {
      type: 'toggle',
      pin: true, // needs the parental PIN while parental control is on
      after: function (app) {
        app.reloadLibrary(false);
      }
    }
  };

  var CATEGORIES = ['play', 'pc', 'look', 'media', 'screensaver', 'library', 'about'];

  var LINKS = [
    { key: 'feedback', url: 'https://github.com/gfooky/couchnite-webOS/issues' },
    { key: 'github', url: 'https://github.com/gfooky/couchnite-webOS' },
    { key: 'kofi', url: 'https://ko-fi.com/guilhermef' }
  ];

  /** Settings > About: version, links as QR codes (to open on the phone), and what's new. */
  function aboutHtml(app) {
    var server = app.server || {};
    var lang = PW.i18n.current() === 'pt' ? 'pt' : 'en';
    var update = app.availableUpdate();
    var saved = PW.store.get('update', null);
    var newest = saved && saved.latest && saved.latest.version;
    // the Playnite extension updates on the PC (Playnite tells about it there)
    var extensionBehind = newest && server.version && PW.compareVersions(newest, server.version) > 0;
    function settingRow(act, label, hint, value, attrs) {
      return (
        '<button class="setting focusable" data-act="' +
        act +
        '"' +
        (attrs || '') +
        '><span class="setting-label">' +
        esc(label) +
        '<small>' +
        esc(hint) +
        '</small></span><span class="setting-value">' +
        value +
        '</span></button>'
      );
    }
    return (
      '<div class="about-head"><img class="about-logo" src="icon.png" alt=""><div><div class="about-name">CouchNite ' +
      esc(PW.VERSION) +
      '</div><div class="muted">' +
      esc(t('about.extension', { version: server.version || '—' })) +
      (extensionBehind ? ' · ' + esc(t('about.extensionUpdate', { version: newest })) : '') +
      '</div></div></div>' +
      settingRow(
        'checkUpdate',
        t('about.update'),
        t('about.updateHint'),
        (update ? '<span class="update-badge">' + esc(t('about.updateAvailable', { version: update.version })) + '</span>' : esc(t('about.updateCheck'))) +
          '<b class="chevron">›</b>'
      ) +
      settingRow('toggle', t('settings.autoUpdate'), t('settings.autoUpdateHint'), '<span class="switch' + (app.settings.autoUpdate ? ' on' : '') + '"><i></i></span>', ' data-key="autoUpdate"') +
      '<p class="muted about-scan">' +
      esc(t('about.scan')) +
      '</p><div class="about-links">' +
      LINKS.map(function (link) {
        return (
          '<div class="about-link">' +
          PW.QR.svg(link.url) +
          '<b>' +
          esc(t('about.' + link.key)) +
          '</b><small class="muted">' +
          esc(link.url.replace('https://', '')) +
          '</small></div>'
        );
      }).join('') +
      '</div>' +
      '<button class="setting focusable" data-act="restoreDefaults"><span class="setting-label">' +
      esc(t('about.restore')) +
      '<small>' +
      esc(t('about.restoreHint')) +
      '</small></span><span class="setting-value"><b class="chevron">›</b></span></button>' +
      '<h3 class="settings-group">' +
      esc(t('about.whatsNew')) +
      '</h3>' +
      app.changelogEntries().map(function (entry) {
        var newer = /^\d+(\.\d+)*$/.test(entry.version) && PW.compareVersions(entry.version, PW.VERSION) > 0;
        return (
          '<div class="changelog focusable' +
          (newer ? ' changelog-new' : '') +
          '"><b>' +
          esc(entry.version) +
          (entry.version === PW.VERSION ? ' <span class="changelog-now">' + esc(t('about.installed')) + '</span>' : '') +
          (newer ? ' <span class="changelog-now">' + esc(t('about.newVersion')) + '</span>' : '') +
          '</b><ul>' +
          (entry[lang] || entry.en)
            .map(function (line) {
              return '<li>' + esc(line) + '</li>';
            })
            .join('') +
          '</ul></div>'
        );
      }).join('')
    );
  }

  /** A game with artwork, to preview the cards with (the most recently played one). */
  function sampleGame(app) {
    var best = null;
    (app.games || []).forEach(function (g) {
      if (!g.cover || !g.background) return;
      var score = (g.logo ? 1e13 : 0) + (Date.parse(g.lastActivity || '') || 0);
      if (!best || score > best.score) best = { game: g, score: score };
    });
    return best && best.game;
  }

  /** A card of the given style and size, at its real size, as the home and library will show it. */
  function cardPreview(app, style, size) {
    var layout = ui.cardLayout({ cardStyle: style, cardSize: size });
    var game = sampleGame(app);
    var inner = '';
    if (game && app.api) {
      if (style === 'banner') {
        var logo = app.api.imageUrl(game, 'logo', 300);
        inner =
          '<img alt="" src="' + esc(app.api.imageUrl(game, 'background', 480)) + '">' +
          (logo ? '<img class="banner-logo" alt="" src="' + esc(logo) + '">' : '<div class="poster-fallback banner-name">' + esc(game.name) + '</div>');
      } else {
        inner = '<img alt="" src="' + esc(app.api.imageUrl(game, 'cover', 300)) + '">';
      }
    }
    return '<div class="card-sample" style="width:' + layout.width + 'px;height:' + layout.height + 'px">' + inner + '</div>';
  }

  function SettingsScreen(app) {
    this.app = app;
    this.category = CATEGORIES.indexOf(app.settingsCategory) >= 0 ? app.settingsCategory : 'play';
    this.rowFocus = {}; // category -> selector of the row last focused there
    this.el = el('div', 'screen settings settings-v2');
    bindActions(this);
    this.render();
  }

  /* ------------------------------------------------------------------ drawing */

  SettingsScreen.prototype.render = function () {
    var self = this;
    var app = this.app;
    this.el.innerHTML =
      ui.topbarHtml('') +
      '<aside class="settings-nav"><h1>' +
      esc(t('settings.title')) +
      '</h1>' +
      CATEGORIES.map(function (id) {
        return (
          '<button class="category focusable' +
          (id === self.category ? ' active' : '') +
          (id === 'about' && app.updateBadgeOn() ? ' has-update' : '') +
          '" data-act="category" data-cat="' +
          id +
          '"' +
          (id === self.category ? ' data-autofocus="1"' : '') +
          '>' +
          esc(t('settings.section.' + id)) +
          '</button>'
        );
      }).join('') +
      '<div class="muted version">CouchNite ' +
      PW.VERSION +
      '<br>' +
      esc(app.server ? app.server.name : '') +
      '</div></aside>' +
      '<section class="settings-panel scroll-y" data-scroll-pad="24" data-geo-ok><div class="scroll-inner"></div></section>';
    var buttons = this.el.querySelectorAll('.category');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].onNavFocus = function () {
        self.showCategory(this.getAttribute('data-cat'));
      };
    }
    this.renderPanel();
  };

  SettingsScreen.prototype.showCategory = function (id) {
    if (id === this.category) return;
    this.category = id;
    this.app.settingsCategory = id;
    var buttons = this.el.querySelectorAll('.category');
    for (var i = 0; i < buttons.length; i++) buttons[i].classList.toggle('active', buttons[i].getAttribute('data-cat') === id);
    this.renderPanel();
  };

  SettingsScreen.prototype.renderPanel = function () {
    var app = this.app;
    var s = app.settings;
    var server = app.server || {};
    var parental = PW.Parental.settings(app);

    function row(act, label, value, hint, attrs, chevron, nested) {
      return (
        '<button class="setting focusable' +
        (nested ? ' nested' : '') +
        '" data-act="' +
        act +
        '"' +
        (attrs || '') +
        '><span class="setting-label">' +
        esc(label) +
        (hint ? '<small>' + esc(hint) + '</small>' : '') +
        '</span><span class="setting-value">' +
        value +
        (chevron ? '<b class="chevron">›</b>' : '') +
        '</span></button>'
      );
    }
    function switchHtml(on) {
      return '<span class="switch' + (on ? ' on' : '') + '"><i></i></span>';
    }
    function option(key, label, hint, nested) {
      var def = OPTIONS[key];
      var value = s[key];
      if (def.type === 'toggle') return row('toggle', t(label), switchHtml(value), hint ? t(hint) : '', ' data-key="' + key + '"', false, nested);
      var swatch = def.swatch ? '<i class="swatch" style="background:' + def.swatch(value) + '"></i>' : '';
      return row('choose', t(label), swatch + esc(def.show(value, app)), hint ? t(hint) : '', ' data-key="' + key + '"', true, nested);
    }
    function sub(key, label, hint) {
      return option(key, label, hint, true);
    }
    function heading(key) {
      return '<h3 class="settings-group">' + esc(t(key)) + '</h3>';
    }

    var html = '';
    switch (this.category) {
      case 'play':
        var switching = s.mode !== 'none';
        html =
          option('mode', 'settings.mode', 'settings.modeHint') +
          (s.mode === 'hdmi'
            ? row('hdmi', t('settings.hdmi'), esc(s.pcInput ? s.pcInput.label : t('settings.hdmiAuto')), t('settings.hdmiHint'), '', true, true)
            : '') +
          (s.mode === 'moonlight'
            ? row('streamApp', t('settings.streamApp'), esc(app.streamAppName()), t('settings.streamAppHint'), '', true, true) +
              row(
                'moonlightApp',
                t('settings.moonlightApp', { app: app.streamAppName() }),
                esc(s.moonlightApp || t('settings.moonlightHome', { app: app.streamAppName() })),
                t('settings.moonlightAppHint', { app: app.streamAppName() }),
                '',
                true,
                true
              )
            : '') +
          (switching ? sub('waitForGame', 'settings.wait', 'settings.waitHint') + sub('returnOnExit', 'settings.returnOnExit', 'settings.returnOnExitHint') : '') +
          (switching ? row('testSwitch', t('settings.test'), '', t('settings.testHint'), '', true, true) : '');
        break;
      case 'pc':
        html =
          row('unpair', t('settings.pc'), esc(server.name || '—'), t('settings.pcHint'), '', true) +
          option('wakeOnLan', 'settings.wakeOnLan', 'settings.wakeOnLanHint') +
          (server.backdrop || server.splashPlus ? heading('settings.group.whilePlaying') : '') +
          (server.backdrop ? option('pcBackdrop', 'settings.pcBackdrop', 'settings.pcBackdropHint') : '') +
          (server.backdrop && s.pcBackdrop ? sub('backdropDelay', 'settings.backdropDelay', 'settings.backdropDelayHint') : '') +
          (server.splashPlus ? option('splashNow', 'settings.splashNow', 'settings.splashNowHint') : '') +
          '<p class="muted settings-note">' +
          esc(server.url || '') +
          (server.wake && server.wake.length ? '<br>' + esc(t(server.wake[0].wifi ? 'settings.wakeWifi' : 'settings.wakeMac', { mac: server.wake[0].mac })) : '') +
          '</p>';
        break;
      case 'look':
        var shown = app.homeRowsConfig().filter(function (r) {
          return r.on;
        }).length;
        html =
          option('accent', 'settings.accent', 'settings.accentHint') +
          option('cardStyle', 'settings.cardStyle', 'settings.cardStyleHint') +
          option('cardSize', 'settings.cardSize') +
          row('homeRows', t('settings.homeRows'), esc(t('settings.rowsOn', { n: shown })), t('settings.homeRowsHint'), '', true) +
          option('clock', 'settings.clock', 'settings.clockHint') +
          option('language', 'settings.language') +
          option('performance', 'settings.performance', 'settings.performanceHint');
        break;
      case 'media':
        html =
          option('homeTrailers', 'settings.homeTrailers', s.performance ? 'settings.homeTrailersOffPerf' : 'settings.homeTrailersHint') +
          (s.homeTrailers ? sub('previewVolume', 'settings.previewVolume') + sub('previewDelay', 'settings.previewDelay', 'settings.previewDelayHint') : '') +
          option('detailMusic', 'settings.detailMusic', 'settings.detailMusicHint') +
          (s.detailMusic ? sub('musicVolume', 'settings.musicVolume') : '');
        break;
      case 'screensaver':
        html =
          option('screensaver', 'settings.screensaver', 'settings.screensaverHint') +
          (Number(s.screensaver) > 0
            ? sub('screensaverSource', 'settings.screensaverSource', 'settings.screensaverSourceHint') +
              sub('holdTvScreensaver', 'settings.holdTvScreensaver', 'settings.holdTvScreensaverHint')
            : '');
        break;
      case 'library':
        html =
          row('syncLibrary', t('settings.syncLibrary'), '', t('settings.syncLibraryHint'), '', true) +
          option('librarySort', 'settings.librarySort') +
          option('showHidden', 'settings.showHidden', 'settings.showHiddenHint') +
          row('parentalToggle', t('parental.title'), switchHtml(parental.on), t('parental.toggleHint')) +
          (parental.on
            ? row('parentalList', t('parental.list'), esc(t('parental.blockedCount', { n: parental.blocked.length })), t('parental.listHint'), '', true, true)
            : '');
        break;
      case 'about':
        html = aboutHtml(app);
        break;
    }
    var panel = this.el.querySelector('.settings-panel');
    panel.querySelector('.scroll-inner').innerHTML = '<h2>' + esc(t('settings.section.' + this.category)) + '</h2>' + html;
    // the tree line stops at the last nested row of each group
    var nested = panel.querySelectorAll('.setting.nested');
    for (var i = 0; i < nested.length; i++) {
      var next = nested[i].nextElementSibling;
      if (!next || !next.classList.contains('nested')) nested[i].classList.add('nested-last');
    }
    Nav.resetScroll(panel);
  };

  /** Redraws the options and puts the focus back on the given row. */
  SettingsScreen.prototype.refocus = function (selector) {
    this.renderPanel();
    var node = selector && this.el.querySelector(selector);
    if (node) Nav.focus(node);
  };

  /* ------------------------------------------------------------------ actions */

  /* The top bar's places replace Settings instead of stacking on top of it. */
  function leaveTo(open) {
    return function () {
      var app = this.app;
      Screens.pop();
      open(app);
    };
  }

  SettingsScreen.prototype.actions = ui.withTopbarActions({
    settings: function () {
      Nav.focus(this.el.querySelector('.category.active'));
    },
    library: leaveTo(function (app) {
      app.openLibrary('all', 'all');
    }),
    favorites: leaveTo(function (app) {
      app.openLibrary('favorite', 'all');
    }),
    search: leaveTo(function (app) {
      app.openSearch();
    }),
    syncLibrary: function () {
      this.app.reloadLibrary(true);
    },
    category: function (node) {
      // OK on a category: go into its options
      this.showCategory(node.getAttribute('data-cat'));
      var first = this.el.querySelector('.settings-panel .focusable');
      if (first) Nav.focus(first);
    },
    choose: function (node) {
      var self = this;
      var app = this.app;
      var key = node.getAttribute('data-key');
      var def = OPTIONS[key];
      if (def.type === 'multi') return this.actions.chooseMany.call(this, node, key, def);
      Screens.push(
        new PW.DialogScreen({
          title: node.querySelector('.setting-label').firstChild.textContent,
          layout: def.preview ? 'tiles' : null,
          options: def.values.map(function (value, index) {
            return {
              value: String(index),
              label: def.show(value, app),
              current: value === app.settings[key],
              swatch: def.swatch ? def.swatch(value) : null,
              preview: def.preview ? def.preview(value, app) : null
            };
          }),
          onChoose: function (index) {
            if (index === null) return; // Back: nothing changes
            var value = def.values[Number(index)];
            if (value === app.settings[key]) return;
            app.settings[key] = value;
            app.saveSettings();
            if (def.after === 'rebuild') {
              app.restartUi('settings', '[data-key="' + key + '"]');
              return;
            }
            self.refocus('[data-key="' + key + '"]');
            if (typeof def.after === 'function') def.after(app);
          }
        })
      );
    },
    /* Several values at once: OK checks/unchecks and saves right away, Back closes.
       'all' stands for "none picked": choosing it clears the rest, and unchecking the last one brings it back. */
    chooseMany: function (node, key, def) {
      var self = this;
      var app = this.app;
      function marked() {
        var list = app.settings[key] || [];
        return def.values.filter(function (v) {
          return v === 'all' ? !list.length : list.indexOf(v) >= 0;
        });
      }
      var current = marked();
      Screens.push(
        new PW.DialogScreen({
          title: node.querySelector('.setting-label').firstChild.textContent,
          hint: t('settings.pickSeveral'),
          multi: true,
          options: def.values.map(function (value) {
            return { value: value, label: def.show(value, app), current: current.indexOf(value) >= 0 };
          }),
          onToggle: function (value) {
            var list = (app.settings[key] || []).slice();
            if (value === 'all') list = [];
            else if (list.indexOf(value) >= 0) list.splice(list.indexOf(value), 1);
            else list.push(value);
            app.settings[key] = def.values.filter(function (v) {
              return list.indexOf(v) >= 0; // keep the listed order
            });
            app.saveSettings();
            return marked();
          },
          onChoose: function () {
            self.refocus('[data-key="' + key + '"]');
            if (typeof def.after === 'function') def.after(app);
          }
        })
      );
    },
    toggle: function (node) {
      var self = this;
      var app = this.app;
      var key = node.getAttribute('data-key');
      var def = OPTIONS[key];
      var apply = function () {
        app.settings[key] = !app.settings[key];
        app.saveSettings();
        self.refocus('[data-key="' + key + '"]');
        if (typeof def.after === 'function') def.after(app);
      };
      if (def.pin) PW.Parental.unlock(app, apply);
      else apply();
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
            self.refocus('[data-act="hdmi"]');
          },
          function () {}
        );
    },
    homeRows: function () {
      Screens.push(new HomeRowsScreen(this.app));
    },
    parentalToggle: function () {
      var self = this;
      PW.Parental.toggle(this.app, function () {
        self.refocus('[data-act="parentalToggle"]');
      });
    },
    parentalList: function () {
      var app = this.app;
      PW.Parental.unlock(app, function () {
        Screens.push(new PW.ParentalScreen(app));
      });
    },
    /* Which streaming app to use, among the ones on this TV. */
    streamApp: function () {
      var self = this;
      var app = this.app;
      app.findStreamApps().then(function (apps) {
        if (Screens.current() !== self) return;
        if (!apps.length) {
          app.toast(t('settings.streamAppNone'));
          return;
        }
        var now = app.streamAppId();
        Screens.push(
          new PW.DialogScreen({
            title: t('settings.streamApp'),
            options: apps.map(function (a) {
              return { value: a.id, label: a.title, current: a.id === now };
            }),
            onChoose: function (value) {
              if (value === null) return;
              app.settings.moonlightAppId = value;
              app.saveSettings();
              app.moonlightInfo(); // this one's pairing, for the next Play
              self.refocus('[data-act="streamApp"]');
            }
          })
        );
      });
    },
    /* Which app of the PC Moonlight opens straight into: the PC's Sunshine apps, read on the TV. */
    moonlightApp: function () {
      var self = this;
      var app = this.app;
      // Asking the PC takes seconds: open right away with the last list read, and refresh it
      // for next time; only the very first time waits for the answer.
      var name = { app: app.streamAppName() };
      var cached = app.cachedMoonlight(app.streamAppId());
      var fresh = app.moonlightInfo();
      (cached && cached.hostUuid ? Promise.resolve(cached) : fresh).then(function (info) {
        var apps = (info && info.apps) || [];
        if (!info || !info.hostUuid) {
          app.toast(t('settings.moonlightAppUnavailable', name));
          return;
        }
        var titles = apps.map(function (a) {
          return a.title;
        });
        // keep the saved choice listed even if the PC is offline right now
        if (app.settings.moonlightApp && titles.indexOf(app.settings.moonlightApp) < 0) titles.push(app.settings.moonlightApp);
        var options = titles.map(function (title) {
          return { value: title, label: title, current: title === app.settings.moonlightApp };
        });
        options.push({ value: '-', label: t('settings.moonlightHome', name), current: !app.settings.moonlightApp });
        Screens.push(
          new PW.DialogScreen({
            title: t('settings.moonlightApp', name),
            options: options,
            onChoose: function (value) {
              if (value === null) return;
              app.settings.moonlightApp = value === '-' ? '' : value;
              app.saveSettings();
              self.refocus('[data-act="moonlightApp"]');
            }
          })
        );
      });
    },
    checkUpdate: function () {
      var self = this;
      this.app.checkUpdateNow().then(function () {
        if (Screens.current() === self) self.refocus('[data-act="checkUpdate"]');
      });
    },
    restoreDefaults: function () {
      var app = this.app;
      Screens.push(
        new PW.DialogScreen({
          title: t('about.restoreAsk'),
          hint: t('about.restoreHint'),
          options: [
            { value: 'no', label: t('about.restoreNo') },
            { value: 'yes', label: t('about.restoreYes') }
          ],
          onChoose: function (value) {
            if (value !== 'yes') return;
            app.restoreDefaults();
            app.restartUi('settings', '[data-act="restoreDefaults"]');
            app.toast(t('about.restored'));
          }
        })
      );
    },
    testSwitch: function () {
      this.app.switchToPc(this.app.settings.mode, null);
    },
    unpair: function () {
      this.app.forgetServer();
    }
  });

  function rowSelector(node) {
    if (node.tagName === 'INPUT') return '.settings-panel input';
    return node.getAttribute('data-key') ? '[data-key="' + node.getAttribute('data-key') + '"]' : '[data-act="' + node.getAttribute('data-act') + '"]';
  }

  /** Into the options of the active category: back to the row last focused there, or the first. */
  SettingsScreen.prototype.enterPanel = function () {
    var selector = this.rowFocus[this.category];
    var node = (selector && this.el.querySelector('.settings-panel ' + selector)) || this.el.querySelector('.settings-panel .focusable');
    if (node) Nav.focus(node);
  };

  SettingsScreen.prototype.leavePanel = function () {
    if (Nav.current && Nav.current.closest('.settings-panel')) this.rowFocus[this.category] = rowSelector(Nav.current);
    Nav.focus(this.el.querySelector('.category.active'));
  };

  /**
   * Two columns: Right goes into the options, Left (or Back) out to the categories.
   * Up/down stay in their column (in list order, so nothing scrolled away is skipped).
   */
  SettingsScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    var node = Nav.current;
    if (!node || !this.el.contains(node)) return false;
    var inPanel = !!node.closest('.settings-panel');
    var inNav = !!node.closest('.settings-nav');
    if (inNav && keyCode === Keys.RIGHT) {
      this.enterPanel();
      return true;
    }
    if (inPanel && keyCode === Keys.LEFT) {
      if (node.tagName === 'INPUT') return false;
      this.leavePanel();
      return true;
    }
    if ((inPanel || inNav) && (keyCode === Keys.UP || keyCode === Keys.DOWN)) {
      var list = Array.prototype.slice.call(node.closest(inPanel ? '.settings-panel' : '.settings-nav').querySelectorAll('.focusable'));
      var next = list[list.indexOf(node) + (keyCode === Keys.DOWN ? 1 : -1)];
      if (next) {
        Nav.focus(next);
        return true;
      }
      if (keyCode === Keys.DOWN) return true; // past the bottom: stay
      // past the top: the top bar (Down comes back here)
      var bar = Nav.topbarEntry();
      if (bar) {
        Nav.belowTopbar = node;
        Nav.focus(bar);
      }
      return true;
    }
    return false;
  };

  /** Back from the options: to the categories. From the categories: leave Settings. */
  SettingsScreen.prototype.onBack = function () {
    var node = Nav.current;
    if (node && node.closest('.settings-panel')) {
      this.leavePanel();
      return true;
    }
    // Home (or the library) gets its focus back on its own tab, not on the settings button.
    var previous = Screens.stack[Screens.stack.length - 2];
    if (previous && previous.lastFocus && previous.lastFocus.getAttribute('data-act') === 'settings') {
      var tab = previous.el.querySelector('.topbar .pill.active');
      if (tab) previous.lastFocus = tab;
    }
    Screens.pop();
    return true;
  };

  /** Coming back (home rows, parental list…): redraw the options, keeping the focused row. */
  SettingsScreen.prototype.onShow = function () {
    var last = this.lastFocus;
    if (!last || !last.closest('.settings-panel')) return;
    var selector = rowSelector(last);
    this.renderPanel();
    this.lastFocus = this.el.querySelector(selector);
  };

  SettingsScreen.prototype.destroy = function () {
    PW.Parental.unlocked = false;
  };

  /* ------------------------------------------------- home rows: show and order */

  /** OK shows/hides a row; Left/Right move it up/down. */
  function HomeRowsScreen(app) {
    this.app = app;
    this.el = el('div', 'screen center settings home-rows');
    bindActions(this);
    this.render();
  }

  HomeRowsScreen.prototype.render = function (focusKey) {
    var rows = this.app.homeRowsConfig();
    this.el.innerHTML =
      '<div class="panel wide"><h1>' +
      esc(t('settings.homeRows')) +
      '</h1><p class="lead">' +
      esc(t('homeRows.help')) +
      '</p>' +
      rows
        .map(function (r, i) {
          return (
            '<button class="setting focusable' +
            (r.on ? '' : ' off') +
            '" data-act="toggle" data-key="' +
            r.key +
            '"><span class="setting-label"><b class="order">' +
            (i + 1) +
            '</b>' +
            esc(t('rowName.' + r.key)) +
            '</span><span class="setting-value"><span class="switch' +
            (r.on ? ' on' : '') +
            '"><i></i></span></span></button>'
          );
        })
        .join('') +
      '<div class="actions"><button class="btn focusable" data-act="back">' +
      esc(t('settings.back')) +
      '</button></div></div>';
    if (focusKey) Nav.focus(this.el.querySelector('[data-key="' + focusKey + '"]'));
  };

  HomeRowsScreen.prototype.actions = {
    toggle: function (node) {
      var key = node.getAttribute('data-key');
      var rows = this.app.homeRowsConfig();
      rows.forEach(function (r) {
        if (r.key === key) r.on = !r.on;
      });
      this.save(rows, key);
    },
    back: function () {
      Screens.pop();
    }
  };

  HomeRowsScreen.prototype.onKey = function (keyCode) {
    var Keys = PW.Keys;
    var node = Nav.current;
    if (!node || node.getAttribute('data-act') !== 'toggle') return false;
    if (keyCode !== Keys.LEFT && keyCode !== Keys.RIGHT) return false;
    var key = node.getAttribute('data-key');
    var rows = this.app.homeRowsConfig();
    var index = rows
      .map(function (r) {
        return r.key;
      })
      .indexOf(key);
    var target = keyCode === Keys.LEFT ? index - 1 : index + 1;
    if (target < 0 || target >= rows.length) return true;
    var moved = rows.splice(index, 1)[0];
    rows.splice(target, 0, moved);
    this.save(rows, key);
    return true;
  };

  HomeRowsScreen.prototype.save = function (rows, focusKey) {
    this.app.settings.homeRows = rows;
    this.app.saveSettings();
    this.render(focusKey);
  };

  HomeRowsScreen.prototype.destroy = function () {
    this.app.refreshScreens();
  };

  PW.SettingsScreen = SettingsScreen;
  PW.HomeRowsScreen = HomeRowsScreen;
})();
