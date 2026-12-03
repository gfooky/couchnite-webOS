/* Settings: categories on the left, their options on the right.
   - "choice" options open a list of their values (current one marked); nothing changes until
     a value is picked, and Back cancels.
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
      after: 'rebuild'
    },
    cardStyle: {
      type: 'choice',
      values: ['cover', 'banner'],
      show: function (v) {
        return t('cardStyle.' + v);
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
      show: function (v) {
        return v === 'off' ? t('settings.off') : v;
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
      }
    },
    screensaverSource: {
      type: 'multi', // a list of values; empty = 'all'
      values: ['all', 'favorites', 'installed', 'recent'],
      show: function (v) {
        if (Array.isArray(v)) {
          return v.length
            ? v.map(function (x) {
                return t('screensaverSource.' + x);
              }).join(' + ')
            : t('screensaverSource.all');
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
    previewSound: { type: 'toggle' },
    showHidden: {
      type: 'toggle',
      pin: true, // needs the parental PIN while parental control is on
      after: function (app) {
        app.reloadLibrary(false);
      }
    }
  };

  var CATEGORIES = ['play', 'look', 'home', 'library', 'parental', 'pc'];

  function SettingsScreen(app) {
    this.app = app;
    this.category = app.settingsCategory || 'play';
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
    var parental = PW.Parental.settings(app);

    function row(act, label, value, hint, attrs, chevron) {
      return (
        '<button class="setting focusable" data-act="' +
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
    function option(key, label, hint) {
      var def = OPTIONS[key];
      var value = s[key];
      if (def.type === 'toggle') return row('toggle', t(label), switchHtml(value), hint ? t(hint) : '', ' data-key="' + key + '"');
      var swatch = def.swatch ? '<i class="swatch" style="background:' + def.swatch(value) + '"></i>' : '';
      return row('choose', t(label), swatch + esc(def.show(value, app)), hint ? t(hint) : '', ' data-key="' + key + '"', true);
    }

    var html = '';
    switch (this.category) {
      case 'play':
        html =
          option('mode', 'settings.mode', 'settings.modeHint') +
          row('hdmi', t('settings.hdmi'), esc(s.pcInput ? s.pcInput.label : t('settings.hdmiAuto')), t('settings.hdmiHint'), '', true) +
          option('waitForGame', 'settings.wait', 'settings.waitHint') +
          (app.server && app.server.backdrop ? option('pcBackdrop', 'settings.pcBackdrop', 'settings.pcBackdropHint') : '') +
          (app.server && app.server.backdrop && s.pcBackdrop ? option('backdropDelay', 'settings.backdropDelay', 'settings.backdropDelayHint') : '') +
          (app.server && app.server.splashPlus ? option('splashNow', 'settings.splashNow', 'settings.splashNowHint') : '') +
          option('returnOnExit', 'settings.returnOnExit', 'settings.returnOnExitHint') +
          row('moonlightApp', t('settings.moonlightApp'), esc(s.moonlightApp || t('settings.moonlightHome')), t('settings.moonlightAppHint'), '', true) +
          '<div class="setting input-row"><span class="setting-label">' +
          esc(t('settings.moonlight')) +
          '<small>' +
          esc(t('settings.moonlightHint')) +
          '</small></span><input class="field focusable" data-submit="saveMoonlight" type="text" spellcheck="false" value="' +
          esc(s.moonlightAppId) +
          '"></div>' +
          row('testSwitch', t('settings.test'), '', t('settings.testHint'), '', true);
        break;
      case 'look':
        html =
          option('accent', 'settings.accent', 'settings.accentHint') +
          option('cardSize', 'settings.cardSize') +
          option('cardStyle', 'settings.cardStyle', 'settings.cardStyleHint') +
          option('language', 'settings.language') +
          option('clock', 'settings.clock', 'settings.clockHint') +
          option('screensaver', 'settings.screensaver', 'settings.screensaverHint') +
          option('screensaverSource', 'settings.screensaverSource', 'settings.screensaverSourceHint') +
          option('detailMusic', 'settings.detailMusic', 'settings.detailMusicHint') +
          option('performance', 'settings.performance', 'settings.performanceHint');
        break;
      case 'home':
        var shown = app.homeRowsConfig().filter(function (r) {
          return r.on;
        }).length;
        html =
          row('homeRows', t('settings.homeRows'), esc(t('settings.rowsOn', { n: shown })), t('settings.homeRowsHint'), '', true) +
          option('homeTrailers', 'settings.homeTrailers', 'settings.homeTrailersHint') +
          option('previewSound', 'settings.previewSound') +
          option('previewDelay', 'settings.previewDelay');
        break;
      case 'library':
        html =
          row('syncLibrary', t('settings.syncLibrary'), '', t('settings.syncLibraryHint'), '', true) +
          option('librarySort', 'settings.librarySort') +
          option('showHidden', 'settings.showHidden', 'settings.showHiddenHint');
        break;
      case 'parental':
        html =
          row('parentalToggle', t('parental.title'), switchHtml(parental.on), t('parental.toggleHint')) +
          (parental.on ? row('parentalList', t('parental.list'), esc(t('parental.blockedCount', { n: parental.blocked.length })), t('parental.listHint'), '', true) : '');
        break;
      case 'pc':
        html =
          row('unpair', t('settings.pc'), esc(app.server ? app.server.name : '—'), t('settings.pcHint'), '', true) +
          option('wakeOnLan', 'settings.wakeOnLan', 'settings.wakeOnLanHint') +
          '<p class="muted settings-note">' +
          esc(app.server ? app.server.url : '') +
          (app.server && app.server.wake && app.server.wake.length
            ? '<br>' + esc(t(app.server.wake[0].wifi ? 'settings.wakeWifi' : 'settings.wakeMac', { mac: app.server.wake[0].mac }))
            : '') +
          '</p>';
        break;
    }
    var panel = this.el.querySelector('.settings-panel');
    panel.querySelector('.scroll-inner').innerHTML = '<h2>' + esc(t('settings.section.' + this.category)) + '</h2>' + html;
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
          options: def.values.map(function (value, index) {
            return {
              value: String(index),
              label: def.show(value, app),
              current: value === app.settings[key],
              swatch: def.swatch ? def.swatch(value) : null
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
    /* Which app of the PC Moonlight opens straight into: the PC's Sunshine apps, read on the TV. */
    moonlightApp: function () {
      var self = this;
      var app = this.app;
      app.moonlightInfo().then(function (info) {
        var apps = (info && info.apps) || [];
        if (!info || !info.hostUuid) {
          app.toast(t('settings.moonlightAppUnavailable'));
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
        options.push({ value: '-', label: t('settings.moonlightHome'), current: !app.settings.moonlightApp });
        Screens.push(
          new PW.DialogScreen({
            title: t('settings.moonlightApp'),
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
    saveMoonlight: function () {
      var value = this.el.querySelector('.settings-panel input').value.trim();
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
    }
  });

  /** Left from the options goes back to the category list (to the active category). */
  SettingsScreen.prototype.onKey = function (keyCode) {
    if (keyCode !== PW.Keys.LEFT) return false;
    var node = Nav.current;
    if (!node || !node.closest('.settings-panel') || node.tagName === 'INPUT') return false;
    Nav.focus(this.el.querySelector('.category.active'));
    return true;
  };

  /** Coming back (home rows, parental list…): redraw the options, keeping the focused row. */
  SettingsScreen.prototype.onShow = function () {
    var last = this.lastFocus;
    if (!last || !last.closest('.settings-panel')) return;
    var selector = last.getAttribute('data-key') ? '[data-key="' + last.getAttribute('data-key') + '"]' : '[data-act="' + last.getAttribute('data-act') + '"]';
    this.renderPanel();
    this.lastFocus = this.el.querySelector(selector);
  };

  SettingsScreen.prototype.onHide = function () {
    var input = this.el.querySelector('.settings-panel input');
    if (input && input.value.trim() && input.value.trim() !== this.app.settings.moonlightAppId) {
      this.app.settings.moonlightAppId = input.value.trim();
      this.app.saveSettings();
    }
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
