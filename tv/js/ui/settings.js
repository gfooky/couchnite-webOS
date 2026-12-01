/* Settings screen, in sections. Most options just cycle through their values on OK;
   they are declared once in OPTIONS (values, how to show them, what to do after a change). */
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

  function onOff(value) {
    return t(value ? 'settings.on' : 'settings.off');
  }

  /** key: setting name. values: the cycle. show: label of a value. after: side effect. */
  var OPTIONS = {
    mode: {
      values: ['hdmi', 'moonlight', 'none'],
      show: function (v, app) {
        return app.modeLabel(v);
      }
    },
    waitForGame: {
      values: [0, 20, 45, 90],
      show: function (v) {
        return v > 0 ? t('settings.seconds', { n: v }) : t('settings.waitOff');
      }
    },
    accent: {
      values: Object.keys(ui.ACCENTS),
      show: function (v) {
        return t('accent.' + v);
      },
      swatch: true
    },
    cardSize: {
      values: ['small', 'medium', 'large'],
      show: function (v) {
        return t('cardSize.' + v);
      },
      after: 'rebuild'
    },
    cardStyle: {
      values: ['cover', 'banner'],
      show: function (v) {
        return t('cardStyle.' + v);
      },
      after: 'rebuild'
    },
    clock: {
      values: ['24h', '12h', 'off'],
      show: function (v) {
        return v === 'off' ? t('settings.off') : v;
      },
      after: function (app) {
        app.startClock();
      }
    },
    screensaver: {
      values: [0, 3, 5, 10, 20],
      show: function (v) {
        return v > 0 ? t('settings.minutes', { n: v }) : t('settings.off');
      },
      after: function () {
        PW.Screensaver.poke();
      }
    },
    performance: { values: [false, true], show: onOff },
    detailMusic: { values: [true, false], show: onOff },
    homeTrailers: { values: [true, false], show: onOff },
    previewSound: { values: [false, true], show: onOff },
    previewDelay: {
      values: [1.5, 2.5, 4, 6],
      show: function (v) {
        return t('settings.seconds', { n: v });
      }
    },
    librarySort: {
      values: ['name', 'lastActivity', 'added', 'playtime'],
      show: function (v) {
        return t('sort.' + v);
      },
      after: function (app) {
        app.refreshScreens();
      }
    },
    showHidden: {
      values: [false, true],
      show: onOff,
      after: function (app) {
        app.reloadLibrary(false);
      }
    }
  };

  function SettingsScreen(app) {
    this.app = app;
    this.el = el('div', 'screen center settings');
    bindActions(this);
    this.render();
  }

  SettingsScreen.prototype.render = function () {
    var app = this.app;
    var s = app.settings;

    function row(act, label, value, hint, extra) {
      return (
        '<button class="setting focusable" data-act="' +
        act +
        '"><span class="setting-label">' +
        esc(label) +
        (hint ? '<small>' + esc(hint) + '</small>' : '') +
        '</span><span class="setting-value">' +
        (extra || '') +
        esc(value) +
        '</span></button>'
      );
    }
    function option(key, label, hint) {
      var def = OPTIONS[key];
      var swatch = def.swatch ? '<i class="swatch" style="background:' + ui.ACCENTS[s[key]] + '"></i>' : '';
      return row('option" data-key="' + key, t(label), def.show(s[key], app), hint ? t(hint) : '', swatch);
    }
    function section(title) {
      return '<h3 class="settings-section">' + esc(t(title)) + '</h3>';
    }

    var enabledRows = app.homeRowsConfig().filter(function (r) {
      return r.on;
    }).length;
    var languageValue = s.language === 'auto' ? t('lang.auto') + ' (' + PW.i18n.nameOf(PW.i18n.current()) + ')' : PW.i18n.nameOf(s.language);

    this.el.innerHTML =
      '<div class="panel wide"><h1>' +
      esc(t('settings.title')) +
      '</h1>' +
      '<div class="settings-list scroll-y" data-scroll-pad="24" data-geo-ok><div class="scroll-inner">' +
      section('settings.section.play') +
      option('mode', 'settings.mode', 'settings.modeHint') +
      row('hdmi', t('settings.hdmi'), s.pcInput ? s.pcInput.label : t('settings.hdmiAuto'), t('settings.hdmiHint')) +
      option('waitForGame', 'settings.wait', 'settings.waitHint') +
      '<div class="setting input-row"><span class="setting-label">' +
      esc(t('settings.moonlight')) +
      '<small>' +
      esc(t('settings.moonlightHint')) +
      '</small></span>' +
      '<input class="field focusable" data-submit="saveMoonlight" type="text" spellcheck="false" value="' +
      esc(s.moonlightAppId) +
      '"></div>' +
      row('testSwitch', t('settings.test'), '›', t('settings.testHint')) +
      section('settings.section.look') +
      option('accent', 'settings.accent', 'settings.accentHint') +
      option('cardSize', 'settings.cardSize') +
      option('cardStyle', 'settings.cardStyle', 'settings.cardStyleHint') +
      row('language', t('settings.language'), languageValue, t('settings.languageHint')) +
      option('clock', 'settings.clock', 'settings.clockHint') +
      option('screensaver', 'settings.screensaver', 'settings.screensaverHint') +
      option('performance', 'settings.performance', 'settings.performanceHint') +
      option('detailMusic', 'settings.detailMusic', 'settings.detailMusicHint') +
      section('settings.section.home') +
      row('homeRows', t('settings.homeRows'), t('settings.rowsOn', { n: enabledRows }), t('settings.homeRowsHint')) +
      option('homeTrailers', 'settings.homeTrailers', 'settings.homeTrailersHint') +
      option('previewSound', 'settings.previewSound') +
      option('previewDelay', 'settings.previewDelay') +
      section('settings.section.library') +
      option('librarySort', 'settings.librarySort') +
      option('showHidden', 'settings.showHidden', 'settings.showHiddenHint') +
      section('settings.section.parental') +
      row('parentalToggle', t('parental.title'), onOff(PW.Parental.settings(app).on), t('parental.toggleHint')) +
      (PW.Parental.settings(app).on
        ? row('parentalList', t('parental.list'), t('parental.blockedCount', { n: PW.Parental.settings(app).blocked.length }), t('parental.listHint'))
        : '') +
      section('settings.section.pc') +
      row('unpair', t('settings.pc'), app.server ? app.server.name : '—', t('settings.pcHint')) +
      '</div></div>' +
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
    option: function (node) {
      var key = node.getAttribute('data-key');
      var self = this;
      if (key === 'showHidden' && !PW.Parental.unlocked && PW.Parental.settings(this.app).on) {
        PW.Parental.unlock(this.app, function () {
          self.actions.option.call(self, self.el.querySelector('[data-key="showHidden"]'));
        });
        return;
      }
      var def = OPTIONS[key];
      var app = this.app;
      var values = def.values;
      app.settings[key] = values[(values.indexOf(app.settings[key]) + 1) % values.length];
      if (def.after === 'rebuild') {
        // card layout changes every screen: rebuild them, then come back here
        app.saveSettings();
        app.restartUi('settings', '[data-key="' + key + '"]');
        return;
      }
      this.save('[data-key="' + key + '"]');
      if (typeof def.after === 'function') def.after(app);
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
            self.save('[data-act="hdmi"]');
          },
          function () {}
        );
    },
    parentalToggle: function () {
      var self = this;
      PW.Parental.toggle(this.app, function () {
        self.save('[data-act="parentalToggle"]');
      });
    },
    parentalList: function () {
      var app = this.app;
      PW.Parental.unlock(app, function () {
        Screens.push(new PW.ParentalScreen(app));
      });
    },
    homeRows: function () {
      Screens.push(new HomeRowsScreen(this.app));
    },
    language: function () {
      var order = ['auto'].concat(PW.i18n.languages);
      var s = this.app.settings;
      s.language = order[(order.indexOf(s.language) + 1) % order.length];
      this.app.saveSettings();
      this.app.restartUi('settings', '[data-act="language"]');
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

  /** Saves, redraws, and puts the focus back on the row that was changed. */
  SettingsScreen.prototype.save = function (selector) {
    this.app.saveSettings();
    this.render();
    Nav.focus(this.el.querySelector(selector));
  };

  /** Coming back (e.g. from the home rows screen): redraw, keeping the focus on the same row. */
  SettingsScreen.prototype.onShow = function () {
    var last = this.lastFocus;
    var selector = last && last.getAttribute('data-key') ? '[data-key="' + last.getAttribute('data-key') + '"]' : last && last.getAttribute('data-act') ? '[data-act="' + last.getAttribute('data-act') + '"]' : null;
    this.render();
    this.lastFocus = selector ? this.el.querySelector(selector) : null;
  };

  SettingsScreen.prototype.destroy = function () {
    PW.Parental.unlocked = false;
  };

  SettingsScreen.prototype.onHide = function () {
    var input = this.el.querySelector('input');
    if (input && input.value.trim() && input.value.trim() !== this.app.settings.moonlightAppId) {
      this.app.settings.moonlightAppId = input.value.trim();
      this.app.saveSettings();
    }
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
            '</span><span class="setting-value">' +
            esc(t(r.on ? 'settings.on' : 'settings.off')) +
            '</span></button>'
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
    var index = rows.map(function (r) {
      return r.key;
    }).indexOf(key);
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
