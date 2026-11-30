/* Small question shown on top of the current screen. */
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


  PW.DialogScreen = DialogScreen;
})();
