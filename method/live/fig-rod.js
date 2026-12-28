/* S4, Simulate, Material (Method): a lath is a rod with a frame. Host: fig-rod. Needs figures.js, own-kit.js, own-kit.css.
   The lath of the v5 dome (examples/scenes/v5dome_cm.json): 20 × 8 mm, E = 10 000 N/mm², G = 625 N/mm². Stiffnesses as in simulate/js/params.js:
   Ix = w h³ / 12, Iy = h w³ / 12, J by Roark's formula. Energy of a metre = ½ · stiffness · (turn a metre)². */
(function () {
  'use strict';
  var WP = window.WeavePages, svgEl = WP.svgEl, own = WP.own;
  var w = 20, h = 8, E = 10000, G = 625, L = 1, TIMES = 3, N = 48;
  var Ix = w * h * h * h / 12, Iy = h * w * w * w / 12, J = w * h * h * h * (1 / 3 - 0.21 * h / w * (1 - Math.pow(h / w, 4) / 12)), ST = { flat: E * Ix * 1e-6, edge: E * Iy * 1e-6, twist: G * J * 1e-6 };   // N·m²
  var KINDS = [['flat', 'flatwise', 1.5, 'x'], ['edge', 'edgewise', 0.5, 'y'], ['twist', 'twist', 3, 'z']], MOST = { flat: 1.5, edge: 0.5, twist: 3 };          // the largest turn a metre, in rad
  var val = { flat: 60, edge: 0, twist: 30 }, cam = { yaw: -0.62, pitch: 0.42 };                                                                            // in per cent of it
  var add = function (a, b, s) { return [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]]; }, dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  var turn = function (v, u, a) { var c = Math.cos(a), s = Math.sin(a), d = dot(u, v) * (1 - c); return [v[0] * c + (u[1] * v[2] - u[2] * v[1]) * s + u[0] * d, v[1] * c + (u[2] * v[0] - u[0] * v[2]) * s + u[1] * d, v[2] * c + (u[0] * v[1] - u[1] * v[0]) * s + u[2] * d]; };
  var rate = function (k) { return MOST[k] * val[k] / 100; };
  /** the centre line and its frame, from the middle of the lath to both ends */
  var shape = function () {
    var K = [rate('flat'), rate('edge'), rate('twist')], om = Math.hypot(K[0], K[1], K[2]), ds = L / N, out = [];
    var go = function (dir) {
      var q = { r: [0, 0, 0], X: [0, 1, 0], Y: [0, 0, 1], Z: [1, 0, 0] }, P = [q];
      for (var i = 0; i < N / 2; i++) {
        var o = add(add(add([0, 0, 0], q.X, K[0]), q.Y, K[1]), q.Z, K[2]), n = { X: q.X, Y: q.Y, Z: q.Z };
        if (om > 1e-9) { var u = o.map(function (v) { return v / om; }); n = { X: turn(q.X, u, dir * om * ds), Y: turn(q.Y, u, dir * om * ds), Z: turn(q.Z, u, dir * om * ds) }; }
        var m = add(q.Z, n.Z, 1), l = Math.hypot(m[0], m[1], m[2]); n.r = add(q.r, m, dir * ds / l); q = n; P.push(q);
      }
      return P;
    };
    var a = go(-1), b = go(1); out = a.slice(1).reverse().concat(b); return out;
  };

  var draw = function (stage, W, now) {
    if (now.value != null) val[now.choice] = now.value;
    var wide = W >= 520, vw = wide ? W - 216 : W, H1 = wide ? 270 : Math.round(vw * 0.66), H = wide ? H1 : H1 + 116, S = vw * 0.86 / L, c0 = [vw / 2, H1 * 0.53], P = shape();
    var svg = own.svg(stage, W, H, 'A lath in three dimensions with the frame of its section at five places, and the energy of each way to bend it.');
    var ca = Math.cos(cam.yaw), sa = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), mid = P.reduce(function (a, q) { return add(a, q.r, 1 / P.length); }, [0, 0, 0]);
    var eye = [sa * cp, -ca * cp, sp], pr = function (p) { var q = add(p, mid, -1), x = q[0] * ca + q[1] * sa, y = -q[0] * sa + q[1] * ca; return [c0[0] + S * x, c0[1] - S * (q[2] * cp + y * sp), dot(q, eye)]; };
    var tall = 0; P.forEach(function (q) { ['X', 'Y', 'Z'].forEach(function (a) { [0.13, -0.05].forEach(function (l) { tall = Math.max(tall, Math.abs(pr(add(q.r, q[a], l))[1] - c0[1]) / S); }); }); }); S = Math.min(S, (H1 * 0.47 - 6) / tall);   // it stays inside the drawing from every side
    var col = own.colour('--fam-b'), light = [-0.30, -0.52, 0.80], F = [], hw = TIMES * w / 2000, hh = TIMES * h / 2000, tone = function (f) { return 'rgb(' + col.map(function (v) { return Math.round(f < 0.6 ? v * f / 0.6 : v + (255 - v) * (f - 0.6) * 0.9); }).join(',') + ')'; };
    var corner = function (q, a, b) { return add(add(q.r, q.X, a * hw), q.Y, b * hh); }, face = function (A, nrm) { if (dot(nrm, eye) <= 0) return; var q = A.map(pr); F.push({ q: q, z: (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4, f: 0.26 + 0.6 * Math.max(0, dot(nrm, light)) }); };
    for (var i = 0; i < P.length - 1; i++) [[1, 1, -1, 1, 'Y', 1], [1, -1, -1, -1, 'Y', -1], [1, 1, 1, -1, 'X', 1], [-1, 1, -1, -1, 'X', -1]].forEach(function (s) {
      face([corner(P[i], s[0], s[1]), corner(P[i], s[2], s[3]), corner(P[i + 1], s[2], s[3]), corner(P[i + 1], s[0], s[1])], P[i][s[4]].map(function (v, j) { return s[5] * (v + P[i + 1][s[4]][j]) / 2; }));
    });
    [[P[0], -1], [P[P.length - 1], 1]].forEach(function (e) { face([corner(e[0], 1, 1), corner(e[0], -1, 1), corner(e[0], -1, -1), corner(e[0], 1, -1)], e[0].Z.map(function (v) { return e[1] * v; })); });
    F.sort(function (a, b) { return a.z - b.z; }).forEach(function (f) { var t = tone(f.f); svgEl('path', { d: own.path(f.q, true), fill: t, stroke: t, 'stroke-width': 0.6, 'stroke-linejoin': 'round' }, svg); });
    // ---- the frame at five places; the letters at the one in the middle
    [0, 1, 2, 3, 4].forEach(function (j) {
      var q = P[Math.round(j * (P.length - 1) / 4)], o = pr(add(q.r, q.Y, hh)), len = wide ? 0.105 : 0.125;
      ['X', 'Y', 'Z'].forEach(function (a) { var e = pr(add(add(q.r, q.Y, hh), q[a], len)); own.arrow(svg, 'wp-rd-' + a.toLowerCase(), o, e, 7); if (j === 2) { var d = Math.hypot(e[0] - o[0], e[1] - o[1]) || 1; own.text(svg, 'wp-rd-t ' + a.toLowerCase(), e[0] + (e[0] - o[0]) / d * 10, e[1] + (e[1] - o[1]) / d * 10 + 4, a, 'middle'); } });
    });
    // ---- what each costs
    var bx = wide ? vw + 14 : 8, bw = wide ? W - bx - 4 : W - 16, by = wide ? 62 : H1 + 26, step = wide ? 58 : 34;
    if (wide) own.text(svg, 'wp-own-t', bx, by - 34, 'energy in a metre of lath');
    else own.text(svg, 'wp-own-t', bx, by - 14, 'energy in a metre of lath');
    KINDS.forEach(function (k, i) {
      var y = by + i * step + (wide ? 0 : 8), U = 0.5 * ST[k[0]] * rate(k[0]) * rate(k[0]), x0 = wide ? bx : bx + 76, full = wide ? bw : bw - 76 - 62;
      own.text(svg, 'wp-rd-name' + (k[0] === now.choice ? ' on' : ''), bx, wide ? y : y + 8, k[1]); own.text(svg, 'wp-rd-num', bx + bw, wide ? y : y + 8, U.toFixed(1) + ' J', 'end');
      svgEl('rect', { class: 'wp-rd-track', x: x0, y: wide ? y + 9 : y, width: full.toFixed(1), height: 8, rx: 4 }, svg); if (U > 0.02) svgEl('rect', { class: 'wp-rd-bar ' + k[3], x: x0, y: wide ? y + 9 : y, width: Math.max(8, full * Math.min(1, U / 10)).toFixed(1), height: 8, rx: 4 }, svg);
    });
  };

  own.start('rod', function () {
    var mpa = function (v) { return Math.round(v) + '&nbsp;N/mm²'; }, api = own('rod', {
      cls: 'wp-rd', max: 680, canvas: true, draw: draw,
      choice: { label: '', options: [['flat', 'Flatwise'], ['edge', 'Edgewise'], ['twist', 'Twist']], value: 'flat', pick: function (now) { return val[now.choice]; } },
      slider: { label: 'how much', min: -100, max: 100, step: 2, value: 60, text: function (v, now) { var k = Math.abs(MOST[now.choice] * v / 100); return now.choice === 'twist' ? Math.round(k * 180 / Math.PI) + '° a metre' : k < 1e-9 ? 'straight' : 'radius ' + (1 / k >= 10 ? Math.round(1 / k) : (1 / k).toFixed(1)) + ' m'; } },
      read: function () { return ['flatwise <b>' + mpa(E * Math.abs(rate('flat')) / 1000 * h / 2) + '</b> at the face', 'edgewise <b>' + mpa(E * Math.abs(rate('edge')) / 1000 * w / 2) + '</b> at the edge']; },
      lead: 'A lath is a line with a frame.', caption: 'One metre of the v5 dome’s lath, 20 × 8 mm, its section drawn three times its size. Bending turns the frame about X or about Y, twist turns it about Z. The same bend costs six times as much on edge as on the flat. Drag the lath to look at it from another side.'
    });
    // the picture turns with the pointer
    var st = document.querySelector('#fig-rod .wp-chart-stage'), down = null; if (!api || !st) return;
    st.addEventListener('pointerdown', function (e) { e.preventDefault(); down = [e.clientX, e.clientY, cam.yaw, cam.pitch]; st.setPointerCapture(e.pointerId); });
    st.addEventListener('pointermove', function (e) { if (!down) return; cam.yaw = down[2] - (e.clientX - down[0]) * 0.008; cam.pitch = Math.max(-0.2, Math.min(1.4, down[3] + (e.clientY - down[1]) * 0.006)); api.draw(); });
    ['pointerup', 'pointercancel'].forEach(function (t) { st.addEventListener(t, function () { down = null; }); });
  });
})();
