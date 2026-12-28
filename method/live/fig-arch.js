/* S6, Simulate, Solver (Method): dynamic relaxation, live. Host: fig-arch. Needs figures.js, own-kit.js, own-kit.css.
   One metre of the v5 dome's lath, 20 × 8 mm on the flat, E = 10 000 N/mm² (EA 1.6 MN, EI 8.53 N m²), 20 segments, its ends pinned 8 % closer together, the load on it
   1 mm off the middle (no real lath is perfect). Each step as in the solver (simulate/js/solver_cpu.js, step): every node has a pretend mass, 1.5 × the stiffness that meets in it;
   force → speed → place; when the energy of the movement falls, back one step and start again from rest (kinetic_damping); at rest when the largest force left over
   is under 1e-4 of the largest force in the lath (tol). Here nodes only, without the frames. The solver's own rod gives the same middle within 0.5 mm: source/v5lath.mjs. */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, htmlEl = WP.htmlEl, own = WP.own, EI = 8.5333, EA = 1.6e6, N = 20, n = N + 1, MID = 10, SHORT = 0.08, l0 = 1 / N, SPAN = 1 - SHORT;

  var big = function (v) { return String(v).replace(/(\d)(?=(\d{3})+$)/g, '$1\u00a0'); };
  var X = new Float64Array(2 * n), V = new Float64Array(2 * n), f = new Float64Array(2 * n), was = new Float64Array(2 * n), m = new Float64Array(n);
  var F = 0, before = 0, it = 0, stops = [], hist = [], rest = 1, state = '', damped = true, limit = 40000;
  var start = function () { for (var i = 0; i < n; i++) { X[2 * i] = i / N * SPAN; X[2 * i + 1] = 0.0125 * Math.sin(Math.PI * i / N); } V.fill(0); afresh(); };
  var afresh = function () { before = 0; it = 0; stops = []; hist = []; state = ''; };
  var masses = function (factor) { var kb = 4 * EI / Math.pow(l0, 3), i; m.fill(0); for (i = 0; i < N; i++) { m[i] += EA / l0; m[i + 1] += EA / l0; } for (i = 1; i < N; i++) { m[i - 1] += kb; m[i] += kb; m[i + 1] += kb; } for (i = 0; i < n; i++) m[i] *= factor; };
  var step = function () {
    var i, most = F, K = 0, left = 0; f.fill(0);
    for (i = 0; i < N; i++) { var dx = X[2 * i + 2] - X[2 * i], dy = X[2 * i + 3] - X[2 * i + 1], l = Math.hypot(dx, dy), T = EA * (l - l0) / l0; most = Math.max(most, Math.abs(T)); f[2 * i] += T * dx / l; f[2 * i + 1] += T * dy / l; f[2 * i + 2] -= T * dx / l; f[2 * i + 3] -= T * dy / l; }
    for (i = 1; i < N; i++) {
      var ax = X[2 * i] - X[2 * i - 2], ay = X[2 * i + 1] - X[2 * i - 1], bx = X[2 * i + 2] - X[2 * i], by = X[2 * i + 3] - X[2 * i + 1], A = Math.hypot(ax, ay), B = Math.hypot(bx, by), c = A * B + ax * bx + ay * by, k = 2 * (ax * by - ay * bx) / c, M = EI / l0 * k; most = Math.max(most, Math.abs(M) / l0);
      var px = M * (2 * by - k * (B * ax / A + bx)) / c, py = M * (-2 * bx - k * (B * ay / A + by)) / c, qx = M * (-2 * ay - k * (A * bx / B + ax)) / c, qy = M * (2 * ax - k * (A * by / B + ay)) / c;
      f[2 * i - 2] += px; f[2 * i - 1] += py; f[2 * i] += qx - px; f[2 * i + 1] += qy - py; f[2 * i + 2] -= qx; f[2 * i + 3] -= qy;
    }
    f[2 * MID + 1] -= 0.98 * F; f[2 * MID + 3] -= 0.02 * F; was.set(X);
    for (i = 1; i < N; i++) { left = Math.max(left, Math.hypot(f[2 * i], f[2 * i + 1])); V[2 * i] += f[2 * i] / m[i]; V[2 * i + 1] += f[2 * i + 1] / m[i]; X[2 * i] += V[2 * i]; X[2 * i + 1] += V[2 * i + 1]; K += 0.5 * m[i] * (V[2 * i] * V[2 * i] + V[2 * i + 1] * V[2 * i + 1]); }
    if (damped && K < before) { X.set(was); V.fill(0); K = 0; stops.push(it); } before = K; hist.push(K); it++; rest = left / most;
    var far = 0; for (i = 1; i < N; i++) far = Math.max(far, Math.abs(X[2 * i + 1]), Math.abs(X[2 * i] - SPAN / 2));
    if (!(far < 0.75)) state = 'lost'; else if (rest < 1e-4 && it > 30) state = 'rest'; else if (it >= limit) state = 'tired';
  };
  var settle = function () { while (!state) step(); };

  var draw = function (stage, W, now) {
    var small = W < 560, aw = small ? W : W * 0.56, k = (aw - 44) / 0.92, x0 = 22, y0 = Math.round(0.215 * k) + (small ? 34 : 40), ah = Math.round(y0 + 0.215 * k + 10), gx = small ? 26 : aw + 44, gy = small ? ah + 34 : 34, gw = W - gx - 10, gh = small ? 120 : ah - gy - 34, H = small ? gy + gh + 28 : ah;
    var svg = own.svg(stage, W, H, 'The lath after ' + it + ' steps, its middle ' + (1000 * X[2 * MID + 1]).toFixed(0) + ' mm from the line between its ends.'), P = [], i;
    var clip = svgEl('clipPath', { id: 'wp-ar-clip' }, svg); svgEl('rect', { x: 0, y: 0, width: aw.toFixed(1), height: ah }, clip);
    svgEl('path', { class: 'wp-ln-grid', d: 'M' + x0 + ' ' + y0 + 'H' + (x0 + 0.92 * k).toFixed(1) }, svg);
    [x0, x0 + 0.92 * k].forEach(function (x) { svgEl('path', { class: 'wp-bc-pin', d: 'M' + x.toFixed(1) + ' ' + (y0 + 3) + 'l-8 14h16z' }, svg); });
    for (i = 0; i < n; i++) P.push([x0 + X[2 * i] * k, y0 - X[2 * i + 1] * k]);
    var g = svgEl('g', { 'clip-path': 'url(#wp-ar-clip)' }, svg); svgEl('path', { class: 'wp-bc-lath edge', d: own.path(P), 'stroke-width': 7, 'stroke-linejoin': 'round' }, g); svgEl('path', { class: 'wp-bc-lath', d: own.path(P), 'stroke-width': 5, 'stroke-linejoin': 'round' }, g);
    P.forEach(function (p) { svgEl('circle', { class: 'wp-ar-node', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 1.9 }, g); });
    if (F && state !== 'lost') { var q = P[MID], len = 14 + 26 * F / 400; own.arrow(svg, 'wp-bc-p', [q[0], q[1] - 7 - len], [q[0], q[1] - 6], 10); own.text(svg, 'wp-own-t strong', q[0] + 9, q[1] - 7 - len + 10, F + ' N'); }
    // ---- the energy of the movement, step by step, three powers of ten to a line
    var top = 6, low = -9, most = Math.max(600, it), xx = function (s) { return gx + s / most * gw; }, yy = function (K) { var e = K > 0 ? Math.log(K) / Math.LN10 : low; return gy + (top - Math.max(low, Math.min(top, e))) / (top - low) * gh; };
    for (i = top; i >= low; i -= 3) svgEl('path', { class: 'wp-ln-grid' + (i === low ? ' zero' : ''), d: 'M' + gx + ' ' + yy(Math.pow(10, i)).toFixed(1) + 'h' + gw.toFixed(1) }, svg);
    own.text(svg, 'wp-own-t strong', gx, gy - 10, 'energy of the movement'); own.text(svg, 'wp-own-t', gx, gy + gh + 19, '0'); own.text(svg, 'wp-own-t', gx + gw, gy + gh + 19, big(most) + ' steps', 'end');
    var cols = Math.max(1, Math.floor(hist.length / gw)), d = '', pen = false; for (i = 0; i < hist.length; i += cols) { var hi = 0; for (var j = i; j < Math.min(hist.length, i + cols); j++) if (hist[j] > hi) hi = hist[j]; if (!(hi > 0)) { pen = false; continue; } d += (pen ? 'L' : 'M') + xx(i).toFixed(1) + ' ' + yy(hi).toFixed(1); pen = true; }
    if (d) svgEl('path', { class: 'wp-bc-curve wp-ar-k', d: d }, svg);
    if (stops.length) svgEl('path', { class: 'wp-ar-stop', d: stops.map(function (s) { return 'M' + xx(s).toFixed(1) + ' ' + (gy + gh) + 'v-9'; }).join('') }, svg);
  };

  own.start('arch', function () {
    var raf = 0, at = null, seen = true, api = null, btn = null, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var kinds = [{ name: 'stopped at each peak', note: 'As Simulate does it. Each short mark is a stop.' }, { name: 'left to swing', note: 'Nothing takes the energy out, so the lath never comes to rest.' }, { name: 'steps too large', note: 'The pretend masses are a third of what Simulate gives them. Each step overshoots more than the one before.' }];
    var face = function () { if (!btn) return; var on = !!raf; btn.classList.toggle('on', on); btn.setAttribute('aria-label', on ? 'Pause' : 'Run'); btn.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="' + (on ? 'M1.5 1h3v10h-3zM7.5 1h3v10h-3z' : 'M2 1l9 5-9 5z') + '"/></svg>'; };
    var stop = function () { if (raf) cancelAnimationFrame(raf); raf = 0; face(); };
    var kind = function (i) { damped = i !== 1; limit = i === 1 ? 6000 : 40000; masses(i === 2 ? 0.5 : 1.5); };
    /** few steps a frame at first, where the lath moves most; many later on */
    var tick = function () { raf = requestAnimationFrame(tick); if (!seen || document.hidden) return; var many = at === 2 ? 1 : it < 300 ? 6 : it < 1200 ? 16 : at === 1 ? 24 : 60; while (many-- && !state) step(); if (state) stop(); api.draw(); };
    var run = function () { if (raf) return; if (still) { settle(); api.draw(); return; } raf = requestAnimationFrame(tick); face(); };
    var again = function () { stop(); start(); run(); api.draw(); };
    api = own('arch', {
      cls: 'wp-ar', max: 720, states: kinds, open: 'stopped at each peak',
      slider: { label: 'load', min: 0, max: 400, step: 10, value: 0, text: function (v) { return Math.round(v) + ' N'; }, ticks: [[0, 'none'], [200, '200 N'], [240, '240 N']] },
      draw: function (stage, W, now) {
        var i = Math.max(0, kinds.findIndex(function (k) { return now.state && k.name === now.state.name; })), load = Math.round(now.value);
        if (at === null) { at = i; kind(i); start(); F = load; settle(); }                                   // it opens at rest, with the way there in the diagram
        else if (i !== at) { at = i; stop(); kind(i); start(); F = load; setTimeout(run, 0); }
        else if (load !== F) { F = load; if (state === 'lost') start(); else afresh(); V.fill(0); if (!raf) setTimeout(run, 0); }
        draw(stage, W, now);
      },
      read: function () { var y = 1000 * X[2 * MID + 1]; return ['step <b>' + big(it) + '</b>'].concat(damped ? ['stopped <b>' + stops.length + '</b> times'] : []).concat(state === 'lost' ? ['<b>lost</b>'] : [state === 'rest' ? 'at rest, the middle <b>' + Math.abs(y).toFixed(0) + '&nbsp;mm</b> ' + (y > 0 ? 'up' : 'down') : state === 'tired' ? 'still swinging' : 'moving']); },
      lead: 'A lath finds its arch, live.', caption: 'One metre of the v5 dome’s lath, its two ends pinned 8 cm closer together. Your browser moves its 21 points step by step until the forces on them cancel. Raise the load: past 220 N the arch snaps through, and it stays below when the load is gone.'
    });
    var el = document.getElementById('fig-arch'), row = el.querySelector('.wp-own-slider'); btn = htmlEl('button', 'wp-fig-play'); btn.type = 'button'; row.insertBefore(btn, row.firstChild); btn.addEventListener('click', function () { if (raf) stop(); else if (state) again(); else run(); }); face();
    var b = htmlEl('button', 'wp-own-tick', el.querySelector('.wp-own-ticks'), 'start again'); b.type = 'button'; b.addEventListener('click', again);
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; }).observe(el);
  });
})();
