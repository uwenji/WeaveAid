/* S2, Simulate, Contact (Method): how far apart two laths must be. Host: fig-gap. Needs figures.js, own-kit.js, own-kit.css.
   The section of the v5 dome, 20 × 8 mm (examples/scenes/v5dome_cm.json). Height and touching point as in the solver
   (simulate/js/solver_cpu.js, PolylineContact._support, SUPPORT_SMOOTH = 0.03). */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, RAD = Math.PI / 180, w = 20, h = 8, EPS = 0.03, STAR = Math.atan(w / h) / RAD;
  var height = function (f) { return w / 2 * Math.abs(Math.sin(f)) + h / 2 * Math.abs(Math.cos(f)); };
  var lever = function (f) { return w / 2 * Math.tanh(Math.sin(f) / EPS) * Math.cos(f) - h / 2 * Math.tanh(Math.cos(f) / EPS) * Math.sin(f); };   // plus: back to flat
  var mm = function (v) { return (Math.abs(v) < 0.05 ? 0 : v).toFixed(1); };

  var draw = function (stage, W, now) {
    var wide = W >= 560, small = W < 440, sw = wide ? W * 0.46 : W, k = Math.min(8.2, (sw - (small ? 118 : 110)) / 25), f = now.value * RAD, hb = height(f), D = h / 2 + hb, lv = lever(f);
    var pad = 38, yA = pad + (h / 2 + 2 * 10.8) * k, H1 = yA + h / 2 * k + 26, ph = wide ? H1 - 62 : 150, px = wide ? sw + 62 : 40, pw = W - px - 12, py = wide ? 28 : H1 + 34, H = Math.round(wide ? H1 : py + ph + 40);
    var svg = own.svg(stage, W, H, 'The section of a lath rolled by ' + Math.round(now.value) + ' degrees on the lath under it, and its height and lever against the roll.');
    var cx = small ? sw / 2 - 24 : sw / 2 - 26, Y = function (y) { return yA - y * k; }, XX = function (x) { return cx + x * k; };
    // ---- the lath underneath, seen from its side; it goes on to the left and right
    var lx = small ? 2 : 6, rx = sw - (small ? 2 : 6);
    svgEl('rect', { class: 'wp-gp-a', x: lx, y: Y(h / 2).toFixed(1), width: (rx - lx).toFixed(1), height: (h * k).toFixed(1) }, svg);
    svgEl('path', { class: 'wp-gp-axis', d: 'M' + lx + ' ' + Y(0).toFixed(1) + 'H' + rx }, svg); own.text(svg, 'wp-own-t strong wp-gp-in', lx + 8, Y(-h / 2) - 7, 'lath A');
    // ---- the section on it, rolled
    var U = [Math.cos(f), Math.sin(f)], V = [-Math.sin(f), Math.cos(f)], C = function (a, b) { return [XX(a * w / 2 * U[0] + b * h / 2 * V[0]), Y(D + a * w / 2 * U[1] + b * h / 2 * V[1])]; };
    svgEl('path', { class: 'wp-gp-b', d: own.path([C(1, 1), C(-1, 1), C(-1, -1), C(1, -1)], true) }, svg);
    var c = [XX(0), Y(D)], a0 = w / 2 * Math.tanh(-Math.sin(f) / EPS), b0 = h / 2 * Math.tanh(-Math.cos(f) / EPS), q = [XX(a0 * U[0] + b0 * V[0]), Y(D + a0 * U[1] + b0 * V[1])];
    own.text(svg, 'wp-own-t strong', c[0], Y(D + hb) - 9, 'lath B', 'middle');
    // ---- how far the centre lines are apart
    var bx = Math.min(rx - 30, XX(12.4)); svgEl('path', { class: 'wp-gp-ext', d: 'M' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + 'H' + (bx + 5).toFixed(1) }, svg);
    svgEl('path', { class: 'wp-gp-dim', d: 'M' + bx.toFixed(1) + ' ' + Y(0).toFixed(1) + 'V' + c[1].toFixed(1) + 'M' + (bx - 4).toFixed(1) + ' ' + Y(0).toFixed(1) + 'h8M' + (bx - 4).toFixed(1) + ' ' + c[1].toFixed(1) + 'h8' }, svg);
    own.text(svg, 'wp-own-t strong', bx + 8, (Y(h / 2) + c[1]) / 2 + 4, mm(D) + ' mm');
    // ---- the push at the corner that touches, its lever, and the way it turns the section
    var fl = 6.2 * k; own.arrow(svg, 'wp-gp-push', [q[0], q[1] + fl], [q[0], q[1] + 1], 11); svgEl('circle', { class: 'wp-gp-touch', cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: 4 }, svg);
    if (Math.abs(lv) > 0.3) {
      svgEl('path', { class: 'wp-gp-lever', d: 'M' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + 'H' + q[0].toFixed(1) }, svg); svgEl('path', { class: 'wp-gp-ext', d: 'M' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + 'V' + (c[1] - 4).toFixed(1) }, svg);
      var R = hb * k + 30, span = 0.22 + 0.5 * Math.min(1, Math.abs(lv) / 10), s = lv > 0 ? 1 : -1, P = [], j; for (j = 0; j <= 20; j++) { var g = Math.PI / 2 + s * span * (1 - j / 10); P.push([c[0] + R * Math.cos(g), c[1] - R * Math.sin(g)]); }
      // (lever to the left of the centre: the push there turns the section clockwise, back to flat)
      svgEl('path', { class: 'wp-gp-turn', d: own.path(P.slice(0, 19)) }, svg); own.arrow(svg, 'wp-gp-turnhead', P[17], P[20], 10);
    }
    svgEl('circle', { class: 'wp-gp-centre', cx: c[0].toFixed(1), cy: c[1].toFixed(1), r: 3 }, svg);
    // ---- against the roll
    var lo = -6, hi = 12, x = function (a) { return px + a / 90 * pw; }, y = function (v) { return py + (hi - v) / (hi - lo) * ph; };
    [-5, 0, 5, 10].forEach(function (v) { svgEl('path', { class: 'wp-ln-grid' + (v ? '' : ' zero'), d: 'M' + px + ' ' + y(v).toFixed(1) + 'h' + pw.toFixed(1) }, svg); own.text(svg, 'wp-own-t', px - 6, y(v) + 4, v < 0 ? '−' + -v : v === 10 ? '10 mm' : String(v), 'end'); });
    [0, 30, 60, 90].forEach(function (a) { own.text(svg, 'wp-own-t', x(a), py + ph + 17, a + '°', a === 90 ? 'end' : 'middle'); });
    svgEl('path', { class: 'wp-ln-lead', d: 'M' + x(STAR).toFixed(1) + ' ' + py + 'V' + (py + ph) }, svg);
    var run = function (fn, cls) { var P = []; for (var a = 0; a <= 90; a += 0.5) P.push([x(a), y(fn(a * RAD))]); svgEl('path', { class: 'wp-gp-line ' + cls, d: own.path(P) }, svg); };
    run(height, 'height'); run(lever, 'lever');
    own.text(svg, 'wp-gp-name height', x(41), y(height(41 * RAD)) - 9, 'height of B', 'end'); own.text(svg, 'wp-gp-name lever', x(44), y(lever(44 * RAD)) + 20, 'lever', 'end');
    svgEl('path', { class: 'wp-ln-at', d: 'M' + x(now.value).toFixed(1) + ' ' + py + 'V' + (py + ph) }, svg);
    svgEl('circle', { class: 'wp-ln-dot wp-gp-dot height', cx: x(now.value).toFixed(1), cy: y(hb).toFixed(1), r: 5 }, svg); svgEl('circle', { class: 'wp-ln-dot wp-gp-dot lever', cx: x(now.value).toFixed(1), cy: y(lv).toFixed(1), r: 5 }, svg);
  };

  own.start('gap', function () {
    own('gap', {
      cls: 'wp-gp', max: 700, draw: draw,
      slider: { label: 'roll of lath B', min: 0, max: 90, step: 0.5, value: 20, play: 45, text: function (v) { return (+v).toFixed(1) + '°'; }, ticks: [[0, 'flat'], [STAR, 'on its corner'], [90, 'on its edge']] },
      read: function (now) { var f = now.value * RAD, l = lever(f); return ['centre lines <b>' + mm(h / 2 + height(f)) + '&nbsp;mm</b> apart', Math.abs(l) < 0.3 ? 'no lever, it ' + (now.value < 30 ? 'lies flat' : now.value < 80 ? 'balances' : 'stands') : 'lever <b>' + mm(Math.abs(l)) + '&nbsp;mm</b>, ' + (l > 0 ? 'back to flat' : 'onto its edge')]; },
      lead: 'A lath that rolls gets taller.', caption: 'Seen along lath B, 20 × 8 mm as on the v5 dome. The push acts at the corner that touches. Up to 68° it rolls the lath back to flat, past that onto its edge.'
    });
  });
})();
