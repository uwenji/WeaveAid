/* M1, Model, Singular (Method): what the number of neighbours does to the sheet. Host: fig-curvature. Needs figures.js, figures-live.js, figures-live.css.
   Every number starts from the flat hexagon of six wedges. Below six, wedges leave and the gap closes: the sheet rises to a cone. Above six, a cut opens and wedges
   come in: the sheet rises and falls round the site. The sheet is bent, never stretched, at every moment of the fold:
     below six  the rays from the site lie on a cone whose opening shrinks until the gap is gone
     above six  the rays lie over a wavy curve on the unit sphere, as long as the wedges and the gap together
     six        the sheet can be rolled one way, as part of a tube                                          */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own, PI = Math.PI, W6 = PI / 3, RINGS = 3;
  var EL = 0.7, FRONT = -PI / 2 + 0.3, LIFT = 1.5, cosE = Math.cos(EL), sinE = Math.sin(EL);           // the eye above the table; where the cut faces; how high a wedge is lifted, in edges
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; }, ease = function (x) { x = clamp(x); return x * x * (3 - 2 * x); };

  /** the lattice of one wedge: the triangles, each corner as [radius, angle in the wedge] */
  var wedge = (function () {
    var P = function (i, j) { var x = i + j / 2, y = j * Math.sqrt(3) / 2; return [Math.hypot(x, y), Math.atan2(y, x)]; }, T = [];
    for (var i = 0; i < RINGS; i++) for (var j = 0; i + j < RINGS; j++) { T.push([P(i, j), P(i + 1, j), P(i, j + 1)]); if (i + j + 1 < RINGS) T.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]); }
    return T;
  })();

  // ---- the wavy curve on the unit sphere: latitude −A cos 2f, lowest where the cut is (f = 0)
  var M = 360, at = function (A, f) { var l = -A * Math.cos(2 * f); return [Math.cos(l) * Math.cos(f), Math.cos(l) * Math.sin(f), Math.sin(l)]; };
  var run = function (A) { var cum = [0], p = at(A, 0); for (var i = 1; i <= M; i++) { var q = at(A, 2 * PI * i / M); cum.push(cum[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); p = q; } return cum; };
  var TAB = null, curve = function (L) {                                      // the curve of the length L, as a function of the length run along it
    if (!TAB) { TAB = []; for (var k = 0; k <= 60; k++) { var A0 = 1.1 * k / 60; TAB.push([run(A0)[M], A0]); } }
    var i = 1; while (i < 60 && TAB[i][0] < L) i++; var u = clamp((L - TAB[i - 1][0]) / (TAB[i][0] - TAB[i - 1][0])), A = TAB[i - 1][1] + u * (TAB[i][1] - TAB[i - 1][1]), cum = run(A), all = cum[M];
    return function (t) { t = ((t % all) + all) % all; var lo = 0, hi = M; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (cum[m] <= t) lo = m; else hi = m; } return at(A, 2 * PI * (lo + (t - cum[lo]) / (cum[hi] - cum[lo])) / M); };
  };

  /** the sheet for n neighbours at the moment p of the fold, 0 flat … 1 folded.
   *  Returns the triangles in space (x, y, z in edges, the lowest point on the table), the cut's lines, and how many wedges stand round the site */
  var fold = function (n, p) {
    var d = Math.abs(n - 6), out = n < 6, inn = n > 6, share = out ? 0.12 + 0.11 * d : 0.24 + 0.1 * d, tri = [], cuts = [], count = 6;
    var s = out ? ease((p - share) / (1 - share)) : inn ? ease(p / (1 - share)) : ease(p), gap = d * W6;
    var step = function (k) { var from = out ? 0 : 1 - share, one = share / (d || 1); return ease((p - from - k * one) / one); };       // the wedges go, or come, one after the other
    var c0 = d === 2 || inn ? W6 / 2 : 0, c = FRONT + c0 * (1 - s), pos;       // where the middle of the cut faces; it turns to the front while the sheet folds
    var spin = function (q, f) { var C = Math.cos(f), S = Math.sin(f); return [q[0] * C - q[1] * S, q[0] * S + q[1] * C, q[2]]; };
    if (out) {                                                               // the rays at the angle t from the cut's edge, on a cone
      var L = n * W6, all = L + s * (2 * PI - L), sb = L / all, cb = Math.sqrt(Math.max(0, 1 - sb * sb)), open = 2 * PI - all;
      pos = function (r, t) { var f = c + open / 2 + t / sb; return [r * sb * Math.cos(f), r * sb * Math.sin(f), -r * cb]; };
    } else if (inn) {
      var g = s * gap, ray = curve(2 * PI + g);
      pos = function (r, t) { var q = ray(g / 2 + t); return spin([r * q[0], r * q[1], r * q[2]], c); };
    } else {
      var kap = 0.36 * s;
      pos = function (r, t) { var f = FRONT + W6 / 2 + t, x = r * Math.cos(f - FRONT - PI / 2), y = r * Math.sin(f - FRONT - PI / 2); return spin(kap < 1e-4 ? [x, y, 0] : [Math.sin(kap * x) / kap, y, (Math.cos(kap * x) - 1) / kap], FRONT + PI / 2); };
    }
    var base = out ? n : 6, low = 0, add = function (from, k, cls, lift, alpha, f) { wedge.forEach(function (T) { var q = T.map(function (v) { return f(v[0], from + k * W6 + v[1]); }); if (!lift && alpha === 1) q.forEach(function (v) { low = Math.min(low, v[2]); }); tri.push({ q: q, cls: cls, lift: lift, alpha: alpha }); }); };
    for (var k = 0; k < base; k++) add(0, k, 'sheet', 0, 1, pos);
    if (out) for (k = 0; k < d; k++) { var e = step(k), flat = function (r, t) { var f = FRONT + c0 - gap / 2 + t; return [r * Math.cos(f), r * Math.sin(f), 0]; }; if (e < 1) add(0, k, e > 0 ? 'more' : 'sheet', LIFT * e, 1 - e, flat); if (e > 0.5) count--; }
    if (inn) for (k = 0; k < d; k++) { var h = step(k); if (h > 0) add(6 * W6, k, 'more', LIFT * (1 - h), h, pos); if (h > 0.5) count++; }
    if (d) { var end = base * W6, line = function (t) { var a = []; for (var r = 0; r <= RINGS; r++) a.push(pos(r, t)); return a; }; if (out ? step(0) > 0 : p > 0) { cuts.push(line(0)); cuts.push(line(end)); if (inn && d === 2 && step(1) > 0.5) cuts.push(line(end + W6)); } }
    tri.forEach(function (T) { T.q = T.q.map(function (v) { return [v[0], v[1], v[2] - low + T.lift]; }); });
    return { tri: tri, cuts: cuts.map(function (l) { return l.map(function (v) { return [v[0], v[1], v[2] - low]; }); }), top: [0, 0, -low], count: count };
  };
  var eye = function (v) { return [v[0], v[1] * sinE + v[2] * cosE, -v[1] * cosE + v[2] * sinE]; };       // to the right, up, towards the eye
  var BOX = null, box = function () {                                        // one frame for every number and every moment, so that nothing jumps
    if (BOX) return BOX; BOX = [1e9, -1e9, 1e9, -1e9];
    [3, 4, 5, 6, 7, 8].forEach(function (n) { for (var i = 0; i <= 12; i++) fold(n, i / 12).tri.forEach(function (T) { if (T.alpha > 0.4) T.q.forEach(function (v) { var e = eye(v); BOX = [Math.min(BOX[0], e[0]), Math.max(BOX[1], e[0]), Math.min(BOX[2], e[1]), Math.max(BOX[3], e[1])]; }); }); });
    return BOX;
  };

  var NOTES = {
    3: 'Three wedges go, and the sheet closes to a sharp tip. The snowman has one 3, at its crown.',
    4: 'Two wedges go: a blunter tip. The snowman has no 4.',
    5: 'One wedge goes, and the sheet closes to a low cone. The snowman has fifteen 5s.',
    6: 'Nothing goes and nothing comes in: the sheet lies flat. It can still bend one way, like a tube. The snowman has 141 of these.',
    7: 'One wedge comes in. The sheet has to rise and fall round the site: a saddle. The snowman has six 7s.',
    8: 'Two wedges come in: a deeper saddle. The snowman has no 8.' };
  var signed = function (v) { return v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'; };
  var cur = { n: 5 }, count = function (now) { return fold(cur.n, now.value / 100).count; };

  var draw = function (stage, W, now) {
    var n = cur.n, B = box(), a = Math.min((W - 12) / (B[1] - B[0]), 66), r = W < 420 ? 10 : 12, H = Math.round(a * (B[3] - B[2]) + 2 * r), F = fold(n, now.value / 100);
    var svg = own.svg(stage, W, H, 'A sheet of triangles round one site with ' + F.count + ' neighbours, ' + (now.value === 0 ? 'lying flat' : now.value === 100 ? 'folded: ' + (n < 6 ? 'a cone' : n > 6 ? 'a saddle' : 'part of a tube') : 'half folded') + '.');
    var S = function (v) { var e = eye(v); return [W / 2 + a * (e[0] - (B[0] + B[1]) / 2), H - r - a * (e[1] - B[2])]; };
    var hex = []; for (var k = 0; k < 6; k++) { var f = FRONT + PI / 6 + k * W6; hex.push(S([RINGS * Math.cos(f), RINGS * Math.sin(f), 0])); }
    svgEl('path', { class: 'wp-cv-tri gone', d: own.path(hex, true) }, svg);   // where the flat hexagon lay
    var T = F.tri.map(function (t) {
      var q = t.q, u = [0, 1, 2].map(function (i) { return q[1][i] - q[0][i]; }), v = [0, 1, 2].map(function (i) { return q[2][i] - q[0][i]; }), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(N[0], N[1], N[2]) || 1;
      if (N[2] < 0) N = N.map(function (x) { return -x; });
      return { t: t, z: (eye(q[0])[2] + eye(q[1])[2] + eye(q[2])[2]) / 3, lit: (N[0] * -0.5 + N[1] * -0.35 + N[2] * 0.79) / l, front: -N[1] * cosE + N[2] * sinE > 0 };
    }).sort(function (p, q) { return p.z - q.z; });
    var one = function (o) {
      var d = own.path(o.t.q.map(S), true), g = o.t.alpha < 1 ? svgEl('g', { opacity: o.t.alpha.toFixed(3) }, svg) : svg;
      svgEl('path', { class: 'wp-cv-tri ' + o.t.cls + ' solid', d: d }, g);
      svgEl('path', { class: 'wp-cv-shade', d: d, 'fill-opacity': clamp(Math.min(0.5, (o.front ? 0 : 0.16) + 0.62 * (0.86 - o.lit))).toFixed(3) }, g);
    };
    T.forEach(function (o) { if (!o.t.lift) one(o); });
    F.cuts.forEach(function (l) { svgEl('path', { class: 'wp-cv-cut', d: own.path(l.map(S)) }, svg); });
    T.forEach(function (o) { if (o.t.lift) one(o); });                         // a wedge on its way, over the rest
    var c = S(F.top), g = svgEl('g', { class: 'wp-cv-disc v' + F.count }, svg); svgEl('circle', { cx: c[0].toFixed(1), cy: c[1].toFixed(1), r: r }, g); own.text(g, '', c[0], c[1] + r * 0.37, String(F.count), 'middle');
  };

  // ---- the fold plays by itself when a number is picked: back to the flat hexagon, then on to the new shape
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)'), raf = 0, touched = false;
  var halt = function () { if (raf) cancelAnimationFrame(raf); raf = 0; };
  var glide = function (api, to, ms, then) { var from = api.now.value, t0 = 0; var tick = function (t) { if (!t0) t0 = t; var u = clamp((t - t0) / ms); raf = 0; api.set(from + (to - from) * u); if (u < 1) raf = requestAnimationFrame(tick); else if (then) then(); }; raf = requestAnimationFrame(tick); };
  var goal = function (n) { return n === 6 ? 0 : 100; }, time = function (n) { return 1500 + 550 * Math.abs(n - 6); };
  var enter = function (st, api) {
    halt(); var n = st.n;
    if (!touched || (calm && calm.matches)) { cur.n = n; api.set(goal(n)); return; }                      // as the page is read: folded, at rest
    var on = function () { cur.n = n; api.set(0); if (goal(n)) glide(api, goal(n), time(n)); };
    if (api.now.value > 0) glide(api, 0, 6.5 * api.now.value, on); else on();
  };

  own.start('curvature', function () {
    var api = own('curvature', {
      cls: 'wp-cv', max: 620, sketch: true, draw: draw, open: '5 neighbours', enter: enter, halt: halt,
      states: [3, 4, 5, 6, 7, 8].map(function (n) { return { name: n + ' neighbours', n: n, note: NOTES[n] }; }),
      badge: function (st) { return { text: String(st.n), cls: 'wp-cv-n v' + st.n, only: true }; },
      slider: { label: 'fold', min: 0, max: 100, step: 1, value: 100, text: function (v) { return v < 0.5 ? 'flat' : v > 99.5 ? (cur.n < 6 ? 'cone' : cur.n > 6 ? 'saddle' : 'tube') : Math.round(v) + ' %'; } },
      read: function (now) { var n = count(now); return [n + ' × 60° = <b>' + 60 * n + '°</b>', 'adds 6 − ' + n + ' = <b>' + signed(6 - n) + '</b>']; },
      lead: 'The number of neighbours bends the sheet.', caption: 'Each triangle brings 60° to the site. Every number starts from the flat hexagon, the dotted line. The sheet is bent, never stretched. Blue is the cut.'
    });
    var host = document.getElementById('fig-curvature'); touched = true; if (!api) return;
    ['pointerdown', 'keydown'].forEach(function (e) { host.addEventListener(e, function () { seen = true; }, { capture: true }); });
    var seen = !window.IntersectionObserver || (calm && calm.matches);         // once, when the figure first comes into view, the fold plays
    if (!seen) new IntersectionObserver(function (es, io) { if (seen) return io.disconnect(); if (es.some(function (e) { return e.intersectionRatio >= 0.6; })) { seen = true; io.disconnect(); enter({ n: cur.n }, (api.now.value = 0, api)); } }, { threshold: [0.6] }).observe(host.querySelector('.wp-chart-stage'));
  });
})();
