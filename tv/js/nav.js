/* Spatial navigation for the remote's arrow keys.
   Any element with class "focusable" inside the current scope can take focus.
   Rows (".track") remember their last focused card, like the big TV apps do. */
(function () {
  'use strict';
  var PW = (window.PW = window.PW || {});

  var Nav = {
    scope: null,
    current: null,
    onFocus: null,

    setScope: function (element) {
      this.scope = element;
    },

    candidates: function () {
      if (!this.scope) return [];
      var all = this.scope.querySelectorAll('.focusable');
      var list = [];
      for (var i = 0; i < all.length; i++) {
        var node = all[i];
        if (node.disabled || node.offsetParent === null) continue;
        list.push(node);
      }
      return list;
    },

    focus: function (node, options) {
      if (!node) return;
      options = options || {};
      if (this.current && this.current !== node) this.current.classList.remove('focused');
      this.current = node;
      node.classList.add('focused');
      if (node.tagName === 'INPUT') {
        node.focus();
      } else {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
        try {
          node.focus({ preventScroll: true });
        } catch (e) {
          /* older engines */
        }
      }
      var track = node.closest('.track');
      if (track) track.lastFocused = node;
      if (!options.noScroll) this.reveal(node);
      if (typeof node.onNavFocus === 'function') node.onNavFocus();
      if (this.onFocus) this.onFocus(node);
    },

    focusFirst: function (preferred) {
      if (preferred && this.scope && this.scope.contains(preferred) && preferred.offsetParent !== null) {
        this.focus(preferred);
        return;
      }
      var auto = this.scope ? this.scope.querySelector('.focusable[data-autofocus]') : null;
      var list = this.candidates();
      this.focus(auto && auto.offsetParent !== null ? auto : list[0]);
    },

    move: function (direction) {
      var from = this.current;
      if (!from || !this.scope || !this.scope.contains(from)) {
        this.focusFirst();
        return true;
      }
      var target = this.findNext(from, direction);
      if (target) {
        this.focus(target);
        return true;
      }
      return false;
    },

    findNext: function (from, direction) {
      var rect = from.getBoundingClientRect();
      var fx = rect.left + rect.width / 2;
      var fy = rect.top + rect.height / 2;
      var horizontal = direction === 'left' || direction === 'right';
      var best = null;
      var bestScore = Infinity;
      var fromTrack = from.closest('.track');
      var list = this.candidates();

      for (var i = 0; i < list.length; i++) {
        var node = list[i];
        if (node === from) continue;
        var r = node.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        var primary;
        var secondary;
        if (direction === 'right') {
          if (r.left < rect.right - 4 && cx <= fx + 4) continue;
          primary = cx - fx;
          secondary = Math.abs(cy - fy);
        } else if (direction === 'left') {
          if (r.right > rect.left + 4 && cx >= fx - 4) continue;
          primary = fx - cx;
          secondary = Math.abs(cy - fy);
        } else if (direction === 'down') {
          if (r.top < rect.bottom - 4 && cy <= fy + 4) continue;
          primary = cy - fy;
          secondary = Math.abs(cx - fx);
        } else {
          if (r.bottom > rect.top + 4 && cy >= fy - 4) continue;
          primary = fy - cy;
          secondary = Math.abs(cx - fx);
        }
        if (primary <= 0) continue;
        // Horizontal moves stay in the same line whenever possible.
        if (horizontal) {
          var overlaps = r.bottom > rect.top + 4 && r.top < rect.bottom - 4;
          if (!overlaps) secondary += 2000;
        }
        var score = primary + secondary * (horizontal ? 3 : 1.5);
        if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }

      // Entering another row vertically: go back to the card that was focused there before.
      if (best && !horizontal) {
        var track = best.closest('.track');
        if (track && track !== fromTrack && track.lastFocused && track.contains(track.lastFocused)) {
          return track.lastFocused;
        }
      }
      return best;
    },

    reveal: function (node) {
      var track = node.closest('.track');
      if (track) {
        var margin = 64;
        var left = node.offsetLeft;
        var right = left + node.offsetWidth;
        var target = track.scrollLeft;
        if (left - margin < track.scrollLeft) target = left - margin;
        else if (right + margin > track.scrollLeft + track.clientWidth) target = right + margin - track.clientWidth;
        smoothScroll(track, 'left', Math.max(0, target));
      }
      var scroller = node.closest('.scroll-y');
      if (scroller) {
        var block = node.closest('.row') || node;
        var top = offsetWithin(block, scroller);
        var bottom = top + block.offsetHeight;
        var pad = Number(scroller.getAttribute('data-scroll-pad') || 40);
        var targetTop = scroller.scrollTop;
        if (scroller.hasAttribute('data-snap-rows') && node.closest('.row')) {
          targetTop = top - pad;
        } else if (top - pad < scroller.scrollTop) {
          targetTop = top - pad;
        } else if (bottom + pad > scroller.scrollTop + scroller.clientHeight) {
          targetTop = bottom + pad - scroller.clientHeight;
        }
        smoothScroll(scroller, 'top', Math.max(0, targetTop));
      }
    },

    clear: function () {
      if (this.current) this.current.classList.remove('focused');
      this.current = null;
    }
  };

  function offsetWithin(node, ancestor) {
    var top = 0;
    while (node && node !== ancestor) {
      top += node.offsetTop;
      node = node.offsetParent;
      if (node && !ancestor.contains(node)) break;
    }
    return top;
  }

  function smoothScroll(element, axis, value) {
    if (Math.abs((axis === 'left' ? element.scrollLeft : element.scrollTop) - value) < 1) return;
    if (typeof element.scrollTo === 'function') {
      var options = { behavior: 'smooth' };
      options[axis] = value;
      element.scrollTo(options);
    } else if (axis === 'left') {
      element.scrollLeft = value;
    } else {
      element.scrollTop = value;
    }
  }

  PW.Nav = Nav;
})();
