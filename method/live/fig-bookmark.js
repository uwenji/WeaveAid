/* S1, Simulate, Contact (Method): the bookmark that slides along a lath. Host: fig-bookmark. Needs figures.js, own-kit.js, own-kit.css.
   The curve is the solver's own (simulate/js/solver_cpu.js, PolylineContact._segment and _eval): a cubic Hermite through the two nodes of the
   segment, each node with the mean direction of the two segments that meet there. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, DEG = 180 / Math.PI;
  var X = [[0, 0], [190, 68], [380, -8], [570, 64], [760, 10]], N = X.length - 1;      // the nodes, y up
  var seg = []; for (var i = 0; i < N; i++) { var dx = X[i + 1][0] - X[i][0], dy = X[i + 1][1] - X[i][1], l = Math.hypot(dx, dy); seg.push([dx / l, dy / l, l]); }
  var T = X.map(function (_, i) { var a = seg[Math.max(i - 1, 0)], b = seg[Math.min(i, N - 1)], v = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; });
  var part = function (u) { var i = Math.max(0, Math.min(Math.floor(u), N - 1)); return [i, Math.max(0, Math.min(u - i, 1))]; };
  var AT = {
    straight: function (u) { var q = part(u), i = q[0], t = q[1]; return { p: [0, 1].map(function (k) { return (1 - t) * X[i][k] + t * X[i + 1][k]; }), t: [seg[i][0], seg[i][1]] }; },
    curve: function (u) {
      var q = part(u), i = q[0], t = q[1], L = seg[i][2], a = X[i], b = X[i + 1], A = T[i], B = T[i + 1], t2 = t * t, t3 = t2 * t;
      var p = [0, 1].map(function (k) { return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * L * A[k] + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * L * B[k]; });
      var d = [0, 1].map(function (k) { return (6 * t2 - 6 * t) * a[k] + (3 * t2 - 4 * t + 1) * L * A[k] + (6 * t - 6 * t2) * b[k] + (3 * t2 - 2 * t) * L * B[k]; }), l = Math.hypot(d[0], d[1]);
      return { p: p, t: [d[0] / l, d[1] / l] };
    }
  };
  var angle = function (r) { return Math.atan2(r.t[1], r.t[0]) * DEG; }, deg = function (v) { v = Math.round(v); return v < 0 ? '−' + -v + '°' : v + '°'; };

  var draw = function (stage, W, now) {
    var small = W < 440, m = small ? 24 : 40, k = (W - 2 * m) / 760, up = small ? 56 : 66, H1 = up + 68 * k + 26, y0 = up + 68 * k, ph = small ? 92 : 108, top = H1 + 40, H = Math.round(top + ph + 26);
    var svg = own.svg(stage, W, H, 'A bookmark on a lath of four segments, and the direction of the lath at the bookmark.'), S = function (p) { return [m + p[0] * k, y0 - p[1] * k]; };
    var mode = now.choice, other = mode === 'curve' ? 'straight' : 'curve', u = Math.min(now.value, N - 1e-9), r = AT[mode](u), way = function (f) { var P = []; for (var v = 0; v <= N + 1e-9; v += 0.04) P.push(S(f(Math.min(v, N - 1e-9)).p)); return P; };
    // ---- the lath
    var th = small ? 7 : 9;
    var lathWay = own.path(mode === 'curve' ? way(AT.curve) : X.map(S)); svgEl('path', { class: 'wp-bk-lath edge', d: lathWay, 'stroke-width': th + 2 }, svg); svgEl('path', { class: 'wp-bk-lath', d: lathWay, 'stroke-width': th }, svg);
    svgEl('path', { class: 'wp-bk-other', d: own.path(mode === 'curve' ? X.map(S) : way(AT.curve)) }, svg);
    X.forEach(function (q, i) { var s = S(q); svgEl('circle', { class: 'wp-bk-node', cx: s[0].toFixed(1), cy: s[1].toFixed(1), r: small ? 4 : 4.6 }, svg); own.text(svg, 'wp-own-t', s[0], s[1] + (small ? 19 : 23), (i ? '' : 'node ') + i, 'middle'); });
    // ---- the lath that crosses, cut through, lying on it; it turns with the direction at the bookmark
    var c = S(r.p), t = [r.t[0], -r.t[1]], n = [t[1], -t[0]], bw = small ? 26 : 32, bh = small ? 9 : 11, o = th / 2 + bh / 2 + 0.6, q = [c[0] + n[0] * o, c[1] + n[1] * o];
    svgEl('path', { class: 'wp-bk-cross', d: own.path([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (s) { return [q[0] + s[0] * t[0] * bw / 2 + s[1] * n[0] * bh / 2, q[1] + s[0] * t[1] * bw / 2 + s[1] * n[1] * bh / 2]; }), true) }, svg);
    var ln = small ? 40 : 56; own.arrow(svg, 'wp-bk-way', [c[0] + n[0] * (o + bh / 2 + 7) - t[0] * ln / 2, c[1] + n[1] * (o + bh / 2 + 7) - t[1] * ln / 2], [c[0] + n[0] * (o + bh / 2 + 7) + t[0] * ln / 2, c[1] + n[1] * (o + bh / 2 + 7) + t[1] * ln / 2], 9);
    svgEl('circle', { class: 'wp-bk-mark', cx: c[0].toFixed(1), cy: c[1].toFixed(1), r: small ? 4.6 : 5.4 }, svg);
    // ---- its direction, along the lath
    var x = function (v) { return m + v * 190 * k; }, y = function (a) { return top + ph / 2 - a * ph / 68; };
    own.text(svg, 'wp-own-t strong', m, top - 12, 'direction of the lath at the bookmark');
    [-20, 0, 20].forEach(function (a) { svgEl('path', { class: 'wp-ln-grid', d: 'M' + m + ' ' + y(a).toFixed(1) + 'H' + (W - m) }, svg); own.text(svg, 'wp-own-t', m - 5, y(a) + 4, deg(a), 'end'); });
    for (var i = 0; i <= N; i++) { svgEl('path', { class: 'wp-ln-grid', d: 'M' + x(i).toFixed(1) + ' ' + top + 'V' + (top + ph) }, svg); own.text(svg, 'wp-own-t', x(i), top + ph + 16, String(i), 'middle'); }
    var line = function (name, cls) {
      if (name === 'curve') { var P = []; for (var v = 0; v <= N + 1e-9; v += 0.02) P.push([x(v), y(angle(AT.curve(Math.min(v, N - 1e-9))))]); svgEl('path', { class: 'wp-bk-line ' + cls, d: own.path(P) }, svg); return; }
      seg.forEach(function (s, i) { var a = Math.atan2(s[1], s[0]) * DEG; svgEl('path', { class: 'wp-bk-line ' + cls, d: own.path([[x(i), y(a)], [x(i + 1), y(a)]]) }, svg); if (i) { var b = Math.atan2(seg[i - 1][1], seg[i - 1][0]) * DEG; svgEl('path', { class: 'wp-bk-line jump ' + cls, d: own.path([[x(i), y(b)], [x(i), y(a)]]) }, svg); } });
    };
    line(other, 'pale'); line(mode, 'on');
    svgEl('path', { class: 'wp-ln-at', d: 'M' + x(u).toFixed(1) + ' ' + top + 'V' + (top + ph) }, svg); svgEl('circle', { class: 'wp-ln-dot order', cx: x(u).toFixed(1), cy: y(angle(r)).toFixed(1), r: 5 }, svg);
  };

  own.start('bookmark', function () {
    own('bookmark', {
      cls: 'wp-bk', max: 640, sketch: true, draw: draw,
      choice: { label: '', options: [['straight', 'Straight segments'], ['curve', 'Smooth curve']], value: 'curve' },
      slider: { label: 'bookmark <span class="m"><i>u</i></span>', min: 0, max: N, step: 0.02, value: 1.36, play: 32, text: function (v) { return (+v).toFixed(2); } },
      read: function (now) { var q = part(Math.min(now.value, N - 1e-9)); return ['<b>' + Math.round(100 * q[1]) + '&nbsp;%</b> of the way from node ' + q[0] + ' to node ' + (q[0] + 1), 'direction <b>' + deg(angle(AT[now.choice](Math.min(now.value, N - 1e-9)))) + '</b>']; },
      lead: 'A bookmark slides along the lath.', caption: 'On straight segments the direction jumps at every node, and a lath that slides over it would feel a kick there. On the smooth curve the direction turns steadily.'
    });
  });
})();
