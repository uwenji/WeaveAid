/* S5, Simulate, Material (Method): a lath that is pushed along its length bends more. Host: fig-compression. Needs figures.js, own-kit.js, own-kit.css.
   One metre of the v5 dome's lath, 20 × 8 mm on the flat, E = 10 000 N/mm² (examples/scenes/v5dome_cm.json), pinned at both ends, with a sideways
   load of sine shape, 5 N/m at the middle (3.2 N in all). First order: w1 = q L⁴ / (π⁴ EI). With a force P along it: w1 / (1 − P / Pcr), Pcr = π² EI / L².
   DOTS: the same lath in the solver's own rod (simulate/js/solver_cpu.js + rod_cosserat.js, 20 segments, no contact), run on 27 Dec 2026 by source/v5lath.mjs. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, EI = 8.5333, Q = 5, W1 = Q / Math.pow(Math.PI, 4) / EI * 1000, PCR = Math.PI * Math.PI * EI, TIMES = 3;
  var DOTS = [[-120, 2.49], [-84, 3.02], [-40, 4.10], [0, 6.05], [20, 7.93], [42, 12.09], [60, 21.11], [70, 35.84], [75, 54.17]];
  var bend = function (P) { return W1 / (1 - P / PCR); };
  var force = function (P) { return P === 0 ? 'no force' : Math.abs(P) + ' N ' + (P > 0 ? 'push' : 'pull'); };

  var draw = function (stage, W, now) {
    var P = Math.round(now.value), small = W < 480, x0 = small ? 58 : 84, x1 = W - x0, k = (x1 - x0) / 1000, y0 = 62, deep = 55 * TIMES * k, w = bend(P), gy = Math.round(y0 + deep + 52), gh = 150, gx = small ? 34 : 44, gw = W - gx - 14, H = gy + gh + 42;
    var svg = own.svg(stage, W, H, 'A pinned lath under a load from the side, ' + force(P) + ' along it: ' + w.toFixed(1) + ' mm in the middle, against ' + W1.toFixed(1) + ' mm without the force.');
    // ---- the lath
    var line = function (a) { var L = []; for (var j = 0; j <= 60; j++) L.push([x0 + (x1 - x0) * j / 60, y0 + a * TIMES * k * Math.sin(Math.PI * j / 60)]); return own.path(L); };
    svgEl('path', { class: 'wp-ln-grid', d: 'M' + x0 + ' ' + y0 + 'H' + x1 }, svg);
    [x0, x1].forEach(function (x) { svgEl('path', { class: 'wp-bc-pin', d: 'M' + x + ' ' + (y0 + 3) + 'l-9 16h18z' }, svg); });
    for (var j = 1; j < 12; j++) { var s = Math.sin(Math.PI * j / 12), x = x0 + (x1 - x0) * j / 12; own.arrow(svg, 'wp-bc-q', [x, y0 - 14 - 26 * s], [x, y0 - 8], 6); }
    svgEl('path', { class: 'wp-bc-lath edge', d: line(w), 'stroke-width': (Math.max(4.5, 8 * k) + 2).toFixed(1) }, svg); svgEl('path', { class: 'wp-bc-lath', d: line(w), 'stroke-width': Math.max(4.5, 8 * k).toFixed(1) }, svg); svgEl('path', { class: 'wp-bc-first', d: line(W1) }, svg);
    if (P) { var len = 14 + (small ? 18 : 34) * Math.min(1, Math.abs(P) / 84), in1 = 13; [[x0, -1], [x1, 1]].forEach(function (e) { var a = [e[0] + e[1] * (in1 + len), y0], b = [e[0] + e[1] * in1, y0]; own.arrow(svg, 'wp-bc-p', P > 0 ? a : b, P > 0 ? b : a, 11); }); }
    // ---- the middle's bend against the force
    var lo = -120, hi = 90, top = 60, X = function (p) { return gx + (p - lo) / (hi - lo) * gw; }, Y = function (v) { return gy + gh - v / top * gh; };
    [0, 20, 40, 60].forEach(function (v) { svgEl('path', { class: 'wp-ln-grid' + (v ? '' : ' zero'), d: 'M' + gx + ' ' + Y(v).toFixed(1) + 'h' + gw.toFixed(1) }, svg); own.text(svg, 'wp-own-t', v === 60 ? gx - 26 + (small ? -4 : 0) : gx - 7, v === 60 ? Y(v) - 7 : Y(v) + 4, v === 60 ? '60 mm in the middle' : String(v), v === 60 ? 'start' : 'end'); });
    [[-120, 'pull 120 N', 'start'], [-60, '60', 'middle'], [0, '0', 'middle'], [40, 'push 40', 'middle'], [PCR, '84 N', 'middle']].forEach(function (t) { own.text(svg, 'wp-own-t', X(t[0]), gy + gh + 17, t[1], t[2]); });
    svgEl('path', { class: 'wp-ln-lead', d: 'M' + X(PCR).toFixed(1) + ' ' + gy + 'V' + (gy + gh) }, svg); own.text(svg, 'wp-own-t strong', X(PCR), gy - 7, 'buckles', 'middle');
    svgEl('path', { class: 'wp-bc-first', d: 'M' + X(lo) + ' ' + Y(W1).toFixed(1) + 'H' + X(PCR).toFixed(1) }, svg);
    var C = []; for (var p = lo; p <= 76.2; p += 0.5) C.push([X(p), Y(bend(p))]); svgEl('path', { class: 'wp-bc-curve', d: own.path(C) }, svg);
    DOTS.forEach(function (d) { svgEl('circle', { class: 'wp-bc-dot', cx: X(d[0]).toFixed(1), cy: Y(d[1]).toFixed(1), r: 3.6 }, svg); });
    svgEl('path', { class: 'wp-ln-at', d: 'M' + X(P).toFixed(1) + ' ' + gy + 'V' + (gy + gh) }, svg); svgEl('circle', { class: 'wp-ln-dot order', cx: X(P).toFixed(1), cy: Y(w).toFixed(1), r: 6 }, svg);
  };

  own.start('compression', function () {
    own('compression', {
      cls: 'wp-bc', max: 640, draw: draw,
      slider: { label: 'force', min: -120, max: 75, step: 1, value: 42, play: 60, text: function (v) { return force(Math.round(v)); }, ticks: [[-84, 'pulled'], [0, 'no force'], [42, 'half of what buckles it'], [75, 'close to buckling']] },
      read: function (now) { var P = Math.round(now.value), w = bend(P); return ['load alone <b>' + W1.toFixed(1) + '&nbsp;mm</b>', P ? 'with the force <b>' + w.toFixed(1) + '&nbsp;mm</b>, ' + (w / W1).toFixed(1) + ' times' : 'no force along it']; },
      lead: 'A lath that is pushed bends more.', caption: 'One metre of the v5 dome’s lath lies on two pins, with 3.2 N spread over it; its bend is drawn three times as large. A push along the lath makes the same load bend it further, a pull straightens it. Dashed: the load alone. Dots: the rod Simulate uses.'
    });
  });
})();
