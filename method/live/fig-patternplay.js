/* A4, Assemble, Pattern: the five patterns on a small lattice, woven step by step as Assemble plans them. Host: fig-patternplay.
   Needs figures.js, own-kit.js, own-kit.css, data/pattern-plans.js. Drawn as the original page draws them (WeaveTogether-Method.html, makeWeave and drawWeave):
   a strip is a ribbon through its knots, and at each knot the strip on top is drawn once more within the strip under it. */
(function () {
  'use strict';
  var WP = window.WeavePages, htmlEl = WP.htmlEl, own = WP.own, D = window.WeavePagesData || {}, CS = 0.1, EXT = 0.12, memo = {};

  /** a packed pattern and its plan, made drawable; lengths in edges of the lattice, y up */
  function weave(key) {
    if (memo[key]) return memo[key];
    var geo = D.patternPlans.geo[key], plan = D.patternPlans.plan[key], X = geo.X, hw = geo.w / 2, through = {}, order = [], box = [1e9, 1e9, -1e9, -1e9];
    var pieces = plan.P.map(function (r, i) {
      var ids = r[4], n = ids.length, P = ids.map(function (e) { return [X[5 * e] / 100, X[5 * e + 1] / 100, X[5 * e + 2] / 100]; }), p = { i: i, label: r[0], strand: r[1], fam: r[2], kind: r[3], ids: ids, lv: [].map.call(r[6], Number), t: r[7], pts: [], side: [], tan: [], u: [0], intro: Infinity, w0: -1, w1: -1 };
      for (var j = 0; j < n; j++) {
        var a = P[Math.max(0, j - 1)], b = P[Math.min(n - 1, j + 1)], T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(T[0], T[1], T[2]) || 1, e = ids[j], nx = X[5 * e + 3] / 100, ny = X[5 * e + 4] / 100, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        T = [T[0] / l, T[1] / l, T[2] / l];
        var B = [ny * T[2] - nz * T[1], nz * T[0] - nx * T[2], nx * T[1] - ny * T[0]], lb = Math.hypot(B[0], B[1], B[2]) || 1, l2 = Math.hypot(T[0], T[1]) || 1;
        p.pts.push([P[j][0], P[j][1]]); p.side.push([B[0] / lb * hw, B[1] / lb * hw]); p.tan.push([T[0] / l2, T[1] / l2]);
        if (j) p.u.push(p.u[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
        if (p.t[j] >= 0) { if (p.w0 < 0) p.w0 = j; p.w1 = j; p.intro = Math.min(p.intro, p.t[j]); }
        box = [Math.min(box[0], P[j][0]), Math.min(box[1], P[j][1]), Math.max(box[2], P[j][0]), Math.max(box[3], P[j][1])];
        var g = through[e]; if (!g) { g = through[e] = []; order.push(e); }
        var s = g.filter(function (q) { return q.strand === p.strand; })[0]; if (!s) g.push(s = { strand: p.strand, lv: p.lv[j], list: [] }); s.list.push([p, j]);
      }
      p.L = p.u[n - 1] || 0; return p;
    });
    var steps = plan.S.map(function (s) { var n = Math.max(1, s[3].length / 4); if (s[0] >= 0) pieces[s[0]].intro = Math.min(pieces[s[0]].intro, s[1]); return { piece: s[0], end: s[1] + n - 1, lay: !!(s[2] & 4) }; });
    order.forEach(function (e) { through[e].sort(function (a, b) { return a.lv - b.lv; }); });
    var tip = null; for (var v = 0; v < geo.C.length / 4; v++) if (!geo.C[4 * v + 3] && geo.C[4 * v + 2] !== 6) tip = { p: [geo.C[4 * v] / 100, geo.C[4 * v + 1] / 100], n: geo.C[4 * v + 2] };
    return (memo[key] = { hw: hw, pieces: pieces, steps: steps, knots: order.map(function (e) { return through[e]; }), box: box, tip: tip });
  }
  /** the place on a strip at the length s along it: [x, y, side x, side y]; past its ends straight on */
  function at(p, s) {
    var n = p.pts.length, e = s <= 0 || n === 1 ? 0 : s >= p.L ? n - 1 : -1; if (e >= 0) { var d = e ? s - p.L : s; return [p.pts[e][0] + p.tan[e][0] * d, p.pts[e][1] + p.tan[e][1] * d, p.side[e][0], p.side[e][1]]; }
    var j = 0; while (j < n - 2 && p.u[j + 1] < s) j++; var f = (s - p.u[j]) / ((p.u[j + 1] - p.u[j]) || 1), a = p.pts[j], b = p.pts[j + 1], c = p.side[j], q = p.side[j + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, c[0] + (q[0] - c[0]) * f, c[1] + (q[1] - c[1]) * f];
  }
  function ribbon(p, a, b) { var C = [at(p, a)]; p.pts.forEach(function (q, j) { if (p.u[j] > a + 1e-6 && p.u[j] < b - 1e-6) C.push([q[0], q[1], p.side[j][0], p.side[j][1]]); }); C.push(at(p, b)); return C; }

  /** the weave after k steps; after the last one nothing is in hand */
  function paintWeave(ctx, W, H, Wv, k, ink) {
    var done = k >= Wv.steps.length, st = Wv.steps[Math.min(k, Wv.steps.length) - 1], now = done ? Infinity : st.end, hand = done || st.lay ? -1 : st.piece, S = {}, all = [];
    var pad = 0.2 + Wv.hw, b = Wv.box, sc = Math.min(W / (b[2] - b[0] + 2 * pad), H / (b[3] - b[1] + 2 * pad)), X = function (x) { return W / 2 + (x - (b[0] + b[2]) / 2) * sc; }, Y = function (y) { return H / 2 - (y - (b[1] + b[3]) / 2) * sc; }, lw = Math.max(0.6, Math.min(1.1, sc * 0.014));
    Wv.pieces.forEach(function (p) {
      if (!done && p.intro > now) return; var lo = -1, hi = -1; for (var j = Math.max(0, p.w0); j <= p.w1; j++) if (p.t[j] >= 0 && p.t[j] <= now) { if (lo < 0) lo = j; hi = j; }
      all.push(S[p.i] = { p: p, lo: lo, a: lo < 0 ? 0 : lo === p.w0 ? -EXT : p.u[lo] - CS, b: hi < 0 ? 0 : hi === p.w1 ? p.L + EXT : p.u[hi] + CS, hand: p.i === hand });
    });
    var fill = function (C, colour) { ctx.beginPath(); C.forEach(function (q, i) { ctx[i ? 'lineTo' : 'moveTo'](X(q[0] + q[2]), Y(q[1] + q[3])); }); for (var i = C.length - 1; i >= 0; i--) ctx.lineTo(X(C[i][0] - C[i][2]), Y(C[i][1] - C[i][3])); ctx.closePath(); ctx.fillStyle = colour; ctx.fill(); };
    var paint = function (s, x0, x1) {
      var p = s.p, lo = Math.max(-EXT, x0), hi = Math.min(p.L + EXT, x1), tone = ink.fam[p.kind === 2 ? 3 : p.fam]; if (!(hi > lo)) return;
      var part = function (a, c, colour) { a = Math.max(lo, a); c = Math.min(hi, c); if (c > a) fill(ribbon(p, a, c), colour); };
      if (s.hand) part(lo, hi, tone[1]); else { if (!done) part(lo, hi, ink.left); if (s.lo >= 0) part(s.a, s.b, tone[0]); }
      var C = ribbon(p, lo, hi); ctx.strokeStyle = ink.edge; ctx.lineWidth = lw; ctx.lineJoin = 'round';
      [1, -1].forEach(function (g) { ctx.beginPath(); C.forEach(function (q, i) { ctx[i ? 'lineTo' : 'moveTo'](X(q[0] + g * q[2]), Y(q[1] + g * q[3])); }); ctx.stroke(); });
    };
    all.forEach(function (s) { if (!s.hand) paint(s, -9, 1e9); }); if (S[hand]) paint(S[hand], -9, 1e9);
    // the knots that are made, the lower layers first
    var quads = [], made = function (s, j) { return s && (s.lo >= 0 && s.p.u[j] >= s.a - 1e-6 && s.p.u[j] <= s.b + 1e-6 || s.hand && s.p.t[j] >= 0 && s.p.t[j] <= now); };
    Wv.knots.forEach(function (g) {
      if (g.length < 2) return; var live = g.map(function (q) { return { lv: q.lv, list: q.list.map(function (r) { return [S[r[0].i], r[1]]; }).filter(function (r) { return made(r[0], r[1]); }) }; }).filter(function (q) { return q.list.length; });
      for (var a = 1; a < live.length; a++) for (var c = 0; c < a; c++) quads.push({ key: live[a].lv * 16 + live[c].lv, hi: live[a], lo: live[c].list[0] });
    });
    quads.sort(function (x, y) { return x.key - y.key; });
    quads.forEach(function (q) {
      var pl = q.lo[0].p, jl = q.lo[1], ph = q.hi.list[0][0].p, jh = q.hi.list[0][1], t = ph.tan[jh], v = ph.side[jh], nl = [-pl.tan[jl][1], pl.tan[jl][0]], den = t[0] * nl[0] + t[1] * nl[1]; if (Math.abs(den) < 0.2) return;
      var wl = Math.abs(pl.side[jl][0] * nl[0] + pl.side[jl][1] * nl[1]) * 1.04 + 0.6 / sc, sn = v[0] * nl[0] + v[1] * nl[1], c = ph.pts[jh], reach = Math.abs(wl / den) + Math.abs(sn / den) + 0.05;
      ctx.save(); ctx.beginPath(); [[-1, -1], [-1, 1], [1, 1], [1, -1]].forEach(function (g, i) { var al = (g[1] * wl - g[0] * 1.04 * sn) / den; ctx[i ? 'lineTo' : 'moveTo'](X(c[0] + al * t[0] + g[0] * 1.04 * v[0]), Y(c[1] + al * t[1] + g[0] * 1.04 * v[1])); }); ctx.closePath(); ctx.clip();
      q.hi.list.forEach(function (r) { paint(r[0], r[0].p.u[r[1]] - reach, r[0].p.u[r[1]] + reach); }); ctx.restore();
    });
    return function (q) { return [X(q[0]), Y(q[1])]; };
  }

  own.start('patternplay', function () {
    var Q = D.patternPlans; if (!Q) throw new Error('data/pattern-plans.js');
    var pats = [
      ['Hexagonal', 'hex', 'One strip along every strand, over and under in turn. Every site stays open.'],
      ['Star', 'star', 'Every strand in three strips that lie against each other. The sites stay open.'],
      ['Star in rounds', 'rounds', 'The same strands, one wide strip each. A round goes under the strips that already cross its place. The surface is three deep and all but closed.'],
      ['Hemp leaf', 'hemp', 'The hexagonal weave first. Then a centre strip along every line of the lattice, between the two strips at each knot.'],
      ['Mad', 'mad', 'A finer lattice with one more site in every triangle, and no openings. A strip goes over two and under one of the one direction, and under two and over one of the other.']
    ];
    var keyOf = function (now) { return now.choice + '.' + pats[now.state ? pats.map(function (p) { return p[0]; }).indexOf(now.state.name) : 0][1]; }, last = function (now) { return Q.info[keyOf(now)].steps; };
    var mix = function (a, b, f) { return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * f); }).join(',') + ')'; };
    own('patternplay', {
      cls: 'wp-pp', max: 520, canvas: true, open: 'Star in rounds',
      choice: { options: [['flat', 'on a flat patch'], ['c5', 'round a 5']], value: 'flat' },
      states: pats.map(function (p) { return { name: p[0], note: p[2] }; }),
      slider: { label: 'step', min: 1, max: 159, step: 1, value: 159, maxOf: last, play: function (now) { return Math.max(70, 11000 / last(now)); }, text: function (v, now) { return v + ' of ' + last(now); } },
      draw: function (stage, W, now) {
        var Wv = weave(keyOf(now)), k = Math.min(3, window.devicePixelRatio || 1), H = Math.round(W * 0.93), wrap = htmlEl('div', 'wp-pp-in', stage), cv = htmlEl('canvas', null, wrap), ctx = cv.getContext('2d'), c = own.colour, ground = c('--panel'), dark = ground[0] < 128;
        wrap.style.width = W + 'px'; cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.style.width = W + 'px'; cv.style.height = H + 'px'; ctx.scale(k, k);
        cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', now.state.name + ', ' + (now.choice === 'c5' ? 'round a site with five neighbours' : 'on a flat patch of 61 sites') + ', after step ' + now.value + ' of ' + last(now) + '.');
        var ink = { left: mix(c('--fam-x'), ground, 0.62), edge: dark ? 'rgba(0,0,0,.6)' : 'rgba(0,0,0,.5)', fam: ['--fam-a', '--fam-b', '--fam-c', '--warn'].map(function (n) { var t = c(n); return [mix(t, dark ? ground : [255, 255, 255], dark ? 0.36 : 0.55), mix(t, t, 0)]; }) };
        var to = paintWeave(ctx, W, H, Wv, now.value, ink);
        if (Wv.tip) { var q = to(Wv.tip.p), svg = own.svg(wrap, W, H), g = WP.svgEl('g', { class: 'wp-cv-disc v' + Wv.tip.n }, svg); WP.svgEl('circle', { cx: q[0].toFixed(1), cy: q[1].toFixed(1), r: 9 }, g); own.text(g, '', q[0], q[1] + 4.3, String(Wv.tip.n), 'middle'); }
      },
      read: function (now) { var f = Q.info[keyOf(now)]; return ['<b>' + f.strips + '</b> strips', '<b>' + f.steps + '</b> steps', 'each ' + f.width.toFixed(2) + ' <i>a</i> wide']; },
      lead: 'The same lattice, five plans.', caption: 'Strong: the strip in hand. Pale: woven. Grey: what is left of a strip already begun.'
    });
  });
})();
