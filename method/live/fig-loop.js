/* S7, Simulate, Solver: one round of the solver, on one knot. Host: fig-loop. Needs figures.js, own-kit.js, own-kit.css.
   The order is the code's: simulate/js/solver_cpu.js, step(): beam.apply, loads, contact.apply (touching place, push, shares), then speed, place, stop at the peak.
   A sketch: seen from the side of lath A, lath B cut through. The mark lies at t = 0.35 between two points of A, so they carry 65 and 35 % of the push. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, T = 0.35;
  var steps = [
    { name: 'points and frames', two: ['points', 'and frames'], note: 'Every lath is a chain of points, and each length between two points has a frame that says how it is turned.' },
    { name: 'own stiffness', two: ['the laths’', 'stiffness'], note: 'A bent, stretched or twisted lath pushes back towards its own shape. The loads are added here.' },
    { name: 'where they touch', two: ['where', 'they touch'], note: 'The mark that both laths keep at their knot says where they touch, here 35\u00a0% of the way from one point to the next.' },
    { name: 'push and friction', two: ['push and', 'friction'], note: 'The laths lie a little too close. The closer, the harder they push each other apart; friction holds them against sliding.' },
    { name: 'back to the points', two: ['back to', 'the points'], note: 'The push acts between two points, so these two share it. Where it acts off the middle of a lath, it also turns the frame.' },
    { name: 'one small move', two: ['one small', 'move'], note: 'Every point goes a little way along the force that is left on it, every frame turns a little. Then the next round begins.' }
  ];
  var draw = function (stage, W, now, go) {
    var at = Math.max(0, steps.indexOf(now.state)), small = W < 480, bh = 44, gap = small ? 14 : 30, side = small ? 12 : 26, bw = (W - 2 * side - 2 * gap) / 3, sh = small ? 168 : 190, top = 8, low = top + bh + sh, H = low + bh + 10;
    var svg = own.svg(stage, W, H), box = steps.map(function (s, i) { var c = i < 3 ? i : 5 - i; return [side + c * (bw + gap), i < 3 ? top : low]; });
    svg.removeAttribute('aria-hidden'); svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'One round of the solver in six steps');
    // ---- the round
    var A = function (p, q, on) { own.arrow(svg, 'wp-lo-way' + (on ? ' on' : ''), p, q, 9); }, cy = bh / 2;
    A([box[0][0] + bw + 2, top + cy], [box[1][0] - 2, top + cy], at === 0); A([box[1][0] + bw + 2, top + cy], [box[2][0] - 2, top + cy], at === 1); A([box[2][0] + bw - 10, top + bh + 3], [box[3][0] + bw - 10, low - 3], at === 2);
    A([box[3][0] - 2, low + cy], [box[4][0] + bw + 2, low + cy], at === 3); A([box[4][0] - 2, low + cy], [box[5][0] + bw + 2, low + cy], at === 4); A([box[5][0] + 10, low - 3], [box[0][0] + 10, top + bh + 3], at === 5);
    steps.forEach(function (s, i) {
      var b = box[i], g = svgEl('g', { class: 'wp-lo-box' + (i === at ? ' on' : ''), role: 'button', tabindex: 0, 'aria-pressed': i === at ? 'true' : 'false', 'aria-label': (i + 1) + ', ' + s.name }, svg);
      svgEl('rect', { x: b[0].toFixed(1), y: b[1], width: bw.toFixed(1), height: bh, rx: 8 }, g); var tx = b[0] + (small ? 23 : 36);
      svgEl('circle', { cx: (b[0] + (small ? 12 : 20)).toFixed(1), cy: b[1] + cy, r: small ? 8 : 10 }, g); own.text(g, 'n', b[0] + (small ? 12 : 20), b[1] + cy + 4, String(i + 1), 'middle');
      if (bw > 160) own.text(g, 't', tx, b[1] + cy + 4.5, s.name); else { own.text(g, 't', tx, b[1] + 18.5, s.two[0]); own.text(g, 't', tx, b[1] + 33.5, s.two[1]); }
      g.addEventListener('click', function () { go(i); }); g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(i, true); } });
    });
    // ---- the knot: lath A from its side, lath B cut through, a little too close
    var x0 = side + (small ? 24 : 54), x1 = W - x0, ym = top + bh + sh / 2 + 12, hA = small ? 18 : 22, wB = small ? 46 : 56, hB = small ? 20 : 24, deep = 8, u = (x1 - x0) / 3.4;
    var pts = function (d) { return [[x0 + 0.2 * u, ym - 9], [x0 + 1.2 * u, ym + 6 + d], [x0 + 2.2 * u, ym + 4 + d * 0.6], [x0 + 3.2 * u, ym - 10]]; }, P = pts(0), Q = pts(5), touch = function (p) { return [p[1][0] + T * (p[2][0] - p[1][0]), p[1][1] + T * (p[2][1] - p[1][1])]; }, c0 = touch(P), c1 = touch(Q);
    var lath = function (p, cls) { if (!cls) svgEl('path', { class: 'wp-lo-a edge', d: own.path([[p[0][0] - 0.2 * u, p[0][1] - 3]].concat(p, [[p[3][0] + 0.2 * u, p[3][1] - 3]])), 'stroke-width': hA + 2 }, svg); svgEl('path', { class: 'wp-lo-a ' + cls, d: own.path([[p[0][0] - 0.2 * u, p[0][1] - 3]].concat(p, [[p[3][0] + 0.2 * u, p[3][1] - 3]])), 'stroke-width': hA }, svg); }, rect = function (y, cls) { svgEl('rect', { class: cls, x: (c0[0] - wB / 2).toFixed(1), y: y.toFixed(1), width: wB, height: hB, rx: 1 }, svg); };
    var yB = c0[1] - hA / 2 - hB + deep, yB1 = c1[1] - hA / 2 - hB, moved = at === 5, p = moved ? Q : P, y = moved ? yB1 : yB;
    if (moved) { lath(P, 'wp-lo-old'); rect(yB, 'wp-lo-b wp-lo-old'); } lath(p, ''); rect(y, 'wp-lo-b'); if (at < 5 && at > 1) rect(c0[1] - hA / 2, 'wp-lo-over'); if (at < 5 && at > 1) svg.lastChild.setAttribute('height', deep);
    var letters = function () { var e = 0.74; if (at || !small) own.text(svg, 'wp-lo-in', p[2][0] + e * (p[3][0] - p[2][0]), p[2][1] + e * (p[3][1] - p[2][1]) + 4.5, 'A', 'middle'); if (at) own.text(svg, 'wp-tr-in', c0[0] + wB / 2 - 11, y + 15, 'B', 'middle'); };
    var dot = function (q, r) { svgEl('circle', { class: 'wp-lo-dot', cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: r }, svg); }, up = function (q, len, cls) { own.arrow(svg, 'wp-lo-f ' + (cls || ''), q, [q[0], q[1] - len], 10); }, say = function (x, yy, t, a) { own.text(svg, 'wp-own-t strong', x, yy, t, a || 'middle'); };
    svgEl('path', { class: 'wp-lo-axis', d: own.path(p) }, svg); p.forEach(function (q) { dot(q, at === 0 || at === 4 ? 5 : 3.6); }); letters();
    if (at === 0) {
      [0, 1, 2].forEach(function (i) { var a = p[i], b = p[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; if (i === 1) m = [m[0] + 0.24 * u, m[1] + 0.24 * u * t[1]]; own.arrow(svg, 'wp-lo-fr z', m, [m[0] + 24 * t[0], m[1] + 24 * t[1]], 7); own.arrow(svg, 'wp-lo-fr y', m, [m[0] + 24 * t[1], m[1] - 24 * t[0]], 7); });
      svgEl('circle', { class: 'wp-lo-dot', cx: c0[0].toFixed(1), cy: (y + hB / 2).toFixed(1), r: 5 }, svg); say(p[1][0], p[1][1] + hA / 2 + 20, 'point'); say((p[2][0] + p[3][0]) / 2 + 4, (p[2][1] + p[3][1]) / 2 - 36, 'frame');
    } else if (at === 1) { up([p[1][0], p[1][1] + hA / 2 + 38], 30); up([p[2][0], p[2][1] + hA / 2 + 36], 28); own.arrow(svg, 'wp-lo-f', [p[0][0], p[0][1] - hA / 2 - 36], [p[0][0], p[0][1] - hA / 2 - 8], 10); own.arrow(svg, 'wp-lo-f', [p[3][0], p[3][1] - hA / 2 - 36], [p[3][0], p[3][1] - hA / 2 - 8], 10); say((p[1][0] + p[2][0]) / 2, p[1][1] + hA / 2 + (small ? 54 : 30), 'back to straight'); }
    else if (at === 2) {
      var yy = p[1][1] + hA / 2 + 18, D = function (a, b, t) { svgEl('path', { class: 'wp-gp-dim', d: 'M' + a.toFixed(1) + ' ' + yy + 'H' + b.toFixed(1) + 'M' + a.toFixed(1) + ' ' + (yy - 5) + 'v10M' + b.toFixed(1) + ' ' + (yy - 5) + 'v10' }, svg); say((a + b) / 2, yy + 18, t); };
      D(p[1][0], c0[0], '35 %'); D(c0[0], p[2][0], '65 %'); svgEl('path', { class: 'wp-gp-ext', d: 'M' + c0[0].toFixed(1) + ' ' + c0[1].toFixed(1) + 'V' + yy }, svg); svgEl('circle', { class: 'wp-gp-touch', cx: c0[0].toFixed(1), cy: (c0[1] - hA / 2 + deep / 2).toFixed(1), r: 5 }, svg);
    } else if (at === 3) {
      up([c0[0], y - 4], 34); own.arrow(svg, 'wp-lo-f', [c0[0], c0[1] + hA / 2 + 4], [c0[0], c0[1] + hA / 2 + 38], 10);
      say(c0[0] + 12, y - 20, 'push on B', 'start'); say(c0[0] + 12, c0[1] + hA / 2 + 30, 'push on A', 'start'); own.arrow(svg, 'wp-lo-f small', [c0[0] - wB / 2 - 32, y + 3], [c0[0] - wB / 2 - 4, y + 3], 8); say(c0[0] - wB / 2 - 5, y - 8, 'friction', 'end');
    } else if (at === 4) { [[p[1], 1 - T, '65 %'], [p[2], T, '35 %']].forEach(function (e) { var len = 16 + 38 * e[1], q = e[0]; own.arrow(svg, 'wp-lo-f', [q[0], q[1] + hA / 2 + 4], [q[0], q[1] + hA / 2 + 4 + len], 10); say(q[0] + 11, q[1] + hA / 2 + 24, e[2], 'start'); }); up([c0[0], y - 4], 34); say(c0[0] + 12, y - 20, 'all of it on B', 'start'); }
    else { up([c0[0], y - 4], 16); [p[1], p[2]].forEach(function (q) { own.arrow(svg, 'wp-lo-f', [q[0], q[1] + hA / 2 + 4], [q[0], q[1] + hA / 2 + 20], 10); }); say(c0[0] + 14, y - 8, 'apart', 'start'); }
  };
  own.start('loop', function () {
    var el = document.getElementById('fig-loop'), go = function (i, key) { el.querySelectorAll('.wp-fig-step')[i].click(); if (key) el.querySelectorAll('.wp-lo-box')[i].focus(); };
    own('loop', { cls: 'wp-lo', max: 720, sketch: true, states: steps, open: 'push and friction', draw: function (stage, W, now) { draw(stage, W, now, go); },
      lead: 'One round of the solver.', caption: 'Lath A from its side, lath B cut through. Every knot goes through the same round at the same time, on the v5 dome up to 8\u00a0000 times.' });
  });
})();
