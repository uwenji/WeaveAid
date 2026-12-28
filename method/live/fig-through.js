/* S3, Simulate, Contact (Method): why laths do not pass through each other. Host: fig-through. Needs figures.js, own-kit.js, own-kit.css.
   The same push, two rules for the side B is pushed to: read anew from where the laths are (left), or kept from the step before (right, the
   solver's: simulate/js/solver_cpu.js, PolylineContact.apply, st.nPrev). Section and strength of the v5 dome: 20 × 8 mm, 230 N a mm. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, w = 20, h = 8, D = 8, DEEP = -4.8, KN = 230, T1 = 30;
  var ease = function (t) { return t * t * (3 - 2 * t); };
  /** where B's centre line stands over A's, in mm, at the moment t (0 … 100) */
  var at = function (t, kept) { if (t <= T1) return D + (DEEP - D) * ease(t / T1); var end = kept ? D : -D; return DEEP + (end - DEEP) * ease(Math.min(1, (t - T1) / (92 - T1))); };
  /** the push on B: how far the sections overlap, seen from the side the rule takes B to be on */
  var push = function (g, kept) { var side = kept || g >= 0 ? 1 : -1, p = D - side * g; return { side: side, p: Math.max(0, p) }; };
  var kN = function (n) { return n < 50 ? '0 N' : n < 1000 ? Math.round(n / 10) * 10 + ' N' : (n / 1000).toFixed(1) + ' kN'; };

  var draw = function (stage, W, now) {
    var small = W < 440, gap = small ? 14 : 34, pw = (W - gap) / 2, k = Math.min(8.4, pw / 32), top = small ? 48 : 34, y0 = top + (h * 1.5 + 2.4) * k, H = Math.round(y0 + (h * 1.5 + 1.2) * k + 40);
    var svg = own.svg(stage, W, H, 'Two laths that were pushed into each other, under two rules. Left lath B ends under lath A, right it comes back on top.');
    [false, true].forEach(function (kept, i) {
      var x0 = i * (pw + gap), cx = x0 + pw * 0.46, g = at(now.value, kept), f = push(g, kept), Y = function (y) { return y0 - y * k; };
      var name = kept ? ['the side is kept', 'from the step before'] : ['the side is read anew', 'at every step'];
      if (small) { own.text(svg, 'wp-cuts-name', x0 + pw / 2, 14, name[0], 'middle'); own.text(svg, 'wp-cuts-name', x0 + pw / 2, 31, name[1], 'middle'); } else own.text(svg, 'wp-cuts-name', x0 + pw / 2, 14, name.join(' '), 'middle');
      svgEl('rect', { class: 'wp-gp-a', x: x0.toFixed(1), y: Y(h / 2).toFixed(1), width: pw.toFixed(1), height: (h * k).toFixed(1) }, svg);
      svgEl('rect', { class: 'wp-tr-was', x: (cx - w / 2 * k).toFixed(1), y: Y(D + h / 2).toFixed(1), width: (w * k).toFixed(1), height: (h * k).toFixed(1) }, svg);
      svgEl('rect', { class: 'wp-gp-b wp-tr-b', x: (cx - w / 2 * k).toFixed(1), y: Y(g + h / 2).toFixed(1), width: (w * k).toFixed(1), height: (h * k).toFixed(1) }, svg);
      svgEl('path', { class: 'wp-gp-axis', d: 'M' + x0.toFixed(1) + ' ' + Y(0).toFixed(1) + 'h' + pw.toFixed(1) }, svg);
      own.text(svg, 'wp-tr-in', cx - w / 2 * k + 7, Y(g) + 4, 'B'); own.text(svg, 'wp-own-t strong wp-gp-in', x0 + pw - 7, Y(0) - 7, 'A', 'end');
      if (f.p > 0.05) { var l = (3.4 + f.p * 0.62) * k, y = Y(g); ['halo', f.side > 0 ? 'up' : 'down'].forEach(function (c) { own.arrow(svg, 'wp-tr-push ' + c, [cx + 1.5 * k, y], [cx + 1.5 * k, y - f.side * l], small ? 10 : 13); }); }
      svgEl('circle', { class: 'wp-gp-centre', cx: (cx + 1.5 * k).toFixed(1), cy: Y(g).toFixed(1), r: 3 }, svg);
      own.text(svg, 'wp-tr-say' + (now.value >= 92 && !kept ? ' bad' : ''), x0 + pw / 2, H - 8, now.value >= 92 ? (kept ? 'back on top' : 'B lies under A') : f.p < 0.05 ? 'B rests on A' : 'pushed ' + (f.side > 0 ? 'up' : 'down') + ', ' + kN(f.p * KN), 'middle');
    });
  };

  own.start('through', function () {
    own('through', {
      cls: 'wp-tr', max: 640, draw: draw,
      slider: { label: 'the push', min: 0, max: 100, step: 1, value: 36, play: 45, text: function (v) { return v <= 0 ? 'before' : v <= T1 ? 'pushed in' : v < 92 ? 'let go' : 'at rest'; }, ticks: [[0, 'before'], [T1, 'pushed too far'], [100, 'at rest again']] },
      lead: 'Over stays over.', caption: 'A step far too large takes lath B past the middle of lath A. A rule that reads the side anew now pushes B out below. Simulate keeps the side: the deeper B goes, the harder it is pushed back up.'
    });
  });
})();
