/* S15, Simulate, Contact (Method, in the fold): dents that grip. Host: fig-dent. Needs figures.js, figures-live.js, figures-live.css.
   simulate/js/solver_cpu.js, PolylineContact._seatUpdate (depth), _seatFriction (grip, at most ten times μ), _walls (the wall follows the face of
   the lath that cut it). A knot of the v5 dome with a middling push, 350 N; laths at 59°; fc90 800 N/cm²; both laths tipped alike. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, RAD = Math.PI / 180, FN = 350, FC = 8, MU = 0.35, KT = 230, SIN = Math.sin(1.03), X = 8;
  var dent = function (deg) { var f = deg * RAD, s = Math.sin(f) * Math.cos(f), d = Math.sqrt(FN / FC * SIN * s * s), t = Math.tan(f), m = Math.min(MU * t < 1 ? (MU + t) / (1 - MU * t) : 10 * MU, 10 * MU); return { f: f, d: d, t: t, F: m * FN, x0: m * FN / KT, out: m * FN / KT + d / t }; };
  var force = function (x, g) { return x < g.x0 ? KT * x : x < g.out ? g.F : MU * FN; };
  var draw = function (stage, W, now) {
    var g = dent(+now.choice), x = now.value, wide = W >= 560, lw = wide ? W * 0.46 : W, k = lw / 13.5, ys = 6 * k + 18, lh = ys + 2.6 * k, H1 = Math.round(lh + 4), gx = wide ? lw + 58 : 44, gw = W - gx - 14, gy = wide ? 24 : H1 + 34, gh = wide ? H1 - 66 : 140, H = Math.round(wide ? H1 : gy + gh + 40);
    var svg = own.svg(stage, W, H, 'The edge of a tipped lath in the dent it has pressed, and the force it takes to pull it out.'), cx = 2.6 * k, id = 'dn' + Math.round(W);
    var defs = svgEl('defs', null, svg), cp = svgEl('clipPath', { id: id }, defs); svgEl('rect', { x: 0, y: 0, width: lw.toFixed(1), height: lh.toFixed(1), rx: 4 }, cp); var G = svgEl('g', { 'clip-path': 'url(#' + id + ')' }, svg);
    var L = cx - g.d * g.t * k, R = cx + g.d / g.t * k; svgEl('path', { class: 'wp-gp-a', d: 'M-4 ' + ys.toFixed(1) + 'L' + L.toFixed(1) + ' ' + ys.toFixed(1) + 'L' + cx.toFixed(1) + ' ' + (ys + g.d * k).toFixed(1) + 'L' + R.toFixed(1) + ' ' + ys.toFixed(1) + 'L' + (lw + 4).toFixed(1) + ' ' + ys.toFixed(1) + 'V' + (lh + 4).toFixed(1) + 'H-4Z' }, G);
    svgEl('path', { class: 'wp-dn-was', d: 'M' + L.toFixed(1) + ' ' + ys.toFixed(1) + 'H' + R.toFixed(1) }, G);
    var c = Math.max(0, x - g.x0), up = Math.min(c * g.t, g.d), e = [cx + c * k, ys + (g.d - up) * k], ur = [Math.cos(g.f), -Math.sin(g.f)], ul = [-Math.sin(g.f), -Math.cos(g.f)], q = function (a, b) { return [e[0] + (a * ur[0] + b * ul[0]) * k, e[1] + (a * ur[1] + b * ul[1]) * k]; };
    svgEl('path', { class: 'wp-gp-b', d: own.path([q(0, 0), q(20, 0), q(20, 8), q(0, 8)], true) }, G); own.text(G, 'wp-own-t strong wp-gp-in', 9, lh - 9, 'lath A'); own.text(G, 'wp-tr-in', q(1, 3.4)[0] + 4, q(1, 3.4)[1], 'lath B');
    var F = force(x, g), p = q(4.4, 1.9); p[0] = Math.min(p[0], lw - 24 - F * 0.24); if (F > 6) own.arrow(G, 'wp-tr-push', p, [p[0] + (10 + F * 0.24), p[1]], 11);
    var hi = 300, xx = function (a) { return gx + a / X * gw; }, yy = function (f) { return gy + (1 - f / hi) * gh; };
    [0, 100, 200, 300].forEach(function (f) { svgEl('path', { class: 'wp-ln-grid' + (f ? '' : ' zero'), d: 'M' + gx + ' ' + yy(f).toFixed(1) + 'h' + gw.toFixed(1) }, svg); own.text(svg, 'wp-own-t', gx - 6, yy(f) + 4, f === 300 ? '300 N' : String(f), 'end'); });
    svgEl('path', { class: 'wp-ln-lead', d: 'M' + gx + ' ' + yy(MU * FN).toFixed(1) + 'h' + gw.toFixed(1) }, svg); own.text(svg, 'wp-own-t', gx + gw, yy(MU * FN) + 17, 'friction alone, 122 N', 'end'); [0, 2, 4, 6, 8].forEach(function (a) { own.text(svg, 'wp-own-t', xx(a), gy + gh + 17, a === 8 ? '8 mm' : String(a), 'middle'); });
    var run = function (to, cls) { var P = [], a; for (a = 0; a <= to + 1e-9; a += 0.05) P.push([xx(a), yy(force(a, g))]); if (P.length > 1) svgEl('path', { class: 'wp-gp-line ' + cls, d: own.path(P) }, svg); }; run(X, 'wp-dn-all'); run(x, 'lever');
    own.text(svg, 'wp-own-t strong', xx(Math.min(g.out, X)) - 2, yy(g.F) - 10, Math.round(g.F) + ' N', 'end'); svgEl('circle', { class: 'wp-ln-dot wp-gp-dot lever', cx: xx(x).toFixed(1), cy: yy(F).toFixed(1), r: 5 }, svg);
  };
  own.start('dent', function () {
    own('dent', {
      cls: 'wp-dn', max: 700, draw: draw,
      choice: { label: 'tipped by', options: [['5', '5°'], ['10', '10°'], ['20', '20°']], value: '10' },
      slider: { label: 'pulled by', min: 0, max: X, step: 0.05, value: 2, play: 40, text: function (v) { return (+v).toFixed(1) + ' mm'; } },
      read: function (now) { var g = dent(+now.choice), x = now.value; return ['dent <b>' + g.d.toFixed(1) + '&nbsp;mm</b> deep', x < g.x0 ? 'it <b>holds</b>' : x < g.out ? 'it <b>climbs</b> the wall' : 'it is <b>out</b>']; },
      lead: 'Dents that grip.', caption: 'The edge of lath B in the dent it has pressed into lath A, under a push of 350 N. To pull it out it has to climb the wall, and that takes more than friction. Out of the dent only friction is left. The more the lath is tipped, the deeper the dent and the steeper the wall.'
    });
  });
})();
