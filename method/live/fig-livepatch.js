/* M4, Model, Formation (Method): the growth equation live on a flat sheet, from four starts. Host: fig-livepatch. Needs figures.js, own-kit.js, own-kit.css.
   The solver is the original page's (Tri-Weave-Lattice-Equations.html, section 7), line for line: the sheet repeats at its edges, 12 by 12.1 edges, 128 by 128 points; r, b and dt as Model opens. */
(function () {
  'use strict';
  const TAU = 2 * Math.PI;
  function makeFFT(N) {
    const lg = Math.log2(N) | 0, rev = new Uint32Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
    for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < lg; b++) r |= ((i >> b) & 1) << (lg - 1 - b); rev[i] = r; }
    for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(TAU * i / N); sn[i] = -Math.sin(TAU * i / N); }
    function fft1(re, im, off, stride, inv) {           // in place on re/im[off + k*stride]
      for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { const a = off + i * stride, b = off + j * stride; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
      for (let size = 2; size <= N; size <<= 1) {
        const half = size >> 1, step = N / size;
        for (let i = 0; i < N; i += size) for (let j = 0; j < half; j++) {
          const k = j * step, wr = cs[k], wi = inv ? -sn[k] : sn[k];
          const a = off + (i + j) * stride, b = off + (i + j + half) * stride;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    return function fft2(re, im, inv) {
      for (let r = 0; r < N; r++) fft1(re, im, r * N, 1, inv);
      for (let c = 0; c < N; c++) fft1(re, im, c, N, inv);
      if (inv) { const s = 1 / (N * N); for (let i = 0; i < N * N; i++) { re[i] *= s; im[i] *= s; } }
    };
  }
  class SH2D {
    constructor(N = 128, Lx = 12, Ly = 7 * Math.sqrt(3), a = 1) {
      this.N = N; this.Lx = Lx; this.Ly = Ly; this.q0 = 4 * Math.PI / (Math.sqrt(3) * a); this.fft = makeFFT(N);
      const n = N * N; this.u = new Float64Array(n); this.ur = new Float64Array(n); this.ui = new Float64Array(n); this.nr = new Float64Array(n); this.ni = new Float64Array(n);
      this.k2 = new Float64Array(n); this.mask = new Float64Array(n);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const mi = i <= N / 2 ? i : i - N, mj = j <= N / 2 ? j : j - N; const kx = TAU * mi / Lx, ky = TAU * mj / Ly; this.k2[j * N + i] = kx * kx + ky * ky; this.mask[j * N + i] = (Math.abs(mi) < N / 3 && Math.abs(mj) < N / 3) ? 1 : 0; }
      this.setParams(-0.08, 1.2, 0.25); this.t = 0;
    }
    setParams(r, b, dt) { this.r = r; this.b = b; this.dt = dt; const n = this.N * this.N; this.den = new Float64Array(n); for (let i = 0; i < n; i++) { const s = 1 - this.k2[i] / (this.q0 * this.q0); this.den[i] = 1 / (1 - dt * (r - s * s)); } }
    set(u) { this.u.set(u); this.ur.set(u); this.ui.fill(0); this.fft(this.ur, this.ui, false); this.t = 0; }
    step(k = 1) {
      // u is real; pack u (real part) and N(u) (imaginary part) into one complex FFT, split with Hermitian symmetry,
      // update in Fourier space and transform back: two FFTs per step and the state stays exactly real.
      const N = this.N, n = N * N, { u, nr, ni, den, b, dt, mask } = this;
      for (let s = 0; s < k; s++) {
        for (let i = 0; i < n; i++) { const v = u[i]; nr[i] = v; ni[i] = b * v * v - v * v * v; }
        this.fft(nr, ni, false);
        const ur = this.ur, ui = this.ui;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const p = j * N + i, q = ((N - j) % N) * N + (N - i) % N;
          const zr = nr[p], zi = ni[p], cr = nr[q], ci = -ni[q];          // Z_k and conj(Z_-k)
          const Ur = 0.5 * (zr + cr), Ui = 0.5 * (zi + ci);               // FFT(u)
          const Nr = 0.5 * (zi - ci), Ni = -0.5 * (zr - cr);              // FFT(N) = (Z - conj Z_-k) / 2i
          ur[p] = (Ur + dt * Nr * mask[p]) * den[p]; ui[p] = (Ui + dt * Ni * mask[p]) * den[p];
        }
        nr.set(ur); ni.set(ui); this.fft(nr, ni, true); u.set(nr); this.t += dt;
      }
    }
    peaks(rel = 0.35) {
      const N = this.N, u = this.u; let mx = -1e9; for (const v of u) mx = Math.max(mx, v); const out = [];
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const v = u[j * N + i]; if (v < rel * mx) continue; let ok = true;
        for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const w = u[((j + dj + N) % N) * N + (i + di + N) % N]; if (w > v || (w === v && (dj < 0 || (dj === 0 && di < 0)))) { ok = false; break; } }
        if (ok) out.push([(i + 0.5) * this.Lx / N, (j + 0.5) * this.Ly / N]);
      }
      return out;
    }
    /** valence of each peak from the periodic Voronoi diagram (2×2 pixel blocks where three cells meet = one triangle) */
    valencesVoronoi(pk) {
      const { N, Lx, Ly } = this, G = N, P = pk.length, lab = new Int32Array(G * G);
      const nbx = Math.max(1, Math.floor(Lx / 1.2)), nby = Math.max(1, Math.floor(Ly / 1.2)), bx = Lx / nbx, by = Ly / nby, buckets = Array.from({ length: nbx * nby }, () => []);
      pk.forEach(([x, y], k) => buckets[(Math.floor(y / by) % nby) * nbx + (Math.floor(x / bx) % nbx)].push(k));
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const x = (i + 0.5) * Lx / G, y = (j + 0.5) * Ly / G, cx = Math.floor(x / bx), cy = Math.floor(y / by); let best = -1, bd = 1e9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const b = buckets[((cy + dy + nby) % nby) * nbx + (cx + dx + nbx) % nbx];
          for (const k of b) { let ddx = Math.abs(pk[k][0] - x), ddy = Math.abs(pk[k][1] - y); ddx = Math.min(ddx, Lx - ddx); ddy = Math.min(ddy, Ly - ddy); const d = ddx * ddx + ddy * ddy; if (d < bd) { bd = d; best = k; } }
        }
        lab[j * G + i] = best;
      }
      const tri = new Set(), val = new Int32Array(P), key = (a, b, c) => { const t = [a, b, c].sort((x, y) => x - y); return (t[0] * 4096 + t[1]) * 4096 + t[2]; };
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const a = lab[j * G + i], b = lab[j * G + (i + 1) % G], c = lab[((j + 1) % G) * G + i], d = lab[((j + 1) % G) * G + (i + 1) % G];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        const nd = new Set([a, b, c, d]).size;
        if (nd === 3) { const u = Array.from(new Set([a, b, c, d])); tri.add(key(u[0], u[1], u[2])); }
        else if (nd === 4) { tri.add(key(a, b, d)); tri.add(key(a, c, d)); }
      }
      for (const t of tri) { val[Math.floor(t / 16777216)]++; val[Math.floor(t / 4096) % 4096]++; val[t % 4096]++; }
      return { val: Array.from(val), tri: tri };   // here: the triangles too, for the lines of the lattice
    }
  }
  // initial conditions -------------------------------------------------------------------
  function seedField(sh, { Phi = 0, dPhi = 0, dipole = false, flip = false, theta = 0, sep = 0.28, dy = 0 } = {}) {
    const { N, Lx, Ly, q0 } = sh, u = new Float64Array(N * N);
    const nu = [0, 1, 2].map(k => theta + k * Math.PI / 3 + Math.PI / 2);
    const x1 = (0.5 - sep / 2) * Lx, x2 = (0.5 + sep / 2) * Lx, yd = 0.5 * Ly;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * Lx / N, y = (j + 0.5) * Ly / N;
      let d0 = 0;
      if (dipole) for (let m = -2; m <= 2; m++) for (let p = -2; p <= 2; p++) d0 += Math.atan2(y - yd + dy - p * Ly, x - x1 - m * Lx) - Math.atan2(y - yd - dy - p * Ly, x - x2 - m * Lx);
      const d1 = dPhi * Math.sin(TAU * x / Lx) * Math.sin(TAU * y / Ly);
      const ph = [q0 * (Math.cos(nu[0]) * x + Math.sin(nu[0]) * y) + d0, q0 * (Math.cos(nu[1]) * x + Math.sin(nu[1]) * y) - Phi + d1 + d0, q0 * (Math.cos(nu[2]) * x + Math.sin(nu[2]) * y)];
      let s = 0; for (let k = 0; k < 3; k++) s += Math.cos(ph[k]);
      u[j * N + i] = (flip ? -1 : 1) * s / 3;
    }
    return u;
  }
  function noiseField(sh, amp = 0.2, seed = 7) { let s = seed; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff - 0.5; }; const u = new Float64Array(sh.N * sh.N); for (let i = 0; i < u.length; i++) u[i] = amp * rnd(); return u; }

  var WP = window.WeavePages, svgEl = WP.svgEl, htmlEl = WP.htmlEl, own = WP.own, PI = Math.PI, still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  own.start('livepatch', function () {
    var kinds = [
      { name: 'two 5s, two 7s', r: -0.08, end: 1300, make: function (s) { return seedField(s, { dipole: true, dPhi: 0.6 }); }, note: 'A start with two faults, each a 5 beside a 7. Every 5 drifts to a 7 and both are gone, after about 900 steps. A flat sheet can lose them all; on a surface closed like a ball twelve 5s are left over.' },
      { name: 'Φ = 120°', r: -0.08, end: 500, make: function (s) { return seedField(s, { Phi: 2 * PI / 3 }); }, note: 'The three waves of the start do not agree. The term with b brings them together within 100 steps, and the start becomes a lattice.' },
      { name: 'Φ = 180°', r: -0.08, end: 400, make: function (s) { return seedField(s, { Phi: PI }); }, note: 'At exactly 180° the term with b has no side to turn to, and the pattern dies. Model changes the sign of such a start, so it does not happen there.' },
      { name: 'noise', r: 0.15, end: 3000, make: function (s) { return noiseField(s, 0.3); }, note: 'Out of noise a pattern grows only with r above 0: here +0.15. Patches form, each in its own direction, and 5s and 7s stay between them.' }
    ];
    var kindOf = function (now) { return kinds.filter(function (k) { return k.name === now.state.name; })[0] || kinds[0]; };
    var sh = new SH2D(128), at = null, steps = 0, sites = null, raf = 0, btn = null, seen = true, api = null, buf = document.createElement('canvas'), stage = null; buf.width = buf.height = 128;
    var measure = function () {
      var pk = sh.peaks(0.35), top = -1e9; sh.u.forEach(function (v) { if (v > top) top = v; }); var alive = top > 0.05 && pk.length < 260, R = alive ? sh.valencesVoronoi(pk) : { val: [], tri: new Set() };
      sites = { pk: alive ? pk : [], val: R.val, tri: R.tri, top: top }; };
    var start = function (k) { at = k; steps = 0; sh.setParams(k.r, 1.2, 0.1); sh.set(k.make(sh)); measure(); };
    var face = function () { if (!btn) return; var on = !!raf; btn.classList.toggle('on', on); btn.setAttribute('aria-label', on ? 'Pause' : 'Run'); btn.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="' + (on ? 'M1.5 1h3v10h-3zM7.5 1h3v10h-3z' : 'M2 1l9 5-9 5z') + '"/></svg>'; };
    var stop = function () { if (raf) cancelAnimationFrame(raf); raf = 0; face(); }, frame = 0;
    /** the first steps one by one, where most happens; then as many as the machine makes in 9 ms, 12 at most */
    var tick = function () {
      raf = requestAnimationFrame(tick); if (!seen || document.hidden) return; var t0 = performance.now(), n = 0, most = steps < 60 ? 1 : steps < 200 ? 3 : 12; do { sh.step(1); steps++; n++; } while (n < most && steps < at.end && performance.now() - t0 < 9);
      if (++frame % 6 === 0 || steps >= at.end) measure(); if (steps >= at.end) stop(); api.draw(); };
    var run = function () { if (raf) return; if (steps >= at.end) start(at); raf = requestAnimationFrame(tick); face(); };
    api = own('livepatch', {
      cls: 'wp-lv', max: 420, canvas: true, open: 'two 5s, two 7s',
      states: kinds.map(function (k) { return { name: k.name, note: k.note }; }),
      draw: function (into, W, now) {
        var k = kindOf(now); if (k !== at) { stop(); start(k); }
        var S = W, box = htmlEl('div', 'wp-pp-in', into), cv = htmlEl('canvas', null, box), q = Math.min(2, window.devicePixelRatio || 1), c = cv.getContext('2d'), ground = own.colour('--panel'), high = own.colour('--accent'), im = buf.getContext('2d').createImageData(128, 128), u = sh.u;
        box.style.width = S + 'px'; cv.width = cv.height = Math.round(S * q); cv.style.width = cv.style.height = S + 'px'; cv.className = 'wp-lv-sheet'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'The pattern on a flat sheet after ' + steps + ' steps: ' + sites.pk.length + ' sites.');
        for (var j = 0; j < 128; j++) for (var i = 0; i < 128; i++) { var rgb = own.pattern((u[(127 - j) * 128 + i] + 0.5) / 1.65), p = 4 * (j * 128 + i); for (var h = 0; h < 3; h++) im.data[p + h] = rgb[h]; im.data[p + 3] = 255; }
        buf.getContext('2d').putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(buf, 0, 0, cv.width, cv.height);
        var svg = own.svg(box, S, S), X = function (x) { return x / sh.Lx * S; }, Y = function (y) { return S - y / sh.Ly * S; }, d = '', pk = sites.pk;
        sites.tri.forEach(function (t) { var v = [Math.floor(t / 16777216), Math.floor(t / 4096) % 4096, t % 4096]; [[0, 1], [1, 2], [2, 0]].forEach(function (e) { var A = pk[v[e[0]]], B = pk[v[e[1]]]; if (Math.abs(A[0] - B[0]) < 3 && Math.abs(A[1] - B[1]) < 3 && v[e[0]] < v[e[1]] || Math.abs(A[0] - B[0]) < 3 && Math.abs(A[1] - B[1]) < 3 && v[e[0]] > v[e[1]]) d += 'M' + X(A[0]).toFixed(1) + ' ' + Y(A[1]).toFixed(1) + 'L' + X(B[0]).toFixed(1) + ' ' + Y(B[1]).toFixed(1); }); });
        svgEl('path', { class: 'wp-lv-lat', d: d || 'M0 0' }, svg);
        pk.forEach(function (P, i) { var n = sites.val[i]; if (n === 6 || n < 3 || n > 8) return; var g = svgEl('g', { class: 'wp-cv-disc v' + n }, svg); svgEl('circle', { cx: X(P[0]).toFixed(1), cy: Y(P[1]).toFixed(1), r: 8.5 }, g); own.text(g, '', X(P[0]), Y(P[1]) + 4.2, String(n), 'middle'); });
      },
      read: function () { var c = function (n) { return sites.val.filter(function (v) { return v === n; }).length; }; return ['step <b>' + steps + '</b>'].concat(sites.pk.length ? ['<b>' + sites.pk.length + '</b> sites', '5s <b>' + c(5) + '</b>', '7s <b>' + c(7) + '</b>'] : ['no site']); },
      lead: 'The growth equation, live, on a flat sheet.', caption: 'The sheet goes on at its other edge. Your browser computes every step, with r, b and dt as Model opens unless the text says otherwise.'
    });
    var el = document.getElementById('fig-livepatch'), row = htmlEl('div', 'wp-own-slider wp-lv-row', el), bar = el.querySelector('.wp-fig-bar'); el.insertBefore(row, bar);
    btn = htmlEl('button', 'wp-fig-play', row); btn.type = 'button'; btn.addEventListener('click', function () { if (raf) stop(); else run(); }); face();
    var again = htmlEl('button', 'wp-own-tick', row, 'start again'); again.type = 'button'; again.addEventListener('click', function () { stop(); start(at); api.draw(); run(); });
    // a start picked by hand runs at once, unless the person asked their system for less movement
    el.querySelectorAll('.wp-fig-step').forEach(function (b) { b.addEventListener('click', function () { if (!still) run(); }); });
    if (window.IntersectionObserver) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; }).observe(el);
  });
})();
