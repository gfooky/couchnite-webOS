/* Parental control: a 4-digit PIN protects a list of age ratings and tags whose games are
   hidden everywhere in the app. The PIN is kept on the TV (hashed); it is a lock for kids,
   not a security boundary. */
(function () {
  'use strict';
  var PW = window.PW;
  var el = PW.el;
  var esc = PW.esc;
  var t = PW.t;
  var Nav = PW.Nav;
  var Screens = PW.Screens;
  var bindActions = PW.ui.bindActions;

  function hashPin(pin) {
    var h = 5381;
    var text = 'playnite-webos:' + pin;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return String(h >>> 0);
  }

  var Parental = {
    unlocked: false, // the PIN was entered in this Settings visit

    settings: function (app) {
      var p = app.settings.parental || {};
      return { on: !!p.on, pinHash: p.pinHash || null, blocked: p.blocked || [] };
    },

    /** True when the game must be hidden. */
    blocks: function (app, game) {
      var p = this.settings(app);
      if (!p.on || !p.blocked.length) return false;
      var keys = (game.ageRatings || [])
        .map(function (r) {
          return 'rating:' + r;
        })
        .concat(
          (game.tags || []).map(function (tag) {
            return 'tag:' + tag;
          })
        );
      for (var i = 0; i < keys.length; i++) {
        if (p.blocked.indexOf(keys[i]) >= 0) return true;
      }
      return false;
    },

    /** Runs `then` once the PIN is known: right away if off or already entered, else asks. */
    unlock: function (app, then) {
      var p = this.settings(app);
      if (!p.on || this.unlocked) {
        then();
        return;
      }
      var self = this;
      Screens.push(
        new PinScreen(t('parental.enterPin'), function (pin) {
          if (pin === null) return;
          if (hashPin(pin) === p.pinHash) {
            self.unlocked = true;
            then();
          } else {
            app.toast(t('parental.wrongPin'));
          }
        })
      );
    },

    /** Turns protection on (creating a PIN) or off (asking for it). */
    toggle: function (app, done) {
      var self = this;
      var p = this.settings(app);
      if (p.on) {
        this.unlock(app, function () {
          app.settings.parental = { on: false, pinHash: null, blocked: p.blocked };
          app.saveSettings();
          app.reloadLibrary(false);
          done();
        });
        return;
      }
      Screens.push(
        new PinScreen(t('parental.newPin'), function (first) {
          if (first === null) return;
          Screens.push(
            new PinScreen(t('parental.confirmPin'), function (second) {
              if (second === null) return;
              if (second !== first) {
                app.toast(t('parental.pinMismatch'));
                return;
              }
              app.settings.parental = { on: true, pinHash: hashPin(first), blocked: p.blocked };
              app.saveSettings();
              self.unlocked = true;
              app.reloadLibrary(false);
              done();
              Screens.push(new ParentalScreen(app));
            })
          );
        })
      );
    }
  };

  /* --------------------------------------------------------------- PIN entry */

  /** Asks for 4 digits (remote number keys). onDone(pin) or onDone(null) when cancelled. */
  function PinScreen(title, onDone) {
    this.overlay = true;
    this.onDone = onDone;
    this.el = el(
      'div',
      'screen dialog',
      '<div class="dialog-card pin-card"><h2>' +
        esc(title) +
        '</h2>' +
        '<input class="field code focusable" data-submit="ok" data-autofocus type="tel" maxlength="4" inputmode="numeric" placeholder="••••">' +
        '<div class="actions"><button class="btn primary focusable" data-act="ok">' +
        esc(t('parental.ok')) +
        '</button><button class="btn focusable" data-act="cancel">' +
        esc(t('pair.cancel')) +
        '</button></div></div>'
    );
    bindActions(this);
  }

  PinScreen.prototype.actions = {
    ok: function () {
      var pin = this.el.querySelector('input').value.replace(/\D/g, '');
      if (pin.length !== 4) return;
      this.finish(pin);
    },
    cancel: function () {
      this.finish(null);
    }
  };

  PinScreen.prototype.finish = function (pin) {
    if (Screens.current() === this) Screens.pop();
    this.onDone(pin);
  };

  PinScreen.prototype.onBack = function () {
    this.finish(null);
    return true;
  };

  /* -------------------------------------------- which ratings / tags are hidden */

  function ParentalScreen(app) {
    this.app = app;
    this.el = el('div', 'screen center settings parental');
    bindActions(this);
    this.render();
  }

  /** Every age rating and tag in the library (including hidden games), with game counts. */
  ParentalScreen.prototype.options = function () {
    var counts = {};
    (this.app.allGames || this.app.games).forEach(function (g) {
      (g.ageRatings || []).forEach(function (r) {
        counts['rating:' + r] = (counts['rating:' + r] || 0) + 1;
      });
      (g.tags || []).forEach(function (tag) {
        counts['tag:' + tag] = (counts['tag:' + tag] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .sort(function (a, b) {
        var ka = a.indexOf('rating:') === 0 ? 0 : 1;
        var kb = b.indexOf('rating:') === 0 ? 0 : 1;
        return ka - kb || a.localeCompare(b);
      })
      .map(function (key) {
        return { key: key, count: counts[key] };
      });
  };

  ParentalScreen.prototype.render = function (focusKey) {
    var blocked = Parental.settings(this.app).blocked;
    var options = this.options();
    this.el.innerHTML =
      '<div class="panel wide"><h1>' +
      esc(t('parental.title')) +
      '</h1><p class="lead">' +
      esc(t('parental.help')) +
      '</p>' +
      '<div class="settings-list scroll-y" data-scroll-pad="24" data-geo-ok><div class="scroll-inner">' +
      (options.length
        ? options
            .map(function (o) {
              var isRating = o.key.indexOf('rating:') === 0;
              var name = o.key.slice(o.key.indexOf(':') + 1);
              var hidden = blocked.indexOf(o.key) >= 0;
              return (
                '<button class="setting focusable' +
                (hidden ? ' blocked' : '') +
                '" data-act="toggle" data-key="' +
                esc(o.key) +
                '"><span class="setting-label">' +
                esc(name) +
                '<small>' +
                esc(t(isRating ? 'parental.rating' : 'parental.tag')) +
                ' · ' +
                esc(t('library.count.' + (o.count === 1 ? 'one' : 'other'), { n: o.count })) +
                '</small></span><span class="setting-value">' +
                esc(t(hidden ? 'parental.hidden' : 'parental.shown')) +
                '</span></button>'
              );
            })
            .join('')
        : '<p class="muted">' + esc(t('parental.nothing')) + '</p>') +
      '</div></div>' +
      '<div class="actions"><button class="btn focusable" data-act="back">' +
      esc(t('settings.back')) +
      '</button></div></div>';
    if (focusKey) Nav.focus(this.el.querySelector('[data-key="' + focusKey.replace(/"/g, '\\"') + '"]'));
  };

  ParentalScreen.prototype.actions = {
    toggle: function (node) {
      var key = node.getAttribute('data-key');
      var app = this.app;
      var p = Parental.settings(app);
      var index = p.blocked.indexOf(key);
      if (index >= 0) p.blocked.splice(index, 1);
      else p.blocked.push(key);
      app.settings.parental = p;
      app.saveSettings();
      this.render(key);
    },
    back: function () {
      Screens.pop();
    }
  };

  ParentalScreen.prototype.destroy = function () {
    this.app.reloadLibrary(false);
  };

  PW.Parental = Parental;
  PW.PinScreen = PinScreen;
  PW.ParentalScreen = ParentalScreen;
})();
