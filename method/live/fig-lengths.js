/* A15, Assemble, Discretise: how many pieces the snowman needs at each lath length, by the weaving order and at the least. Host: fig-lengths.
   Needs figures.js, own-kit.js, own-kit.css, data/snowman-lengths.js (Assemble's planner at 49 lengths, source/asm_lengths.cjs). */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, D = window.WeavePagesData || {};
  own.start('lengths', function () {
    var T = D.snowmanLengths; if (!T) throw new Error('data/snowman-lengths.js');
    var rows = T.rows, first = rows[0][0], last = rows[rows.length - 1][0], least = rows[rows.length - 1][1][0], suits = rows.filter(function (r) { return r[1][0] === least; })[0];
    var rowAt = function (L) { return rows.reduce(function (b, r) { return Math.abs(r[0] - L) < Math.abs(b[0] - L) ? r : b; }); }, pc = function (v) { return Math.round(v) + '\u00a0%'; };
    var api = null;
    var draw = function (stage, W, now) {
      var narrow = W < 460, l = 30, r = narrow ? 8 : 14, t = 26, b = 40, H = narrow ? 250 : 300, X = function (v) { return l + (v - first) / (last - first) * (W - l - r); }, Y = function (v) { return H - b - v / 60 * (H - t - b); }, f = function (v) { return v.toFixed(1); };
      var svg = own.svg(stage, W, H, 'Pieces against lath length for the snowman. By the weaving order they fall from ' + rows[0][1][0] + ' at ' + first + ' cm to ' + least + ' at ' + suits[0] + ' cm and stay there; the fewest the length allows falls on to ' + rows[rows.length - 1][2][0] + '.');
      var ax = svgEl('g', { class: 'wp-chart-axis' }, svg);
      [0, 20, 40, 60].forEach(function (v) { svgEl('path', { class: 'wp-ln-grid', d: 'M' + l + ' ' + f(Y(v)) + 'H' + (W - r) }, svg); own.text(ax, '', l - 7, Y(v) + 4, String(v), 'end'); });
      [50, 100, 150, 200, 250].forEach(function (v) { own.text(ax, '', X(v), H - b + 17, String(v), 'middle'); });
      own.text(ax, 'name', 0, 11, 'pieces'); own.text(ax, 'name', W - r, H - 4, 'lath length, cm', 'end');
      var line = function (k, cls) { var d = ''; rows.forEach(function (q, i) { d += (i ? 'H' + f(X(q[0])) + 'V' : 'M' + f(X(q[0])) + ' ') + f(Y(q[k][0])); }); svgEl('path', { class: 'wp-ln ' + cls, d: d }, svg); };
      var q = rowAt(now.value), x = X(q[0]);
      svgEl('path', { class: 'wp-ln-at', d: 'M' + f(x) + ' ' + f(Y(q[1][0])) + 'V' + (H - b) }, svg);
      line(2, 'least'); line(1, 'order');
      own.text(svg, 'wp-ln-t order', W - r, Y(least) - 9, 'by the weaving order', 'end'); own.text(svg, 'wp-ln-t', W - r, Y(rows[rows.length - 1][2][0]) + (narrow ? 17 : 17), narrow ? 'the fewest possible' : 'the fewest the length allows', 'end');
      // the length that suits
      var sx = X(suits[0]), sy = Y(least); svgEl('path', { class: 'wp-ln-lead', d: 'M' + f(sx) + ' ' + f(sy - 7) + 'V' + f(Y(narrow ? 50 : 46)) }, svg); svgEl('circle', { class: 'wp-ln-suits', cx: f(sx), cy: f(sy), r: 6 }, svg);
      own.text(svg, 'wp-ln-t strong', sx + 6, Y(narrow ? 50 : 46) + 5, suits[0] + '\u00a0cm: long enough');
      [[1, 'order'], [2, 'least']].forEach(function (k) { svgEl('circle', { class: 'wp-ln-dot ' + k[1], cx: f(x), cy: f(Y(q[k[0]][0])), r: 4.5 }, svg); });
      // the chart itself can be dragged
      var hit = svgEl('rect', { class: 'wp-ln-hit', x: l, y: t, width: W - l - r, height: H - t - b }, svg), go = function (e) { var v = first + (e.clientX - svg.getBoundingClientRect().left - l) / (W - l - r) * (last - first); if (api) api.set(Math.max(first, Math.min(last, Math.round(v / 5) * 5))); };
      hit.addEventListener('pointerdown', function (e) { e.preventDefault(); go(e); var mv = function (ev) { go(ev); }, up = function () { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); });
    };
    api = own('lengths', {
      cls: 'wp-lnf', max: 640, draw: draw,
      slider: { label: 'lath length', min: first, max: last, step: 5, value: 100, text: function (v) { return v + ' cm'; } },
      read: function (now) { var q = rowAt(now.value); var cells = function (name, v) { return [name, '<b>' + v[0] + '</b> pieces', v[1] + ' laths', pc(v[2]) + ' offcut']; }; return cells('weaving order', q[1]).concat(cells('the fewest', q[2])); },
      lead: 'For the snowman a lath of ' + suits[0] + ' cm is long enough.', caption: 'By the weaving order a longer lath saves no joint from there on: the plan cuts a strand where the work comes back to it from far off, not where the lath ends.'
    });
  });
})();
