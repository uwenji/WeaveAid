/* S8, Simulate, Contact (Method): stick, then slide. Host: fig-stick. Needs figures.js, figures-live.js, figures-live.css.
   The hardest knot of the v5 dome at rest: push 651 N, friction 0.35, stick strength 2 300 N/cm. The rule of simulate/js/solver_cpu.js,
   PolylineContact.apply, at rest: a spring between the two places on the laths, that gives up what is more than friction can hold. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, FN = 651, MU = 0.35, KT = 230, LIM = MU * FN, S0 = LIM / KT, X = 4;
  /** the way lath B is moved, in mm, for the slider 0 … 100: out, all the way back, and out again */
  var way = function (v) { return v <= 20 ? X * v / 20 : v <= 60 ? X - 2 * X * (v - 20) / 40 : -X + 2 * X * (v - 60) / 40; };
  var walk = function (v) {   // the place kept on lath A follows as soon as the spring would pull harder than friction holds
    var u = 0, x = 0, P = [[0, 0]], slid = false, i, n = Math.round(v * 4);
    for (i = 1; i <= n; i++) { x = way(i / 4); slid = Math.abs(x - u) > S0 + 1e-9; if (slid) u = x - (x > u ? S0 : -S0); P.push([x, KT * (x - u)]); }
    return { x: x, u: u, F: KT * (x - u), slid: slid, P: P };
  };
  var draw = function (stage, W, now) {
    var wide = W >= 560, q = walk(now.value), lw = wide ? W * 0.44 : W, k = lw / 34, lh = Math.min(28 * k, 232), H1 = lh + 8, gx = wide ? lw + 62 : 44, gw = W - gx - 14, gy = wide ? 24 : H1 + 34, gh = wide ? H1 - 66 : 150, H = Math.round(wide ? H1 : gy + gh + 40);
    var svg = own.svg(stage, W, H, 'Lath B is moved to and fro on lath A, seen from above, and the friction against the movement.'), cy = 4 + lh / 2, cx = lw / 2, bx = cx + q.x * k;
    svgEl('rect', { class: 'wp-gp-a', x: 1, y: (cy - 10 * k).toFixed(1), width: (lw - 2).toFixed(1), height: (20 * k).toFixed(1) }, svg);
    svgEl('rect', { class: 'wp-gp-b wp-tr-b', x: (bx - 10 * k).toFixed(1), y: 4, width: (20 * k).toFixed(1), height: lh.toFixed(1) }, svg);
    own.text(svg, 'wp-own-t strong wp-gp-in', 9, cy + 10 * k - 8, 'A'); own.text(svg, 'wp-tr-in', bx - 10 * k + 7, 4 + lh - 9, 'B');
    var ax = cx + q.u * k; svgEl('path', { class: 'wp-sk-spring', d: 'M' + ax.toFixed(1) + ' ' + cy.toFixed(1) + 'H' + bx.toFixed(1) }, svg);
    svgEl('circle', { class: 'wp-sk-a', cx: ax.toFixed(1), cy: cy.toFixed(1), r: 5 }, svg); svgEl('circle', { class: 'wp-sk-b', cx: bx.toFixed(1), cy: cy.toFixed(1), r: 5 }, svg);
    if (Math.abs(q.F) > 12) { var l = -q.F / LIM * 7.5 * k, y = cy - 5.4 * k; own.arrow(svg, 'wp-tr-push', [bx, y], [bx + l, y], 11); own.text(svg, 'wp-tr-in', bx + l / 2, y - 9, 'friction', 'middle'); }
    var hi = 300, x = function (a) { return gx + (a + X + 0.4) / (2 * X + 0.8) * gw; }, yy = function (f) { return gy + (hi - f) / (2 * hi) * gh; };
    [-200, 0, 200].forEach(function (f) { svgEl('path', { class: 'wp-ln-grid' + (f ? '' : ' zero'), d: 'M' + gx + ' ' + yy(f).toFixed(1) + 'h' + gw.toFixed(1) }, svg); own.text(svg, 'wp-own-t', gx - 6, yy(f) + 4, f < 0 ? '−200' : f ? '200 N' : '0', 'end'); });
    [LIM, -LIM].forEach(function (f) { svgEl('path', { class: 'wp-ln-lead', d: 'M' + gx + ' ' + yy(f).toFixed(1) + 'h' + gw.toFixed(1) }, svg); });
    own.text(svg, 'wp-own-t', gx + gw, yy(LIM) - 8, 'all that friction holds, 228 N', 'end'); own.text(svg, 'wp-own-t', gx, gy + gh + 17, '−4', 'middle'); own.text(svg, 'wp-own-t', x(0), gy + gh + 17, '0', 'middle'); own.text(svg, 'wp-own-t', x(X), gy + gh + 17, '4 mm', 'middle');
    svgEl('path', { class: 'wp-gp-line lever', d: own.path(q.P.map(function (p) { return [x(p[0]), yy(p[1])]; })) }, svg); svgEl('circle', { class: 'wp-ln-dot wp-gp-dot lever', cx: x(q.x).toFixed(1), cy: yy(q.F).toFixed(1), r: 5 }, svg);
  };
  own.start('stick', function () {
    own('stick', {
      cls: 'wp-sk', max: 700, draw: draw,
      slider: { label: 'lath B', min: 0, max: 100, step: 0.5, value: 34, play: 45, text: function (v) { var x = way(v); return (x < -0.05 ? '−' : '') + Math.abs(x).toFixed(1) + ' mm'; }, ticks: [[3, 'it holds'], [14, 'it slides'], [27, 'pushed back'], [100, 'to and fro']] },
      read: function (now) { var q = walk(now.value); return ['friction <b>' + Math.round(Math.abs(q.F)) + '&nbsp;N</b> of 228&nbsp;N', q.slid ? 'the knot <b>slides</b>' : 'the knot <b>holds</b>']; },
      lead: 'Hold, then slide.', caption: 'The hardest knot of the dome from above, pressed with 651 N, with a friction of 0.35. The dark dot is the place on lath A, the light one the place on lath B. They can part by 1 mm. Then the dark one is pulled along: the knot has slid, and it does not go back by itself.'
    });
  });
})();
