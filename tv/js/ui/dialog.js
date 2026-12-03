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

  var CHECK_ICON =
    '<svg class="choice-check" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';

  /**
   * Small question / choice list on top of the current screen. Back cancels (onChoose(null)).
   * options.options: [{value, label, current?, swatch?}] — the current one is marked and focused,
   * swatch is a CSS color shown next to the label. Long lists scroll.
   * options.multi: several can be checked. OK calls onToggle(value), which returns the values
   * now checked; the list stays open until Back, which calls onChoose(null).
   */
  function DialogScreen(options) {
    this.overlay = true;
    this.options = options;
    var hasCurrent = options.options.some(function (o) {
      return o.current;
    });
    this.el = el(
      'div',
      'screen dialog',
      '<div class="dialog-card"><h2>' +
        esc(options.title) +
        '</h2><div class="dialog-options scroll-y" data-scroll-pad="10" data-geo-ok><div class="scroll-inner">' +
        options.options
          .map(function (o, i) {
            var focusHere = hasCurrent ? o.current : i === 0;
            return (
              '<button class="btn big focusable choice' +
              (o.current ? ' current' : '') +
              '"' +
              (focusHere ? ' data-autofocus="1"' : '') +
              ' data-act="choose" data-value="' +
              esc(o.value) +
              '"><span>' +
              (o.swatch ? '<i class="swatch" style="background:' + esc(o.swatch) + '"></i>' : '') +
              esc(o.label) +
              '</span>' +
              (o.current ? CHECK_ICON : '') +
              '</button>'
            );
          })
          .join('') +
        '</div></div></div>'
    );
    bindActions(this);
  }

  DialogScreen.prototype.actions = {
    choose: function (node) {
      if (!this.options.multi) return this.close(node.getAttribute('data-value'));
      var checked = this.options.onToggle(node.getAttribute('data-value')) || [];
      var buttons = this.el.querySelectorAll('.choice');
      for (var i = 0; i < buttons.length; i++) {
        var on = checked.indexOf(buttons[i].getAttribute('data-value')) >= 0;
        buttons[i].classList.toggle('current', on);
        var check = buttons[i].querySelector('.choice-check');
        if (on && !check) buttons[i].insertAdjacentHTML('beforeend', CHECK_ICON);
        if (!on && check) check.parentNode.removeChild(check);
      }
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
