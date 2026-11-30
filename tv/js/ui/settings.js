/* Settings screen. */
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
      '<div class="settings-list scroll-y" data-scroll-pad="24" data-geo-ok><div class="scroll-inner">' +
      row('mode', t('settings.mode'), app.modeLabel(s.mode), t('settings.modeHint')) +
      row('wait', t('settings.wait'), s.waitForGame > 0 ? t('settings.seconds', { n: s.waitForGame }) : t('settings.waitOff'), t('settings.waitHint')) +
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
      row('performance', t('settings.performance'), t(s.performance ? 'settings.on' : 'settings.off'), t('settings.performanceHint')) +
      row('clock', t('settings.clock'), s.clock === 'off' ? t('settings.off') : s.clock, t('settings.clockHint')) +
      row('screensaver', t('settings.screensaver'), s.screensaver > 0 ? t('settings.minutes', { n: s.screensaver }) : t('settings.off'), t('settings.screensaverHint')) +
      row('language', t('settings.language'), languageValue, t('settings.languageHint')) +
      row('testSwitch', t('settings.test'), '›', t('settings.testHint')) +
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
    wait: function () {
      var order = [0, 20, 45, 90];
      var s = this.app.settings;
      s.waitForGame = order[(order.indexOf(Number(s.waitForGame)) + 1) % order.length];
      this.save('wait');
    },
    screensaver: function () {
      var order = [0, 3, 5, 10, 20];
      var s = this.app.settings;
      s.screensaver = order[(order.indexOf(Number(s.screensaver)) + 1) % order.length];
      this.save('screensaver');
      PW.Screensaver.poke();
    },
    clock: function () {
      var order = ['24h', '12h', 'off'];
      var s = this.app.settings;
      s.clock = order[(order.indexOf(s.clock) + 1) % order.length];
      this.save('clock');
      this.app.startClock();
    },
    performance: function () {
      this.app.settings.performance = !this.app.settings.performance;
      this.save('performance');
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


  PW.SettingsScreen = SettingsScreen;
})();
