/* Spatial navigation for the remote's arrow keys.
   Any element with class "focusable" inside the current scope can take focus.

   Speed matters on TVs, so:
   - rows (".track") and grids (".grid-inner") move by neighbours, without measuring the screen;
   - only other cases fall back to a geometric search over the visible focusables;
   - scrolling is a CSS transform on the GPU (".track" sideways, ".scroll-inner" up/down),
     never the browser's smooth scrolling, which stutters on webOS.
   Rows remember their last focused card, like the big TV apps do. */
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
        // preventScroll: the browser would scroll the page natively (scrollTop), on top of
        // our transform, and the list would stay shifted off screen from then on
        try {
          node.focus({ preventScroll: true });
        } catch (e) {
          node.focus();
        }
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
      if (auto && auto.offsetParent !== null) {
        this.focus(auto);
        return;
      }
      var first = this.scope ? this.scope.querySelector('.focusable') : null;
      if (first && first.offsetParent === null) first = this.candidates()[0];
      this.focus(first);
    },

    move: function (direction) {
      var from = this.current;
      if (!from || !this.scope || !this.scope.contains(from)) {
        this.focusFirst();
        return true;
      }
      var fast = this.fastNext(from, direction);
      var target = fast === undefined ? this.findNext(from, direction) : fast;
      var fromBar = !!from.closest('.topbar');
      if (target && !fromBar && direction === 'up' && target.closest('.topbar')) {
        // Up into the top bar: to the screen's own tab (Home when it has none), not to whichever
        // button happens to sit above; Down later comes back to where we left the page.
        target = this.topbarEntry() || target;
        this.belowTopbar = from;
      }
      if (target) {
        this.focus(target);
        return true;
      }
      return false;
    },

    /** Whether the screen has something to focus before this row, outside the top bar. */
    hasContentAbove: function (row) {
      if (!this.scope) return false;
      var nodes = this.scope.querySelectorAll('.focusable');
      for (var i = 0; i < nodes.length; i++) {
        var node = nodes[i];
        if (row.contains(node) || node.closest('.topbar')) continue;
        if (!(row.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
        if (node.offsetParent !== null) return true;
      }
      return false;
    },

    /** Neighbour lookups for rows, grids and the top bar. undefined = "not handled here". */
    fastNext: function (from, direction) {
      var horizontal = direction === 'left' || direction === 'right';
      var track = from.closest('.track');
      var grid = from.closest('.grid-inner');

      if (track && horizontal) {
        return focusableSibling(from, direction === 'right' ? 'nextElementSibling' : 'previousElementSibling');
      }

      if (grid) {
        if (horizontal) return focusableSibling(from, direction === 'right' ? 'nextElementSibling' : 'previousElementSibling');
        var cards = grid.children;
        var index = Array.prototype.indexOf.call(cards, from);
        var columns = gridColumns(grid);
        if (direction === 'down') {
          if (index + columns < cards.length) return cards[index + columns];
          // last full row: go to the last card if it is on the next line
          var last = cards[cards.length - 1];
          return last && last.offsetTop > from.offsetTop ? last : null;
        }
        if (index - columns >= 0) return cards[index - columns];
        // top line: up to the active library filter (never measure mid-scroll)
        var activeChip = this.scope && this.scope.querySelector('.source-chips .chip.active');
        return activeChip || undefined;
      }

      // Library filters down: into the grid, to the first game.
      if (direction === 'down' && from.closest('.source-chips') && this.scope) {
        return this.scope.querySelector('.grid-inner .card') || null;
      }

      // Home rows: up/down goes to the adjacent row, back to the card that was focused there.
      var row = track ? track.closest('.row') : null;
      if (row && !horizontal) {
        var next = direction === 'down' ? row.nextElementSibling : row.previousElementSibling;
        while (next && !next.querySelector('.track')) next = direction === 'down' ? next.nextElementSibling : next.previousElementSibling;
        if (!next) {
          if (direction === 'down') return null;
          // Content above the rows (a game page's buttons and panels): find it on screen.
          if (this.hasContentAbove(row)) return undefined;
          // above the first row: the active tab of the top bar
          return this.topbarEntry() || undefined;
        }
        var nextTrack = next.querySelector('.track');
        if (nextTrack.lastFocused && nextTrack.contains(nextTrack.lastFocused)) return nextTrack.lastFocused;
        return nearestByX(nextTrack, from.offsetLeft - (track.translateX || 0));
      }

      // From the top bar down: back to where the page was left, else into the content,
      // without measuring every card.
      if (direction === 'down' && from.closest('.topbar') && this.scope) {
        var left = this.belowTopbar;
        if (left && this.scope.contains(left) && left.offsetParent !== null) return left;
        var chip = this.scope.querySelector('.library-filters .chip.active') || this.scope.querySelector('.library-filters .chip');
        if (chip) return chip;
        var firstTrack = this.scope.querySelector('.row .track');
        if (firstTrack) return (firstTrack.lastFocused && firstTrack.contains(firstTrack.lastFocused) && firstTrack.lastFocused) || firstTrack.querySelector('.focusable');
      }
      return undefined;
    },

    findNext: function (from, direction) {
      var rect = from.getBoundingClientRect();
      var fx = rect.left + rect.width / 2;
      var fy = rect.top + rect.height / 2;
      var horizontal = direction === 'left' || direction === 'right';
      var best = null;
      var bestScore = Infinity;
      var list = this.candidates();
      // Content that scrolls may be mid-animation (its on-screen position is not where it will
      // settle): from outside it, only "down" may enter it, and that has its own shortcuts.
      var fromScroller = from.closest('.scroll-y');
      var outsideScroller = !fromScroller;
      // Inside a scrolling page, up/down stays in the page while it has something that way:
      // what is scrolled off screen is still "next", even if the top bar looks closer.
      var stayIn = fromScroller && !horizontal;
      var bestOut = null;
      var bestOutScore = Infinity;

      for (var i = 0; i < list.length; i++) {
        var node = list[i];
        if (node === from) continue;
        if (outsideScroller && direction !== 'down' && node.closest('.scroll-y:not([data-geo-ok])')) continue;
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
          secondary = sideGap(r, rect, cx, fx);
        } else {
          if (r.bottom > rect.top + 4 && cy >= fy - 4) continue;
          primary = fy - cy;
          secondary = sideGap(r, rect, cx, fx);
        }
        if (primary <= 0) continue;
        if (horizontal) {
          var overlaps = r.bottom > rect.top + 4 && r.top < rect.bottom - 4;
          if (!overlaps) secondary += 2000;
        }
        var score = primary + secondary * (horizontal ? 3 : 1.5);
        if (stayIn && !fromScroller.contains(node)) {
          if (score < bestOutScore) {
            bestOutScore = score;
            bestOut = node;
          }
        } else if (score < bestScore) {
          bestScore = score;
          best = node;
        }
      }
      if (!best) best = bestOut;
      if (!best && stayIn && direction === 'up' && this.scope) {
        // Leaving the page upward and nothing measured above: the page is still scrolling (its
        // on-screen position can't be trusted), so take the top bar.
        best = this.topbarEntry();
      }

      if (best && !horizontal) {
        var track = best.closest('.track');
        if (track && track !== from.closest('.track') && track.lastFocused && track.contains(track.lastFocused)) {
          return track.lastFocused;
        }
      }
      return best;
    },

    /** Where Up lands in the top bar: the active tab, else Home. */
    topbarEntry: function () {
      if (!this.scope) return null;
      return (
        this.scope.querySelector('.topbar .pill.active') ||
        this.scope.querySelector('.topbar [data-act="home"]') ||
        this.scope.querySelector('.topbar .focusable')
      );
    },

    /** Brings the node into view by moving its row / its scroll container with a transform. */
    reveal: function (node) {
      var track = node.closest('.track');
      if (track) {
        var viewport = track.parentNode.clientWidth;
        var margin = 64;
        var x = track.translateX || 0;
        var left = node.offsetLeft;
        var right = left + node.offsetWidth;
        if (left - margin < x) x = left - margin;
        else if (right + margin > x + viewport) x = right + margin - viewport;
        var maxX = Math.max(0, track.scrollWidth - viewport);
        setTranslate(track, 'X', Math.max(0, Math.min(maxX, x)));
      }

      var scroller = node.closest('.scroll-y');
      var inner = scroller && scroller.querySelector('.scroll-inner');
      if (scroller && scroller.scrollTop) scroller.scrollTop = 0; // only the transform scrolls
      if (inner) {
        var block = node.closest('.row') || node;
        var top = offsetWithin(block, inner);
        var bottom = top + block.offsetHeight;
        var pad = Number(scroller.getAttribute('data-scroll-pad') || 40);
        var height = scroller.clientHeight;
        var y = inner.translateY || 0;
        if (scroller.hasAttribute('data-snap-rows') && node.closest('.row')) y = top - pad;
        else if (top - pad < y) y = top - pad;
        else if (bottom + pad > y + height) y = bottom + pad - height;
        // Going up to something that is visible with no scroll at all (e.g. the Play button
        // under a game page's logo): scroll all the way to the top, not just to that node.
        if (!scroller.hasAttribute('data-snap-rows') && y <= (inner.translateY || 0) && bottom + pad <= height) y = 0;
        var maxY = Math.max(0, inner.offsetHeight - height);
        setTranslate(inner, 'Y', Math.max(0, Math.min(maxY, y)));
      }
    },

    /** Distance from the top of a scroll container's content to the node (ignores the scroll). */
    offsetWithin: function (node, ancestor) {
      return offsetWithin(node, ancestor);
    },

    /** Back to the top of a scroll container (e.g. after changing a filter). */
    resetScroll: function (scroller) {
      var inner = scroller && scroller.querySelector('.scroll-inner');
      if (inner) setTranslate(inner, 'Y', 0);
    },

    clear: function () {
      if (this.current) this.current.classList.remove('focused');
      this.current = null;
    }
  };

  /**
   * Sideways distance for up/down moves: the gap between the two boxes (0 when they overlap),
   * so a wide block right above counts as right above, wherever its center is. The center
   * distance (or left-edge distance, so a wide block leads to the first item under it)
   * only breaks ties.
   */
  function sideGap(r, rect, cx, fx) {
    var gap = Math.max(0, r.left - rect.right, rect.left - r.right);
    // from a block much wider than the target (a description over buttons): its first item
    var tie = rect.width > r.width * 1.5 ? Math.abs(r.left - rect.left) : Math.min(Math.abs(cx - fx), Math.abs(r.left - rect.left));
    return gap + tie * 0.05;
  }

  function focusableSibling(node, step) {
    var next = node[step];
    while (next && !next.classList.contains('focusable')) next = next[step];
    return next || null;
  }

  function gridColumns(grid) {
    var cards = grid.children;
    if (!cards.length) return 1;
    var top = cards[0].offsetTop;
    var columns = 1;
    while (columns < cards.length && cards[columns].offsetTop === top) columns++;
    return columns;
  }

  /** Card of `track` whose on-screen left edge is closest to x. */
  function nearestByX(track, x) {
    var shift = track.translateX || 0;
    var best = null;
    var bestDistance = Infinity;
    var cards = track.children;
    for (var i = 0; i < cards.length; i++) {
      if (!cards[i].classList.contains('focusable')) continue;
      var distance = Math.abs(cards[i].offsetLeft - shift - x);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = cards[i];
      }
    }
    return best;
  }

  function offsetWithin(node, ancestor) {
    var top = 0;
    while (node && node !== ancestor) {
      top += node.offsetTop;
      node = node.offsetParent;
      if (node && !ancestor.contains(node)) break;
    }
    return top;
  }

  function setTranslate(element, axis, value) {
    var key = 'translate' + axis;
    if (Math.abs((element[key] || 0) - value) < 1) return;
    element[key] = value;
    element.style.transform = axis === 'X' ? 'translate3d(' + -value + 'px,0,0)' : 'translate3d(0,' + -value + 'px,0)';
  }

  PW.Nav = Nav;
})();
