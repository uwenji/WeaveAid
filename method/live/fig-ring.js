/* M6, Model, Singular (Method): how the direction field chooses the number of neighbours at a tip. Host: fig-ring. Needs figures.js, own-kit.js, own-kit.css.
   The tip lacks the angle Ω. Laid flat, its surface is a sheet with the gap Ω; the two edges of the gap are one line on the surface. A direction that keeps its place in the
   sheet arrives turned by Ω. The six-armed cross fits again after a turn of 60° · m, so it has to turn 60° m − Ω on the way round; the smoothest field takes the m that leaves the least,
   and the tip gets 6 − m neighbours (Tri-Weave-Lattice-Equations.html, sections 3 and 4). */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, PI = Math.PI, RAD = PI / 180, COUNT = 18, RING = 0.72, ARM = 0.115;
  var pick = function (O) { var m = Math.round(O / 60 - 1e-6); return { m: m, turn: 60 * m - O, n: 6 - m }; };
  var draw = function (stage, W, now) {
    var O = now.value, c = pick(O), half = W / 2, gap = W < 420 ? 6 : 16, bw = half - gap, R = Math.min(bw / 2.1, 132), cy = 26 + R, H = Math.round(2 * R + 34), L = (360 - O) * RAD, a0 = O * RAD / 2;
    var svg = own.svg(stage, W, H, 'A tip that lacks ' + O + ' degrees, laid flat and closed, with a ring of six-armed crosses round it. The tip gets ' + c.n + ' neighbours.');
    own.text(svg, 'wp-cuts-name dim', half - gap - bw / 2, 13, 'laid flat', 'middle'); own.text(svg, 'wp-cuts-name dim', half + gap + bw / 2, 13, 'closed', 'middle');
    var cross = function (S, r, t, dir, cls) {                                  // S(radius, angle in the sheet) → px; the arms are drawn in the sheet and carried over
      var x = r * Math.cos(t), y = r * Math.sin(t), d = ''; for (var k = 0; k < 3; k++) { var f = dir + k * PI / 3, P = [-1, 1].map(function (s) { var X = x + s * ARM * Math.cos(f), Y = y + s * ARM * Math.sin(f), an = Math.atan2(Y, X); while (an < t - PI) an += 2 * PI; while (an > t + PI) an -= 2 * PI; return S(Math.hypot(X, Y), an); }); d += own.path(P); }
      svgEl('path', { class: 'wp-rg-cross ' + cls, d: d }, svg);
    };
    var dirAt = function (t) { return t0dir + c.turn * RAD * (t - a0) / L; }, t0dir = a0;            // the first cross lies along the edge of the gap
    // ---- laid flat, the gap to the right
    var cx = half - gap - bw / 2, F = function (r, t) { return [cx + R * r * Math.cos(t), cy - R * r * Math.sin(t)]; }, p0 = F(1, a0), p1 = F(1, a0 + L);
    if (O > 0) { svgEl('path', { class: 'wp-rg-sheet', d: 'M' + cx.toFixed(1) + ' ' + cy.toFixed(1) + 'L' + p0.map(function (v) { return v.toFixed(1); }).join(' ') + 'A' + R.toFixed(1) + ' ' + R.toFixed(1) + ' 0 ' + (L > PI ? 1 : 0) + ' 0 ' + p1.map(function (v) { return v.toFixed(1); }).join(' ') + 'Z' }, svg);
      svgEl('path', { class: 'wp-rg-gone', d: 'M' + p1.map(function (v) { return v.toFixed(1); }).join(' ') + 'A' + R.toFixed(1) + ' ' + R.toFixed(1) + ' 0 ' + (O > 180 ? 1 : 0) + ' 0 ' + p0.map(function (v) { return v.toFixed(1); }).join(' ') }, svg);
    } else svgEl('circle', { class: 'wp-rg-sheet', cx: cx, cy: cy, r: R }, svg);
    var arc = function (S, from, to, cls) { var P = []; for (var i = 0; i <= 60; i++) P.push(S(RING, from + (to - from) * i / 60)); svgEl('path', { class: cls, d: own.path(P) }, svg); };
    arc(F, a0, a0 + L, 'wp-rg-ring');
    var n = Math.max(7, Math.round(COUNT * L / (2 * PI))), i, t;
    if (c.turn) for (i = 1; i <= n; i++) cross(F, RING, a0 + L * i / n, t0dir, 'ghost');
    for (i = 0; i < n + (O > 0 ? 1 : 0); i++) { t = a0 + L * i / n; cross(F, RING, t, dirAt(t), O > 0 && (i === 0 || i === n) ? 'edge' : ''); }
    if (O > 0) [a0, a0 + L].forEach(function (t) { svgEl('path', { class: 'wp-cv-cut', d: own.path([F(0, t), F(1, t)]) }, svg); });
    if (O >= 25) { var q = F(0.33, 0); own.text(svg, 'wp-own-t strong', q[0] + (O < 60 ? 0.34 * R : 0), q[1] + 4, 'Ω', 'middle'); }
    var disc = function (x, y) { var r = W < 420 ? 9.5 : 12, g = svgEl('g', { class: 'wp-cv-disc v' + c.n }, svg); svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r }, g); own.text(g, '', x, y + r * 0.37, String(c.n), 'middle'); };
    disc(cx, cy);
    // ---- closed: a cone, the seam to the front
    var s = L / (2 * PI), h = Math.sqrt(Math.max(0, 1 - s * s)), el = 0.6, ox = half + gap + bw / 2, base = function (r, t) { var f = (t - a0) / s - PI / 2 + 0.3; return [r * s * Math.cos(f), r * s * Math.sin(f), -r * h]; };
    var y2 = function (r, t) { var p = base(r, t); return p[1] * Math.sin(el) + p[2] * Math.cos(el); }, lo = 1e9, hi = -1e9; for (i = 0; i <= 90; i++) { var yy = y2(1, a0 + L * i / 90); lo = Math.min(lo, yy); hi = Math.max(hi, yy); } hi = Math.max(hi, 0); var mid = (lo + hi) / 2;
    var G = function (r, t) { var p = base(r, t); return [ox + R * p[0], cy - R * (y2(r, t) - mid)]; };
    var seen = function (r, t) { var p = base(r, t), f = Math.atan2(p[1], p[0]); return h * Math.cos(f) * 0 + h * Math.sin(f) * -Math.cos(el) + s * Math.sin(el) > 0.02; };   // the normal of the cone against the eye
    var rim = []; for (i = 0; i < 120; i++) rim.push(G(1, a0 + L * i / 120)); var tip = G(0, a0);
    var hull = rim.concat([tip]).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }), cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, half1 = function (P) { var O2 = []; P.forEach(function (p) { while (O2.length > 1 && cr(O2[O2.length - 2], O2[O2.length - 1], p) <= 0) O2.pop(); O2.push(p); }); O2.pop(); return O2; };
    svgEl('path', { class: 'wp-rg-sheet', d: own.path(half1(hull).concat(half1(hull.slice().reverse())), true) }, svg);
    var run = []; for (i = 0; i <= 120; i++) { t = a0 + L * i / 120; if (seen(RING, t)) run.push(G(RING, t)); else if (run.length) { if (run.length > 1) svgEl('path', { class: 'wp-rg-ring', d: own.path(run) }, svg); run = []; } } if (run.length > 1) svgEl('path', { class: 'wp-rg-ring', d: own.path(run) }, svg);
    if (O > 0) svgEl('path', { class: 'wp-cv-cut', d: own.path([G(0, a0), G(1, a0)]) }, svg);
    for (i = 0; i < n; i++) { t = a0 + L * i / n; if (seen(RING, t)) cross(G, RING, t, dirAt(t), O > 0 && i === 0 ? 'edge' : ''); }
    disc(tip[0], tip[1]);
  };
  own.start('ring', function () {
    own('ring', {
      cls: 'wp-rg', max: 620, sketch: true, draw: draw,
      slider: { label: 'the angle the tip lacks, <span class="m">Ω</span>', min: 0, max: 200, step: 5, value: 100, text: function (v) { return v + '°'; }, ticks: [[60, '60°: a 5'], [100, '100°'], [120, '120°: a 4'], [180, '180°: a 3']] },
      read: function (now) { var c = pick(now.value); return ['nearest: ' + c.m + ' × 60° = ' + 60 * c.m + '°', 'left to turn <b>' + Math.abs(c.turn) + '°</b>', '6 − ' + c.m + ' = <b>' + c.n + '</b> neighbours']; },
      lead: 'The tip takes the number that leaves the least turning.', caption: 'A cross of six arms fits itself again after 60°. Where Ω is no multiple of 60°, the crosses share out the rest on their way round; the pale ones have not turned.'
    });
  });
})();
