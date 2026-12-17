/* HuntYourTrack · the sub bar a catalogue list carries.
 *
 * One chip per group of the list, the group's own count on the chip, and a press that shows that
 * group: the list is divided into the groups its content already has, and the bar chooses which of
 * them the reader is looking at. An "All" chip puts the whole list back.
 *
 * It used to navigate instead - press a chip and the page scrolled to that group's section - and
 * that is why this file no longer carries a scroll-spy. The spy marked the last section whose
 * heading had passed the strip while the jump landed the heading below it, so the pressed chip and
 * the highlighted chip disagreed; and because the groups are contiguous, reaching a group meant
 * drawing every row before it - on courses the second chip needed 3,850 cards and had not finished
 * after 115 seconds. Selecting a group draws that group's rows from its top and nothing else, so
 * neither problem exists rather than being fixed. It is also the shape the admin console's own sub
 * bar already uses: one view at a time, because these are different questions.
 *
 * The styling lives in css/catalog-stream.css. The strip's top is measured from the page header at
 * runtime, so it sits flush under the bar at every width instead of on a guessed offset.
 */
(function (window, document) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
    });
  }
  function fmt(n) { return Number(n || 0).toLocaleString(); }

  function mount(host, opts) {
    if (!host) return null;
    opts = opts || {};
    var onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
    var groups = [];
    var selected = null;

    host.classList.add('hyt-subbar');
    if (opts.label) host.setAttribute('aria-label', opts.label);
    host.setAttribute('role', 'tablist');

    /* The chips live in a row inside the strip, and the row is what scrolls. The strip itself is
       an opaque frame around it: the edge that has more chips fades the row into the strip's own
       colour, and a fade painted on the strip would have faded its background too, letting the
       card underneath show through the last forty pixels of the bar. */
    var row = document.createElement('div');
    row.className = 'hyt-subbar-row';
    host.appendChild(row);

    function chips() {
      return Array.prototype.slice.call(row.querySelectorAll('[data-subbar-group]'));
    }

    /* The strip's top: the page's own header, measured, not assumed. The header is sticky, so its
       bottom is the same number at rest and after a scroll - which is the number the strip needs.
       It sits at that number exactly, with no gap: a gap between two sticky layers is a slot the
       page scrolls through, and what a reader sees there is a line of card titles cut through the
       middle of the letters. */
    var placedAt = -1;
    function place() {
      var nav = document.querySelector('.landing-nav');
      var top = 8;
      if (nav) {
        var box = nav.getBoundingClientRect();
        if (box.height) top = Math.max(0, Math.round(box.bottom));
      }
      if (top === placedAt) return;
      placedAt = top;
      host.style.setProperty('--hyt-subbar-top', top + 'px');
      var head = document.documentElement;
      if (head) head.style.setProperty('--hyt-subbar-top', top + 'px');
    }

    /* Which side of the strip has more chips than it can show, so the stylesheet can fade the edge
       that has more instead of slicing a chip mid-word at the column edge. */
    function edges() {
      var more = row.scrollWidth - row.clientWidth;
      var atStart = row.scrollLeft <= 1;
      var atEnd = row.scrollLeft >= more - 1;
      host.dataset.edge = more <= 1 ? 'none' : (atStart ? 'end' : (atEnd ? 'start' : 'both'));
    }

    function mark() {
      chips().forEach(function (b) {
        var key = b.getAttribute('data-subbar-group');
        var on = (key === '' && !selected) || (key !== '' && key === selected);
        if (on) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    }

    function reveal(key) {
      var chip = chips().filter(function (b) { return b.getAttribute('data-subbar-group') === (key || ''); })[0];
      if (!chip) return;
      var left = chip.offsetLeft - 8;
      if (left < row.scrollLeft || chip.offsetLeft + chip.offsetWidth > row.scrollLeft + row.clientWidth) {
        row.scrollLeft = Math.max(0, left);
      }
    }

    function onClick(event) {
      var chip = event.target && event.target.closest ? event.target.closest('[data-subbar-group]') : null;
      if (!chip || !host.contains(chip)) return;
      event.preventDefault();
      var key = chip.getAttribute('data-subbar-group') || null;
      /* A press on the chip that is already on clears it: the chip made the choice, so the chip
         takes it back, and the All chip is not the only way out of a filter. */
      if (key === selected) key = null;
      selected = key;
      mark();
      reveal(key);
      if (onSelect) onSelect(key);
    }

    /* groups: [{key, label, count}]. `selected` is the key of the group on screen, or null for the
       whole list. The All chip is drawn only when there is more than one group to choose between -
       a list that is one group needs no chooser, and the strip hides itself entirely. */
    function render(list, chosen) {
      groups = (list || []).filter(function (g) { return g && g.key != null; });
      selected = chosen || null;
      var total = groups.reduce(function (n, g) { return n + (Number(g.count) || 0); }, 0);
      var html = '<button type="button" class="hyt-subbar-chip hyt-subbar-all" data-subbar-group=""'
        + (selected ? '' : ' aria-current="true"') + '>All <em>' + fmt(total) + '</em></button>';
      html += groups.map(function (g) {
        return '<button type="button" class="hyt-subbar-chip" data-subbar-group="' + esc(g.key) + '"'
          + (g.key === selected ? ' aria-current="true"' : '') + '>'
          + esc(g.label) + ' <em>' + fmt(g.count) + '</em></button>';
      }).join('');
      row.innerHTML = html;
      /* A strip with one group is no chooser - but when that group is the one on screen the strip
         is not a list of choices, it is the answer, and it is where the reader pressed to get here.
         It stays, carrying the group that is on and the All chip that puts it back, so the way out
         of a filter is in the place the filter was made rather than in a drawer. */
      host.hidden = groups.length < 2 && !selected;
      place();
      edges();
    }

    row.addEventListener('click', onClick);
    row.addEventListener('scroll', edges, { passive: true });
    window.addEventListener('resize', function () { place(); edges(); });

    place();
    return {
      render: render,
      place: place,
      selected: function () { return selected; },
      groups: function () { return groups.slice(); }
    };
  }

  window.HYT_SUBBAR = { mount: mount };
})(window, document);
