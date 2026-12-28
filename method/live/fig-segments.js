/* S13, Simulate, Material (Method): a lath in short rod segments. Host: fig-segments. Needs figures.js, figures-live.js, figures-live.css.
   A lath of the v5 dome that goes over one lath and under the next: knots 14.7 cm apart, the centre line 4 mm up and 4 mm down
   (simulate/js/topology.js, buildPolylines), its points on the smooth line. Bending of a point: θ² / 2 l, l the mean of the two lengths. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, L = 147, A = 4, UP = 6;
  var z = function (s) { return A * Math.cos(Math.PI * s / L); };
  var points = function (n, spans) { var P = [], i; for (i = 0; i <= n * spans; i++) P.push([i * L / n, z(i * L / n)]); return P; };
  var turn = function (a, b, c) { return Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); };
  /** the bending of one stretch from knot to knot, against the smooth lath: over two stretches, one whole wave */
  var share = function (n) {
    var bend = function (m) { var P = points(m, 4), e = 0, i; for (i = m; i < 3 * m; i++) { var t = turn(P[i - 1], P[i], P[i + 1]), l = (Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])) / 2; e += t * t / 2 / l; } return e; };
    return bend(n) / bend(400);
  };
  var SH = [1, 2, 3, 4, 5, 6, 7, 8].map(share);
  var draw = function (stage, W, now) {
    var n = now.value, m = 16, k = (W - 2 * m) / (2 * L), top = 46, y0 = top + A * k * UP + 8, X = function (s) { return m + s * k; }, Y = function (v) { return y0 - v * k * UP; }, by = y0 + A * k * UP + 62, bh = 84, H = Math.round(by + bh + 26);
    var svg = own.svg(stage, W, H, 'A lath over and under, made of ' + n + ' straight rod segments between two knots, and how much of its bending that catches.'), i, C = [], P = points(n, 2);
    for (i = 0; i <= 120; i++) C.push([X(2 * L * i / 120), Y(z(2 * L * i / 120))]);
    svgEl('path', { class: 'wp-sg-soft', d: own.path(C) }, svg);
    var Q = P.map(function (p) { return [X(p[0]), Y(p[1])]; }); svgEl('path', { class: 'wp-sg-rod edge', d: own.path(Q), 'stroke-width': 8 }, svg); svgEl('path', { class: 'wp-sg-rod', d: own.path(Q), 'stroke-width': 6 }, svg);
    Q.forEach(function (q, j) { svgEl('circle', { class: 'wp-bk-node' + (j % n ? '' : ' knot'), cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: j % n ? 3 : 4.5 }, svg); });
    // the turn at the knot in the middle: the line before it goes on, dashed
    var a = Q[n - 1], b = Q[n], c = Q[n + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), e = Math.min(74, d * 0.9); svgEl('path', { class: 'wp-gp-ext', d: own.path([b, [b[0] + (b[0] - a[0]) / d * e, b[1] + (b[1] - a[1]) / d * e]]) }, svg);
    var g0 = Math.atan2(b[1] - a[1], b[0] - a[0]), g1 = Math.atan2(c[1] - b[1], c[0] - b[0]), R = e * 0.8, G = []; for (i = 0; i <= 12; i++) { var g = g0 + (g1 - g0) * i / 12; G.push([b[0] + R * Math.cos(g), b[1] + R * Math.sin(g)]); } svgEl('path', { class: 'wp-gp-turn', d: own.path(G) }, svg);
    own.text(svg, 'wp-own-t strong', b[0] + R + 8, b[1] + (W < 440 ? 17 : 5) + (g0 > 0.25 ? 6 : 0), (Math.abs(turn(P[n - 1], P[n], P[n + 1])) * 180 / Math.PI).toFixed(1) + '°');
    ['over', 'under', 'over'].forEach(function (t, j) { var q = Q[j * n]; own.text(svg, 'wp-own-t', q[0] + (j === 0 ? -4 : j === 2 ? 4 : 0), j === 1 ? q[1] + 24 : q[1] - 16, t, j === 0 ? 'start' : j === 2 ? 'end' : 'middle'); });
    // how much of the bending each number of rod segments catches
    var cw = Math.min(46, (W - 2 * m) / 8), x0 = W / 2 - 4 * cw; svgEl('path', { class: 'wp-ln-grid', d: 'M' + x0.toFixed(1) + ' ' + by + 'h' + (8 * cw).toFixed(1) }, svg); svgEl('path', { class: 'wp-ln-grid zero', d: 'M' + x0.toFixed(1) + ' ' + (by + bh) + 'h' + (8 * cw).toFixed(1) }, svg);
    own.text(svg, 'wp-own-t', x0, by - 8, 'bending caught, of the smooth lath’s 100 %');
    SH.forEach(function (s, j) { var on = j + 1 === n, x = x0 + j * cw + 4; svgEl('rect', { class: 'wp-sg-bar' + (on ? ' on' : ''), x: x.toFixed(1), y: (by + bh * (1 - s)).toFixed(1), width: (cw - 8).toFixed(1), height: (bh * s).toFixed(1), rx: 2 }, svg); own.text(svg, 'wp-own-t' + (on ? ' strong' : ''), x + (cw - 8) / 2, by + bh + 17, String(j + 1), 'middle'); });
  };
  own.start('segments', function () {
    own('segments', {
      cls: 'wp-sg', max: 640, draw: draw,
      slider: { label: 'rod segments', min: 1, max: 8, step: 1, value: 4, text: function (v) { return String(v); } },
      read: function (now) { return ['each <b>' + (14.7 / now.value).toFixed(1) + '&nbsp;cm</b> long', '<b>' + Math.round(100 * SH[now.value - 1]) + ' %</b> of the bending']; },
      lead: 'A lath in short rod segments.', caption: 'One lath of the dome over, under and over, 29.4 cm of it, drawn six times as high. A rod segment stays straight. All bending sits in the turn from one to the next. With too few of them part of the bending is missed. The dome uses 4 from knot to knot.'
    });
  });
})();
