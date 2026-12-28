/* Weave, the method pages: simulate-figures.js, the figures of Simulate's page that show the v5 dome. They are drawn from
   runs of the scene "v5 dome (cm)" in Simulate itself (data/simulate-run.js, made by mk_sim_run.py): the points of the
   laths before and after, the values along them, the knots, the forces at the supports, the run's history.
   Needs figures.js, figures-live.js (WP.own) and simulate-figures.css. Hosts: fig-run, fig-supports, fig-knots,
   fig-settle, fig-energy, fig-loads, fig-spread, fig-values, fig-csv (with data/simulate-test.js, a made-up test), fig-fit, fig-giveway, fig-weave; from data/simulate-snowman.js: fig-snowman, fig-relaxed; from data/simulate-shots.js: fig-screen, fig-playbar, fig-monitor,
   fig-results, fig-display. */
(function () {
  'use strict';
  var WP = window.WeavePages, own = WP.own, svgEl = WP.svgEl, uid = 0;

  // ------------------------------------------------------------------ a run, unpacked once: the dome's, or the snowman's
  var unpack = function (D, per) {                                           // per: how many units of the file make a cm
    var pts = function (flat) { var out = [], k = 0; D.n.forEach(function (c) { var s = []; for (var i = 0; i < c; i++, k += 3) s.push([flat[k] / per, flat[k + 1] / per, flat[k + 2] / per]); out.push(s); }); return out; };
    var perSeg = function (flat) { var out = [], k = 0; if (!flat) return null; D.n.forEach(function (c) { out.push(flat.slice(k, k + c - 1)); k += c - 1; }); return out; };
    var A = { D: D, pts: pts, P0: pts(D.x0), P: pts(D.base.x), nrm: D.nrm ? pts(D.nrm.map(function (v) { return v * per / 100; })) : null, Mx: perSeg(D.base.Mx), N: perSeg(D.base.N), f: D.base.facts };
    // a lath is cut half way between its knots, so that at a knot the nearer piece is drawn over the farther one
    var at = D.n.map(function () { return []; }); D.base.knots.forEach(function (k) { at[k[0]].push(k[1]); at[k[2]].push(k[3]); });
    A.pieces = []; at.forEach(function (list, s) {
      var n = D.n[s], from = 0; list.sort(function (a, b) { return a - b; }); if (!list.length) { A.pieces.push([s, 0, n - 1, n >> 1]); return; }
      list.forEach(function (i, j) { var to = j < list.length - 1 ? Math.floor((i + list[j + 1]) / 2) : n - 1; A.pieces.push([s, from, to, i]); from = to; });
    });
    A.shape = function (name) { var r = D.runs[name]; return r && r.x ? pts(r.x) : null; };
    return A;
  };
  var A = null, SNOW = null;
  var get = function () { if (!A) { var D = (window.WeavePagesData || {}).simulateRun; if (D) A = unpack(D, 10); } return A; };
  var snow = function () { if (!SNOW) { var D = (window.WeavePagesData || {}).simulateSnowman; if (D) SNOW = unpack(D, 100); } return SNOW; };
  var num = function (v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009'); };   // 3 534, as the pages write numbers

  // ------------------------------------------------------------------ views and colours
  /** a view from az degrees about the vertical and el degrees above the ground (90 is from above): p in cm to [right, up, towards the eye] */
  var eye = function (az, el) {
    var a = az * Math.PI / 180, e = el * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e);
    return function (p) { var x = p[0] * ca - p[1] * sa, y = p[0] * sa + p[1] * ca; return [x, y * se + p[2] * ce, -y * ce + p[2] * se]; };
  };
  var ABOVE = eye(0, 90), SIDE = eye(-24, 33);
  /** fits the points P, seen through V, into a box of W px: p in cm to [px, py, depth]; .k px a cm, .H the height it takes */
  var frame = function (P, V, W, pad, top) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    P.forEach(function (s) { s.forEach(function (p) { var q = V(p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }); });
    var k = (W - 2 * pad) / (x1 - x0), f = function (p) { var q = V(p); return [pad + (q[0] - x0) * k, (top || 0) + pad + (y1 - q[1]) * k, q[2]]; };
    f.k = k; f.H = Math.round((top || 0) + 2 * pad + (y1 - y0) * k); return f;
  };
  var rgb = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); };
  var ramp = function (stops) { var C = stops.map(rgb); return function (t) { var x = Math.max(0, Math.min(1, t)) * (C.length - 1), i = Math.min(C.length - 2, Math.floor(x)), f = x - i; return 'rgb(' + [0, 1, 2].map(function (k) { return Math.round(C[i][k] + (C[i + 1][k] - C[i][k]) * f); }).join(',') + ')'; }; };
  // the two ramps Simulate's Display uses by default: one hue for what has no sign, two with a grey middle for what has one
  var SEQ = ['#440154', '#472d7b', '#3a538b', '#2c738e', '#20928c', '#26ad81', '#5ac864', '#aadc32', '#fde725'], DIV = ['#3b4cc0', '#6282ea', '#8fb1fe', '#bad0f8', '#dfdbd9', '#f4c6af', '#f59c7d', '#de614d', '#b40426'];
  var seq = ramp(SEQ), div = ramp(DIV);

  // ------------------------------------------------------------------ drawing the dome
  var longer = function (Q, e) {                                           // a line a little longer at both ends, so that neighbours leave no seam
    var n = Q.length, a = Q[0], b = Q[1], c = Q[n - 2], d = Q[n - 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
    return [[a[0] + (a[0] - b[0]) * e / la, a[1] + (a[1] - b[1]) * e / la]].concat(Q.slice(1, n - 1), [[d[0] + (d[0] - c[0]) * e / ld, d[1] + (d[1] - c[1]) * e / ld]]);
  };
  /** the laths: o.P their points, o.F the frame, o.cls a class for all of them, o.colour(s, i) the colour of segment i of lath s */
  var laths = function (svg, o) {
    var a = get(), F = o.F, w = Math.max(3, a.D.section[0] * F.k), g = svgEl('g', null, svg), Q = o.P.map(function (s) { return s.map(F); });
    a.pieces.map(function (pc) { return { pc: pc, z: Q[pc[0]][pc[3]][2] }; }).sort(function (p, q) { return p.z - q.z; }).forEach(function (it) {
      var s = it.pc[0], i0 = it.pc[1], i1 = it.pc[2], line = Q[s].slice(i0, i1 + 1);
      svgEl('path', { class: 'wp-dm-e', d: own.path(line), 'stroke-width': (w + 2).toFixed(1) }, g);
      if (!o.colour) { svgEl('path', { class: 'wp-dm-l' + (o.cls ? ' ' + o.cls : ''), d: own.path(longer(line, 0.6)), 'stroke-width': w.toFixed(1) }, g); return; }
      for (var i = i0; i < i1; i++) svgEl('path', { class: 'wp-dm-l', d: own.path(longer([Q[s][i], Q[s][i + 1]], 0.6)), 'stroke-width': w.toFixed(1), style: 'stroke:' + o.colour(s, i) }, g);
    });
    return Q;
  };
  /** the laths of a closed shape as ribbons that turn with it, so that one seen from its edge is narrow: o as for laths() */
  var ribbons = function (svg, o) {
    var a = o.of, F = o.F, half = a.D.section[0] / 2, all = svgEl('g', null, svg), back = svgEl('g', { class: 'wp-dm-back' }, all), front = svgEl('g', null, all), L = [], R = [], Z = [];
    o.P.forEach(function (s, si) {
      var l = [], r = [], z = []; s.forEach(function (p, i) {
        var u = s[Math.max(0, i - 1)], v = s[Math.min(s.length - 1, i + 1)], t = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], n = a.nrm[si][i], w = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]], k = half / (Math.hypot(w[0], w[1], w[2]) || 1);
        l.push(F([p[0] + w[0] * k, p[1] + w[1] * k, p[2] + w[2] * k])); r.push(F([p[0] - w[0] * k, p[1] - w[1] * k, p[2] - w[2] * k])); z.push(F(p)[2]);
      }); L.push(l); R.push(r); Z.push(z);
    });
    a.pieces.map(function (pc) { return { pc: pc, z: Z[pc[0]][pc[3]] }; }).sort(function (p, q) { return p.z - q.z; }).forEach(function (it) {
      var s = it.pc[0], i0 = it.pc[1], i1 = it.pc[2], g = it.z < o.back ? back : front, l = L[s].slice(i0, i1 + 1), r = R[s].slice(i0, i1 + 1);
      if (!o.colour) { svgEl('path', { class: 'wp-dm-rib', d: own.path(l.concat(r.slice().reverse()), true) }, g); }
      else for (var i = i0; i < i1; i++) { var c = o.colour(s, i); svgEl('path', { class: 'wp-dm-rib', d: own.path([L[s][i], L[s][i + 1], R[s][i + 1], R[s][i]], true), style: 'fill:' + c + ';stroke:' + c }, g); }
      svgEl('path', { class: 'wp-dm-rim', d: own.path(l) + own.path(r) }, g);
    });
  };
  /** the laths as thin dashed lines: where they were */
  var was = function (svg, P, F) { var g = svgEl('g', null, svg); P.forEach(function (s) { svgEl('path', { class: 'wp-dm-was', d: own.path(s.map(F)) }, g); }); };
  /** a key for a ramp: a bar w px wide with what its two ends mean */
  var key = function (svg, x, y, w, stops, lo, hi, name) {
    var id = 'wp-dm-g' + (++uid), defs = svgEl('defs', null, svg), lg = svgEl('linearGradient', { id: id }, defs);
    stops.forEach(function (c, i) { svgEl('stop', { offset: (100 * i / (stops.length - 1)).toFixed(1) + '%', 'stop-color': c }, lg); });
    svgEl('rect', { class: 'wp-dm-key', x: x.toFixed(1), y: y.toFixed(1), width: w.toFixed(1), height: 8, rx: 2, fill: 'url(#' + id + ')' }, svg);
    own.text(svg, 'wp-own-t', x, y + 23, lo); own.text(svg, 'wp-own-t', x + w, y + 23, hi, 'end'); if (name) own.text(svg, 'wp-own-t', x + w / 2, y - 7, name, 'middle');
  };
  var moved = function (P0, P, by) { return P0.map(function (s, si) { return s.map(function (p, i) { var q = P[si][i]; return [p[0] + (q[0] - p[0]) * by, p[1] + (q[1] - p[1]) * by, p[2] + (q[2] - p[2]) * by]; }); }); };
  var slid = function (K, over) { return K.filter(function (k) { return k[6] > over; }).length; };   // knots whose laths slid more than `over` hundredths of a cm
  var far = function (P0, P) { return P0.map(function (s, si) { return s.map(function (p, i) { var q = P[si][i]; return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); }); }); };

  // ------------------------------------------------------------------ fig-run: what the run did
  var drawRun = function (stage, W, now) {
    var a = get(), rest = !now.state || now.state.key === 'rest', F = frame(a.P0, SIDE, W, W < 480 ? 10 : 22, 4), H = F.H + (rest ? 44 : 6);
    var svg = own.svg(stage, W, H, rest ? 'The v5 dome at rest, its laths coloured by how far each point moved, over thin dashed lines where they were woven.' : 'The v5 dome as woven: twenty laths over and under each other on a low dome.');
    if (!rest) { laths(svg, { P: a.P0, F: F }); return; }
    var u = far(a.P0, a.P), top = a.f.moved; was(svg, a.P0, F);
    laths(svg, { P: a.P, F: F, colour: function (s, i) { return seq((u[s][i] + u[s][i + 1]) / 2 / top); } });
    var kw = Math.min(220, W * 0.5); key(svg, (W - kw) / 2, H - 30, kw, SEQ, '0', top.toFixed(1) + ' cm', null);
  };

  // ------------------------------------------------------------------ fig-supports: what the supports hold
  var HOLD = [['pinned', null, 'every end pinned'], ['fixed', 'fixed', 'every end fixed'], ['ground', 'ground', 'on the ground']];
  var drawSupports = function (stage, W, now) {
    var a = get(), D = a.D, name = now.state ? now.state.run : null, r = name ? D.runs[name] : D.base, P = name ? a.shape(name) : a.P;
    var pad = W < 480 ? 30 : 56, F = frame(a.P0, ABOVE, Math.min(W, 560), pad, 0), dx = (W - Math.min(W, 560)) / 2, H = F.H;
    var svg = own.svg(stage, W, H, 'The v5 dome from above with its supports. An arrow at each support shows the force with which it holds its lath.'), g = svgEl('g', { transform: 'translate(' + dx.toFixed(1) + ' 0)' }, svg);
    var Q = laths(g, { P: P, F: F, cls: 'pale' }), S = r.supports || [], top = 0; S.forEach(function (s) { top = Math.max(top, Math.hypot(s[2], s[3])); });
    var len = (W < 480 ? 26 : 48) / (top || 1);
    if (r.ground) { r.ground.forEach(function (s) { var p = Q[s[0]][s[1]]; svgEl('circle', { class: 'wp-dm-ground', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 7 }, g); }); return; }
    S.forEach(function (s) {
      var p = Q[s[0]][s[1]], v = [s[2] * len, -s[3] * len], l = Math.hypot(v[0], v[1]); if (l < 6) return;
      var u = [v[0] / l, v[1] / l], e = [p[0] - u[0] * 5, p[1] - u[1] * 5]; own.arrow(g, 'wp-dm-force', [e[0] - v[0], e[1] - v[1]], e, 8);
    });
    S.forEach(function (s) { var p = Q[s[0]][s[1]]; svgEl('circle', { class: 'wp-dm-sup', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 3.5 }, g); });
  };

  // ------------------------------------------------------------------ fig-knots: stuck or slipped
  var drawKnots = function (stage, W, now) {
    var a = get(), D = a.D, pad = W < 480 ? 14 : 30, w = Math.min(W, 540), F = frame(a.P0, ABOVE, w, pad, 0), dx = (W - w) / 2, H = F.H + 46;
    var svg = own.svg(stage, W, H, 'The v5 dome from above. A dot at each of its 130 knots: its size is the push between the two laths, its colour how far they slid on each other. The knots round the crown slid the farthest, those at the rim, beside the supports, hardly at all.'), g = svgEl('g', { transform: 'translate(' + dx.toFixed(1) + ' 0)' }, svg);
    var Q = laths(g, { P: a.P, F: F, cls: 'pale' }), top = a.f.Fn, far = a.f.slipMax * 100, R = function (fn) { return 1.6 + (W < 480 ? 4.2 : 6) * Math.sqrt(Math.max(0, fn) / top); };
    var held = {}; (D.base.supports || []).forEach(function (s) { held[s[0] + ' ' + s[1]] = true; });   // a support sits at a rim knot: a ring round it, so that its own dot stays seen
    D.base.knots.slice().sort(function (p, q) { return q[5] - p[5]; }).forEach(function (k) {
      var p = Q[k[0]][k[1]], q = Q[k[2]][k[3]];
      if (held[k[0] + ' ' + k[1]] || held[k[2] + ' ' + k[3]]) svgEl('circle', { class: 'wp-dm-held', cx: ((p[0] + q[0]) / 2).toFixed(1), cy: ((p[1] + q[1]) / 2).toFixed(1), r: (R(k[5]) + (W < 480 ? 2.4 : 3.4)).toFixed(1) }, g);
      svgEl('circle', { class: 'wp-dm-knot', cx: ((p[0] + q[0]) / 2).toFixed(1), cy: ((p[1] + q[1]) / 2).toFixed(1), r: R(k[5]).toFixed(1), style: 'fill:' + seq(k[6] / far) }, g);
    });
    var small = W < 480, kw = small ? 96 : 170, x = small ? 6 : W / 2 - 258, y = H - 30; key(svg, x, y, kw, SEQ, 'slid 0', a.f.slipMax.toFixed(1) + ' cm', null);
    x += kw + (small ? 18 : 40); [100, top].forEach(function (fn) { var r = R(fn); svgEl('circle', { class: 'wp-dm-knot open', cx: (x + r).toFixed(1), cy: y + 4, r: r.toFixed(1) }, svg); own.text(svg, 'wp-own-t', x + 2 * r + 5, y + 8, num(fn) + ' N'); x += 2 * r + 5 + (small ? 50 : 62); });
    svgEl('circle', { class: 'wp-dm-held', cx: (x + 7).toFixed(1), cy: y + 4, r: 6.4 }, svg); svgEl('circle', { class: 'wp-dm-sup', cx: (x + 7).toFixed(1), cy: y + 4, r: 3 }, svg); own.text(svg, 'wp-own-t', x + 19, y + 8, 'support');
  };

  // ------------------------------------------------------------------ a chart: a frame with its marks, and lines in it
  var chart = function (svg, box, o) {
    var X = function (v) { return box.x + (v - o.x[0]) / (o.x[1] - o.x[0]) * box.w; }, Y = function (v) { return box.y + box.h - (v - o.y[0]) / (o.y[1] - o.y[0]) * box.h; };
    o.yTicks.forEach(function (t) { svgEl('path', { class: 'wp-dm-grid', d: 'M' + box.x + ' ' + Y(t[0]).toFixed(1) + 'h' + box.w }, svg); own.text(svg, 'wp-own-t num', box.x - 6, Y(t[0]) + 4, t[1], 'end'); });
    o.xTicks.forEach(function (t) { svgEl('path', { class: 'wp-dm-tick', d: 'M' + X(t[0]).toFixed(1) + ' ' + (box.y + box.h) + 'v4' }, svg); own.text(svg, 'wp-own-t num', X(t[0]), box.y + box.h + 17, t[1], 'middle'); });
    svgEl('path', { class: 'wp-dm-axis', d: 'M' + box.x + ' ' + (box.y + box.h) + 'h' + box.w }, svg);
    return { X: X, Y: Y, line: function (cls, pts) { var d = '', pen = false; pts.forEach(function (p) { if (p[1] == null || !isFinite(p[1])) { pen = false; return; } d += (pen ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Math.max(box.y, Math.min(box.y + box.h, Y(p[1]))).toFixed(1); pen = true; }); return svgEl('path', { class: cls, d: d }, svg); } };
  };
  var lg = function (v) { return v > 0 ? Math.log(v) / Math.LN10 : null; };

  // ------------------------------------------------------------------ fig-settle: the run as the Monitor draws it
  var drawSettle = function (stage, W, now) {
    var a = get(), h = a.D.hist, n = h.n, m = h.res.length, st = now.state ? now.state.key : 'residual', it = function (j) { return j * (n - 1) / (m - 1); };
    var H = W < 480 ? 262 : 282, box = { x: 46, y: 28, w: W - 46 - 16, h: H - 28 - 48 }, svg, c, under = function () { own.text(svg, 'wp-own-t', box.x + box.w, H - 8, 'iterations', 'end'); };
    var xt = [0, 1000, 2000, 3000].map(function (v) { return [v, num(v)]; }).concat([[n, num(n)]]);
    if (st === 'parts') {
      svg = own.svg(stage, W, H, 'The energy the dome holds while it settles, part by part: bending is by far the largest, and all parts are level long before the run ends.');
      var topE = 0; ['bend', 'con', 'tors', 'str'].forEach(function (k) { h[k].forEach(function (v) { topE = Math.max(topE, v); }); }); topE = Math.ceil(topE / 20000) * 20000;
      c = chart(svg, box, { x: [0, n], y: [0, topE], xTicks: xt, yTicks: [0, topE / 2, topE].map(function (v) { return [v, num(v)]; }) });
      // three of the four lie close together, so the names stand as a key in the empty corner
      [['bend', 'bending', 'a'], ['con', 'contact', 'b'], ['tors', 'torsion', 'c'], ['str', 'stretch', 'd']].forEach(function (q, i) {
        var y = box.y + 18 + 16 * i, x = box.x + box.w - 72; c.line('wp-dm-line ' + q[2], h[q[0]].map(function (v, j) { return [it(j), v]; }));
        svgEl('path', { class: 'wp-dm-line ' + q[2], d: 'M' + x + ' ' + (y - 4) + 'h16' }, svg); own.text(svg, 'wp-own-t', x + 22, y, q[1]);
      });
      own.text(svg, 'wp-own-t', 2, 12, 'energy held, N cm'); under(); return;
    }
    var kin = st === 'movement', vals = kin ? h.kin : h.res, lo = kin ? -6 : -5, hi = kin ? 5 : 0, ticks = []; for (var d = lo; d <= hi; d += kin ? 2 : 1) ticks.push([d, d === 0 ? '1' : '1e' + d]);
    svg = own.svg(stage, W, H, kin ? 'The energy of the movement while the dome settles. It rises and is cut to zero again and again, lower each time.' : 'The residual of the run falling, with jumps, from about one half to the tolerance of one in ten thousand at iteration 3 534.');
    c = chart(svg, box, { x: [0, n], y: [lo, hi], xTicks: xt, yTicks: ticks });
    if (!kin) { svgEl('path', { class: 'wp-dm-tol', d: 'M' + box.x + ' ' + c.Y(-4).toFixed(1) + 'h' + box.w }, svg); own.text(svg, 'wp-own-t', box.x + 6, c.Y(-4) + 15, 'tolerance'); }
    c.line('wp-dm-line a', vals.map(function (v, j) { return [it(j), kin && !(v > 0) ? lo : lg(v)]; }));   // a stop is a zero: drawn at the foot
    own.text(svg, 'wp-own-t', 2, 12, kin ? 'energy of the movement, N cm' : 'residual'); under();
  };

  // ------------------------------------------------------------------ fig-energy: flat at rest, or at rest as built
  var drawEnergy = function (stage, W, now) {
    var a = get(), D = a.D, flat = now.choice !== 'asbuilt', f = flat ? a.f : D.runs.asbuilt.facts, rows = [['bending', 'bending'], ['contact', 'contact at the knots'], ['torsion', 'torsion'], ['shear', 'shear'], ['stretch', 'stretch']];
    var top = a.f.energy.bending, x0 = W < 480 ? 8 : 150, bw = W - x0 - 78, rh = W < 480 ? 40 : 28, H = rows.length * rh + 12;
    var svg = own.svg(stage, W, H, 'The energy held in the dome at rest, part by part, as bars.');
    rows.forEach(function (r, i) {
      var y = 8 + i * rh, v = f.energy[r[0]], by = W < 480 ? y + 18 : y + 4;
      own.text(svg, 'wp-own-t', W < 480 ? x0 : x0 - 10, W < 480 ? y + 10 : y + 15, r[1], W < 480 ? null : 'end');
      svgEl('rect', { class: 'wp-dm-track', x: x0, y: by, width: bw.toFixed(1), height: 12, rx: 2 }, svg);
      svgEl('rect', { class: 'wp-dm-bar', x: x0, y: by, width: Math.max(1, bw * v / top).toFixed(1), height: 12, rx: 2 }, svg);
      own.text(svg, 'wp-own-t num strong', W - 4, by + 11, num(v), 'end');
    });
  };

  // ------------------------------------------------------------------ fig-loads: a load at the crown, step by step
  var STEPS = [['base', 0], ['point100', 100], ['point200', 200], ['point400', 400], ['point800', 800]];
  var BY = 5;                                                               // the movement by the load is drawn this many times its size
  var loadTop = function (D) { return D.runs.point800.facts.byLoad; };
  var drawLoads = function (stage, W, now) {
    var a = get(), D = a.D, i = Math.round(now.value), name = STEPS[i][0], P = name === 'base' ? a.P : a.shape(name), small = W < 480, head = small ? 44 : 54;
    var F = frame(a.P, SIDE, W, small ? 10 : 22, head), H = F.H + 44, svg = own.svg(stage, W, H, 'The v5 dome with a load pressing down on one knot at its crown. The laths are coloured by how far the load moves each point.');
    var u = far(a.P, P), top = loadTop(D); if (i) was(svg, a.P, F);
    var Q = laths(svg, { P: moved(a.P, P, BY), F: F, colour: function (s, k) { return seq((u[s][k] + u[s][k + 1]) / 2 / top); } });
    if (i) { var p = Q[D.probe[0]][D.probe[1]], y = small ? 22 : 26; ['halo', ''].forEach(function (c) { own.arrow(svg, 'wp-dm-load ' + c, [p[0], y], [p[0], p[1] - 5], 10); }); own.text(svg, 'wp-own-t strong num', p[0], y - 8, STEPS[i][1] + ' N', 'middle'); }
    var kw = Math.min(220, W * 0.5); key(svg, (W - kw) / 2, H - 30, kw, SEQ, '0', top.toFixed(1) + ' cm', null);
  };

  // ------------------------------------------------------------------ fig-spread: one knot, or the whole dome
  var drawSpread = function (stage, W) {
    var D = get().D, one = [[0, 0]], all = [[0, 0]], own0 = D.base.facts.load;
    ['point100', 'point200', 'point400', 'point800'].forEach(function (n) { var f = D.runs[n].facts; one.push([f.load - own0, f.byLoad]); });
    ['udl0.005', 'udl0.01', 'udl0.02', 'udl0.05', 'udl0.1'].forEach(function (n) { var f = D.runs[n].facts; all.push([f.load - own0, f.byLoad]); });
    var H = W < 480 ? 250 : 270, box = { x: 40, y: 26, w: W - 40 - 18, h: H - 26 - 48 }, svg = own.svg(stage, W, H, 'Largest movement against the load. A load on one knot moves the dome 1.4 cm at 800 newton; the same dome moves less than 0.4 cm under 2 829 newton spread over all of it.');
    var c = chart(svg, box, { x: [0, 3000], y: [0, 1.5], xTicks: [0, 1000, 2000, 3000].map(function (v) { return [v, num(v)]; }), yTicks: [0, 0.5, 1, 1.5].map(function (v) { return [v, v ? v.toFixed(1) : '0']; }) });
    c.line('wp-dm-line a', one); c.line('wp-dm-line b', all);
    [[one, 'a'], [all, 'b']].forEach(function (q) { q[0].slice(1).forEach(function (p) { svgEl('circle', { class: 'wp-dm-dot ' + q[1], cx: c.X(p[0]).toFixed(1), cy: c.Y(p[1]).toFixed(1), r: 4 }, svg); }); });
    var L = one[one.length - 1], M = all[all.length - 1];
    own.text(svg, 'wp-own-t strong', c.X(L[0]) + 10, c.Y(L[1]) + 4, 'on one knot at the crown'); own.text(svg, 'wp-own-t strong', c.X(M[0]), c.Y(M[1]) - 12, 'spread over the dome', 'end');
    own.text(svg, 'wp-own-t', 2, 12, 'largest movement by the load, cm'); own.text(svg, 'wp-own-t', box.x + box.w, H - 8, 'load in all, N', 'end');
  };

  // ------------------------------------------------------------------ fig-values: a value along the laths
  var VAL = { Mx: { of: function (a) { return a.Mx; }, name: 'bending', unit: 'N cm', lo: 'bent one way', hi: 'the other way' }, N: { of: function (a) { return a.N; }, name: 'push and pull', unit: 'N', lo: 'pressed', hi: 'pulled' } };
  var drawValues = function (stage, W, now) {
    var a = get(), v = VAL[now.choice], T = v.of(a), top = 0, w = Math.min(W, 540), F = frame(a.P0, ABOVE, w, W < 480 ? 10 : 24, 0), dx = (W - w) / 2, H = F.H + 48;
    T.forEach(function (s) { s.forEach(function (x) { top = Math.max(top, Math.abs(x)); }); });
    var svg = own.svg(stage, W, H, 'The v5 dome from above, its laths coloured by the ' + v.name + ' in them.'), g = svgEl('g', { transform: 'translate(' + dx.toFixed(1) + ' 0)' }, svg);
    laths(g, { P: a.P, F: F, colour: function (s, i) { return div(0.5 + T[s][i] / top / 2); } });
    var kw = Math.min(300, W - 40), x = (W - kw) / 2; key(svg, x, H - 32, kw, DIV, '\u2212' + num(top), '+' + num(top) + ' ' + v.unit, null); own.text(svg, 'wp-own-t', x + kw / 2, H - 9, '0', 'middle');
    own.text(svg, 'wp-own-t', x, H - 39, v.lo); own.text(svg, 'wp-own-t', x + kw, H - 39, v.hi, 'end');
  };

  // ------------------------------------------------------------------ fig-giveway: the stability number, and the movement, as a spread load grows
  var SPREAD = ['base', 'udl0.005', 'udl0.01', 'udl0.02', 'udl0.05', 'udl0.1', 'udl0.12', 'udl0.14', 'udl0.16'];
  var spreadRuns = function (D) { return SPREAD.map(function (n) { var f = n === 'base' ? D.base.facts : D.runs[n].facts; return { load: f.load - D.base.facts.load, by: f.byLoad || 0, soft: 100 * f.soft / D.base.facts.soft, un: f.unstable }; }); };
  /** the load at which the number reaches zero, straight between the last run above it and the first below */
  var zeroAt = function (R) { for (var i = 1; i < R.length; i++) if (R[i].soft < 0) return R[i - 1].load + (R[i].load - R[i - 1].load) * R[i - 1].soft / (R[i - 1].soft - R[i].soft); return null; };
  var drawGiveway = function (stage, W) {
    var R = spreadRuns(get().D), z = zeroAt(R), small = W < 480, h1 = small ? 110 : 120, h2 = small ? 170 : 190, H = 26 + h1 + 52 + h2 + 50, xt = [0, 1000, 2000, 3000, 4000, 5000];
    var svg = own.svg(stage, W, H, 'Two diagrams over the same spread load. Above: the largest movement grows smoothly to 0.7 centimetres. Below: the stability number falls from 100 percent to zero at about ' + num(Math.round(z / 50) * 50) + ' newton.');
    var A1 = { x: 44, y: 26, w: W - 44 - 18, h: h1 }, A2 = { x: 44, y: 26 + h1 + 52, w: W - 44 - 18, h: h2 };
    var c1 = chart(svg, A1, { x: [0, 5000], y: [0, 1], xTicks: xt.map(function (v) { return [v, '']; }), yTicks: [[0, '0'], [0.5, '0.5'], [1, '1.0']] });
    var c2 = chart(svg, A2, { x: [0, 5000], y: [-25, 100], xTicks: xt.map(function (v) { return [v, num(v)]; }), yTicks: [[0, '0'], [50, '50'], [100, '100']] });
    svgEl('rect', { class: 'wp-dm-past', x: A2.x, y: c2.Y(0).toFixed(1), width: A2.w, height: (A2.y + A2.h - c2.Y(0)).toFixed(1) }, svg); svgEl('path', { class: 'wp-dm-axis', d: 'M' + A2.x + ' ' + c2.Y(0).toFixed(1) + 'h' + A2.w }, svg);
    [[c1, A1], [c2, A2]].forEach(function (q) { svgEl('path', { class: 'wp-dm-tol', d: 'M' + q[0].X(z).toFixed(1) + ' ' + q[1].y + 'v' + q[1].h }, svg); });
    c1.line('wp-dm-line b', R.map(function (r) { return [r.load, r.by]; })); c2.line('wp-dm-line a', R.map(function (r) { return [r.load, r.soft]; }));
    R.forEach(function (r) { svgEl('circle', { class: 'wp-dm-dot b', cx: c1.X(r.load).toFixed(1), cy: c1.Y(r.by).toFixed(1), r: 3.5 }, svg); svgEl('circle', { class: 'wp-dm-dot ' + (r.un ? 'bad' : 'a'), cx: c2.X(r.load).toFixed(1), cy: c2.Y(r.soft).toFixed(1), r: 4 }, svg); });
    own.text(svg, 'wp-own-t', 2, 12, 'largest movement by the load, cm'); own.text(svg, 'wp-own-t', 2, A2.y - 14, 'stability number, % of the unloaded dome');
    own.text(svg, 'wp-own-t', A2.x + 8, A2.y + A2.h - 8, 'unstable'); own.text(svg, 'wp-own-t', A2.x + A2.w, H - 8, 'load spread over the dome, N', 'end');
  };

  // ------------------------------------------------------------------ fig-weave: a lath over one and under the next, from the side
  var drawWeave = function (stage, W, now) {
    var half = now.choice === 'half', w = Math.min(W, 640), small = W < 480, n = small ? 3 : 4, gap = 14.3, k = w / (gap * n + 4), t = 0.8 * k, b2 = 2.0 * k, H = small ? 120 : 130, y0 = H / 2 + 2, off = half ? t / 2 : 0;   // 14.3 cm: half the dome's mean edge; k px a cm
    var svg = own.svg(stage, W, H, half ? 'A lath from the side as Weave lays it: over one lath, under the next, the two touching at every knot.' : 'The same lath without the offset: at every knot the two laths lie in one another.'), dx = (W - w) / 2, X = function (i) { return dx + (2 + gap * (i + 0.5)) * k; };
    var top = [], bot = [], N = 80, x0 = X(-0.5) + 0.2 * gap * k, x1 = X(n - 0.5) - 0.2 * gap * k;
    for (var j = 0; j <= N; j++) { var x = x0 + (x1 - x0) * j / N, u = (x - X(0)) / (gap * k), y = y0 - off * Math.cos(Math.PI * u); top.push([x, y - t / 2]); bot.unshift([x, y + t / 2]); }
    svgEl('path', { class: 'wp-dm-tol', d: 'M' + (dx + 2) + ' ' + y0 + 'H' + (dx + w - 2) }, svg);
    var lath = function () { svgEl('path', { class: 'wp-dm-side', d: own.path(top.concat(bot), true) }, svg); };
    lath(); for (var i = 0; i < n; i++) svgEl('rect', { class: 'wp-dm-cut' + (half ? '' : ' in'), x: (X(i) - b2 / 2).toFixed(1), y: (y0 + (i % 2 ? -off : off) - t / 2).toFixed(1), width: b2.toFixed(1), height: t.toFixed(1), rx: 1.5 }, svg);
    for (i = 0; i < n; i++) own.text(svg, 'wp-own-t', X(i), H - 8, i % 2 ? 'under' : 'over', 'middle');
    own.text(svg, 'wp-own-t', dx + 2, 14, 'the lattice, dashed');
  };

  // ------------------------------------------------------------------ fig-fit: a test, and the value that fits it
  /** the curve of the knot's movement (cm) at the loads P for a stiffness k: straight between the two calculated stiffnesses beside it */
  var curveAt = function (f, k) { var i = 0; while (i < f.k.length - 2 && k > f.k[i + 1]) i++; var t = (k - f.k[i]) / (f.k[i + 1] - f.k[i]); return f.P.map(function (_, j) { return f.move[i][j] + (f.move[i + 1][j] - f.move[i][j]) * t; }); };
  var madeUp = function () { return (window.WeavePagesData || {}).simulateTest; };
  var drawFit = function (stage, W, now) {                                   // left: the curves one round has tried; right: how far each value is from the test
    var f = get().D.fit, T = madeUp(), r = now.state ? now.state.r : T.rounds.length - 1, wide = W >= 560, best = fitBest(T, r), top = 16;
    var w1 = wide ? Math.round(W * 0.56) : W, h1 = wide ? 290 : 240, h2 = wide ? 290 : 172, H = wide ? 290 : h1 + h2 + 8, svg = own.svg(stage, W, H, 'Left, force against movement at the crown: the made-up test as rings, the curves of round ' + r + ' as lines. Right, the misfit of every value tried so far.');
    var xt = [0, 4, 8, 12, 16].map(function (v) { return [v, String(v)]; }), box = { x: 44, y: 26, w: w1 - 44 - (wide ? 14 : 10), h: h1 - 26 - 48 };
    var c = chart(svg, box, { x: [0, top], y: [0, 850], xTicks: xt, yTicks: [0, 200, 400, 600, 800].map(function (q) { return [q, String(q)]; }) });
    var id = 'wp-fit-' + (++uid), cp = svgEl('clipPath', { id: id }, svgEl('defs', null, svg)); svgEl('rect', { x: box.x, y: box.y, width: box.w, height: box.h }, cp);
    var g = svgEl('g', { 'clip-path': 'url(#' + id + ')' }, svg), curve = function (k, cls) { var m = curveAt(f, k); svgEl('path', { class: cls, d: own.path(f.P.map(function (P, j) { return [c.X(10 * m[j]), c.Y(P)]; })) }, g); };
    T.rounds[r].forEach(function (q) { if (q[0] !== best[0]) curve(q[0], 'wp-dm-line d try'); }); curve(best[0], 'wp-dm-line a best');
    f.test.forEach(function (q) { svgEl('circle', { class: 'wp-dm-dot test', cx: c.X(10 * q[0]).toFixed(1), cy: c.Y(q[1]).toFixed(1), r: 4 }, svg); });
    own.text(svg, 'wp-own-t', 2, 12, 'force, N'); own.text(svg, 'wp-own-t', box.x + box.w, h1 - 8, 'movement of the knot, mm', 'end');
    var b2 = wide ? { x: w1 + 40, y: 26, w: W - w1 - 40 - 14, h: 290 - 26 - 48 } : { x: 44, y: h1 + 8 + 26, w: W - 54, h: h2 - 26 - 48 }, d = chart(svg, b2, { x: [f.k[0], f.k[f.k.length - 1]], y: [0, 22], xTicks: [[0.7, '0.7'], [1, '1.0'], [1.3, '1.3']], yTicks: [[0, '0'], [10, '10'], [20, '20']] });
    own.text(svg, 'wp-own-t', b2.x - 42 + (wide ? 8 : 0), b2.y - 14, 'misfit, %'); own.text(svg, 'wp-own-t', b2.x + b2.w, b2.y + b2.h + 40, 'stiffness \u00d7', 'end');
    T.rounds.slice(0, r + 1).forEach(function (R, i) { R.forEach(function (q) { if (q[0] !== best[0]) svgEl('circle', { class: 'wp-dm-dot ' + (i === r ? 'b' : 'old'), cx: d.X(q[0]).toFixed(1), cy: d.Y(q[1]).toFixed(1), r: i === r ? 4 : 3 }, svg); }); });
    svgEl('circle', { class: 'wp-dm-dot a', cx: d.X(best[0]).toFixed(1), cy: d.Y(best[1]).toFixed(1), r: 5 }, svg);
  };
  var fitBest = function (T, r) { var b = null; T.rounds.slice(0, r + 1).forEach(function (R) { R.forEach(function (q) { if (!b || q[1] < b[1]) b = q; }); }); return b; };

  // ------------------------------------------------------------------ fig-csv: the file of the machine, row by row, and the curve it makes
  var drawCsv = function (stage, W, now) {
    var T = madeUp(), R = T.rows, i = Math.max(0, Math.min(R.length - 1, Math.round(now.value) - 1)), wide = W >= 560, tw = wide ? 270 : Math.min(W, 300), rows = wide ? 9 : 5, lh = 20, th = 34 + rows * lh + 8, H = wide ? 290 : th + 12 + 250;
    var svg = own.svg(stage, W, H, 'Left, the rows of the machine\u2019s file with row ' + (i + 1) + ' marked. Right, force against travel, drawn up to that row.'), tx = wide ? 0 : (W - tw) / 2, ty = wide ? 26 : 0;
    svgEl('rect', { class: 'wp-csv-card', x: tx + 0.5, y: ty + 0.5, width: tw - 1, height: th, rx: 8 }, svg); own.text(svg, 'wp-csv-t head', tx + 10, ty + 21, 'Load (N);Time (s);Displacement (mm)');
    var from = Math.max(0, Math.min(R.length - rows, i - (rows >> 1))), one = function (v, n) { return v.toFixed(n); };
    svgEl('rect', { class: 'wp-csv-on', x: tx + 5, y: ty + 32 + (i - from) * lh, width: tw - 10, height: lh, rx: 4 }, svg);
    for (var k = 0; k < rows; k++) {
      var q = R[from + k], t = svgEl('text', { class: 'wp-csv-t' + (from + k === i ? ' on' : from + k > i ? ' next' : ''), x: tx + 10, y: ty + 32 + k * lh + 14 }, svg), put = function (cls, s) { var e = svgEl('tspan', cls ? { class: cls } : null, t); e.textContent = s; };
      put('f', one(q[0], 1)); put('', ';' + one(q[1], 1) + ';'); put('d', one(q[2], 2));
    }
    var bx = wide ? tw + 62 : 44, by = wide ? 26 : th + 12 + 26, box = { x: bx, y: by, w: W - bx - 14, h: (wide ? 290 : 250) - 26 - 48 };
    var c = chart(svg, box, { x: [0, 16], y: [0, 850], xTicks: [0, 4, 8, 12, 16].map(function (v) { return [v, String(v)]; }), yTicks: [0, 200, 400, 600, 800].map(function (v) { return [v, String(v)]; }) }), P = R.map(function (r) { return [r[2], r[0] - T.rest]; });
    own.text(svg, 'wp-own-t', bx - 42, by - 14, 'force, N'); own.text(svg, 'wp-own-t', box.x + box.w, by + box.h + 40, 'travel, mm', 'end');
    c.line('wp-dm-line d', P); c.line('wp-dm-line a', P.slice(0, i + 1));
    var x = c.X(P[i][0]), y = Math.min(box.y + box.h, c.Y(P[i][1])); svgEl('path', { class: 'wp-dm-tol', d: 'M' + box.x + ' ' + y.toFixed(1) + 'H' + x.toFixed(1) + 'V' + (box.y + box.h) }, svg);
    svgEl('circle', { class: 'wp-dm-dot a', cx: x.toFixed(1), cy: y.toFixed(1), r: 5 }, svg);
  };

  // ------------------------------------------------------------------ fig-snowman, fig-relaxed: the page's snowman as designed and at rest
  var drawSnowman = function (stage, W, now) {
    var a = snow(), st = now.state ? now.state.key : 'rest', w = Math.min(W, 340), V = eye(20, 10), ext = a.P0.concat(a.P), F = frame(ext, V, w, 14, 0), dx = (W - w) / 2, H = F.H + 46, mid = 0, n = 0;
    ext.forEach(function (s) { s.forEach(function (p) { mid += V(p)[2]; n++; }); }); mid /= n;
    var svg = own.svg(stage, W, H, st === 'design' ? 'The snowman as Model designed it, its laths lying on the lattice.' : st === 'rest' ? 'The snowman at rest, its laths coloured by how far they moved from the design.' : 'The snowman at rest, its laths coloured by how hard they are bent.'), g = svgEl('g', { transform: 'translate(' + dx.toFixed(1) + ' 0)' }, svg);
    if (st === 'design') { ribbons(g, { of: a, P: a.P0, F: F, back: mid }); return; }
    var u = far(a.P0, a.P), top = a.f.moved, kw = Math.min(220, W * 0.55), m = Math.max(-a.f.Mx[0], a.f.Mx[1]);
    ribbons(g, { of: a, P: a.P, F: F, back: mid, colour: st === 'rest' ? function (s, i) { return seq((u[s][i] + u[s][i + 1]) / 2 / top); } : function (s, i) { return seq(Math.abs(a.Mx[s][i]) / m); } });
    key(svg, (W - kw) / 2, H - 30, kw, SEQ, '0', st === 'rest' ? top.toFixed(1) + ' cm' : num(m) + ' N cm', null);
  };

  // ------------------------------------------------------------------ the figures
  var b = function (v) { return '<b>' + v + '</b>'; };
  own.start('run', function () {
    var f = get().f;
    own('run', { cls: 'wp-dm', max: 700, draw: drawRun, open: 'at rest',
      states: [{ key: 'woven', name: 'woven', note: 'The laths as Weave lays them on the lattice: flat laths bent over a dome, held at both ends.' },
        { key: 'rest', name: 'at rest', note: 'After ' + num(f.it) + ' iterations all forces cancel. The colour says how far each point has moved from where it was woven, the thin dashed lines.' }],
      read: function () { return ['at rest after ' + b(num(f.it)) + ' iterations', 'largest movement ' + b(f.moved.toFixed(1) + ' cm'), b(slid(get().D.base.knots, 10)) + ' of ' + get().D.base.knots.length + ' knots slid more than 1 mm']; },
      lead: 'What a run does.', caption: 'The v5 dome before and after its run in Simulate, with nothing on it but its own 40 N. The weave moves itself: run without its weight, the dome ends in the same place.' });
  });
  own.start('supports', function () {
    var D = get().D, have = HOLD.filter(function (h) { return !h[1] || (D.runs[h[1]] && D.runs[h[1]].x); });
    own('supports', { cls: 'wp-dm', max: 640, draw: drawSupports, open: 'every end pinned',
      states: have.length > 1 ? have.map(function (h) { return { run: h[1], name: h[2], note: h[1] === 'fixed' ? 'A fixed end cannot turn either, and has to hold more.' : h[1] === 'ground' ? 'No supports. The dome stands on a level plane. Only the ringed ends touch it, and each carries a fifth of the weight.' : 'A pinned end cannot move and is free to turn. This is how the scene comes.' }; }) : null,
      read: function (now) { var r = now.state && now.state.run ? D.runs[now.state.run] : D.base, f = r.facts; return f.supports ? [b(f.supports) + ' supports', 'each holds ' + b(num(f.supMin) + ' to ' + num(f.supMax) + ' N'), 'the dome weighs ' + b(num(f.load) + ' N')] : [b(r.ground ? r.ground.length : 0) + ' of 40 ends on the ground', 'largest movement ' + b(f.moved.toFixed(1) + ' cm')].concat(f.conv ? [] : ['not at rest after ' + b(num(f.it))]); },
      lead: 'What the supports hold.', caption: 'The dome from above, at rest. An arrow is the sideways force with which a support holds its lath. A single support holds many times the dome\u2019s weight, because the bent and woven laths push and pull on their ends. Round the rim these forces cancel.' });
  });
  own.start('knots', function () {
    var f = get().f;
    own('knots', { cls: 'wp-dm', max: 640, draw: drawKnots,
      read: function () { var K = get().D.base.knots; return [b(slid(K, 10)) + ' of ' + K.length + ' knots slid more than 1 mm', 'the farthest ' + b(f.slipMax.toFixed(1) + ' cm'), 'hardest push ' + b(num(f.Fn) + ' N')]; },
      lead: 'Where the weave slid.', caption: 'The dome from above, at rest. A dot at every knot: the larger, the harder the two laths press on each other; the lighter, the farther they slid on each other on the way to rest.' });
  });
  own.start('settle', function () {
    own('settle', { cls: 'wp-dm', max: 640, draw: drawSettle, open: 'residual',
      states: [{ key: 'residual', name: 'residual', note: 'The largest force that is not yet balanced, against the force the run takes as its measure. Below the tolerance the run says converged.' },
        { key: 'movement', name: 'energy of the movement', note: 'Each time this energy passes a peak, the solver stops all movement and lets go again. Every sharp drop of the line is such a stop.' },
        { key: 'parts', name: 'energy by part', note: 'What the dome holds, in the units of the scene. The parts are level long before the residual is under the tolerance.' }],
      lead: 'A run, as the Monitor draws it.', caption: 'The dome\u2019s run, iteration by iteration, redrawn from the run itself.' });
  });
  own.start('energy', function () {
    var D = get().D; if (!D.runs.asbuilt) throw new Error('the run "asbuilt" is not in the data');
    own('energy', { cls: 'wp-dm', max: 600, draw: drawEnergy,
      choice: { label: 'the laths are', options: [['flat', 'flat at rest'], ['asbuilt', 'at rest as built']], value: 'flat' },
      read: function (now) { var f = now.choice === 'asbuilt' ? D.runs.asbuilt.facts : D.base.facts; return ['a support holds up to ' + b(num(f.supMax) + ' N'), 'largest moment ' + b(num(Math.max(-f.Mx[0], f.Mx[1])) + ' N cm')]; },
      lead: 'Flat at rest.', caption: 'The energy the dome holds at rest, in N cm, before any load is added. With activation 1 a lath wants to be flat, and weaving it over the dome bends it. With activation 0 it is at rest in the shape it was woven in.' });
  });
  own.start('loads', function () {
    var D = get().D, have = STEPS.filter(function (s) { return s[0] === 'base' || (D.runs[s[0]] && D.runs[s[0]].x); }); if (have.length < STEPS.length) throw new Error('the runs with a load at the crown are not in the data');
    own('loads', { cls: 'wp-dm', max: 700, draw: drawLoads,
      slider: { label: 'load at the crown', min: 0, max: STEPS.length - 1, step: 1, value: 4, play: 900, text: function (v) { return STEPS[Math.round(v)][1] + ' N'; } },
      read: function (now) { var s = STEPS[Math.round(now.value)], f = (s[0] === 'base' ? D.base : D.runs[s[0]]).facts; return ['the load moves the knot ' + b((f.byLoad || 0).toFixed(1) + ' cm'), 'largest moment ' + b(num(Math.max(-f.Mx[0], f.Mx[1])) + ' N cm')]; },
      lead: 'A load at the crown.', caption: 'One knot is pressed down, as a test machine does. The colour is the movement the load adds to the dome at rest, the thin dashed lines; it is drawn ' + BY + ' times its size. Each step is a run of its own.' });
  });
  own.start('spread', function () {
    var D = get().D, f = D.runs['udl0.1'].facts, p = D.runs.point800.facts;
    own('spread', { cls: 'wp-dm', max: 600, draw: drawSpread,
      read: function () { return ['one knot, 800 N: ' + b(p.byLoad.toFixed(1) + ' cm'), 'spread, ' + num(f.load - D.base.facts.load) + ' N: ' + b(f.byLoad.toFixed(1) + ' cm')]; },
      lead: 'One knot, or the whole dome.', caption: 'Nine runs of the dome. A load on one knot bends the few laths near it. A load spread over all of them is carried as a dome carries it, and moves it far less.' });
  });
  own.start('giveway', function () {
    var R = spreadRuns(get().D), z = zeroAt(R), at = R.filter(function (r) { return r.load <= z; }).pop();
    own('giveway', { cls: 'wp-dm', max: 600, draw: drawGiveway,
      read: function () { return ['the number reaches zero at about ' + b(num(Math.round(z / 50) * 50) + ' N'), 'the dome has moved only ' + b(at.by.toFixed(1) + ' cm')]; },
      lead: 'How far from giving way.', caption: 'Nine runs of the dome under a spread load that grows. The movement gives no warning: it grows smoothly. The stability number falls to zero, and past it the dome can leave its shape at a touch.' });
  });
  own.start('weave', function () {
    own('weave', { cls: 'wp-dm', max: 640, draw: drawWeave,
      choice: { label: 'knot pre-offset', options: [['half', 'half height'], ['none', 'none']], value: 'half' },
      read: function (now) { return now.choice === 'half' ? ['the two centre lines at a knot ' + b('0.8 cm') + ' apart, one thickness'] : ['the two centre lines at a knot ' + b('0 cm') + ' apart']; },
      lead: 'Over one, under the next.', caption: 'A lath of the dome from the side, with the laths it crosses cut through. Weave moves the upper lath up by half its thickness and the lower one down, so that they touch when the run begins.' });
  });
  own.start('values', function () {
    own('values', { cls: 'wp-dm', max: 640, draw: drawValues,
      choice: { label: 'colour by', options: [['Mx', 'bending Mx'], ['N', 'push and pull N']], value: 'Mx' },
      read: function (now) { var f = get().f, r = f[now.choice], u = VAL[now.choice].unit; return ['from ' + b('\u2212' + num(-r[0])) + ' to ' + b('+' + num(r[1]) + ' ' + u), now.choice === 'Mx' ? 'largest beside the opening at the crown' : 'largest at the rim']; },
      lead: 'A value along the laths.', caption: 'The dome from above, at rest. Pale is near zero, a full colour is the largest value of its sign. Bending is mostly of one sign, because flat laths are bent over a dome; passing over one and under the next makes it rise and fall from knot to knot.' });
  });
  var snowStates = [{ key: 'design', name: 'as designed', note: 'The laths lie on the lattice as Model made it.' }, { key: 'rest', name: 'at rest', note: 'The run has let the laths find their own shape. The colour says how far each point moved.' }];
  own.start('snowman', function () {
    var f = snow().f;
    own('snowman', { cls: 'wp-dm', max: 640, draw: drawSnowman, open: 'at rest',
      states: snowStates.concat([{ key: 'bent', name: 'bending', note: 'The colour says how hard a lath is bent, whichever way.' }]),
      read: function () { return ['at rest after ' + b(num(f.it)) + ' iterations', 'largest movement ' + b(f.moved.toFixed(1) + ' cm') + ' of ' + f.height.toFixed(1) + ' cm height']; },
      lead: 'The snowman, relaxed.', caption: 'The snowman of these pages, woven from laths of 1.0 by 0.2 cm and held at its base. Assemble can show the plan on this shape.' });
  });
  own.start('relaxed', function () {
    var f = snow().f;
    own('relaxed', { cls: 'wp-dm', max: 640, draw: drawSnowman, open: 'at rest', states: snowStates,
      read: function () { return ['the laths lie up to ' + b(f.moved.toFixed(1) + ' cm') + ' from the design']; },
      lead: 'Designed and relaxed.', caption: 'The same snowman on the shape Model gave it and on the shape Simulate found. The plan is the same on both.' });
  });
  own.start('csv', function () {
    var T = madeUp(); if (!T) throw new Error('data/simulate-test.js is not there');
    own('csv', { cls: 'wp-dm', max: 700, draw: drawCsv,
      slider: { label: 'row', min: 1, max: T.rows.length, step: 1, value: 24, play: 90, text: function (v) { return Math.round(v) + ' of ' + T.rows.length; } },
      read: function (now) { var q = T.rows[Math.round(now.value) - 1]; return ['travel ' + b(q[2].toFixed(2) + ' mm'), 'force ' + q[0].toFixed(1) + ' \u2212 ' + T.rest.toFixed(1) + ' = ' + b((q[0] - T.rest).toFixed(1).replace('-', '\u2212') + ' N')]; },
      lead: 'A row is a point.', caption: 'The machine writes a row for every moment. Travel is how far along, force is how high. Before the probe moves the machine already reads ' + T.rest.toFixed(1) + ' N; Test takes that off every row. The rows are made up.' });
  });
  own.start('fit', function () {
    var f = get().D.fit, T = madeUp(); if (!f || !T) throw new Error('the runs with other stiffnesses, or the made-up test, are not in the data');
    var last = T.rounds.length - 1, note = function (r) {
      var q = fitBest(T, r), v = q[0].toFixed(2), m = q[1].toFixed(1) + '\u00a0%';
      return r === 0 ? 'One value to start with. At ' + v + ' the dome is too stiff, and its curve misses the test by ' + m + '.' : r === 1 ? 'Eight values around the first. The best, ' + v + ', misses the test by ' + m + '.' : r === last ? 'The last two rounds have gained next to nothing, so the search ends. It keeps ' + v + ', ' + m + ' from the test.' : 'Eight more, nearer to the better ones. The best so far is ' + v + ', ' + m + ' from the test.'; };
    own('fit', { cls: 'wp-dm', max: 700, draw: drawFit, open: 'round ' + last,
      states: T.rounds.map(function (_, r) { return { name: r ? 'round ' + r : 'start', r: r, note: note(r) }; }), badge: function (st) { return { text: String(st.r), only: true }; },
      read: function (now) { var r = now.state ? now.state.r : last, q = fitBest(T, r); return [b(1 + 8 * r) + ' values tried', 'best ' + b(q[0].toFixed(2)), 'misfit ' + b(q[1].toFixed(1) + ' %')]; },
      lead: 'Fit tries, compares, and tries again.', caption: 'The rings are the test. Blue is the best value so far, the thin lines are the others of the round. The test is made up; the curves come from runs of the v5 dome, and the search is the one Test uses, here with one value only.' });
  });

  // ------------------------------------------------------------------ pictures of Simulate itself, its places numbered
  var shot = function (id, part, o) {
    var el = document.getElementById('fig-' + id), S = (window.WeavePagesData || {}).simulateShots; if (!el || !S) return; var P = S[part], B = P.boxes || P.parts;
    o.pic = { w: P.w, h: P.h, light: P.light, dark: P.dark }; o.marks = o.marks(B); WP.shot(el, o); if (o.tall) el.classList.add('wp-shot-tall');
  };
  var start = function (fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); };
  start(function () {
    var two = function (w) { return w < 520 ? 1 : 2; }, R = [0.25, -0.5];
    shot('screen', 'screen', {
      alt: 'Simulate\u2019s screen with the v5 dome at rest: the top bar, the rail with the panel of Loads on the left, the cube, Display and Monitor on the right, the play bar at the foot.',
      marks: function (B) { return [
        { box: B.ws, at: 'b', shift: [-0.5, -0.25], name: 'Model, Assemble, Simulate', what: 'the three workspaces' },
        { box: B.file, at: 'b', shift: [-0.5, -0.25], name: 'File menu', what: 'Open, Examples, Export, Model option with the units' },
        { box: B.solver, at: 'b', shift: [-0.5, 0.1], name: 'solver', what: 'what calculates: the graphics chip, or the processor' },
        { box: B.more, at: 'br', shift: [-0.95, -0.25], name: 'More', what: 'the panels, Mouse and touch, the method page' },
        { box: B.rail, at: 'b', shift: [-0.5, -0.15], name: 'rail', what: 'Simulate\u2019s groups, in the order of the work' },
        { box: B.panel, at: 'br', name: 'panel', what: 'the settings of the group in front, here Loads' },
        { box: B.legend, at: 'r', shift: [0.2, -0.5], name: 'key', what: 'what the colours on the laths mean' },
        { box: B.display, at: 'l', shift: [-1.05, -0.5], name: 'Display', what: 'colours, diagrams, what the view draws' },
        { box: B.monitor, at: 'l', shift: [-1.05, -0.5], name: 'Monitor', what: 'how the run goes' },
        { box: B.bar, at: 'tl', shift: [-0.7, -0.7], name: 'play bar', what: 'run, step, reset, and where the run stands' },
      ]; },
      caption: 'The v5 dome at rest, coloured by the bending in its laths. The arrow named probe is where a test presses.' });
    shot('playbar', 'bar', {
      alt: 'Simulate\u2019s play bar at iteration 3 534: run, step, reset, the slider of the iterations, the most iterations, Zero, Step, and the state of the run.',
      marks: function (B) { return [
        { box: B.run, at: 't', shift: [-0.5, -1.12], name: 'run, pause', what: 'until the forces cancel, or the most iterations are reached' },
        { box: B.step, at: 'b', shift: [-0.5, 0.12], name: 'step', what: 'as many iterations as Step says' },
        { box: B.reset, at: 't', shift: [-0.5, -1.12], name: 'reset', what: 'back to the woven shape' },
        { box: B.slider, at: 'b', shift: [-0.5, 0.35], name: 'iterations', what: 'where the run stands, against the most iterations' },
        { box: B.max, at: 't', shift: [-0.5, -1.12], name: 'most iterations', what: 'where a run stops at the latest' },
        { box: B.zero, at: 'b', shift: [-0.5, 0.12], name: 'Zero', what: 'the shape as it is now becomes the one movements are counted from' },
        { box: B.stepn, at: 't', shift: [-0.5, -1.12], name: 'Step', what: 'iterations a step' },
        { box: B.read, at: 'b', shift: [-0.5, 0.35], name: 'the run', what: 'its residual, and the strands and knots' },
      ]; }, cols: function (w) { return w < 520 ? 1 : w < 760 ? 2 : 3; } });
    shot('monitor', 'monitor', { tall: true, cols: two,
      alt: 'The Monitor after the run of the v5 dome: the state, the diagrams of convergence and energy, and the folds Knots, Stability, Probe, Test and Extremes.',
      marks: function (B) { return [
        { box: B.state, at: 'r', shift: R, name: 'state', what: 'iterations, residual, converged or not' },
        { box: B.conv, at: 'r', shift: R, name: 'Convergence', what: 'the residual falls to the tolerance; the energy of the movement is stopped again and again' },
        { box: B.energy, at: 'r', shift: R, name: 'Energy', what: 'what the weave holds, part by part' },
        { box: B.knots, at: 'r', shift: R, name: 'Knots', what: 'follow single knots through the run' },
        { box: B.stab, at: 'r', shift: R, name: 'Stability', what: 'how near the shape is to giving way' },
        { box: B.probe, at: 'r', shift: R, name: 'Probe \u00b7 UTM', what: 'force and movement where a test presses' },
        { box: B.test, at: 'r', shift: R, name: 'Test', what: 'the measured curve beside the calculated one' },
        { box: B.extremes, at: 'r', shift: R, name: 'Extremes', what: 'the smallest and largest of every value' },
      ]; }, caption: 'The Monitor when the v5 dome has come to rest.' });
    shot('results', 'results', { tall: true, cols: two,
      alt: 'The Results panel for the v5 dome: the strands with their pieces, the joints with the moment at each, and the relaxed shape.',
      marks: function (B) { return [
        { box: B.diagram, at: 'r', shift: R, name: 'Diagram', what: 'a value drawn as a curve along the laths' },
        { box: B.strands, at: 'r', shift: R, name: 'strands and their pieces', what: 'two bars one above the other are a joint' },
        { box: B.joints, at: 'r', shift: R, name: 'joints and their moment', what: 'the hardest worked first; a click shows it in the view' },
        { box: B.shape, at: 'r', shift: R, name: 'relaxed shape', what: 'handed to Assemble when a run converges' },
      ]; }, caption: 'Results for the v5 dome, with laths of 100\u00a0cm.' });
    shot('display', 'display', { tall: true, cols: two,
      alt: 'Simulate\u2019s Display panel: the colour of the laths, the diagrams, what the view draws, and the scale of the deformation.',
      marks: function (B) { return [
        { box: B.colour, at: 'r', shift: R, name: 'laths by', what: 'family, or a value of the run: Mx, N, Fn, slip and more' },
        { box: B.diagram, at: 'r', shift: R, name: 'diagram', what: 'one value as a curve along every lath' },
        { box: B.view, at: 'r', shift: R, name: 'view', what: 'what is drawn: laths, knots, loads, supports, probes' },
        { box: B.deform, at: 'r', shift: R, name: 'deformation \u00d7', what: 'the movement drawn larger than it is' },
      ]; } });
  });
})();
